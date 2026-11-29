// The realm itself: builds the scene, owns the renderer and the clock, and
// poses every part for the current moment once per frame.

import * as THREE from 'three/webgpu';
import type { PlaceId } from '../content/types';
import type { Quality } from '../system/capabilities';
import { ALL_STILL, INTRO, riseStart } from './choreography';
import { createGovernor } from './engine/governor';
import { createMaterials } from './kit/materials';
import { SITES, WALL } from './map/geography';
import { buildGround } from './map/heightfield';
import { easeOutBack, span } from './math/ease';
import { createCandles } from './parts/candles';
import { createHall } from './parts/hall';
import { buildHoldfast } from './parts/holdfasts';
import { createLamp } from './parts/lamp';
import { CLIMB, createLift, type Lift } from './parts/lift';
import { createRaven } from './parts/raven';
import type { Part } from './parts/part';
import { createSea } from './parts/sea';
import { createTable } from './parts/table';
import { createTerrain } from './parts/terrain';
import { createWall } from './parts/wall';
import { FLIGHT, createCameraRig, type Subject } from './stage/camera';
import { createEnvironment } from './stage/environment';
import { createLighting } from './stage/lighting';
import { createPost } from './stage/post';

export interface WorldOptions {
  canvas: HTMLCanvasElement;
  quality: Quality;
  /** Hold the clock at this many seconds instead of running it: for stills and tests. */
  freezeAt?: number;
  /** Start already attending to this place: for stills of a close-up. */
  attend?: PlaceId;
  /** With `attend`: how many seconds ago the camera set off for it. Long ago, by default. */
  attendedFor?: number;
  /**
   * Build everything and draw it, but hold the clock at the start until
   * `begin` is called: the hall waits, dark, while the visitor decides how
   * they would like to be shown round.
   */
  held?: boolean;
  /** Use the WebGL 2 backend even where WebGPU is available. */
  forceWebGL?: boolean;
  /** Look from one fixed point at another instead of following the camera's path: for inspecting details. */
  view?: { from: [number, number, number]; at: [number, number, number] };
  /** Switch individual features off, to measure what each one costs. */
  without?: { reflections?: boolean; shadows?: boolean; post?: boolean; fog?: boolean; hall?: boolean };
  /** Called after every rendered frame with the world's clock. */
  onFrame?(time: number): void;
}

export interface World {
  /** Which graphics API the renderer ended up on. */
  readonly backend: 'webgpu' | 'webgl2';
  /** How long each step of start-up took, in milliseconds, in order. */
  readonly startup: ReadonlyArray<readonly [step: string, ms: number]>;
  /** The world's clock, in seconds since the opening began. */
  readonly time: number;
  /** True until the opening sequence has finished (or been skipped). */
  readonly opening: boolean;
  /** False while the clock is still being held at the start (see `held`). */
  readonly begun: boolean;
  /** Let the clock run, if it was being held. */
  begin(): void;
  /** Whether the guide is speaking at the moment: his raven nods along while he does. */
  setSpeaking(speaking: boolean): void;
  /** Fraction of full resolution currently being drawn; below 1 when the device is struggling. */
  readonly resolution: number;
  /**
   * Where a frame's time on the main thread goes, in milliseconds, averaged
   * over recent frames: posing the scene, and issuing the draw. What is left
   * of a slow frame after these is the GPU's own work.
   */
  readonly cost: { pose: number; draw: number };
  /** Triangles and draw calls in the last frame, shadow pass included. */
  readonly triangles: number;
  readonly calls: number;
  /** The places on the map, in the order `locate` reports them. */
  readonly places: readonly PlaceId[];
  /** The place the camera has been sent to, if any. */
  readonly attending: PlaceId | null;
  /**
   * Where each place's nameplate belongs on screen. Fills `out` with three
   * numbers per place: x and y in CSS pixels from the canvas's top-left, and
   * how visible the place is yet (0 while its holdfast is still below ground,
   * 1 once it has risen and the camera has settled).
   */
  locate(out: Float32Array): void;
  /** Which place is under a point on the canvas (in CSS pixels from its top-left), if any. */
  pick(x: number, y: number): PlaceId | null;
  /**
   * Fly to a close view of a place, where its holdfast salutes: the collar
   * takes a turn and the upper works drop and re-seat. Null flies back.
   */
  attend(place: PlaceId | null): void;
  /** Jump past the opening: everything is assembled and the camera glides to rest. */
  skipOpening(): void;
  /** Pointer position over the canvas, −1 to 1 on each axis. */
  setPointer(x: number, y: number): void;
  /** Stop or resume rendering, e.g. while the scroll is being read instead. */
  setRunning(running: boolean): void;
  dispose(): void;
}

const HALL = 0x070504;
/** How far below its resting place the land lies before it rises out of the sea. */
const SUNK = 0.62;
/** Seconds a holdfast's salute lasts. */
const SALUTE = 1.9;
const TABLE_CENTRE = new THREE.Vector3(0, 0, 0);

export async function createWorld(options: WorldOptions): Promise<World> {
  const { canvas, quality } = options;

  const startup: [string, number][] = [];
  let mark = performance.now();
  const lap = (step: string) => {
    const now = performance.now();
    startup.push([step, Math.round(now - mark)]);
    mark = now;
  };

  // Multisampling every pixel four times is the dearest way to smooth edges;
  // only strong cards get it. The middle tier smooths the finished picture
  // instead (see stage/post.ts), and the lightest goes without.
  const multisampled = quality.tier === 'wildfire';
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: multisampled,
    forceWebGL: options.forceWebGL === true,
  });
  await renderer.init();
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
  // On WebGL 2 the bloom's blur shaders and the baking of the reflection map
  // take tens of seconds to compile on some drivers (most of a minute on
  // Windows, measured). There the realm runs sparingly: no bloom, no reflections.
  const sparing = backend === 'webgl2';
  const reflections = !sparing && !options.without?.reflections;
  const bloom = quality.postProcessing && !sparing && !options.without?.post;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = quality.shadows && !options.without?.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  lap('graphics device');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(HALL);
  // Only a breath of haze: enough to set the far end of the table back, not enough to dull it.
  if (!options.without?.fog) scene.fog = new THREE.FogExp2(HALL, 0.009);

  // The hall's reflection is handed to materials one by one (see
  // Materials.reflects) rather than to the whole scene.
  const environment = reflections ? createEnvironment(renderer) : null;
  lap('reflection map');
  const materials = createMaterials(environment?.texture ?? null);
  // The ink layer letters region names in the display face; make sure it has arrived.
  await document.fonts.load('700 32px Cinzel').catch(() => undefined);

  lap('materials and typeface');
  const ground = buildGround();
  const lighting = createLighting(quality);
  scene.add(lighting.group);

  const terrain = createTerrain(ground, quality.tier === 'candle' ? 0.085 : 0.05, materials);
  lap('terrain');
  const lifts: Lift[] = (Object.keys(SITES) as PlaceId[]).map((id) => createLift(id, SITES[id], buildHoldfast(id, SITES[id], materials), materials));

  // Everything that stands on the land rises out of the sea with it.
  const land = new THREE.Group();
  land.name = 'land';
  const grounded: Part[] = [terrain, createWall(materials)];
  for (const part of grounded) land.add(part.object);
  for (const lift of lifts) land.add(lift.object);
  scene.add(land);

  const fixed: Part[] = [
    createTable(materials),
    createSea(materials, terrain.relief),
    createLamp(materials),
    createCandles(materials, quality),
  ];
  if (!options.without?.hall) fixed.push(createHall(materials));
  // The guide's raven: it goes wherever the camera is sent, a little ahead of it.
  const raven = createRaven(materials);
  fixed.push(raven);
  for (const part of fixed) scene.add(part.object);
  const parts: Part[] = [...grounded, ...fixed];
  lap('models');

  const size = () => ({ width: Math.max(1, canvas.clientWidth), height: Math.max(1, canvas.clientHeight) });
  const rig = createCameraRig(size().width, size().height);

  const governor = createGovernor();
  const fit = () => {
    const { width, height } = size();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatioCap) * governor.scale);
    renderer.setSize(width, height, false);
    rig.resize(width, height);
  };
  fit();
  const observer = new ResizeObserver(fit);
  observer.observe(canvas);

  const post = bloom ? createPost(renderer, scene, rig.camera, !multisampled) : null;
  const draw = () => (post ? post.render() : renderer.render(scene, rig.camera));

  // The clock. Reduced motion skips the opening: the world is simply there.
  const still = quality.motion === 'cuts';
  let time = options.freezeAt ?? (still ? ALL_STILL : 0);
  let last = 0;
  let running = true;
  let begun = !options.held;
  let frames = 0;
  const pointer = { x: 0, y: 0 };
  const lean = { x: 0, y: 0 };
  const cost = { pose: 0, draw: 0 };

  // The place the camera has been sent to, and when it set off.
  let attending: { lift: Lift; since: number } | null = null;
  const subjectOf = (lift: Lift): Subject => ({
    x: lift.site.at[0],
    z: lift.site.at[1],
    radius: lift.site.radius,
    height: lift.height,
    // The Weirwood stands beyond the Wall; seen from the south there would be nothing to see but ice.
    from: lift.site.at[1] < WALL.z ? Math.PI - 0.6 : undefined,
  });
  const attendTo = (place: PlaceId | null, since: number) => {
    const lift = place ? (lifts.find((candidate) => candidate.id === place) ?? null) : null;
    if (lift === (attending?.lift ?? null)) return;
    attending = lift ? { lift, since } : null;
    rig.attend(lift ? subjectOf(lift) : null, since);
    raven.fly(lift?.id ?? null, since);
  };
  // A still of a close-up: as if the camera had arrived long ago.
  if (options.attend) attendTo(options.attend, time - (options.attendedFor ?? 100));

  const pose = () => {
    lighting.pose(time);
    land.position.y = -SUNK * (1 - easeOutBack(span(time, INTRO.land.start, INTRO.land.duration), 0.035));
    for (const part of parts) part.pose?.(time);

    let saluting = false;
    for (const lift of lifts) {
      // The salute begins as the camera closes in, not the instant it sets off.
      const flourish = attending?.lift === lift ? span(time, attending.since + FLIGHT * 0.5, SALUTE) : 0;
      if (flourish > 0 && flourish < 1) saluting = true;
      lift.pose(time - riseStart(lift.id), flourish);
    }

    rig.pose(time, lean, still || options.freezeAt !== undefined ? 0 : 1);
    if (options.view) {
      rig.camera.position.set(...options.view.from);
      rig.target.set(...options.view.at);
      rig.camera.lookAt(rig.target);
    }

    // Shadows cover whatever is in view: the whole table from afar, or just
    // the place in front of the camera, which makes them several times sharper.
    const distance = rig.camera.position.distanceTo(rig.target);
    const close = distance < 13;
    lighting.frame(close ? rig.target : TABLE_CENTRE, close ? Math.max(2.4, distance * 0.52) : 15, time < ALL_STILL || saluting || raven.aloft(time) || raven.stirring(time) || frames < 3);
  };

  // Compile every shader before the clock starts, so the opening is not
  // spent stuttering through first-use compilation.
  pose();
  await renderer.compileAsync(scene, rig.camera);
  lap('shader compilation');
  // Draw once now, so the post-processing shaders are built before the clock runs too.
  draw();
  lap('first draw');

  const frame = (now: number) => {
    // Clamp the step: after a background tab or a long hitch, carry on from
    // where the world was rather than leaping ahead.
    const elapsed = last === 0 ? 0 : now - last;
    const dt = Math.min(0.1, elapsed / 1000);
    last = now;
    frames++;
    if (options.freezeAt === undefined && begun) {
      time += dt;
      // If frames are arriving late, draw fewer pixels; if early, restore them.
      if (governor.frame(elapsed) !== null) fit();
    }

    const ease = 1 - Math.exp(-dt * 3);
    lean.x += (pointer.x - lean.x) * ease;
    lean.y += (pointer.y - lean.y) * ease;

    const t0 = performance.now();
    pose();
    const t1 = performance.now();
    draw();
    const t2 = performance.now();
    // A running average: each frame nudges it a twentieth of the way.
    cost.pose += (t1 - t0 - cost.pose) * 0.05;
    cost.draw += (t2 - t1 - cost.draw) * 0.05;
    options.onFrame?.(time);
  };
  renderer.setAnimationLoop(frame);

  const projected = new THREE.Vector3();
  const edge = new THREE.Vector3();
  const right = new THREE.Vector3();
  /** Project a point on the land to CSS pixels; returns false if it is behind the camera or beyond view. */
  const toScreen = (point: THREE.Vector3, out: { x: number; y: number }) => {
    const { width, height } = size();
    projected.copy(point).project(rig.camera);
    out.x = (projected.x * 0.5 + 0.5) * width;
    out.y = (-projected.y * 0.5 + 0.5) * height;
    return projected.z > -1 && projected.z < 1;
  };
  const spot = { x: 0, y: 0 };
  const rim = { x: 0, y: 0 };

  return {
    backend,
    startup,
    get time() {
      return time;
    },
    get opening() {
      return time < INTRO.end;
    },
    get begun() {
      return begun;
    },
    begin() {
      begun = true;
    },
    setSpeaking(speaking) {
      raven.speak(speaking, time);
    },
    get resolution() {
      return governor.scale;
    },
    cost,
    get triangles() {
      return renderer.info.render.triangles;
    },
    get calls() {
      return renderer.info.render.drawCalls;
    },
    get attending() {
      return attending?.lift.id ?? null;
    },
    places: lifts.map((lift) => lift.id),
    locate(out) {
      const settled = span(time, INTRO.labels, 0.8);
      lifts.forEach((lift, i) => {
        const inView = toScreen(lift.crown, spot);
        out[i * 3] = spot.x;
        out[i * 3 + 1] = spot.y;
        const risen = span(time, riseStart(lift.id) + CLIMB, 0.5);
        out[i * 3 + 2] = inView ? Math.min(settled, risen) : 0;
      });
    },
    pick(x, y) {
      let best: { id: PlaceId; depth: number } | null = null;
      right.setFromMatrixColumn(rig.camera.matrixWorld, 0);
      for (const lift of lifts) {
        if (time < riseStart(lift.id) + CLIMB) continue;
        // The holdfast's middle, and a point one radius to the camera's right of it: together, its size on screen.
        edge.set(lift.site.at[0], lift.height * 0.45, lift.site.at[1]);
        if (!toScreen(edge, spot)) continue;
        const depth = projected.z;
        edge.addScaledVector(right, Math.max(lift.site.radius, lift.height * 0.6));
        toScreen(edge, rim);
        const reach = Math.max(22, Math.hypot(rim.x - spot.x, rim.y - spot.y));
        if (Math.hypot(x - spot.x, y - spot.y) <= reach && (!best || depth < best.depth)) best = { id: lift.id, depth };
      }
      return best?.id ?? null;
    },
    attend(place) {
      attendTo(place, time);
    },
    skipOpening() {
      if (time >= INTRO.end) return;
      // Everything stands assembled; the camera leaves its close-up for the resting view.
      time = ALL_STILL;
      rig.release(time);
    },
    setPointer(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
    setRunning(next) {
      if (next === running) return;
      running = next;
      last = 0;
      renderer.setAnimationLoop(next ? frame : null);
    },
    dispose() {
      observer.disconnect();
      renderer.setAnimationLoop(null);
      post?.dispose();
      for (const part of parts) part.dispose();
      for (const lift of lifts) lift.dispose();
      lighting.dispose();
      materials.dispose();
      environment?.dispose();
      renderer.dispose();
    },
  };
}
