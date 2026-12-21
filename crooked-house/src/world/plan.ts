// Floor-plan data model. Everything here is in FEET, in the map's own
// frame: x to the east (right on the maps), z to the south (down on the
// maps), origin at the top-left corner of the 105 x 120 ft map canvas
// (21 x 24 squares of 5 ft; 83.33 px per square on the 1750 x 2000 maps in
// source-assets/crooked-house/maps). Heights are feet above the first floor.
//
// The builder (build.ts) turns this into geometry in metres and then runs
// every vertex through the house's warp (warp.ts), so the plan stays
// "straight" and readable while the house itself is crooked.

export type P = [number, number];

export type OpeningKind =
  | 'door'      // single leaf
  | 'double'    // pair of leaves
  | 'arch'      // open doorway, no leaf
  | 'window'
  | 'glass';    // glazed wall panel (conservatory)

export interface Opening {
  id?: string;
  kind: OpeningKind;
  a: P;            // jamb points on the wall's centreline
  b: P;
  sill?: number;   // above this floor (windows)
  head?: number;   // top of the opening above this floor
  state?: 'open' | 'ajar' | 'closed' | 'locked' | 'stuck';
  out?: P;         // a point known to be outdoors, for windows with no room on either side
  note?: string;
}

export interface Wall {
  pts: P[];
  t?: number;        // thickness (ft)
  h?: number;        // height above this floor (defaults to floor height + slab)
  base?: number;     // bottom, relative to this floor (e.g. -1 for a wall on a beam over a void)
  ext?: boolean;     // outside face is exterior siding
  closed?: boolean;
}

export interface CeilingPart {
  poly: P[];
  holes?: P[][];
  h: number;          // height above this floor
  kind?: 'plaster' | 'glass' | 'boards';
}

export interface Room {
  id: string;         // book key where there is one (H1..H17)
  name: string;
  poly: P[];
  holes?: P[][];      // stairwells, trapdoors
  outdoor?: boolean;
  floorOffset?: number;     // e.g. porch deck sits a little below the sill
  ceilings?: CeilingPart[]; // default: whole poly at floor height
  noCeiling?: boolean;
  floor?: 'boards' | 'tile' | 'parquet' | 'stone' | 'deck' | 'carpet';
}

export interface Railing { pts: P[]; h?: number }

export interface StairFlight {
  // A run of steps from `from` (bottom nosing line centre) to `to` (top),
  // `width` wide, rising `rise` feet from this floor.
  kind: 'straight';
  from: P; to: P; width: number; rise: number; base?: number;
}
export interface StairCurve {
  // Steps following an arc (the foyer's twisting stair).
  kind: 'curve';
  center: P; rIn: number; rOut: number; a0: number; a1: number; // degrees
  rise: number; base?: number; steps: number;
}
export interface StairWinder {
  // A pie-shaped quarter turn around a corner point.
  kind: 'winder';
  corner: P; r: number; a0: number; a1: number; rise: number; base: number; steps: number;
}
export type Stair = StairFlight | StairCurve | StairWinder;

export interface Floor {
  id: 'F1' | 'F2' | 'F3' | 'AT';
  name: string;
  level: number;      // floor surface height (ft above first floor)
  height: number;     // standard ceiling height
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  railings?: Railing[];
  stairs?: Stair[];
}

export const FT = 0.3048;            // metres per foot
export const SLAB = 1;               // floor thickness between storeys (ft)

// Points along a circle, angles in degrees measured from +x toward +z.
export function arc(cx: number, cz: number, r: number, a0: number, a1: number, step = 6): P[] {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / step));
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + (a1 - a0) * (i / n)) * Math.PI) / 180;
    out.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
  }
  return out;
}

export function arcPt(cx: number, cz: number, r: number, a: number): P {
  const t = (a * Math.PI) / 180;
  return [cx + r * Math.cos(t), cz + r * Math.sin(t)];
}

// A window or door centred at angle `a` on a circular wall, `w` feet wide.
export function arcOpening(cx: number, cz: number, r: number, a: number, w: number): [P, P] {
  const half = ((w / 2) / r) * (180 / Math.PI);
  return [arcPt(cx, cz, r, a - half), arcPt(cx, cz, r, a + half)];
}
