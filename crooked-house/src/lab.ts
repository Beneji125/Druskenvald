// Material lab (?scene=lab): every surface material on a swatch, side by
// side, under a warm raking light like the lantern's and a cold one like
// lightning's, for judging them without the house in the way.
//   ?scene=lab&set=walls | floors | wood

import * as THREE from 'three/webgpu';
import { GeoBuilder, v } from './world/geo';
import { WARP } from './world/warp';
import { makeSurfaceMaterial } from './materials/library';
import type { SurfaceKey } from './world/surfaces';

export const LAB_SETS: Record<string, SurfaceKey[]> = {
  walls: ['wallpaper-foyer', 'wallpaper-parlor', 'wallpaper-gallery', 'wallpaper-music', 'wallpaper-dining', 'wallpaper-hall',
    'wallpaper-children', 'wallpaper-master', 'wallpaper-sitting', 'wallpaper-nursery', 'wallpaper-library', 'wallpaper-trophy'],
  floors: ['floor-boards', 'floor-parquet', 'floor-tile', 'floor-stone', 'floor-carpet', 'floor-deck', 'ceiling', 'ceiling-boards', 'ground', 'roof', 'stair-tread', 'porch-ceiling'],
  wood: ['siding', 'plaster', 'plaster-kitchen', 'glasshouse-wall', 'tile-wall', 'boards-wall', 'trim', 'stair-riser', 'slab-edge', 'post', 'casing', 'deck-edge'],
};

export function buildLab(scene: THREE.Scene, set: string) {
  const keys = LAB_SETS[set] ?? LAB_SETS.walls;
  const was = WARP.strength;
  WARP.strength = 0;
  const cols = 6;
  const W = 5.2, H = 7.5, gap = 0.6; // feet
  keys.forEach((key, i) => {
    const gb = new GeoBuilder();
    const c = i % cols, r = Math.floor(i / cols);
    // a plan offset per swatch so each samples a different patch of its pattern
    const x0 = WARP.center[0] + (c - cols / 2) * (W + gap), y0 = (1 - r) * (H + gap) + 0.5;
    const z = WARP.center[1];
    if (set === 'floors') {
      // floors lie flat, seen from above at an angle
      gb.quad(key, v(x0, 0, z + (r * (W + gap))), v(x0 + W, 0, z + (r * (W + gap))), v(x0 + W, 0, z + (r * (W + gap)) - W), v(x0, 0, z + (r * (W + gap)) - W), 1);
    } else {
      gb.quad(key, v(x0, y0, z), v(x0 + W, y0, z), v(x0 + W, y0 + H, z), v(x0, y0 + H, z), 1);
    }
    const geo = gb.toGeometries().get(key)!;
    const mesh = new THREE.Mesh(geo, makeSurfaceMaterial(key));
    mesh.receiveShadow = true;
    mesh.name = key;
    scene.add(mesh);
  });
  WARP.strength = was;

  const warm = new THREE.PointLight(0xff9a4a, 22, 0, 2);
  warm.position.set(-2.5, 2.2, 1.6);
  const warm2 = new THREE.PointLight(0xff9a4a, 22, 0, 2);
  warm2.position.set(3.2, 1.0, 1.6);
  const cold = new THREE.DirectionalLight(0xc8dcff, 0.6);
  cold.position.set(6, 4, 5);
  scene.add(warm, warm2, cold, new THREE.HemisphereLight(0x303848, 0x100c08, 0.25));
  scene.background = new THREE.Color(0x070708);
  return { view: set === 'floors' ? { pos: new THREE.Vector3(0, 6.2, 3.2), look: new THREE.Vector3(0, 0, -1.9) } : { pos: new THREE.Vector3(0, 2.2, 5.6), look: new THREE.Vector3(0, 2.2, 0) } };
}
