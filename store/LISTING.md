# Chrome Web Store listing

Copy for each field in the developer dashboard. Edit freely; the length limits noted are the store's.

## Store listing tab

**Name:** Last Refresh (taken from the manifest)

**Summary** (from the manifest `description`, max 132 characters, currently 98):

> Shows how long ago the page you are looking at was last refreshed, so you never act on stale data.

**Category:** Productivity (choose whatever fits best from the dashboard's list)

**Language:** English

**Description:**

```
Last Refresh puts a small badge on every page showing how long ago it was loaded, so you can tell at a glance whether you're looking at fresh information or something hours old.

It's for anyone who keeps tabs open all day: dashboards, reports, prices, status pages, tickets, docs. Before you quote a number or act on it, the badge tells you how old it is.

WHAT IT SHOWS
• "Loaded 12m ago", "Reloaded 3m ago" or "Revisited 1h ago", updated as time passes
• Green while a page is fresh, amber as it ages, red once it's stale
• "Cached copy · 5h old" when Chrome or a CDN served you an old copy instead of a fresh one, even if you only just opened the tab
• "Navigated <1m ago" when a web app or dashboard switches view without reloading the page
• Hover for exact times and which rule applies

YOUR RULES
• Choose when a page turns amber and red: 15 minutes and 2 hours by default
• Set stricter or looser limits per site, e.g. 5 minutes for a trading dashboard or a day for documentation
• Hide the badge on sites where you don't need it, straight from the badge
• Drag the badge to any corner, and it remembers the corner for each site

PRIVATE BY DESIGN
• No accounts, no servers, no analytics
• Nothing you browse leaves your browser
• Open settings by clicking the toolbar icon
```

**Graphics** (all in this folder, regenerate with `npm run store-assets`):

| Field | File |
|---|---|
| Store icon (128×128) | `icon-128.png` |
| Screenshots (1280×800) | `screenshot-1-stale.png`, `screenshot-2-cached.png`, `screenshot-3-spa.png`, `screenshot-4-settings.png` |
| Small promo tile (440×280) | `promo-small.png` |
| Marquee promo tile (1400×560) | `promo-marquee.png` |

**Homepage URL:** https://github.com/KrupaPanchal2527/last-refresh-extension

**Support URL:** https://github.com/KrupaPanchal2527/last-refresh-extension/issues

## Privacy practices tab

**Single purpose:**

```
Shows how long ago the content of the current page was loaded or refreshed, so users can tell whether they are looking at outdated information.
```

**Permission justifications:**

| Permission | Justification |
|---|---|
| `webRequest` | Reads only the Date, Age and Last-Modified response headers of each page's main document, to detect when the page was served from a cache and show its real age. Observe-only: requests are never blocked or modified. |
| `webNavigation` | Detects when a single-page app changes its URL without reloading (history.pushState), so the age badge resets for the new view. |
| `storage` | Saves the user's settings (thresholds, site rules, hidden sites, badge position), and holds each tab's header information in session storage while the tab is open. |
| Host permission `<all_urls>` | The badge must appear on any page the user visits, and the response headers above are needed on any site to detect cached copies. No page content is read or sent anywhere. |

**Remote code:** No, I am not using remote code. (All code ships in the package.)

**Data usage:** tick **none** of the data types. The extension processes page addresses and three HTTP headers locally to work out the page's age, but it doesn't collect them: nothing is sent to the developer or any third party. Then tick all three certifications (no selling or transferring data, no unrelated use, no creditworthiness use).

**Privacy policy URL:** https://github.com/KrupaPanchal2527/last-refresh-extension/blob/main/PRIVACY.md

## Distribution tab

- **Visibility:** start with **Unlisted** or **Private** if you want to test the store version first. Choose **Public** when you're ready. Every option goes through the same review.
- **Regions:** All regions.
- **Pricing:** Free.
