<img src="assets/logo.svg" width="96" alt="Last Refresh logo: a clock dial whose ring runs green, amber, red">

# Last Refresh

A Chrome extension that shows, on every page, how long ago its content was last refreshed. See [PLAN.md](PLAN.md) for the design.

## Publishing

See [PUBLISHING.md](PUBLISHING.md). Store copy and graphics are in [`store/`](store/), and the privacy policy is [docs/privacy.md](docs/privacy.md), published at https://krupapanchal2527.github.io/last-refresh-extension/privacy.html.

## Develop

```bash
npm install
npm run build        # outputs dist/
npm test             # unit tests for the freshness logic
npm run icons        # render assets/logo*.svg to public/icons/*.png
npm run store-assets # render Chrome Web Store graphics into store/
npm run package      # build + zip for upload, into release/
npm run test-page    # http://localhost:5174 — content script on a test page (?age=3h fakes an old page, ?cached=5h fakes a cache hit)
```

## Load in Chrome

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick the `dist/` folder.
3. After rebuilding, click the reload icon on the extension card, then refresh your tabs.

## Manual checks in real Chrome

After `npm run build`, reload the extension in `chrome://extensions`, then refresh any open tabs.

**Timing**
- [ ] Open any site: the pill reads `Loaded <1m ago`. Press Cmd+R and it reads `Reloaded <1m ago`.
- [ ] Hover the pill to see the exact times and which rule applies.
- [ ] Leave a tab in the background for a while, then switch back: the age is correct straight away.
- [ ] Sleep the laptop, wake it: the age jumps to the right value.

**Cached copies**
- [ ] On a news site, open an article, wait a few minutes, press Back. From Chrome's HTTP cache the pill reads `Cached copy · Xm old`. From the back/forward cache it keeps the original `Loaded … ago`.

**Single-page apps**
- [ ] On GitHub or YouTube, click to another view: `Navigated <1m ago`.
- [ ] Click a `#section` link on a page: the time does not reset.

**Pill**
- [ ] Click toggles between the full label and a dot.
- [ ] Drag it to another corner: it snaps there and stays there for that site after reloading. Other sites keep the default corner.
- [ ] Hover, click ×: `Hidden on <site> · Undo`. Undo restores it. Not undoing hides it on that site, and the site appears under "Hide on these sites" in settings.
- [ ] Fullscreen a video: the pill hides. Print preview: no pill.
- [ ] Minimise the pill on a page with a 1-minute stale rule: it pops back open when the page turns stale.

**Pages it should leave alone**
- [ ] `chrome://` pages, the Chrome Web Store, the built-in PDF viewer: no pill. Chrome doesn't allow extensions there.
- [ ] An `.svg` file opened directly: no pill, and the image isn't affected.

**Settings**
- [ ] The toolbar icon opens settings. Changes apply to open tabs without reloading.
- [ ] Service-worker logs: `chrome://extensions` → Last Refresh → "service worker".

## Settings

Click the Last Refresh icon in the toolbar (or right-click it → Options) to open the settings page:

- **Default thresholds:** amber after 15 min, red after 2 h unless changed.
- **Site rules:** per-site limits. `example.com` covers its subdomains, `github.com/my-org` narrows to a path, and the most specific match wins.
- **Hide on these sites:** the pill never appears there.
- **Pill position:** the default corner. Dragging the pill on a page overrides it for that site, and settings can forget those per-site corners.

Changes save automatically once every field is valid, and open tabs update immediately. A local copy of the page for development is at `http://localhost:5174/options.html` (`npm run test-page`).
