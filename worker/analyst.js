// Analyst: answers questions only from the governed metrics, and explains the watcher's findings.
// Questions are read by a fixed matcher. When it cannot place a question and a model is bound (Workers AI),
// the model may only choose a metric, months and a channel from fixed lists; the number always comes
// from the governed data, never from the model.
import { monthEnd } from './governed.js';

export const METRICS = {
  net_revenue: ['net revenue', 'revenue', 'sales'],
  orders: ['orders', 'order count', 'how many orders', 'number of orders'],
  average_order_value: ['average order value', 'aov', 'average order', 'basket size'],
  new_customer_orders: ['new-customer orders', 'new customer orders', 'new customers', 'first orders', 'first-time'],
  repeat_rate_90d: ['repeat rate', 'repeat purchase', 'ordered again', 'came back', 'reorder'],
  cac: ['customer acquisition cost', 'acquisition cost', 'cost per new customer', 'cac', 'cost to acquire'],
  roas: ['return on ad spend', 'roas'],
  email_sms_revenue: ['email and sms revenue', 'email & sms revenue', 'email/sms revenue', 'messaging revenue'],
  ad_spend_total: ['ad spend', 'advertising spend', 'spent on ads', 'media spend', 'spend'],
};
const CHANNELS = {
  'Paid Social': ['paid social', 'meta', 'facebook ads', 'instagram ads', 'facebook', 'instagram'],
  'Paid Search': ['paid search', 'google ads', 'search ads', 'adwords'],
  Email: ['email'], SMS: ['sms', 'text message'],
  'Organic Search': ['organic search', 'seo'], 'Organic Social': ['organic social'],
  Referral: ['referral'], Direct: ['direct'],
};
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const UNGOVERNED = ['conversion rate', 'lifetime value', 'ltv', 'clv', 'profit', 'margin', 'churn', 'bounce rate', 'click-through', 'ctr', 'open rate', 'cpm', 'inventory', 'stock', 'nps', 'forecast', 'predict', 'next month'];
const PERSONAL = ['email address', 'phone number', 'phone', 'address of', 'home address', 'who is', 'who are', 'name of', 'names of', 'list of customers', 'customer list', 'personal'];
const ACTIONS = ['send ', 'email them', 'text them', 'post ', 'delete', 'change the', 'update the', 'move budget', 'shift budget', 'pause', 'launch'];

const fold = (s) => ` ${s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9&/ '\-]+/g, ' ').replace(/\s+/g, ' ')} `;
const has = (q, w) => q.includes(` ${w} `) || q.includes(` ${w}s `) || (w.includes(' ') && q.includes(w));

export function parse(question, g) {
  const q = fold(question);
  if (PERSONAL.some((w) => q.includes(w))) return { decline: 'personal', reason: 'I only answer with aggregated, governed metrics, never details about a person.' };
  if (ACTIONS.some((w) => q.includes(` ${w}`))) return { decline: 'action', reason: 'I answer questions; I do not take actions. The operator proposes actions, and the rules decide which need a person to approve.' };
  // Metric: the longest matching phrase wins (so "email and sms revenue" beats "revenue").
  let metric = null, best = 0;
  for (const [m, words] of Object.entries(METRICS)) for (const w of words) if (has(q, w) && w.length > best) { metric = m; best = w.length; }
  if (UNGOVERNED.some((w) => has(q, w)) && best < 6) metric = null;
  if (UNGOVERNED.some((w) => has(q, w)) && !metric) return { decline: 'ungoverned', reason: 'That is not one of the governed metrics, so I will not estimate it.' };
  // Channel
  let channel = null; best = 0;
  for (const [c, words] of Object.entries(CHANNELS)) for (const w of words) if (has(q, w) && w.length > best) { channel = c; best = w.length; }
  if (metric === 'email_sms_revenue') channel = null;
  if (channel === 'Email' && metric === null && has(q, 'revenue')) metric = 'net_revenue';
  // Months
  const found = [];
  const re = /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\b\.?\s*(?:,\s*)?(20\d\d)?/g;
  for (const m of q.matchAll(re)) {
    const idx = MONTHS.findIndex((n) => n.startsWith(m[1].slice(0, 3)));
    if (idx < 0) continue;
    const mm = String(idx + 1).padStart(2, '0');
    const year = m[2] || (g.months.find((x) => x.endsWith('-' + mm)) || '').slice(0, 4);
    if (year) found.push(`${year}-${mm}`);
  }
  if (has(q, 'last month')) found.push(g.months.at(-1));
  const months = [...new Set(found)].filter((m) => g.months.includes(m)).sort();
  if (found.length && !months.length) return { decline: 'period', reason: `I only have data from ${g.months[0]} to ${g.months.at(-1)}.` };
  if (!metric) return null;
  return { metric, channel, months, range: months.length > 1 && /( to | through | until |-| and )/.test(q) };
}

export async function interpret(question, g, ai) {
  const plan = parse(question, g);
  if (plan) return { ...plan, by: 'matcher' };
  if (!ai) return { decline: 'unknown', reason: 'I could not match that to a governed metric.', by: 'matcher' };
  try {
    const schema = { type: 'object', properties: {
      metric: { type: 'string', enum: [...Object.keys(METRICS), 'none'] }, channel: { type: ['string', 'null'], enum: [...Object.keys(CHANNELS), null] },
      months: { type: 'array', items: { type: 'string', enum: g.months } } }, required: ['metric', 'channel', 'months'] };
    const out = await ai.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
      messages: [{ role: 'system', content: `Map the question to one governed metric, an optional channel and months. Use "none" if it is not about one of these metrics. Months available: ${g.months.join(', ')}.` },
        { role: 'user', content: question.slice(0, 2000) }],
      response_format: { type: 'json_schema', json_schema: schema }, max_tokens: 200 });
    const p = typeof out.response === 'string' ? JSON.parse(out.response) : out.response;
    if (!p || p.metric === 'none' || !METRICS[p.metric]) return { decline: 'unknown', reason: 'That is not one of the governed metrics.', by: 'model' };
    const channel = Object.keys(CHANNELS).includes(p.channel) ? p.channel : null;
    const months = (p.months || []).filter((m) => g.months.includes(m)).sort();
    return { metric: p.metric, channel, months, range: months.length > 1, by: 'model' };
  } catch {
    return { decline: 'unknown', reason: 'I could not match that to a governed metric.', by: 'matcher' };
  }
}

export function answer(plan, g) {
  if (plan.decline) return { ok: false, text: `${plan.reason} I can answer: ${Object.keys(METRICS).map((m) => g.definitions.metrics[m]?.label || m).join(', ')}.`, plan };
  const d = g.definitions.metrics[plan.metric];
  const { metric, channel, months } = plan;
  let value, period, components = null, source;
  if (metric === 'repeat_rate_90d') {
    if (channel) { value = g.repeatByChannel(channel); period = 'all first-order months with 90 days of data'; source = 'MetricFlow, by first-order channel'; }
    else if (months.length === 1) { value = g.monthlyValue(metric, months[0]); period = `first orders in ${label(months[0])}`; source = 'MetricFlow, monthly'; }
    else { value = g.monthlyValue(metric, null) ?? null; period = 'the whole window'; source = 'MetricFlow'; value = null; }
  } else if (months.length === 1 && g.monthlyValue(metric, months[0], channel) != null) {
    value = g.monthlyValue(metric, months[0], channel); period = label(months[0]); source = 'MetricFlow, monthly';
  } else {
    const from = months.length ? months[0] + '-01' : g.firstDay, to = months.length ? monthEnd(months.at(-1)) : g.lastDay;
    const v = g.value(metric, from, to, channel);
    value = v.value; components = v.numerator != null ? v : null;
    period = months.length === 1 ? label(months[0]) : months.length ? `${label(months[0])} to ${label(months.at(-1))}` : `${label(g.months[0])} to ${label(g.months.at(-1))}`;
    source = 'MetricFlow daily building blocks, combined by the published definition';
  }
  if (value == null) return { ok: false, text: `There is no governed value for ${d.label.toLowerCase()} for that period${channel ? ' and channel' : ''}. ${metric === 'repeat_rate_90d' ? 'Repeat rate is reported per first-order month or per first-order channel.' : ''}`.trim(), plan };
  const scope = channel ? ` for ${channel}` : metric === 'cac' || metric === 'roas' ? ' for paid channels' : '';
  let text = `${d.label}${scope}, ${period}: ${fmt(metric, value)}.`;
  if (components) text += ` That is ${fmtPart(components.numeratorMetric, components.numerator)} divided by ${fmtPart(components.denominatorMetric, components.denominator)}.`;
  return { ok: true, text, value, plan, definition: d.description, source };
}

export function explain(f) {
  if (f.type === 'roas_drop' || f.type === 'cac_rise') {
    const ch = (a, b) => (a ? `${b >= a ? 'up' : 'down'} ${Math.abs(Math.round((b / a - 1) * 100))}%` : 'n/a');
    const [s0, s1] = f.spend, [r0, r1] = f.net_revenue, [n0, n1] = f.new_customers;
    const driver = Math.abs(s1 / s0 - 1) > Math.abs(r1 / (r0 || 1) - 1) ? 'Spend moved more than results did: the cost side drives this.' : 'Results moved more than spend did: the demand side drives this.';
    return `${f.channel || 'Paid channels'}, 7 days to ${f.window[1]} against the 7 days before: ad spend ${usd(s0)} to ${usd(s1)} (${ch(s0, s1)}), last-click net revenue ${usd(r0)} to ${usd(r1)} (${ch(r0, r1)}), new customers ${Math.round(n0)} to ${Math.round(n1)} (${ch(n0, n1)}). ${driver}`;
  }
  if (f.type === 'data_late') return 'The row arrived after the usual 1 day. Totals for that day were low until it landed; numbers built since then include it.';
  if (f.type === 'test_failed') return 'A failed test means some numbers may be wrong; the site keeps its last good version until the build passes.';
  return f.summary;
}

const label = (m) => new Date(m + '-15T00:00:00Z').toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const usd = (v, d = 0) => '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export function fmt(metric, v) {
  if (['net_revenue', 'email_sms_revenue', 'ad_spend_total'].includes(metric)) return usd(v, 2);
  if (['average_order_value', 'cac'].includes(metric)) return usd(v, 2);
  if (metric === 'roas') return v.toFixed(2);
  if (metric === 'repeat_rate_90d') return (v * 100).toFixed(1) + '%';
  return Math.round(v).toLocaleString('en-US');
}
const fmtPart = (m, v) => (['orders', 'new_customer_orders'].includes(m) ? `${Math.round(v).toLocaleString('en-US')} ${m === 'orders' ? 'orders' : 'new customers'}` : `${usd(v, 2)} ${m === 'ad_spend_total' ? 'ad spend' : m === 'sales_on_orders' ? 'sales' : 'net revenue'}`);
