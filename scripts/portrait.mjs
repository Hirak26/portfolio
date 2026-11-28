// Paints Hirak's photograph as the portrait that hangs at Winterfell.
//
//   node scripts/portrait.mjs [photo/Profile.jpg]
//
// The photo is cropped to head and shoulders and put through a Kuwahara
// filter, which replaces every pixel with the average of whichever
// neighbouring patch is most uniform: flat areas fuse into brush-like daubs
// while edges stay crisp, the way oils look. It is then graded toward
// candlelight, given a canvas weave and a darkened edge, and written to
// src/assets/portrait.webp. Everything runs here; the photo goes nowhere.

import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = process.argv[2] ?? join(root, 'photo', 'Profile.jpg');
const target = join(root, 'src', 'assets', 'portrait.webp');

// Head and shoulders, four wide by five tall. Fractions of the source, so a larger original still works.
const CROP = { left: 0.2, top: 0.13, width: 0.62, height: 0.775 };
const OUT = { width: 520, height: 650 };
/** Brush size, in pixels of the output. */
const BRUSH = 4;

const meta = await sharp(source).metadata();
const crop = {
  left: Math.round(meta.width * CROP.left),
  top: Math.round(meta.height * CROP.top),
  width: Math.round(meta.width * CROP.width),
  height: Math.round(meta.height * CROP.height),
};

const { data, info } = await sharp(source)
  .extract(crop)
  .resize(OUT.width, OUT.height, { kernel: 'lanczos3' })
  .removeAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });

const { width, height } = info;
const at = (x, y) => (Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))) * 3;

// ---- Kuwahara -----------------------------------------------------------------
const painted = new Float32Array(width * height * 3);
const quadrants = [
  [-BRUSH, -BRUSH],
  [0, -BRUSH],
  [-BRUSH, 0],
  [0, 0],
];
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    let best = Infinity;
    let br = 0;
    let bg = 0;
    let bb = 0;
    for (const [ox, oy] of quadrants) {
      let r = 0;
      let g = 0;
      let b = 0;
      let lum = 0;
      let lumSq = 0;
      for (let dy = 0; dy <= BRUSH; dy++) {
        for (let dx = 0; dx <= BRUSH; dx++) {
          const i = at(x + ox + dx, y + oy + dy);
          const pr = data[i];
          const pg = data[i + 1];
          const pb = data[i + 2];
          r += pr;
          g += pg;
          b += pb;
          const l = 0.299 * pr + 0.587 * pg + 0.114 * pb;
          lum += l;
          lumSq += l * l;
        }
      }
      const n = (BRUSH + 1) * (BRUSH + 1);
      const variance = lumSq / n - (lum / n) ** 2;
      if (variance < best) {
        best = variance;
        br = r / n;
        bg = g / n;
        bb = b / n;
      }
    }
    const o = (y * width + x) * 3;
    painted[o] = br;
    painted[o + 1] = bg;
    painted[o + 2] = bb;
  }
}

// ---- Grade, weave, vignette ---------------------------------------------------
const out = Buffer.alloc(width * height * 3);
const curve = (v) => {
  // A gentle S-curve: deeper shadows, a little more light in the highlights.
  const t = v / 255;
  return 255 * (t < 0.5 ? 2 * t * t * 0.92 + t * 0.08 : 1 - 2 * (1 - t) * (1 - t) * 0.92 - (1 - t) * 0.08);
};
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const o = (y * width + x) * 3;
    let r = painted[o];
    let g = painted[o + 1];
    let b = painted[o + 2];

    // Pull colours a little toward their grey, then warm them: candlelight, not daylight.
    const grey = 0.299 * r + 0.587 * g + 0.114 * b;
    r = grey + (r - grey) * 0.86;
    g = grey + (g - grey) * 0.86;
    b = grey + (b - grey) * 0.86;
    r = curve(r) * 1.07;
    g = curve(g) * 0.98;
    b = curve(b) * 0.8;

    // Canvas: threads crossing, catching a little more or less paint.
    const weave = 1 + 0.035 * Math.sin(x * 1.75) * Math.sin(y * 1.75) + 0.02 * Math.sin(x * 0.31 + y * 0.23);

    // The edges of an old portrait sink into brown.
    const dx = (x / width - 0.5) * 2;
    const dy = (y / height - 0.46) * 2;
    const edge = Math.min(1, Math.max(0, (Math.hypot(dx * 0.95, dy * 0.9) - 0.62) / 0.6));
    const light = (1 - edge * edge * 0.78) * weave;

    out[o] = Math.max(0, Math.min(255, r * light + edge * edge * 10));
    out[o + 1] = Math.max(0, Math.min(255, g * light + edge * edge * 6));
    out[o + 2] = Math.max(0, Math.min(255, b * light + edge * edge * 3));
  }
}

mkdirSync(dirname(target), { recursive: true });
await sharp(out, { raw: { width, height, channels: 3 } }).webp({ quality: 84 }).toFile(target);
// A PNG beside it in .shots/, only so the result can be looked at while tuning.
mkdirSync(join(root, '.shots'), { recursive: true });
await sharp(out, { raw: { width, height, channels: 3 } }).png().toFile(join(root, '.shots', 'portrait.png'));
console.log(`painted ${source} (${meta.width}x${meta.height}) -> ${target} (${width}x${height})`);
