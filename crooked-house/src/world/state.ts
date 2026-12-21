// Live controls on the house as a whole, shared by every material.
//  crooked: 0 = the straight house as built, 1 = the Crooked House. Vertices
//           carry both shapes (position = warped, planPos = straight), so the
//           house can twist in front of you on the approach.
//  ruin:    0 = kept up (the Jenkins' work), 1 = decades of decay. Fades in
//           the rot, peeling, missing slates, and puts the windows' lights out.

import { uniform } from 'three/tsl';

type U = ReturnType<typeof uniform> & { value: number };

export const HOUSE = {
  crooked: uniform(1) as U,
  ruin: uniform(1) as U,
};
