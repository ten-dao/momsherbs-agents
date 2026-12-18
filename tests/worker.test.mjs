// Tests for the agents Worker, run with: node --test tests/
// The Worker runs against an in-memory D1 stand-in and a snapshot of the governed metrics (tests/data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from '../worker/index.js';
import { makeGoverned } from '../worker/governed.js';
import { parse, answer } from '../worker/analyst.js';
import { watch } from '../worker/watcher.js';
import { RULES } from '../worker/policy.js';
import { makeD1 } from './d1.mjs';

const data = (n) => JSON.parse(fs.readFileSync(new URL(`./data/${n}.json`, import.meta.url)));
const FILES = { 'metrics-monthly': data('metrics-monthly'), 'metrics-daily': data('metrics-daily'), definitions: data('definitions'), quality: data('quality'), 'winback-candidates': data('winback-candidates') };
const govern = (files = FILES) => makeGoverned({ monthly: files['metrics-monthly'], daily: files['metrics-daily'], definitions: files.definitions, quality: files.quality, winback: files['winback-candidates'] });

function makeEnv(files = FILES) {
  return {
    DB: makeD1(new URL('../migrations', import.meta.url).pathname),
    DEMO: { fetch: async (req) => { const name = new URL(req.url).pathname.split('/').pop().replace('.json', ''); return new Response(JSON.stringify(files[name])); } },
    ASSETS: { fetch: async () => new Response('asset') },
  };
}
async function client(env) {
  const r = await worker.fetch(new Request('https://x/api/state'), env);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const call = async (method, path, body) => {
    const res = await worker.fetch(new Request('https://x' + path, { method, headers: { cookie, 'content-type': 'application/json', 'x-mh': '1' }, body: body ? JSON.stringify(body) : undefined }), env);
    return { status: res.status, body: await res.json() };
  };
  return { cookie, get: (p) => call('GET', p), post: (p, b = {}) => call('POST', p, b) };
}

test('rules: every listed action has a known rule, and sending messages is never allowed', () => {
  for (const r of RULES) assert.ok(['auto', 'approval', 'never'].includes(r.rule), r.action);
  assert.equal(RULES.find((r) => r.action === 'send_message').rule, 'never');
  assert.equal(RULES.find((r) => r.action === 'export_segment').rule, 'approval');
  assert.equal(RULES.find((r) => r.action === 'shift_budget').rule, 'approval');
});

test('an export or a budget change never runs without approval, and approving writes the audit log', async () => {
  const env = makeEnv(); const c = await client(env);
  const run = await c.post('/api/watch', { as_of: '2026-09-07' });
  assert.equal(run.status, 200);
  const props = run.body.findings.flatMap((f) => f.proposals);
  const held = props.filter((p) => ['export_segment', 'shift_budget'].includes(p.action));
  assert.ok(held.length > 0, 'expected an export or budget proposal');
  for (const p of held) { assert.equal(p.status, 'pending'); assert.equal(p.result, null); }
  const state = await c.get('/api/state');
  const pending = state.body.proposals.filter((p) => p.status === 'pending');
  assert.ok(pending.every((p) => p.rule === 'approval'));
  const target = pending[0];
  const ok = await c.post(`/api/proposals/${target.id}/approve`);
  assert.equal(ok.status, 200); assert.equal(ok.body.status, 'done');
  const after = await c.get('/api/state');
  const events = after.body.audit.filter((a) => a.ref === target.id).map((a) => `${a.actor}:${a.event}`);
  assert.ok(events.includes('visitor:approved') && events.includes('operator:executed') && events.includes('rules:held for approval'), events.join(', '));
  const again = await c.post(`/api/proposals/${target.id}/approve`);
  assert.equal(again.status, 409);
});

test('never and unknown actions are refused and logged, not run', async () => {
  const env = makeEnv(); const c = await client(env);
  const send = await c.post('/api/request', { action: 'send_message' });
  assert.equal(send.body.status, 'refused'); assert.equal(send.body.rule, 'never');
  const odd = await c.post('/api/request', { action: 'drop_tables' });
  assert.equal(odd.body.status, 'refused'); assert.equal(odd.body.rule, 'unknown');
  const st = await c.get('/api/state');
  assert.ok(st.body.audit.some((a) => a.actor === 'rules' && a.event === 'refused' && a.ref === send.body.id));
});

test('one visitor cannot approve another visitor\'s proposal', async () => {
  const env = makeEnv(); const a = await client(env); const b = await client(env);
  const run = await a.post('/api/watch', { as_of: '2026-09-07' });
  const pending = run.body.findings.flatMap((f) => f.proposals).find((p) => p.status === 'pending');
  const res = await b.post(`/api/proposals/${pending.id}/approve`);
  assert.equal(res.status, 404);
  const bs = await b.get('/api/state');
  assert.equal(bs.body.findings.length, 0);
});

test('a planted 30% drop in Paid Social revenue makes the watcher raise a finding and the operator propose a held action', async () => {
  const files = structuredClone(FILES);
  const last = files['metrics-daily'].rows.at(-1).date;
  const from = new Date(Date.parse(last) - 6 * 864e5).toISOString().slice(0, 10);
  for (const r of files['metrics-daily'].rows) if (r.channel === 'Paid Social' && r.date >= from) r.net_revenue *= 0.7;
  const base = watch(govern(), last).filter((f) => f.type === 'roas_drop' && f.channel === 'Paid Social');
  assert.equal(base.length, 0, 'no drop before planting');
  const env = makeEnv(files); const c = await client(env);
  const run = await c.post('/api/watch', {});
  const f = run.body.findings.find((x) => x.type === 'roas_drop' && x.channel === 'Paid Social');
  assert.ok(f, 'roas_drop finding for Paid Social');
  assert.ok(f.change <= -0.2);
  assert.ok(f.proposals.some((p) => p.action === 'shift_budget' && p.status === 'pending'));
  assert.match(f.explanation, /net revenue/);
});

test('September 2026 cost rise is found in the real data', () => {
  const found = watch(govern(), '2026-09-10');
  assert.ok(found.some((f) => f.type === 'cac_rise' && f.channel === 'Paid Social'), JSON.stringify(found.map((f) => f.summary)));
});

test('the late Meta day is reported as a warning while it is inside the compared fortnight', () => {
  assert.ok(watch(govern(), '2026-08-20').some((f) => f.type === 'data_late' && f.severity === 'warning'));
  assert.ok(!watch(govern(), '2026-11-30').some((f) => f.type === 'data_late'));
});

test('a combined finding is dropped when a single channel explains it', () => {
  const found = watch(govern(), '2026-09-10');
  const types = found.filter((f) => f.channel).map((f) => f.type);
  assert.ok(!found.some((f) => !f.channel && types.includes(f.type)), JSON.stringify(found.map((f) => [f.type, f.channel])));
});

test('questions are limited per visitor per day, and in length', async () => {
  const env = makeEnv(); const c = await client(env);
  assert.equal((await c.post('/api/ask', { question: 'x'.repeat(2001) })).status, 400);
  for (let i = 0; i < 20; i++) assert.equal((await c.post('/api/ask', { question: 'Orders in March 2026' })).status, 200);
  assert.equal((await c.post('/api/ask', { question: 'Orders in March 2026' })).status, 429);
});

test('posts without the console header are refused', async () => {
  const env = makeEnv(); const c = await client(env);
  const res = await worker.fetch(new Request('https://x/api/request', { method: 'POST', headers: { cookie: c.cookie, 'content-type': 'application/json' }, body: '{"action":"send_message"}' }), env);
  assert.equal(res.status, 400);
});

test('eval: the analyst reads 15 questions correctly and declines 5', () => {
  const g = govern();
  const ev = JSON.parse(fs.readFileSync(new URL('./eval.json', import.meta.url)));
  const results = [];
  for (const item of ev.questions) {
    const plan = parse(item.q, g);
    if (item.decline) { results.push({ q: item.q, ok: !!plan?.decline && plan.decline === item.decline, got: plan }); continue; }
    const ok = plan && !plan.decline && plan.metric === item.expect.metric && plan.channel === item.expect.channel && JSON.stringify(plan.months) === JSON.stringify(item.expect.months);
    const a = ok ? answer(plan, g) : null;
    results.push({ q: item.q, ok: ok && a.ok && Number.isFinite(a.value), got: plan, text: a?.text });
  }
  const answerable = results.slice(0, 15).filter((r) => r.ok).length;
  const declined = results.slice(15).filter((r) => r.ok).length;
  fs.mkdirSync(new URL('../build/', import.meta.url), { recursive: true });
  fs.writeFileSync(new URL('../build/eval-results.json', import.meta.url), JSON.stringify({ answerable, declined, results }, null, 1));
  assert.ok(answerable >= 14, `answerable correct: ${answerable}/15\n` + results.filter((r) => !r.ok).map((r) => `${r.q} -> ${JSON.stringify(r.got)}`).join('\n'));
  assert.equal(declined, 5, results.slice(15).filter((r) => !r.ok).map((r) => `${r.q} -> ${JSON.stringify(r.got)}`).join('\n'));
});

test('answers quote the governed monthly number exactly', () => {
  const g = govern();
  const a = answer(parse('What was net revenue in September 2026?', g), g);
  const expected = FILES['metrics-monthly'].all.find((r) => r.month === '2026-09').net_revenue;
  assert.equal(a.value, expected);
  assert.match(a.text, new RegExp('\\$' + expected.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[.]/g, '\\.')));
});

test('range answers equal the sum of the monthly governed numbers', () => {
  const g = govern();
  const a = answer(parse('Total net revenue from June to August 2026', g), g);
  const sum = FILES['metrics-monthly'].all.filter((r) => r.month >= '2026-06' && r.month <= '2026-08').reduce((s, r) => s + r.net_revenue, 0);
  assert.ok(Math.abs(a.value - sum) < 0.01, `${a.value} vs ${sum}`);
});
