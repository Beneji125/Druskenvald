// Low-level mesh accumulation. Shapes are emitted in PLAN space (feet; x east,
// z south, y up), subdivided so the warp can bend them, then warped and
// converted to world metres as each vertex is written. Each vertex also keeps
// its unwarped position (attribute `planPos`, metres) so materials can lay
// boards and wallpaper out square to the room even though the room isn't.

import * as THREE from 'three/webgpu';
import { FT } from './plan';
import { warpPoint, WARP, type V3 } from './warp';

export const CENTER = WARP.center;          // plan point that becomes world (0, 0)
const tmp: V3 = { x: 0, y: 0, z: 0 };

export function toWorld(x: number, y: number, z: number, target = new THREE.Vector3(), warped = true): THREE.Vector3 {
  if (warped) warpPoint(x, y, z, tmp); else { tmp.x = x; tmp.y = y; tmp.z = z; }
  return target.set((tmp.x - CENTER[0]) * FT, tmp.y * FT, (tmp.z - CENTER[1]) * FT);
}

export interface V { x: number; y: number; z: number }
const v = (x: number, y: number, z: number): V => ({ x, y, z });

class Bucket {
  pos: number[] = [];
  plan: number[] = [];
  idx: number[] = [];
  push(p: V): number {
    warpPoint(p.x, p.y, p.z, tmp);
    this.pos.push((tmp.x - CENTER[0]) * FT, tmp.y * FT, (tmp.z - CENTER[1]) * FT);
    this.plan.push((p.x - CENTER[0]) * FT, p.y * FT, (p.z - CENTER[1]) * FT);
    return this.pos.length / 3 - 1;
  }
}

export class GeoBuilder {
  buckets = new Map<string, Bucket>();
  maxEdge = 2.2;   // ft: subdivision so the warp reads as curvature, not facets
  // When set, polygons get their height per vertex from this (added to y):
  // sloped roofs and ground built from a flat outline.
  heightFn: ((x: number, z: number) => number) | null = null;

  bucket(key: string): Bucket {
    let b = this.buckets.get(key);
    if (!b) { b = new Bucket(); this.buckets.set(key, b); }
    return b;
  }

  // Quad p00 -> p10 -> p11 -> p01 (counter-clockwise seen from the front).
  quad(key: string, p00: V, p10: V, p11: V, p01: V, maxEdge = this.maxEdge) {
    const lu = Math.max(dist(p00, p10), dist(p01, p11));
    const lv = Math.max(dist(p00, p01), dist(p10, p11));
    const nu = Math.max(1, Math.ceil(lu / maxEdge));
    const nv = Math.max(1, Math.ceil(lv / maxEdge));
    const b = this.bucket(key);
    const base = b.pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      const tv = j / nv;
      for (let i = 0; i <= nu; i++) {
        const tu = i / nu;
        const a = lerpV(p00, p10, tu), c = lerpV(p01, p11, tu);
        b.push(lerpV(a, c, tv));
      }
    }
    const row = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const i0 = base + j * row + i, i1 = i0 + 1, i2 = i0 + row + 1, i3 = i0 + row;
      b.idx.push(i0, i1, i2, i0, i2, i3);
    }
  }

  // A triangle, subdivided uniformly.
  tri(key: string, a: V, b2: V, c: V, maxEdge = this.maxEdge) {
    const n = Math.max(1, Math.ceil(Math.max(dist(a, b2), dist(b2, c), dist(c, a)) / maxEdge));
    const b = this.bucket(key);
    const rows: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const r: number[] = [];
      for (let j = 0; j <= n - i; j++) {
        const u = i / n, w = j / n;
        const px = a.x + (b2.x - a.x) * u + (c.x - a.x) * w, pz = a.z + (b2.z - a.z) * u + (c.z - a.z) * w;
        const py = a.y + (b2.y - a.y) * u + (c.y - a.y) * w + (this.heightFn ? this.heightFn(px, pz) : 0);
        r.push(b.push(v(px, py, pz)));
      }
      rows.push(r);
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
      b.idx.push(rows[i][j], rows[i + 1][j], rows[i][j + 1]);
      if (j < n - i - 1) b.idx.push(rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]);
    }
  }

  // Horizontal polygon (with holes) at height y. up=true faces +y.
  polygon(key: string, outer: [number, number][], holes: [number, number][][], y: number, up: boolean, maxEdge = this.maxEdge) {
    const contour = ensureWinding(outer, false).map(([x, z]) => new THREE.Vector2(x, z));
    const hs = holes.map((h) => ensureWinding(h, true).map(([x, z]) => new THREE.Vector2(x, z)));
    const faces = THREE.ShapeUtils.triangulateShape(contour, hs);
    const all = [...contour, ...hs.flat()];
    for (const f of faces) {
      const [p, q, r] = f.map((i) => v(all[i].x, y, all[i].y));
      // triangulateShape returns triangles that face -y in our x/z frame when the contour is CW; normalise
      const cross = (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
      const facesUp = cross < 0;   // x east, z south: negative cross = counter-clockwise seen from above
      if (facesUp === up) this.tri(key, p, q, r, maxEdge); else this.tri(key, p, r, q, maxEdge);
    }
  }

  // A flat polygon (with holes) in any plane: 2D points (u, v) mapped to
  // origin + u*U + v*V. Faces the side U x V points to.
  planar(key: string, outer: [number, number][], holes: [number, number][][], origin: V, U: V, V2: V, maxEdge = this.maxEdge) {
    const contour = ensureWinding(outer, true).map(([x, y]) => new THREE.Vector2(x, y));
    const hs = holes.map((h) => ensureWinding(h, false).map(([x, y]) => new THREE.Vector2(x, y)));
    const faces = THREE.ShapeUtils.triangulateShape(contour, hs);
    const all = [...contour, ...hs.flat()];
    const to = (p: THREE.Vector2): V => v(origin.x + U.x * p.x + V2.x * p.y, origin.y + U.y * p.x + V2.y * p.y, origin.z + U.z * p.x + V2.z * p.y);
    for (const f of faces) {
      const [p, q, r] = f.map((i) => all[i]);
      // keep counter-clockwise in (u, v) so the face points along U x V
      const cross = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
      if (cross > 0) this.tri(key, to(p), to(q), to(r), maxEdge); else this.tri(key, to(p), to(r), to(q), maxEdge);
    }
  }

  // Vertical extrusion of a closed plan polygon between y0 and y1.
  prism(topKey: string, sideKey: string, poly: [number, number][], y0: number, y1: number, opts: { top?: boolean; bottom?: boolean; maxEdge?: number } = {}) {
    const pts = ensureWinding(poly, false);
    const me = opts.maxEdge ?? this.maxEdge;
    if (opts.top !== false) this.polygon(topKey, pts, [], y1, true, me);
    if (opts.bottom !== false) this.polygon(topKey, pts, [], y0, false, me);
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
      this.quad(sideKey, v(ax, y0, az), v(bx, y0, bz), v(bx, y1, bz), v(ax, y1, az), me);
    }
  }

  // Axis-free box: centre-line from a to b in plan, thickness t, y0..y1.
  box(key: string, a: [number, number], b: [number, number], t: number, y0: number, y1: number, faces = { top: true, bottom: true, ends: true }, sideKeys?: [string, string]) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const L = Math.hypot(dx, dz) || 1e-6;
    const nx = -dz / L * (t / 2), nz = dx / L * (t / 2);
    const l0 = v(a[0] + nx, 0, a[1] + nz), l1 = v(b[0] + nx, 0, b[1] + nz);
    const r0 = v(a[0] - nx, 0, a[1] - nz), r1 = v(b[0] - nx, 0, b[1] - nz);
    const at = (p: V, y: number) => v(p.x, y, p.z);
    const [kl, kr] = sideKeys ?? [key, key];
    // (windings checked by hand: u x v must point out of the box)
    this.quad(kl, at(l0, y0), at(l1, y0), at(l1, y1), at(l0, y1));   // left side faces +n
    this.quad(kr, at(r1, y0), at(r0, y0), at(r0, y1), at(r1, y1));   // right side faces -n
    if (faces.top) this.quad(key, at(l0, y1), at(l1, y1), at(r1, y1), at(r0, y1));
    if (faces.bottom) this.quad(key, at(r0, y0), at(r1, y0), at(l1, y0), at(l0, y0));
    if (faces.ends) {
      this.quad(key, at(r0, y0), at(l0, y0), at(l0, y1), at(r0, y1));   // faces back along a->b
      this.quad(key, at(l1, y0), at(r1, y0), at(r1, y1), at(l1, y1));   // faces forward
    }
  }

  toGeometries(): Map<string, THREE.BufferGeometry> {
    const out = new Map<string, THREE.BufferGeometry>();
    for (const [k, b] of this.buckets) {
      if (!b.idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('planPos', new THREE.Float32BufferAttribute(b.plan, 3));
      g.setIndex(b.idx);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      out.set(k, g);
    }
    return out;
  }
}

export function dist(a: V, b: V) { return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); }
export function lerpV(a: V, b: V, t: number): V { return v(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t); }
export { v };

export function signedArea(p: [number, number][]) {
  let s = 0;
  for (let i = 0; i < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[(i + 1) % p.length]; s += x0 * z1 - x1 * z0; }
  return s / 2;
}
// clockwise=false -> counter-clockwise seen from above (x east, z south means negative signed area)
export function ensureWinding(p: [number, number][], clockwise: boolean): [number, number][] {
  const a = signedArea(p);
  const isCW = a > 0;       // with z pointing south, positive area is clockwise seen from above
  return isCW === clockwise ? p.slice() : p.slice().reverse();
}

export function pointInPoly(x: number, z: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
