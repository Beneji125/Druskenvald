// Procedural materials, written in TSL so they run on WebGPU and WebGL2
// alike. Everything is generated from the surface's unwarped plan position
// (attribute `planPos`, metres): no image textures, no external assets.
//
// Each family takes a small "recipe" (colours, scale, how far gone it is) so
// rooms can share a family and still each have their own state of ruin.

import * as THREE from 'three/webgpu';
import {
  Fn, attribute, vec2, vec3, float, floor, fract, sin, mix, smoothstep, abs, min, clamp, pow,
  mx_noise_float, mx_fractal_noise_float, mx_worley_noise_float, normalWorld, hash, bumpMap, step, length, positionWorld, atan,
} from 'three/tsl';
import type { SurfaceKey } from '../world/surfaces';

type N = any; // TSL node (the typings for chained node maths are loose)

const plan: N = attribute('planPos', 'vec3');

// Which plan axis runs along a vertical surface: walls facing ±x run along z.
const alongWall = (): N => {
  const nx = abs(normalWorld.x);
  return mix(plan.x, plan.z, smoothstep(0.35, 0.65, nx));
};

const bump = (h: N, scale: number): N => bumpMap(h, float(scale) as N);
const fbm = (p: N, oct = 4): N => mx_fractal_noise_float(p, oct, 2.0, 0.5).mul(0.5).add(0.5);
const n01 = (p: N): N => mx_noise_float(p).mul(0.5).add(0.5);
const hex = (h: number) => new THREE.Color(h);
const col = (h: number): N => vec3(hex(h).r, hex(h).g, hex(h).b);

// ------------------------------------------------------------- shared decay

// Rising damp near the floor and tide marks: darkens and yellows.
const damp = (height: N, seed: number, amount = 1): N => {
  const ragged = fbm(vec3(alongWall().mul(1.3), height.mul(0.5), seed), 4);
  const line = float(0.35).add(ragged.mul(0.55)).mul(amount);   // how high the damp has climbed (m)
  return smoothstep(line.add(0.06), line.sub(0.1), height);
};
// Leaks from above: dark streaks running down from the ceiling line.
const leaks = (height: N, ceiling: number, seed: number): N => {
  const a = alongWall();
  const streak = pow(n01(vec2(a.mul(2.2), seed)), float(3.0));
  const run = smoothstep(float(ceiling).sub(fbm(vec3(a.mul(3), seed, 1), 3).mul(1.6)), float(ceiling), height);
  return streak.mul(run).mul(1.4);
};
const mould = (p: N, seed: number, cover = 0.5): N => {
  const m = fbm(p.mul(6).add(seed), 5);
  return smoothstep(float(1).sub(cover * 0.5), float(1).sub(cover * 0.5).add(0.12), m);
};

// ------------------------------------------------------------------ recipes

interface PaperRecipe { base: number; ink: number; accent: number; motif: 'damask' | 'stripe' | 'trellis' | 'floral' | 'nursery'; scale: number; peel: number; damp: number; seed: number; ceiling: number }

function wallpaper(r: PaperRecipe): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  const s = r.scale;
  const u = alongWall().div(s), v = plan.y.div(s);
  const h = plan.y;

  const motif = Fn(() => {
    let pat: N;
    if (r.motif === 'stripe') {
      const x = fract(u.mul(2));
      pat = smoothstep(0.08, 0.1, x).mul(smoothstep(0.32, 0.3, x)).add(smoothstep(0.55, 0.57, x).mul(smoothstep(0.62, 0.6, x)));
    } else if (r.motif === 'trellis') {
      const a = abs(fract(u.add(v).mul(1.5)).sub(0.5)), b = abs(fract(u.sub(v).mul(1.5)).sub(0.5));
      pat = smoothstep(0.05, 0.02, min(a, b));
    } else if (r.motif === 'floral' || r.motif === 'nursery') {
      const cu = fract(u.mul(1.6).add(floor(v.mul(1.6)).mul(0.5))).sub(0.5), cv = fract(v.mul(1.6)).sub(0.5);
      const d = length(vec2(cu, cv));
      const petals = sin(atan(cv, cu).mul(r.motif === 'nursery' ? 5 : 6)).mul(0.05);
      pat = smoothstep(0.2, 0.17, d.add(petals)).sub(smoothstep(0.07, 0.05, d).mul(0.6));
    } else {
      // damask: mirrored lobes on a half-drop repeat
      const ru = fract(u.mul(1.2).add(floor(v.mul(0.9)).mul(0.5))).sub(0.5), rv = fract(v.mul(0.9)).sub(0.5);
      const mu = abs(ru);
      const lobe = smoothstep(0.32, 0.28, length(vec2(mu.mul(1.6).sub(0.12), rv.mul(1.1).sub(0.08))))
        .add(smoothstep(0.2, 0.17, length(vec2(mu.mul(2.4), rv.add(0.22)))))
        .sub(smoothstep(0.1, 0.07, length(vec2(mu.mul(3.0).sub(0.15), rv.mul(1.5).sub(0.1)))));
      pat = clamp(lobe, 0, 1);
    }
    return pat;
  })();

  // fade where the light reached, grime toward corners
  const fade = fbm(vec3(u.mul(0.4), v.mul(0.4), r.seed), 3);
  let paper: N = mix(col(r.base), col(r.ink), motif.mul(0.75));
  paper = mix(paper, col(r.accent), motif.mul(fbm(vec3(u.mul(3), v.mul(3), r.seed + 3), 2)).mul(0.25));
  paper = paper.mul(float(0.78).add(fade.mul(0.3)));

  // peeling: sheets lifting off at seams and in damp patches, plaster beneath
  const seam = abs(fract(u.mul(s / 0.53)).sub(0.5)).mul(2);            // ~53 cm drops
  const peelField = fbm(vec3(alongWall().mul(1.8), h.mul(1.1), r.seed + 7), 5);
  const peelMask = smoothstep(float(1).sub(r.peel * 0.42), float(1).sub(r.peel * 0.42).add(0.03), peelField.add(seam.mul(0.12)).add(damp(h, r.seed, r.damp).mul(0.12)));
  const plasterCol = mix(col(0x8c8575), col(0x5e594d), fbm(vec3(alongWall().mul(4), h.mul(4), r.seed), 3));
  let c: N = mix(paper, plasterCol, peelMask);
  // curled edge: a dark rim round each peel
  const rim = smoothstep(0.0, 0.025, abs(peelField.add(seam.mul(0.12)).sub(float(1).sub(r.peel * 0.42).add(0.015))));
  c = c.mul(mix(float(0.45), float(1), rim));

  // damp, leaks, mould
  const dmp = damp(h, r.seed, r.damp);
  c = mix(c, c.mul(col(0x6f5a3a)).mul(1.15), dmp.mul(0.75));
  c = c.mul(float(1).sub(leaks(h, r.ceiling, r.seed).mul(0.55)));
  const ml = mould(vec3(alongWall(), h, r.seed), r.seed, 0.25 + r.damp * 0.3).mul(dmp.add(0.15));
  c = mix(c, col(0x2d3322), clamp(ml, 0, 1).mul(0.7));
  m.colorNode = c;
  m.roughnessNode = mix(float(0.78), float(0.93), peelMask.add(dmp.mul(0.3)));
  m.metalnessNode = float(0);
  m.normalNode = bump(peelMask.mul(0.6).add(motif.mul(0.05)).add(fbm(vec3(alongWall().mul(30), h.mul(30), r.seed), 2).mul(0.04)), 0.9);
  return m;
}

interface WoodRecipe { a: number; b: number; width: number; along: 'x' | 'z'; wear: number; seed: number; gap?: number; varnish?: number; grey?: number }

// Floorboards / deck: boards along one plan axis, staggered butt joints.
function boards(r: WoodRecipe): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  const L = r.along === 'x' ? plan.x : plan.z;     // along the board
  const W = r.along === 'x' ? plan.z : plan.x;     // across
  const row = floor(W.div(r.width));
  const across = fract(W.div(r.width));
  const rowH = hash(row.add(r.seed));
  const len = float(1.4).add(rowH.mul(2.2));
  const seg = floor(L.add(rowH.mul(5)).div(len));
  const along = fract(L.add(rowH.mul(5)).div(len));
  const id = hash(seg.mul(17.3).add(row.mul(3.1)).add(r.seed));
  // grain: stretched noise, with knots
  const g = fbm(vec3(L.mul(1.2), W.mul(40), id.mul(50)), 4);
  const rings = sin(fbm(vec3(L.mul(0.6), W.mul(8), id.mul(20)), 3).mul(40).add(W.mul(90))).mul(0.5).add(0.5);
  const knot = smoothstep(0.08, 0.0, length(vec2(fract(L.mul(0.7).add(id)).sub(0.5).mul(3), across.sub(0.3 + 0.4 * 0.5)))).mul(step(0.6, id));
  let c: N = mix(col(r.a), col(r.b), g.mul(0.7).add(rings.mul(0.3)));
  c = c.mul(float(0.72).add(id.mul(0.45)));
  c = mix(c, col(r.a).mul(0.35), knot);
  // gaps between boards and at the joints
  const gap = r.gap ?? 0.035;
  const edge = smoothstep(0.0, gap, across).mul(smoothstep(1.0, 1.0 - gap, across)).mul(smoothstep(0.0, 0.006, along)).mul(smoothstep(1.0, 0.994, along));
  c = c.mul(mix(float(0.12), float(1), edge));
  // wear paths (lighter, less shiny) and grime (darker at the walls)
  const wear = fbm(vec3(plan.x.mul(0.35), plan.z.mul(0.35), r.seed), 3);
  const worn = smoothstep(0.55, 0.8, wear).mul(r.wear);
  c = mix(c, c.mul(1.35).add(0.02), worn.mul(0.5));
  if (r.grey) c = mix(c, vec3(c.dot(vec3(0.33, 0.33, 0.33))).mul(1.1), float(r.grey));
  const water = mould(vec3(plan.x, plan.z, r.seed + 2), r.seed, 0.35);
  c = mix(c, c.mul(col(0x4a4030)).mul(0.9), water.mul(0.6));
  m.colorNode = c;
  m.roughnessNode = clamp(float(1 - (r.varnish ?? 0.25)).add(worn.mul(0.25)).add(g.mul(0.1)), 0.35, 0.97);
  m.normalNode = bump(edge.mul(0.5).add(g.mul(0.08)).add(knot.mul(-0.1)), 1.0);
  return m;
}

// Black and white checker tiles, cracked, with grime in the grout.
function checkerTile(o: { a: number; b: number; size: number; seed: number; diagonal?: boolean; crack?: number }) {
  const m = new THREE.MeshStandardNodeMaterial();
  let px: N = plan.x, pz: N = plan.z;
  if (o.diagonal) { const t = px; px = t.add(pz).mul(0.7071); pz = pz.sub(t).mul(0.7071); }
  const tx = floor(px.div(o.size)), tz = floor(pz.div(o.size));
  const fx = fract(px.div(o.size)), fz = fract(pz.div(o.size));
  const parity = fract(tx.add(tz).mul(0.5)).mul(2);
  const id = hash(tx.mul(31.7).add(tz.mul(7.1)).add(o.seed));
  let c: N = mix(col(o.a), col(o.b), parity);
  c = c.mul(float(0.85).add(id.mul(0.25))).mul(float(0.9).add(fbm(vec3(px.mul(8), pz.mul(8), o.seed), 3).mul(0.15)));
  const grout = smoothstep(0.0, 0.03, fx).mul(smoothstep(1, 0.97, fx)).mul(smoothstep(0, 0.03, fz)).mul(smoothstep(1, 0.97, fz));
  // cracks: worley cell edges on some tiles
  const w = mx_worley_noise_float(vec3(px.mul(3.5), pz.mul(3.5), o.seed));
  const crack = smoothstep(0.035, 0.0, abs(w.sub(0.45))).mul(step(1 - (o.crack ?? 0.35), id));
  c = mix(c.mul(0.25), c, grout).mul(float(1).sub(crack.mul(0.8)));
  const grime = fbm(vec3(plan.x.mul(0.8), plan.z.mul(0.8), o.seed + 4), 4);
  c = mix(c, c.mul(col(0x564a36)), smoothstep(0.45, 0.85, grime).mul(0.8));
  m.colorNode = c;
  m.roughnessNode = mix(float(0.35), float(0.9), float(1).sub(grout).add(crack).add(grime.mul(0.4)));
  m.normalNode = bump(grout.mul(0.4).sub(crack.mul(0.3)), 1.0);
  return m;
}

function flagstone(o: { a: number; b: number; seed: number }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const p = vec3(plan.x.mul(1.4), plan.z.mul(1.4), o.seed);
  const w = mx_worley_noise_float(p);
  const tone = fbm(vec3(plan.x.mul(2), plan.z.mul(2), o.seed), 4);
  let c: N = mix(col(o.a), col(o.b), tone);
  c = c.mul(mix(float(0.3), float(1), smoothstep(0.08, 0.16, w)));
  m.colorNode = c;
  m.roughnessNode = float(0.88).add(tone.mul(0.1));
  m.normalNode = bump(smoothstep(0.05, 0.2, w).add(tone.mul(0.15)), 1.0);
  return m;
}

function plaster(o: { base: number; seed: number; stain?: number; ceiling?: boolean; ceilingY?: number }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const p = o.ceiling ? vec3(plan.x, plan.z, o.seed) : vec3(alongWall(), plan.y, o.seed);
  const t = fbm(p.mul(1.5), 5);
  let c: N = col(o.base).mul(float(0.8).add(t.mul(0.35)));
  if (o.ceiling) {
    // water rings: concentric tide marks round a few leaks
    const w = mx_worley_noise_float(vec3(plan.x.mul(0.35), plan.z.mul(0.35), o.seed));
    const rings = smoothstep(0.02, 0.0, abs(fract(w.mul(5)).sub(0.5))).mul(smoothstep(0.6, 0.2, w));
    c = mix(c, c.mul(col(0x8a6a3c)), rings.mul(o.stain ?? 0.6).add(smoothstep(0.35, 0.05, w).mul(0.5 * (o.stain ?? 0.6))));
  } else {
    c = mix(c, c.mul(col(0x6f5a3a)), damp(plan.y, o.seed, 1).mul(0.6));
    if (o.ceilingY) c = c.mul(float(1).sub(leaks(plan.y, o.ceilingY, o.seed).mul(0.5)));
  }
  const ml = mould(p, o.seed, 0.35).mul(o.stain ?? 0.5);
  c = mix(c, col(0x283020), ml.mul(0.6));
  m.colorNode = c;
  m.roughnessNode = float(0.92);
  m.normalNode = bump(fbm(p.mul(12), 3).mul(0.08), 1.0);
  return m;
}

// Painted clapboard: horizontal laps, paint long gone grey and lifting.
function siding(o: { paint: number; wood: number; seed: number }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const lap = 0.15;
  const y = plan.y.div(lap);
  const f = fract(y);
  const course = floor(y);
  const id = hash(course.add(o.seed));
  const shadow = smoothstep(0.0, 0.12, f);
  const grain = fbm(vec3(alongWall().mul(1.5), plan.y.mul(30), id.mul(9)), 4);
  const flake = smoothstep(0.5, 0.56, fbm(vec3(alongWall().mul(2.5), plan.y.mul(2.5), o.seed), 5));
  let c: N = mix(col(o.paint), col(o.wood).mul(float(0.7).add(grain.mul(0.5))), flake);
  c = c.mul(float(0.7).add(id.mul(0.25))).mul(mix(float(0.35), float(1), shadow));
  const streak = pow(n01(vec2(alongWall().mul(3), o.seed)), float(4)).mul(0.6);
  c = c.mul(float(1).sub(streak));
  m.colorNode = c;
  m.roughnessNode = float(0.85);
  m.normalNode = bump(f.mul(0.5).add(flake.mul(0.08)), 1.2);
  return m;
}

// Dark varnished wood for trim, rails, frames; worn to bare on the edges.
function varnished(o: { a: number; b: number; seed: number; gloss?: number }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const p = positionWorld;
  const g = fbm(vec3(p.x.mul(2), p.y.mul(18), p.z.mul(2)).add(o.seed), 4);
  let c: N = mix(col(o.a), col(o.b), g);
  c = c.mul(float(0.8).add(fbm(p.mul(3).add(o.seed), 3).mul(0.3)));
  m.colorNode = c;
  m.roughnessNode = clamp(float(1 - (o.gloss ?? 0.45)).add(fbm(p.mul(6), 3).mul(0.3)), 0.25, 0.95);
  return m;
}

function carpet(o: { a: number; b: number; border: number; seed: number }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const p = vec2(plan.x, plan.z);
  const pat = sin(p.x.mul(9)).mul(sin(p.y.mul(9))).mul(0.5).add(0.5);
  const fibres = fbm(vec3(p.mul(60), o.seed), 2);
  const worn = smoothstep(0.5, 0.8, fbm(vec3(p.mul(0.5), o.seed), 3));
  let c: N = mix(col(o.a), col(o.b), pat.mul(0.6));
  c = c.mul(float(0.8).add(fibres.mul(0.3)));
  c = mix(c, col(0x6b5e4a), worn.mul(0.55));
  m.colorNode = c;
  m.roughnessNode = float(0.98);
  m.normalNode = bump(fibres.mul(0.1), 1.0);
  return m;
}

function ground() {
  const m = new THREE.MeshStandardNodeMaterial();
  const p = vec3(plan.x.mul(0.6), plan.z.mul(0.6), 0);
  const t = fbm(p, 5);
  const grass = smoothstep(0.45, 0.7, fbm(p.mul(2.3).add(5), 4));
  m.colorNode = mix(mix(col(0x1d1912), col(0x2c261b), t), col(0x1d2416), grass);
  m.roughnessNode = float(0.95);
  m.normalNode = bump(t.mul(0.4), 1.0);
  return m;
}

function slate() {
  const m = new THREE.MeshStandardNodeMaterial();
  const y = plan.z.div(0.22);
  const course = floor(y);
  const x = plan.x.div(0.3).add(hash(course).mul(0.5));
  const id = hash(floor(x).add(course.mul(13)));
  const e = smoothstep(0.0, 0.06, fract(x)).mul(smoothstep(0.0, 0.15, fract(y)));
  m.colorNode = col(0x24262b).mul(float(0.7).add(id.mul(0.5))).mul(mix(float(0.3), float(1), e));
  m.roughnessNode = float(0.6).add(id.mul(0.3));
  return m;
}

function glass() {
  // old, slightly wavy panes: mostly clear and dark, with grime that only
  // shows when light rakes across it, and runnels where rain got in
  const m = new THREE.MeshPhysicalNodeMaterial();
  m.transparent = true;
  m.depthWrite = false;
  m.side = THREE.DoubleSide;
  m.metalness = 0;
  m.roughness = 0.08;
  const p = positionWorld;
  const grime = fbm(vec3(p.x.mul(2.5), p.y.mul(1.2), p.z.mul(2.5)), 4);
  const runnel = pow(n01(vec2(p.x.add(p.z).mul(14), 3.0)), float(6)).mul(smoothstep(0.3, 0.9, fbm(vec3(p.x.add(p.z).mul(3), p.y.mul(0.6), 1), 3)));
  m.opacityNode = float(0.06).add(smoothstep(0.5, 0.9, grime).mul(0.16)).add(runnel.mul(0.2));
  m.colorNode = mix(col(0x1c2426), col(0x3a3a2c), grime);
  m.roughnessNode = mix(float(0.05), float(0.6), smoothstep(0.5, 0.9, grime));
  return m;
}

// ----------------------------------------------------------- surface table

const PAPER: Partial<Record<SurfaceKey, PaperRecipe>> = {
  'wallpaper-foyer':    { base: 0x5b3b39, ink: 0x2d1a1c, accent: 0x9a7b4a, motif: 'damask',  scale: 0.62, peel: 0.55, damp: 0.9, seed: 1, ceiling: 6.4 },
  'wallpaper-parlor':   { base: 0x3d4a3c, ink: 0x1c241c, accent: 0x8f8456, motif: 'trellis', scale: 0.5,  peel: 0.4,  damp: 0.6, seed: 2, ceiling: 3.05 },
  'wallpaper-gallery':  { base: 0x43404a, ink: 0x221f26, accent: 0x7c6f5a, motif: 'stripe',  scale: 0.7,  peel: 0.35, damp: 0.7, seed: 3, ceiling: 3.05 },
  'wallpaper-music':    { base: 0x4a3f55, ink: 0x281f30, accent: 0x9b8a62, motif: 'damask',  scale: 0.5,  peel: 0.5,  damp: 0.5, seed: 4, ceiling: 3.05 },
  'wallpaper-dining':   { base: 0x5c2a26, ink: 0x2c1210, accent: 0xa07a46, motif: 'stripe',  scale: 0.55, peel: 0.3,  damp: 0.4, seed: 5, ceiling: 3.05 },
  'wallpaper-hall':     { base: 0x4a4436, ink: 0x27231a, accent: 0x7a6a48, motif: 'trellis', scale: 0.45, peel: 0.6,  damp: 0.8, seed: 6, ceiling: 3.05 },
  'wallpaper-children': { base: 0x6a6650, ink: 0x3b4a5a, accent: 0x8a5a4a, motif: 'floral',  scale: 0.35, peel: 0.65, damp: 0.6, seed: 7, ceiling: 3.05 },
  'wallpaper-master':   { base: 0x3b2f3e, ink: 0x1d1520, accent: 0x8c7650, motif: 'damask',  scale: 0.6,  peel: 0.45, damp: 0.5, seed: 8, ceiling: 3.05 },
  'wallpaper-sitting':  { base: 0x4b4a3a, ink: 0x25261c, accent: 0x7d6f4c, motif: 'floral',  scale: 0.45, peel: 0.4,  damp: 0.5, seed: 9, ceiling: 3.05 },
  'wallpaper-nursery':  { base: 0x5f6b70, ink: 0x3a4550, accent: 0xb8a070, motif: 'nursery', scale: 0.3,  peel: 0.55, damp: 0.4, seed: 10, ceiling: 3.05 },
  'wallpaper-library':  { base: 0x2f3b33, ink: 0x18201a, accent: 0x7a6a44, motif: 'stripe',  scale: 0.5,  peel: 0.3,  damp: 0.4, seed: 11, ceiling: 3.05 },
  'wallpaper-trophy':   { base: 0x4f3a2a, ink: 0x2a1c12, accent: 0x8a6a3a, motif: 'trellis', scale: 0.55, peel: 0.45, damp: 0.6, seed: 12, ceiling: 3.05 },
};

export function makeSurfaceMaterial(key: SurfaceKey): THREE.Material {
  const paper = PAPER[key];
  if (paper) return wallpaper(paper);
  switch (key) {
    case 'plaster': return plaster({ base: 0x7a7466, seed: 20, stain: 0.6 });
    case 'plaster-kitchen': return plaster({ base: 0x857c68, seed: 21, stain: 0.9, ceilingY: 3.05 });
    case 'glasshouse-wall': return plaster({ base: 0x6e7466, seed: 22, stain: 1.0 });
    case 'tile-wall': return checkerTile({ a: 0xb9b8ac, b: 0x9aa79f, size: 0.15, seed: 23, crack: 0.2 });
    case 'boards-wall': return boards({ a: 0x3a2a1c, b: 0x5a4430, width: 0.18, along: 'z', wear: 0, seed: 24, varnish: 0.05 });
    case 'siding': return siding({ paint: 0x4c4a44, wood: 0x3a2e22, seed: 25 });
    case 'floor-boards': return boards({ a: 0x3b2818, b: 0x6a4a2c, width: 0.16, along: 'x', wear: 0.6, seed: 30 });
    case 'floor-parquet': return boards({ a: 0x4a2c18, b: 0x7a5030, width: 0.09, along: 'z', wear: 0.5, seed: 31, varnish: 0.45 });
    case 'floor-tile': return checkerTile({ a: 0xd8d2c2, b: 0x18181a, size: 0.38, seed: 32, crack: 0.4 });
    case 'floor-stone': return flagstone({ a: 0x4a463e, b: 0x6c665a, seed: 33 });
    case 'floor-carpet': return carpet({ a: 0x4a2228, b: 0x2a1418, border: 0x6a5030, seed: 34 });
    case 'floor-deck': return boards({ a: 0x3a3630, b: 0x5a554a, width: 0.14, along: 'z', wear: 0.3, seed: 35, grey: 0.7, gap: 0.06, varnish: 0.0 });
    case 'ceiling': return plaster({ base: 0x7e786a, seed: 40, stain: 0.8, ceiling: true });
    case 'ceiling-boards': return boards({ a: 0x2a1e14, b: 0x433222, width: 0.2, along: 'x', wear: 0, seed: 41, varnish: 0.05 });
    case 'porch-ceiling': return boards({ a: 0x2e2c28, b: 0x45413a, width: 0.12, along: 'x', wear: 0, seed: 42, grey: 0.6, varnish: 0.0 });
    case 'ceiling-glass': return glass();
    case 'roof': return slate();
    case 'ground': return ground();
    case 'slab-edge': return varnished({ a: 0x2a1d14, b: 0x3e2c1e, seed: 50, gloss: 0.3 });
    case 'deck-edge': case 'fascia': case 'post': return varnished({ a: 0x2e2b26, b: 0x47423a, seed: 51, gloss: 0.1 });
    case 'stair-tread': return boards({ a: 0x3a2414, b: 0x5e3e22, width: 0.3, along: 'x', wear: 0.8, seed: 52, varnish: 0.4 });
    case 'stair-riser': return varnished({ a: 0x24170e, b: 0x3a2616, seed: 53, gloss: 0.35 });
    case 'trim': case 'jamb': case 'casing': case 'sash': case 'rail': case 'baluster': case 'newel':
      return varnished({ a: 0x22160d, b: 0x3e2a1a, seed: 54, gloss: 0.5 });
    default: return plaster({ base: 0x777777, seed: 99 });
  }
}

export function makeGlassMaterial() { return glass(); }
