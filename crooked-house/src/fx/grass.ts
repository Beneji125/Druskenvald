// Rank grass, dock and thistle over the hilltop: blades placed on a grid
// that's anchored in the world and wraps round the camera (like the rain),
// set on the ground from a height map, thinned on the path, never inside
// the house, bowed and shivering in the wind.

import * as THREE from 'three/webgpu';
import { instanceIndex, hash, float, vec3, vec2, time, uniform, fract, positionLocal, mix, texture, step, smoothstep, sin, mx_noise_float, clamp, pow, transformNormalToView, normalize } from 'three/tsl';
import { groundHeight, buildTerrain } from '../world/grounds';
import { FT } from '../world/plan';
import { CENTER } from '../world/geo';

type N = any;

// Ground height (metres) and path wear on a 2 ft grid over the hilltop.
function groundMaps() {
  const X0 = -160, Z0 = -80, S = 2, W = 220, H = 260;
  const hData = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) hData[j * W + i] = groundHeight(X0 + i * S, Z0 + j * S) * FT;
  const hTex = new THREE.DataTexture(hData, W, H, THREE.RedFormat, THREE.FloatType);
  hTex.magFilter = hTex.minFilter = THREE.NearestFilter; hTex.needsUpdate = true;
  return { hTex, X0, Z0, S, W, H };
}

export function createGrass(count: number, roofTex: THREE.DataTexture, roofBox: { X0: number; Z0: number; W: number; H: number }, wearOf: (x: number, z: number) => number) {
  void buildTerrain;
  const maps = groundMaps();
  // path wear map, same grid
  const wData = new Float32Array(maps.W * maps.H);
  for (let j = 0; j < maps.H; j++) for (let i = 0; i < maps.W; i++) wData[j * maps.W + i] = wearOf(maps.X0 + i * maps.S, maps.Z0 + j * maps.S);
  const wTex = new THREE.DataTexture(wData, maps.W, maps.H, THREE.RedFormat, THREE.FloatType);
  wTex.magFilter = wTex.minFilter = THREE.NearestFilter; wTex.needsUpdate = true;

  const cam = uniform(new THREE.Vector3()) as N;
  const wind = uniform(1) as N;
  const flash = uniform(0) as N;
  const R = 15;  // metres round the camera (beyond, the ground's own colour carries it)

  // a blade: a thin tapering strip, four rows
  const geo = new THREE.PlaneGeometry(1, 1, 1, 4);
  geo.translate(0, 0.5, 0);
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  const i: N = instanceIndex;
  const h1: N = hash(i), h2: N = hash(i.add(7717)), h3: N = hash(i.add(33113)), h4: N = hash(i.add(9973));
  const span = 2 * R;
  const bx: N = fract(h1.sub(cam.x.div(span))).sub(0.5).mul(span).add(cam.x);
  const bz: N = fract(h2.sub(cam.z.div(span))).sub(0.5).mul(span).add(cam.z);
  // to plan feet, then map texel
  const fx: N = bx.div(FT).add(CENTER[0]), fz: N = bz.div(FT).add(CENTER[1]);
  const uv: N = vec2(fx.sub(maps.X0).div(maps.S * maps.W), fz.sub(maps.Z0).div(maps.S * maps.H));
  const gy: N = texture(maps.hTex, uv).r;
  const wear: N = texture(wTex, uv).r;
  const ru: N = fx.sub(roofBox.X0).div(roofBox.W), rv: N = fz.sub(roofBox.Z0).div(roofBox.H);
  const inBox: N = step(0, ru).mul(step(ru, 1)).mul(step(0, rv)).mul(step(rv, 1));
  const underRoof: N = inBox.mul(step(-50, texture(roofTex, vec2(ru, rv)).r));
  // clumps: grass grows in tussocks with bare mud between
  const clump: N = mx_noise_float(vec3(fx.mul(0.09), fz.mul(0.09), 2.3)).mul(0.5).add(0.5);
  const keep: N = step(h3, smoothstep(0.1, 0.55, clump).mul(float(1).sub(smoothstep(0.15, 0.6, wear))).mul(float(1).sub(underRoof)));
  const tall: N = mix(float(0.22), float(0.95), pow(h4, float(1.8))).mul(clump.mul(0.6).add(0.6));
  const width: N = mix(float(0.012), float(0.035), h3);
  const yaw: N = h2.mul(6.283);
  const local: N = positionLocal;
  const t: N = local.y;                       // 0 at root .. 1 at tip
  const taper: N = float(1).sub(t.mul(0.85));
  // wind: a travelling wave over the hill plus gusty shiver
  const gust: N = mx_noise_float(vec3(fx.mul(0.02).add(time.mul(0.25)), fz.mul(0.02), 0.5)).mul(0.5).add(0.5);
  const lean: N = gust.mul(0.55).add(sin(time.mul(2.1).add(h1.mul(20))).mul(0.08)).mul(wind);
  const bendT: N = t.mul(t);
  const ox: N = local.x.mul(width).mul(taper).mul(sin(yaw).add(0.0));
  const oz: N = local.x.mul(width).mul(taper).mul(sin(yaw.add(1.5708)));
  const pos: N = vec3(bx.add(ox).add(bendT.mul(lean).mul(tall).mul(0.8)), gy.add(t.mul(tall).mul(float(1).sub(bendT.mul(lean).mul(0.25)))), bz.add(oz).add(bendT.mul(lean).mul(tall).mul(0.3)));
  mat.positionNode = mix(cam.add(vec3(0, -500, 0)), pos, keep);
  const dry: N = mx_noise_float(vec3(fx.mul(0.05), fz.mul(0.05), 7.1)).mul(0.5).add(0.5);
  const base: N = mix(vec3(0.012, 0.014, 0.008), vec3(0.045, 0.05, 0.026), t);
  mat.colorNode = mix(base, base.mul(vec3(1.5, 1.25, 0.8)), dry).mul(clamp(h4.add(0.6), 0, 1.2));
  // light the blades like the ground they grow from (mostly up), each tilted its own way,
  // so a flash doesn't catch them all at once
  mat.normalNode = transformNormalToView(normalize(vec3(h1.sub(0.5).mul(0.6), float(1), h2.sub(0.5).mul(0.6))));
  mat.roughnessNode = float(0.9).sub(flash.mul(0.2));
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.name = 'grass';
  return {
    mesh, wind,
    update(camera: THREE.Camera, flashLevel: number, windLevel: number) {
      camera.getWorldPosition(cam.value);
      flash.value = flashLevel;
      wind.value = windLevel;
    },
  };
}
