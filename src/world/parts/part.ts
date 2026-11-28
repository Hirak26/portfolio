import type * as THREE from 'three/webgpu';

/**
 * One piece of the realm. `pose` places it for a given moment on the world's
 * clock (seconds since the opening began); it must depend on nothing else, so
 * any moment can be shown without having played the ones before it.
 */
export interface Part {
  object: THREE.Object3D;
  pose?(time: number): void;
  dispose(): void;
}

/** Dispose every geometry under an object. Materials are shared and owned elsewhere. */
export function disposeGeometries(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
  });
}
