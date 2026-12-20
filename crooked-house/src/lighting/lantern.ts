// The player's lantern: the house's key light. Warm, small, alive. It hangs
// from the right hand, lags behind the camera a little and swings, so the
// shadows it throws keep moving even when you stand still.

import * as THREE from 'three/webgpu';
import { float, mix, time, vec3, mx_noise_float, uniform, sin } from 'three/tsl';
import { VOLUMETRIC_LAYER } from '../engine/renderer';
import type { Quality } from '../engine/quality';

type N = any;

export interface Lantern {
  group: THREE.Group;          // the lantern you carry (in camera space)
  light: THREE.PointLight;
  bounce: THREE.PointLight;    // soft, shadowless fill standing in for light bouncing off nearby walls
  flameLevel: { value: number };
  update(dt: number, t: number, camera: THREE.Camera, moving: number): void;
  setLevel(v: number): void;
}

export function createLantern(q: Quality): Lantern {
  const group = new THREE.Group();
  group.name = 'lantern';

  // --- the light
  const light = new THREE.PointLight(0xff9a4a, 7, 0, 2);
  light.castShadow = true;
  light.shadow.mapSize.set(q.shadowMap, q.shadowMap);
  light.shadow.bias = -0.002;
  light.shadow.normalBias = 0.02;
  light.shadow.radius = 4;
  light.shadow.camera.near = 0.08;
  light.shadow.camera.far = 25;
  light.layers.enable(VOLUMETRIC_LAYER);

  const bounce = new THREE.PointLight(0xb87848, 1.1, 9, 1.4);
  bounce.castShadow = false;

  // --- the object: iron frame, smoked glass chimney, a flame
  const iron = new THREE.MeshStandardNodeMaterial({ color: 0x1c1a17, roughness: 0.55, metalness: 0.85 });
  const brass = new THREE.MeshStandardNodeMaterial({ color: 0x6b5328, roughness: 0.35, metalness: 0.9 });
  const glassMat = new THREE.MeshPhysicalNodeMaterial({ color: 0x8a7a5a, roughness: 0.15, transparent: true, opacity: 0.25, depthWrite: false });
  const flameLevel = uniform(1);
  const flameMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const flick: N = mx_noise_float(vec3(time.mul(7.0), 0.3, 0.1)).mul(0.25).add(0.85);
  flameMat.colorNode = vec3(3.2, 1.35, 0.35).mul(flick).mul(flameLevel);

  const lantern = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.03, 12), brass);
  const font = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.05, 12), brass);
  font.position.y = 0.035;
  const chimney = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12), glassMat);
  chimney.scale.set(1, 1.5, 1);
  chimney.position.y = 0.105;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.04, 12), iron);
  cap.position.y = 0.19;
  const bail = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.004, 6, 24, Math.PI), iron);
  bail.position.y = 0.2;
  const guards: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.14, 4), iron);
    const a = (i / 4) * Math.PI * 2 + 0.4;
    g.position.set(Math.cos(a) * 0.048, 0.11, Math.sin(a) * 0.048);
    guards.push(g);
  }
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), flameMat);
  flame.scale.set(0.7, 1.8, 0.7);
  flame.position.y = 0.09;
  lantern.add(base, font, chimney, cap, bail, flame, ...guards);
  for (const m of [base, font, cap, bail, ...guards]) { m.castShadow = false; m.receiveShadow = true; }
  chimney.castShadow = false;

  const sway = new THREE.Group();        // swings about the bail
  sway.add(lantern);
  lantern.position.y = -0.2;
  group.add(sway);
  light.position.set(0, -0.11, 0);       // at the flame
  sway.add(light);
  group.add(bounce);
  bounce.position.set(0, 0.3, 0.6);   // behind and above the hand: light coming back off the room

  // where the hand holds it, in camera space
  const rest = new THREE.Vector3(0.24, -0.16, -0.52);
  group.position.copy(rest);

  // pendulum state
  let angX = 0, angZ = 0, velX = 0, velZ = 0;
  const lastCam = new THREE.Vector3(), camVel = new THREE.Vector3(), lastQuat = new THREE.Quaternion();
  let first = true, level = 1;
  const noise = (t: number, f: number, o: number) => Math.sin(t * f + o) * 0.5 + Math.sin(t * f * 2.31 + o * 1.7) * 0.3 + Math.sin(t * f * 5.13 + o * 0.3) * 0.2;
  let gutter = 0, gutterT = 4 + Math.random() * 8;

  function update(dt: number, t: number, camera: THREE.Camera, moving: number) {
    dt = Math.min(dt, 0.05);
    const p = camera.getWorldPosition(new THREE.Vector3());
    const qn = camera.getWorldQuaternion(new THREE.Quaternion());
    if (first) { lastCam.copy(p); lastQuat.copy(qn); first = false; }
    camVel.subVectors(p, lastCam).divideScalar(Math.max(dt, 1e-4));
    lastCam.copy(p);
    if (camVel.length() > 6) camVel.set(0, 0, 0);   // a teleport, not a stride
    // turning the head swings the lantern too
    const dq = qn.clone().multiply(lastQuat.clone().invert());
    const turn = new THREE.Euler().setFromQuaternion(dq, 'YXZ');
    lastQuat.copy(qn);
    if (Math.abs(turn.y) > 0.5 || Math.abs(turn.x) > 0.5) { turn.set(0, 0, 0); }
    const local = camVel.clone().applyQuaternion(qn.clone().invert());
    // pendulum (length ~0.2 m), damped
    const g = 9.8 / 0.22;
    const ax = -g * Math.sin(angX) - local.z * 3.0 - turn.x * 40 - velX * 2.4;
    const az = -g * Math.sin(angZ) + local.x * 3.0 + turn.y * 60 - velZ * 2.4;
    velX += ax * dt; velZ += az * dt;
    angX += velX * dt; angZ += velZ * dt;
    angX = THREE.MathUtils.clamp(angX, -0.6, 0.6); angZ = THREE.MathUtils.clamp(angZ, -0.6, 0.6);
    sway.rotation.set(angX, 0, angZ);
    // walking bob
    const bob = Math.sin(t * 7.2) * 0.008 * moving;
    group.position.set(rest.x + Math.sin(t * 3.6) * 0.004 * moving, rest.y + bob, rest.z);

    // flicker: a steady flame that breathes, with an occasional draught
    gutterT -= dt;
    if (gutterT <= 0) { gutter = 1; gutterT = 6 + Math.random() * 14; }
    gutter = Math.max(0, gutter - dt * 1.6);
    const f = 1 + noise(t, 6.3, 0.2) * 0.07 + noise(t, 17.1, 1.3) * 0.035 - gutter * (0.35 + 0.25 * Math.sin(t * 31));
    light.intensity = 7 * f * level;
    bounce.intensity = 1.1 * f * level;
    flameLevel.value = f * level;
    // the flame's light jitters a few millimetres, so shadow edges shiver
    light.position.set(noise(t, 9.1, 3) * 0.004, -0.11 + noise(t, 7.7, 5) * 0.003, noise(t, 8.3, 7) * 0.004);
  }

  return { group, light, bounce, flameLevel, update, setLevel: (v) => { level = v; } };
}

void float; void mix; void sin;
