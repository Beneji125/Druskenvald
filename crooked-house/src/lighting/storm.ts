// The storm outside: a black, moving sky, and lightning that floods in
// through the windows in cold, harsh bursts. Each strike picks a side of the
// house, so the window shapes it throws across the floors change.

import * as THREE from 'three/webgpu';
import { VOLUMETRIC_LAYER, type Grade } from '../engine/renderer';
import type { Quality } from '../engine/quality';

export interface Storm {
  group: THREE.Group;
  bolt: THREE.DirectionalLight;
  sky: THREE.Color;
  strike(azimuthDeg?: number, power?: number): void;
  update(dt: number, t: number): void;
  setFrozen(f: boolean): void;
  setDusk(d: number): void;           // 1 = the last of the daylight (no storm yet), 0 = storm night
  flash(): number;                 // current flash level 0..1+
  onStrike?: (dir: THREE.Vector3, distance: number) => void;
}

// A strike's brightness over time: a leader flicker, the main flash, then
// one or two return strokes. Seconds -> 0..1.
function envelope(t: number, seed: number): number {
  if (t < 0) return 0;
  const pulses = [
    [0.0, 0.05, 0.35], [0.07, 0.09, 1.0], [0.19, 0.08, 0.55 + 0.3 * seed], [0.34 + 0.1 * seed, 0.12, 0.7 * seed],
  ];
  let v = 0;
  for (const [t0, w, a] of pulses) {
    const x = (t - t0) / w;
    if (x > -0.2 && x < 4) v = Math.max(v, a * (x < 0 ? 0 : Math.exp(-x * 2.2)) * (1 - x / 4));
  }
  return v;
}

export function createStorm(scene: THREE.Scene, grade: Grade, q: Quality): Storm {
  const group = new THREE.Group();
  const sky = new THREE.Color(0x05070b);
  scene.background = sky;

  // near-black ambient so darkness keeps a little shape: cold from above
  const hemi = new THREE.HemisphereLight(0x2a3346, 0x0c0907, 0.06);
  group.add(hemi);

  const bolt = new THREE.DirectionalLight(0xc8dcff, 0);
  bolt.castShadow = true;
  bolt.shadow.mapSize.set(q.lightningShadow, q.lightningShadow);
  const sc = bolt.shadow.camera as THREE.OrthographicCamera;
  sc.left = -20; sc.right = 20; sc.top = 20; sc.bottom = -20; sc.near = 1; sc.far = 90;
  bolt.shadow.bias = -0.0008;
  bolt.shadow.normalBias = 0.03;
  bolt.layers.enable(VOLUMETRIC_LAYER);
  // the storm light's shadow only changes when a new strike comes from a new side
  bolt.shadow.autoUpdate = false;
  group.add(bolt, bolt.target);

  let strikeT = 1e9, seed = 0.5, power = 1, frozen = false, dusk = 0;
  let next = 3.5;
  const api: Storm = {
    group, bolt, sky,
    strike(az?: number, p = 1) {
      const a = ((az ?? Math.random() * 360) * Math.PI) / 180;
      const el = (14 + Math.random() * 22) * (Math.PI / 180);
      const d = 45;
      bolt.position.set(Math.cos(a) * Math.cos(el) * d, Math.sin(el) * d, Math.sin(a) * Math.cos(el) * d);
      bolt.target.position.set(0, 3, 0);
      strikeT = 0; seed = Math.random(); power = p;
      bolt.shadow.needsUpdate = true;
      api.onStrike?.(bolt.position.clone().normalize(), 0.3 + Math.random() * 0.7);
    },
    update(dt: number, t: number) {
      if (!frozen) {
        next -= dt;
        if (next <= 0) { api.strike(); next = 9 + Math.random() * 22; }
      }
      strikeT += dt;
      const e = envelope(strikeT, seed) * power;
      bolt.intensity = e * 32;
      grade.flash.value = e * 0.25;
      sky.setRGB(0.019 + e * 0.32 + dusk * 0.05, 0.026 + e * 0.38 + dusk * 0.05, 0.042 + e * 0.5 + dusk * 0.05);
      hemi.intensity = 0.06 + e * 0.5 + dusk * 0.5;
      hemi.color.setRGB(0.165 + dusk * 0.2, 0.2 + dusk * 0.17, 0.275 + dusk * 0.1);
      // the sky never sits still: slow brightening and dimming of the cloud
      const roil = 0.5 + 0.5 * Math.sin(t * 0.13) * Math.sin(t * 0.071 + 1.3);
      sky.offsetHSL(0, 0, roil * 0.006);
    },
    setFrozen(f) { frozen = f; },
    setDusk(d) { dusk = d; },
    flash: () => envelope(strikeT, seed) * power,
  };
  scene.add(group);
  return api;
}
