// Dust adrift in the air, seen only where the lantern's light catches it:
// specks drifting on slow currents round the camera, glinting as they turn.

import * as THREE from 'three/webgpu';
import { instanceIndex, hash, vec3, float, time, uniform, fract, positionLocal, sin, smoothstep, length, mix } from 'three/tsl';

type N = any;

export function createDust(count: number) {
  const cam = uniform(new THREE.Vector3()) as N;
  const lamp = uniform(new THREE.Vector3()) as N;
  const right = uniform(new THREE.Vector3(1, 0, 0)) as N;
  const up = uniform(new THREE.Vector3(0, 1, 0)) as N;
  const level = uniform(1) as N;
  const inside = uniform(1) as N;
  const R = 3.2;
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const i: N = instanceIndex;
  const h1: N = hash(i), h2: N = hash(i.add(17)), h3: N = hash(i.add(431)), h4: N = hash(i.add(9001));
  const span = 2 * R;
  // slow drift on a lazy current, with a little brownian wander
  const t: N = time.mul(0.05);
  const ox: N = t.mul(0.9).add(sin(time.mul(0.3).add(h4.mul(30))).mul(0.05));
  const oy: N = t.mul(-0.25).add(sin(time.mul(0.23).add(h1.mul(20))).mul(0.04));
  const oz: N = t.mul(0.4);
  const px: N = fract(h1.add(ox.div(span)).sub(cam.x.div(span))).sub(0.5).mul(span).add(cam.x);
  const py: N = fract(h2.add(oy.div(span)).sub(cam.y.div(span))).sub(0.5).mul(span).add(cam.y);
  const pz: N = fract(h3.add(oz.div(span)).sub(cam.z.div(span))).sub(0.5).mul(span).add(cam.z);
  const p: N = vec3(px, py, pz);
  const size: N = mix(float(0.0025), float(0.007), h4);
  mat.positionNode = p.add(right.mul(positionLocal.x.mul(size))).add(up.mul(positionLocal.y.mul(size)));
  // lit by the lantern: inverse-square-ish, plus a glint as a speck turns
  const d: N = length(p.sub(lamp));
  const lit: N = float(0.12).div(d.mul(d).add(0.05)).mul(level);
  const glint: N = smoothstep(0.92, 1.0, sin(time.mul(mix(float(1.5), float(4), h2)).add(h3.mul(50))).mul(0.5).add(0.5)).mul(2).add(0.4);
  const round: N = smoothstep(0.5, 0.1, length(positionLocal.xy));
  const nearFade: N = smoothstep(0.15, 0.6, length(p.sub(cam)));
  mat.colorNode = vec3(1.0, 0.72, 0.42).mul(lit).mul(glint).mul(round).mul(nearFade).mul(inside).mul(0.5);
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.name = 'dust';
  mesh.renderOrder = 6;
  return {
    mesh,
    update(camera: THREE.Camera, lampPos: THREE.Vector3, lampLevel: number, insideLevel: number) {
      camera.getWorldPosition(cam.value);
      lamp.value.copy(lampPos);
      right.value.set(1, 0, 0).applyQuaternion(camera.quaternion);
      up.value.set(0, 1, 0).applyQuaternion(camera.quaternion);
      level.value = lampLevel;
      inside.value = insideLevel;
    },
  };
}
