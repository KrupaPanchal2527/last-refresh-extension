# Last Refresh — Chrome Extension Plan

Show, on every webpage, how long ago its content was last refreshed, so users don't act on stale data.

## Decisions

| Topic | Decision |
|---|---|
| What counts as a "refresh" | Full page load/reload **and** in-app (SPA) navigation via `pushState`/`replaceState` |
| Display | Floating pill on the page only (no toolbar badge) |
| Staleness | Default thresholds + per-site overrides |
| Stack | TypeScript + Vite (`@crxjs/vite-plugin`), Manifest V3 |

## How freshness is determined

**Effective freshness time** = the best estimate of when the content on screen was produced.

1. **Full page load** (content script, `document_start`)
   - `performance.getEntriesByType('navigation')[0]` → `type` (`navigate` | `reload` | `back_forward` | `prerender`).
   - Base time = `performance.timeOrigin` (+ `activationStart` for prerendered pages, so the time reflects when the user actually saw the page).
2. **Cache correction** (background service worker)
   - `chrome.webRequest.onHeadersReceived` for `main_frame` → store `Date`, `Age`, `Last-Modified` per tab.
   - If the document came from cache (`transferSize === 0`, or `back_forward`), effective time = `Date − Age` instead of load time. This catches session restore and back-button views that are secretly hours old.
3. **Back/forward cache**: `pageshow` with `persisted === true` → **keep** the original timestamp (data hasn't changed).
4. **In-app navigation** (background service worker)
   - `chrome.webNavigation.onHistoryStateUpdated` → message the tab → reset to `Date.now()`, labelled "Navigated" (vs "Loaded") so it's honest about what happened.
   - Hash-only changes (`onReferenceFragmentUpdated`, e.g. `#section-2`) do **not** reset.

Pill label examples: `Loaded 3m ago` · `Navigated 40m ago` · `Cached copy · 5h old`.

## Staleness rules

- Defaults: **fresh** < 15 min (green) · **ageing** < 2 h (amber) · **stale** ≥ 2 h (red).
- Per-site overrides by hostname pattern, e.g. `*.tradingview.com` → stale after 1 min; `developer.mozilla.org` → stale after 7 days.
- Most specific matching rule wins; stored in `chrome.storage.sync`.

## Architecture

```
src/
  manifest.ts            MV3 manifest (CRXJS)
  background/index.ts    webRequest header capture, webNavigation SPA events, per-tab state
  content/index.ts       timestamp engine, visibility handling, message listener
  content/pill.ts        Shadow-DOM pill UI (drag, minimise, hide on this site)
  shared/freshness.ts    pure functions: effective time, age formatting, threshold matching
  shared/settings.ts     typed storage access + defaults
  options/               options page: thresholds, per-site rules, blocklist, pill position
```

Permissions: `storage`, `webRequest`, `webNavigation`, host permission `<all_urls>`.
Clicking the toolbar icon opens the options page (no badge display).

## Edge cases

| Case | Handling |
|---|---|
| `chrome://`, Web Store, built-in PDF viewer | Can't inject — nothing shown (known limitation) |
| Laptop sleep / tab open for days | Age computed from wall clock on each update, so it jumps correctly after wake |
| System clock moved backwards | Clamp negative ages to 0 |
| Background-tab timer throttling | Recompute on `visibilitychange` and `focus`, plus a 30 s tick while visible |
| Session restore / back button | Cache correction (above) |
| Discarded tab revived | It genuinely reloads → fresh, correct |
| `<meta refresh>` / auto-reload pages | Real navigation → resets automatically |
| iframes | Top frame only (`all_frames: false`) |
| Site CSS clashing | Shadow DOM, max z-index, `all: initial` |
| Fullscreen video / printing | Hide in `:fullscreen` and `@media print` |
| Pill covering site controls | Draggable, minimisable, per-site hide; position remembered |
| Missing `Date` header | Fall back to load time |
| Privacy | All data stays local; no network calls |

## Milestones

1. **Scaffold** — Vite + CRXJS + TS, loads in Chrome as unpacked extension.
2. **Core timing** — content script computes load time, pill shows "Loaded Xm ago".
3. **Cache correction** — background header capture + back/forward handling.
4. **SPA navigation** — `onHistoryStateUpdated` reset.
5. **Staleness** — default thresholds + colours.
6. **Options page** — per-site rules, blocklist, position.
7. **Polish** — fullscreen/print hiding, drag, icons, local test page covering each edge case.

## Later / maybe

- Optional "last data activity" signal (fetch/XHR observer) for live dashboards.
- Warning when copying text from a stale page.
- Chrome Web Store release.
