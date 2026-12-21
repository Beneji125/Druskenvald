// Door leaves: panelled, hung on the warped frames, swung by hand. Locked
// and stuck doors rattle instead. The house can also move them itself
// (settling, creaking ajar) through `door.target`.

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DoorInfo } from './build';
import { makeLooseMaterial } from '../materials/library';

const OPEN_ANGLE = (100 * Math.PI) / 180;

function leafGeometry(w: number, h: number, t: number): THREE.BufferGeometry {
  // a four-panel door: stiles, rails and sunken panels
  const parts: THREE.BufferGeometry[] = [];
  const add = (x0: number, x1: number, y0: number, y1: number, z: number, th: number) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, th);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, z);
    parts.push(g.toNonIndexed());
  };
  const st = Math.min(0.12, w * 0.14), rail = 0.12;
  add(0, st, 0, h, 0, t);                     // hinge stile
  add(w - st, w, 0, h, 0, t);                 // lock stile
  add(st, w - st, 0, rail * 1.6, 0, t);       // bottom rail
  add(st, w - st, h - rail, h, 0, t);         // top rail
  add(st, w - st, h * 0.45, h * 0.45 + rail, 0, t);   // lock rail
  add(w / 2 - st / 2, w / 2 + st / 2, rail * 1.6, h - rail, 0, t); // muntin
  // panels, thinner, set back
  for (const [y0, y1] of [[rail * 1.6, h * 0.45], [h * 0.45 + rail, h - rail]]) {
    add(st, w / 2 - st / 2, y0, y1, 0, t * 0.45);
    add(w / 2 + st / 2, w - st, y0, y1, 0, t * 0.45);
  }
  const g = mergeGeometries(parts, false)!;
  g.computeVertexNormals();
  return g;
}

export interface DoorSystem {
  group: THREE.Group;
  update(dt: number): void;
  interact(origin: THREE.Vector3, dir: THREE.Vector3): DoorInfo | null;
  onRattle?: (d: DoorInfo) => void;
  onSwing?: (d: DoorInfo, rate: number) => void;
}

export function createDoors(doors: DoorInfo[]): DoorSystem {
  const group = new THREE.Group();
  const mat = makeLooseMaterial('trim');
  const brass = new THREE.MeshStandardNodeMaterial({ color: 0x5a4524, roughness: 0.4, metalness: 0.9 });
  const meshes: THREE.Mesh[] = [];

  for (const d of doors) {
    const leaves = d.kind === 'double' ? 2 : 1;
    const lw = d.width / leaves - 0.006;
    const h = d.height - 0.012;
    const geo = leafGeometry(lw, h, 0.045);
    for (let i = 0; i < leaves; i++) {
      const pivot = new THREE.Group();
      pivot.position.copy(d.hinge);
      if (i === 1) {
        // second leaf hangs from the far jamb, pointing back
        const far = d.hinge.clone().add(new THREE.Vector3(Math.cos(d.yaw), 0, -Math.sin(d.yaw)).multiplyScalar(d.width));
        pivot.position.copy(far);
      }
      pivot.userData = { width: lw, side: i === 0 ? 1 : -1 };
      const leaf = new THREE.Mesh(geo, mat);
      leaf.castShadow = true; leaf.receiveShadow = true;
      leaf.position.y = 0.006;
      leaf.userData.door = d;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), brass);
      knob.position.set(lw - 0.07, 0.95, 0.05);
      const knob2 = knob.clone(); knob2.position.z = -0.05;
      leaf.add(knob, knob2);
      pivot.add(leaf);
      group.add(pivot);
      d.pivots.push(pivot);
      meshes.push(leaf);
    }
    pose(d);
  }

  function pose(d: DoorInfo) {
    d.pivots.forEach((p, i) => {
      const base = i === 0 ? d.yaw : d.yaw + Math.PI;
      // swing=+1 opens toward the plan's left side, which is a negative turn about +y (see build.ts)
      const s = i === 0 ? -d.swing : d.swing;
      p.rotation.set(0, base + s * d.open * OPEN_ANGLE, 0);
    });
  }

  let rattleT = 0;
  const rc = new THREE.Raycaster();
  const sys: DoorSystem = {
    group,
    update(dt) {
      rattleT = Math.max(0, rattleT - dt);
      for (const d of doors) {
        if (Math.abs(d.target - d.open) > 1e-4) {
          const sp = 1.1;   // heavy doors: about a second to swing
          if (!(d as { swinging?: boolean }).swinging) { (d as { swinging?: boolean }).swinging = true; sys.onSwing?.(d, Math.abs(d.target - d.open)); }
          d.open += THREE.MathUtils.clamp(d.target - d.open, -sp * dt, sp * dt);
          pose(d);
        } else (d as { swinging?: boolean }).swinging = false;
        if ((d as { rattle?: number }).rattle) {
          const r = (d as { rattle?: number }).rattle! - dt;
          (d as { rattle?: number }).rattle = Math.max(0, r);
          d.pivots.forEach((p) => { p.rotation.y += Math.sin(r * 70) * 0.004 * r; });
        }
      }
    },
    interact(origin, dir) {
      group.updateMatrixWorld(true);
      rc.set(origin, dir);
      rc.far = 2.2;
      const hit = rc.intersectObjects(meshes, false)[0];
      if (!hit) return null;
      const d = hit.object.userData.door as DoorInfo;
      if (d.state === 'locked' || d.state === 'stuck') {
        (d as { rattle?: number }).rattle = 0.5;
        sys.onRattle?.(d);
        return d;
      }
      d.target = d.open > 0.5 ? 0 : 1;
      return d;
    },
  };
  return sys;
}
