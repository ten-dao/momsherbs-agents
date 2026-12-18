// Accessibility check of the built site (_site): runs axe (WCAG 2.2 A/AA) on every page at desktop,
// phone and reduced-motion sizes, and fails on any issue not listed in tests/axe-known.json,
// or on a listed issue that affects more elements than its "max".
// Usage: npm run check:site   (after scripts/assemble.sh)
import { chromium } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve('_site');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = http
  .createServer((req, res) => {
    let f = path.join(dir, decodeURIComponent(req.url.split('?')[0]));
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!f.startsWith(dir) || !fs.existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  })
  .listen(0);
const base = `http://localhost:${server.address().port}`;

const pages = [];
(function walk(d) {
  for (const n of fs.readdirSync(d)) {
    const p = path.join(d, n);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (n.endsWith('.html')) pages.push('/' + path.relative(dir, p).split(path.sep).join('/'));
  }
})(dir);

const { known } = JSON.parse(fs.readFileSync(new URL('./axe-known.json', import.meta.url), 'utf8'));
const VIEWS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 } },
  'reduced motion': { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' },
};
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const problems = [];
for (const [view, options] of Object.entries(VIEWS)) {
  for (const page of pages.sort()) {
    const ctx = await browser.newContext(options);
    const tab = await ctx.newPage();
    const errors = [];
    tab.on('pageerror', (e) => errors.push(e.message));
    await tab.goto(base + page);
    await tab.waitForTimeout(800);
    const { violations } = await new AxeBuilder({ page: tab })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    for (const v of violations) {
      const k = known.find((x) => x.page === page && x.rule === v.id);
      if (!k) problems.push(`${page} (${view}): ${v.id}: ${v.help} (${v.nodes.length} elements, e.g. ${v.nodes[0].target.join(' ')})`);
      else if (v.nodes.length > k.max) problems.push(`${page} (${view}): ${v.id} got worse: ${v.nodes.length} elements, was at most ${k.max}`);
    }
    errors.forEach((e) => problems.push(`${page} (${view}): script error: ${e}`));
    await ctx.close();
  }
}
await browser.close();
server.close();
if (problems.length) {
  console.error(`Site check failed (${problems.length}):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`Site check passed: ${pages.length} pages × ${Object.keys(VIEWS).length} views, no new accessibility issues or script errors.`);
