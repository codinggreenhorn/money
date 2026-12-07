# Daymark

Daymark is a mobile-first workout accountability app. It records daily workouts, tracks missed-day penalties and monthly freeze passes, celebrates a 30-day penalty-free reward, and keeps all data in your browser.

## Run locally

Open `index.html` from a local static web server. The site root routes to the workout app; the header's `扭蛋機` button opens the capsule-machine page. A server is needed for ES modules and the optional service worker; there is no build step or external runtime dependency. For example, from the `docs` folder run `python -m http.server 8000`, then open `http://localhost:8000/`.

## Deploy to GitHub Pages

Publish the repository's `docs` folder as the Pages source. The GitHub Pages root URL opens the workout app, and its `扭蛋機` button opens the capsule-machine page. App assets, manifest, and service worker use relative paths and work under a repository subpath.

## Backups and tests

Use Settings to export or restore a JSON backup. Browser storage is local to the current browser and device. Run the core rules tests from the repository root with `node docs/tests/logic.test.mjs`.