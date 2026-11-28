// The realm itself: builds the scene, owns the renderer and the clock, and
// poses every part for the current moment once per frame.

import * as THREE from 'three/webgpu';
import type { Quality } from '../system/capabilities';
import { INTRO, riseStart } from './choreography';
import { createGovernor } from './engine/governor';
import type { PlaceId } from '../content/types';
import { createMaterials } from './kit/materials';
import { SITES } from './map/geography';
import { buildGround } from './map/heightfield';
import { easeOutBack, span } from './math/ease';
import { createCandles } from './parts/candles';
import { createHoldfastYard } from './parts/holdfasts';
import { createLamp } from './parts/lamp';
import { createLift } from './parts/lift';
import type { Part } from './parts/part';
import { createSea } from './parts/sea';
import { createTable } from './parts/table';
import { createTerrain } from './parts/terrain';
import { createWall } from './parts/wall';
import { createCameraRig } from './stage/camera';
import { createEnvironment } from './stage/environment';
import { createLighting } from './stage/lighting';
import { createPost } from './stage/post';

export interface WorldOptions {
  canvas: HTMLCanvasElement;
  quality: Quality;
  /** Hold the clock at this many seconds instead of running it: for stills and tests. */
  freezeAt?: number;
  /** Use the WebGL 2 backend even where WebGPU is available. */
  forceWebGL?: boolean;
  /** Look from one fixed point at another instead of following the camera's path: for inspecting details. */
  view?: { from: [number, number, number]; at: [number, number, number] };
  /** Switch individual features off, to measure what each one costs. */
  without?: { reflections?: boolean; shadows?: boolean; post?: boolean; fog?: boolean };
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
  /** Fraction of full resolution currently being drawn; below 1 when the device is struggling. */
  readonly resolution: number;
  /** The places on the map, in the order `locate` reports them. */
  readonly places: readonly PlaceId[];
  /**
   * Where each place's nameplate belongs on screen. Fills `out` with three
   * numbers per place: x and y in CSS pixels from the canvas's top-left, and
   * how visible the place is yet (0 while its holdfast is still below ground,
   * 1 once it has risen and the camera has settled).
   */
  locate(out: Float32Array): void;
  /** Pointer position over the canvas, −1 to 1 on each axis. */
  setPointer(x: number, y: number): void;
  /** Stop or resume rendering, e.g. while the scroll is being read instead. */
  setRunning(running: boolean): void;
  dispose(): void;
}

const HALL = 0x070504;
/** How far below its resting place the land lies before it rises out of the sea. */
const SUNK = 0.62;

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
  if (!options.without?.fog) scene.fog = new THREE.FogExp2(HALL, 0.018);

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
  const yard = createHoldfastYard(materials);
  const lifts = (Object.keys(SITES) as PlaceId[]).map((id) => createLift(id, SITES[id], yard.build(id, SITES[id]), materials));
  // Everything that stands on the land rises out of the sea with it.
  const land = new THREE.Group();
  land.name = 'land';
  const grounded: Part[] = [terrain, createWall(materials), ...lifts];
  for (const part of grounded) land.add(part.object);
  scene.add(land);

  const fixed: Part[] = [
    createTable(materials),
    createSea(materials, terrain.relief),
    createLamp(materials),
    createCandles(materials, quality),
  ];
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
  let time = options.freezeAt ?? (still ? INTRO.end : 0);
  let last = 0;
  let running = true;
  const pointer = { x: 0, y: 0 };
  const lean = { x: 0, y: 0 };

  const pose = () => {
    lighting.pose(time);
    land.position.y = -SUNK * (1 - easeOutBack(span(time, INTRO.land.start, INTRO.land.duration), 0.035));
    for (const part of parts) part.pose?.(time);
    rig.pose(time, lean, still || options.freezeAt !== undefined ? 0 : 1);
    if (options.view) {
      rig.camera.position.set(...options.view.from);
      rig.camera.lookAt(...options.view.at);
    }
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
    if (options.freezeAt === undefined) {
      time += dt;
      // If frames are arriving late, draw fewer pixels; if early, restore them.
      if (governor.frame(elapsed) !== null) fit();
    }

    const ease = 1 - Math.exp(-dt * 3);
    lean.x += (pointer.x - lean.x) * ease;
    lean.y += (pointer.y - lean.y) * ease;

    pose();
    draw();
    options.onFrame?.(time);
  };
  renderer.setAnimationLoop(frame);

  const projected = new THREE.Vector3();

  return {
    backend,
    startup,
    get time() {
      return time;
    },
    get resolution() {
      return governor.scale;
    },
    places: lifts.map((lift) => lift.id),
    locate(out) {
      const { width, height } = size();
      const settled = span(time, INTRO.labels, 0.8);
      lifts.forEach((lift, i) => {
        projected.copy(lift.crown).project(rig.camera);
        out[i * 3] = (projected.x * 0.5 + 0.5) * width;
        out[i * 3 + 1] = (-projected.y * 0.5 + 0.5) * height;
        const risen = span(time, riseStart(lift.id) + INTRO.rise.duration * 0.8, 0.4);
        // Behind the camera, or beyond the far plane, there is nothing to label.
        out[i * 3 + 2] = projected.z > -1 && projected.z < 1 ? Math.min(settled, risen) : 0;
      });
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
      yard.dispose();
      lighting.dispose();
      materials.dispose();
      environment?.dispose();
      renderer.dispose();
    },
  };
}
