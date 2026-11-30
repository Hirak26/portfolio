# House Modi — working notes

Hirak Modi's portfolio: a Game of Thrones-themed clockwork realm. See `README.md` for the
layout and the stage list.

## How Hirak wants this built

- **Staged.** Finish one stage, then stop and wait for his review. Never run ahead into the next.
- **From scratch.** No templates, starters, UI kits or downloaded 3D models. Geometry is generated
  in code. Libraries (three.js and the like) are fine as engines.
- **As literal as possible.** Name real places, houses and characters from the story and quote
  short lines, each credited. All art, models, music and voice are made for this site; never use
  HBO's logo, map artwork, sigil artwork, soundtrack, screenshots or actor likenesses and voices.
- **Free.** Hosting, AI assistant, narration and Web3 must all cost nothing to run.

## Content rules

- `src/content/` is the single source of truth, and it is written from
  `Hirak_Modi_Resume_SWE.docx` plus his public GitHub. Do not add publications, and take nothing from the
  earlier version of the site.
- Every themed label has a plain one beside it ("The Riverlands · Data engineering"). A recruiter
  who has never seen the show must still be able to read the page.
- Contact email on the site is `hirak.modi2025@gmail.com`.
- Target roles: Software Engineer, Data Engineer, AI/ML Software Engineer, Controls & SCADA
  Software Engineer.

## Commands

```bash
npm run dev          # dev server on :5173
npm run build        # typecheck + bundle + prerender
npm run typecheck
npm test
npm run narrate      # re-render the guide's voice (after any change to src/content/narration.ts)
npm run seal -- record   # seal the record again in the Iron Bank's ledger (after any change to src/content)
node scripts/shot.mjs http://localhost:5173/ --name=home   # screenshot via Windows Chrome → .shots/
```

## Checking visual work

There is no browser inside WSL. `scripts/shot.mjs` drives Windows Chrome headless and writes a PNG
you can open with the Read tool, and prints whatever the page logged to its console. A shot takes
about 15 seconds; run them one at a time, since several at once time out on this laptop.

- Long pages: `--full=12000` captures the page whole and slices it into tiles. Do not point a shot
  at an `#anchor`; a scrolled headless capture comes out blank.
- Phone width: Chrome will not open a window narrower than about 500px, so shoot
  `http://localhost:5173/review/phone.html?w=390&h=5200` (the site inside a 390px iframe) with
  `--width=500`.
- To check the prerendered page and hydration, shoot the production build
  (`npm run build && npm run preview`, port 4173). A clean run prints no console lines. Do
  this after any change to the scroll: an SVG `<title>` given its text in pieces once broke
  hydration on the live site for several releases (React error 418), and nothing but this
  check and `scroll.test.ts` would have shown it. For React's full account of a mismatch,
  build with `NODE_ENV=development npx vite build --mode development` (both builds) first.
- Anything on the GPU needs `--hold`: the page is photographed when it says it is ready, in real
  time. Add `?hold=<any-id>` to the URL, and `?t=<seconds>` to pose the realm at one moment:
  `node scripts/shot.mjs "http://localhost:5173/?t=9&hold=a1" --name=app --hold`. Without
  `--hold`, a WebGPU page is captured before the GPU has initialised.
- `review/world.html` is the bare world. `?view=x,y,z,tx,ty,tz` looks from one point at another,
  `?bench` reports frame times after the opening, `?probe` counts shaders and pipelines,
  `?without=reflections,shadows,post,fog` switches features off, `?webgl` forces the fallback.
- Buttons can be pressed in a still. `?press=` (see `src/system/rehearse.ts`) presses the
  named controls one after another, by the words on them, and then lets the photograph be
  taken; use it with `?hold=<id>&later` and `--hold`:
  `"…/?mode=scroll&hold=p1&later&press=The Three-Eyed Raven|The raven’s trial|Held back"`.
  Steps may also be `css:<selector>`, `type:<selector>=<text>`, `wait:<ms>`, and `audit`,
  which runs axe-core over the page as it then stands and logs each kind of accessibility
  fault (development server only; it is never in the built site). Wait for a system to load
  before auditing it (`css:.workshop-body > div|wait:1500|audit`), or the audit sees only
  the frame. The switch works on this machine and its network and nowhere else.
- Motion cannot be watched from here, only stills at chosen moments. Say so when reporting on
  anything animated; Hirak has to judge the motion himself.
- Timings on this laptop swing by a factor of two or three between runs, and after an hour of
  work it throttles (the CPU was seen clocked down to 1.4 GHz, and even `review/gpu.html` fell to
  32 fps). Throttled, `npm test` with a worker for every core timed out in the Watch, the
  White Book and the trial though nothing was wrong, so the tests run three files at a time
  (`maxWorkers` in `vite.config.ts`). If a time limit still fails, check `grep MHz /proc/cpuinfo`
  before believing it, and rerun the named file by itself. Never conclude anything from one measurement or from comparing against an earlier
  session. To judge a change, serve the previous commit from a `git worktree` on another port
  and benchmark both in the same minute.
- `?at=<place>` opens with the camera at a place; `&since=1.7` catches the flight and salute
  partway; `?still` starts with the opening already over.

## What Hirak judges it on

His review of Stage 3 (2026-11-28): the buildings looked like blocks from a block-building game;
he wants them to resemble a real fantasy world. The kit was rebuilt in answer (see below).

His review of Stage 2 (2026-11-28): too much empty darkness around the map, and the clarity,
though good, could go further. The hall was built in
answer; do not let the surroundings fall back to black.

His review of Stage 1 (2026-11-28): the look was right, but the animation and the clarity of
the models needed to be much better. He wants close-up shots of buildings assembling, as in the show's
title sequence, and something to happen when a place is clicked. So: models must hold up in
close-up (surface detail, lit windows, sharp shadows), every part should arrive with its own
motion, and the picture must stay sharp. Never trade resolution away lightly: the governor's
floor is 80% for this reason.

## The world's rules

- Every moving part is a pure function of the world clock (`src/world/choreography.ts`). Do not
  add tweens, timers or per-frame state to a part: give it a `pose(time)`.
- Do not use `mx_noise_float` or other computed noise in shaders. Read `materials.noise` (a
  generated texture) instead. Computed noise tripled shader compilation time.
- Give a material reflections with `materials.reflects(material, strength)`; never set
  `scene.environment`, which lights everything evenly and washes out the shadows.
- New standard materials are expensive at start-up (each adds shader modules and pipelines).
  Prefer painting vertices and using `materials.painted`.
- A model is a list of parts built with `parts/models/kit.ts`, each given a cue with `arrives`,
  and turned into one mesh with `finish`. Do not add separate meshes to a holdfast. Tests in
  `parts/models/models.test.ts` hold every model to a triangle budget and a time limit.
- Build with the kit's architectural pieces (`spire`, `curtain`, `hall`, `house`, `crag`, `pine`,
  `broadleaf`) or lay faces with `Mason` (`parts/models/mason.ts`), not with bare `block` and
  `drum`: stacked boxes and cylinders are what made the first models look like toy bricks.
  Towers are battered and corbelled, parapets are thin, roofs are gabled and overhang.
- `finish` bakes corner shading into vertex colours (`shadeCorners`), so ground and walls need
  enough vertices for it to show: `ground` is cut into rings for this.
- Stone, slate and timber patterns are drawn in the `painted` shader at true scale (a course is
  0.015 units) and fade as they approach a pixel in size. Do not enlarge them to make them
  visible from afar; that is the brick look again.
- Keep draw calls down: anything that does not move on its own is merged with its neighbours.
- The raven (`parts/ravenModel.ts`) is feathers laid on surfaces with `feather(...)`, not solids:
  change its shape by changing the slices its skins are drawn over, and the feathers follow. It
  has a material of its own, `materials.plumage` (metal coloured per vertex, two-sided). Stills:
  `review/world.html?view=6.0,0.5,5.42,6.7,0.42,5.1&t=40` looks at it on its post from the
  front; `&t=2.27` with `view=4.44,2.25,3.66,4.42,0.9,3.62` catches it in flight from above.
- The hall (`parts/hall.ts`) is a painted backdrop: unlit, with its light baked per vertex.
  Add to it by adding faces to `buildHallShell`, not by adding lit meshes around the table.
- Lines on the map (rivers, roads) are drawn in the terrain shader from `inkLines` fields, not
  painted on the lettering canvas. Thin lines on a canvas blur in close-up.
- On the WebGL 2 backend the world runs without bloom or reflections, and on Windows without
  WebGPU the scroll is shown first: shader compilation there took between 7 and 55 seconds.

## Working systems

- One per place, under `src/systems/<name>/`, registered in `src/systems/registry.ts` and loaded
  lazily by the workshop. A place with a registered system shows an invitation at the top of
  its page; the others still say "Still on the anvil", and the scroll says "In the making".
- The workshop opens over the realm from a place's page, and over the scroll from the row of
  buttons near its top and from each place in its chart (`over="scroll"`): a visitor whose
  browser shows the scroll must be able to reach every system. A system must therefore not
  depend on the 3D world, and `go(place)` means "fly there" in the realm and "scroll to that
  place's entry" on the scroll. Stills: `?mode=scroll&at=<place>&open`.
- **Every stylesheet is global**, the lazily loaded ones too. Give each system's classes a
  prefix no other sheet uses (`watch-`, `ravens-`, `ww-` the waterworks, `kr-`, `wb-`, `ds-`/
  `tr-`/`fl-` Dragonstone, `wd-` the Weirwood, `ib-` Braavos), and never reuse a class name
  across sheets: `src/styles/styles.test.ts` fails if two sheets style one name. It was
  written after two collisions shipped (the realm's `.realm-title` piled the scroll's four role
  titles at the top of the page on narrow screens, and the Weirwood shared `ww-` with the
  waterworks).
- A system must be a real program, with its logic in plain modules that are tested without a
  browser, and its screen separate. Say plainly on the screen what is simulated and what is
  real, and how it relates to the résumé; never present a demo as his research or production
  code.
- Stills: `?at=<place>&t=40&open` opens a place's system; the Watch also takes
  `&trouble=storm|forced-off|replay`, the raven network `&trouble=burn|war|snow`, and the
  waterworks `&trouble=storm|trip|dark|rags|step|text` with `&rung=<n>` to show its ladder from
  that rung (the ladder is long and a still cannot scroll), the Kingsroad planner
  `&trouble=war|reavers|winter|gale`, the White Book `&trouble=write|away|hard|plain|ghosts`, and
  Dragonstone `&trouble=viper|bronn|hound` (a trial already fought) or `flames|leak|lore`.
- Nothing can be clicked or typed in a still. A system that takes typing should rehearse it
  through the real text box, as the White Book does: `&trouble=type&later` strikes keys at a
  desk while the others write, and photographs the page afterwards (`?later` leaves it to the
  open system, not the realm, to say when the page is ready, with `releaseShutter()`).
  Dragonstone's `&trouble=fight&later` presses a champion's button and lets the fight run.
- The White Book's pages are text boxes with clear letters over a layer that draws the same
  letters in their writers' inks, so the two layers must set their lines identically: change
  the font, padding or wrapping of `.wb-ink` and `.wb-page textarea` together or not at all.
  Its model steps only inside the frame loop, and the screen is redrawn with `flushSync`
  before the frame ends, so that a keystroke is never read against a page the model has
  already moved past. Keep both.
- The waterworks' ladder program is text in `waterworks/program.ts`, compiled when the module
  loads: a mistake in it (an unknown tag, a rung with no output) throws at import, and
  `waterworks.test.ts` holds the station's behaviour under each trouble. Change the program
  and the tests together.
- Dragonstone's champions (`dragonstone/trial/champions/*.champion.js`) are plain JavaScript,
  shown to the visitor exactly as they are run, and three of the six are wrong on purpose.
  Do not tidy, type or "fix" them: `trial.test.ts` holds which requirements each one fails
  and the very words of the failures. A check must be able to fail only for its own
  requirement's reason (the unsorted-list check uses no intervals that merely touch).
- The flames' model is `dragonstone/flames/weights.json`, written by
  `node tools/flames/train.mjs` and never by hand. It needs the LIAR dataset unpacked into
  `tools/flames/data/` (git ignores it: the dataset allows research use only, so neither it
  nor any statement from it goes into the repository or onto the page; the sample rumours
  are written for the page). After retraining, the numbers on the screen change by
  themselves; `flames.test.ts` holds them to a range, and the README quotes them.
- Hirak's public Fake-News-Detector repository reports 100% on every measure because it fell
  back to forty made-up sentences repeated across its training and test sets. Never quote
  those scores, on the site or in the guide's or the Weirwood's words. The honest figure is
  the one measured here on real statements.
- The Weirwood's raven (`weirwood/`) answers only by quoting passages of `weirwood/record.ts`,
  which is `src/content` and nothing else. Never give it a sentence of its own that states a
  fact about Hirak: its own lines say what it found or did not find ("The record names…",
  "The record says nothing of…"), and a test checks that every quoted line is a passage word
  for word. `lexicon.ts` is vocabulary about questions (other names for things, cue words,
  what no résumé holds), not facts.
- Its trial has two sets. `questions.ts` (`TAUGHT`) is for tuning: add to it freely when a
  question is answered badly, then mend the engine. `unseen.ts` was written after the engine
  passed the first set and was put to it once; `FIRST_TRY` records what that found (37 of 50
  on 2026-11-29) and must never be edited. To measure the engine honestly again, write a
  new held-back set and record its first try the same way; do not quietly add to the old one.
  `node tools/weirwood/ask.mjs "question"` shows an answer and its working in the terminal;
  `--trial --wrong --show` lists what it gets wrong.
- A question longer than sixty words is not a question but a job posting pasted whole, and
  the raven reads it as one (the branch at the top of `answer()` in `raven.ts`): skills the
  record lists that it names, outside tools it names that the record lacks (`OUTSIDE` in
  `lexicon.ts`; add names there as postings turn them up), and the record for the kind of
  role. None of the question readings is tried on it. He reads up to `LONGEST` characters.
- Stills of the Weirwood: `?at=weirwood&t=40&open` with `&trouble=kafka|rust|silent|role|mend|post|skills`
  (a question already asked), `&trouble=trial` (its trial), `&ask=<any question>`, or
  `&trouble=type&later`, which types a question into the box and sends it.
- The Iron Bank's ledger (`braavos/ledger.json`) is written only by `npm run seal`
  (`tools/braavos/seal.mjs`), and is **only ever added to**: once an entry has been published,
  never edit, reorder or remove it, even to fix a typo in its description. Its whole claim is
  that it cannot be quietly rewritten, visitors may hold coins that name its entries, and the
  hashes are in Bitcoin for good. A mistake is mended by a new entry.
- The ledger seals the Weirwood's record (`weirwood/theRecord.ts`: the passages' ids and
  texts). Any change to `src/content`, or to a system's name or plain line in the registry,
  changes that record, and `braavos.test.ts` fails until it is sealed again:
  `npm run seal -- record`, then `npm run seal -- upgrade` some hours later (Bitcoin takes
  that long; until then the page shows the entry as on its way, which is true). Sealing sends
  one 32-byte hash to the public OpenTimestamps calendars and nothing else. Seal each version
  of the résumé Hirak sends out with `npm run seal -- file <path> "What it is"`; the file
  itself never goes into the repository.
- Braavos's cryptography is written here from the specifications, and that is the point of
  the place: do not swap in a library. The tests hold it against Node's OpenSSL, against a
  proof the OpenTimestamps project publishes (a US Commerce Department release in block
  912,095) and against that block's real header. `secp256k1.ts` is not constant-time and
  must never hold a key that guards anything. Nothing read from a proof, a calendar, an
  explorer or a visitor's coin is trusted or shown as HTML: addresses to fetch come only from
  the lists in `calendar.ts`.
- Web3 is not on Hirak's résumé. Braavos says so on its screen, and the raven answers "Does
  he know blockchain?" with "Of his work and skills, the record does not name…". Keep both.
- Stills of Braavos: `?at=braavos&t=40&open`, with `&rung=<n>` to choose an entry and
  `&trouble=bytes|steps` to unfold part of its proof; `forge|rust|line` for the forging bench;
  `coin|clipped` for the mint. With `&later`: `wallet` signs through a stand-in wallet that
  speaks the real protocol, `present` writes a coin out as "Keep the coin" does and hands it
  back through the file box, `ask` and `explorers` press the buttons that ask the calendars and
  the block explorers (these need the network), and `copy&file=/Hirak_Modi_Resume_SWE.docx`
  hands that file to the real file box (the dev server serves it; the built site does not
  have it).
- A system may be handed `go(place)` (see `SystemProps`) to leave the workshop and fly to
  another place; the Weirwood uses it for "Fly to the Riverlands" beside an answer. Over the
  scroll nothing flies (`over` in `SystemProps` says which it is), and the button reads "Go to".
- If a screenshot shows old code, the dev server's file watcher has stalled (it did once, on a
  folder created while it was running): compare `curl localhost:5173/src/<file>` with the file,
  and restart the server if they differ.

## The guide

- `src/content/narration.ts` is the one script for voice and captions. After changing it run
  `npm run narrate` (lines are cached, so only changed lines are re-rendered) and commit the new
  `public/voice/*.mp3` and `src/content/narration.timing.json`. A test fails while they are stale.
- Narration follows the content rules: résumé facts only. Places whose demo is not built yet
  say so; update the passage when the demo arrives (none is waiting now).
- `cd tools/voice && npm run listen` transcribes the rendered audio with Whisper and prints it
  beside the script. It is the only check on pronunciation available from here. The voice is
  British and drops its r's ("Dorne" is heard as "dawn"), which the recogniser reports and is
  not a fault. Fix real mispronunciations with a line's `say` respelling.
- The site opens on a door (voice, silence, or no guide). Stills skip it: `?t=` and `?at=`
  imply no guide. `?guide=voice|silent|off` goes straight in; `?guide=gate&t=0` shows the door;
  `?caption=<passage>:<line>` puts one caption on the plate for a still.
- To check a tour end to end, let it run in the real browser and read its trace:
  `node scripts/shot.mjs "http://localhost:5173/?guide=silent&trace&haste=16&hold=x1" --hold`
  (`haste` hurries the silent stopwatch; `trace=<passage>` stops a few seconds into one passage;
  `--sound` lets headless Chrome play audio, `--calm` asks for reduced motion). The whole
  shot must finish inside 90 seconds, and a held page is photographed after 60 whatever it
  says: when the laptop has throttled and the world takes half a minute to rise, the tour
  is cut off before its end, and `haste=80` is needed to see the farewell.
- The world's clock and the audio are two clocks. The opening starts both together and they
  are not re-synchronised after that.

Audio cannot be checked from here at all. Voice choices are Hirak's to make by ear, from
`review/voices.html`. He chose `bm_lewis`, aged take, for the narrator (`tools/voice/narrator.json`).

## Git and the live site

Each stage is built on its own branch (`stage-1-opening-scene`, …) and committed when the stage is
done. `main` only ever holds stages Hirak has reviewed: fast-forward it once he approves.

The site's public address is written in three places: `index.html` (the canonical link and
the share card's address), `public/robots.txt` and `public/sitemap.xml`. Change all three if
the site moves to another domain. The share card (`public/og.jpg`) is a photograph of the realm;
remake it with `scripts/card.mjs` when the realm's look changes.

`origin` is `git@github.com:Hirak26/portfolio.git` (public). **Pushing `main` publishes the site**:
Vercel builds it with `npm run build` (see `vercel.json`) and serves it at
https://hirak-portfolio.vercel.app/. So push `main` only when a stage has been approved, and check
the deployment afterwards (the commit's status on GitHub, then the live page). Stage branches may
be pushed for Hirak to see on GitHub; Vercel gives each a preview address. The site that was
there before House Modi is kept on the `old-site` branch.

## Hardware budget

Hirak's laptop has an NVIDIA MX330 and Intel Iris Xe: roughly what a recruiter's laptop has. The
realm must run smoothly on it. `src/system/capabilities.ts` picks the level of detail.
