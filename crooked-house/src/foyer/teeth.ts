// Crooked teeth. "The Crooked House is filled with human teeth pried from its
// myriad victims or collected by weasels from under pillows." They're small,
// they're everywhere careful eyes look, and no two are the same.

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { positionLocal, mx_noise_float, vec3, float, mix, smoothstep } from 'three/tsl';
import { toWorld } from '../world/geo';
import { warpedY } from '../world/warp';
import { FT } from '../world/plan';

type N = any;
export type ToothKind = 'milk' | 'gold' | 'drilled' | 'marked' | 'wooden' | 'molar' | 'canine' | 'weasel';

function toothGeometry(kind: ToothKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const s = kind === 'milk' ? 0.6 : kind === 'weasel' ? 0.35 : 1;
  if (kind === 'molar' || kind === 'gold') {
    const crown = new THREE.SphereGeometry(0.0055, 10, 8); crown.scale(1.1, 0.75, 1); crown.translate(0, 0.004, 0); parts.push(crown);
    for (const [x, z] of [[-0.003, -0.002], [0.003, -0.002], [0, 0.003]]) { const r = new THREE.ConeGeometry(0.0022, 0.011, 6); r.rotateX(Math.PI); r.translate(x, -0.004, z); parts.push(r); }
  } else if (kind === 'canine' || kind === 'drilled' || kind === 'weasel') {
    const crown = new THREE.ConeGeometry(0.0038, 0.011, 8); crown.translate(0, 0.008, 0); parts.push(crown);
    const root = new THREE.ConeGeometry(0.0034, 0.016, 8); root.rotateX(Math.PI); root.translate(0, -0.006, 0); parts.push(root);
  } else {
    // incisor-ish (milk, marked, wooden)
    const crown = new THREE.BoxGeometry(0.007, 0.009, 0.003, 2, 2, 1); crown.translate(0, 0.005, 0); parts.push(crown);
    const root = new THREE.ConeGeometry(0.0028, 0.013, 6); root.rotateX(Math.PI); root.translate(0, -0.005, 0); parts.push(root);
  }
  const g = mergeGeometries(parts.map((p) => { const n = p.index ? p.toNonIndexed() : p; for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k); return n; }), false)!;
  g.scale(s * 1.4, s * 1.4, s * 1.4);   // a touch larger than life, so it can be found in lantern light
  g.computeVertexNormals();
  return g;
}

function toothMaterial(kind: ToothKind) {
  const m = new THREE.MeshPhysicalNodeMaterial();
  const y: N = positionLocal.y;
  const n: N = mx_noise_float(positionLocal.mul(800)).mul(0.5).add(0.5);
  if (kind === 'wooden') {
    m.colorNode = mix(vec3(0.75, 0.72, 0.62), vec3(0.4, 0.28, 0.16), smoothstep(0.5, 0.8, n));   // paint chipped to wood
    m.roughnessNode = float(0.7);
    return m;
  }
  const enamel: N = mix(vec3(0.78, 0.72, 0.56), vec3(0.62, 0.52, 0.34), n.mul(0.6));
  const root: N = vec3(0.42, 0.3, 0.2);
  let c: N = mix(root, enamel, smoothstep(-0.002, 0.002, y));
  if (kind === 'gold') c = mix(c, vec3(0.65, 0.48, 0.15), smoothstep(0.001, 0.004, y));
  m.colorNode = c;
  m.roughnessNode = kind === 'gold' ? float(0.25) : float(0.38);
  m.metalnessNode = kind === 'gold' ? smoothstep(0.001, 0.004, y) : float(0);
  m.clearcoat = 0.3;
  return m;
}

export interface Tooth { mesh: THREE.Mesh; kind: ToothKind; text: string; taken: boolean }

// The foyer's teeth: plan feet (x, z), height above the floor or stair, and what you notice.
const FOYER_TEETH: { kind: ToothKind; x: number; z: number; y?: number; onStair?: boolean; text: string }[] = [
  { kind: 'milk', x: 52.6, z: 73.2, onStair: true, text: 'A child\u2019s milk tooth, small as a grain of rice. Someone kept it under a pillow, once.' },
  { kind: 'gold', x: 34.4, z: 83.6, text: 'A molar with a gold cap. Whoever wore it had money. It didn\u2019t help.' },
  { kind: 'drilled', x: 41.3, z: 76.2, text: 'A canine, wedged in a crack between the tiles. It has been drilled through, as if it was worn on a string.' },
  { kind: 'marked', x: 47.8, z: 87.4, text: 'Tiny marks are scratched into the enamel. They are not letters you know.' },
  { kind: 'wooden', x: 50.17, z: 73.34, y: 3.93, text: 'Not a tooth at all: a little carved wooden one, painted white. A doll\u2019s.' },
];

export function createFoyerTeeth(): Tooth[] {
  const out: Tooth[] = [];
  FOYER_TEETH.forEach((t, i) => {
    const mesh = new THREE.Mesh(toothGeometry(t.kind), toothMaterial(t.kind));
    let y = t.y ?? 0;
    if (t.onStair) y += stairTop(t.x, t.z);
    const p = toWorld(t.x, y, t.z);
    p.y = warpedY(t.x, y, t.z) * FT + 0.006;
    mesh.position.copy(p);
    mesh.rotation.set(Math.PI / 2 + (i % 2 ? 0.3 : -0.2), i * 1.3, (i * 0.7) % 1);
    mesh.castShadow = true;
    mesh.name = 'tooth-' + t.kind;
    // a bigger, invisible target, so looking at it doesn't need pixel aim
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicNodeMaterial({ visible: false }));
    mesh.add(hit);
    out.push({ mesh, kind: t.kind, text: t.text, taken: false });
  });
  return out;
}

function stairTop(x: number, z: number) {
  const cx = 45.6, cz = 71.6, a0 = 22, a1 = -126, rise = 11, steps = 17;
  let a = (Math.atan2(z - cz, x - cx) * 180) / Math.PI;
  if (a > 90) a -= 360;
  const t = Math.max(0, Math.min(0.999, (a0 - a) / (a0 - a1)));
  return Math.ceil(t * steps) * (rise / steps);
}
