// MomsHerbs agents: a watcher, an analyst and an operator working over the governed metrics,
// with server-side rules for what may run alone and an audit log of every step.
// Routes under /api/; everything else is the static site (console at /console/).
import { RULES, ruleFor } from './policy.js';
import { loadGoverned } from './governed.js';
import { watch, THRESHOLDS } from './watcher.js';
import { interpret, answer, explain } from './analyst.js';
import { propose, execute } from './operator.js';
import { audit, ensureVisitor, takeQuestion, insert, list, newId, now } from './store.js';

const QUESTION_LIMIT = 20;
const QUESTION_MAX = 2000;
const SCHEDULED = 'scheduled';

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });
const fail = (status, message) => json({ error: message }, status);

function visitorFrom(request) {
  const m = (request.headers.get('cookie') || '').match(/(?:^|;\s*)mh_v=([a-f0-9]{32})/);
  return m ? m[1] : null;
}

// Puts an action through the rules, runs it if allowed, and records every step.
export async function submit(env, g, visitor, { findingId = null, action, params = {}, actor = 'operator' }) {
  const rule = ruleFor(action);
  const id = newId('p');
  let status = rule === 'auto' ? 'done' : rule === 'approval' ? 'pending' : 'refused';
  const result = rule === 'auto' ? execute(action, params, g) : rule === 'never' ? { refused: 'Never allowed in this demo.' } : rule === 'unknown' ? { refused: 'Not a listed action, so it is declined.' } : null;
  await insert(env.DB, 'proposals', { id, visitor_id: visitor, finding_id: findingId, action, params, rule, status, result, created_at: now(),
    decided_at: rule === 'approval' ? null : now(), decided_by: rule === 'approval' ? null : 'rules' });
  await audit(env.DB, visitor, actor, 'proposed', id, { action, params, finding: findingId });
  await audit(env.DB, visitor, 'rules', rule === 'auto' ? 'allowed' : rule === 'approval' ? 'held for approval' : 'refused', id, { action, rule });
  if (status === 'done') {
    await audit(env.DB, visitor, 'operator', 'executed', id, { action, result });
    if (action === 'open_ticket') await insert(env.DB, 'tickets', { id: newId('t'), visitor_id: visitor, title: params.title, body: params.body, created_at: now() });
    if (action === 'draft_segment') await submit(env, g, visitor, { findingId, action: 'export_segment', params: { segment: params.segment, customers: result.customers }, actor });
  }
  return { id, action, rule, status, result };
}

export async function runWatcher(env, g, visitor, asOf, trigger) {
  const runId = newId('r');
  await insert(env.DB, 'runs', { id: runId, visitor_id: visitor, as_of: asOf, trigger, created_at: now() });
  await audit(env.DB, visitor, 'watcher', 'run started', runId, { as_of: asOf, thresholds: THRESHOLDS, trigger });
  const out = [];
  for (const f of watch(g, asOf)) {
    const id = newId('f');
    const explanation = explain(f);
    await insert(env.DB, 'findings', { id, visitor_id: visitor, run_id: runId, type: f.type, severity: f.severity, channel: f.channel, as_of: asOf,
      summary: f.summary, explanation, data: f, created_at: now() });
    await audit(env.DB, visitor, 'watcher', 'finding', id, { type: f.type, summary: f.summary });
    await audit(env.DB, visitor, 'analyst', 'explained', id, { explanation });
    const proposals = [];
    for (const p of propose(f, g)) proposals.push(await submit(env, g, visitor, { findingId: id, ...p }));
    out.push({ id, ...f, explanation, proposals });
  }
  await audit(env.DB, visitor, 'watcher', 'run finished', runId, { findings: out.length });
  return { run: runId, as_of: asOf, findings: out };
}

async function api(request, env, url) {
  const g = await loadGoverned(env);
  let visitor = visitorFrom(request);
  const setCookie = {};
  if (!visitor) {
    if (request.method !== 'GET') return fail(400, 'Open the console first so this browser gets its own sandbox.');
    visitor = crypto.randomUUID().replace(/-/g, '');
    setCookie['set-cookie'] = `mh_v=${visitor}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`;
  }
  await ensureVisitor(env.DB, visitor);
  if (request.method === 'POST') {
    if (request.headers.get('x-mh') !== '1' || !(request.headers.get('content-type') || '').startsWith('application/json')) return fail(400, 'Bad request.');
  }
  const path = url.pathname;
  const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};

  if (path === '/api/health') return json({ ok: true, data_from: g.firstDay, data_to: g.lastDay }, 200, setCookie);
  if (path === '/api/policy') return json({ rules: RULES, thresholds: THRESHOLDS, question_limit: QUESTION_LIMIT }, 200, setCookie);
  if (path === '/api/state' && request.method === 'GET') {
    const latestScheduled = await env.DB.prepare('SELECT id FROM runs WHERE visitor_id = ? ORDER BY created_at DESC LIMIT 1').bind(SCHEDULED).first();
    return json({
      visitor: visitor.slice(0, 6), data: { from: g.firstDay, to: g.lastDay, months: g.months },
      findings: await list(env.DB, 'SELECT * FROM findings WHERE visitor_id = ? ORDER BY created_at DESC LIMIT 30', visitor),
      proposals: await list(env.DB, 'SELECT * FROM proposals WHERE visitor_id = ? ORDER BY created_at DESC LIMIT 50', visitor),
      questions: await list(env.DB, 'SELECT * FROM questions WHERE visitor_id = ? ORDER BY created_at DESC LIMIT 20', visitor),
      tickets: await list(env.DB, 'SELECT * FROM tickets WHERE visitor_id = ? ORDER BY created_at DESC LIMIT 20', visitor),
      audit: await list(env.DB, 'SELECT seq, at, actor, event, ref, detail FROM audit WHERE visitor_id = ? ORDER BY seq DESC LIMIT 150', visitor),
      scheduled: latestScheduled ? await list(env.DB, 'SELECT type, severity, channel, as_of, summary, explanation, created_at FROM findings WHERE run_id = ? ORDER BY created_at', latestScheduled.id) : [],
    }, 200, setCookie);
  }
  if (path === '/api/watch' && request.method === 'POST') {
    const asOf = typeof body.as_of === 'string' && /^\d{4}-\d\d-\d\d$/.test(body.as_of) ? body.as_of : g.lastDay;
    if (asOf < g.days[13]) return fail(400, `Pick a date from ${g.days[13]} to ${g.lastDay}: the watcher needs 14 days of data.`);
    return json(await runWatcher(env, g, visitor, asOf, 'visitor'));
  }
  if (path === '/api/ask' && request.method === 'POST') {
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    if (!question) return fail(400, 'Ask a question.');
    if (question.length > QUESTION_MAX) return fail(400, `Questions are limited to ${QUESTION_MAX} characters.`);
    if (!(await takeQuestion(env.DB, visitor, QUESTION_LIMIT))) return fail(429, `This browser has used its ${QUESTION_LIMIT} questions for today.`);
    const plan = await interpret(question, g, env.AI);
    const a = answer(plan, g);
    const id = newId('q');
    await insert(env.DB, 'questions', { id, visitor_id: visitor, question, answer: a, created_at: now() });
    await audit(env.DB, visitor, 'analyst', a.ok ? 'answered' : 'declined', id, { question: question.slice(0, 300), plan: a.plan, text: a.text });
    return json({ id, ...a });
  }
  if (path === '/api/request' && request.method === 'POST') {
    const action = typeof body.action === 'string' ? body.action.slice(0, 40) : '';
    if (!action) return fail(400, 'Name an action.');
    return json(await submit(env, g, visitor, { action, params: { requested_by: 'visitor' }, actor: 'visitor' }));
  }
  const m = path.match(/^\/api\/proposals\/(p_[a-f0-9]{16})\/(approve|reject)$/);
  if (m && request.method === 'POST') {
    const p = await env.DB.prepare('SELECT * FROM proposals WHERE id = ?').bind(m[1]).first();
    if (!p || p.visitor_id !== visitor) return fail(404, 'No such proposal in this sandbox.');
    if (p.status !== 'pending' || p.rule !== 'approval') return fail(409, 'This proposal is not waiting for approval.');
    if (m[2] === 'reject') {
      await env.DB.prepare('UPDATE proposals SET status = ?, decided_at = ?, decided_by = ? WHERE id = ?').bind('rejected', now(), 'visitor', p.id).run();
      await audit(env.DB, visitor, 'visitor', 'rejected', p.id, { action: p.action });
      return json({ id: p.id, status: 'rejected' });
    }
    const result = execute(p.action, JSON.parse(p.params), g);
    await env.DB.prepare('UPDATE proposals SET status = ?, result = ?, decided_at = ?, decided_by = ? WHERE id = ?').bind('done', JSON.stringify(result), now(), 'visitor', p.id).run();
    await audit(env.DB, visitor, 'visitor', 'approved', p.id, { action: p.action });
    await audit(env.DB, visitor, 'operator', 'executed', p.id, { action: p.action, result });
    return json({ id: p.id, status: 'done', result });
  }
  return fail(404, 'Not found.');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(request, env, url);
      } catch (e) {
        console.error(e);
        return fail(500, 'Something went wrong on the server.');
      }
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(event, env) {
    const g = await loadGoverned(env, { fresh: true });
    await ensureVisitor(env.DB, SCHEDULED);
    await runWatcher(env, g, SCHEDULED, g.lastDay, 'schedule');
  },
};
