// Motion for the case studies pages. Values: motion-tokens.json.
// A plain script (not a module) so the pages also work when opened straight from the folder (file://).
(() => {
'use strict';
// Reduced motion, or motion switched off for these pages in content/motion.json (data-motion="off" on <html>).
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off';
const easeOutCubic = t => 1 - (1 - t) ** 3;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- Analytics stub: swap for GA4 / PostHog later ----------
function track(event, props = {}) {
  (window.dataLayer = window.dataLayer || []).push({ event, ...props });
}

// ---------- Explored state (per browser; optional) ----------
const KEY = 'cs-explored';
const readSeen = () => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return new Set(); } };
const writeSeen = s => { try { localStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* storage unavailable */ } };

// ---------- Pattern 2: Headline (split words, keep text accessible) ----------
function splitWords(el) {
  if (el.dataset.split) return;
  el.dataset.split = '1';
  el.setAttribute('aria-label', el.textContent.trim());
  const words = el.textContent.trim().split(/\s+/);
  el.innerHTML = words.map((w, i) => `<span class="w" aria-hidden="true" style="--i:${i}">${w.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))}</span>`).join(' ');
}

// ---------- Pattern 5: Resolve (scramble 600 ms, then settle left→right over 900 ms) ----------
const GLYPHS = '0123456789';
function resolve(el) {
  const final = el.textContent;
  if (reduced) return;
  el.setAttribute('aria-label', final);
  const isDigit = c => /\d/.test(c);
  const t0 = performance.now(), scrambleMs = 600, settleMs = 900;
  const frame = now => {
    const t = now - t0;
    const settled = t < scrambleMs ? 0 : Math.floor(easeOutCubic(clamp((t - scrambleMs) / settleMs)) * final.length);
    el.textContent = [...final].map((c, i) => (i < settled || !isDigit(c)) ? c : GLYPHS[(Math.random() * 10) | 0]).join('');
    if (t < scrambleMs + settleMs) requestAnimationFrame(frame);
    else el.textContent = final;
  };
  requestAnimationFrame(frame);
}

// ---------- Patterns 1, 2, 5: trigger on enter (threshold 0.15, once) ----------
$$('[data-headline]').forEach(splitWords);
const io = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    e.target.classList.add('is-in');
    if (e.target.hasAttribute('data-resolve')) resolve(e.target);
    io.unobserve(e.target);
  }
}, { threshold: 0.15 });
$$('[data-arrive], [data-headline], [data-resolve], .map').forEach(el => io.observe(el));

// ---------- Case studies section: lens filter (Shift), index (list ↔ map), explored counter ----------
const index = document.querySelector('[data-index]');
if (index) {
  const cards = $$('.card', index);
  const markers = $$('.marker');
  const chips = $$('[data-lens-btn]');
  const seen = readSeen();
  const exploredEl = document.querySelector('[data-explored]');

  const paintSeen = () => {
    const slugs = new Set(cards.map(c => c.dataset.slug));
    const n = [...seen].filter(s => slugs.has(s)).length;
    if (exploredEl) exploredEl.textContent = n;
    cards.forEach(c => c.classList.toggle('is-seen', seen.has(c.dataset.slug)));
    markers.forEach(m => m.classList.toggle('is-seen', seen.has(m.dataset.slug)));
  };
  paintSeen();

  const setActive = slug => {
    cards.forEach(c => c.classList.toggle('is-active', c.dataset.slug === slug));
    markers.forEach(m => m.classList.toggle('is-active', m.dataset.slug === slug));
  };
  cards.forEach(c => {
    const link = c.querySelector('a');
    link.addEventListener('pointerenter', () => setActive(c.dataset.slug));
    link.addEventListener('focus', () => setActive(c.dataset.slug));
    link.addEventListener('click', () => track('project_open', { slug: c.dataset.slug, from: 'list' }));
  });
  markers.forEach(m => {
    m.addEventListener('pointerenter', () => setActive(m.dataset.slug));
    m.addEventListener('focus', () => setActive(m.dataset.slug));
    m.addEventListener('click', () => track('project_open', { slug: m.dataset.slug, from: 'map' }));
  });
  index.addEventListener('pointerleave', () => setActive(null));

  // Arrow keys move through visible cards
  index.addEventListener('keydown', e => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    const links = cards.filter(c => !c.hidden).map(c => c.querySelector('a'));
    const i = links.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    links[clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, links.length - 1)].focus();
  });

  // Lens filter
  const dur = reduced ? 0 : 400; // --dur-ui
  const applyLens = (lens, fromUser) => {
    chips.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lensBtn === lens)));
    const match = el => lens === 'all' || el.dataset.lens.split(' ').includes(lens);
    markers.forEach(m => m.classList.toggle('is-dim', !match(m)));
    cards.forEach(c => {
      if (match(c)) {
        if (c.hidden) { c.hidden = false; c.classList.add('is-out'); requestAnimationFrame(() => requestAnimationFrame(() => c.classList.remove('is-out'))); }
      } else if (!c.hidden) {
        c.classList.add('is-out');
        setTimeout(() => { if (c.classList.contains('is-out')) c.hidden = true; }, dur);
      }
    });
    const url = new URL(location.href);
    lens === 'all' ? url.searchParams.delete('for') : url.searchParams.set('for', lens);
    history.replaceState(null, '', url);
    if (fromUser) track('lens_change', { lens });
  };
  chips.forEach(b => b.addEventListener('click', () => applyLens(b.dataset.lensBtn, true)));
  const initial = new URLSearchParams(location.search).get('for');
  if (initial && chips.some(b => b.dataset.lensBtn === initial)) applyLens(initial, false);
}

// ---------- Project page: mark explored, Assemble scroll progress ----------
const project = document.body.dataset.project;
if (project) {
  const seen = readSeen();
  seen.add(project);
  writeSeen(seen);
  track('project_view', { slug: project, explored: seen.size });
}

const stages = $$('[data-assemble]');
if (stages.length) {
  let ticking = false;
  const update = () => {
    ticking = false;
    for (const stage of stages) {
      const section = stage.parentElement;
      const r = section.getBoundingClientRect();
      const pinned = getComputedStyle(stage).position === 'sticky';
      // Pinned: progress through the extra scroll height. Not pinned (mobile): each step is revealed by the time it enters the screen.
      const p = pinned
        ? clamp(-r.top / Math.max(1, r.height - innerHeight))
        : clamp((innerHeight - r.top) / Math.max(1, r.height * 0.9));
      stage.style.setProperty('--p', p.toFixed(4));
    }
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  update();
}
window.track = track;
})();
