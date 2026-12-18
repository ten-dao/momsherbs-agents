// Builds the site from its content files (edited in Pages CMS, or by hand):
//   content/projects.json -> case-studies.html, projects/<slug>.html, and the prototype's reel
//   content/site.json     -> the prototype's words, labels and stage colours, and assets/stage-palettes.css
// Usage: node build.mjs  (or `npm run build` from the repo root)
// Pages are plain HTML (readable without JS); assets/motion.js adds the motion.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(fs.readFileSync(path.join(root, 'content/projects.json'), 'utf8'));
const { lenses, projects } = data;
const lensLabel = Object.fromEntries(lenses.map(l => [l.id, l.label]));

// Check the content before writing anything, so a typo stops the build (and the deploy) with a plain message.
const site = JSON.parse(fs.readFileSync(path.join(root, 'content/site.json'), 'utf8'));
const need = (cond, msg) => { if (!cond) { console.error('Content problem: ' + msg); process.exit(1); } };
const HEX = /^#[0-9a-fA-F]{6}$/;
need(site.stages?.length === 5, 'site.json needs exactly 5 stages');
site.stages.forEach((st, i) => ['background', 'text', 'accent', 'shaderA', 'shaderB'].forEach(k =>
  need(HEX.test(st[k] || ''), `stage ${i + 1} ${k} must be a colour like #3f409e (got "${st[k]}")`)));
need(projects.length >= 1, 'projects.json needs at least one project');
need(projects.every(p => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug || '')), 'each project page name must be lowercase words joined by hyphens, like churn-watch');
need(new Set(projects.map(p => p.slug)).size === projects.length, 'two projects have the same page name; each needs its own');
need(site.networkLabels?.length >= 1, 'site.json needs at least one network label');

// Sizes and colours (content/style.json)
const style = JSON.parse(fs.readFileSync(path.join(root, 'content/style.json'), 'utf8'));
style.textColours ||= {}; // Pages CMS drops empty fields when it saves; empty means 'follow the stage colours'
const num = (v, where, lo = 0, hi = 1e4) => need(typeof v === 'number' && isFinite(v) && v > lo && v <= hi, `${where} must be a number above ${lo}${hi < 1e4 ? ` and at most ${hi}` : ''} (got "${v}")`);
for (const [k, f] of Object.entries(style.textSizes)) {
  num(f.smallest, `text size "${k}" smallest`, 0, 400); num(f.largest, `text size "${k}" largest`, 0, 400); num(f.grow, `text size "${k}" grow`, 0, 40);
  need(f.smallest >= 12, `text size "${k}": smallest must be at least 12px to stay readable (got ${f.smallest})`);
  need(f.smallest <= f.largest, `text size "${k}": smallest (${f.smallest}) is bigger than largest (${f.largest})`);
}
for (const [k, v] of Object.entries(style.labelSizes)) { num(v, `label size "${k}"`, 0, 40); need(v >= 9, `label size "${k}" must be at least 9px to stay readable (got ${v})`); }
for (const [k, v] of Object.entries(style.textColours)) need(v === '' || v == null || HEX.test(v), `text colour "${k}" must be empty or a colour like #3f409e (got "${v}")`);
const sn = style.network;
for (const k of ['nodeColour', 'linkColour', 'yourNodeColour', 'speedStreaks', 'zoomWarmColour']) need(HEX.test(sn[k] || ''), `network ${k} must be a colour like #3f409e (got "${sn[k]}")`);
num(sn.largestNode, 'network largest node', 0, 50); num(sn.thinnestLink, 'network thinnest link', 0, 20); num(sn.thickestLink, 'network thickest link', 0, 20); num(sn.linkBrightness, 'network link brightness', 0, 1);
need(sn.thinnestLink <= sn.thickestLink, 'network: thinnest link is thicker than thickest link');
for (const k of ['background', 'text']) need(HEX.test(style.journeyPanel?.[k] || ''), `journey panel ${k} must be a colour like #3f409e`);

// Text transition timing (content/motion.json)
const motion = JSON.parse(fs.readFileSync(path.join(root, 'content/motion.json'), 'utf8'));
const mnum = (v, where, lo, hi, unit) => need(typeof v === 'number' && isFinite(v) && v >= lo && v <= hi, `${where} must be a number from ${lo} to ${hi}${unit ? ' ' + unit : ''} (got "${v}")`);
const { openingHeadline: mh, secondLine: m2, textAppear: ma, paragraph: mp, reel: mr } = motion;
mnum(mh.fadeOutStart, 'headline: fade out starts at', 0, 2.7, 'screens'); mnum(mh.fadeOutLength, 'headline: fade out lasts', 0.01, 2, 'screens');
mnum(m2.fadeInStart, 'second line: fade in starts at', 0, 2.7, 'screens'); mnum(m2.fadeInLength, 'second line: fade in lasts', 0.01, 2, 'screens');
mnum(m2.fadeOutStart, 'second line: fade out starts at', 0, 3.5, 'screens'); mnum(m2.fadeOutLength, 'second line: fade out lasts', 0.01, 2, 'screens');
need(m2.fadeOutStart >= m2.fadeInStart + m2.fadeInLength, 'second line: it starts fading out before it has finished fading in');
mnum(ma.duration, 'text appearing: duration', 0, 10, 'seconds'); mnum(ma.lineGap, 'text appearing: gap between lines', 0, 5, 'seconds'); mnum(ma.visibleShare, 'text appearing: share on screen', 1, 100, '%');
mnum(mp.scrollLength, 'paragraph: scroll length', 0.2, 10, 'screens'); mnum(mp.allLitAt, 'paragraph: all words lit at', 10, 100, '%'); mnum(mp.wordFade, 'paragraph: each word fades in over', 0, 5, 'seconds');
mnum(mr.screensPerProject, 'reel: screens per project', 0.3, 5, 'screens'); mnum(mr.cardFade, 'reel: card cross-fade', 0, 5, 'seconds');
mnum(motion.fadeBlur, 'blur while fading', 0, 60, 'px');

// Motion switches and easing (content/motion.json)
const SWITCHES = ['textAppear', 'wordByWord', 'cameraOrbit', 'zoomPulse', 'speedStreaks', 'smoothJumps', 'caseStudyMotion'];
const EASINGS = {
  easeOutCubic: 'cubic-bezier(.215,.61,.355,1)', easeOutQuart: 'cubic-bezier(.165,.84,.44,1)', easeOutExpo: 'cubic-bezier(.19,1,.22,1)',
  easeInOutCubic: 'cubic-bezier(.645,.045,.355,1)', linear: 'linear'
};
SWITCHES.forEach(k => need(typeof motion.switches?.[k] === 'boolean', `motion switch "${k}" must be on or off`));
mnum(motion.ambientSpeed, 'ambient speed (backdrop and network drift)', 0, 2, '× normal');
need(motion.easing in EASINGS, `easing must be one of ${Object.keys(EASINGS).join(', ')} (got "${motion.easing}")`);

// Fonts, weights and line heights (content/type.json). Only installed fonts (fonts/fonts.css) can be chosen.
const FONTS = {
  'archivo': { family: 'Archivo', weights: [300, 400, 500] },
  'gilda-display': { family: "'Gilda Display'", weights: [400] },
  'annie-use-your-telescope': { family: "'Annie Use Your Telescope'", weights: [400] },
  'story-script': { family: "'Story Script'", weights: [400] }
};
const FALLBACK = { display: 'serif', interface: 'system-ui,sans-serif', handwritten: 'cursive', logoScript: 'cursive' };
const type = JSON.parse(fs.readFileSync(path.join(root, 'content/type.json'), 'utf8'));
for (const role of Object.keys(FALLBACK)) need(type.fonts?.[role] in FONTS, `font for "${role}" must be one of ${Object.keys(FONTS).join(', ')} (got "${type.fonts?.[role]}")`);
const hasWeight = (role, w) => FONTS[type.fonts[role]].weights.includes(w);
need(hasWeight('display', type.weights?.display), `display weight ${type.weights?.display} is not installed for ${type.fonts.display} (installed: ${FONTS[type.fonts.display].weights.join(', ')})`);
need(hasWeight('interface', type.weights?.interface), `interface weight ${type.weights?.interface} is not installed for ${type.fonts.interface} (installed: ${FONTS[type.fonts.interface].weights.join(', ')})`);
need(hasWeight('interface', type.weights?.interfaceStrong), `interface strong weight ${type.weights?.interfaceStrong} is not installed for ${type.fonts.interface} (installed: ${FONTS[type.fonts.interface].weights.join(', ')})`);
const LH = { stageHeadings: [0.8, 1.4], projectTitles: [0.8, 1.4], paragraph: [0.9, 1.6], secondLine: [0.9, 1.6], metricNumbers: [0.8, 1.4], bodyText: [1.2, 2] };
for (const [k, [lo, hi]] of Object.entries(LH)) mnum(type.lineHeights?.[k], `line height "${k}"`, lo, hi);

// Contrast (WCAG 2.2): body text 4.5:1, large text and accents 3:1.
const lum = h => { const c = [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const atLeast = (fg, bg, min, what) => { const r = contrast(fg, bg); need(r >= min, `${what}: ${fg} on ${bg} is ${r.toFixed(2)}:1; needs at least ${min}:1`); };
site.stages.forEach((st, i) => {
  atLeast(st.text, st.background, 4.5, `stage ${i + 1} (${st.name}) text colour`);
  atLeast(st.accent, st.background, 3, `stage ${i + 1} (${st.name}) accent`);
});
const LARGE = new Set(['openingHeadline', 'secondLine', 'stageHeadings', 'paragraph', 'projectTitles', 'metricNumbers', 'handwrittenLinks']);
for (const [k, v] of Object.entries(style.textColours)) if (v) site.stages.forEach((st, i) =>
  atLeast(v, st.background, LARGE.has(k) ? 3 : 4.5, `text colour "${k}" in stage ${i + 1} (${st.name})`));
atLeast(style.journeyPanel.text, style.journeyPanel.background, 4.5, 'journey panel text');




const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const roll = text => `<span class="roll" aria-hidden="true"><span>${esc(text)}</span><span>${esc(text)}</span></span><span class="sr">${esc(text)}</span>`;

const head = (title, base, desc) => `<!doctype html>
<html lang="en"${motion.switches.caseStudyMotion ? '' : ' data-motion="off"'}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="icon" href="data:,">
<script>document.documentElement.classList.add('js')</script>
<link rel="stylesheet" href="${base}assets/motion-tokens.css">
<link rel="stylesheet" href="${base}assets/styles.css">
<script defer src="${base}assets/motion.js"></script>
</head>`;

const placeholderBadge = p => p.placeholder ? '<span class="badge">Placeholder</span>' : '';

// ---------- Case studies section ----------
function caseStudies() {
  const total = projects.length;
  const cards = projects.map((p, i) => `
      <li class="card" data-arrive style="--i:${i}" data-slug="${esc(p.slug)}" data-lens="${esc(p.lenses.join(' '))}">
        <a class="card__link" href="projects/${esc(p.slug)}.html" data-track="project_open">
          <span class="card__index hud">${pad(i + 1)}</span>
          <span class="card__body">
            <span class="card__title">${esc(p.title)} ${placeholderBadge(p)}</span>
            <span class="card__line">${esc(p.oneLiner)}</span>
            <span class="card__tags">${p.lenses.map(l => `<span class="tag">${esc(lensLabel[l] ?? l)}</span>`).join('')}</span>
          </span>
          <span class="card__metric">
            <span class="metric__value" data-resolve>${esc(p.metrics[0]?.value)}</span>
            <span class="hud">${esc(p.metrics[0]?.label)}</span>
          </span>
          <span class="card__seen hud" aria-hidden="true">Seen</span>
        </a>
      </li>`).join('');

  const pts = projects.map(p => `${p.map.x},${p.map.y}`).join(' ');
  const markers = projects.map((p, i) => `
        <a class="marker" href="projects/${esc(p.slug)}.html" data-slug="${esc(p.slug)}" data-lens="${esc(p.lenses.join(' '))}" aria-label="${pad(i + 1)} ${esc(p.title)}">
          <circle class="marker__halo" cx="${p.map.x}" cy="${p.map.y}" r="5.5"/>
          <circle class="marker__dot" cx="${p.map.x}" cy="${p.map.y}" r="1.6"/>
          <text x="${p.map.x + 3}" y="${p.map.y - 3}">${pad(i + 1)}</text>
        </a>`).join('');

  return `${head('Case studies', '', 'Selected case studies: systems built, and the decisions they changed.')}
<body>
<a class="skip" href="#cases">Skip to case studies</a>
<main id="cases" class="section cases">
  <header class="section__head">
    <p class="hud" data-arrive>03 — Case studies</p>
    <h1 class="display" data-headline>Systems I've built, and what they changed</h1>
    <p class="lede" data-arrive style="--i:1">Each one starts with a messy problem and ends with a number and a decision. Pick a focus to reorder them.</p>
  </header>

  <div class="cases__bar" data-arrive style="--i:2">
    <div class="lenses" role="group" aria-label="Filter by focus">
      <button type="button" class="chip" data-lens-btn="all" aria-pressed="true">${roll('All')}</button>
      ${lenses.map(l => `<button type="button" class="chip" data-lens-btn="${esc(l.id)}" aria-pressed="false">${roll(l.label)}</button>`).join('\n      ')}
    </div>
    <p class="hud explored" aria-live="polite">Explored <span data-explored>0</span>/${total}</p>
  </div>

  <div class="cases__grid">
    <ol class="cards" data-index>${cards}
    </ol>
    <figure class="map" aria-label="Map of case studies">
      <svg viewBox="0 0 100 100" aria-hidden="false">
        <polyline class="map__path" points="${pts}" pathLength="1"/>
        ${markers}
      </svg>
      <figcaption class="hud">Hover a project to locate it · Arrow keys move through the list</figcaption>
    </figure>
  </div>
</main>
</body>
</html>
`;
}

// ---------- Project page ----------
function projectPage(p, i) {
  const total = projects.length;
  const next = projects[(i + 1) % total];
  const nodes = p.system.nodes;
  const step = 0.8 / nodes.length; // spread node reveals across 10%–90% of the pinned scroll
  const sysNodes = nodes.map((n, k) => `
          <li class="node" data-step style="--in:${(0.1 + k * step).toFixed(3)}">
            <span class="node__num hud">${pad(k + 1)}</span>
            <span class="node__label">${esc(n.label)}</span>
            <span class="node__detail">${esc(n.detail)}</span>
            ${k < nodes.length - 1 ? `<span class="node__edge" style="--in:${(0.1 + (k + 0.6) * step).toFixed(3)}" aria-hidden="true"></span>` : ''}
          </li>`).join('');

  const block = (label, text, k) => text ? `
  <section class="section prose" aria-labelledby="h-${label.toLowerCase().replace(/\W+/g, '-')}">
    <p class="hud" data-arrive>${pad(k)} — ${esc(label)}</p>
    <h2 id="h-${label.toLowerCase().replace(/\W+/g, '-')}" class="h2" data-arrive style="--i:1">${esc(label)}</h2>
    <p data-arrive style="--i:2">${esc(text)}</p>
  </section>` : '';

  return `${head(`${p.title} — Case study`, '../', p.oneLiner)}
<body data-project="${esc(p.slug)}">
<a class="skip" href="#content">Skip to content</a>
<nav class="topnav">
  <a class="back" href="../case-studies.html">${roll('← All case studies')}</a>
  <span class="hud">Case study ${pad(i + 1)} / ${pad(total)}</span>
</nav>
<main id="content">
${p.placeholder ? `<p class="banner" role="note">Placeholder project. Replace this entry in <code>content/projects.json</code>, set <code>"placeholder": false</code>, then run <code>node build.mjs</code>.</p>` : ''}
  <header class="section hero">
    <p class="hud" data-arrive>${p.lenses.map(l => esc(lensLabel[l] ?? l)).join(' · ')}</p>
    <h1 class="display" data-headline>${esc(p.title)}</h1>
    <p class="lede" data-arrive style="--i:1">${esc(p.oneLiner)}</p>
    <dl class="meta" data-arrive style="--i:2">
      <div><dt class="hud">Role</dt><dd>${esc(p.role)}</dd></div>
      <div><dt class="hud">Timeline</dt><dd>${esc(p.timeline)}</dd></div>
      <div><dt class="hud">Stack</dt><dd>${p.stack.map(esc).join(', ')}</dd></div>
    </dl>
  </header>

  <section class="section metrics" aria-label="Outcomes">
    ${p.metrics.map((m, k) => `<div class="metric" data-arrive style="--i:${k}">
      <span class="metric__value" data-resolve>${esc(m.value)}</span>
      <span class="metric__label">${esc(m.label)}</span>
      <span class="hud">${esc(m.note)}</span>
    </div>`).join('\n    ')}
  </section>
${block('Problem', p.problem, 1)}${block('Approach', p.approach, 2)}
  <section class="assemble" aria-labelledby="h-system" style="--steps:${nodes.length}">
    <div class="assemble__stage" data-assemble>
      <p class="hud">03 — System</p>
      <h2 id="h-system" class="h2">${esc(p.system.caption)}</h2>
      <ol class="flow">${sysNodes}
      </ol>
      <p class="hud assemble__hint" aria-hidden="true">Scroll to build the system</p>
    </div>
  </section>
${block('Outcome', p.outcome, 4)}${block('What changed', p.decision, 5)}${block('Ethics & guardrails', p.ethics, 6)}
  ${p.links?.length ? `<section class="section links" aria-label="Links">${p.links.map(l => `<a class="pill" href="${esc(l.href)}">${roll(l.label)}</a>`).join('')}</section>` : ''}

  <a class="section next" href="${esc(next.slug)}.html" data-arrive data-track="project_next">
    <span class="hud">Next case study</span>
    <span class="display next__title">${esc(next.title)}</span>
  </a>
</main>
</body>
</html>
`;
}

fs.mkdirSync(path.join(root, 'projects'), { recursive: true });
fs.writeFileSync(path.join(root, 'case-studies.html'), caseStudies());
projects.forEach((p, i) => fs.writeFileSync(path.join(root, 'projects', `${p.slug}.html`), projectPage(p, i)));
// A project removed from the list loses its page too.
const keep = new Set(projects.map(p => `${p.slug}.html`));
for (const f of fs.readdirSync(path.join(root, 'projects'))) if (f.endsWith('.html') && !keep.has(f)) fs.unlinkSync(path.join(root, 'projects', f));
console.log(`Built case-studies.html and ${projects.length} project pages.`);

// ---------- the prototype (../prototype/index.html) ----------
// Text sits between <!--c:key--> and <!--/c--> markers; the code reads window.SITE. Both are rewritten in place.
const get = key => key.split('.').reduce((o, k) => o?.[k], site);
const protoPath = path.join(root, '../prototype/index.html');
let proto = fs.readFileSync(protoPath, 'utf8');
proto = proto.replace(/<!--c:([\w.]+)-->[\s\S]*?<!--\/c-->/g, (m, key) => {
  if (key === 'reel.counter') return `<!--c:${key}-->${esc(site.interface.selectedWork)} · 01 / ${pad(projects.length)}<!--/c-->`;
  if (key === 'comeBack.contact') {
    const c = site.comeBack;
    return `<!--c:${key}--><a class="hand" id="contact" href="${esc(c.contactLink || '#')}" role="button">${esc(c.contactLabel)}</a><!--/c-->`;
  }
  const v = get(key);
  need(v !== undefined, `the prototype asks for "${key}", which site.json does not have`);
  // In the headline, a | marks where the line breaks.
  if (key === 'opening.headline') return `<!--c:${key}-->${String(v).split('|').map(x => esc(x.trim())).join('<br>')}<!--/c-->`;
  return `<!--c:${key}-->${esc(v)}<!--/c-->`;
});
proto = proto.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(site.page.title)}</title>`);
proto = proto.replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(site.page.description)}">`);
// The reel gives each project its share of scrolling (1.2 screens by default: 5 projects = 600vh, as designed),
// and the 02 paragraph its scroll length.
proto = proto.replace(/(id="s02b"[^>]*style="height:)[\d.]+vh"/, `$1${+(projects.length * mr.screensPerProject * 100).toFixed(1)}vh"`);
proto = proto.replace(/(id="s02a"[^>]*style="height:)[\d.]+vh"/, `$1${+(mp.scrollLength * 100).toFixed(1)}vh"`);
const forPage = {
  stages: site.stages, networkLabels: site.networkLabels, interface: site.interface,
  motion,
  type: { interface: `${FONTS[type.fonts.interface].family}, ${FALLBACK.interface}` },
  style: { network: sn, labelSizes: style.labelSizes, textColours: Object.fromEntries(Object.entries(style.textColours).filter(([, v]) => v)) },
  projects: projects.map(p => ({
    t: p.title, o: p.oneLiner, slug: p.slug,
    l: (p.lenses || []).map(id => (lensLabel[id] || id).toUpperCase()),
    m: (p.metrics || []).slice(0, 3).map(x => [x.value, String(x.label).toUpperCase()])
  }))
};
const json = JSON.stringify(forPage).replace(/</g, '\\u003c');
proto = proto.replace(/(<script id="site-content">[^\n]*\n)window\.SITE=[^\n]*;\n/, (m, a) => `${a}window.SITE=${json};\n`);
need(proto.includes(`window.SITE=${json};`), 'could not find the content block in the prototype');
// The generated stylesheet: sizes as CSS variables, and a colour rule for each text element given its own colour.
const COLOUR_TARGETS = {
  openingHeadline: '#s01 h1', secondLine: '#s01 .line2', stageHeadings: '#s03 h2,#s04 h2,#s05 h2', paragraph: '.words',
  bodyText: '.lede:not(.line2)', projectTitles: '.card h2', metricNumbers: '.metrics b', handwrittenLinks: '.hand', logo: '.mark',
  soundButton: '.sound', stageMenu: '.menu button', progress: '.progress', journeyButton: '.profileBtn', readouts: '.readouts',
  scrollHint: '.hint', eyebrows: '.eyebrow', reelCounter: '.counter', chips: '.chips span', metricLabels: '.metrics small'
};
const fluid = f => f.smallest === f.largest ? `${f.smallest}px` : `clamp(${f.smallest}px,${f.grow}vw,${f.largest}px)`;
const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)).join(' ');
const vars = [
  ...Object.entries(style.textSizes).map(([k, f]) => `--fs-${k}:${fluid(f)}`),
  ...Object.entries(style.labelSizes).map(([k, v]) => `--ls-${k}:${v}px`),
  `--jp-bg:${rgb(style.journeyPanel.background)}`, `--jp-text:${style.journeyPanel.text}`,
  `--m-appear:${ma.duration}s`, `--m-gap:${ma.lineGap}s`, `--m-word:${mp.wordFade}s`, `--m-card:${mr.cardFade}s`, `--m-blur:${motion.fadeBlur}px`,
  `--ease:${EASINGS[motion.easing]}`,
  `--font-display:${FONTS[type.fonts.display].family},${FALLBACK.display}`, `--font-ui:${FONTS[type.fonts.interface].family},${FALLBACK.interface}`,
  `--font-hand:${FONTS[type.fonts.handwritten].family},${FALLBACK.handwritten}`, `--font-script:${FONTS[type.fonts.logoScript].family},${FALLBACK.logoScript}`,
  `--fw-display:${type.weights.display}`, `--fw-ui:${type.weights.interface}`, `--fw-strong:${type.weights.interfaceStrong}`,
  ...Object.entries(type.lineHeights).map(([k, v]) => `--lh-${k}:${v}`)
];
const colourRules = Object.entries(style.textColours).filter(([k, v]) => v && COLOUR_TARGETS[k]).map(([k, v]) => `${COLOUR_TARGETS[k]}{color:${v}}`);
// Switched off in motion.json: text that rises into view is simply shown.
if (!motion.switches.textAppear) colourRules.push('.rise{opacity:1;filter:none;transform:none;transition:none}');
const siteCss = `:root{${vars.join(';')}}` + (colourRules.length ? '\n' + colourRules.join('\n') : '');
proto = proto.replace(/(<style id="site-style">[^\n]*\n)[\s\S]*?<\/style>/, (m, a) => `${a}${siteCss}\n</style>`);
need(proto.includes(siteCss), 'could not find the generated style block in the prototype');
fs.writeFileSync(protoPath, proto);

// ---------- assets/stage-palettes.css (same colours, for anything outside the prototype) ----------
const css = `/* Signal stage palettes. Written by build.mjs from content/site.json (edit the colours there or in Pages CMS).
   Each stage section carries data-stage="01".."05"; components read only these variables. */
` + site.stages.map((st, i) => `[data-stage="${pad(i + 1)}"]{ /* ${st.name} */
  --stage-bg: ${st.background};
  --stage-text: ${st.text};
  --stage-accent: ${st.accent};
  --stage-shader-a: ${st.shaderA};
  --stage-shader-b: ${st.shaderB};
}`).join('\n') + '\n';
fs.writeFileSync(path.join(root, 'assets/stage-palettes.css'), css);
console.log(`Built the prototype's content (${projects.length} projects, ${site.networkLabels.length} labels) and stage-palettes.css.`);
