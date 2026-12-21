// The foyer's furniture of ruin: the crooked chandelier swaying on its chain,
// the rug under it (rucked, its fringe matted), frames fallen from the walls,
// plaster down from the ceiling, leaves and wet blown in at the door, and
// cobwebs in the corners and on the chandelier.

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { positionWorld, vec3, float, mix, smoothstep, time, sin, attribute, uniform } from 'three/tsl';
import { toWorld } from '../world/geo';
import { warpedY } from '../world/warp';
import { FT } from '../world/plan';
import { makeLooseMaterial } from '../materials/library';
import { snoiseT, fbmT } from '../materials/noisetex';

type N = any;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const strip = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k); return n; };

function brass() {
  const m = new THREE.MeshStandardNodeMaterial();
  const t: N = smoothstep(0.3, 0.8, snoiseT(positionWorld.mul(6)).mul(0.5).add(0.5));
  const verd: N = smoothstep(0.6, 0.85, snoiseT(positionWorld.mul(3).add(9)).mul(0.5).add(0.5));
  m.colorNode = mix(mix(vec3(0.38, 0.27, 0.1), vec3(0.1, 0.07, 0.035), t), vec3(0.12, 0.2, 0.15), verd.mul(0.6));
  m.metalnessNode = mix(float(0.9), float(0.3), t.add(verd).clamp(0, 1));
  m.roughnessNode = mix(float(0.3), float(0.75), t);
  return m;
}

// --------------------------------------------------------------- chandelier

export function createChandelier() {
  const rand = rng(99);
  // hangs from the foyer's high ceiling over the rug (map: centre of the room)
  const anchor = toWorld(44.2, 21, 75.5);
  const pivot = new THREE.Group();
  pivot.position.copy(anchor);
  const chainLen = 2.5;
  const parts: THREE.BufferGeometry[] = [], wax: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [];
  // chain: links alternating
  for (let i = 0; i < 26; i++) {
    const l = new THREE.TorusGeometry(0.035, 0.008, 5, 10);
    if (i % 2) l.rotateY(Math.PI / 2);
    l.translate(0, -i * 0.095, 0);
    parts.push(strip(l));
  }
  const body = new THREE.Group();
  body.position.y = -chainLen;
  // stem and bowl, lathed
  const prof = [[0.02, 0.2], [0.05, 0.16], [0.03, 0.08], [0.07, 0], [0.12, -0.08], [0.16, -0.16], [0.12, -0.22], [0.05, -0.28], [0.02, -0.38], [0.04, -0.42], [0, -0.46]].map(([x, y]) => new THREE.Vector2(x, y));
  parts.push(strip(new THREE.LatheGeometry(prof, 16)));
  const ring = new THREE.TorusGeometry(0.62, 0.016, 6, 48); ring.rotateX(Math.PI / 2); ring.translate(0, -0.12, 0); parts.push(strip(ring));
  const ring2 = new THREE.TorusGeometry(0.3, 0.012, 6, 32); ring2.rotateX(Math.PI / 2); ring2.translate(0, 0.08, 0); parts.push(strip(ring2));
  const arms = 6;
  for (let k = 0; k < arms; k++) {
    const a = (k / arms) * Math.PI * 2 + 0.2;
    const droop = k === 4 ? 0.22 : 0;                // one arm bent down, broken at the joint
    const pts = [new THREE.Vector3(0, -0.12, 0), new THREE.Vector3(Math.cos(a) * 0.3, -0.26 - droop * 0.4, Math.sin(a) * 0.3), new THREE.Vector3(Math.cos(a) * 0.58, -0.2 - droop, Math.sin(a) * 0.58), new THREE.Vector3(Math.cos(a) * 0.66, -0.06 - droop * 1.2, Math.sin(a) * 0.66)];
    parts.push(strip(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.018, 6)));
    const tip = pts[3];
    const cup = new THREE.LatheGeometry([[0.0, -0.02], [0.05, -0.01], [0.065, 0.03], [0.04, 0.035]].map(([x, y]) => new THREE.Vector2(x, y)), 12);
    cup.translate(tip.x, tip.y, tip.z); parts.push(strip(cup));
    // candles, burnt down unevenly; one missing
    if (k !== 2) {
      const h = 0.05 + rand() * 0.14;
      const c = new THREE.CylinderGeometry(0.02, 0.022, h, 10); c.translate(tip.x, tip.y + 0.035 + h / 2, tip.z); wax.push(strip(c));
      // drips down the cup
      for (let d = 0; d < 3; d++) {
        const da = rand() * Math.PI * 2;
        const dr = new THREE.CapsuleGeometry(0.006, 0.03 + rand() * 0.06, 2, 6);
        dr.translate(tip.x + Math.cos(da) * 0.05, tip.y - 0.01 - rand() * 0.03, tip.z + Math.sin(da) * 0.05); wax.push(strip(dr));
      }
    }
    // crystal drops, most fallen
    for (let d = 0; d < 3; d++) {
      if (rand() < 0.55) continue;
      const da = a + (d - 1) * 0.35, rr = 0.62;
      const g = new THREE.OctahedronGeometry(0.03, 0); g.scale(0.7, 1.8, 0.7);
      g.translate(Math.cos(da) * rr, -0.22 - rand() * 0.06, Math.sin(da) * rr); glass.push(strip(g));
    }
  }
  const brassMat = brass();
  const mBody = new THREE.Mesh(mergeGeometries(parts.slice(26), false)!, brassMat);
  const mChain = new THREE.Mesh(mergeGeometries(parts.slice(0, 26), false)!, brassMat);
  const waxMat = new THREE.MeshStandardNodeMaterial({ color: 0xb8ab8a, roughness: 0.55 });
  const glassMat = new THREE.MeshPhysicalNodeMaterial({ color: 0xd8dde0, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.55 });
  body.add(mBody, new THREE.Mesh(mergeGeometries(wax, false)!, waxMat), new THREE.Mesh(mergeGeometries(glass, false)!, glassMat));
  // cobweb sheets draped between the arms
  body.add(webSheet(0.6, 0.5, 7));
  pivot.add(mChain, body);
  // hangs crooked: tilted on its chain as if one arm weighs more
  body.rotation.set(0.06, 0.4, -0.09);
  pivot.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  // swing: a slow pendulum (period from the chain's length), nudged by gusts and thunder
  let ax = 0.03, az = -0.02, vx = 0, vz = 0, spin = 0;
  const g = 9.8 / chainLen;
  return {
    object: pivot,
    update(dt: number, gust: number, shove: number) {
      dt = Math.min(dt, 0.05);
      const fx = -g * Math.sin(ax) - vx * 0.08 + (gust - 1) * 0.04 + shove * (Math.random() - 0.5) * 0.6;
      const fz = -g * Math.sin(az) - vz * 0.08 + Math.sin(performance.now() * 0.0003) * 0.01 + shove * (Math.random() - 0.5) * 0.6;
      vx += fx * dt; vz += fz * dt; ax += vx * dt; az += vz * dt;
      spin += dt * 0.02 * Math.sin(performance.now() * 0.0001);
      pivot.rotation.set(ax, spin, az);
      return Math.hypot(vx, vz);
    },
  };
}

// A sagging sheet of cobweb (for the chandelier and the corners): a fan of
// threads with a spiral, drawn as fine translucent quads.
export function webSheet(radius: number, sag: number, seed: number): THREE.Mesh {
  const rand = rng(seed);
  const pos: number[] = [];
  const add = (a: THREE.Vector3, b: THREE.Vector3, w = 0.0015) => {
    const d = b.clone().sub(a); const side = new THREE.Vector3(-d.z, 0, d.x).normalize().multiplyScalar(w);
    if (side.lengthSq() === 0) side.set(w, 0, 0);
    pos.push(a.x - side.x, a.y, a.z - side.z, a.x + side.x, a.y, a.z + side.z, b.x + side.x, b.y, b.z + side.z);
    pos.push(a.x - side.x, a.y, a.z - side.z, b.x + side.x, b.y, b.z + side.z, b.x - side.x, b.y, b.z - side.z);
  };
  const spokes = 9;
  const at = (k: number, r: number) => {
    const a = (k / spokes) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * r, -sag * (1 - (1 - r / radius) ** 2) * 0.3 - 0.15, Math.sin(a) * r);
  };
  for (let k = 0; k < spokes; k++) if (rand() < 0.8) add(new THREE.Vector3(0, -0.15, 0), at(k, radius * (0.7 + rand() * 0.3)));
  for (let r = 0.08; r < radius; r += 0.05 + rand() * 0.04) for (let k = 0; k < spokes; k++) if (rand() < 0.7) add(at(k, r), at(k + 1, r + 0.01));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // lit, so a web only shows where light catches it
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.6 });
  m.colorNode = vec3(0.7, 0.67, 0.6);
  m.opacityNode = float(0.5);
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'cobweb';
  return mesh;
}

// A corner web: triangle between two walls and the ceiling, sagging.
function cornerWeb(corner: THREE.Vector3, along1: THREE.Vector3, along2: THREE.Vector3, size: number, seed: number) {
  const rand = rng(seed);
  const pos: number[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3) => {
    const w = 0.0012;
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(w);
    pos.push(a.x - n.x, a.y - n.y, a.z - n.z, a.x + n.x, a.y + n.y, a.z + n.z, b.x + n.x, b.y + n.y, b.z + n.z, a.x - n.x, a.y - n.y, a.z - n.z, b.x + n.x, b.y + n.y, b.z + n.z, b.x - n.x, b.y - n.y, b.z - n.z);
  };
  const pt = (s: number, t: number) => corner.clone().addScaledVector(along1, s * size).addScaledVector(along2, t * size).add(new THREE.Vector3(0, -Math.sin(Math.min(s, t) * Math.PI) * size * 0.15, 0));
  for (let i = 0; i <= 8; i++) { const s = i / 8; quad(pt(0, 0), pt(s, 1 - s)); }
  for (let r = 0.12; r < 1; r += 0.08 + rand() * 0.06) for (let i = 0; i < 8; i++) { if (rand() < 0.25) continue; const s0 = i / 8, s1 = (i + 1) / 8; quad(pt(s0 * r, (1 - s0) * r), pt(s1 * r, (1 - s1) * r)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

// ------------------------------------------------------------- rug, debris

export function createFoyerDressing() {
  const rand = rng(1234);
  const group = new THREE.Group();
  group.name = 'foyer-dressing';

  // the rug: rucked and lifting at one corner, over the crooked tiles
  {
    const w = 13, d = 15, cx = 42.8, cz = 77.6;
    const g = new THREE.PlaneGeometry(w * FT, d * FT, 40, 46);
    g.rotateX(-Math.PI / 2);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const fringe: number[] = [];
    for (let i = 0; i < p.count; i++) {
      const x = cx + p.getX(i) / FT, z = cz + p.getZ(i) / FT;
      const wp = toWorld(x, 0, z);
      // rucks: a couple of ridges, and the north-east corner curling up
      const ruck = Math.max(0, Math.sin((z - 73) * 0.9)) ** 6 * 0.08 + Math.max(0, 1 - Math.hypot(x - 36.6, z - 70.4) / 3) ** 2 * 0.25;
      p.setXYZ(i, wp.x, warpedY(x, 0, z) * FT + 0.006 + ruck * FT, wp.z);
      fringe.push(0);
    }
    g.computeVertexNormals();
    const m = new THREE.MeshStandardNodeMaterial();
    const pw: N = positionWorld;
    const pat: N = sin(pw.x.mul(14)).mul(sin(pw.z.mul(14))).mul(0.5).add(0.5);
    const border: N = smoothstep(0.0, 0.03, fbmT(pw.mul(40), 4).mul(2).sub(1).mul(0.01));
    const worn: N = smoothstep(0.45, 0.8, snoiseT(pw.mul(1.2)).mul(0.5).add(0.5));
    const stain: N = smoothstep(0.6, 0.75, snoiseT(pw.mul(0.7).add(4)).mul(0.5).add(0.5));
    let c: N = mix(vec3(0.12, 0.06, 0.12), vec3(0.2, 0.12, 0.18), pat);        // the map's faded purple
    c = mix(c, vec3(0.16, 0.13, 0.1), worn.mul(0.6));
    c = mix(c, vec3(0.04, 0.025, 0.02), stain.mul(0.7));
    m.colorNode = c; m.roughnessNode = float(0.97);
    void border;
    const rug = new THREE.Mesh(g, m); rug.receiveShadow = true; rug.castShadow = true; rug.name = 'rug';
    group.add(rug);
  }

  // fallen frames: face down, face up, leaning against the skirting
  {
    const parts: THREE.BufferGeometry[] = [];
    const fallen: [number, number, number, number, number][] = [   // x, z, rotY, lean (0 flat .. 1.3 leaning), size
      [36, 88.6, 0.3, 0, 2.4], [40.5, 89.2, 0.0, 1.2, 2.0], [52.6, 88.8, 2.9, 0, 1.6], [34.6, 66, 1.5, 1.25, 2.8], [53.8, 84.4, -1.4, 0, 1.4], [34.3, 79.2, 1.7, 0, 1.2],
    ];
    for (const [x, z, ry, lean, s] of fallen) {
      const fw = s * FT, fh = s * 1.25 * FT, bw = 0.15 * FT;
      const sh = new THREE.Shape([new THREE.Vector2(-fw / 2, 0), new THREE.Vector2(fw / 2, 0), new THREE.Vector2(fw / 2, fh), new THREE.Vector2(-fw / 2, fh)]);
      sh.holes.push(new THREE.Path([new THREE.Vector2(-fw / 2 + bw, bw), new THREE.Vector2(-fw / 2 + bw, fh - bw), new THREE.Vector2(fw / 2 - bw, fh - bw), new THREE.Vector2(fw / 2 - bw, bw)]));
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.035, bevelEnabled: false });
      const back = new THREE.PlaneGeometry(fw - bw, fh - bw); back.translate(0, fh / 2, 0.005);
      const merged = mergeGeometries([strip(g), strip(back)], false)!;
      merged.rotateX(lean > 0 ? -Math.PI / 2 + lean : -Math.PI / 2);
      merged.rotateY(ry);
      const p = toWorld(x, 0, z);
      merged.translate(p.x, warpedY(x, 0, z) * FT + 0.02, p.z);
      parts.push(merged);
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts, false)!, makeLooseMaterial('trim'));
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'fallen-frames';
    group.add(mesh);
  }

  // plaster down from the ceiling, broken glass by the frames, leaves blown in
  {
    const plaster: THREE.BufferGeometry[] = [], leaves: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 60; i++) {
      const x = 37 + rand() * 15, z = 70 + rand() * 18;
      if (rand() < 0.5 && Math.hypot(x - 48, z - 76) > 4) continue;
      const g = new THREE.DodecahedronGeometry(0.02 + rand() * 0.06, 0);
      g.scale(1, 0.35, 1); g.rotateY(rand() * 6);
      const p = toWorld(x, 0, z); g.translate(p.x, warpedY(x, 0, z) * FT + 0.01, p.z);
      plaster.push(strip(g));
    }
    for (let i = 0; i < 90; i++) {
      // drift from the door: thicker near it, tailing into the room
      const t = Math.pow(rand(), 1.8);
      const x = 46.5 + (rand() - 0.5) * (4 + t * 12), z = 89.6 - t * 14 - rand();
      const g = new THREE.CircleGeometry(0.04 + rand() * 0.03, 5);
      g.scale(1, 1.6, 1); g.rotateX(-Math.PI / 2 + (rand() - 0.5) * 0.6); g.rotateY(rand() * 6);
      const p = toWorld(x, 0, z); g.translate(p.x, warpedY(x, 0, z) * FT + 0.008, p.z);
      leaves.push(strip(g));
    }
    const pm = new THREE.Mesh(mergeGeometries(plaster, false)!, new THREE.MeshStandardNodeMaterial({ color: 0x8a8272, roughness: 0.95 }));
    pm.castShadow = true; pm.receiveShadow = true; group.add(pm);
    const lm = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.6 });
    lm.colorNode = mix(vec3(0.12, 0.06, 0.02), vec3(0.2, 0.13, 0.04), fbmT(positionWorld.mul(30), 4).mul(2).sub(1).mul(0.5).add(0.5));
    const lmesh = new THREE.Mesh(mergeGeometries(leaves, false)!, lm); lmesh.receiveShadow = true; group.add(lmesh);
  }

  // cobwebs: the corners of the high ceiling, the stair rail, the door head
  {
    const webs: THREE.BufferGeometry[] = [];
    const corners: [number, number, number, [number, number], [number, number], number][] = [
      [33.9, 20.6, 67.8, [1, 0], [0, 1], 2.2], [54.6, 20.6, 85.1, [-1, 0], [0, -1], 2.6], [34.8, 20.6, 85.1, [1, 0], [0, -1], 1.9],
      [33.9, 9.8, 63.1, [1, 0], [0, 1], 1.5], [54.7, 9.8, 89.7, [-1, 0], [0, -1], 1.7], [33.9, 9.8, 89.7, [1, 0], [0, -1], 1.4],
    ];
    corners.forEach(([x, y, z, a, b, s], i) => {
      const c = toWorld(x, y, z);
      webs.push(cornerWeb(c, new THREE.Vector3(a[0], 0, a[1]), new THREE.Vector3(b[0], 0, b[1]), s * FT, i + 3));
    });
    const g = mergeGeometries(webs, false)!;
    const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.6 });
    const sway: N = sin(time.mul(0.7).add(positionWorld.x.mul(3))).mul(0.5).add(0.5);
    m.colorNode = vec3(0.7, 0.67, 0.6).mul(sway.mul(0.2).add(0.9));
    m.opacityNode = float(0.55);
    const mesh = new THREE.Mesh(g, m); mesh.name = 'cobwebs'; group.add(mesh);
  }
  void attribute; void uniform;
  return group;
}
