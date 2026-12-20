// The sky: a low, churning ceiling of storm cloud, never quite black, lit
// from inside when lightning runs through it; and the bolts themselves,
// forking down to the hills on the side the strike came from.

import * as THREE from 'three/webgpu';
import { Fn, vec3, float, time, mx_fractal_noise_float, normalize, positionLocal, smoothstep, mix, uniform, max, dot, pow, clamp } from 'three/tsl';

type N = any;

export interface Sky {
  mesh: THREE.Mesh;
  flash: { value: number };
  dusk: { value: number };              // 0 = storm night, 1 = the last of dusk (the approach)
  strikeDir: { value: THREE.Vector3 };
  bolt(dirXZ: THREE.Vector3): void;
  update(env: number, camPos: THREE.Vector3): void;
}

export function createSky(scene: THREE.Scene): Sky {
  const flash = uniform(0) as N, dusk = uniform(0) as N;
  const strikeDir = uniform(new THREE.Vector3(1, 0.2, 0)) as N;
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  mat.colorNode = Fn(() => {
    const d: N = normalize(positionLocal);
    const h: N = max(d.y, float(-0.05));
    // cloud: two layers drifting at different speeds, flattened toward the horizon
    const p: N = vec3(d.x.div(h.add(0.25)), d.z.div(h.add(0.25)), 0).mul(1.6);
    const c1: N = mx_fractal_noise_float(p.add(vec3(time.mul(0.018), time.mul(0.007), time.mul(0.02))), 5, 2.0, 0.5).mul(0.5).add(0.5);
    const c2: N = mx_fractal_noise_float(p.mul(2.3).add(vec3(time.mul(-0.03), 1.7, time.mul(0.012))), 4, 2.0, 0.5).mul(0.5).add(0.5);
    const cloud: N = c1.mul(0.65).add(c2.mul(0.35));
    // base: black-blue, a faint sick green low on the horizon
    const night: N = mix(vec3(0.012, 0.016, 0.022), vec3(0.03, 0.036, 0.045), cloud);
    const horizon: N = vec3(0.025, 0.03, 0.026).mul(smoothstep(0.25, 0.0, h));
    // dusk: the last grey light behind the clouds, a smear of dull amber in the west
    const west: N = pow(clamp(dot(d, normalize(vec3(-1, 0.05, 0.2))), 0, 1), float(3));
    const duskCol: N = mix(vec3(0.07, 0.075, 0.085), vec3(0.16, 0.15, 0.15), cloud).add(vec3(0.2, 0.09, 0.03).mul(west).mul(smoothstep(0.5, 0.0, h)));
    let col: N = mix(night.add(horizon), duskCol, dusk);
    // lightning lights the cloud from inside: strongest toward the strike, edges of cloud glow
    const toward: N = pow(clamp(dot(d, normalize(strikeDir)), 0, 1), float(4));
    const lit: N = flash.mul(cloud.mul(cloud).mul(1.6).add(0.15)).mul(toward.mul(2.5).add(0.35));
    col = col.add(vec3(0.55, 0.62, 0.8).mul(lit));
    return col;
  })();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.name = 'sky';
  scene.add(mesh);

  // bolts: a ribbon that forks, built fresh for each strike
  const boltMat = new THREE.MeshBasicNodeMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const boltLevel = uniform(0) as N;
  boltMat.colorNode = vec3(3.2, 3.6, 4.8).mul(boltLevel);
  const boltMesh = new THREE.Mesh(new THREE.BufferGeometry(), boltMat);
  boltMesh.frustumCulled = false;
  boltMesh.renderOrder = -9;
  scene.add(boltMesh);

  function bolt(dirXZ: THREE.Vector3) {
    const pos: number[] = [];
    const dist = 300;
    const base = dirXZ.clone().setY(0).normalize();
    const side = new THREE.Vector3(-base.z, 0, base.x);
    const branch = (start: THREE.Vector3, len: number, width: number, depth: number) => {
      let p = start.clone();
      const steps = 14;
      const drift = (Math.random() - 0.5) * 0.6;
      for (let i = 0; i < steps; i++) {
        const q = p.clone().add(new THREE.Vector3(0, -len / steps, 0)).addScaledVector(side, (Math.random() - 0.5 + drift) * len * 0.12);
        const w = width * (1 - i / steps * 0.6);
        // ribbon quad facing the house
        pos.push(p.x - side.x * w, p.y, p.z - side.z * w, p.x + side.x * w, p.y, p.z + side.z * w, q.x + side.x * w, q.y, q.z + side.z * w);
        pos.push(p.x - side.x * w, p.y, p.z - side.z * w, q.x + side.x * w, q.y, q.z + side.z * w, q.x - side.x * w, q.y, q.z - side.z * w);
        if (depth < 2 && Math.random() < 0.18) branch(q, len * 0.45, width * 0.5, depth + 1);
        p = q;
      }
    };
    branch(base.clone().multiplyScalar(dist).setY(150), 170, 0.9, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    boltMesh.geometry.dispose();
    boltMesh.geometry = g;
    strikeDir.value.copy(base).setY(0.3).normalize();
  }

  return {
    mesh, flash, dusk, strikeDir, bolt,
    update(env: number, camPos: THREE.Vector3) {
      flash.value = env;
      // the bolt itself is seen only in the brightest instants, and flickers
      boltLevel.value = env > 0.25 ? env * (0.7 + Math.random() * 0.3) : 0;
      mesh.position.copy(camPos);
      boltMesh.position.set(camPos.x, 0, camPos.z);
    },
  };
}
