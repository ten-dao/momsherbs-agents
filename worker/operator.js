// Operator: turns findings into proposed actions. It never acts directly: every proposal goes through
// the rules (policy.js), and only 'auto' actions run without a person.
import { addDays } from './governed.js';

export function propose(finding, g) {
  const out = [];
  if ((finding.type === 'roas_drop' || finding.type === 'cac_rise') && finding.channel) {
    const other = finding.channel === 'Paid Social' ? 'Paid Search' : 'Paid Social';
    const [from, to] = finding.window;
    const mine = g.value('roas', from, to, finding.channel).value, theirs = g.value('roas', from, to, other).value;
    const spend = g.value('ad_spend_total', from, to, finding.channel).value;
    if (theirs != null && mine != null && theirs > mine) {
      out.push({ action: 'shift_budget', params: { from_channel: finding.channel, to_channel: other, weekly_amount: Math.round(spend * 0.15),
        reason: `${other} returned ${theirs.toFixed(2)} per dollar against ${mine.toFixed(2)} over the same 7 days. Move 15% of ${finding.channel}'s weekly spend for one week, then re-check.` } });
    }
    out.push({ action: 'draft_segment', params: { segment: 'winback', reason: 'Lower-cost revenue from past customers while paid costs are high: count who could be emailed.' } });
  }
  if (finding.type === 'test_failed' || finding.type === 'data_late' || finding.type === 'data_missing') {
    out.push({ action: 'open_ticket', params: { title: finding.summary.slice(0, 120), body: `${finding.summary}\nFound by the watcher. ${finding.type === 'data_late' ? 'Check the extractor schedule for this platform.' : 'Check the latest build log.'}` } });
  }
  return out;
}

// Runs an action that the rules allow (auto) or a person approved. Everything here is simulated:
// no budget moves, no data changes, nothing is sent.
export function execute(action, params, g) {
  if (action === 'draft_segment') {
    const rows = g.winback.rows.filter((r) => r.email_consent);
    return { segment: 'winback', rule: g.winback.rule, customers: rows.length, without_consent_left_out: g.winback.rows.length - rows.length };
  }
  if (action === 'export_segment') {
    const rows = g.winback.rows.filter((r) => r.email_consent).map(({ customer_key, email_masked, last_order, orders }) => ({ customer_key, email_masked, last_order, orders }));
    return { segment: 'winback', rows: rows.length, preview: rows.slice(0, 25), note: 'Consented customers only; emails masked. Simulated: no file leaves the demo.' };
  }
  if (action === 'shift_budget') return { simulated: true, from_channel: params.from_channel, to_channel: params.to_channel, weekly_amount: params.weekly_amount, review_on: addDays(g.lastDay, 7) };
  if (action === 'open_ticket') return { simulated: true, title: params.title };
  if (action === 'change_data') return { simulated: true };
  return { simulated: true };
}
