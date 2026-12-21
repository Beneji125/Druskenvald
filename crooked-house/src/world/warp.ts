// The house's crookedness: one smooth, continuous distortion applied to every
// vertex of the building after it has been built straight. Because it's a
// single field, walls, floors, frames and stairs that meet in the plan still
// meet after warping: nothing cracks open, it just leans.
//
// Authored, not random: each term below is a deliberate gesture.
//  - The whole house settles toward the north-east and leans more the higher
//    you go (the exterior painting's lurch).
//  - The upper storeys twist a little about the stair core, so rooms that
//    stack in plan sit askew to each other.
//  - Each floor sags and heaves in long, slow waves: footing is never level,
//    worst upstairs, gentlest in the foyer.
//  - Tall walls bow, so the 20 ft foyer feels like it's leaning in over you.
//
// Plan coordinates are feet (x east, z south, y up). The amounts are kept
// subtle enough that nothing reads as broken; strength scales them all
// (0 gives a straight house, useful for debugging).

import type { P } from './plan';

export const WARP = {
  strength: 1,
  center: [52, 55] as P,     // the house's middle, about the foyer stair
};

export interface V3 { x: number; y: number; z: number }

const DEG = Math.PI / 180;

export function warpPoint(x: number, y: number, z: number, out: V3): V3 {
  const k = WARP.strength;
  if (k === 0) { out.x = x; out.y = y; out.z = z; return out; }
  const [cx, cz] = WARP.center;
  const h = Math.max(0, y);

  // 1. Twist about the core: ~0.9 degrees per storey, unevenly.
  const twist = k * DEG * (0.08 * h + 0.35 * Math.sin(h * 0.11 + 0.6));
  const dx0 = x - cx, dz0 = z - cz;
  const c = Math.cos(twist), s = Math.sin(twist);
  let wx = cx + dx0 * c - dz0 * s;
  let wz = cz + dx0 * s + dz0 * c;

  // 2. Lean: north-east, growing with height, with a slight S-curve; above
  //    the second floor it gathers pace, so the roofs and the turret's hat
  //    lurch like the painting's.
  const high = Math.pow(Math.max(0, h - 22), 1.35);
  wx += k * (0.016 * h + 0.18 * Math.sin(h * 0.09) + 0.03 * high);
  wz -= k * (0.010 * h + 0.12 * Math.sin(h * 0.07 + 1.3) + 0.012 * high);
  // the turret leans out on its own, away from the house
  const tx = x - 23.4, tz = z - 70.4;
  if (tx * tx + tz * tz < 300) { const t = Math.max(0, 1 - Math.hypot(tx, tz) / 17.3); wx -= k * 0.05 * high * t; wz += k * 0.02 * high * t; }

  // 3. Bowed walls: horizontal bulge that varies with height and position.
  const bow = Math.sin((h / 21) * Math.PI) ;            // strongest mid-height of the tall foyer
  wx += k * 0.10 * bow * Math.sin(z * 0.13 + 0.4);
  wz += k * 0.10 * bow * Math.sin(x * 0.11 + 2.1);

  // 4. Sagging, heaving floors. Long waves (30 to 60 ft) so a room has one
  //    or two lows, not ripples. Upstairs is worse.
  const storey = h / 11;
  const amp = k * (0.16 + 0.07 * storey);
  let dy = amp * (Math.sin(x * 0.105 + 0.3 + storey * 1.7) * 0.55
                + Math.sin(z * 0.085 + 1.9 - storey * 0.9) * 0.45
                + Math.sin((x + z) * 0.16 + storey * 2.3) * 0.25);
  // the foyer is the house's showpiece: steadier underfoot
  const fx = (x - 44) / 14, fz = (z - 76) / 16;
  dy *= 0.55 + 0.45 * Math.min(1, fx * fx + fz * fz);
  // the whole house settles a little toward the north-east corner
  dy -= k * 0.010 * ((x - cx) - (z - cz)) * 0.5;

  out.x = wx; out.y = y + dy; out.z = wz;
  return out;
}

const tmp: V3 = { x: 0, y: 0, z: 0 };
// Height of the warped surface of a floor at plan point (x, z): used to place
// loose objects so they sit on the crooked boards.
export function warpedY(x: number, y: number, z: number): number {
  return warpPoint(x, y, z, tmp).y;
}
