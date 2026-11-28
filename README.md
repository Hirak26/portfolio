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
node scripts/portrait.mjs   # repaint the portrait from photo/Profile.jpg
```

Requires Node 22.12 or newer.

## How it is put together

| Path | What lives there |
| --- | --- |
| `src/content/` | Everything the site knows about Hirak, as typed data. The résumé is the only source of facts; the realm (places, quotes, titles) is a storytelling layer on top. |
| `src/scroll/` | The scroll: the full record as one fast, accessible page. It is prerendered at build time, so search engines, screen readers and devices without a GPU get everything. The 3D world is built over it. |
| `src/realm/` | The realm's interface: the canvas, the title, a nameplate for every place, and the switch back to the scroll. |
| `src/world/` | The 3D world itself. Loaded on demand, and only by devices that will draw it. See below. |
| `src/system/` | Device capability detection and the level-of-detail policy (`scroll`, `candle`, `torch`, `wildfire`). |
| `src/styles/` | Design tokens: every colour and typeface, named once. |
| `scripts/prerender.mjs` | Build step that writes the rendered scroll and search-engine metadata into `dist/index.html`. |
| `scripts/shot.mjs` | Screenshots a page with the Windows browser from inside WSL, for checking visual work on a real GPU. |
| `tools/voice/` | Offline narration pipeline (open-source neural text-to-speech). Separate package, so its heavy dependencies never reach the site. |
| `review/` | Material for review between stages, and harness pages for building the world. Not deployed. |

## How the realm works

The scene is a war table: a relief map of the continent inside an oak frame, with brass
machinery under a glass sea, lit by an armillary lamp and candles. Everything in it is
generated in code when the page loads.

- **Rendering.** three.js's WebGPU renderer, with materials written as shader node graphs (TSL)
  that compile to WGSL on WebGPU and to GLSL on the WebGL 2 fallback from one source.
- **One clock, no tweens.** Every moving part is a pure function of a single time value
  (`src/world/choreography.ts` holds the schedule, `math/ease.ts` the curves). Any moment of the
  opening can be shown directly, which is how it is tested: `?t=4.2` holds the clock at 4.2 s.
- **The land** (`map/`). Coastlines are a few dozen hand-placed points, smoothed, filled into a
  grid and blurred into a "how much land is here" field; seeded noise adds hills and mountain
  ranges; a pad is levelled and a shaft opened wherever a holdfast will rise. The colour is not a
  texture: a shader paints it per pixel from height, slope and latitude, with roads, rivers and
  region names laid over from a canvas.
- **The machinery** (`math/gear.ts`, `parts/lift.ts`, `parts/sea.ts`). Gears are generated from a
  tooth count and a module. Where two meet, the tooth ratio sets their speeds and the phase keeps
  a tooth in a gap, and there is a unit test for that. Each holdfast arrives on a platform wound
  up a shaft by a collar gear and its pinion.
- **The models** (`parts/models/`). All twelve places are assembled from primitives, painted per
  vertex and fused into one mesh each. Every part (a length of wall, a tier of a tower, a roof,
  a house) carries a cue: when it arrives and whether it grows from its base or is lifted out of
  the part below. A vertex shader moves each part on its cue, so a castle assembles itself piece
  by piece and still costs one draw call. The same material draws stone courses, roof tiles,
  planking and lit windows when the camera is close, and fades them out with distance.
- **The opening** (`choreography.ts`, `stage/camera.ts`). A shot list, like a title sequence: the
  lamp, then close-ups of King's Landing, Winterfell and the Wall as each assembles, then a
  pull-back while the other nine rise. It can be skipped at any moment.
- **Visiting a place.** Clicking a holdfast or its nameplate flies the camera in; the holdfast
  salutes (its collar takes a turn and its towers drop and re-seat) and the place's page opens
  beside it. Shadows are refitted to whatever is in view, so close-ups get the whole shadow map.
- **The portrait** (`scripts/portrait.mjs`). His photograph, put through a Kuwahara filter at
  build time so it reads as oils, graded toward candlelight and framed.
- **Light.** One shadow-casting key light from the side, cold moonlight from the north and a warm
  fill. Reflections come from a small "hall" of glowing panels baked into a reflection map at
  start-up, given only to metal, water and ice so that it does not wash out the shadows.
- **Staying fast.** Shader noise is read from one small generated texture instead of being
  computed (that alone cut shader compilation from about 8 s to 3 s). The shadow map stops being
  redrawn once nothing is moving, and static parts are merged to keep draw calls near 80. A
  governor (`engine/governor.ts`) watches real frame times and gives up a little resolution only
  when frames are badly late: sharpness comes first.

Harness pages for working on it: `review/world.html` (the bare world, with `?t=`, `?at=`,
`?tier=`, `?view=`, `?bench`, `?still`, `?probe`, `?without=`) and `review/gpu.html` (what the
browser's GPU supports).

## Stages

- [x] **0. Foundation** — toolchain, content model, the scroll, capability tiers, narrator voice auditions
- [x] **1. The opening scene** — the clockwork war table, three holdfasts fully modelled, the opening sequence
- [x] **2. The world** — all twelve places modelled, the title-sequence opening, flying to a place and reading its page, the portrait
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
