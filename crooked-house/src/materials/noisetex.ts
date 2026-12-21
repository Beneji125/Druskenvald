// Noise, baked once. The materials are built from noise (grain, stains,
// peeling, cracks, cloud), and computing Perlin and Worley noise afresh for
// every pixel, several octaves at a time, was most of the frame's cost. So
// it's computed here once, on the CPU at load, into a small tileable 3D
// texture, and the shaders just sample it.
//
//   R: fractal value noise, 3 octaves (features ~1 unit at the sampling scale)
//   G: Worley distance to the nearest cell point (cells ~1 unit)
//   B: plain value noise, 1 octave
//   A: fine fractal noise, 3 octaves starting where R stops
//
// Same idea, same character as the noise it replaces; not bit-identical.

import * as THREE from 'three/webgpu';
import { texture3D, vec3, float } from 'three/tsl';

type N = any;

const SIZE = 64;      // voxels per side
const LAT = 8;        // lattice cells per repeat for the base octave
let tex: THREE.Data3DTexture | null = null;

function rand3(i: number, j: number, k: number, salt: number) {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647 + salt * 144269504) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// periodic value noise: lattice of `cells` per repeat
function valueNoise(x: number, y: number, z: number, cells: number, salt: number) {
  const fx = x * cells, fy = y * cells, fz = z * cells;
  const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
  const tx = fx - ix, ty = fy - iy, tz = fz - iz;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), sz = tz * tz * (3 - 2 * tz);
  const w = (a: number) => ((a % cells) + cells) % cells;
  let v = 0;
  for (let c = 0; c < 8; c++) {
    const dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1;
    const r = rand3(w(ix + dx), w(iy + dy), w(iz + dz), salt);
    v += r * (dx ? sx : 1 - sx) * (dy ? sy : 1 - sy) * (dz ? sz : 1 - sz);
  }
  return v;
}

function worley(x: number, y: number, z: number, cells: number) {
  const fx = x * cells, fy = y * cells, fz = z * cells;
  const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
  let best = 9;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
    const cx = ix + a, cy = iy + b, cz = iz + c;
    const wx = ((cx % cells) + cells) % cells, wy = ((cy % cells) + cells) % cells, wz = ((cz % cells) + cells) % cells;
    const px = cx + rand3(wx, wy, wz, 11), py = cy + rand3(wx, wy, wz, 12), pz = cz + rand3(wx, wy, wz, 13);
    const d = Math.hypot(px - fx, py - fy, pz - fz);
    if (d < best) best = d;
  }
  return best;
}

export function noiseTexture(): THREE.Data3DTexture {
  if (tex) return tex;
  const data = new Uint16Array(SIZE * SIZE * SIZE * 4);
  const half = THREE.DataUtils.toHalfFloat;
  let o = 0;
  for (let k = 0; k < SIZE; k++) for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const x = (i + 0.5) / SIZE, y = (j + 0.5) / SIZE, z = (k + 0.5) / SIZE;
    const r = valueNoise(x, y, z, LAT, 1) * 0.57 + valueNoise(x, y, z, LAT * 2, 2) * 0.29 + valueNoise(x, y, z, LAT * 4, 3) * 0.14;
    const g = worley(x, y, z, LAT);
    const b = valueNoise(x, y, z, LAT, 7);
    const a = valueNoise(x, y, z, LAT * 2, 4) * 0.57 + valueNoise(x, y, z, LAT * 4, 5) * 0.29 + valueNoise(x, y, z, LAT * 8, 6) * 0.14;
    data[o++] = half(r); data[o++] = half(g); data[o++] = half(b); data[o++] = half(a);
  }
  tex = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.HalfFloatType;
  tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

const S = 1 / LAT;   // sampling scale: one lattice cell per unit of p
const sample = (p: N): N => texture3D(noiseTexture(), vec3(p).mul(S), float(0));

// Value-noise "contrast" is lower than Perlin's; stretch it back toward 0..1
// round 0.5 so materials tuned on the old noise keep their character.
const stretch = (v: N, k: number): N => v.sub(0.5).mul(k).add(0.5);

// 0..1 fractal noise: octaves <= 3 from R, more adds the fine layer A.
export function fbmT(p: N, octaves = 4): N {
  const s = sample(p);
  if (octaves <= 3) return stretch(s.r, 1.6);
  return stretch(s.r.mul(0.78).add(sample(vec3(p).mul(4.0)).r.mul(0.22)), 1.6);
}
// 0..1 single-octave noise
export function noiseT(p: N): N { return stretch(sample(p).b, 1.4); }
// -1..1 single-octave noise (drop-in for mx_noise_float)
export function snoiseT(p: N): N { return stretch(sample(p).b, 1.4).mul(2).sub(1); }
// Worley F1 distance (~0..0.9), cells of size ~1
export function worleyT(p: N): N { return sample(p).g; }
