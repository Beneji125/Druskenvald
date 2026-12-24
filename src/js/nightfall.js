// What happens in the dark: gusts of wind across the map's flames, the
// train's failing headlight, sparks off the burning figure, distant
// lightning, the faint light around the mouse, and eyes that open where
// there is nothing.
//
// All but the eyes are drawn by the night lighting (js/lighting.js), on the
// canvas it redraws anyway, so they add no layers and no redraws of their
// own. Times `t` are that animation's seconds; positions are map pixels.
// None of it runs in day mode, or for visitors who ask for reduced motion.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

const randomBetween = (lo, hi) => lo + Math.random() * (hi - lo);
const smoothStep = v => { const c = clamp01(v); return c * c * (3 - 2 * c); };

// Something that happens now and then: `at` is when it (last or next)
// starts. secondsInto() is how far into it `t` is, or null in between.
function occasional(first, gap, seconds) {
  return { at: randomBetween(...first), gap, seconds };
}
function secondsInto(event, t) {
  if (t > event.at + event.seconds) event.at = t + randomBetween(...event.gap);
  return t < event.at ? null : t - event.at;
}

// ── Wind ───────────────────────────────────────────────────────
// A gust is a line sweeping over the map. Each flame it passes is nearly
// blown out, then recovers.
const GUST_SPEED = 900;     // map pixels a second
const GUST_RECOVERY = 1.6;  // seconds for a flame to burn up again
const gust = occasional([10, 18], [35, 75], 5.6); // long enough to cross either map
let windMap = MAP_LAYERS.main; // the map it blows over
let gustFront = null;       // while one blows: { x, y } its direction, `reached` how far it has come

// Lights the wind can't touch: eyes, moonlight, magic and lamps.
const NOT_A_FLAME_RE = /_Eye|^Window|^(?:Wolf|Owl_|Horned_King|Crooked_Queen|Druskenvald|Beast_Of_Blight|Weeping_Widow|Ghostlight_Express|Monastery_|Harvest_Terror|Grinning_Sinner_Light_Bottle)/;

function updateGust(t) {
  const into = secondsInto(gust, t);
  if (into === null) { gustFront = null; return; }
  if (!gustFront) {
    // From one side or the other, slanting a little.
    const slant = randomBetween(-0.35, 0.35);
    gustFront = { x: (Math.random() < 0.5 ? 1 : -1) * Math.cos(slant), y: Math.sin(slant) };
  }
  gustFront.reached = into * GUST_SPEED;
}

// How hard the gust is hitting something at x, y: 0 to 1, fading after it passes.
function windStrike(light) {
  if (!gustFront) return 0;
  // Measured from the corner the gust comes in at.
  const { x, y, reached } = gustFront;
  const distance = (x > 0 ? light.x : light.x - windMap.CW) * x + (y > 0 ? light.y : light.y - windMap.CH) * y;
  const since = (reached - distance) / GUST_SPEED; // seconds since it passed
  if (since <= 0 || since >= GUST_RECOVERY) return 0;
  return since < 0.18 ? smoothStep(since / 0.18) : 1 - smoothStep((since - 0.18) / (GUST_RECOVERY - 0.18));
}

// What the wind leaves of a flame's strength, from 0 to 1.
function windOn(light) {
  light._windproof ??= NOT_A_FLAME_RE.test(light.name ?? '');
  return light._windproof ? 1 : 1 - 0.8 * windStrike(light);
}

// ── The train's headlight ──────────────────────────────────────
// The beam on the main map wavers, and now and then stutters and goes out
// for a moment. Dust drifts along it.
const headlightFault = occasional([14, 24], [25, 55], 2.2);
// [seconds, strength] through a fault, straight lines between.
const HEADLIGHT_FAULT = [[0, 1], [0.08, 0.35], [0.22, 0.85], [0.5, 0.8], [0.6, 0.06], [1.15, 0.04], [1.3, 0.55], [1.5, 0.45], [2.2, 1]];
let headlight = 1;

function updateHeadlight(t) {
  const into = secondsInto(headlightFault, t);
  headlight = 0.97 + 0.05 * Math.sin(t * 1.3) + 0.03 * Math.sin(t * 7.1);
  if (into === null) return;
  const next = HEADLIGHT_FAULT.findIndex(([at]) => at >= into);
  if (next < 1) return;
  const [t0, a] = HEADLIGHT_FAULT[next - 1], [t1, b] = HEADLIGHT_FAULT[next];
  headlight *= a + (b - a) * (into - t0) / (t1 - t0);
}

const isHeadlight = light => light.name === 'Ghostlight_Express_Light' && !!light.shape;

// The beam's two edges, each from the lamp to the bottom of the map.
const BEAM_EDGES = [[[2495, 1478], [1660, 1945]], [[2526, 1524], [2085, 1945]]];
const BEAM_DUST = Array.from({ length: 26 }, () => ({
  along: Math.random(), across: randomBetween(0.08, 0.92), speed: randomBetween(0.012, 0.035),
  bob: randomBetween(0.3, 0.8), phase: Math.random() * 6.3, r: randomBetween(7, 13),
}));

function drawBeamDust(ctx, t) {
  const sprite = glowSprite(24, '214,255,246', SPECK_STOPS);
  const [[a0, a1], [b0, b1]] = BEAM_EDGES;
  const mix = (p, q, v) => p + (q - p) * v;
  BEAM_DUST.forEach(d => {
    const along = (d.along + t * d.speed) % 1;
    const across = d.across + 0.05 * Math.sin(t * d.bob + d.phase);
    const x = mix(mix(a0[0], a1[0], along), mix(b0[0], b1[0], along), across);
    const y = mix(mix(a0[1], a1[1], along), mix(b0[1], b1[1], along), across);
    const twinkle = 0.65 + 0.35 * Math.sin(t * d.bob * 3 + d.phase);
    drawSpeck(ctx, sprite, x, y, d.r, 0.8 * headlight * twinkle * Math.sin(Math.PI * along));
  });
}

// ── Sparks ─────────────────────────────────────────────────────
// They rise from the figure burning at the monastery, in the Hollow.
const SPECK_STOPS = [[0, 1], [0.35, 0.75], [1, 0]];
const FIRE = { x: 535, y: 1640, spread: 62 };
const SPARKS = Array.from({ length: 22 }, () => ({
  offset: Math.random(), seconds: randomBetween(2.6, 5), from: randomBetween(-1, 1),
  rise: randomBetween(190, 430), drift: randomBetween(-50, 95), sway: randomBetween(8, 26),
  phase: Math.random() * 6.3, r: randomBetween(5, 9),
}));

function drawSparks(ctx, t) {
  const hot = glowSprite(24, '255,214,130', SPECK_STOPS);
  const cooling = glowSprite(24, '255,122,40', SPECK_STOPS);
  SPARKS.forEach(s => {
    const age = (s.offset + t / s.seconds) % 1;
    const x = FIRE.x + s.from * FIRE.spread + s.drift * age + s.sway * Math.sin(age * 7 + s.phase) * age;
    const y = FIRE.y + 70 * Math.abs(s.from) - s.rise * (1 - (1 - age) ** 1.5);
    const alpha = smoothStep(age / 0.12) * (1 - age) ** 0.8;
    drawSpeck(ctx, age < 0.4 ? hot : cooling, x, y, s.r * (1 - 0.45 * age), alpha);
  });
}

function drawSpeck(ctx, sprite, x, y, r, alpha) {
  ctx.globalAlpha = clamp01(alpha);
  ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
}

// ── Distant lightning ──────────────────────────────────────────
// A rare, soft flash that thins the darkness over the whole map. Kept to
// two slow swells, never a strobe.
const lightning = occasional([40, 80], [80, 170], 1.9);
// [seconds, brightness] through a flash.
const LIGHTNING_FLASH = [[0, 0], [0.14, 0.55], [0.42, 0.18], [0.6, 1], [0.8, 0.7], [1.9, 0]];
let lightningGlow = 0;

function updateLightning(t) {
  const into = secondsInto(lightning, t);
  lightningGlow = 0;
  if (into === null) return;
  const next = LIGHTNING_FLASH.findIndex(([at]) => at >= into);
  if (next < 1) return;
  const [t0, a] = LIGHTNING_FLASH[next - 1], [t1, b] = LIGHTNING_FLASH[next];
  lightningGlow = a + (b - a) * smoothStep((into - t0) / (t1 - t0));
}

// ── The light around the mouse ─────────────────────────────────
// Follows a mouse (not a finger, which would cover it) across the map, a
// little behind. Its size is in screen pixels, whatever the zoom.
const MOUSE_LIGHT_RADIUS = 105;
const MOUSE_LIGHT_STRENGTH = 0.42;
const mouse = { over: false, x: 0, y: 0 };
const mouseLight = { x: 0, y: 0, strength: 0, t: 0 };

function setupMouseLight() {
  watchMouseLight(document.getElementById('map-wrapper'));
}

function watchMouseLight(wrapper) {
  wrapper.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const rect = wrapper.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
    mouse.over = !e.target.closest('button');
    scareEyes(e.clientX, e.clientY);
  });
  wrapper.addEventListener('pointerleave', () => { mouse.over = false; });
  wrapper.addEventListener('pointerdown', e => scareEyes(e.clientX, e.clientY));
}

function drawMouseLight(ctx, layerKey, t) {
  const m = mouseLight;
  const seconds = clampNum(t - m.t, 0, 0.2);
  m.t = t;
  if (mouse.over && m.strength < 0.01) { m.x = mouse.x; m.y = mouse.y; }
  const follow = 1 - Math.exp(-seconds * 11);
  m.x += (mouse.x - m.x) * follow;
  m.y += (mouse.y - m.y) * follow;
  m.strength += ((mouse.over ? 1 : 0) - m.strength) * (1 - Math.exp(-seconds * 4));
  if (m.strength < 0.01) return;

  if (layerKey === 'village') {
    // This map scrolls, so ask the page where it is.
    const box = document.getElementById(MAP_LAYERS.village.lightingCanvasId).getBoundingClientRect();
    const view = document.getElementById('village-view').getBoundingClientRect();
    const perPixel = MAP_LAYERS.village.CW / box.width;
    drawMouseGlow(ctx, (view.left + m.x - box.left) * perPixel, (view.top + m.y - box.top) * perPixel, MOUSE_LIGHT_RADIUS * perPixel);
    return;
  }
  const { scale, tx, ty } = zoomState[layerKey];
  const { mw, offX, offY } = mapFitBox(layerKey);
  const fit = mw / MAP_LAYERS[layerKey].CW; // screen pixels per map pixel at zoom 1
  const x = ((m.x - tx) / scale - offX) / fit;
  const y = ((m.y - ty) / scale - offY) / fit;
  drawMouseGlow(ctx, x, y, MOUSE_LIGHT_RADIUS / (scale * fit));
}

function drawMouseGlow(ctx, x, y, r) {
  ctx.globalAlpha = MOUSE_LIGHT_STRENGTH * mouseLight.strength;
  ctx.drawImage(glowSprite(400, '0,0,0', DARK_GLOW_STOPS), x - r, y - r, r * 2, r * 2);
}

// ── Used by the lighting loop ──────────────────────────────────
function updateNight(t, map) {
  windMap = map;
  if (map === MAP_LAYERS.village) updateVillageLights(t);
  if (prefersReducedMotion()) {
    gustFront = null;
    headlight = STEADY_FLAME;
    lightningGlow = 0;
    lanternSwing = 0;
    notice.strength = 0;
    return;
  }
  updateGust(t);
  updateHeadlight(t);
  updateLightning(t);
  updateFallen(t); // js/fallen.js
}

// How brightly a light burns this frame: its flame and the wind, or the
// life of its own it has, and whether one of the Fallen is stirring nearby.
function lightLevel(light, t) {
  if (light.group) return villageLightLevel(light, t); // js/villagenight.js
  if (isHeadlight(light)) return headlight;
  if (prefersReducedMotion()) return STEADY_FLAME;
  return (fallenLevel(light, t) ?? flameLevel(light._flicker, t) * windOn(light)) * noticeEffect(light);
}

function drawNightSpecks(ctx, layerKey, t) {
  if (layerKey === 'village') { drawVillageSpecks(ctx, t); ctx.globalAlpha = 1; return; }
  if (prefersReducedMotion()) return;
  if (layerKey === 'main') drawBeamDust(ctx, t);
  else { drawSparks(ctx, t); drawFallenSpecks(ctx, t); }
  ctx.globalAlpha = 1;
}

// ── Eyes in the dark ───────────────────────────────────────────
// Now and then a pair of eyes opens in one of these unlit, empty places,
// looks about and blinks, and closes again: at once, if the mouse or a
// finger comes near.
const EYE_PLACES = {
  main: [[90, 560], [170, 1200], [1270, 1830], [1960, 1150], [2880, 780], [2230, 170], [560, 1010], [2700, 760]],
  wickermoor: [[1130, 590], [690, 720], [1300, 480], [1560, 690], [1180, 1720], [1700, 1690], [430, 830], [1420, 830], [2600, 1330]],
  village: [[110, 830], [120, 1720], [1420, 700], [1440, 1080], [420, 700], [90, 1950], [1400, 1830], [820, 1890], [160, 640]],
};
const EYE_COLORS = ['#ffb23e', '#ff5a3c', '#c9e86a', '#9fe3ff'];
const EYES_FIRST_MS = 9000;
const EYES_GAP_MS = [14000, 36000];
const SCARE_DISTANCE = 110; // screen pixels
const EYES_SVG = `<svg viewBox="-50 -20 100 40">
  <g class="dark-eye"><path d="M-43,-7 C-34,-13 -18,-8 -10,5 C-22,9 -38,6 -43,-7 Z"/><ellipse class="dark-pupil" cx="-26" cy="-1" rx="2.6" ry="7"/></g>
  <g class="dark-eye"><path d="M43,-7 C34,-13 18,-8 10,5 C22,9 38,6 43,-7 Z"/><ellipse class="dark-pupil" cx="26" cy="-1" rx="2.6" ry="7"/></g>
</svg>`;
let darkEyes = null; // the pair now open: { el, timer }

function startEyesInTheDark() {
  setTimeout(eyesTick, EYES_FIRST_MS);
}

function eyesTick() {
  setTimeout(eyesTick, randomBetween(...EYES_GAP_MS));
  if (document.hidden || lightModeOn || !HOURS[lightingMode].dark || prefersReducedMotion() || isMapCovered()) return;
  openDarkEyes();
}

// Opens a pair in a place that's on screen and not by the mouse, if any.
function openDarkEyes() {
  if (darkEyes) return;
  const key = getLitMapKey();
  const sky = document.getElementById(`${key}-sky`);
  const box = sky.getBoundingClientRect();
  const view = document.getElementById(key === 'village' ? 'village-view' : 'map-wrapper').getBoundingClientRect();
  const { CW, CH } = MAP_LAYERS[key];
  const places = EYE_PLACES[key].filter(([x, y]) => {
    const sx = box.left + x / CW * box.width, sy = box.top + y / CH * box.height;
    return sx > view.left + 30 && sx < view.right - 30 && sy > view.top + 30 && sy < view.bottom - 30
      && !(mouse.over && Math.hypot(sx - view.left - mouse.x, sy - view.top - mouse.y) < SCARE_DISTANCE * 1.5);
  });
  if (!places.length) return;
  const [x, y] = places[Math.floor(Math.random() * places.length)];
  const el = document.createElement('div');
  el.className = 'dark-eyes';
  el.innerHTML = EYES_SVG;
  el.style.setProperty('--x', x);
  el.style.setProperty('--y', y);
  el.style.setProperty('--eye', EYE_COLORS[Math.floor(Math.random() * EYE_COLORS.length)]);
  sky.appendChild(el);
  darkEyes = { el, timer: setTimeout(closeDarkEyes, randomBetween(5000, 9000)) };
}

function closeDarkEyes(scared) {
  if (!darkEyes) return;
  const { el, timer } = darkEyes;
  clearTimeout(timer);
  darkEyes = null;
  el.classList.add('closing');
  if (scared === true) el.classList.add('scared');
  setTimeout(() => el.remove(), 700);
}

function scareEyes(x, y) {
  if (!darkEyes) return;
  const r = darkEyes.el.getBoundingClientRect();
  if (Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2) < SCARE_DISTANCE) closeDarkEyes(true);
}
