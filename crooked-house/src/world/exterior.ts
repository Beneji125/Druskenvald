// The outside of the house: roofs, the turret's witch-hat cone, the front
// gable with its round window, lean-tos where a lower storey sticks out, the
// porch roof on turned posts, chimneys, foundation and trim. Built into the
// same GeoBuilder as the walls, so it warps with them: the roofs sag and
// lean with everything else.
//
// Read against the official painting: a dark, steep Victorian manor, one
// tall flared turret, a high gable whose round window always glows, eaves
// thick with brackets, and nothing quite plumb.

import { FIRST, SECOND, THIRD, SITTING, GALLERY } from './house-data';
import { GeoBuilder, v, pointInPoly, type V } from './geo';
import type { Floor, P } from './plan';

export const ROOF = {
  eave: 33,          // top of the third-floor walls
  pitch: 37,         // degrees, main hip roof (steep enough to hold the attic)
  rect: [21.2, 21.7, 82.3, 83.8] as [number, number, number, number],  // x0, z0, x1, z1 with overhang
  gable: { x0: 41, x1: 72, front: 77.2, ridge: 49.5 },
  roundWindow: { x: 57.1, y: 33 + 7, z: 77.2, r: 1.55 },
};

const rad = (d: number) => (d * Math.PI) / 180;

export function buildExterior(gb: GeoBuilder, glassB: GeoBuilder) {
  mainRoof(gb);
  frontGable(gb, glassB);
  turretCone(gb);
  leanTos(gb);
  conservatoryRoof(gb, glassB);
  porchRoof(gb);
  chimneys(gb);
  foundation(gb);
  trimBands(gb);
}

// --------------------------------------------------------------- main roof

function hipHeight(x: number, z: number): number {
  const [x0, z0, x1, z1] = ROOF.rect;
  const d = Math.min(x - x0, x1 - x, z - z0, z1 - z);
  return ROOF.eave + Math.max(0, d) * Math.tan(rad(ROOF.pitch));
}

function mainRoof(gb: GeoBuilder) {
  const [x0, z0, x1, z1] = ROOF.rect;
  const t = Math.tan(rad(ROOF.pitch));
  const half = Math.min(x1 - x0, z1 - z0) / 2;
  const yR = ROOF.eave + half * t;
  // ridge (runs along the longer side; near-square, so it's short)
  const along = (z1 - z0) > (x1 - x0);
  const r0: V = along ? v((x0 + x1) / 2, yR, z0 + half) : v(x0 + half, yR, (z0 + z1) / 2);
  const r1: V = along ? v((x0 + x1) / 2, yR, z1 - half) : v(x1 - half, yR, (z0 + z1) / 2);
  const c00 = v(x0, ROOF.eave, z0), c10 = v(x1, ROOF.eave, z0), c11 = v(x1, ROOF.eave, z1), c01 = v(x0, ROOF.eave, z1);
  const e = 1.6; // finer than default: the roof is big and the warp should ripple it
  // four faces, each counter-clockwise seen from outside
  if (along) {
    gb.tri('roof', c00, r0, c10, e);                       // north
    gb.tri('roof', c11, r1, c01, e);                       // south
    gb.quad('roof', c10, r0, r1, c11, e); gb.quad('roof', c01, r1, r0, c00, e);
  } else {
    gb.tri('roof', c01, r0, c00, e);                       // west
    gb.tri('roof', c10, r1, c11, e);                       // east
    gb.quad('roof', c00, r0, r1, c10, e); gb.quad('roof', c11, r1, r0, c01, e);
  }
  // fascia and the eave soffit (only the overhang: the rest is inside)
  const outer: P[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  fasciaRing(gb, outer, ROOF.eave - 0.8, ROOF.eave);
  const third = THIRD.walls[0].pts;
  gb.polygon('soffit', outer, [third], ROOF.eave - 0.8, false);
  // brackets under the eaves, paired, all round
  bracketsAlong(gb, outer, third, ROOF.eave - 0.8, 3.2);
  // a short ridge cap and a finial at the crown
  gb.box('iron', [r0.x, r0.z], [r1.x + 0.01, r1.z + 0.01], 0.5, yR - 0.1, yR + 0.25);
  spike(gb, r0.x, yR, r0.z, 4.5);
}

// The cauldron room's front wall stands taller than the hip roof allows, so
// the roof throws up a steep gable over it: the high window in the painting.
function frontGable(gb: GeoBuilder, glassB: GeoBuilder) {
  const { x0, x1, front, ridge } = ROOF.gable;
  const xm = (x0 + x1) / 2;
  const yEave = 41.2;
  const base = hipHeight(xm, front);            // where the main roof meets the gable's face
  // the gable face: a pentagon from the roof line up to the peak, with the round window
  const w = ROOF.roundWindow;
  const ring: [number, number][] = [];
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; ring.push([w.x - xm + Math.cos(a) * w.r, w.y + Math.sin(a) * w.r]); }
  const face: [number, number][] = [[x0 + 0.6 - xm, base - 0.5], [x1 - 0.6 - xm, base - 0.5], [x1 - 0.6 - xm, yEave], [0, ridge], [x0 + 0.6 - xm, yEave]];
  gb.planar('siding', face, [ring], v(xm, 0, front), v(1, 0, 0), v(0, 1, 0));
  // inside face of the same wall (the attic sees boards): same outline, facing north
  const flip = (pts: [number, number][]) => pts.map(([u, y]) => [u, -y] as [number, number]);
  gb.planar('boards-wall', flip(face), [flip(ring)], v(xm, 0, front - 0.6), v(1, 0, 0), v(0, -1, 0));
  // the round window: a thick moulded ring, and its glass
  for (let i = 0; i < 28; i++) {
    const a0 = (i / 28) * Math.PI * 2, a1 = ((i + 1) / 28) * Math.PI * 2;
    const p0: [number, number] = [w.x + Math.cos(a0) * (w.r + 0.25), w.y + Math.sin(a0) * (w.r + 0.25)];
    const p1: [number, number] = [w.x + Math.cos(a1) * (w.r + 0.25), w.y + Math.sin(a1) * (w.r + 0.25)];
    gb.quad('casing', v(p0[0], p0[1], front + 0.35), v(p1[0], p1[1], front + 0.35), v(p1[0], p1[1], front - 0.7), v(p0[0], p0[1], front - 0.7), 1);
    const q0: [number, number] = [w.x + Math.cos(a0) * w.r, w.y + Math.sin(a0) * w.r];
    const q1: [number, number] = [w.x + Math.cos(a1) * w.r, w.y + Math.sin(a1) * w.r];
    gb.quad('casing', v(q0[0], q0[1], front + 0.35), v(p0[0], p0[1], front + 0.35), v(p1[0], p1[1], front + 0.35), v(q1[0], q1[1], front + 0.35), 1);
    gb.quad('casing', v(q1[0], q1[1], front + 0.35), v(q1[0], q1[1], front - 0.2), v(q0[0], q0[1], front - 0.2), v(q0[0], q0[1], front + 0.35), 1);
  }
  // four spokes, like the painting's window
  for (const a of [0, Math.PI / 2]) {
    const dx = Math.cos(a) * w.r, dy = Math.sin(a) * w.r;
    const p0 = v(w.x - dx, w.y - dy, front - 0.1), p1 = v(w.x + dx, w.y + dy, front - 0.1);
    gb.box('sash', [p0.x, p0.z], [p1.x + 0.001, p1.z], 0.18, Math.min(p0.y, p1.y) - (a === 0 ? 0.07 : 0), Math.max(p0.y, p1.y) + (a === 0 ? 0.07 : 0));
  }
  const disc: [number, number][] = ring.map(([x, y]) => [x, y - w.y]);
  glassB.planar('glow', disc, [], v(xm, w.y, front - 0.12), v(1, 0, 0), v(0, 1, 0), 1);
  // the gable's own roof: two steep planes from its eaves to the peak, running back into the hip
  const back = front - 15;
  const ov = 1.2;
  const L = v(x0 - 0.8, yEave - 0.5, front + ov), R = v(x1 + 0.8, yEave - 0.5, front + ov);
  const T = v(xm, ridge + 0.4, front + ov), Tb = v(xm, ridge + 0.4, back);
  const Lb = v(x0 - 0.8, yEave - 0.5, back), Rb = v(x1 + 0.8, yEave - 0.5, back);
  gb.quad('roof', L, T, Tb, Lb, 1.6);
  gb.quad('roof', T, R, Rb, Tb, 1.6);
  gb.quad('soffit', Lb, Tb, T, L, 2.5);
  gb.quad('soffit', Tb, Rb, R, T, 2.5);
  // bargeboards along the rakes, a little crooked lace of trim
  rake(gb, L, T); rake(gb, T, R);
  // side cheeks between the hip roof and the gable eaves
  for (const [x, dir] of [[x0 + 0.6, -1], [x1 - 0.6, 1]] as [number, number][]) {
    const pts: [number, number][] = [];
    for (let z = front; z >= back; z -= 1.5) pts.push([z, Math.min(yEave, hipHeight(x, z))]);
    const poly: [number, number][] = [[front, yEave], ...pts.reverse().map(([z, y]) => [z, y] as [number, number]).reverse()];
    // build as a strip of quads from the hip line up to the eave
    for (let i = 0; i < pts.length - 1; i++) {
      const [za, ya] = pts[i], [zb, yb] = pts[i + 1];
      if (ya >= yEave && yb >= yEave) continue;
      const a0 = v(x, ya, za), b0 = v(x, yb, zb), a1 = v(x, yEave, za), b1 = v(x, yEave, zb);
      if (dir > 0) gb.quad('siding', b0, a0, a1, b1, 1.5); else gb.quad('siding', a0, b0, b1, a1, 1.5);
    }
    void poly;
  }
  // cresting along the ridge and a finial at the front peak
  for (let z = back + 1; z <= front + ov; z += 0.7) gb.box('iron', [xm - 0.03, z], [xm + 0.03, z + 0.06], 0.06, ridge + 0.4, ridge + (Math.round(z * 1.43) % 2 ? 1.6 : 1.1));
  gb.box('iron', [xm, back + 1], [xm, front + ov], 0.12, ridge + 1.0, ridge + 1.1);
  spike(gb, xm, ridge + 0.4, front + ov, 3.2);
}

// A bargeboard along a sloping gable edge: a straight, deep board, both faces.
function rake(gb: GeoBuilder, a: V, b: V) {
  const d = 0.9, t = 0.12;
  for (const z of [a.z + t, a.z - t]) {
    const p0 = v(a.x, a.y, z), p1 = v(b.x, b.y, z), p2 = v(b.x, b.y - d, z), p3 = v(a.x, a.y - d, z);
    if (z > a.z) gb.quad('fascia', p3, p2, p1, p0, 1.5); else gb.quad('fascia', p2, p3, p0, p1, 1.5);
  }
  gb.quad('fascia', v(a.x, a.y - d, a.z - t), v(b.x, b.y - d, a.z - t), v(b.x, b.y - d, a.z + t), v(a.x, a.y - d, a.z + t), 1.5);
  // a pierced trefoil drop at mid-span, the house's one bit of lace
  const m = v((a.x + b.x) / 2, (a.y + b.y) / 2 - d, a.z);
  gb.box('fascia', [m.x - 0.15, m.z], [m.x + 0.15, m.z], 0.2, m.y - 1.1, m.y);
}

// -------------------------------------------------------------- the turret

function turretCone(gb: GeoBuilder) {
  const { cx, cz } = SITTING;
  // a witch's hat: flared at the eave, drawn up tall and thin
  const prof: [number, number][] = [[15.4, 21.6], [14.6, 22.5], [13.2, 24.2], [11.2, 27], [8.6, 31], [5.8, 35.6], [3.4, 40], [1.6, 44.5], [0.55, 48.5], [0.05, 51]];
  const seg = 40;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    for (let j = 0; j < prof.length - 1; j++) {
      const [r0, y0] = prof[j], [r1, y1] = prof[j + 1];
      const P = (r: number, y: number, a: number) => v(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
      gb.quad('roof-turret', P(r0, y0, a1), P(r0, y0, a0), P(r1, y1, a0), P(r1, y1, a1), 2.0);
    }
    // soffit ring and fascia
    const P = (r: number, y: number, a: number) => v(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
    gb.quad('soffit', P(SITTING.r, 21.6, a1), P(15.4, 21.6, a1), P(15.4, 21.6, a0), P(SITTING.r, 21.6, a0), 2);
    gb.quad('fascia', P(15.4, 20.9, a1), P(15.4, 20.9, a0), P(15.4, 21.6, a0), P(15.4, 21.6, a1), 2);
    // brackets
    if (i % 2 === 0) {
      const a = (a0 + a1) / 2, p0 = P(SITTING.r + 0.2, 0, a), p1 = P(15.2, 0, a);
      gb.box('fascia', [p0.x, p0.z], [p1.x, p1.z], 0.35, 20.3, 21.6);
    }
  }
  spike(gb, cx, 51, cz, 3.5);
  // under the turret's overhang where it oversails the gallery below
  const outer: P[] = [];
  for (let i = 0; i <= 60; i++) { const a = (i / 60) * Math.PI * 2; outer.push([cx + Math.cos(a) * SITTING.r, cz + Math.sin(a) * SITTING.r]); }
  const inner: P[] = [];
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    let x = GALLERY.cx + Math.cos(a) * GALLERY.r, z = GALLERY.cz + Math.sin(a) * GALLERY.r;
    const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
    if (d > SITTING.r - 0.15) { x = cx + (dx / d) * (SITTING.r - 0.15); z = cz + (dz / d) * (SITTING.r - 0.15); }
    inner.push([x, z]);
  }
  gb.polygon('soffit', outer, [inner], 10.05, false);
}

// ---------------------------------------------------------------- lean-tos

function shed(gb: GeoBuilder, x0: number, z0: number, x1: number, z1: number, high: 'n' | 's' | 'e' | 'w', yLow: number, yHigh: number) {
  const f = (x: number, z: number) => {
    const t = high === 'n' ? (z1 - z) / (z1 - z0) : high === 's' ? (z - z0) / (z1 - z0) : high === 'w' ? (x1 - x) / (x1 - x0) : (x - x0) / (x1 - x0);
    return yLow + (yHigh - yLow) * t;
  };
  const poly: P[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  gb.heightFn = f;
  gb.polygon('roof', poly, [], 0, true, 1.6);
  gb.polygon('soffit', poly, [], -0.6, false, 3);
  gb.heightFn = null;
  // fascia on the low edge and the two rakes
  const edges: [P, P][] = [[[x0, z0], [x1, z0]], [[x1, z0], [x1, z1]], [[x1, z1], [x0, z1]], [[x0, z1], [x0, z0]]];
  for (const [a, b] of edges) {
    const ya = f(a[0], a[1]), yb = f(b[0], b[1]);
    const lowEdge = Math.abs(ya - yLow) < 0.01 && Math.abs(yb - yLow) < 0.01;
    const highEdge = Math.abs(ya - yHigh) < 0.01 && Math.abs(yb - yHigh) < 0.01;
    if (highEdge) continue;
    const n = lowEdge ? 1 : 6;
    for (let i = 0; i < n; i++) {
      const pa: P = [a[0] + (b[0] - a[0]) * (i / n), a[1] + (b[1] - a[1]) * (i / n)];
      const pb: P = [a[0] + (b[0] - a[0]) * ((i + 1) / n), a[1] + (b[1] - a[1]) * ((i + 1) / n)];
      const y0 = Math.min(f(pa[0], pa[1]), f(pb[0], pb[1]));
      gb.box('fascia', pa, pb, 0.2, y0 - 0.75, Math.max(f(pa[0], pa[1]), f(pb[0], pb[1])) + 0.08);
    }
  }
}

function leanTos(gb: GeoBuilder) {
  // second floor sticking out past the third: north strip, east strip, the front over the foyer
  shed(gb, 21.8, 21.5, 48, 26, 's', 22.2, 24.6);
  shed(gb, 79, 21.5, 84.2, 59.4, 'w', 22.2, 24.4);
  shed(gb, 33.6, 79, 46, 86.6, 'n', 22.2, 24.8);
  shed(gb, 46, 82.5, 55, 86.6, 'n', 22.2, 23.6);
  // first floor: the kitchen's north strip
  shed(gb, 55.4, 16.4, 85.6, 22.5, 's', 11.1, 13.6);
}

function conservatoryRoof(gb: GeoBuilder, glassB: GeoBuilder) {
  // a sloped glasshouse roof on iron ribs, from the children's-room wall down to the north wall
  const yHigh = 14.2, yLow = 11.0, zHigh = 23, zLow = 8.2;
  const f = (_x: number, z: number) => yLow + (yHigh - yLow) * ((z - zLow) / (zHigh - zLow));
  const outline: P[] = [[22.5, 23], [22.5, 13], [23.1, 11.2], [24.9, 10.2], [27, 9.8], [54.5, 9], [55.5, 8], [55.4, 17.5], [55.3, 23]];
  glassB.heightFn = f;
  glassB.polygon('glass', outline, [], 0.02, true, 2.5);
  glassB.polygon('glass', outline, [], -0.02, false, 2.5);
  glassB.heightFn = null;
  for (let x = 23.5; x < 55; x += 3.0) gb.box('iron', [x, 9.6], [x + 0.01, 23], 0.12, f(x, 9.6) - 0.15, f(x, 23) + 0.05);
  for (let x = 23.5; x < 55; x += 3.0) {
    // ribs follow the slope: short boxes stepping up
    for (let z = 9.6; z < 23; z += 1.5) gb.box('iron', [x, z], [x, z + 1.5], 0.14, f(x, z) - 0.15, f(x, z + 1.5) + 0.02);
  }
  gb.box('iron', [22.5, 23], [55.4, 23], 0.3, yHigh - 0.1, yHigh + 0.15);
  // glass gable ends, east and west
  for (const x of [22.5, 55.4]) {
    const tri: [number, number][] = [[13, 11], [23, 11], [23, yHigh]];
    glassB.planar('glass', tri, [], v(x, 0, 0), v(0, 0, 1), v(0, 1, 0), 2);   // glass is double-sided
  }
}

// -------------------------------------------------------------------- porch

export const PORCH_POSTS: P[] = [[13.2, 81.5], [14, 96.2], [27, 96.2], [43.5, 96.2], [51.5, 96.2], [65, 95.9], [78.3, 95.3], [85, 90.6], [90.2, 89.5], [90.2, 73.5], [90.2, 57.8]];

function porchRoof(gb: GeoBuilder) {
  const porch = FIRST.rooms.find((r) => r.id === 'H1')!;
  // slopes down and away from the house: 11 ft at the wall, 9.6 at the rail
  const f = (x: number, z: number) => {
    const tf = Math.min(1, Math.max(0, (z - 85) / 11.5));
    const te = Math.min(1, Math.max(0, (x - 85.2) / 5.3));
    const tw = Math.min(1, Math.max(0, (24 - x) / 11));
    return 11.2 - 1.6 * Math.max(tf, te, tw);
  };
  const grown = porch.poly.map(([x, z]) => grow([x, z], porch.poly, 1.0));
  gb.heightFn = f;
  gb.polygon('roof', grown, [], 0.55, true, 1.8);
  gb.polygon('porch-ceiling', porch.poly, [], 0, false, 2.5);
  gb.heightFn = null;
  for (let i = 0; i < grown.length; i++) {
    const a = grown[i], b = grown[(i + 1) % grown.length];
    if (insideBuilding(a, b)) continue;
    const ya = f(a[0], a[1]), yb = f(b[0], b[1]);
    gb.box('fascia', a, b, 0.22, Math.min(ya, yb) - 0.35, Math.max(ya, yb) + 0.6);
  }
  // turned posts with fretwork brackets
  for (const [x, z] of PORCH_POSTS) {
    const top = f(x, z);
    turnedPost(gb, x, z, -0.35, top);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as P[]) {
      if (insideBuilding([x + dx * 1.6, z + dz * 1.6], [x + dx * 1.6, z + dz * 1.6]) || !pointInPoly(x + dx * 1.2, z + dz * 1.2, grown)) continue;
      for (let k = 0; k < 4; k++) {
        const s0 = 0.2 + k * 0.35, s1 = s0 + 0.35;
        gb.box('casing', [x + dx * s0, z + dz * s0], [x + dx * s1, z + dz * s1], 0.12, top - 0.25 - (1.4 - s1) * 0.9, top - 0.15);
      }
    }
  }
}

function turnedPost(gb: GeoBuilder, x: number, z: number, y0: number, y1: number) {
  const oct = (r: number): P[] => Array.from({ length: 8 }, (_, i) => [x + Math.cos((i / 8) * Math.PI * 2) * r, z + Math.sin((i / 8) * Math.PI * 2) * r] as P);
  const h = y1 - y0;
  const rings: [number, number][] = [[0.36, 0], [0.36, 0.08], [0.24, 0.1], [0.2, 0.45], [0.27, 0.5], [0.2, 0.56], [0.16, 0.85], [0.24, 0.9], [0.3, 0.96], [0.3, 1]];
  for (let i = 0; i < rings.length - 1; i++) {
    gb.prism('post', 'post', oct((rings[i][0] + rings[i + 1][0]) / 2), y0 + rings[i][1] * h, y0 + rings[i + 1][1] * h, { top: false, bottom: false, maxEdge: 3 });
  }
}

// ---------------------------------------------------------------- chimneys

function chimneys(gb: GeoBuilder) {
  // the trophy room's fireplace, north wall, up through the hip roof
  chimney(gb, 61.6, 21.2, 66.4, 24, 29, 56);
  // the kitchen range, up the east side
  chimney(gb, 82.4, 35.8, 85.4, 39.2, 10, 41.5);
}

function chimney(gb: GeoBuilder, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) {
  gb.prism('brick', 'brick', [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y0, y1, { bottom: false, maxEdge: 2 });
  // corbelled cap and two pots
  gb.prism('brick', 'brick', [[x0 - 0.35, z0 - 0.35], [x1 + 0.35, z0 - 0.35], [x1 + 0.35, z1 + 0.35], [x0 - 0.35, z1 + 0.35]], y1, y1 + 0.6, { maxEdge: 2 });
  for (const t of [0.3, 0.7]) {
    const cx = x0 + (x1 - x0) * t, cz = (z0 + z1) / 2;
    const ring: P[] = Array.from({ length: 10 }, (_, i) => [cx + Math.cos((i / 10) * Math.PI * 2) * 0.45, cz + Math.sin((i / 10) * Math.PI * 2) * 0.45] as P);
    gb.prism('clay', 'clay', ring, y1 + 0.6, y1 + 2.2 - t, { bottom: false, maxEdge: 2 });
  }
}

// ------------------------------------------------------- foundation, trim

function foundation(gb: GeoBuilder) {
  const pts = FIRST.walls[0].pts;
  for (let i = 0; i < pts.length - 1; i++) gb.box('foundation', pts[i], pts[i + 1], 1.5, -2.3, -0.03, { top: true, bottom: false, ends: true });
}

// Frieze boards at the floor lines and corner boards up the exterior corners.
function trimBands(gb: GeoBuilder) {
  for (const [f, y] of [[FIRST, 10.4], [SECOND, 21.3]] as [Floor, number][]) {
    for (const w of f.walls.filter((w) => w.ext)) {
      const pts = w.closed ? [...w.pts, w.pts[0]] : w.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const [a, b] = [pts[i], pts[i + 1]];
        const o = outward(f, a, b);
        if (!o) continue;
        const off = (w.t ?? 0.5) / 2 + 0.08;
        const pa: P = [a[0] + o[0] * off, a[1] + o[1] * off], pb: P = [b[0] + o[0] * off, b[1] + o[1] * off];
        gb.box('casing', pa, pb, 0.16, y, y + 1.1);
        gb.box('casing', pa, pb, 0.28, y + 1.1, y + 1.28);
      }
    }
  }
  // corner boards on the main block's corners
  const corners: [P, number, number][] = [
    [[22.5, 39.5], 0, 11], [[84.5, 17.5], 0, 11], [[85.2, 62.5], 0, 11], [[85.2, 85.2], 0, 11], [[59.5, 90.2], 0, 11], [[33.5, 90.2], 0, 11],
    [[83, 22.5], 11, 22], [[83, 62.3], 11, 22], [[55, 85.5], 11, 22], [[22.8, 23], 11, 22],
    [[22.5, 26], 22, 33], [[79, 23], 22, 33], [[81, 79], 22, 33], [[28.5, 79], 22, 33], [[46, 82.5], 22, 33], [[69, 82.5], 22, 33],
  ];
  for (const [p, y0, y1] of corners) gb.prism('casing', 'casing', [[p[0] - 0.55, p[1] - 0.55], [p[0] + 0.55, p[1] - 0.55], [p[0] + 0.55, p[1] + 0.55], [p[0] - 0.55, p[1] + 0.55]], y0, y1, { top: false, bottom: false });
}

// --------------------------------------------------------------- helpers

function outward(f: Floor, a: P, b: P): P | null {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  if (L < 0.5) return null;
  const nx = -dz / L, nz = dx / L, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
  const inL = f.rooms.some((r) => !r.outdoor && pointInPoly(mx + nx * 1.5, mz + nz * 1.5, r.poly));
  const inR = f.rooms.some((r) => !r.outdoor && pointInPoly(mx - nx * 1.5, mz - nz * 1.5, r.poly));
  if (inL && !inR) return [-nx, -nz];
  if (inR && !inL) return [nx, nz];
  return null;
}

function insideBuilding(a: P, b: P) {
  const m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return FIRST.rooms.some((r) => !r.outdoor && pointInPoly(m[0], m[1], r.poly));
}

// push a polygon vertex outward by d (away from the polygon's centroid, along the corner bisector)
function grow(p: P, poly: P[], d: number): P {
  const i = poly.findIndex((q) => q === p);
  const a = poly[(i - 1 + poly.length) % poly.length], b = poly[(i + 1) % poly.length];
  const n1 = norm([-(p[1] - a[1]), p[0] - a[0]]), n2 = norm([-(b[1] - p[1]), b[0] - p[0]]);
  let n = norm([n1[0] + n2[0], n1[1] + n2[1]]);
  // make sure it points out
  if (pointInPoly(p[0] + n[0] * 0.3, p[1] + n[1] * 0.3, poly)) n = [-n[0], -n[1]];
  return [p[0] + n[0] * d, p[1] + n[1] * d];
}
function norm(p: P): P { const l = Math.hypot(p[0], p[1]) || 1; return [p[0] / l, p[1] / l]; }

function spike(gb: GeoBuilder, x: number, y: number, z: number, h: number) {
  gb.box('iron', [x - 0.12, z], [x + 0.12, z], 0.24, y, y + h * 0.25);
  gb.box('iron', [x - 0.25, z], [x + 0.25, z], 0.5, y + h * 0.25, y + h * 0.32);
  gb.box('iron', [x - 0.06, z], [x + 0.06, z], 0.12, y + h * 0.32, y + h);
  gb.box('iron', [x - 0.3, z], [x + 0.3, z], 0.06, y + h * 0.72, y + h * 0.76);
}

function bracketsAlong(gb: GeoBuilder, outer: P[], wall: P[], y: number, spacing: number) {
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i], b = outer[(i + 1) % outer.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    const nx = uz, nz = -ux;   // inward for a clockwise rectangle (x east, z south)
    for (let s = 1.5; s < L - 1; s += spacing) {
      const p: P = [a[0] + ux * s, a[1] + uz * s];
      // walk inward to the wall
      let d = 0;
      while (d < 6 && !pointInPoly(p[0] + nx * d, p[1] + nz * d, wall)) d += 0.25;
      if (d >= 6 || d < 0.3) continue;
      for (const off of [-0.25, 0.25]) {
        const q: P = [p[0] + ux * off, p[1] + uz * off];
        gb.box('fascia', q, [q[0] + nx * d, q[1] + nz * d], 0.18, y - 0.55, y);
        gb.box('fascia', [q[0] + nx * (d - 0.5), q[1] + nz * (d - 0.5)], [q[0] + nx * d, q[1] + nz * d], 0.18, y - 1.3, y - 0.55);
      }
    }
  }
}

function fasciaRing(gb: GeoBuilder, poly: P[], y0: number, y1: number) {
  for (let i = 0; i < poly.length; i++) gb.box('fascia', poly[i], poly[(i + 1) % poly.length], 0.25, y0, y1);
}
