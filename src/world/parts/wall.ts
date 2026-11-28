// The Wall: a rampart of ice across the north, raised block by block from
// west to east, with the winch cage that carries the Watch up its face.

import * as THREE from 'three/webgpu';
import { color, float, mix, positionGeometry, positionWorld, smoothstep, vec2 } from 'three/tsl';
import { INTRO } from '../choreography';
import type { Materials } from '../kit/materials';
import { SITES, WALL } from '../map/geography';
import { PLAIN } from '../map/heightfield';
import { easeOutBack, span } from '../math/ease';
import { between, mulberry32 } from '../math/rng';
import type { Part } from './part';

const BLOCKS = 36;
const DEPTH = 0.24;
/** How high the Wall stands above the plain. */
export const HEIGHT = 1.25;

export function createWall(materials: Materials): Part {
  const group = new THREE.Group();
  group.name = 'the-wall';

  const rng = mulberry32(700);
  const width = (WALL.eastX - WALL.westX) / BLOCKS;
  const blocks = Array.from({ length: BLOCKS }, (_, i) => ({
    x: WALL.westX + (i + 0.5) * width,
    z: WALL.z + between(rng, -0.014, 0.014),
    height: HEIGHT + between(rng, -0.05, 0.05),
    width: width * between(rng, 1.0, 1.05),
  }));

  // Ice: pale at the top where it catches the light, deep blue within, and
  // faintly lit from inside so it glows against the dark of the hall.
  const ice = materials.reflects(new THREE.MeshStandardNodeMaterial({ metalness: 0 }), 0.5);
  // A unit box runs from −0.5 to 0.5; turn that into 0 at the foot, 1 at the
  // crest. (positionGeometry is the box as modelled; positionLocal would
  // already have each block's own placement and size applied.)
  const up = positionGeometry.y.add(0.5);
  // Vertical seams and fractures, running the height of the face.
  const seams = materials.noise.streaks(vec2(positionWorld.x.add(positionWorld.z), positionWorld.y), 11.0, 0.9).r;
  const fractured = smoothstep(0.25, 0.72, seams);
  // Blue in the body, white where snow lies along the crest.
  const body = mix(color(0x1f76b0), color(0x6fb9e0), fractured);
  ice.colorNode = mix(body, color(0xf2fbff), smoothstep(0.9, 0.995, up));
  ice.roughnessNode = mix(float(0.08), float(0.55), smoothstep(0.86, 0.99, up));
  // Ice holds light: it glows from within, more strongly along its fractures,
  // so the Wall stays cold however warm the lamp that falls on it.
  ice.emissiveNode = mix(color(0x0f5e98), color(0x4fb2e6), fractured).mul(mix(float(1.25), float(0.75), up));

  const unit = new THREE.BoxGeometry(1, 1, 1);
  const rampart = new THREE.InstancedMesh(unit, ice, BLOCKS);
  rampart.castShadow = true;
  rampart.receiveShadow = true;
  group.add(rampart);

  // The winch cage and its rails, on the south face above Castle Black.
  const cageX = SITES['the-wall'].at[0] + 0.42;
  const face = WALL.z + DEPTH / 2;
  const rails = new THREE.Group();
  for (const dx of [-0.035, 0.035]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.008, HEIGHT - 0.1, 0.008), materials.bronze);
    rail.position.set(cageX + dx, PLAIN + (HEIGHT - 0.1) / 2, face + 0.012);
    rails.add(rail);
  }
  const cage = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.035), materials.brass);
  rails.add(cage);
  group.add(rails);

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const upright = new THREE.Quaternion();
  const wallDone = INTRO.wall.start + BLOCKS * INTRO.wall.stagger + INTRO.wall.duration;

  return {
    object: group,
    pose(time) {
      blocks.forEach((b, i) => {
        const risen = easeOutBack(span(time, INTRO.wall.start + i * INTRO.wall.stagger, INTRO.wall.duration), 0.04);
        // Each block starts wholly below ground and is driven up to stand on it.
        position.set(b.x, PLAIN + b.height / 2 - (b.height + 0.05) * (1 - risen), b.z);
        scale.set(b.width, b.height, DEPTH);
        rampart.setMatrixAt(i, matrix.compose(position, upright, scale));
      });
      rampart.instanceMatrix.needsUpdate = true;

      // The cage appears once the Wall stands, then rides slowly up and down.
      rails.visible = time > wallDone - 0.3;
      rampart.visible = time > INTRO.wall.start - 0.1;
      const ride = Math.sin((time - wallDone) * 0.35) * 0.5 + 0.5;
      cage.position.set(cageX, PLAIN + 0.08 + ride * (HEIGHT - 0.3), face + 0.03);
    },
    dispose() {
      unit.dispose();
      ice.dispose();
      rails.traverse((node) => (node as THREE.Mesh).geometry?.dispose());
    },
  };
}
