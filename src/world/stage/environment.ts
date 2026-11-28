// What the metal reflects. Polished brass is only as good as its surroundings,
// and there is no photograph of a hall to reflect, so a small one is built
// here out of glowing panels (a lamp overhead, a cold window to the north,
// candles along the sides) and baked into a reflection map at start-up.

import * as THREE from 'three/webgpu';

export interface Environment {
  texture: THREE.Texture;
  dispose(): void;
}

export function createEnvironment(renderer: THREE.WebGPURenderer): Environment {
  const hall = new THREE.Scene();
  const owned: { dispose(): void }[] = [];

  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(44, 24, 64),
    new THREE.MeshBasicNodeMaterial({ color: 0x3d2c1c, side: THREE.BackSide }),
  );
  hall.add(walls);
  owned.push(walls.geometry, walls.material as THREE.Material);

  const panel = (
    width: number,
    height: number,
    colour: number,
    strength: number,
    at: [number, number, number],
    facing: [number, number, number],
  ) => {
    const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    material.color.set(colour).multiplyScalar(strength);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.set(...at);
    mesh.lookAt(...facing);
    hall.add(mesh);
    owned.push(mesh.geometry, material);
  };

  // The lamp, seen from below as a broad warm disc of light.
  panel(7, 7, 0xffc98a, 9, [0.4, 9, -2.4], [0.4, 0, -2.4]);
  // The northern window: tall, narrow and cold.
  panel(9, 12, 0x8fb9e6, 2.2, [0, 6, -31], [0, 2, 0]);
  // A faint warm return from the far south end of the hall.
  panel(16, 5, 0xff9d55, 0.7, [0, 3, 31], [0, 2, 0]);
  // Candles along both sides, low down.
  for (const side of [-1, 1]) {
    for (const z of [-9, 0, 9]) panel(0.9, 2.2, 0xffa85c, 7, [side * 11, 1.6, z], [0, 1.6, z]);
  }

  const baker = new THREE.PMREMGenerator(renderer);
  const baked = baker.fromScene(hall, 0.02, 0.1, 100);
  baker.dispose();
  for (const item of owned) item.dispose();

  return {
    texture: baked.texture,
    dispose() {
      baked.dispose();
    },
  };
}
