# Case studies (placeholder)

## Editing content without code (Pages CMS)
Everything editable lives in `content/`: `site.json` (words, stages, stage colours, network labels), `projects.json`, `style.json` (sizes and colours), `motion.json` (fade timings, animation switches, easing, drift speed) and `type.json` (fonts, weights, line heights). Edit them at https://app.pagescms.org (sign in with GitHub, open `ten-dao/momsherbs-agents`); the forms are set up in `../.pages.yml`. Save, and the live site rebuilds in about a minute.

Every save goes through the same checks before it can go live (`.github/workflows/deploy.yml`):
- `site/build.mjs` checks every value: hex colours, number ranges, contrast (stage text 4.5:1 and accents 3:1 on their background; text colours against all five stages), installed fonts and weights. A problem stops the build with one plain line, such as `stage 3 (HABIT) text colour: #cccccc on #f8e2e5 is 1.30:1; needs at least 4.5:1`.
- `npm run provenance`: banned terms in files and commit messages.
- `npm run check:links`: broken links in the built site.
- `npm run check:site`: axe (WCAG 2.2 AA) on every page at desktop, phone and reduced motion, plus script errors. Issues already on the site are listed in `tests/axe-known.json`; anything new, or a listed issue getting worse, fails.

If a check fails, the deploy stops with the message under the repo's Actions tab and the live site keeps its last good version. Run everything locally with `npm ci` then `npm run check` (`CHROME_PATH=/path/to/chrome` to use your own Chrome).

To see edits on your own computer, pull the change and run `npm run build` from the repo root.

Static HTML generated from one JSON file. No framework, no build tools beyond Node.

## Add or replace a project
1. Edit `content/projects.json` (or use Pages CMS, above). Copy a project block, then fill in:
   - `title`, `oneLiner`, `role`, `timeline`, `stack`
   - `lenses`: any of `architecture`, `web-growth`, `evaluation`, `analytics`
   - `metrics`: the first one also shows on the case-study card
   - `problem`, `approach`, `outcome`, `decision`, `ethics` (an empty string hides that section)
   - `system.nodes`: 3-6 steps for the scroll-built diagram
   - `map`: x/y position (0-100) of its marker on the map
   - `"placeholder": false` removes the badge and the banner
2. Run `node build.mjs` (also updates the prototype's reel).
3. Open `case-studies.html` through any local server (for example `npx serve .`).

## What's in it
- `case-studies.html`: the section. Lens filter (also via `?for=evaluation` etc.), list linked to the map, "Explored n/5" counter, arrow-key navigation.
- `projects/<slug>.html`: the project page. Headline, metrics that resolve, a system diagram that builds as you scroll, then outcome, what changed, ethics, and the next project.
- `assets/motion-tokens.css`: the shared motion tokens.
- `assets/styles.css`: the top block marked "Brand slot" holds colours, fonts and radius. Swap in your style there.
- `assets/motion.js`: the motion patterns plus an analytics stub (`window.dataLayer` events `lens_change`, `project_open`, `project_view`) ready for GA4 or PostHog.

## Checked (2026-12-08)
Desktop 1440 and mobile 375. axe: 0 violations on both pages. No console errors. Readable with JavaScript off. Reduced motion shows text immediately (200 ms fades, no blur).
