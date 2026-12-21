// The Crooked House, traced from maps 12.1 to 12.4 (source-assets/crooked-house/maps,
// gridded versions alongside). Feet, map frame: see plan.ts.
//
// Where the published maps disagree from one floor to the next (they're drawn,
// not surveyed), the plan keeps each room's drawn shape and lets the upper
// floors overhang a little: the house is crooked on purpose. Interpretations
// worth knowing:
//  - The foyer is 20 ft high where the second floor is open (the void over its
//    middle and the stairwell); the strip by the front door, under the
//    second floor's front wall, keeps a 10 ft ceiling, so you step in under a
//    low lintel before the hall opens up above you.
//  - The foyer stair rises from beside the hall door, curls up the east wall
//    and arrives on the second-floor landing above the parlor door.
//  - The stair to the third floor is a steep, enclosed servants' stair beside
//    the Children's Room door (as the book says), twisting at its foot and
//    arriving by the Nursery door.
//  - The balcony is covered by the library above it.

import { arc, arcOpening, type Floor, type P } from './plan';

// Turret circles fitted to the drawn walls (residual < 0.5 ft).
export const GALLERY = { cx: 24.44, cz: 72.99, r: 11.96 };
export const SITTING = { cx: 23.42, cz: 70.43, r: 13.77 };

const g = GALLERY;
const s = SITTING;

// ---------------------------------------------------------------- First floor
// From the foyer wall round the west to the parlor, with the peacock's alcove
// bulging out at the far (west) end.
export const ALCOVE = { cx: 13.1, cz: 74, rx: 4.4, rz: 3.7 };
const galleryArc: P[] = [
  ...arc(g.cx, g.cz, g.r, 40.7, 157, 5),
  ...ellipse(ALCOVE.cx, ALCOVE.cz, ALCOVE.rx, ALCOVE.rz, 82, 278, 12),
  ...arc(g.cx, g.cz, g.r, 193, 241, 5),
];

export const FIRST: Floor = {
  id: 'F1', name: 'First Floor', level: 0, height: 10,
  walls: [
    { ext: true, closed: false, t: 0.8, pts: [
      [22.5, 62.5], [22.5, 13], [23.1, 11.2], [24.9, 10.2], [27, 9.8], [54.5, 9], [55.5, 8], [55.4, 17.5],
      [84.5, 17.5], [82.8, 40.5], [82.8, 62.2], [85.2, 62.5], [85.2, 85.2], [59.5, 85.2], [59.5, 90.2],
      [33.5, 90.2], [33.5, 80.8], ...galleryArc.slice(1, -1), [18.6, 62.5], [22.5, 62.5],
    ] },
    // conservatory | parlor
    { pts: [[22.5, 39.5], [50.5, 39.5]] },
    // parlor | vestibule and hall
    { pts: [[50.5, 39.5], [50.5, 45], [55, 45.2], [55, 62.8]] },
    // conservatory | kitchen partition (plate shelf on the kitchen side)
    { pts: [[55.4, 17.5], [55.2, 20.6], [55.1, 24], [54.8, 27], [54.8, 39.5]] },
    // vestibule: conservatory door, then kitchen door
    { pts: [[50.5, 39.5], [54.8, 39.5], [59.5, 40.5]] },
    // kitchen | dining
    { pts: [[59.5, 40.5], [82.8, 40.5]] },
    // hall east (dining, music)
    { pts: [[59.5, 40.5], [59.5, 85.2]] },
    // dining | music
    { pts: [[59.5, 62.3], [82.8, 62.3]] },
    // parlor and gallery | foyer and hall
    { pts: [[22.5, 62.5], [33.5, 62.6], [55, 62.8]] },
    // foyer | gallery
    { pts: [[33.5, 62.6], [33.5, 80.8]] },
    // foyer | hall
    { pts: [[55, 62.8], [55, 90.2]] },
  ],
  openings: [
    { id: 'front-door', kind: 'double', a: [49.2, 90.2], b: [43.8, 90.2], head: 8.5, state: 'open' },
    { id: 'parlor-cons', kind: 'door', a: [28.4, 39.5], b: [31.6, 39.5] },
    { id: 'cons-kitchen', kind: 'door', a: [55.2, 20.8], b: [55.1, 24] },
    { id: 'vest-cons', kind: 'door', a: [51, 39.5], b: [54.3, 39.5] },
    { id: 'vest-kitchen', kind: 'door', a: [55.5, 39.65], b: [58.9, 40.37] },
    { id: 'parlor-hall', kind: 'door', a: [55, 54.6], b: [55, 58] },
    { id: 'dining-hall', kind: 'door', a: [59.5, 50.6], b: [59.5, 54] },
    { id: 'music-hall', kind: 'door', a: [59.5, 74.6], b: [59.5, 78] },
    { id: 'parlor-foyer', kind: 'door', a: [36.6, 62.65], b: [40.4, 62.7] },
    { id: 'gallery-foyer', kind: 'door', a: [33.5, 70.8], b: [33.5, 74.6] },
    { id: 'foyer-hall', kind: 'door', a: [55, 79.1], b: [55, 82.5] },
    // windows
    { kind: 'window', a: [22.5, 44], b: [22.5, 47.5] },
    { kind: 'window', a: [22.5, 50], b: [22.5, 53.5] },
    { kind: 'window', a: [84.02, 24], b: [83.65, 29] },
    { kind: 'window', a: [82.8, 45], b: [82.8, 49] },
    { kind: 'window', a: [82.8, 52], b: [82.8, 56] },
    { kind: 'window', a: [85.2, 69.5], b: [85.2, 73] },
    { kind: 'window', a: [58.8, 90.2], b: [55.8, 90.2] },
    // gallery: one tall narrow window at the back of the peacock's alcove
    { kind: 'window', a: [ALCOVE.cx - ALCOVE.rx, ALCOVE.cz + 1.1], b: [ALCOVE.cx - ALCOVE.rx, ALCOVE.cz - 1.1], sill: 3, head: 9 },
    // conservatory: glazed north and west walls
    { kind: 'glass', a: [22.5, 23], b: [22.5, 13.2], sill: 1.2, head: 9.6 },
    { kind: 'glass', a: [27.2, 9.8], b: [54.3, 9.05], sill: 1.2, head: 9.6 },
    { kind: 'glass', a: [55.5, 8.4], b: [55.45, 16.8], sill: 1.2, head: 9.6 },
  ],
  rooms: [
    { id: 'H2', name: 'Foyer', floor: 'tile',
      poly: [[33.5, 62.6], [55, 62.8], [55, 90.2], [33.5, 90.2]],
      ceilings: [
        { poly: [[41, 62.7], [55, 62.8], [55, 85.5], [34.5, 85.5], [34.5, 67.5], [41, 67.5]], h: 21 },
        { poly: [[33.5, 62.6], [41, 62.7], [41, 67.5], [34.5, 67.5], [34.5, 85.5], [33.5, 85.5]], h: 10 },
        { poly: [[33.5, 85.5], [55, 85.5], [55, 90.2], [33.5, 90.2]], h: 10 },
      ] },
    { id: 'H3', name: 'Parlor', floor: 'parquet',
      poly: [[22.5, 39.5], [50.5, 39.5], [50.5, 45], [55, 45.2], [55, 62.8], [33.5, 62.6], [22.5, 62.5]] },
    { id: 'H4', name: 'Gallery', floor: 'boards',
      poly: [[33.5, 62.6], [33.5, 80.8], ...galleryArc.slice(1, -1), [18.6, 62.5], [22.5, 62.5]] },
    { id: 'H5', name: 'Music Room', floor: 'boards',
      poly: [[59.5, 62.3], [82.8, 62.3], [85.2, 62.5], [85.2, 85.2], [59.5, 85.2]] },
    { id: 'H6', name: 'Dining Room', floor: 'parquet',
      poly: [[59.5, 40.5], [82.8, 40.5], [82.8, 62.3], [59.5, 62.3]] },
    { id: 'H7', name: 'Kitchen', floor: 'stone',
      poly: [[55.4, 17.5], [84.5, 17.5], [82.8, 40.5], [59.5, 40.5], [54.8, 39.5], [54.8, 27], [55.1, 24]] },
    { id: 'H8', name: 'Conservatory', floor: 'tile',
      poly: [[22.5, 39.5], [22.5, 13], [24.9, 10.2], [27, 9.8], [54.5, 9], [55.5, 8], [55.4, 17.5], [55.1, 24], [54.8, 27], [54.8, 39.5]],
      ceilings: [
        { poly: [[22.5, 23], [55.1, 23], [54.8, 39.5], [22.5, 39.5]], h: 10 },
      ] },
    { id: 'HALL1', name: 'Hall', floor: 'boards',
      poly: [[50.5, 39.5], [54.8, 39.5], [59.5, 40.5], [59.5, 90.2], [55, 90.2], [55, 45.2], [50.5, 45]] },
    { id: 'H1', name: 'Porch', outdoor: true, floor: 'deck', floorOffset: -0.35, noCeiling: true,
      poly: [
        [12.5, 80], [14, 96.5], [43.5, 96.5], [51.5, 96.5], [78.5, 95.5], [80.5, 92], [85, 90.5], [90.5, 89.5],
        [90.5, 57.5], [85.2, 57.5], [85.2, 85.2], [59.5, 85.2], [59.5, 90.2], [33.5, 90.2], [33.5, 80.8],
        ...arc(g.cx, g.cz, g.r, 40.7, 157, 5).slice(1), [12.5, 78.6],
      ] },
  ],
  railings: [
    { pts: [[12.5, 80], [14, 96.5], [43.5, 96.5]] },
    { pts: [[51.5, 96.5], [78.5, 95.5], [80.5, 92], [85, 90.5], [90.5, 89.5], [90.5, 57.5], [85.2, 57.5]] },
  ],
  stairs: [
    // the foyer's twisting stair: from beside the hall door, up the east wall, onto the landing
    { kind: 'curve', center: [45.6, 71.6], rIn: 4.4, rOut: 9.2, a0: 22, a1: -126, rise: 11, steps: 17 },
    // porch steps down to the path
    { kind: 'straight', from: [47.5, 99.6], to: [47.5, 96.6], width: 8, rise: 1.65, base: -2 },
  ],
};

// --------------------------------------------------------------- Second floor
const sittingArc = arc(s.cx, s.cz, s.r, 36.5, 268.3, 5);     // from the void's west edge round to the west hall

export const SECOND: Floor = {
  id: 'F2', name: 'Second Floor', level: 11, height: 10,
  walls: [
    { ext: true, t: 0.8, pts: [
      [22.8, 23], [55, 23], [55, 22.5], [83, 22.5], [83, 40], [83, 62.3],
    ] },
    // master bedroom's south wall onto the balcony, then the void's east wall, then the front
    { ext: true, t: 0.8, pts: [[83, 62.3], [55, 62.3]] },
    { ext: true, t: 0.8, pts: [[55, 62.3], [55, 85.5]] },
    { ext: true, t: 0.8, base: -1, pts: [[55, 85.5], [34.5, 85.5], [34.5, 78.6]] },
    // the sitting room's wall onto the void (portraits on the void side)
    { base: -1, pts: [[34.5, 78.6], [34.5, 67.5]] },
    { ext: true, t: 0.8, pts: [...sittingArc, [22.8, 38.3], [22.8, 23]] },
    // children's room | hall
    { pts: [[22.8, 38.3], [55, 38.3]] },
    // children's room | bathroom
    { pts: [[55, 23], [55, 38.3]] },
    // bathroom | hall and master bedroom
    { pts: [[55, 38.3], [70.5, 39.6], [83, 40]] },
    // master bedroom's north side: around the servants' stair, the hall, the wardrobe bay
    { pts: [[29, 43.8], [29, 58], [33, 62.3], [55, 62.3]] },
    { pts: [[29, 48.5], [41.5, 48.5], [41.5, 44.3], [58.5, 44.3], [69.5, 43.5], [70.5, 39.6]] },
    // the servants' stair is boxed in: you see it only through its doorway
    { pts: [[29, 43.8], [38, 43.8]] },
  ],
  openings: [
    { id: 'children-hall', kind: 'door', a: [44.6, 38.3], b: [48, 38.3], state: 'ajar' },
    { id: 'bath-hall', kind: 'door', a: [63.4, 38.99], b: [66.8, 39.27] },
    { id: 'master-hall', kind: 'door', a: [55.1, 44.3], b: [58.4, 44.3] },
    { id: 'balcony', kind: 'double', a: [61.5, 62.3], b: [69.8, 62.3], head: 8, state: 'locked' },
    { kind: 'window', a: [55.8, 62.3], b: [60.2, 62.3] },
    { kind: 'window', a: [71.2, 62.3], b: [75.6, 62.3] },
    { kind: 'window', a: [34.2, 23], b: [38.2, 23], sill: 3, head: 8 },     // between the little beds
    { kind: 'window', a: [83, 27.5], b: [83, 30.5], sill: 4, head: 7.5 },   // bathroom, small
    // high over the front door, lighting the foyer's void when the sky flashes
    { kind: 'window', a: [47.6, 85.5], b: [42.4, 85.5], sill: 2.8, head: 9.2, out: [45, 92] },
    { kind: 'window', ...pair(arcOpening(s.cx, s.cz, s.r, 254, 3)) },
    { kind: 'window', ...pair(arcOpening(s.cx, s.cz, s.r, 214, 3)) },
    { kind: 'window', ...pair(arcOpening(s.cx, s.cz, s.r, 177, 3)) },
  ],
  rooms: [
    { id: 'H10', name: "Children's Room", floor: 'boards', poly: [[22.8, 23], [55, 23], [55, 38.3], [22.8, 38.3]] },
    { id: 'H11', name: 'Bathroom', floor: 'tile', poly: [[55, 22.5], [83, 22.5], [83, 40], [70.5, 39.6], [55, 38.3]] },
    { id: 'H12', name: 'Master Bedroom', floor: 'boards',
      poly: [[29, 48.5], [41.5, 48.5], [41.5, 44.3], [58.5, 44.3], [69.5, 43.5], [70.5, 39.6], [83, 40], [83, 62.3], [33, 62.3], [29, 58]] },
    { id: 'HALL2', name: 'Upper Hall', floor: 'carpet',
      poly: [[22.8, 38.3], [55, 38.3], [70.5, 39.6], [69.5, 43.5], [58.5, 44.3], [41.5, 44.3], [41.5, 48.5], [29, 48.5], [29, 57.8], [23.4, 56.66]],
      // open above the servants' stair (the third floor's stairwell)
      ceilings: [{ poly: [[22.8, 38.3], [55, 38.3], [70.5, 39.6], [69.5, 43.5], [58.5, 44.3], [41.5, 44.3], [41.5, 48.5], [29, 48.5], [29, 57.8], [23.4, 56.66]], h: 10,
        holes: [[[29.6, 43.9], [38, 43.9], [38, 48.3], [29.6, 48.3]]] }] },
    { id: 'H9', name: 'Sitting Room', floor: 'carpet',
      poly: [...arc(s.cx, s.cz, s.r, -91.7, -66, 5), [33, 62.3], [41, 62.4], [41, 67.5], [34.5, 67.5], [34.5, 78.6], ...arc(s.cx, s.cz, s.r, 36.5, 268.3, 5).slice(1)] },
    { id: 'BALCONY', name: 'Balcony', outdoor: true, floor: 'deck', noCeiling: true,
      poly: [[55, 62.3], [83, 62.3], [83, 85.5], [55, 85.5]] },
  ],
  railings: [
    { pts: [[34.5, 67.5], [41, 67.5]], h: 3.2 },                 // the cracked railing over the foyer
    { pts: [[55, 85.5], [83, 85.5], [83, 62.3]], h: 3.2 },       // balcony edge
  ],
  stairs: [
    // servants' stair to the third floor: in at the hall, a turn, then steeply west
    { kind: 'winder', corner: [38, 43.8], r: 4.3, a0: 0, a1: 90, rise: 2.1, base: 0, steps: 3 },
    { kind: 'straight', from: [38, 45.95], to: [29.6, 45.95], width: 4.3, rise: 8.9, base: 2.1 },
  ],
};

// ---------------------------------------------------------------- Third floor
export const THIRD: Floor = {
  id: 'F3', name: 'Third Floor', level: 22, height: 10,
  walls: [
    { ext: true, closed: true, t: 0.8, pts: [
      [22.5, 26], [48, 26], [48, 23], [79, 23], [79, 59.4], [81, 59.5], [81, 79], [69, 79], [69, 82.5],
      [46, 82.5], [46, 79], [28.5, 79], [28.5, 59.5], [22.5, 59.3],
    ] },
    // nursery | stair hall
    { pts: [[22.5, 43.3], [48, 43.3]] },
    // nursery | trophy room, and the trophy room's junk bay
    { pts: [[48, 26], [48, 44], [41.5, 44], [41.5, 53.5], [79, 53.5]] },
    // hall | library
    { pts: [[28.5, 59.5], [79, 59.4]] },
  ],
  openings: [
    { id: 'nursery-hall', kind: 'door', a: [23.6, 43.3], b: [27, 43.3] },
    { id: 'trophy-hall', kind: 'door', a: [62.3, 53.5], b: [65.7, 53.5] },
    { id: 'library-hall', kind: 'door', a: [44.6, 59.48], b: [48, 59.47] },
    { kind: 'window', a: [22.5, 33], b: [22.5, 37], sill: 3 },       // nursery
    { kind: 'window', a: [79, 30], b: [79, 34] },                     // trophy room
    { kind: 'window', a: [79, 40], b: [79, 44] },
    { kind: 'window', a: [81, 66.5], b: [81, 71] },                   // library
    { kind: 'window', a: [46.6, 82.5], b: [51.2, 82.5] },             // library bay
    { kind: 'window', a: [56.8, 82.5], b: [61.4, 82.5] },
  ],
  rooms: [
    { id: 'H13', name: 'Nursery', floor: 'boards', poly: [[22.5, 26], [48, 26], [48, 43.3], [22.5, 43.3]] },
    { id: 'H15', name: 'Trophy Room', floor: 'boards',
      poly: [[48, 23], [79, 23], [79, 53.5], [41.5, 53.5], [41.5, 44], [48, 44]] },
    { id: 'HALL3', name: 'Third-Floor Hall', floor: 'carpet',
      poly: [[22.5, 43.3], [48, 43.3], [48, 44], [41.5, 44], [41.5, 53.5], [79, 53.5], [79, 59.4], [28.5, 59.5], [22.5, 59.3]],
      holes: [[[29.6, 43.9], [38, 43.9], [38, 48.3], [29.6, 48.3]]] },
    { id: 'H14', name: 'Library', floor: 'boards',
      poly: [[28.5, 59.5], [79, 59.4], [81, 59.5], [81, 79], [69, 79], [69, 82.5], [46, 82.5], [46, 79], [28.5, 79]] },
  ],
  railings: [
    { pts: [[29.6, 48.3], [38, 48.3], [38, 43.9]], h: 3 },   // round the stairwell; you step off at its west end
  ],
};

// ---------------------------------------------------------------------- Attic
export const ATTIC: Floor = {
  // walls stop at 8.5 ft so they stay under the hip roof (exterior.ts)
  id: 'AT', name: 'Attic', level: 33, height: 7.5,
  walls: [
    { ext: true, closed: true, t: 0.7, pts: [
      [44, 33.5], [64.5, 33.5], [64.5, 44.5], [70.5, 44.5], [69.5, 76], [43.5, 76], [42.5, 44.5], [44, 44.5],
    ] },
    { pts: [[44, 44.5], [64.5, 44.5]] },
  ],
  openings: [
    { id: 'barrier-door', kind: 'door', a: [45.3, 44.5], b: [48.5, 44.5], head: 6, state: 'locked', note: 'the warded door' },
    // high in the wall, behind the gable's round window (exterior.ts)
    { id: 'round-window', kind: 'window', a: [55.6, 76], b: [58.6, 76], sill: 5.4, head: 8.4 },
  ],
  rooms: [
    { id: 'H16', name: 'Secret Landing', floor: 'boards', poly: [[44, 33.5], [64.5, 33.5], [64.5, 44.5], [44, 44.5]],
      holes: [[[49, 40], [52.5, 40], [52.5, 43.6], [49, 43.6]]], ceilings: [{ poly: [[44, 33.5], [64.5, 33.5], [64.5, 44.5], [44, 44.5]], h: 7, kind: 'boards' }] },
    { id: 'H17', name: 'Cauldron Room', floor: 'boards', poly: [[42.5, 44.5], [70.5, 44.5], [69.5, 76], [43.5, 76]],
      ceilings: [{ poly: [[42.5, 44.5], [70.5, 44.5], [69.5, 76], [43.5, 76]], h: 8.5, kind: 'boards' }] },
  ],
};

export const FLOORS: Floor[] = [FIRST, SECOND, THIRD, ATTIC];

// The ladder from the Trophy Room's ceiling to the Secret Landing.
export const ATTIC_LADDER = { foot: [50.75, 44.6] as P, top: [50.75, 41.2] as P, width: 2.2 };

function pair(p: [P, P]): { a: P; b: P } {
  return { a: p[0], b: p[1] };
}

function ellipse(cx: number, cz: number, rx: number, rz: number, a0: number, a1: number, n: number): P[] {
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + (a1 - a0) * (i / n)) * Math.PI) / 180;
    out.push([cx + rx * Math.cos(a), cz + rz * Math.sin(a)]);
  }
  return out;
}
