// The estate round the house: the iron fence, its gate standing open (the
// book's first image of the place), two barns and the pond, seen as shapes
// in the dark and the lightning. Not warped: the rot is in the house.

import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fenceLine, GATE, groundHeight, toWorldFlat } from './grounds';
import { FT } from './plan';

const M = FT;

function box(w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.rotateY(ry);
  g.translate(x, y, z);
  return g.toNonIndexed();
}

export function createEstate() {
  const iron: THREE.BufferGeometry[] = [];
  const wood: THREE.BufferGeometry[] = [];
  const roof: THREE.BufferGeometry[] = [];

  // ---- the fence: pickets with spear tips, rails, posts every few yards
  const line = fenceLine();
  const gap = 7;  // ft either side of the gate
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    const ang = Math.atan2(-(bz - az), bx - ax);
    const n = Math.round(L / 0.55);
    for (let k = 0; k < n; k++) {
      const x = ax + (bx - ax) * (k / n), z = az + (bz - az) * (k / n);
      if (Math.hypot(x - GATE.x, z - GATE.z) < gap) continue;
      const lean = Math.sin(x * 0.7 + z * 0.3) * 0.08;   // the fence sags and leans in places
      const y = groundHeight(x, z);
      const p = toWorldFlat(x, y, z);
      const h = 5.2 * M;
      const g = box(0.025, h, 0.025, p.x, p.y + h / 2, p.z);
      g.rotateZ(0);
      const tip = new THREE.ConeGeometry(0.035, 0.14, 4);
      tip.translate(p.x, p.y + h + 0.06, p.z);
      const t = tip.toNonIndexed();
      for (const geo of [g, t]) {
        geo.translate(-p.x, -p.y, -p.z); geo.rotateX(lean); geo.rotateY(ang); geo.translate(p.x, p.y, p.z);
        iron.push(geo);
      }
    }
    // rails, top and bottom, and a post at each segment
    for (const [y0, hh] of [[0.7, 0.04], [4.4, 0.05]]) {
      const ya = groundHeight(ax, az), yb = groundHeight(bx, bz);
      const pa = toWorldFlat(ax, ya + y0, az), pb = toWorldFlat(bx, yb + y0, bz);
      const mid = pa.clone().add(pb).multiplyScalar(0.5);
      const midGate = Math.hypot((ax + bx) / 2 - GATE.x, (az + bz) / 2 - GATE.z) < gap;
      if (midGate) continue;
      const g = box(pa.distanceTo(pb), hh, 0.03, 0, 0, 0);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), pb.clone().sub(pa).normalize());
      g.applyQuaternion(q); g.translate(mid.x, mid.y, mid.z);
      iron.push(g);
    }
    if (i % 3 === 0 && Math.hypot(ax - GATE.x, az - GATE.z) > gap) {
      const p = toWorldFlat(ax, groundHeight(ax, az), az);
      iron.push(box(0.09, 6 * M, 0.09, p.x, p.y + 3 * M, p.z));
      const ball = new THREE.SphereGeometry(0.07, 8, 6); ball.translate(p.x, p.y + 6 * M + 0.06, p.z); iron.push(ball.toNonIndexed());
    }
  }

  // ---- the gate: stone piers, an iron arch, two leaves standing open
  const gy = groundHeight(GATE.x, GATE.z);
  const stone: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const p = toWorldFlat(GATE.x + s * gap, gy, GATE.z);
    stone.push(box(0.6, 8 * M, 0.6, p.x, p.y + 4 * M, p.z));
    stone.push(box(0.75, 0.15, 0.75, p.x, p.y + 8 * M + 0.07, p.z));
    const urn = new THREE.SphereGeometry(0.22, 10, 8); urn.scale(1, 1.2, 1); urn.translate(p.x, p.y + 8 * M + 0.38, p.z); stone.push(urn.toNonIndexed());
    // the leaf, swung inward and left hanging crooked
    const leafW = (gap - 0.8) * M, leafH = 6.2 * M;
    const leaf: THREE.BufferGeometry[] = [];
    for (let k = 0; k <= 9; k++) leaf.push(box(0.022, leafH * (0.85 + 0.15 * Math.sin((k / 9) * Math.PI)), 0.022, (k / 9) * leafW, leafH / 2, 0));
    leaf.push(box(leafW, 0.04, 0.03, leafW / 2, 0.25, 0), box(leafW, 0.04, 0.03, leafW / 2, leafH * 0.8, 0));
    const lg = mergeGeometries(leaf, false)!;
    lg.rotateZ(s * 0.03);
    lg.rotateY(s > 0 ? Math.PI - 1.2 : 1.2);    // both open, into the estate
    const hinge = toWorldFlat(GATE.x + s * (gap - 0.4), gy, GATE.z);
    lg.translate(hinge.x, hinge.y + 0.05, hinge.z);
    iron.push(lg);
  }
  const arch: THREE.Vector3[] = [];
  for (let k = 0; k <= 16; k++) {
    const a = (k / 16) * Math.PI;
    arch.push(toWorldFlat(GATE.x - Math.cos(a) * gap, gy + 8.4 + Math.sin(a) * 2.8, GATE.z));
  }
  const curve = new THREE.CatmullRomCurve3(arch);
  iron.push(new THREE.TubeGeometry(curve, 32, 0.035, 5, false).toNonIndexed());
  // a name once worked into the arch: the letters long since fallen, the scrolls left
  for (let k = 2; k < 15; k += 2) {
    const p = arch[k];
    const s = new THREE.TorusGeometry(0.11, 0.012, 4, 10, Math.PI * 1.5); s.rotateZ(k); s.translate(p.x, p.y - 0.18, p.z);
    iron.push(s.toNonIndexed());
  }

  // ---- barns, east of the house; the pond to the west
  for (const [x, z, w, d, h, ry] of [[148, 70, 34, 48, 16, 0.12], [160, 138, 26, 34, 13, -0.2]] as number[][]) {
    const y = groundHeight(x, z);
    const p = toWorldFlat(x, y, z);
    wood.push(box(w * M, h * M, d * M, p.x, p.y + (h * M) / 2 - 0.1, p.z, ry));
    // gable roof
    const shape = new THREE.Shape([new THREE.Vector2(-w / 2 - 1.5, 0), new THREE.Vector2(w / 2 + 1.5, 0), new THREE.Vector2(0, w * 0.45)].map((v) => v.multiplyScalar(M)));
    const r = new THREE.ExtrudeGeometry(shape, { depth: (d + 2) * M, bevelEnabled: false });
    r.translate(0, 0, (-(d + 2) * M) / 2);
    r.rotateY(ry);
    r.translate(p.x, p.y + h * M - 0.1, p.z);
    roof.push(r.toNonIndexed());
    // the big doors, a shade darker
    const door = box(w * 0.4 * M, h * 0.7 * M, 0.05, 0, 0, 0);
    door.translate(0, (h * 0.35) * M, (d / 2 + 0.05) * M); door.rotateY(ry); door.translate(p.x, p.y, p.z);
    roof.push(door);
  }

  const ironMat = new THREE.MeshStandardNodeMaterial({ color: 0x141416, roughness: 0.55, metalness: 0.8 });
  const woodMat = new THREE.MeshStandardNodeMaterial({ color: 0x2a221b, roughness: 0.95 });
  const roofMat = new THREE.MeshStandardNodeMaterial({ color: 0x1b1a1a, roughness: 0.85 });
  const stoneMat = new THREE.MeshStandardNodeMaterial({ color: 0x3e3c37, roughness: 0.95 });
  const group = new THREE.Group();
  group.name = 'estate';
  for (const [parts, mat] of [[iron, ironMat], [wood, woodMat], [roof, roofMat], [stone, stoneMat]] as [THREE.BufferGeometry[], THREE.Material][]) {
    const geo = mergeGeometries(parts.map((g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k); return n; }), false)!;
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mat !== ironMat;   // the fence rings the whole hill: too costly a shadow for what it adds
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // the pond: still black water that holds the lightning
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshPhysicalNodeMaterial({ color: 0x050708, roughness: 0.06, metalness: 0.2 }));
  pond.rotateX(-Math.PI / 2);
  const pp = toWorldFlat(-28, groundHeight(-28, 128) + 0.25, 128);
  pond.position.copy(pp);
  pond.scale.set(24 * M, 17 * M, 1);
  pond.receiveShadow = true;
  group.add(pond);
  return group;
}
