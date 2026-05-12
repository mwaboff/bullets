# Resume Bullets — Technical Specification

A static GitHub Pages site that displays a personal library of resume bullet points with tag-based filtering, search, and a "selected bullets" panel for mix-and-match resume assembly. The site is data-driven by a single YAML file so the bullets are easy to edit and version-control.

## Goals

- Single source of truth for resume bullets in `bullets.yaml`.
- Browseable on GitHub Pages with filter + search + copy-to-clipboard.
- Zero build step. Edit YAML, push to `main`, site updates.
- Public repo, public Pages. No credentials, no secrets.

## Non-goals

- No authentication, accounts, or backend.
- No PDF/DOCX export in v1 (mentioned as a possible v2 enhancement).
- No editing of bullets through the UI — YAML is edited directly.

## Repository Structure

```
resume-bullets/
├── bullets.yaml      # source of truth — the only file the user edits regularly
├── index.html        # page shell
├── app.js            # load YAML, render list, filter/search/select/copy
├── styles.css        # all styling
├── README.md         # how to add bullets, how Pages is configured
└── .gitignore
```

No package.json, no node_modules, no framework. Everything runs in the browser.

## Data Model

`bullets.yaml` is a YAML list of bullet objects. Schema:

```yaml
- id: deploy-pipeline-2023            # required, unique, kebab-case
  text: >                             # required, the bullet text
    Led migration of 12-service monolith to microservices,
    cutting deploy time from 45 min to 4 min.
  tags: [leadership, infrastructure, python]   # required, array of strings
  role: senior-engineer                # optional
  company: acme                        # optional, NOT rendered by default (see Privacy)
  year: 2023                           # optional, integer
  variants:                            # optional, alternate phrasings
    - "Cut deploy time 11× by leading a 12-service microservices migration."
```

### Schema rules

- `id` must be unique; the app should warn in the console if duplicates are found and skip the duplicates.
- `tags` should be lowercase, kebab-case. The app derives the full tag list from the data (no separate registry).
- Any unknown fields should be preserved silently — don't validate strictly. This lets the user add fields freely.

### Sample data (include 6–8 entries in the starter file)

Mix tags across skill areas (`python`, `sql`, `react`) and themes (`leadership`, `metrics`, `cost-savings`, `cross-functional`) so filtering is demonstrable out of the box.

## Functional Requirements

### Loading
1. On page load, fetch `bullets.yaml` and parse with [`js-yaml`](https://github.com/nodeca/js-yaml) loaded from a CDN (jsDelivr, pinned version).
2. Show a loading state until the YAML resolves.
3. On parse failure, show a visible error with the YAML error message so the user can fix their file.

### Top bar
- **Search box**: case-insensitive substring match against `text` (and `variants` if present). Updates results as the user types (debounced ~150ms).
- **Tag chips**: derived from the union of all tags in the data, sorted alphabetically. Each chip toggles on click. Multiple selected tags use **AND** semantics (a bullet must have all selected tags to appear). A "clear" affordance resets all filters.
- **Counter**: "Showing X of Y bullets."

### Bullet list (left column)
Each bullet row contains:
- A checkbox (toggles inclusion in the Selected panel).
- The bullet text. If `variants` exist, show a small toggle to cycle through them; the variant currently visible is what gets copied/selected.
- The tag chips for that bullet (clicking one adds it to the active filter).
- A "Copy" button that copies the currently visible text to the clipboard and shows a brief "Copied" confirmation.

### Selected panel (right column)
- Lists the bullets the user has checked, in the order they were checked.
- Supports drag-to-reorder (HTML5 drag-and-drop is fine; no library needed).
- "Copy all" button copies the selected bullets as a newline-separated list, each prefixed with `• ` (bullet character + space).
- "Clear selection" button.
- Persist selection in `localStorage` so a page reload doesn't lose it.

### Responsive behavior
- Two-column layout on viewports ≥ 900px.
- On smaller viewports, the Selected panel collapses into a button at the bottom of the screen showing the count (e.g. "3 selected"). Tapping opens it as a full-screen overlay.

## UI / Visual Design

Match implementation complexity to a refined, restrained aesthetic — this is a personal tool, not a marketing page.

- **Type**: pair a distinctive but readable serif or display font for headings with a clean sans for body. Avoid the Inter/Roboto/Arial defaults. Reasonable picks: Fraunces, Newsreader, or Instrument Serif paired with IBM Plex Sans, Geist, or Söhne. Load via Google Fonts or Fontsource.
- **Color**: light theme by default with a subtle accent (a single non-purple accent — e.g. terracotta, ink-blue, forest, or amber). Provide a `prefers-color-scheme: dark` variant via CSS variables.
- **Density**: comfortable but not airy — this is a working tool, not a brochure. Aim for ~16–18 bullets visible on a laptop screen at default zoom.
- **Tag chips**: small, rounded, low-contrast when inactive; clear accent when active.
- **Motion**: keep it minimal. Subtle fade on filter change, subtle scale on copy confirmation. No splashy entrance animations.

## Technical Choices

- **No build step.** Plain HTML, CSS, and an ES module `app.js`.
- **YAML parsing**: `js-yaml` from a pinned jsDelivr URL, e.g. `https://cdn.jsdelivr.net/npm/js-yaml@4.1.0/dist/js-yaml.min.js`.
- **Fetching**: `fetch('bullets.yaml')` then `jsyaml.load(text)`. Works on GitHub Pages because the YAML is served as a static file alongside the HTML.
- **State**: a single in-memory object holds filters, selection, and the parsed bullets. Re-render the list and selected panel on any state change. No framework needed — keep DOM updates straightforward (innerHTML rebuild on the filtered list is fine at this scale; a few hundred bullets max).
- **Clipboard**: `navigator.clipboard.writeText`. Fall back to a `document.execCommand('copy')` path only if needed.
- **Persistence**: `localStorage` keys `rb.selected` (array of bullet IDs) and `rb.variants` (map from bullet ID → variant index).

## File-by-File Specs

### `index.html`
- Standard HTML5 doc, viewport meta, page title "Resume Bullets".
- Loads `styles.css`, the js-yaml CDN script, and `app.js` (as `type="module"`).
- Markup: header with title + search input + tag chip container; main with two-column flex/grid layout — `#bullet-list` on the left, `#selected-panel` on the right.

### `app.js`
- Top-level: fetch YAML, parse, normalize (dedupe IDs, build tag set), restore from localStorage, render.
- Functions to implement: `loadBullets()`, `render()`, `renderBulletList()`, `renderSelectedPanel()`, `renderTagChips()`, `toggleTag(tag)`, `toggleSelected(id)`, `copyText(text)`, `currentText(bullet)`, `matches(bullet, query, activeTags)`, `persist()`.
- Debounce search input.

### `styles.css`
- CSS variables at `:root` for colors, spacing, type scale, radii.
- Dark mode block under `@media (prefers-color-scheme: dark)` overriding the variables.
- No frameworks (no Tailwind, Bootstrap). Plain CSS.

### `README.md`
Brief setup and editing guide:
- How to add a bullet (paste the YAML schema, give an example).
- How to add a tag (just use it — they're auto-discovered).
- How GitHub Pages is configured (Settings → Pages → Deploy from `main` branch, root folder).
- Local preview: `python3 -m http.server` then open `http://localhost:8000`. (Direct file:// won't work because of the `fetch` call.)
- Privacy note (see below).

### `.gitignore`
- `.DS_Store`, editor folders. Nothing else needed.

## GitHub Pages Setup

1. Push the repo to GitHub as a public repository named `resume-bullets`.
2. Settings → Pages → Source: "Deploy from a branch", Branch: `main`, Folder: `/ (root)`.
3. Wait ~1 minute, then site is live at `https://<username>.github.io/resume-bullets/`.

No GitHub Actions, no Jekyll config. The default Pages build will serve the static files as-is. (If Jekyll's defaults strip anything we need, add an empty `.nojekyll` file to disable Jekyll.)

## Privacy and Content Hygiene

This repo will be public and indexed by search engines. The README should remind the user to:

- Generalize confidential metrics (percentages are usually fine; raw dollar/headcount figures often aren't).
- Omit or pseudonymize company names in bullets that would breach an NDA. The `company` field exists for the user's own reference and is **not rendered in the UI** by default.
- Avoid anything covered by an employment agreement they haven't checked.

## Acceptance Criteria

- [ ] Opening the deployed Pages URL renders all bullets from `bullets.yaml`.
- [ ] Typing in the search box filters bullets in real time.
- [ ] Clicking a tag chip filters to bullets containing that tag; clicking multiple tag chips uses AND logic.
- [ ] Each bullet has a working Copy button that places the bullet text on the clipboard.
- [ ] Checking bullets adds them to the Selected panel; unchecking removes them.
- [ ] Selected bullets can be reordered by drag.
- [ ] "Copy all" copies the selected bullets, one per line, each prefixed with `• `.
- [ ] Selection survives a page reload (via localStorage).
- [ ] Editing `bullets.yaml`, committing, and pushing causes the live site to reflect the change within a couple of minutes.
- [ ] Malformed YAML produces a visible, informative error rather than a blank page.
- [ ] Layout collapses cleanly on a 375px-wide viewport.

## Possible v2 Enhancements (out of scope for initial build)

- Export selected bullets as Markdown, DOCX, or PDF.
- Saved "presets" (named groups of selections for different target roles).
- Tag categories (skills vs themes) with separate filter rows.
- Shareable URL that encodes the current filter + selection.
