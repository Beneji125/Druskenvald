// The hilltop the house stands on: the estate inside its fence (a gentle,
// rolling plateau), the flanks of the hill falling away outside it, the
// muddy path from the open gate to the porch steps, the road on down toward
// the village. Plus the fence and gate, the barns and pond as shapes in the
// dark, and the dead trees (trees.ts).
//
// Plan feet, same frame as the house, but not warped: only the house is
// crooked. (Well, mostly.)

import * as THREE from 'three/webgpu';
import { FT } from './plan';
import { CENTER } from './geo';

export const GATE = { x: 52, z: 212 };
export const PORCH_STEPS = { x: 47.5, z: 100.5 };

// Path centreline, porch steps to the gate and on down the hill.
export const PATH: [number, number][] = [
  [47.5, 100.5], [47, 112], [45.5, 128], [47.5, 146], [51, 166], [53.5, 186], [52.5, 204], [52, 212], [51, 226], [46, 248], [40, 272], [38, 300], [44, 340],
];

// The estate's fence line (roughly an oval round the plateau).
export function fenceLine(): [number, number][] {
  const pts: [number, number][] = [];
  const cx = 52, cz = 92, rx = 128, rz = 120;
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const wob = 1 + 0.05 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 7);
    pts.push([cx + Math.cos(a) * rx * wob, cz + Math.sin(a) * rz * wob]);
  }
  return pts;
}

function pathDist(x: number, z: number): { d: number; t: number; y: number } {
  let best = { d: Infinity, t: 0, y: 0 };
  let acc = 0;
  for (let i = 0; i < PATH.length - 1; i++) {
    const [ax, az] = PATH[i], [bx, bz] = PATH[i + 1];
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (L * L)));
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < best.d) best = { d, t: acc + t * L, y: 0 };
    acc += L;
  }
  return best;
}

const wave = (x: number, z: number) =>
  Math.sin(x * 0.031 + 1.2) * Math.sin(z * 0.027 + 0.4) * 2.2 + Math.sin(x * 0.083 - z * 0.061) * 0.7 + Math.sin(x * 0.17 + z * 0.13) * 0.25;

// Height of the ground (ft) at a plan point.
export function groundHeight(x: number, z: number): number {
  const cx = 52, cz = 92;
  // distance outside the estate oval, in feet (negative inside)
  const ex = (x - cx) / 128, ez = (z - cz) / 120;
  const r = Math.hypot(ex, ez);
  const outside = (r - 1) * 124;
  let y = -2.05;
  // the plateau rolls a little, but lies flat close round the house
  const nearHouse = Math.hypot(x - 52, z - 55);
  const settle = Math.min(1, Math.max(0, (nearHouse - 55) / 40));
  y += wave(x, z) * settle;
  // the hill falls away outside the fence: steep, then easing toward the valley
  if (outside > -10) {
    const o = Math.max(0, outside + 10);
    y -= Math.pow(o, 1.25) * 0.42;
  }
  // the road down to the village is cut into the slope
  const p = pathDist(x, z);
  if (p.d < 9) {
    const along = p.t;
    const target = -2.25 - Math.max(0, along - 115) * 0.2 * Math.max(0, along - 115) / Math.max(1, along);
    const k = smoothstep(9, 3.5, p.d);
    y = y + (Math.min(y, target + (along > 115 ? 0 : wave(x, z) * settle)) - y) * k - 0.15 * smoothstep(4.5, 0, p.d);
  }
  return y;
}

// How worn the ground is: 1 on the path and at the foot of the steps.
export function pathWear(x: number, z: number) {
  const p = pathDist(x, z);
  return Math.min(1, smoothstep(5.5, 1.2, p.d) + smoothstep(14, 4, Math.hypot(x - 47.5, z - 101)) * 0.6);
}

function smoothstep(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Terrain: a grid that's fine near the house and coarser far away (radial
// rings), with attributes the ground material reads: planPos and path wear.
export function buildTerrain(): THREE.BufferGeometry {
  const pos: number[] = [], plan: number[] = [], wear: number[] = [], idx: number[] = [];
  const cx = 52, cz = 110;
  const rings: number[] = [];
  for (let r = 0; r < 1400;) { rings.push(r); r += r < 160 ? 3 : r < 400 ? 9 : 40; }
  const seg = 192;
  for (let i = 0; i < rings.length; i++) {
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const r = rings[i];
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const y = groundHeight(x, z);
      const wx = (x - CENTER[0]) * FT, wy = y * FT, wz = (z - CENTER[1]) * FT;
      pos.push(wx, wy, wz); plan.push(wx, wy, wz);
      wear.push(pathWear(x, z));
    }
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * seg + j, b = i * seg + ((j + 1) % seg), c = (i + 1) * seg + j, d = (i + 1) * seg + ((j + 1) % seg);
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('planPos', new THREE.Float32BufferAttribute(plan, 3));
  g.setAttribute('wear', new THREE.Float32BufferAttribute(wear, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export const toWorldFlat = (x: number, y: number, z: number) => new THREE.Vector3((x - CENTER[0]) * FT, y * FT, (z - CENTER[1]) * FT);
