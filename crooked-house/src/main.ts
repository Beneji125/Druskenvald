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
import { chooseQuality, rememberQuality, type Tier } from './engine/quality';
import { createRenderStack } from './engine/renderer';
import { buildHouse } from './world/build';
import { makeSurfaceMaterial, makeGlassMaterial, makeOutsideGlassMaterial, makeGlowWindowMaterial } from './materials/library';
import { createController } from './player/controller';
import { createLantern } from './lighting/lantern';
import { createStorm } from './lighting/storm';
import { createDoors } from './world/doors';
import { createHaze } from './fx/haze';
import { WARP } from './world/warp';
import { HOUSE } from './world/state';
import { FT } from './world/plan';
import { toWorld } from './world/geo';
import type { SurfaceKey } from './world/surfaces';
import { createTrees, WIND } from './world/trees';
import { ROOF } from './world/exterior';
import { createEstate } from './world/estate';
import { createSky } from './fx/sky';
import { createRain, roofHeightMap } from './fx/rain';
import { createGrass } from './fx/grass';
import { createFoyer } from './foyer/foyer';
import { createCaptions } from './ui/caption';
import { createInteraction } from './game/interact';
import { createPrologue, type Stage } from './game/prologue';
import { pathWear } from './world/grounds';
import { createAudio, type Surface } from './audio/audio';
import { FLOORS } from './world/house-data';
import { pointInPoly } from './world/geo';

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
  const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.04, 900);
  scene.add(camera);

  if (params.get('scene') === 'lab') return runLab(scene, camera);

  // ------------------------------------------------------------------ house
  const t0 = performance.now();
  const house = buildHouse();
  const buildMs = performance.now() - t0;
  const houseGroup = new THREE.Group();
  houseGroup.name = 'house';
  const materials = new Map<SurfaceKey, THREE.Material>();
  for (const { chunk, key, geo } of house.surfaces) {
    if (params.has('only') && !params.get('only')!.split(',').includes(key)) continue;
    if (!materials.has(key)) materials.set(key, params.has('flatmat') ? new THREE.MeshStandardNodeMaterial({ color: 0x777066, roughness: 0.9 }) : makeSurfaceMaterial(key));
    const mesh = new THREE.Mesh(geo, materials.get(key)!);
    mesh.name = `${chunk}:${key}`;
    mesh.castShadow = key !== 'ground' && !key.startsWith('ceiling-glass');
    mesh.receiveShadow = true;
    houseGroup.add(mesh);
  }
  const glass = new THREE.Mesh(house.glass, makeGlassMaterial());
  glass.name = 'glass';
  glass.castShadow = false;
  glass.renderOrder = 2;
  if (!params.has('noglass')) houseGroup.add(glass);
  const glassOut = new THREE.Mesh(house.glassOut, makeOutsideGlassMaterial());
  glassOut.name = 'glass-out'; glassOut.castShadow = false; glassOut.receiveShadow = true;
  houseGroup.add(glassOut);
  const rw = ROOF.roundWindow;
  const glow = new THREE.Mesh(house.glow, makeGlowWindowMaterial(toWorld(rw.x, rw.y, rw.z, new THREE.Vector3(), false), rw.r * FT));
  glow.name = 'round-window'; glow.castShadow = false;
  houseGroup.add(glow);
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

  // ------------------------------------------------------------ the grounds
  const terrain = new THREE.Mesh(house.terrain, makeSurfaceMaterial('ground'));
  terrain.name = 'terrain'; terrain.receiveShadow = true;
  scene.add(terrain, createTrees(), createEstate());
  const sky = createSky(scene);
  const roofMap = roofHeightMap(house.collider);
  const rain = createRain(q.tier === 'low' ? 4000 : q.tier === 'medium' ? 7000 : 12000, roofMap);
  const grass = createGrass(q.tier === 'low' ? 14000 : q.tier === 'medium' ? 28000 : q.tier === 'high' ? 45000 : 70000, roofMap.tex, roofMap, pathWear);
  scene.add(rain.mesh, grass.mesh);
  storm.onStrike = (dir) => sky.bolt(dir);
  // storm-dark air: far things sink into it, and it lightens with each flash
  const fogBase = new THREE.Color(0x07090c);
  scene.fog = new THREE.FogExp2(fogBase.getHex(), 0.012);

  // ------------------------------------------------------------------ sound
  const audio = createAudio();
  if (params.get('voice') === 'silent') audio.voiceMode = 'silent';
  storm.onStrike = (dir, distance) => { sky.bolt(dir); audio.thunder(dir, distance); foyer.thunder(0.15 + distance * 3.2); };
  const planOf = (p: THREE.Vector3) => ({ x: p.x / FT + WARP.center[0], z: p.z / FT + WARP.center[1], y: p.y / FT });
  const roofAt = (x: number, z: number) => {
    const i = Math.floor(x - roofMap.X0), j = Math.floor(z - roofMap.Z0);
    if (i < 0 || j < 0 || i >= roofMap.W || j >= roofMap.H) return -100;
    return (roofMap.tex.image.data as Float32Array)[j * roofMap.W + i];
  };
  const surfaceAt = (p: THREE.Vector3): Surface => {
    const { x, z, y } = planOf(p);
    if (y < -1.2) return pathWear(x, z) > 0.4 ? 'mud' : 'grass';
    for (const f of FLOORS) {
      if (Math.abs(y - f.level) > 0.9) continue;
      const r = f.rooms.find((rm) => pointInPoly(x, z, rm.poly));
      if (!r) continue;
      return r.floor === 'deck' ? 'deck' : r.floor === 'tile' ? 'tile' : r.floor === 'stone' ? 'stone' : r.floor === 'carpet' ? 'carpet' : 'boards';
    }
    return 'stair';
  };
  let insideLevel = 0;

  // ------------------------------------------------------------- the foyer
  const visitor = (() => { try { return localStorage.getItem('druskenvald_recognized_display'); } catch { return null; } })();
  const captions = createCaptions();
  const inter = createInteraction();
  const foyer = createFoyer(scene, visitor, inter, captions, q);
  const lampPos = new THREE.Vector3();

  let prologueRef: { update(dt: number, t: number): void } | null = null;

  // one step of the world (the loop, and the screenshot tool's step())
  const tick = (dt: number, simTime: number) => {
    ctl.update(dt);
    prologueRef?.update(dt, simTime);
    doors.update(dt);
    lantern.update(dt, simTime, camera, ctl.moving);
    storm.update(dt, simTime);
    const env = storm.flash();
    sky.update(env, camera.getWorldPosition(new THREE.Vector3()));
    rain.update(camera, env);
    (scene.fog as THREE.FogExp2).color.copy(fogBase).lerp(new THREE.Color(0x3a4452), Math.min(1, env * 0.3));
    WIND.strength.value = 1 + Math.sin(simTime * 0.21) * 0.3 + Math.max(0, Math.sin(simTime * 0.53 + 1)) * 0.5;
    grass.update(camera, env, WIND.strength.value);
    // inside = under a roof (the rain map knows); near glass = louder rain
    const cp = camera.getWorldPosition(new THREE.Vector3());
    const pl = planOf(cp);
    insideLevel += ((roofAt(pl.x, pl.z) > cp.y + 0.3 ? 1 : 0) - insideLevel) * Math.min(1, dt * 3);
    let nearGlass = 0;
    for (const w of house.windows) { const d = w.center.distanceTo(cp); if (d < 3) nearGlass = Math.max(nearGlass, 1 - d / 3); }
    audio.update(dt, camera, insideLevel, nearGlass, WIND.strength.value);
    lantern.light.getWorldPosition(lampPos);
    foyer.update(dt, camera, lampPos, lantern.flameLevel.value, insideLevel, WIND.strength.value);
    captions.hint(!!inter.update(camera, blockedRay));
  };

  // ----------------------------------------------------------------- player
  const ctl = createController(camera, stack.renderer.domElement, house.collider, house.doors);
  const spawnAt = (x: number, z: number, floor: string | number, yawDeg = 0, pitchDeg = 0) => {
    const y = typeof floor === 'number' ? floor : FLOOR_Y[floor] ?? 0;
    const p = toWorld(x, y, z);
    ctl.teleport(p.add(new THREE.Vector3(0, 0.05, 0)), (yawDeg * Math.PI) / 180, (pitchDeg * Math.PI) / 180);
  };
  // where to begin: the gate (the whole arrival), the porch, or the foyer
  const at = params.get('at');
  const start = (params.get('start') as Stage | 'foyer' | null) ?? (at ? 'porch' : 'gate');
  if (at) {
    const [x, z, f, yaw, pitch] = at.split(',');
    spawnAt(Number(x), Number(z), isNaN(Number(f)) ? f : Number(f), Number(yaw || 0), Number(pitch || 0));
  } else if (start === 'gate') {
    spawnAt(52, 207, -2, 0, 5);           // just inside the open gate, the house up the hill ahead
  } else if (start === 'foyer') {
    spawnAt(46.5, 86, 'F1', 0, 4);
  } else {
    spawnAt(47, 95.6, 'PORCH', 0, 2);     // at the top of the porch steps, facing the front door
  }
  ctl.fly = params.has('fly');
  ctl.onStep = (speed) => audio.footstep(surfaceAt(ctl.position), speed);
  // white-out, for a strike right beside you
  const whiteout = document.createElement('div');
  whiteout.style.cssText = 'position:fixed;inset:0;background:#eef3ff;opacity:0;pointer-events:none;z-index:3;transition:opacity 1.6s ease-out';
  document.body.appendChild(whiteout);
  const prologue = createPrologue({
    scene, camera, ctl, storm, audio, captions, grade: stack.grade, sky, rain,
    frontDoor: house.doors.find((d) => d.id === 'front-door')!,
    flash: (k) => { whiteout.style.transition = 'none'; whiteout.style.opacity = String(k); requestAnimationFrame(() => { whiteout.style.transition = 'opacity 1.6s ease-out'; whiteout.style.opacity = '0'; }); },
    teleport: (x, z, f, yaw) => spawnAt(x, z, f, yaw, 0),
    lantern,
    noEnding: params.has('free'),
    finish: () => {
      const end = document.getElementById('end')!;
      end.hidden = false;
      requestAnimationFrame(() => end.classList.add('shown'));
      document.exitPointerLock?.();
      audio.volume(0.35);
    },
  }, start === 'foyer' ? 'inside' : start);
  // the foyer's other doors won't open: this visit ends in the foyer
  const STUCK: Record<string, string> = {
    'parlor-foyer': 'The door won\u2019t move. Something on the other side is leaning against it.',
    'gallery-foyer': 'The handle turns. The door does not.',
    'foyer-hall': 'It is shut fast, as if the frame has closed on it.',
  };
  let rattles = 0;
  for (const d of house.doors) if (STUCK[d.id]) d.state = 'stuck';
  doors.onRattle = (d) => {
    audio.rattle(d.hinge);
    if (STUCK[d.id]) captions.say(rattles++ < 3 ? STUCK[d.id] : 'Not yet.', { seconds: 3.5 });
    else if (d.id === 'front-door') captions.say('It will not open.', { seconds: 3 });
  };
  if (params.has('still')) storm.setFrozen(true);
  prologueRef = prologue;
  doors.onSwing = (d, rate) => audio.door(d.hinge, rate);
  ctl.onInteract = () => {
    if (inter.examine()) return;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    doors.interact(camera.getWorldPosition(new THREE.Vector3()), dir);
  };
  const rayTmp = new THREE.Ray();
  const blockedRay = (o: THREE.Vector3, d: THREE.Vector3, dist: number) => {
    rayTmp.origin.copy(o); rayTmp.direction.copy(d);
    const hit = ctl.bvh.raycastFirst(rayTmp, THREE.DoubleSide);
    return !!hit && hit.distance < dist;
  };
  window.addEventListener('keydown', (e) => {
    if (debug && e.code === 'KeyF') ctl.fly = !ctl.fly;
    if (debug && e.code === 'KeyL') storm.strike();
  });

  window.addEventListener('resize', () => stack.resize());

  // Dynamic resolution: hold the frame rate by rendering fewer pixels when
  // the GPU struggles, and more again when there's room. Slow to react, so it
  // doesn't pump.
  const maxRatio = q.pixelRatio;
  let ratio = maxRatio, low = 0, high = 0;
  const adapt = (f: number) => {
    if (params.has('fixedres')) return;
    if (f < 45) { low++; high = 0; } else if (f > 58) { high++; low = 0; } else { low = high = 0; }
    if (low >= 3 && ratio > 0.5) { ratio = Math.max(0.5, ratio * 0.85); stack.renderer.setPixelRatio(ratio); low = 0; }
    if (high >= 8 && ratio < maxRatio) { ratio = Math.min(maxRatio, ratio * 1.08); stack.renderer.setPixelRatio(ratio); high = 0; }
  };

  // -------------------------------------------------------------- the loop
  let last = performance.now(), frames = 0, fpsT = 0, fps = 0, frozenTime: number | null = null, simT = 0;
  const loop = () => {
    const now = performance.now();
    let dt = (now - last) / 1000; last = now;
    if (frozenTime !== null) dt = 0;
    simT += dt;
    tick(dt, simT);
    stack.render();
    frames++; fpsT += dt;
    if (fpsT > 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; adapt(fps); }
    if (debug) {
      const p = ctl.position;
      const px = p.x / FT + WARP.center[0], pz = p.z / FT + WARP.center[1];
      statusEl.textContent = `${stack.backend} ${q.tier}  ${fps.toFixed(0)} fps  res ${(ratio * 100).toFixed(0)}%\nplan ${px.toFixed(1)}, ${pz.toFixed(1)} ft  y ${(p.y / FT).toFixed(1)} ft  yaw ${((ctl.yaw * 180) / Math.PI).toFixed(0)}`;
    }
  };
  // ?manual: the screenshot tool drives frames itself (headless WebGPU can't present to a canvas)
  if (params.has('manual')) veil.style.display = 'none'; else stack.renderer.setAnimationLoop(loop);

  // the start screen: begin, or choose a quality (remembered; reloads)
  veilMsg.hidden = true;
  document.getElementById('veil-go')!.hidden = false;
  document.querySelectorAll<HTMLButtonElement>('#veil .q button').forEach((b) => {
    if (b.dataset.q === q.tier) b.classList.add('on');
    b.addEventListener('click', () => { rememberQuality(b.dataset.q as Tier); const u = new URL(location.href); u.searchParams.delete('quality'); location.href = u.toString(); });
  });
  document.getElementById('begin')!.addEventListener('click', () => { audio.start(); veil.classList.add('gone'); stack.renderer.domElement.requestPointerLock?.(); });
  document.getElementById('again')!.addEventListener('click', () => { const u = new URL(location.href); u.searchParams.set('start', 'gate'); location.href = u.toString(); });
  stack.renderer.domElement.addEventListener('click', () => audio.start());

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
      for (let i = 0; i < n; i++) { simT += 1 / 60; tick(1 / 60, simT); }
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
      for (let i = 0; i < n; i++) { simT += 1 / 60; tick(1 / 60, simT); }
      for (const c of codes) window.dispatchEvent(new KeyboardEvent('keyup', { code: c }));
      const p = ctl.position;
      return { x: +(p.x / FT + WARP.center[0]).toFixed(1), z: +(p.z / FT + WARP.center[1]).toFixed(1), y: +(p.y / FT).toFixed(2) };
    },
    use() { ctl.onInteract?.(); },
    stage(s?: Stage) { if (s) prologue.skipTo(s); return prologue.stage; },
    houseState() { return { crooked: HOUSE.crooked.value, ruin: HOUSE.ruin.value, stage: prologue.stage }; },
    // sound check for tests: run a little scene and report loudness (dBFS) over time
    async soundCheck() {
      audio.start();
      const a = audio.tap()!;
      const buf = new Float32Array(a.fftSize);
      const levels: Record<string, number> = {};
      const measure = async (name: string, ms: number) => {
        let peak = -200, sum = 0, n = 0;
        const end = performance.now() + ms;
        while (performance.now() < end) {
          for (let i = 0; i < 6; i++) tick(1 / 60, (simT += 1 / 60));
          a.getFloatTimeDomainData(buf);
          let rms = 0; for (const v of buf) rms += v * v;
          const db = 10 * Math.log10(rms / buf.length + 1e-12);
          peak = Math.max(peak, db); sum += db; n++;
          await new Promise((r) => setTimeout(r, 50));
        }
        levels[name + ' avg'] = +(sum / Math.max(1, n)).toFixed(1); levels[name + ' peak'] = +peak.toFixed(1);
      };
      await measure('outdoors storm', 1500);
      audio.thunder(new THREE.Vector3(1, 0, 0), 0.2); await measure('close thunder', 3000);
      for (let i = 0; i < 4; i++) { audio.footstep('boards', 1); await measure('steps', 300); }
      audio.door(camera.position.clone().add(new THREE.Vector3(1, 0, 0)), 1); await measure('door', 1200);
      audio.voice('Welcome to the Crooked House, friends.', 'crooked'); await measure('voice', 2500);
      return levels;
    },
    meshes() {
      const out: Record<string, number> = {};
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const g = m.geometry; const n = (g.index ? g.index.count : g.getAttribute('position')?.count ?? 0) / 3;
        const inst = (m as unknown as THREE.InstancedMesh).isInstancedMesh ? (m as unknown as THREE.InstancedMesh).count : 1;
        const k = m.name || m.parent?.name || 'unnamed';
        out[k] = (out[k] ?? 0) + Math.round(n * inst);
      });
      return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 14));
    },
    // one full frame (all passes: shadows, scene, post), counted
    stats() {
      const i = stack.renderer.info;
      i.autoReset = false; i.reset();
      if (captureRT) stack.renderer.setRenderTarget(captureRT);   // never the canvas in headless runs
      stack.pipeline.render();
      stack.renderer.setRenderTarget(null);
      const out = { calls: i.render.drawCalls, triangles: Math.round(i.render.triangles / 1000) + 'k', geometries: i.memory.geometries, textures: i.memory.textures };
      i.autoReset = true;
      return out;
    },
    info() { return { doors: house.doors.length, windows: house.windows.length, surfaces: new Set(house.surfaces.map((p) => p.key)).size, meshes: house.surfaces.length, tris: house.surfaces.reduce((a, p) => a + (p.geo.getIndex()?.count ?? 0) / 3, 0) }; },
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
