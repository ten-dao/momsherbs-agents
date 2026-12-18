// Writes _site/console/ from console/content.json (words, editable in Pages CMS), console.js and console.css.
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.join(here, '..', '_site', 'console');
const c = JSON.parse(fs.readFileSync(path.join(here, 'content.json'), 'utf8'));
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
for (const k of ['title', 'intro', 'askHeading', 'watchHeading', 'findingsHeading', 'requestHeading', 'rulesHeading', 'auditHeading'])
  if (!c[k] || typeof c[k] !== 'string') { console.error(`console/content.json: "${k}" must be some text`); process.exit(1); }
if (!/^https:\/\//.test(c.dataLink)) { console.error('console/content.json: dataLink must start with https://'); process.exit(1); }
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)}</title>
<meta name="description" content="${esc(c.intro.slice(0, 160))}">
<link rel="icon" href="data:,">
<link rel="stylesheet" href="../fonts/fonts.css">
<link rel="stylesheet" href="console.css">
<script src="console.js" defer></script>
</head>
<body>
<header><div class="wrap"><span class="brand">${esc(c.title)}</span><a href="${esc(c.dataLink)}">${esc(c.dataLinkLabel)}</a></div></header>
<main class="wrap" id="main">
<h1>${esc(c.title)}</h1>
<p class="lead">${esc(c.intro)}</p>
<p id="status" class="quiet" role="status"></p>

<section aria-labelledby="h-ask">
<h2 id="h-ask">${esc(c.askHeading)}</h2>
<p class="quiet">${esc(c.askHint)}</p>
<form id="ask">
<label for="question">Question</label>
<textarea id="question" name="question" maxlength="2000" required></textarea>
<div class="row"><button type="submit">Ask</button><span id="quota" class="quiet"></span></div>
</form>
<ul class="examples" aria-label="Example questions">${c.examples.map((e) => `<li><button type="button" class="example">${esc(e)}</button></li>`).join('')}</ul>
<div id="answer" aria-live="polite"></div>
</section>

<section aria-labelledby="h-watch">
<h2 id="h-watch">${esc(c.watchHeading)}</h2>
<p class="quiet">${esc(c.watchHint)}</p>
<form id="watch" class="row">
<div><label for="asof">As of</label><input type="date" id="asof" name="asof" required></div>
<button type="submit">Run the watcher</button>
</form>
<p id="watch-status" class="quiet" aria-live="polite"></p>
</section>

<section aria-labelledby="h-findings">
<h2 id="h-findings">${esc(c.findingsHeading)}</h2>
<div id="findings"><p class="quiet">No findings in this sandbox yet. Run the watcher.</p></div>
</section>

<section aria-labelledby="h-request">
<h2 id="h-request">${esc(c.requestHeading)}</h2>
<p class="quiet">${esc(c.requestHint)}</p>
<form id="request" class="row">
<div><label for="action">Action</label><select id="action" name="action"></select></div>
<button type="submit">Request</button>
</form>
<div id="request-result" aria-live="polite"></div>
</section>

<section aria-labelledby="h-rules">
<h2 id="h-rules">${esc(c.rulesHeading)}</h2>
<div id="rules" class="scroll" role="region" aria-label="The rules" tabindex="0"></div>
</section>

<section aria-labelledby="h-scheduled">
<h2 id="h-scheduled">${esc(c.scheduledHeading)}</h2>
<div id="scheduled"><p class="quiet">The daily run has not happened yet.</p></div>
</section>

<section aria-labelledby="h-audit">
<h2 id="h-audit">${esc(c.auditHeading)}</h2>
<div id="audit" class="scroll" role="region" aria-label="Audit log" tabindex="0"><p class="quiet">Nothing yet.</p></div>
</section>
</main>
<footer><div class="wrap"><p>${esc(c.footer)} <a href="../">Home</a></p></div></footer>
</body>
</html>
`;
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
for (const f of ['console.js', 'console.css']) fs.copyFileSync(path.join(here, f), path.join(out, f));
console.log('Console written to _site/console/.');
