# MomsHerbs agents

A Cloudflare Worker with three agents working over the governed MomsHerbs metrics (the data model in `ten-dao/momsherbs`), a set of rules for what they may do, and an audit log of every step. The console is at `/console/`.

| Agent | Does | Code |
|---|---|---|
| Watcher | Compares the 7 days to a date with the 7 days before, per paid channel: flags return on ad spend falling 20% or more and acquisition cost rising 25% or more. Reads the data model's test results: failed tests, late rows, missing days. Runs daily (cron) and on request. | `worker/watcher.js` |
| Analyst | Answers questions only from the eight governed metrics (plus ad spend), by month, range and channel, quoting MetricFlow's monthly numbers or rebuilding other periods from its daily building blocks through the published ratio definitions. Declines anything else: other metrics, personal details, actions, periods outside the data. Explains each finding. | `worker/analyst.js` |
| Operator | Turns findings into proposed actions: shift budget (simulated), draft and export a win-back segment, open a data-quality ticket. | `worker/operator.js` |

## The rules (`worker/policy.js`)

| Action | Rule |
|---|---|
| Read governed metrics, write a finding, draft a segment (counts only), open a data-quality ticket | Runs alone |
| Export a customer-level list (consented customers only, emails masked) | Needs approval |
| Shift budget between channels (simulated) | Needs approval |
| Change or merge source data | Needs approval |
| Send email or SMS, post to a chat tool | Never |
| Anything not listed | Declined |

The rules are enforced on the server (`submit()` in `worker/index.js`) for every proposal, whether an agent or a visitor asked. Each browser gets its own sandbox (cookie `mh_v`): its findings, approvals and audit log are its own. Questions are limited to 20 a day and 2,000 characters.

## Where the numbers come from

The Worker reads `/demo/api/*.json` from the data model's Worker through a service binding (`DEMO`). Those files are written by the data build from MetricFlow and the dbt marts. A model (Workers AI binding `AI`) is used only when the fixed matcher cannot place a question, and then only to choose a metric, months and a channel from fixed lists; the number always comes from the governed data.

## Storage

Cloudflare D1 (`momsherbs-agents`), schema in `migrations/`. The deploy workflow applies migrations before each deploy.

## Tests

`npm test` runs `tests/worker.test.mjs` against an in-memory stand-in for D1 (`tests/d1.mjs`) and a snapshot of the governed data (`tests/data/`):

- exports and budget changes never run without approval; approving writes the audit log; a decided proposal cannot be approved again
- never and unlisted actions are refused and logged
- one browser cannot see or approve another's proposals
- a planted 30% drop in Paid Social revenue raises a finding and a held budget proposal; the real September 2026 cost rise is found
- question limits; requests without the console's header are refused
- a 20-question eval (`tests/eval.json`): at least 14 of 15 answerable questions read correctly, all 5 out-of-scope questions declined
