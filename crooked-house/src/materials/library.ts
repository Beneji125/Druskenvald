// Procedural materials, written in TSL so they run on WebGPU and WebGL2
// alike. Everything is generated from the surface's unwarped plan position
// (attribute `planPos`, metres): no image textures, no external assets.
//
// Each family takes a small "recipe" (colours, scale, how far gone it is) so
// rooms can share a family and still each have their own state of ruin.

import * as THREE from 'three/webgpu';
import {
  Fn, attribute, vec2, vec3, float, floor, fract, sin, mix, smoothstep, abs, min, clamp, pow,
  mx_noise_float, mx_fractal_noise_float, mx_worley_noise_float, normalWorld, hash, bumpMap, step, length, positionWorld, atan, time,
} from 'three/tsl';
import type { SurfaceKey } from '../world/surfaces';
import { HOUSE } from '../world/state';
import { positionLocal } from 'three/tsl';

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
  const peelMask = smoothstep(float(1).sub(r.peel * 0.3), float(1).sub(r.peel * 0.3).add(0.02), peelField.add(seam.mul(0.16)).add(damp(h, r.seed, r.damp).mul(0.1)));
  const plasterCol = mix(col(0x4a453b), col(0x2a2620), fbm(vec3(alongWall().mul(4), h.mul(4), r.seed), 3));
  let c: N = mix(paper, plasterCol, peelMask);
  // curled edge: a dark rim round each peel
  const rim = smoothstep(0.0, 0.02, abs(peelField.add(seam.mul(0.16)).sub(float(1).sub(r.peel * 0.3).add(0.01))));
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
function siding(o: { paint: number; fresh: number; wood: number; seed: number }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const ruin: N = HOUSE.ruin;
  const lap = 0.15;
  const y = plan.y.div(lap);
  const f = fract(y);
  const course = floor(y);
  const id = hash(course.add(o.seed));
  const shadow = smoothstep(0.0, 0.12, f);
  const grain = fbm(vec3(alongWall().mul(1.5), plan.y.mul(30), id.mul(9)), 4);
  // paint lifts in long thin strips along each board, worst low down and under the eaves
  const blister = fbm(vec3(alongWall().mul(1.1), course.mul(0.9), o.seed), 4);
  const fine = fbm(vec3(alongWall().mul(7), plan.y.mul(22), o.seed + 2), 3);
  const flake = smoothstep(0.6, 0.63, blister.mul(0.75).add(fine.mul(0.35)).add(ruin.mul(0.05))).mul(ruin);
  const paint: N = mix(col(o.fresh), col(o.paint), ruin);
  let c: N = mix(paint, col(o.wood).mul(float(0.7).add(grain.mul(0.5))), flake);
  c = c.mul(float(0.78).add(id.mul(0.2))).mul(mix(float(0.35), float(1), shadow));
  // rain streaks from the sills and eaves, green stain at the foot
  const streak = pow(n01(vec2(alongWall().mul(3), o.seed)), float(4)).mul(0.6).mul(ruin);
  c = c.mul(float(1).sub(streak));
  c = mix(c, col(0x26301c), smoothstep(1.0, 0.0, plan.y).mul(0.6).mul(ruin));
  m.colorNode = c;
  m.roughnessNode = mix(float(0.6), float(0.9), ruin);
  m.normalNode = bump(f.mul(0.5).add(flake.mul(0.12)), 1.2);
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

// The hilltop: rank wet grass and weeds, black mud where the path is worn
// (vertex attribute `wear`), puddles that catch the lightning.
function ground() {
  const m = new THREE.MeshStandardNodeMaterial();
  const wear: N = attribute('wear', 'float');
  const p = vec3(plan.x.mul(0.6), plan.z.mul(0.6), 0);
  const t = fbm(p, 5);
  const fine = fbm(p.mul(9), 3);
  const grassTone = mix(col(0x1a1d12), col(0x2b2c1a), smoothstep(0.35, 0.75, fbm(p.mul(2.3).add(5), 4)));
  const grass = grassTone.mul(float(0.7).add(fine.mul(0.5)));
  const mud = mix(col(0x1a140f), col(0x2b2219), t).mul(float(0.8).add(fine.mul(0.3)));
  const ruts = smoothstep(0.35, 0.1, abs(fract(plan.x.mul(0.8).add(plan.z.mul(0.05))).sub(0.5)));
  const pathMask = smoothstep(0.15, 0.7, wear.add(fine.mul(0.3).sub(0.15)));
  const puddle = smoothstep(0.62, 0.7, fbm(p.mul(1.4).add(9), 4)).mul(pathMask).add(ruts.mul(pathMask).mul(0.4));
  let c: N = mix(grass, mud, pathMask);
  c = mix(c, col(0x07090b), clamp(puddle, 0, 1).mul(0.85));
  m.colorNode = c;
  m.roughnessNode = mix(mix(float(0.92), float(0.55), pathMask), float(0.04), clamp(puddle, 0, 1));
  m.normalNode = bump(t.mul(0.3).add(fine.mul(0.15).mul(float(1).sub(pathMask))).sub(puddle.mul(0.2)), 1.0);
  return m;
}

// Fish-scale slates in courses (the maps' scalloped roofs), dark plum and
// slate-blue; the ruined house is missing some, and moss creeps in.
function shingles(o: { seed: number; cone?: [number, number] }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const ruin: N = HOUSE.ruin;
  const nx = abs(normalWorld.x), nz = abs(normalWorld.z);
  let u: N;
  if (o.cone) {
    const dx = plan.x.sub(o.cone[0]), dz = plan.z.sub(o.cone[1]);
    u = atan(dz, dx).mul(length(vec2(dx, dz)));
  } else u = mix(plan.x, plan.z, step(nz, nx));
  const v = plan.y.div(0.105);
  const row = floor(v);
  const uu = u.div(0.19).add(row.mul(0.5));
  const cell = floor(uu);
  const fu = fract(uu).sub(0.5), fv = fract(v);
  // the scalloped lower edge of each slate
  const edge = fv.sub(float(0.5).sub(pow(clamp(float(0.25).sub(fu.mul(fu)), 0, 1), float(0.5))).mul(0.85));
  const id = hash(cell.mul(13.1).add(row.mul(7.7)).add(o.seed));
  const missing = step(float(1).sub(ruin.mul(0.06)), id);
  const tone = mix(col(0x1e1c20), col(0x2e2427), id).mul(float(0.8).add(fbm(vec3(u.mul(0.6), plan.y.mul(0.6), o.seed), 3).mul(0.35)));
  let c: N = tone.mul(mix(float(0.35), float(1), smoothstep(0.0, 0.18, edge)));
  const moss = smoothstep(0.55, 0.75, fbm(vec3(u.mul(0.9), plan.y.mul(0.9), o.seed + 5), 4)).mul(ruin);
  c = mix(c, col(0x2f3a22), moss.mul(0.7));
  c = mix(c, col(0x0c0a09), missing);
  m.colorNode = c;
  m.roughnessNode = mix(float(0.55), float(0.95), moss.add(missing));
  m.metalnessNode = float(0);
  m.normalNode = bump(smoothstep(0.0, 0.25, edge).mul(0.6).add(fv.mul(0.3)).sub(missing.mul(0.6)), 1.0);
  return m;
}

function brick(o: { seed: number }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const a = alongWall();
  const v = plan.y.div(0.075);
  const row = floor(v);
  const u = a.div(0.21).add(row.mul(0.5));
  const id = hash(floor(u).mul(9.7).add(row.mul(3.3)).add(o.seed));
  const mortar = smoothstep(0.0, 0.08, fract(u)).mul(smoothstep(1.0, 0.92, fract(u))).mul(smoothstep(0.0, 0.14, fract(v))).mul(smoothstep(1.0, 0.86, fract(v)));
  let c: N = mix(col(0x4a2620), col(0x6a3a2c), id).mul(float(0.75).add(fbm(vec3(a.mul(5), plan.y.mul(5), o.seed), 3).mul(0.4)));
  c = mix(col(0x575249), c, mortar);
  // soot toward the top, damp toward the bottom
  const soot = smoothstep(14, 17, plan.y).mul(fbm(vec3(a.mul(2), plan.y, 3), 3));
  c = mix(c, col(0x111010), soot.mul(0.8));
  m.colorNode = c;
  m.roughnessNode = float(0.9);
  m.normalNode = bump(mortar.mul(0.5), 1.0);
  return m;
}

function rubble(o: { seed: number }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const p = vec3(alongWall().mul(2.4), plan.y.mul(3.2), o.seed);
  const w = mx_worley_noise_float(p);
  const tone = fbm(p.mul(1.7), 4);
  let c: N = mix(col(0x3b3a35), col(0x5d5a50), tone);
  c = c.mul(mix(float(0.25), float(1), smoothstep(0.06, 0.16, w)));
  c = mix(c, col(0x23301c), smoothstep(0.5, 0.8, fbm(p.mul(0.6).add(4), 3)).mul(0.6));
  m.colorNode = c;
  m.roughnessNode = float(0.92);
  m.normalNode = bump(smoothstep(0.04, 0.2, w).add(tone.mul(0.2)), 1.2);
  return m;
}

function iron(o: { seed: number }) {
  const m = new THREE.MeshStandardNodeMaterial();
  const rust = smoothstep(0.5, 0.8, fbm(positionWorld.mul(4).add(o.seed), 4));
  m.colorNode = mix(col(0x16161a), col(0x4a2a18), rust);
  m.metalnessNode = mix(float(0.85), float(0.2), rust);
  m.roughnessNode = mix(float(0.45), float(0.9), rust);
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
  const m = makeSurfaceMaterialRaw(key) as THREE.NodeMaterial;
  // the straight house becomes the crooked one as HOUSE.crooked goes 0 -> 1
  m.positionNode = mix(plan, positionLocal, HOUSE.crooked as N);
  return m;
}

// For loose objects (doors, props) that are built in their own space and
// have no planPos attribute: the same look, without the straight-to-crooked blend.
export function makeLooseMaterial(key: SurfaceKey): THREE.Material { return makeSurfaceMaterialRaw(key); }

function makeSurfaceMaterialRaw(key: SurfaceKey): THREE.Material {
  const paper = PAPER[key];
  if (paper) return wallpaper(paper);
  switch (key) {
    case 'plaster': return plaster({ base: 0x7a7466, seed: 20, stain: 0.6 });
    case 'plaster-kitchen': return plaster({ base: 0x857c68, seed: 21, stain: 0.9, ceilingY: 3.05 });
    case 'glasshouse-wall': return plaster({ base: 0x6e7466, seed: 22, stain: 1.0 });
    case 'tile-wall': return checkerTile({ a: 0xb9b8ac, b: 0x9aa79f, size: 0.15, seed: 23, crack: 0.2 });
    case 'boards-wall': return boards({ a: 0x3a2a1c, b: 0x5a4430, width: 0.18, along: 'z', wear: 0, seed: 24, varnish: 0.05 });
    case 'siding': return siding({ paint: 0x2f312c, fresh: 0x4c5148, wood: 0x221b14, seed: 25 });
    case 'floor-boards': return boards({ a: 0x3b2818, b: 0x6a4a2c, width: 0.16, along: 'x', wear: 0.6, seed: 30 });
    case 'floor-parquet': return boards({ a: 0x4a2c18, b: 0x7a5030, width: 0.09, along: 'z', wear: 0.5, seed: 31, varnish: 0.45 });
    case 'floor-tile': return checkerTile({ a: 0x8e8674, b: 0x141416, size: 0.38, seed: 32, crack: 0.45 });
    case 'floor-stone': return flagstone({ a: 0x4a463e, b: 0x6c665a, seed: 33 });
    case 'floor-carpet': return carpet({ a: 0x4a2228, b: 0x2a1418, border: 0x6a5030, seed: 34 });
    case 'floor-deck': return boards({ a: 0x3a3630, b: 0x5a554a, width: 0.14, along: 'z', wear: 0.3, seed: 35, grey: 0.7, gap: 0.06, varnish: 0.0 });
    case 'ceiling': return plaster({ base: 0x7e786a, seed: 40, stain: 0.8, ceiling: true });
    case 'ceiling-boards': return boards({ a: 0x2a1e14, b: 0x433222, width: 0.2, along: 'x', wear: 0, seed: 41, varnish: 0.05 });
    case 'porch-ceiling': return boards({ a: 0x2e2c28, b: 0x45413a, width: 0.12, along: 'x', wear: 0, seed: 42, grey: 0.6, varnish: 0.0 });
    case 'ceiling-glass': return glass();
    case 'roof': return shingles({ seed: 60 });
    case 'roof-turret': return shingles({ seed: 61, cone: [(23.42 - 52) * 0.3048, (70.43 - 55) * 0.3048] });
    case 'soffit': return boards({ a: 0x24221e, b: 0x36322b, width: 0.1, along: 'x', wear: 0, seed: 62, grey: 0.5, varnish: 0.0 });
    case 'iron': return iron({ seed: 63 });
    case 'brick': return brick({ seed: 64 });
    case 'clay': return varnished({ a: 0x5a2c1a, b: 0x7a4026, seed: 65, gloss: 0.1 });
    case 'foundation': return rubble({ seed: 66 });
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

export function makeGlassMaterial() { const m = glass(); m.positionNode = mix(plan, positionLocal, HOUSE.crooked as N); return m; }

// Window glass seen from outside: black, faintly mirrored. Before the house
// turns, a little lamplight shows behind it; after, only darkness.
export function makeOutsideGlassMaterial() {
  const m = new THREE.MeshStandardNodeMaterial();
  const ruin: N = HOUSE.ruin;
  const grime = fbm(vec3(positionWorld.x.mul(3), positionWorld.y.mul(2), positionWorld.z.mul(3)), 4);
  m.colorNode = mix(col(0x030304), col(0x0c0b08), grime);
  // a dull sheen, never a mirror: from outside the windows hold only darkness
  m.roughnessNode = mix(float(0.42), float(0.7), smoothstep(0.55, 0.9, grime));
  m.metalnessNode = float(0);
  const lamp = fbm(vec3(positionWorld.x.mul(0.7), positionWorld.y.mul(0.5), positionWorld.z.mul(0.7)), 2);
  m.emissiveNode = vec3(1.0, 0.55, 0.22).mul(float(1).sub(ruin)).mul(lamp.mul(0.9).add(0.1)).mul(0.35);
  m.positionNode = mix(plan, positionLocal, HOUSE.crooked as N);
  return m;
}

// The attic's round window: it always glows, whoever lives here.
export function makeGlowWindowMaterial(center: THREE.Vector3, radius: number) {
  // seen from the yard: a hot red-orange disc, brightest low in the middle
  // (the cauldron's light from below), crossed by the window's spokes
  const m = new THREE.MeshBasicNodeMaterial();
  const rel: N = vec2(plan.x.sub(center.x), plan.y.sub(center.y)).div(radius);
  const r: N = length(rel);
  const spokes: N = smoothstep(0.035, 0.06, abs(rel.x)).mul(smoothstep(0.035, 0.06, abs(rel.y)));
  const rim: N = smoothstep(1.0, 0.86, r);
  const pulse = mx_noise_float(vec3(time.mul(0.5), 0.3, 1.7)).mul(0.25).add(0.85);
  const flick = mx_noise_float(vec3(time.mul(7.0), 3.1, 0.4)).mul(0.1).add(1);
  const core: N = smoothstep(1.0, 0.0, length(rel.sub(vec2(0, -0.35))));
  const hot: N = mix(vec3(0.9, 0.18, 0.05), vec3(3.4, 1.3, 0.35), core);
  m.colorNode = hot.mul(pulse).mul(flick).mul(mix(float(0.06), float(1), spokes)).mul(rim);
  m.positionNode = mix(plan, positionLocal, HOUSE.crooked as N);
  return m;
}
