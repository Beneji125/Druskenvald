// The Fallen at the edges of the Wickermoor map come to life in the dark:
// each has something of its own that moves, and all of them notice when
// they're pointed at. Everything here uses only what's drawn on the map, so
// it gives away nothing about the ones a visitor hasn't met.
//
// Like js/nightfall.js (whose helpers this uses), all of it is drawn by the
// night lighting on the canvas it redraws anyway — except the Harvest
// Terror's feathers, which exist for a few seconds after a gust. Nothing
// runs in day mode or for reduced motion.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// Whose lights are whose, where each one's aura is centred, and its colour.
const FALLEN = {
  wm_beast_of_blight: { lights: /^Beast_Of_Blight/, x: 300, y: 310, rgb: '156,204,79' },
  wm_weeping_widow: { lights: /^Weeping_Widow/, x: 190, y: 800, rgb: '160,125,215' },
  wm_crimson_abbot: { lights: /^(?:Bat_Eye|Monastery_|Burning_|Crimson_Abbot)/, x: 400, y: 1620, rgb: '205,60,50' },
  wm_chained_reaper: { lights: /^Chained_Reaper/, x: 2430, y: 1660, rgb: '111,217,242' },
  wm_grinning_sinner: { lights: /^Grinning_Sinner/, x: 2720, y: 330, rgb: '194,63,194' },
  wm_harvest_terror: { lights: /^Harvest_Terror/, x: 2840, y: 880, rgb: '224,106,16' },
};

function fallenOf(light) {
  if (light._fallen === undefined) {
    light._fallen = Object.keys(FALLEN).find(id => FALLEN[id].lights.test(light.name ?? '')) ?? null;
  }
  return light._fallen;
}

// ── They notice you ────────────────────────────────────────────
// While one of the Fallen is pointed at, tapped or focused, its lights rise
// and an aura spreads around it, as the other lights nearby sink.
const NOTICE_REACH = 1300;  // how far away lights still sink, in map pixels
const AURA_RADIUS = 620;
let noticedId = null;       // the one being pointed at
const notice = { id: null, strength: 0, t: 0 }; // the one shown, easing in and out

// Called with the outline shown on hover (js/lighting.js), or null.
function noticeFallen(outline) {
  const id = outline && WICKERMOOR_HOTSPOTS.find(h => h.d === outline)?.id;
  noticedId = FALLEN[id] ? id : null;
}

function updateNotice(t) {
  const seconds = clampNum(t - notice.t, 0, 0.2);
  notice.t = t;
  if (getActiveMapKey() !== 'wickermoor') noticedId = null;
  // The last one lets go before the next one looks up.
  if (notice.strength < 0.02) notice.id = noticedId;
  const target = notice.id && notice.id === noticedId ? 1 : 0;
  notice.strength += (target - notice.strength) * (1 - Math.exp(-seconds * (target ? 4 : 7)));
}

function noticeEffect(light) {
  if (!notice.id || notice.strength < 0.02) return 1;
  if (fallenOf(light) === notice.id) return 1 + 0.45 * notice.strength;
  const { x, y } = FALLEN[notice.id];
  const near = smoothStep(1.3 - Math.hypot(light.x - x, light.y - y) / NOTICE_REACH);
  return 1 - 0.75 * near * notice.strength;
}

// The aura: once as a hole in the darkness, once as colour on the tint canvas.
function drawAura(ctx, layerKey, asTint) {
  if (layerKey !== 'wickermoor' || !notice.id || notice.strength < 0.02) return;
  const { x, y, rgb } = FALLEN[notice.id];
  const r = AURA_RADIUS * (0.75 + 0.25 * notice.strength);
  ctx.globalAlpha = (asTint ? 0.5 : 0.42) * notice.strength;
  ctx.drawImage(glowSprite(AURA_RADIUS, asTint ? rgb : '0,0,0', DARK_GLOW_STOPS), x - r, y - r, r * 2, r * 2);
}

// ── Their lights ───────────────────────────────────────────────
// A double beat, then rest: the Abbot's.
const HEARTBEAT_SECONDS = 3.2;
function heartbeat(t) {
  const p = ((t % HEARTBEAT_SECONDS) + HEARTBEAT_SECONDS) % HEARTBEAT_SECONDS;
  const beat = (at, size) => size * smoothStep((p - at) / 0.12) * (1 - smoothStep((p - at - 0.12) / 0.5));
  return Math.min(1, beat(0.1, 0.75) + beat(0.5, 1));
}

// How brightly one of the lights with a life of its own burns; null for the
// rest, which burn like any other flame.
function fallenLevel(light, t) {
  const name = light.name ?? '';
  if (name === 'Beast_Of_Blight_Light') return 0.86 + 0.26 * Math.sin(t * 1.15); // a breath every 5.5 s
  if (name === 'Weeping_Widow_Light_2') return 0.86 + 0.13 * Math.sin(t * 0.9) + 0.07 * Math.sin(t * 2.3 + 1);
  if (name.startsWith('Bat_Eye')) return 0.65 + 0.55 * heartbeat(t);
  if (name.startsWith('Monastery_')) return 0.6 + 0.6 * heartbeat(t - 0.35); // a moment behind the eyes
  if (name === 'Grinning_Sinner_Light_Bottle') return 0.9 + 0.12 * Math.sin(t * 1.7) + 0.08 * Math.sin(t * 5.3);
  if (name === 'Harvest_Terror_Light') {
    // An ember: dull and slow, and fanned by the wind that dims the flames.
    return 0.78 + 0.16 * Math.sin(t * 0.8) + 0.08 * Math.sin(t * 3.7) * Math.sin(t * 0.37) + 0.45 * windStrike(light);
  }
  return null;
}

// How far the Reaper's lantern has swung, from -1 to 1.
let lanternSwing = 0;

function updateFallen(t) {
  updateNotice(t);
  lanternSwing = Math.sin(t * 1.25) * (0.75 + 0.25 * Math.sin(t * 0.21));
  if (gustFront && !feathersShed && windStrike({ x: 2850, y: 800 }) > 0) shedFeathers();
  if (!gustFront) feathersShed = false;
}

// The pool of light under the Reaper's lantern, swinging over the graves.
function drawLanternPool(ctx, layerKey, t) {
  if (layerKey !== 'wickermoor') return;
  const x = 2308 + 95 * lanternSwing, y = 1765 - 22 * lanternSwing * lanternSwing, r = 215;
  ctx.globalAlpha = 0.5 * noticeEffect({ x, y, _fallen: 'wm_chained_reaper' });
  ctx.drawImage(glowSprite(r, '0,0,0', DARK_GLOW_STOPS), x - r, y - r * 0.8, r * 2, r * 1.6);
}

// ── Motes, tears, wisps and bubbles ────────────────────────────
const mote = extra => ({ offset: Math.random(), phase: Math.random() * 6.3, ...extra });

// Spores off the Beast's mushrooms and ribs, carried off slowly.
const SPORES = Array.from({ length: 18 }, () => mote({
  x: randomBetween(110, 430), y: randomBetween(210, 470), seconds: randomBetween(8, 14),
  dx: randomBetween(-40, 150), dy: randomBetween(-170, -50), r: randomBetween(5, 9),
}));

function drawSpores(ctx, t) {
  const sprite = glowSprite(24, '205,240,130', SPECK_STOPS);
  SPORES.forEach(s => {
    const age = (s.offset + t / s.seconds) % 1;
    drawSpeck(ctx, sprite, s.x + s.dx * age + 14 * Math.sin(t * 0.7 + s.phase), s.y + s.dy * age + 9 * Math.sin(t * 0.5 + s.phase),
      s.r, 0.75 * Math.sin(Math.PI * age));
  });
}

// The Widow's rays, brightening one after another, and her tear.
const RAYS = [[62, 470], [100, 455], [140, 450], [178, 448], [215, 452], [255, 470]];
const RAYS_FROM = [190, 745];
const tear = occasional([6, 12], [9, 18], 3);

function drawWidow(ctx, t) {
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgb(205,180,255)';
  RAYS.forEach(([x, y], i) => {
    ctx.globalAlpha = 0.2 * Math.max(0, Math.sin(t * 0.8 - i * 0.9)) ** 2;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(x + (RAYS_FROM[0] - x) * 0.45, y + (RAYS_FROM[1] - y) * 0.45);
    ctx.lineTo(x, y);
    ctx.stroke();
  });

  const into = secondsInto(tear, t);
  if (into === null) return;
  // It gathers at the eye, then runs down the cheek and falls.
  const fall = Math.max(0, into - 0.8);
  const y = 642 + 95 * fall * fall;
  const alpha = smoothStep(into / 0.6) * (1 - smoothStep((into - 2.2) / 0.8));
  const sprite = glowSprite(24, '228,218,255', SPECK_STOPS);
  for (let i = 0; i < 4; i++) drawSpeck(ctx, sprite, 202, y - i * 9 * Math.min(1, fall * 2), 12 - i * 2, alpha * (1 - i * 0.25));
}

// Cold lights wandering about the Reaper and the graves.
const WISPS = Array.from({ length: 7 }, (_, i) => mote({
  x: 2190 + i * 95, y: randomBetween(1590, 1800), speed: randomBetween(0.16, 0.3), r: randomBetween(16, 26),
}));

function drawWisps(ctx, t) {
  const sprite = glowSprite(24, '140,226,255', SPECK_STOPS);
  WISPS.forEach(w => {
    const a = t * w.speed + w.phase;
    drawSpeck(ctx, sprite, w.x + 70 * Math.sin(a), w.y + 40 * Math.sin(a * 1.7), w.r,
      0.6 * smoothStep(0.5 + 0.7 * Math.sin(t * w.speed * 2.6 + w.phase * 2)));
  });
}

// Bubbles in the Sinner's bottle, and vapour off its cork.
const BUBBLES = Array.from({ length: 9 }, () => mote({ x: randomBetween(2735, 2783), seconds: randomBetween(1.8, 3.4), r: randomBetween(5, 9) }));
const VAPOUR = Array.from({ length: 7 }, () => mote({ x: randomBetween(2752, 2770), seconds: randomBetween(4, 6.5), r: randomBetween(11, 18) }));

// Someone walks past the shack's lower windows.
const shackShadow = occasional([8, 16], [14, 34], 3.4);

function drawSinner(ctx, t) {
  const bubble = glowSprite(24, '255,190,250', SPECK_STOPS);
  BUBBLES.forEach(b => {
    const age = (b.offset + t / b.seconds) % 1;
    drawSpeck(ctx, bubble, b.x + 4 * Math.sin(t * 4 + b.phase), 526 - 66 * age, b.r * (0.6 + 0.4 * age), 0.85 * Math.sin(Math.PI * age));
  });
  const vapour = glowSprite(24, '232,96,214', SPECK_STOPS);
  VAPOUR.forEach(v => {
    const age = (v.offset + t / v.seconds) % 1;
    drawSpeck(ctx, vapour, v.x + 26 * age * Math.sin(t * 0.9 + v.phase), 415 - 130 * age, v.r * (0.6 + age), 0.4 * Math.sin(Math.PI * age));
  });

  const into = secondsInto(shackShadow, t);
  if (into === null) return;
  const x = 2525 + 145 * into / shackShadow.seconds;
  const shade = glowSprite(40, '3,2,2', [[0, 1], [0.6, 0.95], [1, 0]]);
  ctx.globalAlpha = 0.95;
  ctx.drawImage(shade, x - 17, 186 + 2 * Math.sin(into * 9), 34, 68);
}

function drawFallenSpecks(ctx, t) {
  drawSpores(ctx, t);
  drawWidow(ctx, t);
  drawWisps(ctx, t);
  drawSinner(ctx, t);
}

// ── The Harvest Terror's feathers ──────────────────────────────
// Shaken loose as a gust reaches it, they tumble off with the wind.
const FEATHER_SVG = '<svg viewBox="-10 -40 20 80"><path d="M0,-38 C9,-22 9,8 1,28 L0,40 L-1,28 C-9,10 -8,-20 0,-38 Z"/><path class="feather-shaft" d="M0,-32 L0,40"/></svg>';
let feathersShed = false; // by the gust now blowing

function shedFeathers() {
  feathersShed = true;
  if (getActiveMapKey() !== 'wickermoor') return;
  const sky = document.getElementById('wickermoor-sky');
  const downwind = gustFront.x < 0 ? [-620, -200] : [-60, 130]; // the map ends just to its right
  for (let i = 0; i < 9; i++) {
    const el = document.createElement('div');
    el.className = 'feather';
    el.innerHTML = FEATHER_SVG;
    const vars = {
      '--x': randomBetween(2710, 2930), '--y': randomBetween(600, 960),
      '--dx': randomBetween(...downwind), '--dy': randomBetween(260, 620),
      '--spin': `${randomBetween(-300, 300)}deg`, '--turn': `${randomBetween(0, 360)}deg`,
      '--d': `${randomBetween(3.5, 6)}s`, '--delay': `${randomBetween(0, 0.7)}s`,
    };
    Object.entries(vars).forEach(([k, v]) => el.style.setProperty(k, v));
    el.addEventListener('animationend', e => { if (e.target === el) el.remove(); });
    sky.appendChild(el);
  }
}
