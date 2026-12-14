# Daymark

Daymark is a mobile-first workout accountability app. It records daily workouts, tracks missed-day penalties and monthly freeze passes, celebrates a penalty-free monthly reward, and keeps all data in your browser.

## Run locally

Open the app through a local static web server. A server is needed for ES modules and the optional service worker; there is no build step or external runtime dependency. From the repository root, run `py -m http.server 8000 --directory docs`; alternatively, change into `docs` and run `py -m http.server 8000`. Then open `http://localhost:8000/`.

The normal URL is the **Production** version. Open `http://localhost:8000/workout.html?test=1` for the **Test** version. Test mode uses a separate local-storage key, so its workouts, penalties, and rewards do not change production data. Use the version link on the setup screen or dashboard footer to switch; the capsule page also provides a version link and keeps the selected mode.

## Deploy to GitHub Pages

Publish the repository's `docs` folder as the Pages source. The GitHub Pages root URL opens the workout app, and its `扭蛋機` button opens the capsule-machine page. App assets, manifest, and service worker use relative paths and work under a repository subpath.

## Backups and tests

Use Settings to export or restore a JSON backup. Browser storage is local to the current browser and device. Run the core rules tests from the repository root with `node docs/tests/logic.test.mjs`.