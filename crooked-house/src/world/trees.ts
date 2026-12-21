// Dead trees: twisted, clawing, leafless (the painting's grey-green hands
// against the sky). Grown from a seed: a trunk that writhes upward, forking
// into thinner and thinner crooked limbs. Each vertex knows how far from the
// root it is (`flex`), so the wind bends twigs a lot and trunks hardly at all.

import * as THREE from 'three/webgpu';
import { attribute, positionLocal, time, sin, vec3, float, mix, smoothstep, positionWorld, uniform, normalWorld, abs } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundHeight, toWorldFlat } from './grounds';
import { FT } from './plan';
import { snoiseT } from '../materials/noisetex';

type N = any;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

interface Node { p: THREE.Vector3; r: number; flex: number }

// One tree, in metres, root at the origin.
function grow(seed: number, height: number): THREE.BufferGeometry {
  const rand = rng(seed);
  const branches: Node[][] = [];
  const total = height;

  const limb = (start: THREE.Vector3, dir: THREE.Vector3, r: number, len: number, depth: number, flex0: number) => {
    const pts: Node[] = [];
    const p = start.clone();
    const d = dir.clone().normalize();
    const steps = Math.max(3, Math.round(len / (r > 0.05 ? 0.35 : 0.6)));
    const twist = (rand() - 0.5) * 1.6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      pts.push({ p: p.clone(), r: r * (1 - t * 0.72), flex: flex0 + (len * t) / total });
      // writhe: bend toward a wandering direction, with a drift sideways
      const wob = new THREE.Vector3(Math.sin(i * 0.9 + seed) * 0.5 + (rand() - 0.5), (rand() - 0.35) * 0.4, Math.cos(i * 0.7 + seed * 1.3) * 0.5 + (rand() - 0.5));
      d.addScaledVector(wob, 0.22).normalize();
      d.applyAxisAngle(new THREE.Vector3(0, 1, 0), twist * 0.12);
      if (depth > 0) d.y += 0.04;            // limbs reach up a little
      if (depth > 2) d.y -= 0.06;            // the finest twigs droop and claw
      d.normalize();
      p.addScaledVector(d, len / steps);
      // forks along the way
      if (i > 1 && i < steps && depth < 4 && rand() < (depth === 0 ? 0.34 : 0.3)) {
        const side = new THREE.Vector3(rand() - 0.5, rand() * 0.5 - 0.05, rand() - 0.5).normalize();
        const nd = d.clone().lerp(side, 0.55 + rand() * 0.3).normalize();
        limb(p.clone(), nd, r * (1 - t * 0.72) * (0.55 + rand() * 0.2), len * (0.45 + rand() * 0.3), depth + 1, flex0 + (len * t) / total);
      }
    }
    // the end of a limb splits into two or three claws
    if (depth < 4) {
      const n = 2 + (rand() < 0.4 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const nd = d.clone().add(new THREE.Vector3(rand() - 0.5, rand() * 0.6 - 0.2, rand() - 0.5).multiplyScalar(1.4)).normalize();
        limb(p.clone(), nd, r * 0.28, len * (0.4 + rand() * 0.25), depth + 1, flex0 + len / total);
      }
    }
    branches.push(pts);
  };
  // roots flare: a few short heavy roots
  for (let k = 0; k < 4; k++) {
    const a = rand() * Math.PI * 2;
    limb(new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(Math.cos(a), -0.45, Math.sin(a)), height * 0.04, height * 0.18, 3, 0);
  }
  limb(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3((rand() - 0.5) * 0.3, 1, (rand() - 0.5) * 0.3), height * 0.055, height * 0.55, 0, 0);

  // sweep tubes along each branch
  const parts: THREE.BufferGeometry[] = [];
  for (const b of branches) {
    if (b.length < 2) continue;
    const sides = b[0].r > 0.1 ? 7 : b[0].r > 0.04 ? 5 : 3;
    const pos: number[] = [], flex: number[] = [], idx: number[] = [];
    for (let i = 0; i < b.length; i++) {
      const cur = b[i], nxt = b[Math.min(i + 1, b.length - 1)], prv = b[Math.max(i - 1, 0)];
      const tan = nxt.p.clone().sub(prv.p).normalize();
      const n1 = new THREE.Vector3(0, 1, 0).cross(tan);
      if (n1.lengthSq() < 1e-4) n1.set(1, 0, 0);
      n1.normalize();
      const n2 = tan.clone().cross(n1).normalize();
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const r = Math.max(0.004, cur.r) * (1 + 0.12 * Math.sin(a * 3 + i));   // gnarled, not round
        pos.push(cur.p.x + (n1.x * Math.cos(a) + n2.x * Math.sin(a)) * r, cur.p.y + (n1.y * Math.cos(a) + n2.y * Math.sin(a)) * r, cur.p.z + (n1.z * Math.cos(a) + n2.z * Math.sin(a)) * r);
        flex.push(cur.flex);
      }
    }
    for (let i = 0; i < b.length - 1; i++) for (let k = 0; k < sides; k++) {
      const a = i * sides + k, bb = i * sides + ((k + 1) % sides), c = (i + 1) * sides + k, d = (i + 1) * sides + ((k + 1) % sides);
      idx.push(a, bb, c, bb, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('flex', new THREE.Float32BufferAttribute(flex, 1));
    g.setIndex(idx);
    parts.push(g.toNonIndexed());
  }
  const merged = mergeGeometries(parts, false)!;
  merged.computeVertexNormals();
  return merged;
}

// Where they stand (plan feet) and how tall (metres). The four by the house
// are the ones on the maps; the rest ring the estate and line the road.
const STANDS: [number, number, number][] = [
  [10, 14, 11], [97, 9, 9.5], [103, 56, 8], [96, 110, 10], [-6, 96, 9],
  [24, 140, 7], [78, 152, 8.5], [30, 196, 7.5], [74, 205, 9], [-40, 40, 10], [150, 20, 11], [-60, 150, 9],
  [140, 180, 8], [-20, 230, 7], [110, 240, 8], [5, 290, 9], [95, 300, 10], [-80, 70, 8], [180, 100, 9], [60, -50, 11],
];

export const WIND = { strength: uniform(1) as N };

export function createTrees(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'trees';
  const m = barkMaterial();
  STANDS.forEach(([x, z, h], i) => {
    const g = grow(1000 + i * 77, h);
    const phase = new Float32Array(g.getAttribute('position').count).fill(i * 1.7);
    g.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
    g.rotateY(i * 2.1);
    const p = toWorldFlat(x, groundHeight(x, z), z);
    g.translate(p.x, p.y - 0.1, p.z);
    g.computeBoundingSphere();
    // one mesh per tree, so each can be culled (and left out of the lantern's shadow)
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.name = 'tree';
    group.add(mesh);
  });
  return group;
}

function barkMaterial() {
  const m = new THREE.MeshStandardNodeMaterial();
  const flex: N = attribute('flex', 'float');
  const phase: N = attribute('phase', 'float');
  // wind: a slow lean plus gusting shudders, mostly at the tips
  const bend = flex.mul(flex).mul(WIND.strength);
  const gust: N = snoiseT(vec3(time.mul(0.35).add(phase), float(0.3), float(0.7))).mul(0.5).add(0.5);
  const sway: N = sin(time.mul(1.3).add(phase).add(positionLocal.y.mul(0.4))).mul(0.12).add(gust.mul(0.35));
  const shiver: N = sin(time.mul(9.0).add(positionLocal.x.mul(3)).add(phase)).mul(0.02).mul(gust);
  m.positionNode = positionLocal.add(vec3(sway.add(shiver), float(0), sway.mul(0.4).sub(shiver)).mul(bend));
  // bark: grey, fissured, lichen on the north side
  const p: N = positionWorld;
  const fiss = snoiseT(vec3(p.x.mul(9), p.y.mul(1.8), p.z.mul(9))).mul(0.5).add(0.5);
  const lichen = smoothstep(0.55, 0.8, snoiseT(p.mul(2.2)).mul(0.5).add(0.5)).mul(smoothstep(0.0, -0.6, normalWorld.z).add(0.3));
  let c: N = mix(vec3(0.03, 0.028, 0.026), vec3(0.075, 0.07, 0.064), fiss);
  c = mix(c, vec3(0.09, 0.11, 0.075), lichen.mul(0.6));
  m.colorNode = c;
  m.roughnessNode = float(0.95);
  void abs; void FT; void mergeGeometries;
  return m;
}
