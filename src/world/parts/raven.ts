// The guide, in the flesh (or rather in clockwork): a raven of blued steel
// with a brass beak, three ember eyes and a winding key between its shoulders.
// It waits on the table's rim, flies ahead of the camera to whichever place
// is being visited, and perches beside it while the story is told.
//
// Like everything else it is posed from the clock. A flight is a record of
// where it left from, where it is bound and when; the pose at any moment
// follows from that, so a still of any instant can be drawn on its own.

import * as THREE from 'three/webgpu';
import type { PlaceId } from '../../content/types';
import { INTRO } from '../choreography';
import { SURFACE, block, drum, fuse, made, paint, slab } from '../kit/geometry';
import type { Materials } from '../kit/materials';
import { BOUNDS, SITES, WALL, type Site } from '../map/geography';
import { PLAIN } from '../map/heightfield';
import { easeInOutSine, lerp, smoothstep, span } from '../math/ease';
import type { Part } from './part';
import { RIM_TOP, RIM_WIDTH } from './table';
import { HEIGHT as WALL_HEIGHT } from './wall';

export interface Raven extends Part {
  /**
   * Send the raven to perch beside a place, or (with null) back to its post on
   * the table's rim. It leaves at `time` from wherever it then is, in the air
   * or not, and arrives `over` seconds later.
   */
  fly(to: PlaceId | null, time: number, over?: number): void;
  /** The guide has begun or stopped speaking, at `time`: the raven nods along while he does. */
  speak(speaking: boolean, time: number): void;
  /** True while it is on the wing (and for a moment after it lands): its shadow is moving. */
  aloft(time: number): boolean;
}

/** Beak to tail, in table units. A toy among toys: about half the height of a keep. */
const SIZE = 0.38;
/** Wingbeats a second. */
const BEAT = 3.3;
/**
 * Seconds an ordinary flight between places takes. A little longer than the
 * camera's own, so that it comes in to land just as the place's collar, which
 * turns in salute as the camera closes, comes to rest under it.
 */
const FLIGHT = 2.7;

interface Spot {
  at: THREE.Vector3;
  /** Which way it faces once settled: radians from south, turning toward east. */
  facing: number;
}

interface Leg {
  from: Spot;
  to: Spot;
  depart: number;
  arrive: number;
  /** How high above the straight line the flight arcs at its middle. */
  lift: number;
  /**
   * If the flight crosses the Wall: how far along it does so (0 to 1), and
   * how much higher than its arc it must be there to clear the ice.
   */
  wall: { at: number; rise: number } | null;
  /** How far open the wings already were on leaving (1 if it was turned back in mid-air). */
  aloft: number;
}

const facingToward = (from: THREE.Vector3, x: number, z: number) => Math.atan2(x - from.x, z - from.z);

/** Its post when no place is being visited: the east rim of the table, looking in over the map. */
function post(): Spot {
  const at = new THREE.Vector3(BOUNDS.maxX + RIM_WIDTH * 0.5, RIM_TOP + 0.03, 5.1);
  return { at, facing: facingToward(at, 0.5, 2.5) };
}

/** Height of a collar's upper face above the plain (see lift.ts). */
const COLLAR_TOP = 0.07;

/**
 * Where it stands at a place: on the brass collar round it, to the right as
 * the camera sees it and a little toward the front, turned to look at what it
 * is describing. `viewedFrom` is the bearing the camera views the place from.
 */
export function perchBeside(site: Site, viewedFrom = 0.55): Spot {
  const bearing = viewedFrom + 0.95;
  const reach = site.radius + 0.055;
  const at = new THREE.Vector3(site.at[0] + Math.sin(bearing) * reach, PLAIN + COLLAR_TOP + 0.006, site.at[1] + Math.cos(bearing) * reach);
  return { at, facing: facingToward(at, site.at[0], site.at[1]) + 0.75 };
}

const spotFor = (place: PlaceId | null): Spot => {
  if (!place) return post();
  const site = SITES[place];
  // Beyond the Wall the camera looks back from the north (see world.ts).
  return perchBeside(site, site.at[1] < WALL.z ? Math.PI - 0.6 : 0.55);
};

/** The height the raven keeps when it crosses the Wall: the top of the ice, and room to spare. */
const WALL_CLEARANCE = PLAIN + WALL_HEIGHT + 0.32;

/** A flight from one spot to another, arced over whatever lies between. */
function plan(from: Spot, to: Spot, depart: number, arrive: number, aloft = 0): Leg {
  const distance = Math.hypot(to.at.x - from.at.x, to.at.z - from.at.z);
  const lift = Math.max(0.5, distance * 0.14);
  let wall: Leg['wall'] = null;
  if (from.at.z < WALL.z !== to.at.z < WALL.z) {
    // The Wall lies across the way. Where the arc alone would not clear it,
    // the raven climbs to its top and comes down the far side.
    const at = (WALL.z - from.at.z) / (to.at.z - from.at.z);
    const arc = lerp(from.at.y, to.at.y, at) + Math.sin(at * Math.PI) * lift;
    wall = { at, rise: Math.max(0, WALL_CLEARANCE - arc) };
  }
  return { from, to, depart, arrive, lift, aloft, wall };
}

/** How much of a Wall-crossing's extra height is in hand, `s` of the way along the flight: all of it at the Wall itself. */
function overTheWall(at: number, s: number): number {
  const before = Math.min(at, 0.3);
  const after = Math.min(1 - at, 0.3);
  return s <= at ? smoothstep(at - before, at, s) : 1 - smoothstep(at, at + after, s);
}

/** The opening's itinerary: it leads the camera to each of the three places, then returns to its post. */
function openingLegs(): Leg[] {
  const stops: [PlaceId | null, depart: number, arrive: number][] = [
    ['kings-landing', 1.3, 3.1],
    ['winterfell', 6.1, 7.9],
    ['the-wall', 10.1, 11.5],
    [null, 13.7, INTRO.cameraSettles - 0.2],
  ];
  const legs: Leg[] = [];
  let from = post();
  for (const [place, depart, arrive] of stops) {
    const to = spotFor(place);
    legs.push(plan(from, to, depart, arrive));
    from = to;
  }
  return legs;
}

// ---- The model, drawn one unit long and facing +z ---------------------------

const STEEL = 0x1d2330;
const STEEL_LIGHT = 0x303950;
const BRASS = 0xb08a3c;
const EMBER = 0xff5a26;

function bodyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const lump = (radius: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, colour: number, tilt = 0) => {
    const g = new THREE.IcosahedronGeometry(radius, 1);
    g.scale(sx, sy, sz);
    if (tilt) g.rotateX(tilt);
    g.translate(x, y, z);
    parts.push(paint(g, colour));
  };
  // Breast and back, the neck's ruff, the head.
  lump(1, 0.17, 0.165, 0.33, 0, 0.29, -0.02, STEEL, -0.16);
  lump(1, 0.125, 0.12, 0.15, 0, 0.36, 0.2, STEEL_LIGHT, -0.5);
  lump(1, 0.105, 0.1, 0.125, 0, 0.43, 0.31, STEEL);

  // The beak: heavy, slightly hooked, brass.
  const beak = new THREE.ConeGeometry(0.048, 0.22, 6);
  beak.rotateX(Math.PI / 2 + 0.12);
  beak.translate(0, 0.415, 0.5);
  parts.push(paint(beak, BRASS));

  // Three eyes: one either side, and the third above and between them.
  for (const [x, y, z] of [
    [-0.082, 0.455, 0.37],
    [0.082, 0.455, 0.37],
    [0, 0.525, 0.36],
  ] as const) {
    const eye = new THREE.OctahedronGeometry(0.024, 1);
    eye.translate(x, y, z);
    parts.push(made(paint(eye, EMBER), SURFACE.lit));
  }

  // Tail: three long feathers, fanned.
  for (const turn of [-0.3, 0, 0.3]) {
    const feather = new THREE.BoxGeometry(0.075, 0.014, 0.36);
    feather.translate(0, 0, -0.18);
    feather.rotateX(0.2);
    feather.rotateY(turn);
    feather.translate(0, 0.27, -0.27);
    parts.push(paint(feather, turn === 0 ? STEEL_LIGHT : STEEL));
  }

  // Legs and feet, brass.
  for (const x of [-0.06, 0.06]) {
    parts.push(drum(x, 0.0, 0.013, 0.17, BRASS, { sides: 5 }));
    parts.push(block(x, 0.035, 0.03, 0.012, 0.11, BRASS));
  }

  // The winding key between its shoulders: this raven is clockwork, like the realm.
  parts.push(drum(0, -0.04, 0.012, 0.11, BRASS, { base: 0.43, sides: 5 }));
  const bow = new THREE.TorusGeometry(0.045, 0.012, 5, 12);
  bow.translate(0, 0.585, -0.04);
  parts.push(paint(bow, BRASS));
  // A collar where the neck meets the breast.
  const collar = new THREE.TorusGeometry(0.112, 0.014, 5, 14);
  collar.rotateX(-0.55);
  collar.translate(0, 0.35, 0.15);
  parts.push(paint(collar, BRASS));
  return fuse(parts);
}

/** One wing, hinged at the origin and reaching toward `side` (+1 right, −1 left). */
function wingGeometry(side: 1 | -1): THREE.BufferGeometry {
  // The planform in (x, z): a leading edge sweeping back to the tip, then
  // five primaries along the trailing edge, each a notch deeper than the last.
  const outline: [number, number][] = [
    [0, 0.15],
    [0.42, 0.2],
    [0.78, 0.13],
    [0.98, -0.02],
    [0.9, -0.12],
    [0.83, -0.05],
    [0.74, -0.2],
    [0.66, -0.1],
    [0.55, -0.25],
    [0.47, -0.13],
    [0.33, -0.27],
    [0.25, -0.15],
    [0.08, -0.24],
    [0, -0.17],
  ];
  const shape = new THREE.Shape();
  outline.forEach(([x, z], i) => (i === 0 ? shape.moveTo(x * side, z) : shape.lineTo(x * side, z)));
  shape.closePath();
  const feathers = paint(slab(shape, 0.01, 0.02), STEEL);
  // A lighter band of coverts along the leading edge, laid on top.
  const coverts = new THREE.Shape();
  [
    [0, 0.15],
    [0.42, 0.2],
    [0.78, 0.13],
    [0.74, 0.04],
    [0.4, 0.07],
    [0, 0.03],
  ].forEach(([x, z], i) => (i === 0 ? coverts.moveTo((x as number) * side, z as number) : coverts.lineTo((x as number) * side, z as number)));
  coverts.closePath();
  return fuse([feathers, paint(slab(coverts, 0.022, 0.012), STEEL_LIGHT)]);
}

export function createRaven(materials: Materials): Raven {
  const raven = new THREE.Group();
  raven.name = 'raven';
  raven.scale.setScalar(SIZE);

  // Everything that pitches and nods together.
  const frame = new THREE.Group();
  raven.add(frame);
  const body = new THREE.Mesh(bodyGeometry(), materials.painted);
  body.castShadow = true;
  frame.add(body);
  const wings = ([1, -1] as const).map((side) => {
    const wing = new THREE.Mesh(wingGeometry(side), materials.painted);
    wing.position.set(side * 0.13, 0.37, 0.06);
    wing.castShadow = true;
    frame.add(wing);
    return { wing, side };
  });

  let legs = openingLegs();
  // When the guide last began or stopped speaking.
  let voice = { speaking: false, since: -100 };

  const state = { at: new THREE.Vector3(), heading: 0, open: 0, pitch: 0, perched: 1 };
  const turnToward = (from: number, to: number, t: number) => {
    const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    return from + delta * t;
  };

  /** Where the raven is and how it holds itself at a moment. */
  const whereAt = (time: number) => {
    let leg: Leg | null = null;
    for (const candidate of legs) if (candidate.depart <= time) leg = candidate;
    if (!leg) {
      const first = legs[0]?.from ?? post();
      state.at.copy(first.at);
      state.heading = first.facing;
      state.open = 0;
      state.pitch = 0;
      state.perched = 1;
      return;
    }
    const u = span(time, leg.depart, leg.arrive - leg.depart);
    if (u >= 1) {
      state.at.copy(leg.to.at);
      state.heading = leg.to.facing;
      state.open = 0;
      state.pitch = 0;
      state.perched = 1;
      return;
    }
    const s = easeInOutSine(u);
    state.at.lerpVectors(leg.from.at, leg.to.at, s);
    state.at.y += Math.sin(s * Math.PI) * leg.lift;
    if (leg.wall) state.at.y += leg.wall.rise * overTheWall(leg.wall.at, s);
    // It turns onto its course as it leaves, and round to face its subject as it comes in.
    const course = Math.atan2(leg.to.at.x - leg.from.at.x, leg.to.at.z - leg.from.at.z);
    const leaving = turnToward(leg.from.facing, course, smoothstep(0, 0.2, u));
    state.heading = turnToward(leaving, leg.to.facing, smoothstep(0.76, 1, u));
    // Wings open in the first instant and close in the last.
    state.open = Math.max(leg.aloft * (1 - u * 5), smoothstep(0, 0.07, u)) * (1 - smoothstep(0.9, 1, u));
    // Nose up to climb, down to descend, and up again to flare before the feet touch.
    state.pitch = -0.42 * Math.cos(s * Math.PI) * Math.sin(u * Math.PI) ** 0.5 - 0.55 * smoothstep(0.84, 0.97, u) * (1 - smoothstep(0.97, 1, u));
    state.perched = 0;
  };

  return {
    object: raven,
    aloft(time) {
      return legs.some((leg) => time >= leg.depart && time < leg.arrive + 0.15);
    },
    fly(to, time, over = FLIGHT) {
      whereAt(time);
      const from: Spot = { at: state.at.clone(), facing: state.heading };
      const target = spotFor(to);
      // Nothing to do if it is already there, or already on its way there.
      const last = legs[legs.length - 1];
      if (last && last.depart <= time && last.to.at.distanceToSquared(target.at) < 1e-6) return;
      if (!last && from.at.distanceToSquared(target.at) < 1e-6) return;
      // Whatever was planned from here on is abandoned.
      legs = legs.filter((leg) => leg.depart <= time);
      const dwell = state.perched ? 0.12 : 0;
      legs.push(plan(from, target, time + dwell, time + Math.max(0.4, over), state.open));
    },
    speak(speaking, time) {
      if (speaking !== voice.speaking) voice = { speaking, since: time };
    },
    pose(time) {
      whereAt(time);
      raven.position.copy(state.at);

      // Perched, it is never quite still: it shifts its weight and looks about.
      const idle = state.perched;
      const telling = voice.speaking ? span(time, voice.since, 0.35) : 1 - span(time, voice.since, 0.5);
      raven.rotation.y = state.heading + idle * (Math.sin(time * 0.53 + 1.1) * 0.16 + Math.sin(time * 1.31) * 0.05);
      // While the guide speaks it dips and lifts its head with the words.
      const nod = (Math.sin(time * 6.1) * 0.5 + Math.sin(time * 3.7 + 0.8) * 0.5) * 0.085 * telling * idle;
      frame.rotation.x = state.pitch + nod - 0.2 * idle;
      frame.position.y = idle * Math.abs(Math.sin(time * 1.9)) * 0.012;

      const beat = Math.sin(time * Math.PI * 2 * BEAT);
      for (const { wing, side } of wings) {
        const open = state.open;
        // Open: beating about the shoulder. Folded: swept back along the body and drooped.
        wing.rotation.z = side * lerp(-0.62, 0.14 + 0.72 * beat, open);
        wing.rotation.y = side * lerp(1.42, 0.06 * beat, open);
        wing.scale.x = lerp(0.56, 1, open);
      }
    },
    dispose() {
      body.geometry.dispose();
      for (const { wing } of wings) wing.geometry.dispose();
    },
  };
}
