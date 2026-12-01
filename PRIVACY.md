# Last Refresh privacy policy

_Last updated: 1 December 2026_

Last Refresh is a Chrome extension that shows how long ago the page you're looking at was loaded or refreshed.

## The short version

Last Refresh doesn't collect, sell or share any of your data. It has no servers, no analytics and no tracking. Everything it does happens inside your browser.

## What the extension reads, and why

- **The address of the page you're on.** The extension uses it to decide which of your site rules applies, whether you've hidden the pill on that site, and whether a single-page app has moved to a new view.
- **Three HTTP headers on the page's main document:** `Date`, `Age` and `Last-Modified`. They tell the extension when the server produced the copy you're seeing, so it can warn you about old copies served from a cache. It never reads cookies, page content, form data or any other headers. It never blocks or changes any request.

Header information is kept in memory for as long as the tab is open (in `chrome.storage.session`, which Chrome clears when the browser closes). It's never written to disk by the extension and never leaves your device.

## What the extension stores

- **Your settings:** thresholds, site rules, hidden sites and pill position. These are saved in `chrome.storage.sync`. If you've turned on Chrome sync, Chrome syncs them between your own devices through your Google account. The developer has no access to them.
- **Per-site pill corners** you choose by dragging the pill. These are saved in `chrome.storage.local` on your device only.

You can remove all of this at any time by uninstalling the extension, or by using "Reset to defaults" in its settings.

## What the extension never does

- Send any data to the developer or to any third party
- Use your data for advertising, profiling or credit decisions
- Load or run code from the internet

## Changes to this policy

If the extension's data practices ever change, this policy will be updated before the new version is published, and the date at the top will change.

## Contact

Questions about privacy: open an issue at https://github.com/KrupaPanchal2527/last-refresh-extension/issues.
