// Makes the pictures the site is known by outside itself: the card shown when
// its address is shared (public/og.jpg), and the icons a phone or an older
// browser asks for (public/apple-touch-icon.png, public/favicon.png).
//
//   node scripts/shot.mjs "http://localhost:5173/?t=40&hold=og" --name=og-source --width=1200 --height=630 --hold
//   node scripts/card.mjs
//
// The card is a photograph of the realm itself, taken by the line above, so
// it shows what a visitor will find. Run both again when the realm's look
// changes. The icons are drawn from public/sigil.svg.

import { existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, '.shots', 'og-source.png');
if (!existsSync(source)) {
  console.error('Take the photograph first (see the top of this file).');
  process.exit(1);
}

const written = async (name, image) => {
  const file = join(root, 'public', name);
  await image.toFile(file);
  console.log(`${name}: ${(statSync(file).size / 1024).toFixed(0)} kB`);
};

await written('og.jpg', sharp(source).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 84, mozjpeg: true }));
const sigil = join(root, 'public', 'sigil.svg');
await written('apple-touch-icon.png', sharp(sigil, { density: 600 }).resize(180, 180).png());
await written('favicon.png', sharp(sigil, { density: 300 }).resize(48, 48).png());
