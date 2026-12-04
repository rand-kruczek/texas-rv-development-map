# Texas RV Market Intelligence

Source for [texas-rv-development-map.vercel.app](https://texas-rv-development-map.vercel.app/).

The site is a static map with three live data layers: RV/mobile-home developments, RV market impacts, and sales/for-sale comps. `index.html` is the whole application (markup, styles and script). `theme.css` and `layout-fix.css` add the responsive presentation, and `data-utils.js` holds the shared data and comp-calculator logic. Data remains in the existing Supabase project; this repository does not contain a private database key or a copy of the records.

## Run locally

From this directory, run `node tools/serve.mjs`, then open `http://127.0.0.1:8765/`. The map needs an internet connection for Leaflet tiles and the public read-only data API.

Run `node tools/smoke.mjs` for a quick static check before deployment.

## Deploy

Deploy this repository to the existing Vercel project `texas-rv-development-map`. Do not create a second project or change its public URL. Keep `index.html`, `data-utils.js`, `theme.css` and `layout-fix.css` together at the project root. The `.vercelignore` file excludes local tooling and development files.

## Features

- Address or coordinate search, custom radius and presets, layer filters, and map basemaps.
- Distance shown next to results and at the top of marker details after a search.
- Owner Market Snapshot for the searched radius.
- Right-click the map to copy coordinates.
- Export currently visible records as CSV and copy a shareable link to the current view.
- Independent layer loading: a temporary failure in one data source does not hide records from the others.
- Separate Sales Comps and On-Market Comps layers.
- Comp calculator that mirrors the owner's Excel workbook: subject units (default range 0.5x-2x) and acres (0.5x-3x), Strong / Possible / Watch scoring (1 pt units, 1 pt land, 1 pt NOI or cap; 2 pts for units when acres are blank), summary medians ($/unit, cap, price, $/acre) and the implied subject value.
- Comp filters for location (city / county / ZIP suggestions), property type (parks only by default; Land / Other optional), sale-date window, listing status, price range, minimum cap rate and priced-only, with sorting in either direction.
- Pick comps with the checkbox on each card and export just the picked comps (with the subject row and scores) to CSV. Picks are remembered in the browser.


## Scan reliability

See [SCAN_WORKFLOW.md](SCAN_WORKFLOW.md) for mandatory staging, write, read-back, browser verification, retry and audit steps. Run `node tools/data-tests.mjs` alongside the static smoke check. Keep `data-utils.js` with the three HTML/CSS assets when deploying.

## Deploying

The Vercel project is connected to this repository: every push to `main` deploys to production at https://texas-rv-development-map.vercel.app/ automatically, and other branches get preview URLs. No manual uploads are needed.
