# Runbook: MomsHerbs agents

Live: https://momsherbs-agents.tnt-dev-env.workers.dev/console/ and /api/health. Cloudflare Worker `momsherbs-agents` with D1 database `momsherbs-agents`, a Workers AI binding and a service binding to the `momsherbs` Worker (the governed data).

## How a change goes live
Push to `main`. The workflow runs the provenance check, the agent tests (`npm test`), site assembly, link and accessibility checks, then applies D1 migrations and deploys.

## Health
`/api/health` answers `{"ok":true,"data_from":...,"data_to":...}` when the Worker can read the governed data and the database. Logs: Cloudflare dashboard, Workers, `momsherbs-agents`, Logs (observability is on).

## Daily run
Cron `17 14 * * *` (14:17 UTC) runs the watcher as of the newest day of data, in the `scheduled` sandbox. The console shows its latest findings.

## Roll back
Cloudflare dashboard, Workers, `momsherbs-agents`, Deployments, roll back to the previous version. Database migrations only add tables and indexes, so the previous version still runs against the current schema.

## Database
Schema changes go in a new file in `migrations/` (never edit an applied one). Inspect: `npx wrangler d1 execute momsherbs-agents --remote --command "SELECT count(*) FROM audit"`.

## Rotate the Cloudflare token
See the data model's runbook; the same token serves both repos (`gh secret set CLOUDFLARE_API_TOKEN -R ten-dao/momsherbs-agents`).

## Limits
20 questions per browser per day, 2,000 characters per question. Change `QUESTION_LIMIT` / `QUESTION_MAX` in `worker/index.js`.
