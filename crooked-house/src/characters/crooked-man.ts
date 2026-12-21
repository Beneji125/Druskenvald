// The Crooked Man: Eustace Lockwood's twisted spirit. "A tall, lanky,
// contorted version of a person. His limbs jut off at odd angles, and his
// neck bends to the side in the manner of a hanged corpse. Clad in a
// tattered suit and a bent-top hat that covers his eyes, he smiles with an
// impossibly large grin filled with crooked, yellow teeth."
//
// Built from shaped primitives on a small rig (so he can twitch, wave, bow,
// doff the hat and go), sized and posed from the two official images as
// reference. Meant to be seen in poor light, at a distance, and in flashes.

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { positionWorld, vec3, float, mix, smoothstep, uniform, pow, abs, dot, normalViewGeometry, positionViewDirection } from 'three/tsl';

type N = any;
import { snoiseT, fbmT } from '../materials/noisetex';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const clean = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k); return n; };

// A limb segment: a tapered, slightly lumpy tube from (0,0,0) down to (0,-len,0).
function limb(len: number, r0: number, r1: number, seed = 1, sides = 9) {
  const rand = rng(seed);
  const pts: THREE.Vector2[] = [];
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const r = (r0 + (r1 - r0) * t) * (1 + (rand() - 0.5) * 0.18) * (i === 0 || i === n ? 0.6 : 1);
    pts.push(new THREE.Vector2(r, -t * len));
  }
  return clean(new THREE.LatheGeometry(pts.reverse(), sides));
}

// His clothes drink the light: black, only a faint cold rim where they turn
// away from you, so he reads as a shape cut out of the night. (The tone curve
// lifts even tiny values toward grey, so the body is true black and the rim
// is kept very small.)
function suitMaterial(fade: N) {
  const m = new THREE.MeshBasicNodeMaterial();
  const n: N = fbmT(positionWorld.mul(14), 4).mul(2).sub(1).mul(0.5).add(0.5);
  const rim: N = pow(float(1).sub(abs(dot(normalViewGeometry, positionViewDirection))), float(3));
  m.colorNode = vec3(0.016, 0.018, 0.025).mul(rim).mul(n.mul(0.5).add(0.5));
  m.alphaHash = true;
  m.opacityNode = fade;
  return m;
}
function skinMaterial(fade: N) {
  const m = new THREE.MeshStandardNodeMaterial();
  const n: N = fbmT(positionWorld.mul(40), 4).mul(2).sub(1).mul(0.5).add(0.5);
  const blotch: N = smoothstep(0.55, 0.8, snoiseT(positionWorld.mul(9)).mul(0.5).add(0.5));
  m.colorNode = mix(vec3(0.34, 0.36, 0.3), vec3(0.2, 0.22, 0.18), n.mul(0.6)).sub(vec3(0.06, 0.07, 0.04).mul(blotch));
  m.roughnessNode = float(0.6);
  m.alphaHash = true;
  m.opacityNode = fade;
  return m;
}
function toothMaterial(fade: N) {
  const m = new THREE.MeshStandardNodeMaterial();
  const n: N = fbmT(positionWorld.mul(90), 4).mul(2).sub(1).mul(0.5).add(0.5);
  m.colorNode = mix(vec3(0.72, 0.62, 0.3), vec3(0.45, 0.36, 0.14), n);
  m.roughnessNode = float(0.4);
  // the grin catches light even in the dark, a little
  m.emissiveNode = vec3(0.05, 0.04, 0.015);
  m.alphaHash = true;
  m.opacityNode = fade;
  return m;
}
function plainMaterial(color: number, fade: N, rough = 0.8) {
  const m = color < 0x101010 ? new THREE.MeshBasicNodeMaterial({ color }) : new THREE.MeshStandardNodeMaterial({ color, roughness: rough });
  m.alphaHash = true;
  m.opacityNode = fade;
  return m;
}

export interface CrookedMan {
  root: THREE.Group;
  fade: { value: number };
  hat: THREE.Group;
  setPose(name: 'stand' | 'wave' | 'bow' | 'gone', blend?: number): void;
  talk(seconds: number): void;
  update(dt: number, t: number, lookAt?: THREE.Vector3): void;
}

export function createCrookedMan(): CrookedMan {
  const fade = uniform(1) as N;
  const suit = suitMaterial(fade), skin = skinMaterial(fade), teeth = toothMaterial(fade);
  const black = plainMaterial(0x010101, fade, 0.9), shirt = plainMaterial(0x070605, fade, 0.9), hatMat = suitMaterial(fade), hair = plainMaterial(0xb8b4a8, fade, 0.9);
  const S = 1.0;   // metres; he stands about 2.3 m to the hat's crown

  const root = new THREE.Group(); root.name = 'crooked-man';
  const hips = new THREE.Group(); hips.position.y = 1.02 * S; root.add(hips);
  const spine = new THREE.Group(); hips.add(spine);
  const chest = new THREE.Group(); chest.position.y = 0.42; spine.add(chest);
  const neck = new THREE.Group(); neck.position.y = 0.3; chest.add(neck);
  const head = new THREE.Group(); head.position.y = 0.16; neck.add(head);

  // --- torso: narrow, hunched, the waistcoat and a filthy shirt front
  const torso = new THREE.Mesh(limb(0.5, 0.2, 0.1, 3, 12), suit); torso.position.y = 0.5; torso.scale.set(1.15, 1, 0.62); spine.add(torso);
  // bony, padded shoulders: the coat hangs off them like off a hanger
  const yoke = new THREE.Mesh(clean(new THREE.CapsuleGeometry(0.07, 0.34, 4, 10)), suit); yoke.rotation.z = Math.PI / 2; yoke.position.y = 0.25; yoke.scale.set(1, 1, 0.8); chest.add(yoke);
  const front = new THREE.Mesh(clean(new THREE.PlaneGeometry(0.12, 0.34)), shirt); front.position.set(0, 0.28, 0.135); front.rotation.x = -0.08; chest.add(front);
  const cravat = new THREE.Mesh(clean(new THREE.ConeGeometry(0.06, 0.2, 5)), plainMaterial(0x3a3326, fade)); cravat.position.set(0, 0.17, 0.15); cravat.rotation.x = Math.PI; chest.add(cravat);
  // --- the frock coat: an open, flared skirt with a torn hem, and its lapels
  {
    const rand = rng(77);
    const pts: number[] = [], idx: number[] = [];
    const rings = 8, segs = 20;
    for (let j = 0; j <= rings; j++) {
      const t = j / rings;
      for (let i = 0; i <= segs; i++) {
        const a = -Math.PI * 0.85 + (i / segs) * Math.PI * 1.7;   // open at the front
        let r = 0.19 + t * 0.17;
        let y = 0.52 - t * 0.95;
        if (j === rings) y -= rand() * 0.22;                     // tattered hem
        if (j === rings && rand() < 0.3) r *= 0.85;
        pts.push(Math.sin(a) * r * 1.1, y, -Math.cos(a) * r * 0.85);
      }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < segs; i++) { const a = j * (segs + 1) + i, b = a + 1, c = a + segs + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx); g.computeVertexNormals();
    const coat = new THREE.Mesh(g, suit);
    (coat.material as THREE.Material).side = THREE.DoubleSide;
    spine.add(coat);
  }
  // --- head: long, pale, sunken; the hat covers the eyes
  const skull = new THREE.Mesh(clean(new THREE.SphereGeometry(0.115, 18, 14)), skin); skull.scale.set(0.95, 1.3, 1.0); head.add(skull);
  const jaw = new THREE.Mesh(clean(new THREE.SphereGeometry(0.1, 16, 10)), skin); jaw.position.set(0, -0.08, 0.025); jaw.scale.set(1.15, 0.75, 1.0); head.add(jaw);
  const nose = new THREE.Mesh(clean(new THREE.ConeGeometry(0.022, 0.09, 6)), skin); nose.position.set(0, 0.0, 0.13); nose.rotation.x = Math.PI / 2 + 0.5; head.add(nose);
  // the grin: a dark crescent, far too wide, packed with crooked yellow teeth
  {
    const mouthG: THREE.BufferGeometry[] = [], toothG: THREE.BufferGeometry[] = [];
    const rand = rng(13);
    const segs = 22;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs, t1 = (i + 1) / segs;
      const arc = (t: number, lift: number) => {
        const a = -1.25 + t * 2.5;
        return new THREE.Vector3(Math.sin(a) * 0.118, -0.075 + (1 - Math.cos(a)) * 0.06 + lift, Math.cos(a) * 0.112 + 0.012);
      };
      const lo0 = arc(t0, -0.035 * Math.sin(t0 * Math.PI)), lo1 = arc(t1, -0.035 * Math.sin(t1 * Math.PI));
      const hi0 = arc(t0, 0.012), hi1 = arc(t1, 0.012);
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.Float32BufferAttribute([lo0.x, lo0.y, lo0.z, lo1.x, lo1.y, lo1.z, hi1.x, hi1.y, hi1.z, lo0.x, lo0.y, lo0.z, hi1.x, hi1.y, hi1.z, hi0.x, hi0.y, hi0.z], 3));
      q.computeVertexNormals();
      mouthG.push(q);
      // upper and lower teeth, each a little wrong
      for (const row of [0, 1]) {
        const p = arc((t0 + t1) / 2, row === 0 ? 0.004 : -0.03 * Math.sin(((t0 + t1) / 2) * Math.PI) + 0.002);
        const tg = clean(new THREE.BoxGeometry(0.011 + rand() * 0.005, 0.018 + rand() * 0.012, 0.008));
        tg.rotateZ((rand() - 0.5) * 0.6); tg.rotateY(Math.atan2(p.x, p.z));
        tg.translate(p.x * 1.02, p.y + (row === 0 ? -0.008 : 0.008), p.z * 1.02);
        if (rand() < 0.9) toothG.push(tg);
      }
    }
    head.add(new THREE.Mesh(mergeGeometries(mouthG, false)!, black));
    head.add(new THREE.Mesh(mergeGeometries(toothG, false)!, teeth));
  }
  // white hair, wild, from under the hat at the sides
  {
    const rand = rng(5);
    const g: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 26; i++) {
      const side = i % 2 ? 1 : -1;
      const c = clean(new THREE.ConeGeometry(0.012, 0.07 + rand() * 0.07, 4));
      c.rotateZ(side * (1.0 + rand() * 0.9)); c.rotateY((rand() - 0.5) * 0.8);
      c.translate(side * (0.1 + rand() * 0.03), 0.02 + rand() * 0.06 - 0.03, (rand() - 0.5) * 0.12);
      g.push(c);
    }
    head.add(new THREE.Mesh(mergeGeometries(g, false)!, hair));
  }
  // the hat: a stovepipe bent half way up, its brim pulled down over the eyes
  const hat = new THREE.Group(); hat.position.set(0, 0.085, 0.0); hat.rotation.set(0.22, 0, -0.08); head.add(hat);
  {
    const brim = new THREE.Mesh(clean(new THREE.CylinderGeometry(0.2, 0.2, 0.012, 28)), hatMat); brim.scale.set(1, 1, 1.15); hat.add(brim);
    const low = new THREE.Mesh(clean(new THREE.CylinderGeometry(0.125, 0.13, 0.17, 20)), hatMat); low.position.y = 0.09; hat.add(low);
    const up = new THREE.Group(); up.position.y = 0.17; up.rotation.z = 0.32; up.rotation.x = -0.12; hat.add(up);
    const top = new THREE.Mesh(clean(new THREE.CylinderGeometry(0.135, 0.125, 0.17, 20)), hatMat); top.position.y = 0.08; up.add(top);
    const band = new THREE.Mesh(clean(new THREE.CylinderGeometry(0.132, 0.132, 0.035, 20)), black); band.position.y = 0.03; hat.add(band);
  }

  // --- arms: long, thin, jointed wrong; hands with claws
  const makeArm = (side: 1 | -1) => {
    const shoulder = new THREE.Group(); shoulder.position.set(side * 0.25, 0.25, 0); chest.add(shoulder);
    const upper = new THREE.Mesh(limb(0.42, 0.05, 0.04, 7 + side), suit); shoulder.add(upper);
    const elbow = new THREE.Group(); elbow.position.y = -0.42; shoulder.add(elbow);
    const fore = new THREE.Mesh(limb(0.44, 0.042, 0.032, 9 + side), suit); elbow.add(fore);
    const cuff = new THREE.Mesh(limb(0.08, 0.05, 0.045, 3), suit); cuff.position.y = -0.36; elbow.add(cuff);
    const wrist = new THREE.Group(); wrist.position.y = -0.44; elbow.add(wrist);
    const palm = new THREE.Mesh(clean(new THREE.BoxGeometry(0.06, 0.09, 0.025)), skin); palm.position.y = -0.04; wrist.add(palm);
    const fingers: THREE.Group[] = [];
    for (let f = 0; f < 5; f++) {
      const fg = new THREE.Group();
      fg.position.set((f - 2) * 0.016, -0.085, 0); if (f === 0) fg.position.set(side * 0.035, -0.04, 0.01);
      const segA = new THREE.Mesh(limb(0.07, 0.008, 0.007, f), skin); fg.add(segA);
      const knuckle = new THREE.Group(); knuckle.position.y = -0.07; fg.add(knuckle);
      const segB = new THREE.Mesh(limb(0.06, 0.007, 0.006, f + 9), skin); knuckle.add(segB);
      const claw = new THREE.Mesh(clean(new THREE.ConeGeometry(0.0065, 0.07, 5)), teeth); claw.position.y = -0.09; claw.rotation.x = Math.PI; knuckle.add(claw);
      fg.rotation.x = -0.25; knuckle.rotation.x = -0.6;
      wrist.add(fg); fingers.push(fg);
    }
    return { shoulder, elbow, wrist, fingers };
  };
  const armL = makeArm(1), armR = makeArm(-1);
  // --- legs: the knees bend a little the wrong way
  const makeLeg = (side: 1 | -1) => {
    const hip = new THREE.Group(); hip.position.set(side * 0.1, 0, 0); hips.add(hip);
    const thigh = new THREE.Mesh(limb(0.5, 0.075, 0.06, 21 + side), suit); hip.add(thigh);
    const knee = new THREE.Group(); knee.position.y = -0.5; hip.add(knee);
    const shin = new THREE.Mesh(limb(0.5, 0.06, 0.045, 25 + side), suit); knee.add(shin);
    const foot = new THREE.Mesh(clean(new THREE.BoxGeometry(0.09, 0.06, 0.26)), black); foot.position.set(0, -0.52, 0.06); knee.add(foot);
    return { hip, knee };
  };
  const legL = makeLeg(1), legR = makeLeg(-1);
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  root.scale.setScalar(1.08);
  if (new URLSearchParams(location.search).has('debugman')) root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = new THREE.MeshBasicNodeMaterial({ color: m.material === suit ? 0x000000 : 0xff0000 }); });

  // ------------------------------------------------------------------ poses
  // Each pose is a set of joint rotations; poses blend; on top, constant
  // small wrongness (the neck cricked, jerks and twitches).
  type Pose = Record<string, [number, number, number]>;
  const STAND: Pose = {
    spine: [0.18, 0, 0.06], chest: [0.12, 0.1, -0.05], neck: [0.25, 0, 0.75], head: [0.05, 0.15, 0.25],
    shL: [0.15, 0, 0.32], elL: [-0.5, 0, 0.1], wrL: [-0.3, 0, 0], shR: [0.4, 0, -0.18], elR: [-1.1, 0.3, -0.2], wrR: [0.2, 0, 0.3],
    hipL: [-0.22, 0.2, 0.24], knL: [0.5, 0, -0.32], hipR: [0.15, -0.3, -0.18], knR: [0.35, 0, 0.3],
  };
  const WAVE: Pose = { ...STAND, shR: [-2.6, 0.2, -0.6], elR: [-0.4, 0, 0.6], wrR: [0.3, 0, 0], neck: [0.15, 0, 0.6], head: [0.0, 0.3, 0.2] };
  const BOW: Pose = { ...STAND, spine: [0.9, 0, 0.05], chest: [0.4, 0, 0], neck: [-0.3, 0, 0.5], shR: [-0.9, 0.3, -0.7], elR: [-1.4, 0, 0], shL: [0.6, 0, 0.5], elL: [-0.4, 0, 0], hipL: [-0.5, 0, 0.1], hipR: [-0.3, 0, -0.1], knL: [0.5, 0, 0], knR: [0.3, 0, 0] };
  const POSES: Record<string, Pose> = { stand: STAND, wave: WAVE, bow: BOW, gone: STAND };
  const joints: Record<string, THREE.Object3D> = {
    spine, chest, neck, head, shL: armL.shoulder, elL: armL.elbow, wrL: armL.wrist, shR: armR.shoulder, elR: armR.elbow, wrR: armR.wrist,
    hipL: legL.hip, knL: legL.knee, hipR: legR.hip, knR: legR.knee,
  };
  let from: Pose = STAND, to: Pose = STAND, k = 1, cur = 'stand', talkT = 0;
  const hatHome = { p: hat.position.clone(), r: hat.rotation.clone(), parent: head };

  const api: CrookedMan = {
    root, fade, hat,
    setPose(name, blend = 0.8) {
      if (name === cur) return;
      // freeze the current blend as the new start
      const snap: Pose = {};
      for (const j of Object.keys(joints)) { const o = joints[j]; snap[j] = [o.rotation.x, o.rotation.y, o.rotation.z]; }
      from = snap; to = POSES[name]; k = 0; cur = name;
      (api as unknown as { blendT: number }).blendT = blend;
      // the hat comes off for the bow
      if (name === 'bow') { armR.wrist.attach(hat); hat.position.set(0, -0.12, 0.06); hat.rotation.set(Math.PI / 2, 0, 0); }
      else if (hat.parent !== hatHome.parent) { hatHome.parent.add(hat); hat.position.copy(hatHome.p); hat.rotation.copy(hatHome.r); }
    },
    talk(seconds) { talkT = seconds; },
    update(dt, t, lookAt) {
      const bt = (api as unknown as { blendT?: number }).blendT ?? 0.8;
      k = Math.min(1, k + dt / bt);
      const e = k * k * (3 - 2 * k);
      for (const j of Object.keys(joints)) {
        const a = from[j], b = to[j];
        joints[j].rotation.set(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e);
      }
      // wrongness on top: the head jerks, the fingers work, he never stops moving
      const jerk = Math.pow(Math.max(0, Math.sin(t * 1.7) * Math.sin(t * 0.43 + 1)), 12);
      neck.rotation.z += jerk * 0.5 + Math.sin(t * 9.3) * 0.01;
      head.rotation.y += Math.sin(t * 0.6) * 0.15 + jerk * -0.3;
      for (const f of [...armL.fingers, ...armR.fingers]) f.rotation.x = -0.25 - 0.25 * (Math.sin(t * 2.3 + f.position.x * 90) * 0.5 + 0.5);
      if (cur === 'wave') { armR.elbow.rotation.z = 0.6 + Math.sin(t * 5) * 0.45; }
      spine.rotation.x += Math.sin(t * 0.8) * 0.02;
      // never still: the weight shifts from hip to hip, the body sways like something hung
      spine.rotation.z += Math.sin(t * 0.55) * 0.07 + Math.sin(t * 1.9) * 0.015;
      hips.rotation.z = Math.sin(t * 0.55 + 0.6) * 0.04;
      root.rotation.z = Math.sin(t * 0.37) * 0.035;
      // speaking: the head bobs on the words, the jaw of the grin working
      talkT = Math.max(0, talkT - dt);
      if (talkT > 0) { head.rotation.x += Math.abs(Math.sin(t * 11)) * 0.07; neck.rotation.z += Math.sin(t * 3.1) * 0.05; }
      hips.position.y = 1.02 * S + Math.sin(t * 1.1) * 0.005;
      if (lookAt) {
        // the whole body turns, slowly, to keep facing you
        const p = root.getWorldPosition(new THREE.Vector3());
        const want = Math.atan2(lookAt.x - p.x, lookAt.z - p.z);
        let d = want - root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
        root.rotation.y += d * Math.min(1, dt * 1.2);
      }
    },
  };
  return api;
}
