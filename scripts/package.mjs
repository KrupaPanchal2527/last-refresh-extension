// Builds the extension and zips it for upload to the Chrome Web Store:
//   npm run package   ->   release/last-refresh-<version>.zip
// manifest.json sits at the root of the zip, as the store requires.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });

const { version } = JSON.parse(readFileSync('dist/manifest.json', 'utf8'));
mkdirSync('release', { recursive: true });
const zip = resolve('release', `last-refresh-${version}.zip`);
rmSync(zip, { force: true });

// Zip the *contents* of dist/, leaving out hidden files (e.g. Vite metadata).
execFileSync('zip', ['-r', '-X', zip, '.', '-x', '.*', '-x', '*/.*'], { cwd: 'dist', stdio: 'ignore' });
console.log(`\nReady to upload: ${zip}`);
