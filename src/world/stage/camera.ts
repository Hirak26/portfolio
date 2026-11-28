// The camera. During the opening it flies down the east coast from the Wall
// to a resting view over the southern end of the table; afterwards it drifts
// a little and leans with the pointer.

import * as THREE from 'three/webgpu';
import { INTRO } from '../choreography';
import { easeInOutCubic, lerp, span } from '../math/ease';

/** On wide screens the table sits this far right of centre, as a fraction of the width, leaving the left for the title. */
const ASIDE = 0.12;
/** On tall screens it sits this far below centre, as a fraction of the height, leaving the top for the title. */
const BELOW = 0.115;

export interface CameraRig {
  camera: THREE.PerspectiveCamera;
  /** `lean` is the pointer's position, −1 to 1 on each axis, already smoothed. `drift` scales idle motion (0 for reduced motion). */
  pose(time: number, lean: { x: number; y: number }, drift: number): void;
  /** `width` and `height` are the canvas size in CSS pixels. */
  resize(width: number, height: number): void;
}

interface View {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

/** Where the camera rests once the opening is over, for a given screen shape. */
function restingView(aspect: number): View {
  // 1 for a wide screen, 0 for a tall phone, blending in between.
  const wide = THREE.MathUtils.smoothstep(aspect, 0.7, 1.5);
  // A phone held upright sees the table from high over its southern end,
  // through a wider lens, so the whole length of the continent fits.
  return {
    position: new THREE.Vector3(lerp(0.4, 7.4, wide), lerp(27, 8.4, wide), lerp(25, 19.6, wide)),
    target: new THREE.Vector3(lerp(0.2, 1.1, wide), 0, lerp(1.4, -1.4, wide)),
    fov: lerp(50, 30, wide),
  };
}

export function createCameraRig(width: number, height: number): CameraRig {
  const aspect = width / height;
  const camera = new THREE.PerspectiveCamera(30, aspect, 0.1, 120);
  let rest = restingView(aspect);
  let flight = buildFlight(rest);

  const position = new THREE.Vector3();
  const target = new THREE.Vector3();

  return {
    camera,
    pose(time, lean, drift) {
      const along = easeInOutCubic(span(time, 0, INTRO.cameraSettles));
      flight.position.getPoint(along, position);
      flight.target.getPoint(along, target);

      // Idle: a slow figure of eight, plus a lean toward the pointer.
      const settled = span(time, INTRO.cameraSettles - 1, 1.5) * drift;
      position.x += (Math.sin(time * 0.11) * 0.35 + lean.x * 0.9) * settled;
      position.y += (Math.sin(time * 0.17 + 1.3) * 0.12 - lean.y * 0.45) * settled;
      target.x += lean.x * 0.25 * settled;

      camera.position.copy(position);
      camera.lookAt(target);
      if (camera.fov !== rest.fov) {
        camera.fov = rest.fov;
        camera.updateProjectionMatrix();
      }
    },
    resize(nextWidth, nextHeight) {
      const nextAspect = nextWidth / nextHeight;
      camera.aspect = nextAspect;
      rest = restingView(nextAspect);
      flight = buildFlight(rest);
      camera.fov = rest.fov;
      // Slide the whole picture aside (wide screens) or down (tall ones)
      // without changing its perspective, to clear the title.
      const aside = ASIDE * THREE.MathUtils.smoothstep(nextAspect, 1.2, 1.6);
      const below = BELOW * (1 - THREE.MathUtils.smoothstep(nextAspect, 0.65, 1.0));
      if (aside > 0 || below > 0) {
        camera.setViewOffset(nextWidth, nextHeight, -aside * nextWidth, -below * nextHeight, nextWidth, nextHeight);
      } else {
        camera.clearViewOffset();
      }
      camera.updateProjectionMatrix();
    },
  };
}

function buildFlight(rest: View) {
  return {
    position: new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(6.2, 3.1, -13.6), // low over the north-east corner, beside the Wall
        new THREE.Vector3(9.4, 5.6, -3.5), // out over the narrow sea, climbing
        new THREE.Vector3(9.0, 6.6, 8.5), // abreast of the capital
        rest.position,
      ],
      false,
      'centripetal',
    ),
    target: new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0.4, 0.9, -7.6),
        new THREE.Vector3(0.6, 0.3, -4.0),
        new THREE.Vector3(1.0, 0.1, 0.5),
        rest.target,
      ],
      false,
      'centripetal',
    ),
  };
}
