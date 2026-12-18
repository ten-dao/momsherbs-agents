// Read-only access to the governed metrics published by the MomsHerbs data model (/demo/api/*.json).
// Monthly numbers are MetricFlow's own results. For other periods, numbers are rebuilt from MetricFlow's
// daily building blocks using only the ratio definitions it publishes (numerator, denominator, filters).
// Daily building block that carries each MetricFlow measure.
const MEASURE_BLOCK = { net_revenue_amount: 'net_revenue', order_count: 'orders', new_customer_order_count: 'new_customer_orders', ad_spend: 'ad_spend_total', order_sales_amount: 'sales_on_orders' };
const FILES = ['metrics-monthly', 'metrics-daily', 'definitions', 'quality', 'winback-candidates'];
const caches = new WeakMap();   // one copy per data binding, kept for 10 minutes

export async function loadGoverned(env, { fresh = false } = {}) {
  const key = env.DEMO || env;
  const hit = caches.get(key);
  if (hit && !fresh && Date.now() - hit.at < 10 * 60 * 1000) return hit.g;
  const get = async (name) => {
    const path = `/demo/api/${name}.json`;
    const res = env.DEMO ? await env.DEMO.fetch(new Request(`https://demo${path}`)) : await fetch(`${env.DEMO_URL}${path}`);
    if (!res.ok) throw new Error(`governed data ${name}: HTTP ${res.status}`);
    return res.json();
  };
  const [monthly, daily, definitions, quality, winback] = await Promise.all(FILES.map(get));
  const g = makeGoverned({ monthly, daily, definitions, quality, winback });
  caches.set(key, { g, at: Date.now() });
  return g;
}

export function makeGoverned({ monthly, daily, definitions, quality, winback }) {
  const rows = daily.rows;
  const channels = [...new Set(rows.map((r) => r.channel))];
  const days = [...new Set(rows.map((r) => r.date))].sort();
  const filterChannels = (filters) => {
    let allowed = null;
    for (const f of filters || []) {
      const list = definitions.filters[f];
      if (!list) throw new Error(`unknown filter in definitions: ${f}`);
      allowed = allowed ? allowed.filter((c) => list.includes(c)) : list;
    }
    return allowed;
  };
  // Sum a building-block metric over [from, to] (inclusive dates) for the given channels.
  function block(metric, from, to, chans) {
    let s = 0;
    for (const r of rows) if (r.date >= from && r.date <= to && chans.includes(r.channel)) s += r[metric] || 0;
    return s;
  }
  // Value of a defined metric over a date range and an optional channel, following its definition.
  function value(metric, from, to, channel = null) {
    const d = definitions.metrics[metric];
    if (!d) throw new Error(`not a governed metric: ${metric}`);
    const scope = channel ? [channel] : channels;
    const eval1 = (m, filters) => {
      const allowed = filterChannels(filters);
      const chans = allowed ? scope.filter((c) => allowed.includes(c)) : scope;
      const inner = definitions.metrics[m];
      if (inner.type === 'simple') {
        const key = MEASURE_BLOCK[inner.measure];
        const allowed2 = filterChannels(inner.filter);
        const chans2 = allowed2 ? chans.filter((c) => allowed2.includes(c)) : chans;
        if (!key || !daily.blocks.includes(key)) throw new Error(`${m} has no daily building block`);
        return block(key, from, to, chans2);
      }
      throw new Error(`nested ratio ${m} not supported`);
    };
    if (d.type === 'ratio') {
      const den = eval1(d.denominator.metric, d.denominator.filter);
      const num = eval1(d.numerator.metric, d.numerator.filter);
      return { value: den ? num / den : null, numerator: num, denominator: den, numeratorMetric: d.numerator.metric, denominatorMetric: d.denominator.metric };
    }
    return { value: eval1(metric, []) };
  }
  function monthlyValue(metric, month, channel = null) {
    if (metric === 'repeat_rate_90d') {
      if (channel) return null;
      return monthly.repeat_rate_90d.find((r) => r.month === month)?.repeat_rate_90d ?? null;
    }
    const src = channel ? monthly.by_channel.find((r) => r.month === month && r.channel === channel) : monthly.all.find((r) => r.month === month);
    return src ? src[metric] : null;
  }
  return {
    definitions, quality, winback, channels, days, months: monthly.all.map((r) => r.month),
    firstDay: days[0], lastDay: days.at(-1), value, monthlyValue,
    total: (metric) => (metric === 'repeat_rate_90d' ? null : monthly.total[metric]),
    repeatByChannel: (channel) => monthly.repeat_rate_90d_by_channel.find((r) => r.channel === channel)?.repeat_rate_90d ?? null,
  };
}

export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const monthEnd = (m) => addDays(addDays(m + '-01', 32).slice(0, 7) + '-01', -1);
