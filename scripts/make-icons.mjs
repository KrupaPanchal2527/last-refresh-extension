// Renders the logo SVGs in assets/ to the PNG icons Chrome needs.
//   npm run icons
// assets/logo.svg is the master; assets/logo-small.svg is a bolder cut of the
// same mark for the 16px and 32px toolbar sizes.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const SOURCES = {
  16: 'assets/logo-small.svg',
  32: 'assets/logo-small.svg',
  48: 'assets/logo.svg',
  128: 'assets/logo.svg',
};

mkdirSync('public/icons', { recursive: true });
for (const [size, src] of Object.entries(SOURCES)) {
  const png = new Resvg(readFileSync(src), { fitTo: { mode: 'width', value: Number(size) } })
    .render()
    .asPng();
  const out = `public/icons/icon-${size}.png`;
  writeFileSync(out, png);
  console.log(`${out}  <- ${src}`);
}
