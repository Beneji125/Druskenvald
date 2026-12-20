// The Crooked House: entry point.
//
// URL options (for development and the screenshot harness):
//   ?quality=low|medium|high|ultra   render tier (remembered)
//   ?webgl                           force the WebGL2 backend
//   ?debug                           frame time and position read-out
//   ?fly                             start in free-flight (F toggles in debug)
//   ?at=x,z,floor,yaw,pitch          start at a plan position (feet), floor F1/F2/F3/AT or a height
//   ?still                           no automatic lightning (for repeatable shots)
//   ?warp=0..1                       how crooked (0 = straight, for checking the plan)

import * as THREE from 'three/webgpu';
import { chooseQuality } from './engine/quality';
import { createRenderStack } from './engine/renderer';
import { buildHouse } from './world/build';
import { makeSurfaceMaterial, makeGlassMaterial } from './materials/library';
import { createController } from './player/controller';
import { createLantern } from './lighting/lantern';
import { createStorm } from './lighting/storm';
import { createDoors } from './world/doors';
import { createHaze } from './fx/haze';
import { WARP } from './world/warp';
import { FT } from './world/plan';
import { toWorld } from './world/geo';
import type { SurfaceKey } from './world/surfaces';

const params = new URLSearchParams(location.search);
const q = chooseQuality(params);
if (params.has('warp')) WARP.strength = Number(params.get('warp'));
const statusEl = document.getElementById('status')!;
const veil = document.getElementById('veil')!;
const veilMsg = document.getElementById('veil-msg')!;
const debug = params.has('debug');

const FLOOR_Y: Record<string, number> = { F1: 0, F2: 11, F3: 22, AT: 33, PORCH: -0.35 };

async function main() {
  veilMsg.textContent = 'the house is waking';
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.04, 140);
  scene.add(camera);

  if (params.get('scene') === 'lab') return runLab(scene, camera);

  // ------------------------------------------------------------------ house
  const t0 = performance.now();
  const house = buildHouse();
  const buildMs = performance.now() - t0;
  const houseGroup = new THREE.Group();
  houseGroup.name = 'house';
  for (const [key, geo] of house.surfaces) {
    if (params.has('only') && !params.get('only')!.split(',').includes(key)) continue;
    const mesh = new THREE.Mesh(geo, params.has('flatmat') ? new THREE.MeshStandardNodeMaterial({ color: 0x777066, roughness: 0.9 }) : makeSurfaceMaterial(key as SurfaceKey));
    mesh.name = key;
    mesh.castShadow = key !== 'ground' && !key.startsWith('ceiling-glass');
    mesh.receiveShadow = true;
    houseGroup.add(mesh);
  }
  const glass = new THREE.Mesh(house.glass, makeGlassMaterial());
  glass.name = 'glass';
  glass.castShadow = false;
  glass.renderOrder = 2;
  if (!params.has('noglass')) houseGroup.add(glass);
  scene.add(houseGroup);
  const doors = createDoors(house.doors);
  if (!params.has('nodoors')) scene.add(doors.group);

  // ----------------------------------------------------------------- render
  const stack = await createRenderStack(document.body, scene, camera, q, { forceWebGL: params.has('webgl'), noPost: params.has('nopost') });
  if (params.has('noshadow')) stack.renderer.shadowMap.enabled = false;
  const lantern = createLantern(q);
  if (!params.has('nolantern')) camera.add(lantern.group);
  const storm = createStorm(scene, stack.grade, q);
  if (params.has('still')) storm.setFrozen(true);
  if (q.volumetric) {
    const bounds = new THREE.Box3(toWorld(10, -2, 5, new THREE.Vector3(), false), toWorld(95, 42, 100, new THREE.Vector3(), false));
    const haze = createHaze(scene, bounds, q.tier === 'ultra' ? 16 : 10);
    const depth = (scene.userData as { sceneDepth?: unknown }).sceneDepth;
    if (depth) haze.bindDepth(depth);
  }

  // ----------------------------------------------------------------- player
  const ctl = createController(camera, stack.renderer.domElement, house.collider, house.doors);
  const spawnAt = (x: number, z: number, floor: string | number, yawDeg = 0, pitchDeg = 0) => {
    const y = typeof floor === 'number' ? floor : FLOOR_Y[floor] ?? 0;
    const p = toWorld(x, y, z);
    ctl.teleport(p.add(new THREE.Vector3(0, 0.05, 0)), (yawDeg * Math.PI) / 180, (pitchDeg * Math.PI) / 180);
  };
  const at = params.get('at');
  if (at) {
    const [x, z, f, yaw, pitch] = at.split(',');
    spawnAt(Number(x), Number(z), isNaN(Number(f)) ? f : Number(f), Number(yaw || 0), Number(pitch || 0));
  } else {
    spawnAt(47, 95.6, 'PORCH', 0, 2);     // at the top of the porch steps, facing the front door
  }
  ctl.fly = params.has('fly');
  ctl.onInteract = () => {
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    doors.interact(camera.getWorldPosition(new THREE.Vector3()), dir);
  };
  window.addEventListener('keydown', (e) => {
    if (debug && e.code === 'KeyF') ctl.fly = !ctl.fly;
    if (debug && e.code === 'KeyL') storm.strike();
  });

  window.addEventListener('resize', () => stack.resize());

  // -------------------------------------------------------------- the loop
  let last = performance.now(), frames = 0, fpsT = 0, fps = 0, frozenTime: number | null = null, simT = 0;
  const loop = () => {
    const now = performance.now();
    let dt = (now - last) / 1000; last = now;
    if (frozenTime !== null) dt = 0;
    simT += dt;
    ctl.update(dt);
    doors.update(dt);
    lantern.update(dt, simT, camera, ctl.moving);
    storm.update(dt, simT);
    stack.render();
    frames++; fpsT += dt;
    if (fpsT > 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; }
    if (debug) {
      const p = ctl.position;
      const px = p.x / FT + WARP.center[0], pz = p.z / FT + WARP.center[1];
      statusEl.textContent = `${stack.backend} ${q.tier}  ${fps.toFixed(0)} fps\nplan ${px.toFixed(1)}, ${pz.toFixed(1)} ft  y ${(p.y / FT).toFixed(1)} ft  yaw ${((ctl.yaw * 180) / Math.PI).toFixed(0)}`;
    }
  };
  // ?manual: the screenshot tool drives frames itself (headless WebGPU can't present to a canvas)
  if (params.has('manual')) veil.style.display = 'none'; else stack.renderer.setAnimationLoop(loop);

  veilMsg.textContent = ctl.locked ? '' : 'click to begin';
  veil.addEventListener('click', () => { veil.classList.add('gone'); stack.renderer.domElement.requestPointerLock?.(); });

  // ------------------------------------------- hooks for the screenshot tool
  let captureRT: THREE.RenderTarget | null = null;
  (window as unknown as { __ch: unknown }).__ch = {
    ready: true, backend: stack.backend, buildMs, tier: q.tier,
    view(x: number, z: number, floor: string | number, yaw = 0, pitch = 0) { veil.classList.add('gone'); ctl.fly = false; spawnAt(x, z, floor, yaw, pitch); },
    fly(x: number, y: number, z: number, yaw = 0, pitch = 0) {
      veil.classList.add('gone'); ctl.fly = true;
      ctl.teleport(toWorld(x, y - 1.6 / FT, z), (yaw * Math.PI) / 180, (pitch * Math.PI) / 180);
    },
    strike(az?: number, power = 1) { storm.strike(az, power); },
    freeze(on = true) { frozenTime = on ? simT : null; storm.setFrozen(on); },
    step(seconds: number) {      // advance simulated time deterministically
      const n = Math.max(1, Math.round(seconds / (1 / 60)));
      for (let i = 0; i < n; i++) { simT += 1 / 60; ctl.update(1 / 60); doors.update(1 / 60); lantern.update(1 / 60, simT, camera, 0); storm.update(1 / 60, simT); }
    },
    // manual mode: no veil, no animation loop; frames are rendered on request
    manual(on = true) {
      if (on) { veil.style.display = 'none'; stack.renderer.setAnimationLoop(null); }
      else { veil.style.display = ''; last = performance.now(); stack.renderer.setAnimationLoop(loop); }
    },
    // Render one frame into a render target and return it as a PNG data URL.
    // (Headless WebGPU doesn't present to the page, so screenshots read back.)
    async capture(frames = 3): Promise<string> {
      const r = stack.renderer;
      const size = r.getDrawingBufferSize(new THREE.Vector2());
      if (!captureRT || captureRT.width !== size.x || captureRT.height !== size.y) {
        captureRT?.dispose();
        captureRT = new THREE.RenderTarget(size.x, size.y, { type: THREE.UnsignedByteType });
        r.initRenderTarget(captureRT);
      }
      const rt = captureRT;
      // a few passes: the first into a new target can be skipped while its pipeline compiles
      for (let i = 0; i < frames; i++) {
        r.setRenderTarget(rt);
        stack.pipeline.render();
        r.setRenderTarget(null);
        await new Promise((res) => setTimeout(res, 0));
      }
      const px = (await r.readRenderTargetPixelsAsync(rt, 0, 0, size.x, size.y)) as Uint8Array;
      const cv = document.createElement('canvas');
      cv.width = size.x; cv.height = size.y;
      const ctx = cv.getContext('2d')!;
      const img = ctx.createImageData(size.x, size.y);
      const flip = stack.backend === 'webgl2';
      for (let y = 0; y < size.y; y++) {
        const src = (flip ? size.y - 1 - y : y) * size.x * 4;
        img.data.set(px.subarray(src, src + size.x * 4), y * size.x * 4);
      }
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
      ctx.putImageData(img, 0, 0);
      return cv.toDataURL('image/png');
    },
    async render() {
      stack.pipeline.render();
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    },
    lantern(level: number) { lantern.setLevel(level); },
    exposure(v: number) { stack.grade.exposure.value = v; },
    openAll() { for (const d of house.doors) if (d.state !== 'locked') d.target = 1; },
    // scripted walking, for movement tests: hold keys for a while, return where you ended up
    walk(codes: string[], seconds: number, yawDeg?: number) {
      if (yawDeg !== undefined) ctl.yaw = (yawDeg * Math.PI) / 180;
      for (const c of codes) window.dispatchEvent(new KeyboardEvent('keydown', { code: c }));
      const n = Math.round(seconds * 60);
      for (let i = 0; i < n; i++) { simT += 1 / 60; ctl.update(1 / 60); doors.update(1 / 60); }
      for (const c of codes) window.dispatchEvent(new KeyboardEvent('keyup', { code: c }));
      const p = ctl.position;
      return { x: +(p.x / FT + WARP.center[0]).toFixed(1), z: +(p.z / FT + WARP.center[1]).toFixed(1), y: +(p.y / FT).toFixed(2) };
    },
    use() { ctl.onInteract?.(); },
    info() { return { doors: house.doors.length, windows: house.windows.length, surfaces: [...house.surfaces.keys()], tris: [...house.surfaces.values()].reduce((a, g) => a + (g.getIndex()?.count ?? 0) / 3, 0) }; },
  };
  console.log(`[crooked-house] ${stack.backend}, ${q.tier}, house built in ${buildMs.toFixed(0)} ms`);
}

async function runLab(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
  const { buildLab } = await import('./lab');
  const lab = buildLab(scene, params.get('set') ?? 'walls');
  camera.position.copy(lab.view.pos);
  camera.lookAt(lab.view.look);
  const stack = await createRenderStack(document.body, scene, camera, q, { forceWebGL: params.has('webgl') });
  veil.style.display = 'none';
  if (!params.has('manual')) stack.renderer.setAnimationLoop(() => stack.render());
  let rt: THREE.RenderTarget | null = null;
  (window as unknown as { __ch: unknown }).__ch = {
    ready: true, backend: stack.backend, tier: q.tier, buildMs: 0,
    info: () => ({ scene: 'lab' }), view() {}, step() {}, strike() {},
    async capture(frames = 3) {
      const r = stack.renderer;
      const size = r.getDrawingBufferSize(new THREE.Vector2());
      if (!rt) { rt = new THREE.RenderTarget(size.x, size.y, { type: THREE.UnsignedByteType }); r.initRenderTarget(rt); }
      for (let i = 0; i < frames; i++) { r.setRenderTarget(rt); stack.pipeline.render(); r.setRenderTarget(null); await new Promise((res) => setTimeout(res, 0)); }
      const px = (await r.readRenderTargetPixelsAsync(rt, 0, 0, size.x, size.y)) as Uint8Array;
      const cv = document.createElement('canvas'); cv.width = size.x; cv.height = size.y;
      const ctx = cv.getContext('2d')!; const img = ctx.createImageData(size.x, size.y);
      const flip = stack.backend === 'webgl2';
      for (let y = 0; y < size.y; y++) { const src = (flip ? size.y - 1 - y : y) * size.x * 4; img.data.set(px.subarray(src, src + size.x * 4), y * size.x * 4); }
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
      ctx.putImageData(img, 0, 0);
      return cv.toDataURL('image/png');
    },
  };
}

main().catch((e) => {
  console.error(e);
  veilMsg.textContent = 'The house would not open: ' + (e?.message ?? e);
});
