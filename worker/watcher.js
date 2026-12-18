// Watcher: compares the 7 days to the as-of date with the 7 days before, and reads the data-quality results.
import { addDays } from './governed.js';

export const THRESHOLDS = { roasDrop: 0.2, cacRise: 0.25 };
const PAID = ['Paid Social', 'Paid Search'];

export function watch(g, asOf) {
  const findings = [];
  const a = [addDays(asOf, -6), asOf];
  const b = [addDays(asOf, -13), addDays(asOf, -7)];
  for (const channel of [...PAID, null]) {
    const name = channel || 'Paid channels together';
    const roasA = g.value('roas', ...a, channel), roasB = g.value('roas', ...b, channel);
    const cacA = g.value('cac', ...a, channel), cacB = g.value('cac', ...b, channel);
    const spendA = g.value('ad_spend_total', ...a, channel).value, spendB = g.value('ad_spend_total', ...b, channel).value;
    const ctx = { channel_label: name, window: a, previous: b, roas: [roasB.value, roasA.value], cac: [cacB.value, cacA.value], spend: [spendB, spendA],
      net_revenue: [roasB.numerator, roasA.numerator], new_customers: [cacB.denominator, cacA.denominator] };
    if (roasA.value != null && roasB.value) {
      const change = roasA.value / roasB.value - 1;
      if (change <= -THRESHOLDS.roasDrop) findings.push({ type: 'roas_drop', severity: 'critical', channel, change, ...ctx,
        summary: `${name}: return on ad spend fell ${pct(-change)} (${roasB.value.toFixed(2)} to ${roasA.value.toFixed(2)}) in the 7 days to ${asOf}.` });
    }
    if (cacA.value != null && cacB.value) {
      const change = cacA.value / cacB.value - 1;
      if (change >= THRESHOLDS.cacRise) findings.push({ type: 'cac_rise', severity: 'critical', channel, change, ...ctx,
        summary: `${name}: customer acquisition cost rose ${pct(change)} ($${cacB.value.toFixed(2)} to $${cacA.value.toFixed(2)}) in the 7 days to ${asOf}.` });
    }
  }
  // Keep the channel-level finding and drop the combined one when they say the same thing.
  const out = findings.filter((f) => f.channel || !findings.some((x) => x.channel && x.type === f.type));
  const q = g.quality;
  if (q.tests.failed > 0) out.push({ type: 'test_failed', severity: 'critical', channel: null, failures: q.failures,
    summary: `${q.tests.failed} data test(s) failed in the latest build: ${q.failures.map((f) => f.test).join(', ')}.` });
  for (const late of q.late_ad_rows || []) {
    // Reported while the late day is inside the two weeks the watcher compares.
    if (late.ad_date <= asOf && late.ad_date >= addDays(asOf, -13)) out.push({ type: 'data_late', severity: 'warning', channel: late.platform === 'meta' ? 'Paid Social' : 'Paid Search', late,
      summary: `Ad data for ${late.ad_date} (${late.platform}, campaign ${late.campaign_id}) arrived late: loaded ${late.loaded_at.slice(0, 10)}.` });
  }
  if (asOf > g.lastDay) out.push({ type: 'data_missing', severity: 'critical', channel: null,
    summary: `No data after ${g.lastDay}; the watcher was asked about ${asOf}.` });
  return out;
}
const pct = (x) => `${Math.round(x * 100)}%`;
