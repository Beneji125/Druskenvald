// Rain: thousands of streaks round the camera, slanting with the wind,
// computed entirely on the GPU (no per-drop CPU work). It never falls
// indoors or under the porch roof: each drop checks a height map of the
// house's roofs, traced once from the collision mesh, and vanishes below it.

import * as THREE from 'three/webgpu';
import { instanceIndex, hash, float, vec3, vec2, time, uniform, fract, positionLocal, mix, texture, step, smoothstep, clamp } from 'three/tsl';
import { MeshBVH } from 'three-mesh-bvh';
import { FT } from '../world/plan';
import { CENTER } from '../world/geo';

type N = any;

// Highest surface (metres) over each plan foot of the house, or very low.
export function roofHeightMap(collider: THREE.BufferGeometry, bvh?: MeshBVH) {
  const tree = bvh ?? new MeshBVH(collider);
  const X0 = -5, Z0 = -5, W = 120, H = 130;   // plan feet covered
  const data = new Float32Array(W * H);
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = X0 + i + 0.5, z = Z0 + j + 0.5;
    ray.origin.set((x - CENTER[0]) * FT, 40, (z - CENTER[1]) * FT);
    const hit = tree.raycastFirst(ray, THREE.DoubleSide);
    data[j * W + i] = hit && hit.point.y > 0.2 ? hit.point.y : -100;
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RedFormat, THREE.FloatType);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return { tex, X0, Z0, W, H };
}

export function createRain(count: number, roof: ReturnType<typeof roofHeightMap>) {
  const cam = uniform(new THREE.Vector3()) as N;
  const right = uniform(new THREE.Vector3(1, 0, 0)) as N;
  const wind = uniform(new THREE.Vector2(1.6, 0.5)) as N;     // m/s sideways drift
  const flash = uniform(0) as N;
  const amount = uniform(1) as N;                              // 0 = dry, 1 = downpour
  const R = 16, Hh = 14, speed = 9.5;

  const geo = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const i: N = instanceIndex;
  const h1: N = hash(i), h2: N = hash(i.add(7919)), h3: N = hash(i.add(104729)), h4: N = hash(i.add(31337));
  // world-anchored columns that wrap round the camera
  const span = 2 * R;
  const bx: N = fract(h1.sub(cam.x.div(span))).sub(0.5).mul(span).add(cam.x);
  const bz: N = fract(h2.sub(cam.z.div(span))).sub(0.5).mul(span).add(cam.z);
  const fall: N = fract(h3.add(time.mul(speed / Hh)));
  const y: N = cam.y.add(Hh * 0.55).sub(fall.mul(Hh));
  const drift: N = fall.mul(Hh / speed);
  const px: N = bx.add(wind.x.mul(drift)), pz: N = bz.add(wind.y.mul(drift));
  // under a roof? (plan feet into the height map)
  const u: N = px.div(FT).add(CENTER[0] - roof.X0).div(roof.W);
  const v: N = pz.div(FT).add(CENTER[1] - roof.Z0).div(roof.H);
  const inside: N = step(0.0, u).mul(step(u, 1.0)).mul(step(0.0, v)).mul(step(v, 1.0));
  const roofY: N = texture(roof.tex, vec2(u, v)).r;
  const visible: N = float(1).sub(inside.mul(step(y, roofY.add(0.3)))).mul(step(h4, amount));
  // streak shape: thin, long, slanted along its motion
  const len = 0.55, wid = 0.011;
  const local: N = positionLocal;
  const slant: N = vec3(wind.x, float(-speed), wind.y).normalize();
  const p: N = vec3(px, y, pz)
    .add(right.mul(local.x.mul(wid)))
    .sub(slant.mul(local.y.mul(len)));
  mat.positionNode = mix(cam.add(vec3(0, -500, 0)), p, visible);
  const fadeNear: N = smoothstep(0.4, 2.0, vec2(px.sub(cam.x), pz.sub(cam.z)).length());
  mat.colorNode = vec3(0.55, 0.62, 0.7).mul(float(0.055).add(flash.mul(0.45))).mul(fadeNear).mul(clamp(local.y.mul(1.2), 0.2, 1));
  mat.opacityNode = float(1);
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.name = 'rain';
  mesh.renderOrder = 5;
  return {
    mesh, wind, flash, amount,
    update(camera: THREE.Camera, flashLevel: number) {
      camera.getWorldPosition(cam.value);
      right.value.set(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize();
      flash.value = flashLevel;
    },
  };
}
