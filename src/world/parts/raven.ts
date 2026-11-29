// The guide, in the flesh (or rather in clockwork): a raven of blued steel
// with a brass beak, three ember eyes and a winding key between its shoulders.
// It waits on the table's rim, flies ahead of the camera to whichever place
// is being visited, and perches beside it while the story is told. How it is
// made is in ravenModel.ts; this is how it behaves.
//
// Like everything else it is posed from the clock. A flight is a record of
// where it left from, where it is bound and when; the pose at any moment
// follows from that, so a still of any instant can be drawn on its own.

import * as THREE from 'three/webgpu';
import type { PlaceId } from '../../content/types';
import { INTRO } from '../choreography';
import type { Materials } from '../kit/materials';
import { BOUNDS, SITES, WALL, type Site } from '../map/geography';
import { PLAIN } from '../map/heightfield';
import { easeInOutSine, lerp, smoothstep, span } from '../math/ease';
import type { Part } from './part';
import { JOINTS, buildRaven } from './ravenModel';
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
  /** True in the moments a perched raven turns its head or flicks its tail: its shadow should be redrawn. */
  stirring(time: number): boolean;
}

/** Table units to one of the model's own (it is about 1.3 long, beak to tail): a toy among toys, half the height of a keep. */
const SIZE = 0.37;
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

// ---- How it holds itself ----------------------------------------------------

/** How often, in seconds, a perched raven finds something new to look at; and how long the turn of its head takes. */
const GLANCE = 2.3;
const SNAP = 0.17;

/** A number between 0 and 1 that is always the same for the same count: what the raven "decides" at each glance. */
const whim = (count: number, salt: number) => {
  const x = Math.sin(count * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export function createRaven(materials: Materials): Raven {
  const model = buildRaven();
  const raven = new THREE.Group();
  raven.name = 'raven';
  raven.scale.setScalar(SIZE);

  const hang = (geometry: THREE.BufferGeometry, on: THREE.Object3D, at: THREE.Vector3) => {
    const mesh = new THREE.Mesh(geometry, materials.plumage);
    mesh.position.copy(at);
    mesh.castShadow = true;
    on.add(mesh);
    return mesh;
  };
  const fromHip = (joint: THREE.Vector3, side = 1) => new THREE.Vector3(joint.x * side, joint.y, joint.z).sub(JOINTS.hip);

  // The legs stand where they are put. Everything else pitches and bows about the hips.
  const legs = hang(model.legs, raven, JOINTS.hip);
  const frame = new THREE.Group();
  frame.position.copy(JOINTS.hip);
  raven.add(frame);
  hang(model.body, frame, new THREE.Vector3());
  const head = hang(model.head, frame, fromHip(JOINTS.neck));
  head.rotation.order = 'YXZ';
  const tail = hang(model.tail, frame, fromHip(JOINTS.rump));
  const key = hang(model.key, frame, fromHip(JOINTS.key));
  const wings = model.wings.map(({ side, folded, arm, hand }) => {
    const shoulder = hang(arm, frame, fromHip(JOINTS.shoulder, side));
    const wrist = hang(hand, shoulder, new THREE.Vector3(JOINTS.wrist.x * side, JOINTS.wrist.y, JOINTS.wrist.z).multiplyScalar(JOINTS.span));
    return { side, furled: hang(folded, frame, fromHip(JOINTS.bend, side)), shoulder, wrist };
  });

  let legsFlown = openingLegs();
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
    for (const candidate of legsFlown) if (candidate.depart <= time) leg = candidate;
    if (!leg) {
      const first = legsFlown[0]?.from ?? post();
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

  /** Which way a perched raven's head is turned at a moment: it looks at one thing, then snaps to the next. */
  const glance = (time: number, salt: number, reach: number) => {
    const count = Math.floor(time / GLANCE);
    const aim = (at: number) => (whim(at, salt) - 0.5) * 2 * reach;
    return lerp(aim(count - 1), aim(count), smoothstep(0, SNAP, time - count * GLANCE));
  };

  return {
    object: raven,
    aloft(time) {
      return legsFlown.some((leg) => time >= leg.depart && time < leg.arrive + 0.15);
    },
    stirring(time) {
      const since = time - Math.floor(time / GLANCE) * GLANCE;
      return since < SNAP + 0.05;
    },
    fly(to, time, over = FLIGHT) {
      whereAt(time);
      const from: Spot = { at: state.at.clone(), facing: state.heading };
      const target = spotFor(to);
      // Nothing to do if it is already there, or already on its way there.
      const last = legsFlown[legsFlown.length - 1];
      if (last && last.depart <= time && last.to.at.distanceToSquared(target.at) < 1e-6) return;
      if (!last && from.at.distanceToSquared(target.at) < 1e-6) return;
      // Whatever was planned from here on is abandoned.
      legsFlown = legsFlown.filter((leg) => leg.depart <= time);
      const dwell = state.perched ? 0.12 : 0;
      legsFlown.push(plan(from, target, time + dwell, time + Math.max(0.4, over), state.open));
    },
    speak(speaking, time) {
      if (speaking !== voice.speaking) voice = { speaking, since: time };
    },
    pose(time) {
      whereAt(time);
      raven.position.copy(state.at);
      const open = state.open;
      // How settled it is: wholly so on its perch, not at all on the wing, and
      // passing smoothly between the two as its wings open and close.
      const idle = 1 - open;
      const telling = voice.speaking ? span(time, voice.since, 0.35) : 1 - span(time, voice.since, 0.5);

      // Perched, it stands proud, shifts its weight, and breathes.
      raven.rotation.y = state.heading + idle * Math.sin(time * 0.41 + 1.1) * 0.07;
      const stance = -0.33 * idle;
      frame.rotation.x = state.pitch + stance + idle * Math.sin(time * 1.7) * 0.012;
      frame.position.y = JOINTS.hip.y + idle * Math.sin(time * 1.7 + 0.6) * 0.004;

      // The head. Perched, it looks about in quick turns, as a bird does, and
      // now and then cocks it to one side; while the guide speaks it attends,
      // and dips and lifts with the words. Flying, it looks where it is going.
      const count = Math.floor(time / GLANCE);
      const cocked = whim(count, 5) > 0.62 ? (whim(count, 6) > 0.5 ? 1 : -1) : 0;
      const cockedBefore = whim(count - 1, 5) > 0.62 ? (whim(count - 1, 6) > 0.5 ? 1 : -1) : 0;
      const roll = lerp(cockedBefore, cocked, smoothstep(0, SNAP, time - count * GLANCE)) * 0.3;
      const nod = (Math.sin(time * 6.1) * 0.5 + Math.sin(time * 3.7 + 0.8) * 0.5) * 0.11 * telling;
      head.rotation.y = idle * glance(time, 1, lerp(0.75, 0.3, telling));
      head.rotation.x = idle * (0.24 + glance(time, 2, 0.14) + nod) - state.pitch * 0.5;
      head.rotation.z = idle * roll * (1 - telling * 0.6);

      // The tail hangs level behind a perched bird, flicks when it shifts, and spreads to fly.
      const flick = Math.max(0, Math.sin(time * 0.83 + 2)) ** 12 * Math.sin(time * 21) * 0.09;
      tail.rotation.x = idle * (0.2 + flick) + open * 0.06;
      tail.scale.x = lerp(0.72, 1.5, open);

      // The legs trail behind in the air.
      legs.rotation.x = open * 1.25;

      // The key turns as clockwork does, a tooth at a time: slowly at rest, briskly while it speaks or flies.
      const pace = lerp(0.6, 3.2, Math.max(telling, open));
      const teeth = time * pace;
      key.rotation.set(-0.34, (Math.floor(teeth) + smoothstep(0, 0.35, teeth - Math.floor(teeth))) * (Math.PI / 4), 0);

      const phase = time * Math.PI * 2 * BEAT;
      const beat = Math.sin(phase);
      const unfurled = smoothstep(0.02, 0.45, open);
      for (const { side, furled, shoulder, wrist } of wings) {
        // Folded: the furled wing lies along the flank. As it opens, that
        // draws in to its bend and the spread wing unfolds out of it.
        furled.visible = unfurled < 0.98;
        furled.scale.setScalar(Math.max(0.02, 1 - unfurled));
        shoulder.visible = open > 0.02;
        // Spread: beating about the shoulder, the hand following a little behind the arm and
        // sweeping back on the upstroke, as a wing does.
        shoulder.rotation.z = side * lerp(-0.5, 0.12 + 0.66 * beat, open);
        shoulder.rotation.y = side * lerp(1.3, 0.05 * beat, open);
        shoulder.scale.x = lerp(0.3, 1, open);
        wrist.rotation.z = side * open * 0.42 * Math.sin(phase - 1.0);
        wrist.rotation.y = side * (lerp(0.9, 0, open) + open * 0.2 * Math.max(0, -Math.cos(phase)));
      }
    },
    dispose() {
      for (const geometry of [model.body, model.head, model.tail, model.legs, model.key]) geometry.dispose();
      for (const wing of model.wings) for (const geometry of [wing.folded, wing.arm, wing.hand]) geometry.dispose();
    },
  };
}
