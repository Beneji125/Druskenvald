// Dust hanging in the air: a ray-marched volume over the whole house, lit by
// the lantern and the lightning (with their shadows), so light has a body:
// a glow round the flame, shafts through the windows when the sky flashes.
// Rendered in its own low-resolution pass (see renderer.ts).

import * as THREE from 'three/webgpu';
import { Fn, vec3, float, time, mx_fractal_noise_float, screenUV, smoothstep, uniform } from 'three/tsl';
import { VOLUMETRIC_LAYER } from '../engine/renderer';

type N = any;

export function createHaze(scene: THREE.Scene, bounds: THREE.Box3, steps = 10) {
  const density = uniform(0.65);
  const mat = new THREE.VolumeNodeMaterial();
  mat.steps = steps;
  mat.scatteringNode = Fn(({ positionRay }: { positionRay: N }) => {
    const drift = vec3(time.mul(0.03), time.mul(-0.012), time.mul(0.02));
    const n = mx_fractal_noise_float(positionRay.mul(0.55).add(drift), 3, 2.0, 0.5).mul(0.5).add(0.5);
    const fine = mx_fractal_noise_float(positionRay.mul(2.3).sub(drift.mul(2)), 2, 2.0, 0.5).mul(0.5).add(0.5);
    // dust settles: thicker low down
    const low = smoothstep(float(9), float(0), positionRay.y).mul(0.5).add(0.5);
    return n.mul(fine).mul(low).mul(density).mul(0.5);
  });
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), mat);
  mesh.position.copy(center);
  mesh.receiveShadow = true;
  mesh.layers.disableAll();
  mesh.layers.enable(VOLUMETRIC_LAYER);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return {
    mesh, density,
    // the volume must stop where the scene's surfaces are
    bindDepth(sceneDepth: N) { mat.depthNode = sceneDepth.sample(screenUV); mat.needsUpdate = true; },
  };
}
