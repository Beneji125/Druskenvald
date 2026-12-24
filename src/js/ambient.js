// Atmosphere: the living title screen (embers, mist, the goat's eyes), the
// blinking eyes and passing crow on the night maps, and the flight through
// the mist into Wickermoor Hollow.
//
// All of it is decoration, and none of it runs for visitors who ask their
// system for reduced motion (see prefersReducedMotion in js/util.js, and the
// prefers-reduced-motion block in styles.css). Movement is transform and
// opacity only, so the browser does it without repainting the maps.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// ── Mist ───────────────────────────────────────────────────────
// A small strip of cloudy noise that repeats sideways without a seam and
// fades out at its top and bottom. Drawn once, then shared by the title
// screen and the Hollow's entrance as the CSS image var(--mist).
function buildMistTexture() {
  const W = 384, H = 160;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(W, H);
  const smooth = v => v * v * (3 - 2 * v);

  // Layers of random values on ever finer grids, blended between points.
  const octaves = [[3, 2, 0.5], [6, 5, 0.27], [12, 10, 0.15], [24, 20, 0.08]].map(([cols, rows, weight]) => ({
    cols, rows, weight,
    values: Array.from({ length: cols * (rows + 2) }, () => Math.random()),
  }));
  for (let y = 0; y < H; y++) {
    const envelope = smooth(1 - Math.abs(y / (H - 1) * 2 - 1));
    for (let x = 0; x < W; x++) {
      let n = 0;
      for (const { cols, rows, weight, values } of octaves) {
        const gx = x / W * cols, gy = y / H * rows;
        const x0 = Math.floor(gx), y0 = Math.floor(gy);
        const x1 = (x0 + 1) % cols; // wraps round, so the strip repeats
        const fx = smooth(gx - x0), fy = smooth(gy - y0);
        const top = values[y0 * cols + x0] * (1 - fx) + values[y0 * cols + x1] * fx;
        const bottom = values[(y0 + 1) * cols + x0] * (1 - fx) + values[(y0 + 1) * cols + x1] * fx;
        n += weight * (top * (1 - fy) + bottom * fy);
      }
      const i = (y * W + x) * 4;
      image.data[i] = 172; image.data[i + 1] = 190; image.data[i + 2] = 198;
      image.data[i + 3] = 255 * envelope * smooth(clamp01((n - 0.3) / 0.45));
    }
  }
  ctx.putImageData(image, 0, 0);
  document.documentElement.style.setProperty('--mist', `url(${canvas.toDataURL()})`);
}

// ── Title screen ───────────────────────────────────────────────
// Positions are in the cover art's own pixels (2200 × 1393). The .title-art
// box lies exactly over the art however the screen crops it (styles.css).
const TITLE_ART = { W: 2200, H: 1393 };
const TITLE_EMBERS = 36;
const TITLE_BONFIRE = { x: 1650, y: 880, spread: 110 };
const TITLE_GOAT_EYES = [{ x: 742, y: 463, r: 42 }, { x: 797, y: 479, r: 34 }, { x: 704, y: 505, r: 30 }];

function buildTitleScene() {
  const art = document.getElementById('title-art');
  if (!art || prefersReducedMotion()) return;
  buildMistTexture();
  const between = (lo, hi) => lo + Math.random() * (hi - lo);
  const place = (className, x, y, vars) => {
    const el = document.createElement('span');
    el.className = className;
    el.style.left = `${x / TITLE_ART.W * 100}%`;
    el.style.top = `${y / TITLE_ART.H * 100}%`;
    Object.entries(vars).forEach(([k, v]) => el.style.setProperty(k, v));
    art.appendChild(el);
  };

  TITLE_GOAT_EYES.forEach(eye => place('title-eye', eye.x, eye.y, { '--s': eye.r * 2 }));
  place('title-fire', TITLE_BONFIRE.x, TITLE_BONFIRE.y - 60, { '--s': 620 });
  for (let i = 0; i < TITLE_EMBERS; i++) {
    const seconds = between(5, 11);
    const { x, y, spread } = TITLE_BONFIRE;
    place('title-ember', x + between(-spread, spread), y + between(-70, 40), {
      '--s': between(5, 11).toFixed(1),
      '--dx': between(-190, 190).toFixed(0),
      '--sway': between(-60, 60).toFixed(0),
      '--dy': (-between(330, 760)).toFixed(0),
      '--d': `${seconds.toFixed(1)}s`,
      // Negative, so the embers are already in the air when the page opens.
      '--delay': `${(-Math.random() * seconds).toFixed(1)}s`,
    });
  }
}
buildTitleScene();

// ── Blinking eyes ──────────────────────────────────────────────
// The map lights that are a creature's eyes close for a moment every so
// often. Eyes of one creature share the part of their name matched here, and
// so blink together. (Other lights near them, like the Kackles' lanterns or
// the Reaper's, burn on.)
const EYE_LIGHT_RE = /^(?:Wolf|Owl_\d+|Horned_King|Crooked_Queen)_Light|^.*_Eye/;
const BLINK_SECONDS = 0.45;

function setupBlinkingEyes() {
  const blinks = {};
  Object.values(MAP_LAYERS).forEach(layer => layer.lights.forEach(light => {
    const creature = light.name?.match(EYE_LIGHT_RE)?.[0];
    if (creature) light._blink = blinks[creature] ??= { at: 2 + Math.random() * 8 };
  }));
}

// How open a light's eyes are at animation time `t`, from 0 to 1 — always 1
// for a light that isn't an eye. The lighting loop multiplies its strength
// by this, so a closed eye sinks into the darkness.
function eyeOpenness(light, t) {
  if (light.glow) return light.glow(); // an easter egg's (js/eggs.js) fades in and out
  const blink = light._blink;
  if (!blink || t < blink.at || prefersReducedMotion()) return 1;
  const p = (t - blink.at) / BLINK_SECONDS;
  if (p >= 1) {
    // Now and then a second blink follows straight away.
    blink.at = t + (Math.random() < 0.2 ? 0.15 : 4 + Math.random() * 9);
    return 1;
  }
  if (p < 0.25) return 1 - p / 0.25;
  return p < 0.5 ? 0 : (p - 0.5) / 0.5;
}

// ── The crow ───────────────────────────────────────────────────
// Every minute or so a crow flies across the Crooked Moon. It's black on the
// near-black night, so it's really only seen against the moon's glow.
const CROW_FIRST_MS = 12000;
const CROW_SVG = `<svg viewBox="0 0 120 80">
  <path class="crow-wing crow-wing-far" d="M52,40 C56,26 62,12 78,3 C76,10 78,12 84,10 C80,16 82,18 88,18 C82,23 82,26 86,28 C78,31 72,36 70,42 Z"/>
  <path d="M2,42 C8,38 14,37 18,35 C24,30 32,32 37,36 C48,35 64,37 76,42 C88,43 102,42 116,47 C108,48 106,49 112,53 C102,52 100,53 103,57 C92,53 82,50 74,49 C62,53 44,52 34,46 C28,45 22,44 18,42 C12,42 8,42 2,42 Z"/>
  <path class="crow-wing" d="M42,40 C42,24 46,9 58,0 C58,7 61,9 67,5 C64,12 67,14 73,12 C69,18 72,21 78,20 C72,26 73,30 78,31 C70,35 68,40 66,45 Z"/>
</svg>`;

function startCrows() {
  setTimeout(crowTick, CROW_FIRST_MS);
}

function crowTick() {
  setTimeout(crowTick, 40000 + Math.random() * 50000);
  // Only at night or dusk, with the main map in view.
  if (document.hidden || lightModeOn || prefersReducedMotion() || isCodexOpen() || getActiveMapKey() !== 'main') return;
  flyCrow();
}

function flyCrow() {
  const sky = document.getElementById('main-sky');
  if (!sky || sky.firstChild) return;
  const crow = document.createElement('div');
  crow.className = 'crow';
  crow.innerHTML = CROW_SVG;
  // Map pixels: from the dark right of the moon to the map's left edge.
  const y = 200 + Math.random() * 170;
  crow.style.setProperty('--y0', y.toFixed(0));
  crow.style.setProperty('--y1', (y - 40 - Math.random() * 90).toFixed(0));
  crow.addEventListener('animationend', e => { if (e.target === crow) crow.remove(); });
  sky.appendChild(crow);
}

// ── Into the Hollow ────────────────────────────────────────────
// Choosing Wickermoor on the main map flies down into it: the map zooms in
// on the Hollow as mist closes over it, the maps change places behind the
// mist, and it parts over Wickermoor. Every other way in (links, search,
// Back) still switches at once through openWickermoor().
const HOLLOW_APPROACH_MS = 1200;
const HOLLOW_REVEAL_MS = 1700;
const HOLLOW_APPROACH_ZOOM = 5;      // times the current zoom…
const HOLLOW_APPROACH_MAX_SCALE = 9; // …up to this scale
const HOLLOW_MAP_WAIT_MS = 4000;     // longest the mist waits for the map image

// The entrance now playing, if any: its animations, and how to stop it.
let hollowEntrance = null;

function beginHollowPhase(phase) {
  const mist = document.getElementById('hollow-mist');
  mist.className = phase;
  hollowEntrance = { phase, animations: [] };
  return hollowEntrance;
}

function endHollowEntrance() {
  if (!hollowEntrance) return;
  hollowEntrance.animations.forEach(a => a.cancel());
  hollowEntrance = null;
  document.getElementById('hollow-mist').className = '';
  HOLLOW_SKIP_EVENTS.forEach(type => document.removeEventListener(type, endHollowEntrance, true));
}

function enterHollow(d) {
  if (hollowEntrance?.phase === 'approach') return; // already on the way
  const mist = document.getElementById('hollow-mist');
  if (!mist || prefersReducedMotion() || !mist.animate) { openWickermoor(); return; }
  endHollowEntrance();
  loadWickermoorMap();

  // Zoom so the Hollow ends up in the middle of the screen.
  const b = mapFitBox('main');
  const { scale, tx, ty } = zoomState.main;
  const bounds = shapeBoundsFromD(d);
  const fit = b.mw / MAP_LAYERS.main.CW;
  const x = b.offX + (bounds.minX + bounds.maxX) / 2 * fit;
  const y = b.offY + (bounds.minY + bounds.maxY) / 2 * fit;
  const s = Math.min(scale * HOLLOW_APPROACH_ZOOM, HOLLOW_APPROACH_MAX_SCALE);
  const entrance = beginHollowPhase('approach');
  entrance.animations.push(
    getZoomLayerEl('main').animate([
      { transform: `translate(${tx}px, ${ty}px) scale(${scale})` },
      { transform: `translate(${b.W / 2 - x * s}px, ${b.H / 2 - y * s}px) scale(${s})` },
    ], { duration: HOLLOW_APPROACH_MS, easing: 'cubic-bezier(0.55, 0, 0.75, 0.6)', fill: 'forwards' }),
    ...animateMist(HOLLOW_APPROACH_MS, {
      banks: [{ opacity: 0 }, { opacity: 0, offset: 0.1 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }],
      veil: [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1, offset: 0.95 }, { opacity: 1 }],
      grow: [1, 1.6],
    }),
  );

  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const mapReady = document.getElementById('wickermoor-map-img').decode().catch(() => {});
  Promise.all([wait(HOLLOW_APPROACH_MS), Promise.race([mapReady, wait(HOLLOW_MAP_WAIT_MS)])]).then(() => {
    // Something else (a panel opened from the search, Back) may have ended it.
    if (hollowEntrance !== entrance) return;
    openWickermoor(); // ends the approach
    revealHollow();
  });
}

// Any touch of the map or keyboard clears the last of the mist at once, so
// it never holds anyone up.
const HOLLOW_SKIP_EVENTS = ['pointerdown', 'wheel', 'keydown'];

function revealHollow() {
  const { scale, tx, ty } = zoomState.wickermoor;
  const { W, H } = mapFitBox('wickermoor');
  const from = 1.3; // starts a little closer, about the middle of the screen
  const entrance = beginHollowPhase('reveal');
  const settle = getZoomLayerEl('wickermoor').animate([
    { transform: `translate(${W / 2 - (W / 2 - tx) * from}px, ${H / 2 - (H / 2 - ty) * from}px) scale(${scale * from})` },
    { transform: `translate(${tx}px, ${ty}px) scale(${scale})` },
  ], { duration: HOLLOW_REVEAL_MS, easing: 'cubic-bezier(0.2, 0.7, 0.25, 1)' });
  entrance.animations.push(settle, ...animateMist(HOLLOW_REVEAL_MS, {
    banks: [{ opacity: 1 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }],
    veil: [{ opacity: 1 }, { opacity: 1, offset: 0.2 }, { opacity: 0, offset: 0.65 }, { opacity: 0 }],
    grow: [1.6, 2.6],
  }));
  settle.onfinish = endHollowEntrance;
  HOLLOW_SKIP_EVENTS.forEach(type => document.addEventListener(type, endHollowEntrance, true));
}

// Fades the banks of mist and the solid veil behind them (which is what
// hides the maps changing places), while the banks grow past the viewer.
function animateMist(duration, { banks, veil, grow: [from, to] }) {
  const [veilEl, ...bankEls] = document.getElementById('hollow-mist').children;
  const timing = { duration, easing: 'linear', fill: 'forwards' };
  return [
    veilEl.animate(veil, timing),
    ...bankEls.flatMap((bank, i) => [
      bank.animate(banks, timing),
      bank.firstElementChild.animate([
        { transform: `scale(${from + i * 0.2})` },
        { transform: `scale(${to + i * 0.6})` },
      ], timing),
    ]),
  ];
}
