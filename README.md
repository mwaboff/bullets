# The Ledger

A small static site for browsing, filtering, and drafting resume bullets. It
reads everything from `bullets.yaml`, runs entirely in the browser, and ships
on GitHub Pages with no build step.

## Editing bullets

Open `bullets.yaml` and add an entry to the top-level list. The full schema:

```yaml
- id: my-bullet-id              # required, unique, kebab-case
  text: >-                      # required, the bullet text
    What you did and the result you delivered, in one sentence.
  tags: [python, leadership]    # required, lowercase kebab-case strings
  role: senior-engineer         # optional, also exposed as a filter
  company: acme                 # optional, also exposed as a filter
  year: 2024                    # optional, integer
  variants:                     # optional alternate phrasings
    - "A shorter, punchier version."
    - "Same point with a different metric emphasized."
```

Things worth knowing:

- **Tags, companies, and roles are auto-discovered.** Whatever values appear
  in the YAML become filter chips. No registry to maintain.
- **Filter logic.** Tag chips use AND across selections (a bullet must have
  *all* selected tags). Company and Role chips use OR within each row
  (a bullet matches if its value is in the selected set). All three rows
  combine with AND.
- **Variants** keep alternate phrasings inline; the row gets a small toggle
  to cycle through them. The visible one is what gets copied/drafted.
- **Click the card to draft.** Anywhere on a bullet card toggles it into
  the Drafted panel — except the tag chips, variant toggle, and Copy button,
  which keep their own behavior. Keyboard: focus a card, press Space or Enter.
- **Unknown fields are preserved silently.** Add whatever you want
  (`audience`, `notes`, etc.) — the app ignores fields it doesn't recognize.
- **Duplicate IDs** are skipped after the first occurrence and logged as
  a console warning.

## Local preview

The app uses `fetch()` to load `bullets.yaml`, so opening `index.html`
directly via `file://` will fail. Run a local server:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Any other static server works too (`npx serve`, `caddy file-server`, etc.).

## GitHub Pages setup

1. Push this repo to GitHub as a **public** repository.
2. Go to **Settings → Pages**.
3. Source: **Deploy from a branch**.
4. Branch: **main**, folder: **/ (root)**. Save.
5. Wait about a minute. The site is live at
   `https://<your-username>.github.io/<repo-name>/`.

The empty `.nojekyll` file tells Pages to skip Jekyll processing and serve
files as-is. Every commit to `main` redeploys automatically.

## Privacy

This repo is public and indexed by search engines. Both the rendered site and
the raw `bullets.yaml` are visible to anyone — so:

- **Generalize confidential metrics.** Percentages are usually fine; raw
  dollar amounts, headcount numbers, and customer counts often aren't.
- **Pseudonymize or omit company names** for anything under NDA. The
  `company` field is not stamped onto each bullet, but it *is* listed in
  the Company filter row at the top of the page — and the raw `bullets.yaml`
  itself is public — so anything you put in `company` is effectively public.
- **Re-read your employment agreements** if you're unsure whether a project
  detail can be shared.

If a bullet feels borderline, leave it out.

## Layout

- On screens ≥ 900px wide, the bullet list is on the left and the Drafted
  panel is on the right.
- On narrower screens, the Drafted panel collapses; a button at the bottom
  opens it as a full-screen overlay.
- The search box matches against `text` and any `variants`
  (case-insensitive substring), and updates as you type.
