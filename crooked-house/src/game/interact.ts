// What you can look at closely. Things register a mesh and what happens when
// you examine them; looking at one within reach shows a faint dot, and E (or
// a click) examines it.

import * as THREE from 'three/webgpu';

export interface Examinable {
  object: THREE.Object3D;
  reach?: number;                   // metres
  examine(): void;
  enabled?: () => boolean;
}

export function createInteraction() {
  const items: Examinable[] = [];
  const rc = new THREE.Raycaster();
  let focused: Examinable | null = null;
  return {
    add(e: Examinable) { items.push(e); return e; },
    remove(e: Examinable) { const i = items.indexOf(e); if (i >= 0) items.splice(i, 1); },
    // what you're looking at, if it's close enough (call each frame)
    update(camera: THREE.Camera, blocked: (o: THREE.Vector3, d: THREE.Vector3, dist: number) => boolean): Examinable | null {
      const o = camera.getWorldPosition(new THREE.Vector3());
      const d = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
      rc.set(o, d); rc.far = 3;
      const live = items.filter((e) => !e.enabled || e.enabled());
      const hits = rc.intersectObjects(live.map((e) => e.object), true);
      focused = null;
      if (hits.length) {
        const h = hits[0];
        const item = live.find((e) => { let p: THREE.Object3D | null = h.object; while (p) { if (p === e.object) return true; p = p.parent; } return false; });
        if (item && h.distance <= (item.reach ?? 2.2)) {
          // something solid in between?
          if (!blocked(o, d, h.distance - 0.05)) focused = item;
        }
      }
      return focused;
    },
    examine() { if (focused) { focused.examine(); return true; } return false; },
    get focused() { return focused; },
  };
}
