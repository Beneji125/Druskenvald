// "Every inch of the walls is consumed by portraits." The foyer's salon hang:
// frames packed edge to edge up both storeys, none quite straight, the
// paintings from painter.ts, and over each painted face a pair of live eyes
// that turn to follow you (one draw call for all of them).
//
// Frames are placed in plan feet on the walls' faces, then carried through
// the house's warp, so they hang on the crooked walls they belong to.

import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, vec2, vec3, float, normalize, dot, length, smoothstep, mix, clamp, max, uv, texture, positionWorld } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paintAtlas, paintDruskenvalds, paintGuests, paintPlaque, type Eye } from './painter';
import { toWorld } from '../world/geo';
import { FT } from '../world/plan';
import { snoiseT, fbmT } from '../materials/noisetex';

type N = any;
type P = [number, number];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// The foyer's twisting stair (house-data.ts): its tread height at a plan point, or 0.
export function stairHeight(x: number, z: number): number {
  const cx = 45.6, cz = 71.6, rIn = 4.4, rOut = 9.2, a0 = 22, a1 = -126, rise = 11;
  const r = Math.hypot(x - cx, z - cz);
  if (r < rIn - 0.5 || r > rOut + 1.2) return 0;
  let a = (Math.atan2(z - cz, x - cx) * 180) / Math.PI;
  if (a > 90) a -= 360;
  const t = (a0 - a) / (a0 - a1);
  if (t < -0.05 || t > 1.05) return 0;
  return Math.max(0, Math.min(1, t)) * rise;
}

interface Strip { a: P; b: P; n: P; y0: number; y1: number; skip?: [number, number][]; stair?: boolean }

const STRIPS: Strip[] = [
  { a: [34.02, 63.3], b: [34.02, 89.7], n: [1, 0], y0: 2.4, y1: 10.1, skip: [[70.4, 75], [76.2, 87.8]] },           // west, ground floor (Lockwoods hang in the gap)
  { a: [34.8, 67.9], b: [34.8, 85.1], n: [1, 0], y0: 11.4, y1: 20.4 },                                           // west, over the void
  { a: [33.9, 89.72], b: [54.7, 89.72], n: [0, -1], y0: 2.4, y1: 9.6, skip: [[43.3, 49.7]] },                    // south, either side of the front door
  { a: [34.8, 85.1], b: [54.6, 85.1], n: [0, -1], y0: 11.4, y1: 20.4, skip: [[41.3, 48.7]] },                                          // south, over the void
  { a: [54.68, 63.3], b: [54.68, 89.7], n: [-1, 0], y0: 2.4, y1: 10.1, skip: [[78.7, 82.9], [83.4, 89.4], [65.2, 73.6]], stair: true },  // east, with the stair (Druskenvalds, guests)
  { a: [54.6, 62.9], b: [54.6, 85.1], n: [-1, 0], y0: 11.4, y1: 20.4, stair: true },                             // east, over the void
  { a: [33.9, 63.1], b: [54.7, 63.1], n: [0, 1], y0: 2.4, y1: 10.1, skip: [[36.2, 40.8]], stair: true },         // north, with the stair
  { a: [41.2, 62.55], b: [54.6, 62.55], n: [0, 1], y0: 11.6, y1: 20.4 },                                         // north, above the landing
];

interface Placed { c: P; y: number; w: number; h: number; n: P; u: P; roll: number; oval: boolean; gilt: boolean; cell: number }

function pack(rand: () => number): Placed[] {
  const out: Placed[] = [];
  for (const s of STRIPS) {
    const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const u: P = [(s.b[0] - s.a[0]) / L, (s.b[1] - s.a[1]) / L];
    // columns of frames, each column a stack of two or three
    let pos = 0.2 + rand() * 0.3;
    while (pos < L - 0.8) {
      const colW = 1.3 + rand() * 2.4;
      const mid = pos + colW / 2;
      const along = s.a[1] + u[1] * mid, alongX = s.a[0] + u[0] * mid;
      const inSkip = (s.skip || []).some(([k0, k1]) => {
        const k = u[0] !== 0 ? alongX : along;
        return k + colW / 2 > k0 && k - colW / 2 < k1;
      });
      if (inSkip) { pos += 0.5; continue; }
      const p: P = [alongX, along];
      const floorY = s.stair ? stairHeight(p[0] + s.n[0] * 1.5, p[1] + s.n[1] * 1.5) : 0;
      let y = Math.max(s.y0, floorY + (floorY > 0 ? 3.2 : 0)) + rand() * 0.4;
      while (y < s.y1 - 1.0) {
        const h = Math.min(s.y1 - y, 1.2 + rand() * 2.6);
        if (h < 1.0) break;
        const w = Math.min(colW, h * (0.62 + rand() * 0.6));
        const oval = rand() < 0.18;
        out.push({ c: [p[0] + u[0] * (rand() - 0.5) * (colW - w) * 0.6, p[1] + u[1] * (rand() - 0.5) * (colW - w) * 0.6], y: y + h / 2, w, h, n: s.n, u, roll: (rand() - 0.5) * 0.14 + (rand() < 0.08 ? (rand() - 0.5) * 0.5 : 0), oval, gilt: rand() < 0.55, cell: Math.floor(rand() * 1e6) });
        y += h + 0.15 + rand() * 0.45;
      }
      pos += colW + 0.12 + rand() * 0.35;
    }
  }
  return out;
}

// Local frame: right (u), up, out of the wall; warped with the house.
function basis(c: P, y: number, u: P, n: P) {
  const W = (x: number, yy: number, z: number) => toWorld(x, yy, z);
  const o = W(c[0] + n[0] * 0.02, y, c[1] + n[1] * 0.02);
  const r = W(c[0] + u[0] * 0.5, y, c[1] + u[1] * 0.5).sub(W(c[0] - u[0] * 0.5, y, c[1] - u[1] * 0.5)).normalize();
  const up = W(c[0], y + 0.5, c[1]).sub(W(c[0], y - 0.5, c[1])).normalize();
  let out = new THREE.Vector3().crossVectors(r, up).normalize();
  const want = new THREE.Vector3(n[0], 0, n[1]);
  if (out.dot(want) < 0) { r.negate(); out = new THREE.Vector3().crossVectors(r, up).normalize(); }
  return { o, r, up, out };
}

// The walls bow (warp.ts) and a flat frame can't follow them: stand it off
// the wall by however far the wall bulges behind it.
function standOff(b: ReturnType<typeof basis>, c: P, y: number, u: P, n: P, w: number, h: number) {
  let worst = 0;
  for (const fu of [-0.5, 0, 0.5]) for (const fy of [-0.5, 0, 0.5]) {
    const p = toWorld(c[0] + u[0] * fu * w, y + fy * h, c[1] + u[1] * fu * w);
    worst = Math.max(worst, p.sub(b.o).dot(b.out));
  }
  b.o.addScaledVector(b.out, worst + 0.012);
  void n;
  return b;
}

function rollBasis(b: ReturnType<typeof basis>, roll: number) {
  const r = b.r.clone().applyAxisAngle(b.out, roll), up = b.up.clone().applyAxisAngle(b.out, roll);
  return { o: b.o, r, up, out: b.out };
}

// A moulded frame (rectangular or oval) in local metres: x right, y up, z out.
function frameGeo(w: number, h: number, bw: number, depth: number, oval: boolean): THREE.BufferGeometry {
  if (oval) {
    const outer = new THREE.Shape(); outer.absellipse(0, 0, w / 2, h / 2, 0, Math.PI * 2, false, 0);
    const hole = new THREE.Path(); hole.absellipse(0, 0, w / 2 - bw, h / 2 - bw, 0, Math.PI * 2, true, 0);
    outer.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(outer, { depth, bevelEnabled: true, bevelThickness: depth * 0.5, bevelSize: bw * 0.3, bevelSegments: 2, curveSegments: 28 });
    return g;
  }
  const outer = new THREE.Shape([new THREE.Vector2(-w / 2, -h / 2), new THREE.Vector2(w / 2, -h / 2), new THREE.Vector2(w / 2, h / 2), new THREE.Vector2(-w / 2, h / 2)]);
  const hole = new THREE.Path([new THREE.Vector2(-w / 2 + bw, -h / 2 + bw), new THREE.Vector2(-w / 2 + bw, h / 2 - bw), new THREE.Vector2(w / 2 - bw, h / 2 - bw), new THREE.Vector2(w / 2 - bw, -h / 2 + bw)]);
  outer.holes.push(hole);
  return new THREE.ExtrudeGeometry(outer, { depth, bevelEnabled: true, bevelThickness: depth * 0.6, bevelSize: bw * 0.35, bevelSegments: 2 });
}

function place(g: THREE.BufferGeometry, b: { o: THREE.Vector3; r: THREE.Vector3; up: THREE.Vector3; out: THREE.Vector3 }, zOff = 0) {
  const m = new THREE.Matrix4().makeBasis(b.r, b.up, b.out).setPosition(b.o.clone().addScaledVector(b.out, zOff));
  g.applyMatrix4(m);
  return g;
}

// ---------------------------------------------------------------- materials

function giltMaterial() {
  const m = new THREE.MeshStandardNodeMaterial();
  const n: N = snoiseT(positionWorld.mul(9)).mul(0.5).add(0.5);
  const grime: N = smoothstep(0.35, 0.8, snoiseT(positionWorld.mul(2.3)).mul(0.5).add(0.5));
  m.colorNode = mix(vec3(0.3, 0.21, 0.08), vec3(0.07, 0.05, 0.025), grime.mul(0.85)).mul(n.mul(0.4).add(0.7));
  m.metalnessNode = mix(float(0.75), float(0.2), grime);
  m.roughnessNode = mix(float(0.5), float(0.85), grime);
  return m;
}
function ebonyMaterial() {
  const m = new THREE.MeshStandardNodeMaterial();
  const n: N = fbmT(positionWorld.mul(vec3(4, 30, 4)), 4);
  m.colorNode = mix(vec3(0.03, 0.022, 0.016), vec3(0.08, 0.055, 0.035), n);
  m.roughnessNode = float(0.45).add(n.mul(0.3));
  return m;
}
function canvasMaterial(tex: THREE.Texture) {
  // old varnish: glossy enough to catch the lantern as you pass
  const m = new THREE.MeshStandardNodeMaterial();
  const t: N = texture(tex, uv());
  m.colorNode = t.rgb.mul(1.15);
  const craze: N = fbmT(positionWorld.mul(22), 4);   // smooth: value noise this fine shows its grid in the varnish's highlight
  m.roughnessNode = float(0.32).add(craze.mul(0.25));
  return m;
}

// Eyes: sclera, iris and pupil drawn in the shader; the pupil slides toward
// the camera within the eye. Wide, white, frightened eyes.
function eyeMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ alphaTest: 0.5, transparent: false });
  const c: N = attribute('eyeC', 'vec3'), R: N = attribute('eyeR', 'vec3'), U: N = attribute('eyeU', 'vec3'), O: N = attribute('eyeO', 'vec3');
  const q: N = attribute('eyeQ', 'vec2');                // -1..1 across the eye
  const d: N = cameraPosition.sub(c);
  const toward: N = vec2(dot(d, R), dot(d, U)).div(max(dot(d, O), float(0.4)));
  const len: N = length(toward);
  const off: N = toward.div(max(len, float(1e-3))).mul(clamp(len.mul(0.9), 0, 0.42));
  const sclera: N = smoothstep(1.0, 0.86, length(vec2(q.x, q.y.mul(1.45))));
  const iris: N = smoothstep(0.5, 0.43, length(q.sub(off)));
  const pupil: N = smoothstep(0.24, 0.18, length(q.sub(off)));
  const glint: N = smoothstep(0.12, 0.05, length(q.sub(off).sub(vec2(-0.16, 0.18))));
  let col: N = mix(vec3(0.42, 0.37, 0.27), vec3(0.11, 0.07, 0.04), iris);
  col = mix(col, vec3(0.01, 0.008, 0.006), pupil);
  col = col.add(vec3(0.35, 0.3, 0.22).mul(glint));
  m.colorNode = col;
  m.opacityNode = sclera;
  m.roughnessNode = float(0.25);
  return m;
}

function eyeQuad(e: { pos: THREE.Vector3; r: number }, b: { r: THREE.Vector3; up: THREE.Vector3; out: THREE.Vector3 }) {
  const sx = e.r * 1.1, sy = e.r * 0.8;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const pos: number[] = [], q: number[] = [], C: number[] = [], R: number[] = [], U: number[] = [], O: number[] = [], nrm: number[] = [];
  for (const [x, y] of corners) {
    const p = e.pos.clone().addScaledVector(b.r, x * sx).addScaledVector(b.up, y * sy);
    pos.push(p.x, p.y, p.z); q.push(x, y);
    C.push(e.pos.x, e.pos.y, e.pos.z); R.push(b.r.x, b.r.y, b.r.z); U.push(b.up.x, b.up.y, b.up.z); O.push(b.out.x, b.out.y, b.out.z); nrm.push(b.out.x, b.out.y, b.out.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('eyeQ', new THREE.Float32BufferAttribute(q, 2));
  g.setAttribute('eyeC', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('eyeR', new THREE.Float32BufferAttribute(R, 3));
  g.setAttribute('eyeU', new THREE.Float32BufferAttribute(U, 3));
  g.setAttribute('eyeO', new THREE.Float32BufferAttribute(O, 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

export interface Special { id: 'lockwood' | 'druskenvald' | 'guests'; mesh: THREE.Object3D; plaque: THREE.Mesh; lines: string[] }

export function createPortraits(visitorName: string | null) {
  const rand = rng(424242);
  const group = new THREE.Group();
  group.name = 'portraits';
  const COLS = 8, ROWS = 6, CW = 256, CH = 320;
  const atlas = paintAtlas(COLS, ROWS, CW, CH, 11);
  const atlasTex = new THREE.CanvasTexture(atlas.canvas);
  atlasTex.colorSpace = THREE.SRGBColorSpace;
  atlasTex.anisotropy = 8;

  const giltParts: THREE.BufferGeometry[] = [], ebonyParts: THREE.BufferGeometry[] = [], canvasParts: THREE.BufferGeometry[] = [], eyeParts: THREE.BufferGeometry[] = [];

  // hang one painting (atlas cell, or a special texture) in a frame
  const hang = (pl: Placed, src: { cell?: number; eyes: Eye[]; aspect: number }, opts: { canvasParts?: THREE.BufferGeometry[]; bw?: number } = {}) => {
    const w = pl.w * FT, h = pl.h * FT;
    const bw = (opts.bw ?? (0.16 + Math.min(pl.w, pl.h) * 0.05)) * FT;
    const depth = 0.04 + 0.03 * rand();
    const b = rollBasis(standOff(basis(pl.c, pl.y, pl.u, pl.n), pl.c, pl.y, pl.u, pl.n, pl.w, pl.h), pl.roll);
    const fg = frameGeo(w, h, bw, depth, pl.oval);
    for (const k of Object.keys(fg.attributes)) if (k !== 'position' && k !== 'normal') fg.deleteAttribute(k);
    (pl.gilt ? giltParts : ebonyParts).push(place(fg.toNonIndexed(), b));
    // the canvas, inside the frame: cropped from the painting to the frame's shape
    const iw = w - bw * 1.4, ih = h - bw * 1.4;
    const a = iw / ih;
    let cu0 = 0, cv0 = 0, cu1 = 1, cv1 = 1;    // crop of the painting (v down)
    if (a < src.aspect) { const k = a / src.aspect; cu0 = 0.5 - k / 2; cu1 = 0.5 + k / 2; } else { const k = src.aspect / a; cv0 = 0.05 * (1 - k); cv1 = cv0 + k; }
    const shape = pl.oval ? new THREE.Shape().absellipse(0, 0, iw / 2, ih / 2, 0, Math.PI * 2, false, 0) : new THREE.Shape([new THREE.Vector2(-iw / 2, -ih / 2), new THREE.Vector2(iw / 2, -ih / 2), new THREE.Vector2(iw / 2, ih / 2), new THREE.Vector2(-iw / 2, ih / 2)]);
    const cg = new THREE.ShapeGeometry(shape, 24);
    const uvA = cg.getAttribute('uv') as THREE.BufferAttribute, pA = cg.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < uvA.count; i++) {
      const fx = pA.getX(i) / iw + 0.5, fy = 0.5 - pA.getY(i) / ih;    // 0..1, v down
      const pu = cu0 + fx * (cu1 - cu0), pv = cv0 + fy * (cv1 - cv0);
      if (src.cell !== undefined) {
        const cell = atlas.cells[src.cell];
        uvA.setXY(i, cell.x + pu * cell.w, 1 - (cell.y + pv * cell.h));
      } else uvA.setXY(i, pu, 1 - pv);
    }
    (opts.canvasParts ?? canvasParts).push(place(cg, b, depth * 0.25));
    // eyes
    for (const e of src.eyes) {
      const fx = (e.u - cu0) / (cu1 - cu0), fy = (e.v - cv0) / (cv1 - cv0);
      if (fx < 0.04 || fx > 0.96 || fy < 0.04 || fy > 0.96) continue;
      if (pl.oval && ((fx - 0.5) ** 2 / 0.25 + (fy - 0.5) ** 2 / 0.25) > 0.8) continue;
      const lx = (fx - 0.5) * iw, ly = (0.5 - fy) * ih;
      const pos = b.o.clone().addScaledVector(b.r, lx).addScaledVector(b.up, ly).addScaledVector(b.out, depth * 0.25 + 0.002);
      eyeParts.push(eyeQuad({ pos, r: (e.r / (cu1 - cu0)) * iw }, b));
    }
    return b;
  };

  // the salon hang
  for (const pl of pack(rand)) {
    const cell = pl.cell % atlas.cells.length;
    hang(pl, { cell, eyes: atlas.cells[cell].eyes, aspect: CW / CH });
  }

  const specials: Special[] = [];
  const mk = (geo: THREE.BufferGeometry[], mat: THREE.Material, name: string) => { const m = new THREE.Mesh(mergeGeometries(geo, false)!, mat); m.name = name; m.castShadow = false; m.receiveShadow = true; group.add(m); return m; };
  const plaqueMesh = (lines: string[], b: { o: THREE.Vector3; r: THREE.Vector3; up: THREE.Vector3; out: THREE.Vector3 }, below: number, w = 1.6) => {
    const tex = new THREE.CanvasTexture(paintPlaque(lines)); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshStandardNodeMaterial({ map: tex, metalness: 0.7, roughness: 0.45 });
    const g = new THREE.PlaneGeometry(w * FT, (w / 4) * FT);
    const pb = { o: b.o.clone().addScaledVector(b.up, -below), r: b.r, up: b.up, out: b.out };
    const mesh = new THREE.Mesh(place(g, pb, 0.05), m);
    mesh.name = 'plaque';
    group.add(mesh);
    return mesh;
  };

  // --- the Lockwoods: the user-supplied family portrait, big, left of the door
  {
    const pl: Placed = { c: [34.02, 82], y: 6.6, w: 8.4, h: 5.9, n: [1, 0], u: [0, -1], roll: -0.035, oval: false, gilt: true, cell: 0 };
    const tex = new THREE.TextureLoader().load('art/lockwood-family.webp');
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const parts: THREE.BufferGeometry[] = [];
    const b = hang(pl, { eyes: [], aspect: 1536 / 1024 }, { canvasParts: parts, bw: 0.45 });
    const canvasMesh = mk(parts, canvasMaterial(tex), 'portrait-lockwood');
    const lines = ['EUSTACE  LOCKWOOD  &  PETUNIA', 'SALLY  ·  ARTHUR  ·  KEZIAH  ENDICOTT', 'JOSEPH  &  GAIL  PATRINI  ·  FRANCIS'];
    const plaque = plaqueMesh(lines, b, (pl.h / 2 + 0.55) * FT, 2.4);
    specials.push({ id: 'lockwood', mesh: canvasMesh, plaque, lines });
  }
  // --- the Druskenvalds, right of the door
  {
    const pl: Placed = { c: [54.68, 86.4], y: 6.2, w: 3.6, h: 4.5, n: [-1, 0], u: [0, 1], roll: 0.05, oval: false, gilt: false, cell: 0 };
    const p = paintDruskenvalds(512, 640);
    const tex = new THREE.CanvasTexture(p.canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const parts: THREE.BufferGeometry[] = [];
    const b = hang(pl, { eyes: p.eyes, aspect: 512 / 640 }, { canvasParts: parts, bw: 0.32 });
    const canvasMesh = mk(parts, canvasMaterial(tex), 'portrait-druskenvald');
    const lines = ['PHILLIP  &  ADELA', 'DRUSKENVALD'];
    specials.push({ id: 'druskenvald', mesh: canvasMesh, plaque: plaqueMesh(lines, b, (pl.h / 2 + 0.4) * FT), lines });
  }
  // --- the guests: you, high on the wall where the stair turns
  {
    const pl: Placed = { c: [54.68, 69.4], y: 10.9, w: 5.6, h: 4.2, n: [-1, 0], u: [0, 1], roll: -0.02, oval: false, gilt: true, cell: 0 };
    const p = paintGuests(640, 480, 5);
    const tex = new THREE.CanvasTexture(p.canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const parts: THREE.BufferGeometry[] = [];
    const b = hang(pl, { eyes: p.eyes, aspect: 640 / 480 }, { canvasParts: parts, bw: 0.38 });
    const canvasMesh = mk(parts, canvasMaterial(tex), 'portrait-guests');
    const lines = visitorName ? [visitorName.toUpperCase(), 'and companions'] : ['OUR  GUESTS', 'expected'];
    specials.push({ id: 'guests', mesh: canvasMesh, plaque: plaqueMesh(lines, b, (pl.h / 2 + 0.4) * FT), lines });
  }

  mk(giltParts, giltMaterial(), 'frames-gilt');
  mk(ebonyParts, ebonyMaterial(), 'frames-ebony');
  mk(canvasParts, canvasMaterial(atlasTex), 'canvases');
  const eyes = mk(eyeParts, eyeMaterial(), 'portrait-eyes');
  eyes.receiveShadow = false;
  return { group, specials, count: canvasParts.length };
}

void normalize; void uv;
