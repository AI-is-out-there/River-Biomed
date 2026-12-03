# RIVER MedTech AI — website

A one-page marketing and investor site for RIVER MedTech AI, the healthcare vertical of the RIVER ecosystem. It is a static site with no framework and no build step, so GitHub Pages serves the files exactly as they are in the repository.

Live URL (once Pages is enabled): https://ai-is-out-there.github.io/River-Biomed/

## Files

```
index.html                  page markup; every text has a data-i18n key
privacy.html                placeholder privacy policy (152-FZ)
favicon.svg, robots.txt, sitemap.xml, .nojekyll
assets/css/style.css
assets/js/main.js           i18n, counters, SVG charts, calculator, form
assets/data/*.json          all content and chart data (see below)
assets/img/                 mark.svg, og-image.png (social preview)
assets/embed/               fda_network_graph_main.html (~5 MB, loaded on click)
tools/i18n_sync.py          optional helper: checks translations, refreshes HTML fallback
.github/workflows/pages.yml GitHub Pages deployment
```

## Preview locally

The page loads its JSON with `fetch`, so opening `index.html` from disk (`file://`) will not work. Start a local server instead:

```bash
python3 -m http.server 8000
# open http://localhost:8000/
```

## Editing content

All text and data live in `assets/data/`. Edit the JSON, reload the page, and you're done.

| File | What it holds |
|---|---|
| `i18n.json` | Every interface text, in `ru` and `en`. The keys match `data-i18n="…"` attributes in `index.html`. |
| `stats.json` | Hero counters and the FDA-graph metrics. Labels can have plural forms (`one`/`few`/`many` for Russian, `one`/`other` for English), so the wording stays correct when a number changes. `type: "date"` takes an ISO date. |
| `fda_by_year.json` | Bar chart: AI 510(k) clearances by year, `partialYear`, source and as-of date. |
| `ru_clusters.json` | Horizontal bars: Russian device map by cluster. `focus: true` paints a bar in the accent colour. |
| `markets.json` | Export country cards, in display order. `highlight: true` marks the showcase market. |
| `portfolio.json` | Startup cards. **Only entries with `"published": true` are shown.** |
| `site.json` | Contacts (email, phone, address) and the `riverLogoApproved` switch. |

Rules:

- Keep JSON valid: use double quotes and no trailing commas. To check, run `python3 -m json.tool assets/data/stats.json`.
- When you change texts in `i18n.json`, run `python3 tools/i18n_sync.py --write`. It checks that every key exists in both languages and copies the Russian texts into `index.html`, which search engines and visitors without JavaScript see. The site still works if you skip this step, because `main.js` applies `i18n.json` on load.
- To add a new text, add the key to both `ru` and `en` in `i18n.json`, then put `data-i18n="section.key"` on the element (use `data-i18n-html` if the text contains `<em>` or `<a>`, and `data-i18n-attr="aria-label:section.key"` for attributes).
- **Portfolio privacy:** `portfolio.json` is publicly downloadable even when `published` is `false`. Do not put a real company name into the file until that company has agreed to be named.

### Contact form (Formspree)

1. Create a form at https://formspree.io and copy its endpoint, for example `https://formspree.io/f/abcdwxyz`.
2. Set `FORM_ENDPOINT` at the top of `assets/js/main.js`.
3. Update the "Передача и хранение" section of `privacy.html` to name Formspree and say where it stores data.

While `FORM_ENDPOINT` is empty, the form shows «Форма не подключена» and offers a mailto: link built from the visitor's input. It never shows a success message unless Formspree confirms the request.

### RIVER logo

The site uses its own text wordmark and SVG mark. To add the official RIVER logo, put the approved file at `assets/img/river-logo.svg` and set `"riverLogoApproved": true` in `site.json`. It then appears in the footer as «Партнёр экосистемы».

### Interactive FDA graph

`assets/embed/fda_network_graph_main.html` is a copy of `code/fda_network_graph_main.html` from https://github.com/AI-is-out-there/FDA-AI-products-as-graph. To update it, download the new version over this file. It only loads when a visitor clicks «Открыть интерактивный граф».

## Deploy

1. Push to `main`.
2. Once only: in the GitHub repository, open **Settings → Pages → Build and deployment** and set **Source** to **GitHub Actions**.
3. The workflow `.github/workflows/pages.yml` checks the JSON and translations, then publishes the site. Progress is shown in the **Actions** tab.

If the site moves to another URL or a custom domain, update the canonical and `og:` URLs in `index.html` and `privacy.html`, and the URLs in `robots.txt` and `sitemap.xml`.

## Open TODOs

- [ ] **RIVER logo:** add `assets/img/river-logo.svg` and set `riverLogoApproved` only after RIVER approves.
- [ ] **Russian AI device count:** confirm `61` and its date (`stats.json` → `hero[1].footnote`).
- [ ] **Dates:** the FDA counter says Sep 2026, but the bar chart is labelled as of 29 Sep 2025 with 2025 partial. Confirm which is current.
- [ ] **Russian device map:** add the source name and as-of date (`ru_clusters.json`).
- [ ] **Market sizes:** add sources for the UAE, Vietnam and India figures (`markets.json` → `note`).
- [ ] **Quote:** replace the placeholder with an attributed, approved quote (`i18n.json` → `challenge.quote`, `challenge.quoteAuthor`).
- [ ] **Contacts:** approved email, phone and address (`site.json`).
- [ ] **Formspree:** set `FORM_ENDPOINT` in `main.js`.
- [ ] **Privacy policy:** replace the placeholder in `privacy.html` with a lawyer-reviewed version.
- [ ] **Startup consents:** fill in real data and set `published: true` for each company after written consent (`portfolio.json`).
- [ ] **R&D kit link:** the footer link currently points to https://ai-is-out-there.github.io/. Confirm the URL.
