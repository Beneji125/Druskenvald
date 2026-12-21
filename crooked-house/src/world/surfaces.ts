// Surface keys: every built face belongs to one, and each gets one material.
// Rooms choose their wall, floor and ceiling surfaces here, so decor can
// change per room without touching geometry.

import type { CeilingPart, Room } from './plan';

export type SurfaceKey =
  | 'wallpaper-foyer' | 'wallpaper-parlor' | 'wallpaper-dining' | 'wallpaper-music' | 'wallpaper-gallery'
  | 'wallpaper-hall' | 'wallpaper-children' | 'wallpaper-master' | 'wallpaper-sitting' | 'wallpaper-nursery'
  | 'wallpaper-library' | 'wallpaper-trophy'
  | 'plaster' | 'plaster-kitchen' | 'tile-wall' | 'boards-wall' | 'glasshouse-wall' | 'siding'
  | 'trim' | 'jamb' | 'casing' | 'sash'
  | 'floor-boards' | 'floor-parquet' | 'floor-tile' | 'floor-stone' | 'floor-carpet' | 'floor-deck'
  | 'ceiling' | 'ceiling-boards' | 'ceiling-glass' | 'porch-ceiling' | 'roof' | 'fascia' | 'post'
  | 'slab-edge' | 'deck-edge' | 'ground'
  | 'stair-tread' | 'stair-riser' | 'rail' | 'baluster' | 'newel'
  | 'soffit' | 'iron' | 'brick' | 'clay' | 'foundation' | 'roof-turret';

const WALLS: Record<string, SurfaceKey> = {
  H2: 'wallpaper-foyer', H3: 'wallpaper-parlor', H4: 'wallpaper-gallery', H5: 'wallpaper-music', H6: 'wallpaper-dining',
  H7: 'plaster-kitchen', H8: 'glasshouse-wall', HALL1: 'wallpaper-hall',
  H9: 'wallpaper-sitting', H10: 'wallpaper-children', H11: 'tile-wall', H12: 'wallpaper-master', HALL2: 'wallpaper-hall',
  H13: 'wallpaper-nursery', H14: 'wallpaper-library', H15: 'wallpaper-trophy', HALL3: 'wallpaper-hall',
  H16: 'boards-wall', H17: 'boards-wall',
};

export function wallSurfaceForRoom(r: Room): SurfaceKey {
  return WALLS[r.id] ?? 'plaster';
}

export function floorSurface(r: Room): SurfaceKey {
  switch (r.floor) {
    case 'tile': return 'floor-tile';
    case 'parquet': return 'floor-parquet';
    case 'stone': return 'floor-stone';
    case 'carpet': return 'floor-carpet';
    case 'deck': return 'floor-deck';
    default: return 'floor-boards';
  }
}

export function ceilingSurface(_r: Room, kind?: CeilingPart['kind']): SurfaceKey {
  if (kind === 'boards') return 'ceiling-boards';
  if (kind === 'glass') return 'ceiling-glass';
  return 'ceiling';
}

export function surfaceFor(name: string): SurfaceKey { return name as SurfaceKey; }
