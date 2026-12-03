# RIVER MedTech AI — website

A one-page marketing and investor site (palette after river-ic.ru: deep navy, gold accent, light grey-green sections) for RIVER MedTech AI, the healthcare vertical of the RIVER ecosystem. It is a static site with no framework and no build step, so GitHub Pages serves the files exactly as they are in the repository.

Live URL (once Pages is enabled): https://ai-is-out-there.github.io/River-Biomed/

## Files

```
index.html                  page markup; every text has a data-i18n key
privacy.html                placeholder privacy policy (152-FZ)
favicon.svg, robots.txt, sitemap.xml, .nojekyll
assets/css/style.css
assets/js/main.js           i18n, counters, SVG charts, calculator, form
assets/js/hyperbolic.js     hyperbolic (Poincaré disk) map of FDA AI devices, loaded on demand
assets/data/*.json          all content and chart data (see below)
assets/img/                 mark.svg, og-image.png (social preview)
tools/i18n_sync.py          optional helper: checks translations, refreshes HTML fallback
tools/build_fda_graph.py    rebuilds assets/data/fda_graph.json from the FDA dataset CSV
tools/ar_isolate.py         keeps ranges and Latin codes in order inside Arabic (RTL) text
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
| `i18n.json` | Every interface text, in `ru`, `en`, `ar` and `ky`. The keys match `data-i18n="…"` attributes in `index.html`. |
| `stats.json` | Hero counters and the FDA-graph metrics. Labels can have plural forms (`one`/`few`/`many` for Russian, `one`/`other` for English), so the wording stays correct when a number changes. `type: "date"` takes an ISO date. |
| `fda_by_year.json` | Bar chart: AI 510(k) clearances by year, `partialYear`, source and as-of date. |
| `ru_clusters.json` | Horizontal bars: Russian device map by cluster. `focus: true` paints a bar in the accent colour. |
| `markets.json` | Export country cards, in display order. `highlight: true` marks the showcase market. |
| `portfolio.json` | Startup cards. **Only entries with `"published": true` are shown.** |
| `site.json` | Contacts (email, phone, address) and the `riverLogoApproved` switch. |
| `fda_graph.json` | Data for the hyperbolic map (1,302 devices). Generated — do not edit by hand (see below). |

Rules:

- Keep JSON valid: use double quotes and no trailing commas. To check, run `python3 -m json.tool assets/data/stats.json`.
- When you change texts in `i18n.json`, run `python3 tools/i18n_sync.py --write`. It checks that every key exists in both languages and copies the Russian texts into `index.html`, which search engines and visitors without JavaScript see. The site still works if you skip this step, because `main.js` applies `i18n.json` on load.
- To add a new text, add the key to both `ru` and `en` in `i18n.json`, then put `data-i18n="section.key"` on the element (use `data-i18n-html` if the text contains `<em>` or `<a>`, and `data-i18n-attr="aria-label:section.key"` for attributes).
- **Portfolio privacy:** `portfolio.json` is publicly downloadable even when `published` is `false`. Do not put a real company name into the file until that company has agreed to be named.

### Languages

The site has four languages: Russian (default), English, Arabic and Kyrgyz. The choice is stored in `localStorage`.

- Every text object in the JSON files has `ru`, `en`, `ar` and `ky`. If one is missing, the page falls back: Arabic → English, Kyrgyz → Russian. A new portfolio entry with only `ru`/`en` still displays in every language.
- Arabic switches the page to `dir="rtl"`. The CSS uses logical properties, so the layout mirrors. Charts keep a left-to-right axis on purpose. Numbers use Latin digits in every language, so figures read the same everywhere.
- After editing Arabic text, run `python3 tools/ar_isolate.py`. It wraps number ranges, `510(k)`, citations and section labels in invisible Unicode isolates (U+2066…U+2069), which keep their left-to-right order inside Arabic text. It is safe to run repeatedly.
- `python3 tools/i18n_sync.py` checks that every key exists in all four languages.
- To add a language: add it to `LANGS`, `LOCALES`, `FALLBACK` and `OG_LOCALES` in `main.js` (and `RTL` if needed), add a button in both `.lang-switch` groups in `index.html`, and add the texts to `i18n.json` and the other JSON files.

### Contact form (Formspree)

1. Create a form at https://formspree.io and copy its endpoint, for example `https://formspree.io/f/abcdwxyz`.
2. Set `FORM_ENDPOINT` at the top of `assets/js/main.js`.
3. Update the "Передача и хранение" section of `privacy.html` to name Formspree and say where it stores data.

While `FORM_ENDPOINT` is empty, the form shows «Форма не подключена» and offers a mailto: link built from the visitor's input. It never shows a success message unless Formspree confirms the request.

### RIVER logo

The site uses its own text wordmark and SVG mark. To add the official RIVER logo, put the approved file at `assets/img/river-logo.svg` and set `"riverLogoApproved": true` in `site.json`. It then appears in the footer as «Партнёр экосистемы».

### Hyperbolic FDA map

Section 05 shows every FDA AI device on a Poincaré disk, organised as FDA → clinical panel → product code → device. Each subtree gets an angular sector in proportion to its number of devices. Depth sets the radius, `rho = tanh(depth·ℓ/2)`, with older devices placed further out. Dragging applies a Möbius transform (focus + context), and edges are drawn as hyperbolic geodesics. Clicking a device highlights its predicate lineage. The method follows [D2718281828nis/Educational-Live-Demo](https://github.com/D2718281828nis/Educational-Live-Demo) (MIT), re-implemented in `assets/js/hyperbolic.js`. The script and its data load only when the visitor scrolls near the section.

To refresh the data after the FDA dataset changes:

```bash
curl -LO https://raw.githubusercontent.com/AI-is-out-there/FDA-AI-products-as-graph/main/datasets/dataset-FDA-med-graph.csv
python3 tools/build_fda_graph.py dataset-FDA-med-graph.csv
```

The script merges duplicate panel spellings and fails on any panel it has no translation for. Add the new panel to `PANELS` in the script. Cardiovascular and Neurology are marked as RIVER focus areas in `FOCUS`.

### Pilot calculator

The calculator follows the chain doctor time → diagnostics → economics:

- doctor-hours freed = studies × minutes per study × time reduction ÷ 60
- additional studies = hours freed × share reused × 60 ÷ (minutes × (1 − reduction))
- payroll savings = hours freed × (1 − share reused) × cost of a doctor-hour
- additional profit = additional studies × profit per study
- economic effect = savings + profit (AI implementation costs are not included)

Defaults are set in the `value` attributes of the inputs in `index.html`. The model is `calcModel()` in `main.js`, also available in the browser console as `window.RiverCalc`.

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
- [ ] **Calculator defaults:** 60,000 studies, 15 min, −30%, 1,500 ₽/h, 60% reused, 900 ₽ per extra study are illustrative. Replace them with figures you can defend.
- [ ] **Arabic and Kyrgyz review:** a native speaker should proofread `ar` and `ky` in `i18n.json` and the data files before launch, especially the medical and regulatory terms.
- [ ] **R&D kit link:** the footer link currently points to https://ai-is-out-there.github.io/. Confirm the URL.
