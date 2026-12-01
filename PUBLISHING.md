# Publishing to the Chrome Web Store

Everything the store needs is in this repo. The steps below are the parts only you can do: the account, the payment and the submission.

## 0. Before you start

1. **Test the store build in real Chrome.** Run `npm run package`. Then in `chrome://extensions`, remove any unpacked copy, unzip `release/last-refresh-<version>.zip` into a folder and **Load unpacked** that folder. Go through the checklist in `README.md`.
2. **Pick the version.** The store version comes from `package.json` (currently `0.1.0`). Many people launch as `1.0.0`. Every later upload must have a higher version.
3. **Privacy policy.** It lives in `docs/privacy.md` and GitHub Pages publishes it at https://krupapanchal2527.github.io/last-refresh-extension/privacy.html (Pages serves the `docs/` folder of `main`). Use that address in the dashboard: GitHub's normal file pages refuse automated link checkers, so the store reports them as unreachable.

## 1. Register as a Chrome Web Store developer

1. Go to the [Chrome Web Store developer dashboard](https://chrome.google.com/webstore/devconsole) and sign in with the Google account you want to publish under. Consider a dedicated account: the developer email **can't be changed later**.
2. Accept the developer agreement and pay the **one-time registration fee** (the amount is shown on that screen).
3. On the **Account** page, set your **publisher name** (shown as "Offered by") and verify your contact email with the link Google sends. Verification is required for new accounts.

A physical address is only needed if the extension sells something. Last Refresh doesn't.

## 2. Upload the package

1. Run `npm run package`. It prints the path of the zip.
2. In the dashboard, choose **Add new item** and upload `release/last-refresh-<version>.zip`.

The name, summary and icons come from the manifest and can't be edited in the dashboard. To change them, edit the code and upload a new version.

## 3. Fill in the tabs

All of the copy is ready in [`store/LISTING.md`](store/LISTING.md).

- **Store listing:** description, category, language, then upload the images from `store/`: the icon, the four screenshots in order, the small promo tile and the marquee tile.
- **Privacy practices:** single purpose, one justification per permission, "No" to remote code, no data types collected, all three certifications, and your privacy policy URL.
- **Distribution:** Free, all regions, and a visibility:
  - **Private** or **Unlisted** to try the store version with yourself or friends first
  - **Public** to list it for everyone

## 4. Submit for review

Choose **Submit for review**. For most extensions review takes a few days, but it can take a few weeks. Expect the longer end here: it's a new developer account and a new extension, and the extension asks for access to all sites (`<all_urls>`) together with `webRequest`. Both are named as reasons for slower review. The permission justifications in `LISTING.md` explain why each one is needed.

If review is still pending after three weeks, contact developer support from the dashboard. Rejection emails go to your publisher email and say what to fix.

When the extension is approved, you can publish straight away or within 30 days (staged publishing).

## Updating later

1. Bump `version` in `package.json`.
2. Run `npm run package` and upload the new zip under the existing item. Run `npm run store-assets` first if the UI changed and you want fresh screenshots.
3. If you change permissions, update the justifications and `docs/privacy.md` to match.

## Regenerating the graphics

| Command | Makes |
|---|---|
| `npm run icons` | Extension icons in `public/icons/` from `assets/logo*.svg` |
| `npm run store-assets` | Store icon, screenshots and promo tiles in `store/` (needs Google Chrome installed) |

The screenshot scenes are in `test-page/store/`. The websites in them are made up.
