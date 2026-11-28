// The camera. The opening is a sequence of shots: a look at the lamp, three
// close-ups, and a pull-back to the resting view. After that the camera rests
// over the southern end of the table, drifting a little and leaning with the
// pointer, and flies in to any place that is chosen.

import * as THREE from 'three/webgpu';
import { INTRO } from '../choreography';
import { easeInOutCubic, easeInOutSine, lerp, span } from '../math/ease';
import { LAMP_POSITION } from './lighting';

/** On wide screens the table sits this far right of centre, as a fraction of the width, leaving the left for the title. */
const ASIDE = 0.12;
/** On tall screens it sits this far below centre, as a fraction of the height, leaving the top for the title. */
const BELOW = 0.115;
/**
 * On tall screens, while a place's page covers the lower half, the place
 * itself is raised this far above centre so that it is not hidden behind it.
 */
const ABOVE = 0.21;
/** On wide screens a visited place is raised a little too: the guide's captions run along the bottom. */
const RAISED = 0.11;
/** Seconds a flight to or from a chosen place takes. */
export const FLIGHT = 1.9;

export interface View {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

/** Something the camera can be sent to look at closely. */
export interface Subject {
  /** Centre of its footprint on the table. */
  x: number;
  z: number;
  /** Radius of its footprint, and its height. */
  radius: number;
  height: number;
  /**
   * Compass bearing to view it from, in radians: 0 is from due south, a
   * quarter turn is from due east. Defaults to the south-east, where the
   * light models a building best.
   */
  from?: number;
}

export interface CameraRig {
  camera: THREE.PerspectiveCamera;
  /** Where the camera is looking: for fitting shadows to the view. */
  readonly target: THREE.Vector3;
  /**
   * `lean` is the pointer's position, −1 to 1 on each axis, already smoothed.
   * `drift` scales idle motion (0 for reduced motion).
   */
  pose(time: number, lean: { x: number; y: number }, drift: number): void;
  /** Fly to a close view of a subject, or (with null) back to the resting view. Takes effect from `time`. */
  attend(subject: Subject | null, time: number): void;
  /** Leave whatever the camera is doing (the opening included) and glide to the resting view, from `time`. */
  release(time: number): void;
  /** True while a flight is under way or the opening is still running. */
  moving(time: number): boolean;
  /** `width` and `height` are the canvas size in CSS pixels. */
  resize(width: number, height: number): void;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Where the camera rests once the opening is over, for a given screen shape. */
function restingView(aspect: number): View & { fov: number } {
  // 1 for a wide screen, 0 for a tall phone, blending in between.
  const wide = THREE.MathUtils.smoothstep(aspect, 0.7, 1.5);
  // A phone held upright sees the table from high over its southern end,
  // through a wider lens, so the whole length of the continent fits.
  return {
    position: v(lerp(0.4, 7.4, wide), lerp(27, 8.4, wide), lerp(25, 19.6, wide)),
    target: v(lerp(0.2, 1.1, wide), 0, lerp(1.4, -1.4, wide)),
    fov: lerp(50, 30, wide),
  };
}

/** A view of a subject from the south-east, a little above it. `turn` swings the camera round it, in radians. */
function closeView(subject: Subject, aspect: number, turn = 0, closeness = 1): View {
  const tall = 1 - THREE.MathUtils.smoothstep(aspect, 0.7, 1.3);
  // Stand further back from larger things, and further still on a narrow screen.
  const distance = (subject.radius * 2.25 + subject.height * 1.25 + 0.8) * (1 + tall * 0.9) * closeness;
  const elevation = 0.42 + tall * 0.3;
  const bearing = (subject.from ?? 0.55) + turn;
  const target = v(subject.x, subject.height * 0.42 + 0.08, subject.z);
  return {
    target,
    position: v(
      target.x + Math.sin(bearing) * Math.cos(elevation) * distance,
      target.y + Math.sin(elevation) * distance,
      target.z + Math.cos(bearing) * Math.cos(elevation) * distance,
    ),
  };
}

interface Shot {
  /** The shot runs from the end of the one before it until this moment. */
  until: number;
  from: View;
  to: View;
  /** A move between places eases in and out and rises on the way; a held shot drifts steadily. */
  travel?: { rise: number };
}

/** The opening's shot list. */
function storyboard(rest: View, aspect: number): Shot[] {
  const lamp = LAMP_POSITION;
  const capital: Subject = { x: 1.5, z: 2.3, radius: 1.0, height: 0.75 };
  const winterfell: Subject = { x: -0.9, z: -6.3, radius: 0.9, height: 0.65 };

  const lampA: View = { position: v(lamp.x + 2.3, lamp.y + 0.7, lamp.z + 3.6), target: lamp.clone() };
  const lampB: View = { position: v(lamp.x + 1.7, lamp.y + 0.35, lamp.z + 2.9), target: lamp.clone() };
  const capitalA = closeView(capital, aspect, 0.55, 0.92);
  const capitalB = closeView(capital, aspect, -0.1, 0.8);
  const winterfellA = closeView(winterfell, aspect, 0.75, 0.95);
  const winterfellB = closeView(winterfell, aspect, 0.05, 0.82);
  // Along the Wall, west to east, as its blocks go up; ending over Castle Black.
  const wallA: View = { position: v(-4.2, 2.3, -4.6), target: v(-1.9, 0.55, -9.1) };
  const wallB: View = { position: v(2.9, 1.9, -5.0), target: v(0.4, 0.45, -8.75) };

  return [
    { until: 1.6, from: lampA, to: lampB },
    { until: 3.0, from: lampB, to: capitalA, travel: { rise: 0.4 } },
    { until: 6.4, from: capitalA, to: capitalB },
    { until: 7.8, from: capitalB, to: winterfellA, travel: { rise: 1.6 } },
    { until: 10.4, from: winterfellA, to: winterfellB },
    { until: 11.3, from: winterfellB, to: wallA, travel: { rise: 0.3 } },
    { until: 13.8, from: wallA, to: wallB },
    { until: INTRO.cameraSettles, from: wallB, to: rest, travel: { rise: 2.2 } },
  ];
}

export function createCameraRig(width: number, height: number): CameraRig {
  let aspect = width / height;
  const camera = new THREE.PerspectiveCamera(30, aspect, 0.1, 120);
  let rest = restingView(aspect);
  let shots = storyboard(rest, aspect);

  const position = v(0, 0, 0);
  const target = v(0, 0, 0);

  // What the camera is attending to now, and the flight that took it there.
  let subject: Subject | null = null;
  let flight: { from: View; start: number } | null = null;

  // How the picture is slid within the frame to clear whatever is laid over
  // it: the title, or a place's page. `paged` runs from 0 (no page) to 1.
  let frame = { width, height };
  let paged = 0;
  let pagedFrom = 0;
  let offsetApplied = Number.NaN;
  const slide = () => {
    const aside = ASIDE * THREE.MathUtils.smoothstep(aspect, 1.2, 1.6);
    const tall = 1 - THREE.MathUtils.smoothstep(aspect, 0.65, 1.0);
    const vertical = tall * lerp(-BELOW, ABOVE, paged) + (1 - tall) * RAISED * paged;
    const key = aside * 10 + vertical;
    if (key === offsetApplied) return;
    offsetApplied = key;
    if (aside !== 0 || vertical !== 0) {
      camera.setViewOffset(frame.width, frame.height, -aside * frame.width, vertical * frame.height, frame.width, frame.height);
    } else {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
  };

  /** The view of the current subject, or of the whole table, at a moment. Idle motion included. */
  const settledView = (time: number, lean: { x: number; y: number }, drift: number, into: View) => {
    if (subject) {
      // Circle slowly about the place, and lean round it with the pointer.
      const view = closeView(subject, aspect, Math.sin(time * 0.16) * 0.3 * drift - lean.x * 0.35);
      into.position.copy(view.position);
      into.position.y += -lean.y * 0.25;
      into.target.copy(view.target);
    } else {
      into.position.copy(rest.position);
      into.target.copy(rest.target);
      // A slow figure of eight, plus a lean toward the pointer.
      into.position.x += (Math.sin(time * 0.11) * 0.35 + lean.x * 0.9) * drift;
      into.position.y += (Math.sin(time * 0.17 + 1.3) * 0.12 - lean.y * 0.45) * drift;
      into.target.x += lean.x * 0.25 * drift;
    }
  };

  const openingView = (time: number, into: View) => {
    let start = 0;
    for (const shot of shots) {
      if (time < shot.until || shot === shots[shots.length - 1]) {
        const u = span(time, start, shot.until - start);
        const along = shot.travel ? easeInOutCubic(u) : easeInOutSine(u) * 0.5 + u * 0.5;
        into.position.lerpVectors(shot.from.position, shot.to.position, along);
        into.target.lerpVectors(shot.from.target, shot.to.target, along);
        // Between places the camera climbs and comes down again, rather than skimming the table.
        if (shot.travel) into.position.y += Math.sin(along * Math.PI) * shot.travel.rise;
        return;
      }
      start = shot.until;
    }
  };

  const scratch: View = { position: v(0, 0, 0), target: v(0, 0, 0) };

  return {
    camera,
    target,
    pose(time, lean, drift) {
      const still: View = { position, target };
      if (time < INTRO.cameraSettles && !flight && !subject) {
        openingView(time, still);
      } else {
        settledView(time, lean, time < INTRO.cameraSettles ? 0 : drift, still);
        if (flight) {
          const u = span(time, flight.start, FLIGHT);
          paged = lerp(pagedFrom, subject ? 1 : 0, easeInOutCubic(u));
          if (u >= 1) {
            flight = null;
          } else {
            const along = easeInOutCubic(u);
            scratch.position.copy(position);
            scratch.target.copy(target);
            position.lerpVectors(flight.from.position, scratch.position, along);
            target.lerpVectors(flight.from.target, scratch.target, along);
            position.y += Math.sin(along * Math.PI) * 0.7;
          }
        }
      }
      if (!flight) paged = subject ? 1 : 0;
      slide();
      camera.position.copy(position);
      camera.lookAt(target);
    },
    attend(next, time) {
      if (next === subject) return;
      // Leave from wherever the camera is at this instant.
      flight = { from: { position: camera.position.clone(), target: target.clone() }, start: time };
      pagedFrom = paged;
      subject = next;
    },
    release(time) {
      flight = { from: { position: camera.position.clone(), target: target.clone() }, start: time };
      pagedFrom = paged;
      subject = null;
    },
    moving(time) {
      return time < INTRO.cameraSettles || flight !== null;
    },
    resize(nextWidth, nextHeight) {
      aspect = nextWidth / nextHeight;
      camera.aspect = aspect;
      rest = restingView(aspect);
      shots = storyboard(rest, aspect);
      camera.fov = rest.fov;
      frame = { width: nextWidth, height: nextHeight };
      offsetApplied = Number.NaN;
      camera.updateProjectionMatrix();
      slide();
    },
  };
}
