// The rules: what each agent action may do alone, what waits for a person, and what is never done.
// Enforced on the server for every action; the console only displays this table.
export const RULES = [
  { action: 'read_metrics', label: 'Read governed metrics', rule: 'auto', why: 'Read-only, aggregated numbers.' },
  { action: 'write_finding', label: 'Write a finding or summary', rule: 'auto', why: 'Text in this sandbox only.' },
  { action: 'draft_segment', label: 'Draft a segment (counts only)', rule: 'auto', why: 'Returns how many customers match; no one is named.' },
  { action: 'open_ticket', label: 'Open a data-quality ticket', rule: 'auto', why: 'Records a note for the data team; changes no data.' },
  { action: 'export_segment', label: 'Export a customer-level list', rule: 'approval', why: 'Customer data leaves the model: consented customers only, emails masked, a person approves.' },
  { action: 'shift_budget', label: 'Shift budget between channels (simulated)', rule: 'approval', why: 'Spends money; a person decides.' },
  { action: 'change_data', label: 'Change or merge source data', rule: 'approval', why: 'Alters the record other numbers depend on.' },
  { action: 'send_message', label: 'Send email or SMS, or post to a chat tool', rule: 'never', why: 'This demo never contacts anyone.' },
];
const byAction = Object.fromEntries(RULES.map((r) => [r.action, r]));
export function ruleFor(action) {
  return byAction[action]?.rule ?? 'unknown';   // anything not listed is declined
}
