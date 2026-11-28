# House Modi

Hirak Modi's portfolio: a clockwork realm in the spirit of *Game of Thrones*, where each
part of his career is a place on the map and most places run a working system instead of
describing one.

Built by hand. No site template, starter kit, UI kit or downloaded 3D model; libraries are
used as engines only.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check, bundle, then prerender the page into dist/index.html
npm run preview    # serve the production build
npm test           # unit tests
```

Requires Node 22.12 or newer.

## How it is put together

| Path | What lives there |
| --- | --- |
| `src/content/` | Everything the site knows about Hirak, as typed data. The résumé is the only source of facts; the realm (places, quotes, titles) is a storytelling layer on top. |
| `src/scroll/` | The scroll: the full record as one fast, accessible page. It is prerendered at build time, so search engines, screen readers and devices without a GPU get everything. The 3D world is built over it. |
| `src/system/` | Device capability detection and the level-of-detail policy (`scroll`, `candle`, `torch`, `wildfire`). |
| `src/styles/` | Design tokens: every colour and typeface, named once. |
| `scripts/prerender.mjs` | Build step that writes the rendered scroll and search-engine metadata into `dist/index.html`. |
| `scripts/shot.mjs` | Screenshots a page with the Windows browser from inside WSL, for checking visual work on a real GPU. |
| `tools/voice/` | Offline narration pipeline (open-source neural text-to-speech). Separate package, so its heavy dependencies never reach the site. |
| `review/` | Material for review between stages. Not deployed. |

## Stages

- [x] **0. Foundation** — toolchain, content model, the scroll, capability tiers, narrator voice auditions
- [ ] **1. The opening scene** — the clockwork war table
- [ ] **2. The world** — every place on the map, navigation, the portrait
- [ ] **3. The guide** — the Three-Eyed Raven's narration, with captions
- [ ] **4. Working systems** — one per place
- [ ] **5. The Weirwood** — the assistant
- [ ] **6. Braavos** — the Web3 ledger
- [ ] **7. Polish and launch**

## A note on the theme

This is a fan-made homage. *Game of Thrones* and *A Song of Ice and Fire* belong to HBO and
George R. R. Martin; this site is not affiliated with or endorsed by them. It quotes short
lines and names places from that world, and every model, shader, sound and line of code in
it was made for it.
