// First-person movement: a capsule against the house's collision mesh (a
// BVH, so it's cheap), walking pace by default because this is not a house
// you run through. The crooked floors are felt, not just seen: the camera
// leans with the slope underfoot, and hurrying risks a stumble (the book's
// Uneven Footing).

import * as THREE from 'three/webgpu';
import { MeshBVH } from 'three-mesh-bvh';
import type { DoorInfo } from '../world/build';

export interface Controller {
  camera: THREE.PerspectiveCamera;
  bvh: MeshBVH;
  position: THREE.Vector3;        // feet
  yaw: number; pitch: number;
  fly: boolean;
  moving: number;                 // 0..1, for bob and lantern
  locked: boolean;
  update(dt: number): void;
  teleport(p: THREE.Vector3, yaw?: number, pitch?: number): void;
  onInteract?: () => void;
  onStep?: (speed: number) => void;
  shake: { roll: number; pitch: number; yaw: number };   // offsets laid on by events (nausea, a strike)
  frozen: boolean;                // no walking (the ending)
}

const UP = new THREE.Vector3(0, 1, 0);

export function createController(camera: THREE.PerspectiveCamera, dom: HTMLElement, collider: THREE.BufferGeometry, doors: DoorInfo[]): Controller {
  const bvh = new MeshBVH(collider);
  const R = 0.28, EYE = 1.6, H = 1.72;
  const pos = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const keys = new Set<string>();
  let onGround = false;
  let roll = 0, slopePitch = 0, bobT = 0, stumble = 0, stumbleCool = 0;
  const seg = new THREE.Line3();
  const box = new THREE.Box3();
  const triPoint = new THREE.Vector3(), capPoint = new THREE.Vector3();
  const ray = new THREE.Ray();

  const ctl: Controller = {
    camera, bvh, position: pos, yaw: 0, pitch: 0, fly: false, moving: 0, locked: false, shake: { roll: 0, pitch: 0, yaw: 0 }, frozen: false,
    update, teleport(p, yaw, pitch) { pos.copy(p); vel.set(0, 0, 0); if (yaw !== undefined) ctl.yaw = yaw; if (pitch !== undefined) ctl.pitch = pitch; placeCamera(0); },
  };

  // ---------------------------------------------------------------- input
  dom.addEventListener('click', () => { if (!ctl.locked) dom.requestPointerLock?.(); else ctl.onInteract?.(); });
  document.addEventListener('pointerlockchange', () => { ctl.locked = document.pointerLockElement === dom; });
  document.addEventListener('mousemove', (e) => {
    if (!ctl.locked) return;
    const s = 0.0019;
    ctl.yaw -= e.movementX * s;
    ctl.pitch = THREE.MathUtils.clamp(ctl.pitch - e.movementY * s, -1.45, 1.45);
  });
  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'KeyE') ctl.onInteract?.();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  // ------------------------------------------------------------ collision
  function collide() {
    seg.start.set(pos.x, pos.y + R, pos.z);
    seg.end.set(pos.x, pos.y + H - R, pos.z);
    box.makeEmpty(); box.expandByPoint(seg.start); box.expandByPoint(seg.end);
    box.min.addScalar(-R); box.max.addScalar(R);
    bvh.shapecast({
      intersectsBounds: (b: THREE.Box3) => b.intersectsBox(box),
      intersectsTriangle: (tri: any) => {
        const d = tri.closestPointToSegment(seg, triPoint, capPoint);
        if (d < R) {
          const depth = R - d;
          const dir = capPoint.sub(triPoint).normalize();
          seg.start.addScaledVector(dir, depth);
          seg.end.addScaledVector(dir, depth);
        }
      },
    });
    const newFeet = new THREE.Vector3(seg.start.x, seg.start.y - R, seg.start.z);
    const delta = newFeet.clone().sub(pos);
    pos.copy(newFeet);
    return delta;
  }

  // doors are moving, so they're tested separately: each leaf is a thin wall segment
  function collideDoors() {
    for (const d of doors) {
      if (pos.y + 0.2 < d.hinge.y - 0.5 || pos.y > d.hinge.y + d.height) continue;
      for (const pv of d.pivots) {
        const a = pv.getWorldPosition(new THREE.Vector3());
        const w = (pv.userData.width as number) ?? d.width;
        const dir = new THREE.Vector3(1, 0, 0).applyQuaternion(pv.getWorldQuaternion(new THREE.Quaternion()));
        const b = a.clone().addScaledVector(dir, w);
        // closest point on a-b to the player (xz)
        const abx = b.x - a.x, abz = b.z - a.z;
        const t = THREE.MathUtils.clamp(((pos.x - a.x) * abx + (pos.z - a.z) * abz) / (abx * abx + abz * abz), 0, 1);
        const cx = a.x + abx * t, cz = a.z + abz * t;
        const dx = pos.x - cx, dz = pos.z - cz, dd = Math.hypot(dx, dz);
        const min = R + 0.03;
        if (dd < min && dd > 1e-5) { pos.x = cx + (dx / dd) * min; pos.z = cz + (dz / dd) * min; }
      }
    }
  }

  // ---------------------------------------------------------------- update
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), wish = new THREE.Vector3();
  function update(dt: number) {
    dt = Math.min(dt, 0.05);
    fwd.set(-Math.sin(ctl.yaw), 0, -Math.cos(ctl.yaw));
    right.set(-fwd.z, 0, fwd.x);
    wish.set(0, 0, 0);
    if (keys.has('KeyW') || keys.has('ArrowUp')) wish.add(fwd);
    if (keys.has('KeyS') || keys.has('ArrowDown')) wish.sub(fwd);
    if (keys.has('KeyD') || keys.has('ArrowRight')) wish.add(right);
    if (keys.has('KeyA') || keys.has('ArrowLeft')) wish.sub(right);
    if (ctl.frozen) wish.set(0, 0, 0);
    const hurry = keys.has('ShiftLeft') || keys.has('ShiftRight');
    if (wish.lengthSq() > 0) wish.normalize();

    if (ctl.frozen) {
      // held where you stand: no walking, no creeping down a ramp
      vel.set(0, 0, 0);
      ctl.moving = 0;
      placeCamera(dt);
      return;
    }

    if (ctl.fly) {
      const sp = hurry ? 8 : 3;
      const look = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(ctl.pitch, ctl.yaw, 0, 'YXZ'));
      const v = new THREE.Vector3();
      if (keys.has('KeyW')) v.add(look); if (keys.has('KeyS')) v.sub(look);
      if (keys.has('KeyD')) v.add(right); if (keys.has('KeyA')) v.sub(right);
      if (keys.has('KeyQ')) v.y -= 1; if (keys.has('Space')) v.y += 1;
      pos.addScaledVector(v, sp * dt);
      ctl.moving = 0;
      placeCamera(dt);
      return;
    }

    stumbleCool = Math.max(0, stumbleCool - dt);
    const speed = (hurry ? 2.7 : 1.35) * (1 - stumble * 0.8);
    const accel = onGround ? 9 : 1.5;
    vel.x += (wish.x * speed - vel.x) * Math.min(1, accel * dt);
    vel.z += (wish.z * speed - vel.z) * Math.min(1, accel * dt);
    vel.y = onGround ? -0.5 : vel.y - 9.8 * dt;

    // substeps keep the capsule from tunnelling through thin walls
    const steps = 3;
    let deltaY = 0;
    for (let i = 0; i < steps; i++) {
      pos.addScaledVector(vel, dt / steps);
      const d = collide();
      deltaY += d.y;
      collideDoors();
    }
    onGround = deltaY > Math.abs(vel.y * dt) * 0.25;
    if (onGround) vel.y = 0;
    if (pos.y < -30) pos.set(0, 2, 0);

    const planar = Math.hypot(vel.x, vel.z);
    ctl.moving = THREE.MathUtils.clamp(planar / 1.35, 0, 1.6);

    // Uneven Footing: hurrying over the crooked boards can trip you
    if (hurry && planar > 2 && onGround && stumbleCool <= 0 && Math.random() < dt * 0.35) { stumble = 1; stumbleCool = 4; }
    stumble = Math.max(0, stumble - dt * 1.2);

    placeCamera(dt);
  }

  // The camera leans with the floor: sample the ground normal and let roll and
  // pitch drift toward it, never snapping.
  function groundNormal(): THREE.Vector3 | null {
    ray.origin.set(pos.x, pos.y + 0.5, pos.z);
    ray.direction.set(0, -1, 0);
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
    if (!hit || !hit.face) return null;
    const n = hit.face.normal.clone();
    if (n.y < 0) n.negate();
    return n.y > 0.6 ? n : null;   // ignore stair ramps and walls
  }

  let lastStepPhase = 0;
  function placeCamera(dt: number) {
    bobT += dt * (4.2 + ctl.moving * 2.2) * Math.min(1, ctl.moving + 0.0001);
    // a footfall each time the bob reaches its low point
    const phase = Math.floor((bobT * 2) / Math.PI + 0.5);
    if (phase !== lastStepPhase && ctl.moving > 0.15 && onGround && !ctl.fly) ctl.onStep?.(ctl.moving);
    lastStepPhase = phase;
    const n = !ctl.fly ? groundNormal() : null;
    let targetRoll = 0, targetPitch = 0;
    if (n) {
      const r = new THREE.Vector3(Math.cos(ctl.yaw), 0, -Math.sin(ctl.yaw));
      const f = new THREE.Vector3(-Math.sin(ctl.yaw), 0, -Math.cos(ctl.yaw));
      // exaggerate the felt slope a little: the eye notices before the feet do
      targetRoll = -Math.asin(THREE.MathUtils.clamp(n.dot(r), -1, 1)) * 1.6;
      targetPitch = Math.asin(THREE.MathUtils.clamp(n.dot(f), -1, 1)) * 0.8;
    }
    const k = 1 - Math.exp(-dt * 2.2);
    roll += (targetRoll - roll) * k;
    slopePitch += (targetPitch - slopePitch) * k;
    const bob = Math.sin(bobT * 2) * 0.022 * Math.min(1, ctl.moving);
    const sway = Math.sin(bobT) * 0.012 * Math.min(1, ctl.moving);
    const trip = Math.sin(stumble * Math.PI) * 0.25;
    camera.position.set(pos.x + Math.cos(ctl.yaw) * sway, pos.y + EYE + bob - trip * 0.3, pos.z - Math.sin(ctl.yaw) * sway);
    camera.quaternion.setFromEuler(new THREE.Euler(ctl.pitch + slopePitch - trip * 0.4 + ctl.shake.pitch, ctl.yaw + ctl.shake.yaw, roll + Math.sin(bobT) * 0.006 * ctl.moving + trip * 0.2 + ctl.shake.roll, 'YXZ'));
  }

  void UP;
  return ctl;
}
