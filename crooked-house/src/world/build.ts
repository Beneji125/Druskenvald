// Builds the house from the plan: walls (each side surfaced by the room it
// faces), openings with jambs, sills and lintels, floors, ceilings, stairs,
// railings, door leaves and window glass. Returns render meshes grouped by
// surface, a static collision mesh (stairs as smooth ramps), and records for
// doors, windows and rooms that gameplay and lighting use.

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLOORS, ATTIC_LADDER } from './house-data';
import { FT, SLAB, type Floor, type Opening, type P, type Room, type Stair, type Wall } from './plan';
import { GeoBuilder, pointInPoly, toWorld, v } from './geo';
import { buildExterior } from './exterior';
import { buildTerrain } from './grounds';
import { surfaceFor, wallSurfaceForRoom, floorSurface, ceilingSurface, type SurfaceKey } from './surfaces';

export interface RoomInfo { id: string; name: string; floor: Floor; room: Room }
export interface DoorInfo {
  id: string; floor: Floor['id']; kind: 'door' | 'double';
  hinge: THREE.Vector3; width: number; height: number;  // metres
  yaw: number;        // closed orientation (radians about +y): leaf runs along +x local
  swing: 1 | -1;      // which way it opens
  state: NonNullable<Opening['state']>;
  pivots: THREE.Object3D[];  // one or two leaves
  open: number;       // 0 closed .. 1 fully open (current)
  target: number;
  plan: [P, P];       // jamb points (plan, ft)
}
export interface WindowInfo { floor: Floor['id']; center: THREE.Vector3; normal: THREE.Vector3; width: number; height: number; glass: boolean }

export interface SurfacePart { chunk: string; key: SurfaceKey; geo: THREE.BufferGeometry }
export interface BuiltHouse {
  terrain: THREE.BufferGeometry;
  surfaces: SurfacePart[];
  collider: THREE.BufferGeometry;
  doors: DoorInfo[];
  windows: WindowInfo[];
  rooms: RoomInfo[];
  glass: THREE.BufferGeometry;
  glassOut: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;      // the attic's round window
}

const DOOR_HEAD = 7.2;
const WIN_SILL = 2.6;
const WIN_HEAD = 8.2;

export function buildHouse(): BuiltHouse {
  // one builder per floor and one for the outside, so each becomes its own
  // set of meshes: the camera and the lantern's shadow can skip whole floors
  const chunks = new Map<string, GeoBuilder>();
  let gb = new GeoBuilder();
  const col = new GeoBuilder();          // collision-only extras (stair ramps)
  col.maxEdge = 6;
  const glassB = new GeoBuilder();
  const doors: DoorInfo[] = [];
  const windows: WindowInfo[] = [];
  const rooms: RoomInfo[] = [];

  for (const f of FLOORS) {
    gb = new GeoBuilder(); chunks.set(f.id, gb);
    for (const r of f.rooms) rooms.push({ id: r.id, name: r.name, floor: f, room: r });
    const roomAt = (x: number, z: number) => f.rooms.find((r) => pointInPoly(x, z, r.poly) && !(r.holes || []).some((h) => pointInPoly(x, z, h)));

    // ---------------------------------------------------------------- walls
    const assigned = assignOpenings(f);
    f.walls.forEach((w, wi) => buildWall(gb, f, w, assigned.get(wi) || [], roomAt, doors, windows, glassB));

    // ------------------------------------------------------- floors, ceilings
    for (const r of f.rooms) {
      const y = f.level + (r.floorOffset ?? 0);
      gb.polygon(floorSurface(r), r.poly, r.holes || [], y, true);
      if (f.level > 0 || r.outdoor) {
        // slab edges (visible round voids and at the porch's edge)
        const depth = r.outdoor && f.level === 0 ? 2 + y : SLAB;
        edges(r.poly, (a, b) => gb.quad(r.outdoor ? 'deck-edge' : 'slab-edge', v(b[0], y - depth, b[1]), v(a[0], y - depth, a[1]), v(a[0], y, a[1]), v(b[0], y, b[1])));
        for (const h of r.holes || []) edges(h, (a, b) => gb.quad('slab-edge', v(a[0], y - SLAB, a[1]), v(b[0], y - SLAB, b[1]), v(b[0], y, b[1]), v(a[0], y, a[1])));
      }
      if (!r.noCeiling) {
        const parts = r.ceilings ?? [{ poly: r.poly, h: f.height }];
        for (const c of parts) {
          if (c.kind === 'glass') { glassB.polygon('glass', c.poly, [], f.level + c.h, false); glassB.polygon('glass', c.poly, [], f.level + c.h + 0.05, true); continue; }
          gb.polygon(ceilingSurface(r, c.kind), c.poly, c.holes || [], f.level + c.h, false);
        }
      }
      // collision: floor surface
      col.polygon('c', r.poly, r.holes || [], y, true, 6);
    }

    // --------------------------------------------------------------- stairs
    for (const s of f.stairs || []) buildStair(gb, col, f, s);

    // ------------------------------------------------------------- railings
    for (const rail of f.railings || []) buildRailing(gb, col, f, rail.pts, rail.h ?? 3.1);
  }

  // Roofs, porch, chimneys, trim: the outside of the house.
  gb = new GeoBuilder(); chunks.set('EXT', gb);
  buildExterior(gb, glassB);
  buildAtticLadder(gb, col);

  // The hill: its own (unwarped) mesh, but part of the collision.
  const terrain = buildTerrain();

  const surfaces: SurfacePart[] = [];
  for (const [chunk, b] of chunks) for (const [key, geo] of b.toGeometries()) surfaces.push({ chunk, key: key as SurfaceKey, geo });
  // Collision mesh: every static surface except the visual steps, plus ramps.
  const colParts: THREE.BufferGeometry[] = [];
  for (const { key: k, geo: g } of surfaces) if (!k.startsWith('stair') && k !== 'ground' && k !== 'ceiling-glass') colParts.push(stripToPosition(g));
  for (const g of col.toGeometries().values()) colParts.push(stripToPosition(g));
  colParts.push(stripToPosition(terrain));
  const collider = mergeGeometries(colParts, false)!;
  const glassGeos = glassB.toGeometries();
  const empty = () => new THREE.BufferGeometry();
  return { terrain, surfaces, collider, doors, windows, rooms, glass: glassGeos.get('glass') ?? empty(), glassOut: glassGeos.get('glass-out') ?? empty(), glow: glassGeos.get('glow') ?? empty() };
}

function stripToPosition(g: THREE.BufferGeometry) {
  const n = new THREE.BufferGeometry();
  n.setAttribute('position', g.getAttribute('position'));
  n.setIndex(g.getIndex());
  return n;
}

function edges(poly: P[], fn: (a: P, b: P) => void) {
  for (let i = 0; i < poly.length; i++) fn(poly[i], poly[(i + 1) % poly.length]);
}

// ------------------------------------------------------------------ openings

interface Placed { o: Opening; s0: number; s1: number }

// Each opening belongs to the wall whose centreline passes closest to both jambs.
function assignOpenings(f: Floor): Map<number, Placed[]> {
  const out = new Map<number, Placed[]>();
  for (const o of f.openings) {
    let best = -1, bestD = Infinity, bs0 = 0, bs1 = 0;
    f.walls.forEach((w, wi) => {
      const pa = project(w, o.a), pb = project(w, o.b);
      const d = Math.max(pa.d, pb.d);
      if (d < bestD) { bestD = d; best = wi; bs0 = Math.min(pa.s, pb.s); bs1 = Math.max(pa.s, pb.s); }
    });
    if (best < 0 || bestD > 1.2) { console.warn('opening not on a wall', o); continue; }
    if (!out.has(best)) out.set(best, []);
    out.get(best)!.push({ o, s0: bs0, s1: bs1 });
  }
  for (const list of out.values()) list.sort((a, b) => a.s0 - b.s0);
  return out;
}

function wallPts(w: Wall): P[] { return w.closed ? [...w.pts, w.pts[0]] : w.pts; }

function project(w: Wall, p: P): { s: number; d: number } {
  const pts = wallPts(w);
  let acc = 0, best = { s: 0, d: Infinity };
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    let t = ((p[0] - ax) * dx + (p[1] - az) * dz) / (L * L);
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(ax + dx * t - p[0], az + dz * t - p[1]);
    if (d < best.d) best = { s: acc + t * L, d };
    acc += L;
  }
  return best;
}

// ---------------------------------------------------------------------- walls

function buildWall(gb: GeoBuilder, f: Floor, w: Wall, ops: Placed[], roomAt: (x: number, z: number) => Room | undefined,
  doors: DoorInfo[], windows: WindowInfo[], glassB: GeoBuilder) {
  const pts = wallPts(w);
  const t = w.t ?? 0.5;
  const y0 = f.level + (w.base ?? 0);
  const y1 = f.level + (w.h ?? f.height + SLAB);
  let acc = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    if (L < 1e-3) continue;
    const ux = dx / L, uz = dz / L;
    const at = (s: number): P => [a[0] + ux * (s - acc), a[1] + uz * (s - acc)];
    const S0 = acc, S1 = acc + L;
    // extend into the neighbouring wall at polyline joints and ends so corners close
    const ext0 = t / 2, ext1 = t / 2;

    // intervals of this segment taken by openings
    const cuts = ops.filter((p) => p.s1 > S0 && p.s0 < S1).map((p) => ({ ...p, c0: Math.max(S0, p.s0), c1: Math.min(S1, p.s1) }));
    let cursor = S0;
    const piece = (s0: number, s1: number, ya: number, yb: number, capStart: boolean, capEnd: boolean, extStart: number, extEnd: number, top: boolean, bottom: boolean) => {
      if (s1 - s0 < 0.01 || yb - ya < 0.01) return;
      const pa = at(s0 - extStart), pbp = at(s1 + extEnd);
      wallPiece(gb, f, w, pa, pbp, t, ya, yb, roomAt, { capStart, capEnd, top, bottom });
    };
    for (const c of cuts) {
      const startsHere = cursor === S0;
      piece(cursor, c.c0, y0, y1, !startsHere, true, startsHere ? ext0 : 0, 0, false, false);
      const o = c.o;
      const isDoor = o.kind === 'door' || o.kind === 'double' || o.kind === 'arch';
      const sill = f.level + (isDoor ? 0 : (o.sill ?? WIN_SILL));
      const head = f.level + (o.head ?? (isDoor ? DOOR_HEAD : WIN_HEAD));
      if (!isDoor) piece(c.c0, c.c1, y0, sill, false, false, 0, 0, true, false);
      piece(c.c0, c.c1, Math.min(head, y1), y1, false, false, 0, 0, false, true);
      // casing, fittings and records: once per opening, from its authored jambs
      if (Math.abs(c.c0 - c.s0) < 1e-6) {
        const pa: P = (project(w, o.a).s <= project(w, o.b).s) ? o.a : o.b;
        const pbp: P = pa === o.a ? o.b : o.a;
        jambs(gb, pa, pbp, t, sill, Math.min(head, y1), o.kind);
        if (isDoor && o.kind !== 'arch') doors.push(makeDoor(f, o, pa, pbp, t, head - f.level, roomAt));
        if (!isDoor) {
          const mid: P = [(pa[0] + pbp[0]) / 2, (pa[1] + pbp[1]) / 2];
          const nrm: P = [-uz, ux];
          windows.push({ floor: f.id, center: toWorld(mid[0], (sill + head) / 2, mid[1]), normal: new THREE.Vector3(nrm[0], 0, nrm[1]), width: Math.hypot(pbp[0] - pa[0], pbp[1] - pa[1]) * FT, height: (head - sill) * FT, glass: o.kind === 'glass' });
          const lx = mid[0] + nrm[0] * (t / 2 + 1.2), lz = mid[1] + nrm[1] * (t / 2 + 1.2);
          const rl = roomAt(lx, lz), rr = roomAt(mid[0] - nrm[0] * (t / 2 + 1.2), mid[1] - nrm[1] * (t / 2 + 1.2));
          let outLeft = !rl || !!rl.outdoor ? true : (!rr || !!rr.outdoor) ? false : null;
          if (o.out) outLeft = (o.out[0] - mid[0]) * nrm[0] + (o.out[1] - mid[1]) * nrm[1] > 0;
          windowFitting(gb, glassB, pa, pbp, t, sill, head, o.kind === 'glass', outLeft);
        }
      }
      cursor = c.c1;
    }
    piece(cursor, S1, y0, y1, cursor !== S0, false, cursor === S0 ? ext0 : 0, ext1, false, false);
    void S0;
    acc = S1;
  }
}

// One solid run of wall. Each side is surfaced by the room it faces,
// sampled every couple of feet so a wall shared by two rooms changes paper
// where the rooms change.
function wallPiece(gb: GeoBuilder, f: Floor, w: Wall, a: P, b: P, t: number, y0: number, y1: number,
  roomAt: (x: number, z: number) => Room | undefined, o: { capStart: boolean; capEnd: boolean; top: boolean; bottom: boolean }) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  const nx = -dz / L, nz = dx / L;
  const n = Math.max(1, Math.ceil(L / 2));
  for (let k = 0; k < n; k++) {
    const p0: P = [a[0] + dx * (k / n), a[1] + dz * (k / n)];
    const p1: P = [a[0] + dx * ((k + 1) / n), a[1] + dz * ((k + 1) / n)];
    const mx = (p0[0] + p1[0]) / 2, mz = (p0[1] + p1[1]) / 2;
    const sideL = sideSurface(f, w, roomAt(mx + nx * (t / 2 + 0.8), mz + nz * (t / 2 + 0.8)));
    const sideR = sideSurface(f, w, roomAt(mx - nx * (t / 2 + 0.8), mz - nz * (t / 2 + 0.8)));
    gb.box('trim', p0, p1, t, y0, y1, { top: o.top, bottom: o.bottom, ends: false }, [sideL, sideR]);
  }
  // end caps only where the wall stops at an opening
  if (o.capStart || o.capEnd) {
    const l0 = v(a[0] + nx * t / 2, 0, a[1] + nz * t / 2), r0 = v(a[0] - nx * t / 2, 0, a[1] - nz * t / 2);
    const l1 = v(b[0] + nx * t / 2, 0, b[1] + nz * t / 2), r1 = v(b[0] - nx * t / 2, 0, b[1] - nz * t / 2);
    const Y = (p: typeof l0, y: number) => v(p.x, y, p.z);
    if (o.capStart) gb.quad('jamb', Y(r0, y0), Y(l0, y0), Y(l0, y1), Y(r0, y1));
    if (o.capEnd) gb.quad('jamb', Y(l1, y0), Y(r1, y0), Y(r1, y1), Y(l1, y1));
  }
}

function sideSurface(_f: Floor, w: Wall, r: Room | undefined): SurfaceKey {
  if (!r || r.outdoor) return w.ext ? 'siding' : 'plaster';
  return wallSurfaceForRoom(r);
}

// Casing round an opening, both faces.
function jambs(gb: GeoBuilder, a: P, b: P, t: number, y0: number, y1: number, kind: Opening['kind']) {
  if (kind === 'glass') return;
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  const ux = dx / L, uz = dz / L, nx = -uz, nz = ux;
  const cw = 0.33, cd = 0.07;           // casing width and projection (ft)
  for (const side of [1, -1]) {
    const off = (t / 2 + cd / 2) * side;
    const c = (p: P, s: number): P => [p[0] + ux * s + nx * off, p[1] + uz * s + nz * off];
    gb.box('casing', c(a, -cw), c(a, 0), cd, y0, y1 + cw, { top: true, bottom: true, ends: true });
    gb.box('casing', c(b, 0), c(b, cw), cd, y0, y1 + cw, { top: true, bottom: true, ends: true });
    gb.box('casing', c(a, -cw), c(b, cw), cd, y1, y1 + cw, { top: true, bottom: true, ends: true });
  }
}

// outLeft: true if the plan-left side of a->b is outdoors, false if the right is, null if both are rooms.
function windowFitting(gb: GeoBuilder, glassB: GeoBuilder, a: P, b: P, t: number, sill: number, head: number, isGlassWall: boolean, outLeft: boolean | null) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  const ux = dx / L, uz = dz / L;
  const fw = 0.16;
  // outer frame
  gb.box('sash', a, b, 0.25, sill, sill + fw);
  gb.box('sash', a, b, 0.25, head - fw, head);
  gb.box('sash', a, [a[0] + ux * fw, a[1] + uz * fw], 0.25, sill, head);
  gb.box('sash', [b[0] - ux * fw, b[1] - uz * fw], b, 0.25, sill, head);
  // muntins: a cross for windows, a grid for the conservatory
  const cols = isGlassWall ? Math.max(2, Math.round(L / 3.2)) : 2;
  const rows = isGlassWall ? 3 : 3;
  for (let i = 1; i < cols; i++) {
    const s = L * (i / cols);
    gb.box('sash', [a[0] + ux * (s - 0.05), a[1] + uz * (s - 0.05)], [a[0] + ux * (s + 0.05), a[1] + uz * (s + 0.05)], 0.18, sill, head);
  }
  for (let j = 1; j < rows; j++) {
    const y = sill + (head - sill) * (j / rows);
    gb.box('sash', a, b, 0.18, y - 0.05, y + 0.05);
  }
  // sill board, inside
  if (!isGlassWall) {
    const nx = -uz, nz = ux;
    gb.box('casing', [a[0] - ux * 0.3, a[1] - uz * 0.3], [b[0] + ux * 0.3, b[1] + uz * 0.3], t + 0.5, sill - 0.12, sill, { top: true, bottom: true, ends: true });
    void nx; void nz;
  }
  // the pane, one face per side: from inside you see the storm through it; from
  // outside it shows only darkness (the house hides what's in it)
  const n0 = v(a[0], sill, a[1]), n1 = v(b[0], sill, b[1]), n2 = v(b[0], head, b[1]), n3 = v(a[0], head, a[1]);
  glassB.quad(outLeft === true ? 'glass-out' : 'glass', n0, n1, n2, n3, 4);     // faces plan-left
  glassB.quad(outLeft === false ? 'glass-out' : 'glass', n1, n0, n3, n2, 4);    // faces plan-right
  // outside: a moulded hood over the window and a sill nose
  if (outLeft !== null && !isGlassWall) {
    const side = outLeft ? 1 : -1;
    const nx = -uz * side, nz = ux * side;
    const o = (p: P, s: number, d: number): P => [p[0] + ux * s + nx * d, p[1] + uz * s + nz * d];
    gb.box('casing', o(a, -0.45, t / 2 + 0.2), o(b, 0.45, t / 2 + 0.2), 0.4, head + 0.33, head + 0.55, { top: true, bottom: true, ends: true });
    gb.box('casing', o(a, -0.35, t / 2 + 0.12), o(b, 0.35, t / 2 + 0.12), 0.24, head + 0.55, head + 0.68, { top: true, bottom: true, ends: true });
    gb.box('casing', o(a, -0.3, t / 2 + 0.12), o(b, 0.3, t / 2 + 0.12), 0.3, sill - 0.22, sill - 0.05, { top: true, bottom: true, ends: true });
  }
}

// --------------------------------------------------------------------- doors

function makeDoor(f: Floor, o: Opening, a: P, b: P, _t: number, headFt: number, roomAt: (x: number, z: number) => Room | undefined): DoorInfo {
  const hinge = toWorld(a[0], f.level, a[1]);
  const other = toWorld(b[0], f.level, b[1]);
  const width = hinge.distanceTo(other);
  const yaw = Math.atan2(-(other.z - hinge.z), other.x - hinge.x);
  // swing into the larger room (into the house from outside); doors swing away from halls
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  const nx = -dz / L, nz = dx / L, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
  const rl = roomAt(mx + nx * 2, mz + nz * 2), rr = roomAt(mx - nx * 2, mz - nz * 2);
  const area = (r?: Room) => (!r ? -1 : r.outdoor ? -2 : r.id.startsWith('HALL') ? 0 : Math.abs(polyArea(r.poly)));
  const swing: 1 | -1 = area(rl) >= area(rr) ? 1 : -1;
  return {
    id: o.id ?? `door-${f.id}-${Math.round(mx)}-${Math.round(mz)}`, floor: f.id, kind: o.kind === 'double' ? 'double' : 'door',
    hinge, width, height: headFt * FT, yaw, swing, state: o.state ?? 'closed', pivots: [],
    open: o.state === 'ajar' ? 0.18 : o.state === 'open' ? 1 : 0, target: o.state === 'ajar' ? 0.18 : o.state === 'open' ? 1 : 0, plan: [a, b],
  };
}

function polyArea(p: P[]) { let s = 0; for (let i = 0; i < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[(i + 1) % p.length]; s += x0 * z1 - x1 * z0; } return s / 2; }

// -------------------------------------------------------------------- stairs

function buildStair(gb: GeoBuilder, col: GeoBuilder, f: Floor, s: Stair) {
  const L0 = f.level + (s.kind === 'curve' ? (s.base ?? 0) : (s.base ?? 0));
  if (s.kind === 'straight') {
    const n = Math.max(1, Math.round(s.rise / 0.62));
    const r = s.rise / n;
    const dx = s.to[0] - s.from[0], dz = s.to[1] - s.from[1], L = Math.hypot(dx, dz);
    const ux = dx / L, uz = dz / L, nx = -uz * s.width / 2, nz = ux * s.width / 2;
    const tread = L / n;
    for (let i = 0; i < n; i++) {
      const s0 = i * tread, s1 = (i + 1) * tread + 0.08;
      const quad: P[] = [
        [s.from[0] + ux * s0 + nx, s.from[1] + uz * s0 + nz], [s.from[0] + ux * s1 + nx, s.from[1] + uz * s1 + nz],
        [s.from[0] + ux * s1 - nx, s.from[1] + uz * s1 - nz], [s.from[0] + ux * s0 - nx, s.from[1] + uz * s0 - nz],
      ];
      gb.prism('stair-tread', 'stair-riser', quad, Math.min(L0, f.level), L0 + r * (i + 1), { bottom: false });
    }
    // ramp for walking: from the first nosing to the top
    const ra: P = [s.from[0] - ux * 0.3, s.from[1] - uz * 0.3], rb: P = [s.to[0] + ux * 0.4, s.to[1] + uz * 0.4];
    col.quad('c', v(ra[0] - nx, L0, ra[1] - nz), v(ra[0] + nx, L0, ra[1] + nz), v(rb[0] + nx, L0 + s.rise, rb[1] + nz), v(rb[0] - nx, L0 + s.rise, rb[1] - nz), 6);
    return;
  }
  if (s.kind === 'winder') {
    const r = s.rise / s.steps;
    for (let i = 0; i < s.steps; i++) {
      const a0 = s.a0 + (s.a1 - s.a0) * (i / s.steps), a1 = s.a0 + (s.a1 - s.a0) * ((i + 1) / s.steps);
      const poly: P[] = [s.corner, ...wedge(s.corner, s.r, a0, a1)];
      gb.prism('stair-tread', 'stair-riser', poly, f.level, f.level + s.base + r * (i + 1), { bottom: false });
    }
    // ramp: a fan of triangles rising with the angle
    const N = 8;
    for (let i = 0; i < N; i++) {
      const a0 = s.a0 + (s.a1 - s.a0) * (i / N), a1 = s.a0 + (s.a1 - s.a0) * ((i + 1) / N);
      const y0 = f.level + s.base + s.rise * (i / N), y1 = f.level + s.base + s.rise * ((i + 1) / N);
      const [p0, p1] = [polar(s.corner, s.r + 0.3, a0), polar(s.corner, s.r + 0.3, a1)];
      const c = s.corner;
      col.tri('c', v(c[0], (y0 + y1) / 2, c[1]), v(p1[0], y1, p1[1]), v(p0[0], y0, p0[1]));
    }
    return;
  }
  // curved stair: wedges between two radii, with a sloping soffit beneath
  const r = s.rise / s.steps;
  for (let i = 0; i < s.steps; i++) {
    const a0 = s.a0 + (s.a1 - s.a0) * (i / s.steps), a1 = s.a0 + (s.a1 - s.a0) * ((i + 1) / s.steps) + Math.sign(s.a1 - s.a0) * 1.2;
    const outer = wedge(s.center, s.rOut, a0, a1, 3), inner = wedge(s.center, s.rIn, a1, a0, 1);
    const top = L0 + r * (i + 1);
    const bottom = Math.max(f.level, top - r - 1.4);
    gb.prism('stair-tread', 'stair-riser', [...outer, ...inner], bottom, top, { bottom: true });
  }
  // ramp: a strip of quads following the nosings
  const N = s.steps * 2;
  for (let i = 0; i < N; i++) {
    const a0 = s.a0 + (s.a1 - s.a0) * (i / N), a1 = s.a0 + (s.a1 - s.a0) * ((i + 1) / N);
    const y0 = L0 + s.rise * (i / N), y1 = L0 + s.rise * ((i + 1) / N);
    const o0 = polar(s.center, s.rOut, a0), o1 = polar(s.center, s.rOut, a1), i0 = polar(s.center, s.rIn, a0), i1 = polar(s.center, s.rIn, a1);
    col.quad('c', v(i0[0], y0, i0[1]), v(o0[0], y0, o0[1]), v(o1[0], y1, o1[1]), v(i1[0], y1, i1[1]), 6);
    col.quad('c', v(o0[0], y0, o0[1]), v(i0[0], y0, i0[1]), v(i1[0], y1, i1[1]), v(o1[0], y1, o1[1]), 6);
  }
  // balustrade on the open (inner) side
  const rail: P[] = [];
  for (let i = 0; i <= 24; i++) rail.push(polar(s.center, s.rIn + 0.25, s.a0 + (s.a1 - s.a0) * (i / 24)));
  for (let i = 0; i < rail.length - 1; i++) {
    const y0 = L0 + s.rise * (i / (rail.length - 1)), y1 = L0 + s.rise * ((i + 1) / (rail.length - 1));
    gb.box('rail', rail[i], rail[i + 1], 0.22, (y0 + y1) / 2 + 2.85, (y0 + y1) / 2 + 3.1);
    gb.box('baluster', rail[i], [rail[i][0] + 0.001, rail[i][1] + 0.12], 0.12, y0 + r * 0.5, y0 + 2.9);
    col.box('c', rail[i], rail[i + 1], 0.3, (y0 + y1) / 2, (y0 + y1) / 2 + 3.1);
  }
  gb.box('newel', polar(s.center, s.rIn + 0.25, s.a0), [polar(s.center, s.rIn + 0.25, s.a0)[0] + 0.55, polar(s.center, s.rIn + 0.25, s.a0)[1]], 0.55, L0, L0 + 3.9);
}

function polar(c: P, r: number, aDeg: number): P {
  const a = (aDeg * Math.PI) / 180;
  return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
}
function wedge(c: P, r: number, a0: number, a1: number, n = 3): P[] {
  const out: P[] = [];
  for (let i = 0; i <= n; i++) out.push(polar(c, r, a0 + (a1 - a0) * (i / n)));
  return out;
}

// ------------------------------------------------------------------- railings

function buildRailing(gb: GeoBuilder, col: GeoBuilder, f: Floor, pts: P[], h: number) {
  const y = f.level + (f.rooms.find((r) => r.outdoor && pts.every((p) => pointInPolyLoose(p, r.poly)))?.floorOffset ?? 0);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    gb.box('rail', a, b, 0.3, y + h - 0.22, y + h);
    gb.box('rail', a, b, 0.22, y + 0.25, y + 0.42);
    const n = Math.max(1, Math.round(L / 0.42));
    for (let k = 1; k < n; k++) {
      const s = (L * k) / n;
      const p: P = [a[0] + ux * s, a[1] + uz * s];
      gb.box('baluster', [p[0] - ux * 0.06, p[1] - uz * 0.06], [p[0] + ux * 0.06, p[1] + uz * 0.06], 0.12, y + 0.42, y + h - 0.22);
    }
    col.box('c', a, b, 0.35, y, y + h);
  }
  for (const p of pts) gb.box('newel', [p[0] - 0.22, p[1]], [p[0] + 0.22, p[1]], 0.44, y, y + h + 0.35);
}

function pointInPolyLoose(p: P, poly: P[]) {
  return pointInPoly(p[0], p[1], poly) || poly.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1.5);
}

// ---------------------------------------------------------------------- porch

function buildAtticLadder(gb: GeoBuilder, col: GeoBuilder) {
  // The folding ladder hangs only once the trapdoor is found; it's built here
  // so the geometry exists, and gameplay shows or hides it.
  void gb; void col; void ATTIC_LADDER;
}

export function surfaceKeyOf(name: string) { return surfaceFor(name); }
