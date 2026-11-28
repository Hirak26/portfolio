// Final build step: write the scroll's HTML into dist/index.html so the page
// is complete before any JavaScript loads (and for readers that never run it).
//
// Runs after `vite build` (browser bundle → dist/) and
// `vite build --ssr src/entry-server.tsx` (render functions → dist-ssr/).

import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pagePath = join(root, 'dist', 'index.html');
const serverEntry = join(root, 'dist-ssr', 'entry-server.js');

const { renderScroll, structuredData } = await import(pathToFileURL(serverEntry).href);

const SCROLL_SLOT = '<!--scroll-->';
const HEAD_SLOT = '<!--head-->';

let page = readFileSync(pagePath, 'utf8');
for (const slot of [SCROLL_SLOT, HEAD_SLOT]) {
  if (!page.includes(slot)) throw new Error(`dist/index.html has no ${slot} slot to fill`);
}

const html = renderScroll();
// "<" must not appear raw inside a script element, or a stray "</script>" in the data could end it.
const jsonLd = JSON.stringify(structuredData()).replaceAll('<', '\\u003c');

page = page
  .replace(SCROLL_SLOT, () => html)
  .replace(HEAD_SLOT, () => `<script type="application/ld+json">${jsonLd}</script>`);

writeFileSync(pagePath, page);
rmSync(join(root, 'dist-ssr'), { recursive: true, force: true });

console.log(`prerendered the scroll: ${(html.length / 1024).toFixed(1)} kB of HTML written to dist/index.html`);
