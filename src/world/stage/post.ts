// What happens to the picture after the scene is drawn: flames and ice bleed
// light into the dark around them, the corners of the frame fall away, and a
// faint grain keeps the long dark gradients of the hall from banding.

import * as THREE from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  float,
  interleavedGradientNoise,
  mix,
  pass,
  renderOutput,
  screenCoordinate,
  screenUV,
  smoothstep,
  time,
  vec2,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';

export interface Post {
  render(): void;
  dispose(): void;
}

export function createPost(
  renderer: THREE.WebGPURenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  /** Smooth edges here, in one cheap pass over the finished picture, instead of by multisampling the scene. */
  smoothEdges: boolean,
): Post {
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const picture = scenePass.getTextureNode('output');

  // Bloom takes only what is brighter than white: flames, the lamp's core,
  // beacons, the glow in the ice and the sharpest glints on brass.
  const glow = bloom(picture, 0.45, 0.6, 1.2);

  // Darken toward the corners, a little more along the top and bottom than the sides.
  const fromCentre = screenUV.sub(0.5).mul(vec2(0.92, 1.12)).length();
  const vignette = mix(float(1.0), float(0.42), smoothstep(0.34, 0.86, fromCentre));

  // Film grain, re-seeded every frame, as a small variation in brightness.
  const grain = interleavedGradientNoise(screenCoordinate.add(time.mul(61.0))).sub(0.5).mul(0.05).add(1.0);

  const graded = picture.add(glow).mul(vignette);
  if (smoothEdges) {
    // FXAA looks for edges in the colours the eye will see, so the picture is
    // tone-mapped first and the pipeline told not to do it again. Grain goes
    // on last, or the smoothing would smear it.
    pipeline.outputColorTransform = false;
    // (The add-on's type declarations do not say that an FXAA node is a colour; it is.)
    const smoothed = fxaa(renderOutput(graded)) as unknown as Node<'vec4'>;
    pipeline.outputNode = smoothed.mul(grain);
  } else {
    pipeline.outputNode = graded.mul(grain);
  }

  return {
    render: () => pipeline.render(),
    dispose: () => pipeline.dispose(),
  };
}
