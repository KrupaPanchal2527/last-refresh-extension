// Renders every Chrome Web Store image into store/:
//   npm run store-assets
// - icon-128.png        store icon: 96px artwork + 16px transparent padding
// - screenshot-*.png    1280x800, the real pill on mock sites (test-page/store/)
// - promo-small.png     440x280 small promo tile
// - promo-marquee.png   1400x560 marquee promo tile
// Screenshots and tiles are photographed by headless Chrome. Set CHROME_PATH
// if Chrome isn't in the default macOS location.
import { execFile } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { Resvg } from '@resvg/resvg-js';
import { createServer } from 'vite';

const run = promisify(execFile);
const CHROME =
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = 'store';
const PORT = 5199;

mkdirSync(OUT, { recursive: true });

// --- store icon ---------------------------------------------------------------
// The store wants 96x96 artwork centred in a 128x128 transparent canvas.
const logo = readFileSync('assets/logo.svg', 'utf8');
const inner = logo.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const padded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><g transform="translate(16 16) scale(0.75)">${inner}</g></svg>`;
writeFileSync(join(OUT, 'icon-128.png'), new Resvg(padded, { fitTo: { mode: 'width', value: 128 } }).render().asPng());
console.log(`${OUT}/icon-128.png`);

// --- screenshots and promo tiles ---------------------------------------------
const SHOTS = [
  ['screenshot-1-stale.png', 'store/shot.html?scene=stale', 1280, 800],
  ['screenshot-2-cached.png', 'store/shot.html?scene=cached', 1280, 800],
  ['screenshot-3-spa.png', 'store/shot.html?scene=spa', 1280, 800],
  ['screenshot-4-settings.png', 'store/shot.html?scene=settings', 1280, 800],
  ['promo-small.png', 'store/promo.html?size=small', 440, 280],
  ['promo-marquee.png', 'store/promo.html?size=marquee', 1400, 560],
];

const server = await createServer({
  root: 'test-page',
  configFile: false,
  logLevel: 'error',
  server: { port: PORT, strictPort: true },
});
await server.listen();

try {
  for (const [file, path, w, h] of SHOTS) {
    const profile = mkdtempSync(join(tmpdir(), 'lr-chrome-'));
    try {
      await run(CHROME, [
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--no-first-run',
        '--force-device-scale-factor=1',
        `--user-data-dir=${profile}`,
        `--window-size=${w},${h}`,
        '--virtual-time-budget=5000',
        `--screenshot=${resolve(OUT, file)}`,
        `http://localhost:${PORT}/${path}`,
      ]);
      console.log(`${OUT}/${file}`);
    } finally {
      rmSync(profile, { recursive: true, force: true });
    }
  }
} finally {
  await server.close();
}
