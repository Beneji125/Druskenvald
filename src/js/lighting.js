// Map layers and the night lighting: darkness overlay, flickering
// settlement lights, the Crooked Moon's glow, colour tints, light mode, and
// the hover reveal of a province/location's shape.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// One entry per map layer — lets the lighting/hover-reveal system below
// (originally built for just the main map) drive either layer generically
// instead of hardcoding element ids and a single lights array. CW/CH must
// match each map image's actual pixel size (and the matching <svg
// viewBox="0 0 CW CH">), since that's the coordinate space every light x/y
// and hotspot `d` string is expressed in.
const MAP_LAYERS = {
  main: {
    CW: 3000, CH: 1953,
    lightingCanvasId: 'lighting-canvas',
    tintCanvasId: 'tint-canvas',
    hoverCanvasId: 'hover-canvas',
    mapImgId: 'main-map-img',
    lights: SETTLEMENT_LIGHTS,
    hasMoon: true,
    // The main map's lights lean on the original, more understated look —
    // see the wickermoor layer's comment for what this controls.
    tintMultiplier: 1,
  },
  wickermoor: {
    CW: 3000, CH: 1951,
    lightingCanvasId: 'wickermoor-lighting-canvas',
    tintCanvasId: 'wickermoor-tint-canvas',
    hoverCanvasId: 'wickermoor-hover-canvas',
    mapImgId: 'wickermoor-map-img',
    lights: WICKERMOOR_LIGHTS,
    hasMoon: false, // no "Moon" path was traced in this map's source .xcf
    // Controls peak alpha (0..1ish, see renderLightingForLayer) of the
    // colored light drawn onto this layer's dedicated tint-canvas, which
    // sits above the map art with CSS mix-blend-mode:color — so unlike a
    // plain translucent overlay, this genuinely replaces the hue of
    // whatever's beneath it (map art + darkness) rather than just washing
    // a faint tint on top, which is what makes a light actually read as
    // casting colored light instead of just hinting at a color. Wickermoor
    // leans on distinct per-location identity colors more than the main
    // map does, so it gets a much stronger value here.
    tintMultiplier: 8,
  },
};

// The darkness and tint canvases are drawn at a fraction of the map's
// resolution and stretched to full size by CSS. Everything on them is soft
// (gradients and blurred glows), so the difference can't be seen — but it
// cuts the pixels repainted and re-uploaded to the GPU every frame 16x,
// which is most of what the animation costs (the drawing code itself is
// cheap; pushing two full 3000px canvases to the screen is not). Drawing still happens in map coordinates: each frame sets a
// matching scale transform first.
const LIGHTING_RESOLUTION = 1 / 4;

// One-time canvas buffer sizing — separate from the per-frame render so the
// animation loop doesn't need to touch canvas.width/height every tick.
function setupCanvasSizes() {
  Object.values(MAP_LAYERS).forEach(layer => {
    [layer.lightingCanvasId, layer.tintCanvasId].forEach(id => {
      const canvas = document.getElementById(id);
      if (!canvas) return;
      canvas.width  = Math.round(layer.CW * LIGHTING_RESOLUTION);
      canvas.height = Math.round(layer.CH * LIGHTING_RESOLUTION);
    });
    // The hover reveal canvas draws the map art itself, so it needs full
    // resolution — it's sized on first use instead (see showProvinceReveal),
    // so a map nobody hovers over never allocates its ~23 MB buffer.
  });
}

// Tuned once here and reused both when building the pre-rendered shape-glow
// caches below and when rendering (must match, or the cache won't look like
// what a live blur at the "real" tier radius would have produced).
const TIER_BLUR = { capital: 45, minor: 35, flavor: 28 };

// Parses the min/max x/y out of one of our own generated "M x,y C x,y x,y
// x,y ..." path strings. Safe to assume every number is part of an x,y pair
// in sequence, since that's the only shape these `d` strings ever take
// (see extract_xcf.py's path_to_svg_d) — and since a cubic Bezier curve
// always lies within the convex hull of its control points, the bounding
// box of every coordinate mentioned (anchors *and* control points) is
// guaranteed to be a superset of the curve's actual extent.
function shapeBoundsFromD(d) {
  const nums = d.match(/-?\d+(?:\.\d+)?/g).map(Number);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < nums.length; i += 2) {
    if (nums[i] < minX) minX = nums[i];
    if (nums[i] > maxX) maxX = nums[i];
    if (nums[i + 1] < minY) minY = nums[i + 1];
    if (nums[i + 1] > maxY) maxY = nums[i + 1];
  }
  return { minX, minY, maxX, maxY };
}

// Pre-renders a filled+blurred shape to a small offscreen canvas just once,
// instead of re-running the (comparatively expensive) canvas blur filter on
// every animation frame. Per-frame rendering then just needs a cheap
// drawImage() modulated by globalAlpha for the flicker, rather than
// recomputing the blur ~24 times a second — this is what was making the
// animation loop noticeably slower once a couple of lights had large traced
// shapes instead of simple points.
//
// `scale` (default 1) grows the shape itself, about its own center, before
// blurring — used to make a light's reveal genuinely bigger (a larger hole
// in the darkness) without touching blurPx/tier, since more blur alone
// dilutes a small shape's peak opacity instead of just widening it (see the
// blurPx comment in setupLightFlicker).
function buildShapeGlowCache(d, blurPx, fillStyle, CW, CH, scale = 1, res = LIGHTING_RESOLUTION) {
  const b = shapeBoundsFromD(d);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const halfW = (b.maxX - b.minX) / 2 * scale;
  const halfH = (b.maxY - b.minY) / 2 * scale;
  const pad = blurPx * 3; // a canvas blur's visible falloff spreads roughly this far
  const x0 = Math.max(0, Math.floor(cx - halfW - pad));
  const y0 = Math.max(0, Math.floor(cy - halfH - pad));
  const x1 = Math.min(CW, Math.ceil(cx + halfW + pad));
  const y1 = Math.min(CH, Math.ceil(cy + halfH + pad));

  // Rendered at the lighting canvases' reduced resolution (`res`); x/y/w/h
  // say where it goes in map coordinates.
  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.ceil((x1 - x0) * res));
  off.height = Math.max(1, Math.ceil((y1 - y0) * res));
  const octx = off.getContext('2d');
  octx.scale(res, res);
  octx.translate(-x0, -y0);
  if (scale !== 1) {
    octx.translate(cx, cy);
    octx.scale(scale, scale);
    octx.translate(-cx, -cy);
  }
  octx.filter = `blur(${blurPx * res}px)`; // filter radius is in canvas pixels
  octx.fillStyle = fillStyle;
  octx.fill(new Path2D(d));

  return { canvas: off, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// A light's soft round glow, pre-rendered once as a small sprite instead of
// building a new radial gradient for every light on every frame. `stops`
// are [offset, alpha] pairs; the flicker is applied per frame through
// globalAlpha, which scales every stop together exactly as the old
// per-frame gradients did. Sprites are shared between lights with the same
// size and colour.
const glowSpriteCache = new Map();

function glowSprite(radius, rgb, stops) {
  const key = `${radius}|${rgb}|${stops}`;
  if (glowSpriteCache.has(key)) return glowSpriteCache.get(key);
  const px = Math.max(2, Math.ceil(radius * LIGHTING_RESOLUTION));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px * 2;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(px, px, 0, px, px, px);
  stops.forEach(([offset, alpha]) => g.addColorStop(offset, `rgba(${rgb},${alpha})`));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, px * 2, px * 2);
  glowSpriteCache.set(key, canvas);
  return canvas;
}

const TIER_RADIUS_MULT = { capital: 2.6, minor: 2.0, flavor: 1.8 };
const TIER_STRENGTH    = { capital: 0.9, minor: 0.75, flavor: 0.65 };
const DARK_GLOW_STOPS  = [[0, 1], [0.3, 0.75], [0.65, 0.35], [1, 0]];
// Tint falls from a0 at the centre to a1 = a0 × 0.039/0.094 at 60%.
const TINT_GLOW_STOPS  = [[0, 1], [0.6, 0.039 / 0.094], [1, 0]];

// Assigns each light (across every map layer) its own randomized (but fixed
// for the session) flicker parameters, so all the torches/hearths/lanterns
// flicker independently instead of pulsing in unison. Also pre-renders the
// blurred glow caches for any light traced as a full shape (see
// buildShapeGlowCache).
function setupLightFlicker() {
  Object.values(MAP_LAYERS).forEach(layer => {
    layer.lights.forEach(light => {
      light._rgb = hexToRgb(light.color);
      light._flicker = randomFlicker();
      if (light.shape) {
        // A shape's own traced size can be smaller than (or comparable to)
        // its tier's blur radius — e.g. a single small icon rather than a
        // whole building. Canvas blur conserves total "ink" rather than
        // just softening edges, so blurring a shape by roughly its own size
        // dilutes its peak opacity well below the tier's nominal strength,
        // making it look dim no matter how high the tier goes. `blurPx`
        // lets an individual light opt out of the shared tier blur and use
        // a smaller value sized to its own shape, keeping a strong, mostly
        // undiluted core. Only set where needed; every other light is
        // unaffected.
        const blur = light.blurPx ?? (TIER_BLUR[light.tier] ?? 30);
        const scale = light.glowScale ?? 1;
        const { r: cr, g: cg, b: cb } = light._rgb;
        light._glowDark = buildShapeGlowCache(light.shape, blur, 'rgba(0,0,0,1)', layer.CW, layer.CH, scale);
        light._glowTint = buildShapeGlowCache(light.shape, blur * 0.55, `rgba(${cr},${cg},${cb},1)`, layer.CW, layer.CH, scale);
      } else {
        preparePointLight(light);
      }
    });
  });
}

// The speeds (radians a second) and starting points of one flame's waves —
// see flameLevel.
function randomFlicker() {
  const wave = (lo, hi) => ({ speed: lo + Math.random() * (hi - lo), phase: Math.random() * Math.PI * 2 });
  return { sway: wave(1.4, 2.4), lick: wave(3.6, 5.8), dance: wave(8, 12), flutter: wave(17, 24), gust: wave(0.5, 0.9) };
}

function preparePointLight(light) {
  const { r: cr, g: cg, b: cb } = light._rgb;
  light._darkR = light.r * (TIER_RADIUS_MULT[light.tier] ?? 1.8);
  light._tintR = light._darkR * 0.55;
  light._darkSprite = glowSprite(light._darkR, '0,0,0', DARK_GLOW_STOPS);
  light._tintSprite = glowSprite(light._tintR, `${cr},${cg},${cb}`, TINT_GLOW_STOPS);
}

// A light that isn't part of the map's art and can come, go and move (the
// party's lantern, see js/route.js): add it to its layer's `lights`, and
// change its x and y freely.
function movableLight({ x = 0, y = 0, r, color, tier = 'capital' }) {
  const light = { x, y, r, color, tier, _rgb: hexToRgb(color), _flicker: randomFlicker() };
  preparePointLight(light);
  return light;
}

// How brightly a flame burns at time `t`, around 1. Waves of different speeds
// add up to a level that never visibly repeats: a slow sway, quicker licks,
// and a fast flutter that comes and goes, as if in a draught. (Waves rather
// than per-frame randomness, which would jitter.) The curve at the end keeps
// a flame near its full strength most of the time, with softer dips below
// it, and tops out where the strongest lights reach full opacity (0.9 ×
// 1.11), so none of them flattens off at its brightest.
const STEADY_FLAME = 0.97; // the middle of the range

function flameLevel(flicker, t) {
  if (prefersReducedMotion()) return STEADY_FLAME;
  const wave = ({ speed, phase }) => Math.sin(t * speed + phase);
  const n = 0.38 * wave(flicker.sway) + 0.30 * wave(flicker.lick) + 0.20 * wave(flicker.dance)
          + 0.12 * wave(flicker.flutter) * (0.5 + 0.5 * wave(flicker.gust));
  const low = (1 - n) / 2; // 0 at its brightest, 1 at its dimmest
  return 1.11 - 0.56 * low * low;
}

// A brighter flame also throws its light a little further. This is how much
// of its brightness change a light's size follows.
const FLAME_REACH = 0.22;

// Draws a light's glow, reaching as far as its flame is burning high.
function drawGlow(ctx, sprite, x, y, w, h, level) {
  const grow = 1 + (level - STEADY_FLAME) * FLAME_REACH;
  ctx.drawImage(sprite, x + w * (1 - grow) / 2, y + h * (1 - grow) / 2, w * grow, h * grow);
}

// Slow, gentle single-wave pulse for the Crooked Moon — fits its "ever-
// shifting, unexplained" lore better than a flame-like flicker.
function moonPulseMultiplier(t) {
  if (prefersReducedMotion()) return 1;
  return 1 + 0.15 * Math.sin(t * 0.5); // ~12.6s period, ±15% swing
}

// Draws one frame of the darkness + moon (if any) + lights onto the given
// layer's lighting canvas, at animation time `t` (seconds since the loop
// started). Called continuously — must clearRect first since each pass
// re-composites semi-transparent layers that would otherwise compound frame
// over frame. The colour tint is on a canvas of its own, and can be left as it
// was (`withTint` false) to save half the work: see lightingAnimationTick.
function renderLightingForLayer(layerKey, t, withTint = true) {
  const layer = MAP_LAYERS[layerKey];
  const CW = layer.CW, CH = layer.CH;
  const canvas = document.getElementById(layer.lightingCanvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  // Draw in map coordinates onto the reduced-resolution buffer.
  ctx.setTransform(LIGHTING_RESOLUTION, 0, 0, LIGHTING_RESOLUTION, 0, 0);

  ctx.clearRect(0, 0, CW, CH);
  updateNight(t); // wind, headlight, lightning: js/nightfall.js

  // Step 1 — darkness base: near-black at night; at dusk a thinner veil
  // shading from violet sky (top) to a last amber glow (bottom).
  if (lightingMode === 'dusk') {
    const sky = ctx.createLinearGradient(0, 0, 0, CH);
    sky.addColorStop(0, 'rgba(18, 8, 30, 0.84)');
    sky.addColorStop(0.55, 'rgba(26, 10, 22, 0.78)');
    sky.addColorStop(1, 'rgba(52, 22, 8, 0.70)');
    ctx.fillStyle = sky;
  } else {
    ctx.fillStyle = 'rgba(4, 4, 7, 0.92)';
  }
  ctx.globalAlpha = 1 - 0.3 * lightningGlow;
  ctx.fillRect(0, 0, CW, CH);
  ctx.globalAlpha = 1;

  // Step 2 — cut holes with destination-out
  ctx.globalCompositeOperation = 'destination-out';

  // Moon: glow confined to roughly the moon glyph's own footprint, slightly
  // elliptical, gently pulsing in size and strength. The gradient and the
  // fill shape are both defined as plain circles in a vertically-squashed
  // coordinate space (via translate+scale) rather than a circular gradient
  // under an ctx.ellipse() fill — createRadialGradient is always isotropic,
  // so squashing only the fill shape (not the gradient) would clip the
  // ellipse's top/bottom edge before the gradient had faded to zero there,
  // producing a hard edge instead of the same soft falloff as the other
  // (circular) lights.
  if (layer.hasMoon) {
    (function() {
      const moonX = 363, moonY = 299;
      const pulse = moonPulseMultiplier(t);
      const r = 390 * pulse;
      ctx.save();
      ctx.translate(moonX, moonY);
      ctx.scale(1, 0.88);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0,    `rgba(0,0,0,${clamp01(1 * pulse).toFixed(3)})`);
      g.addColorStop(0.15, `rgba(0,0,0,${clamp01(1 * pulse).toFixed(3)})`);
      g.addColorStop(0.45, `rgba(0,0,0,${clamp01(0.65 * pulse).toFixed(3)})`);
      g.addColorStop(0.75, `rgba(0,0,0,${clamp01(0.25 * pulse).toFixed(3)})`);
      g.addColorStop(1,    'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    })();
  }

  // Lights — each punches its own soft hole in the darkness, flickering
  // like torchlight/hearthfire. Most are simple point markers (a plain
  // radial gradient); a light traced as a full shape in the source .xcf
  // instead gets `light.shape` (an SVG path `d` string) and its glow
  // follows that outline, via the pre-rendered caches from
  // setupLightFlicker()/buildShapeGlowCache() — just a cheap drawImage
  // modulated by globalAlpha per frame, not a live blur.
  layer.lights.forEach(light => {
    const level = light._level = lightLevel(light, t);
    light._open = eyeOpenness(light, t);
    ctx.globalAlpha = clamp01((TIER_STRENGTH[light.tier] ?? 0.7) * level) * light._open;
    if (light.shape) {
      const c = light._glowDark;
      drawGlow(ctx, c.canvas, c.x, c.y, c.w, c.h, level);
    } else {
      const r = light._darkR;
      drawGlow(ctx, light._darkSprite, light.x - r, light.y - r, r * 2, r * 2, level);
    }
  });
  if (!prefersReducedMotion()) {
    drawMouseLight(ctx, layerKey, t);
    drawLanternPool(ctx, layerKey, t);
    drawAura(ctx, layerKey, false);
  }
  ctx.globalAlpha = 1;

  // Step 3 — reset composite mode (this canvas is reused every frame, and
  // Step 1 of the *next* frame needs a plain fillRect, not one still under
  // destination-out from this frame's Step 2)
  ctx.globalCompositeOperation = 'source-over';
  drawNightSpecks(ctx, layerKey, t); // sparks and dust

  // Step 4 — colour tint, communicating each light's actual assigned color.
  // Drawn onto a *separate* canvas (layer.tintCanvasId) stacked above the
  // map art with CSS mix-blend-mode:color, rather than onto this darkness
  // canvas: a canvas's own globalCompositeOperation can only blend against
  // content already drawn on that same canvas, so drawing the tint here
  // (in the "holes" that Step 2 already made transparent) could only ever
  // plain-alpha-blend against nothing — it can't reach the separate <img>
  // element beneath to actually replace its hue. CSS mix-blend-mode, by
  // contrast, blends this whole element against everything in the stacking
  // context below it (map art *and* this darkness canvas), swapping hue at
  // each pixel's own alpha while preserving what's underneath's luminosity
  // — which is what makes a light read as actually casting colored light,
  // not just a translucent wash sitting on top of the map's own colors.
  if (!withTint) return;
  const tintCanvas = document.getElementById(layer.tintCanvasId);
  if (!tintCanvas) return;
  const tctx = tintCanvas.getContext('2d');
  tctx.setTransform(LIGHTING_RESOLUTION, 0, 0, LIGHTING_RESOLUTION, 0, 0);
  tctx.clearRect(0, 0, CW, CH);

  const tintMult = layer.tintMultiplier ?? 1;
  layer.lights.forEach(light => {
    // A handful of plain settlement torches/lanterns are meant to stay
    // "uncolored" — just the darkness-punch reveal of the map art's own
    // painted color, with no assigned identity hue recolouring it — rather
    // than every light on the map reading as a deliberately colored one.
    if (light.tintExempt) return;

    const level = light._level;
    tctx.globalAlpha = clamp01(0.094 * level * tintMult) * light._open;
    if (light.shape) {
      const c = light._glowTint;
      drawGlow(tctx, c.canvas, c.x, c.y, c.w, c.h, level);
    } else {
      const r = light._tintR;
      drawGlow(tctx, light._tintSprite, light.x - r, light.y - r, r * 2, r * 2, level);
    }
  });
  drawAura(tctx, layerKey, true);
  tctx.globalAlpha = 1;
}

// Throttled requestAnimationFrame loop driving renderLightingForLayer() for
// whichever map layer is currently active. Pauses (skips redraws, but keeps
// ticking so it resumes smoothly) whenever the tab isn't in the foreground,
// "light mode" is on, or the Codex covers the map, since the
// darkness/moon/light animation is invisible in all three cases.
// Each redraw waits for a whole number of screen refreshes, always the same
// number: when some last three and others four, the flicker looks as if it
// lags, however fast it is. FRAME_SLACK is what allows that, by accepting a
// refresh that arrives just short of the interval.
const SMOOTH_FRAME_INTERVAL = 1000 / 30;
const SLOW_FRAME_INTERVAL = 1000 / 15;
const FRAME_SLACK = 4;
// A device that takes longer than this between refreshes (in ms, averaged
// over a few seconds, so a moment's loading doesn't count) gets the slower flicker for the rest of the visit.
const STRUGGLING_REFRESH_GAP = 25;
let lightingFrameInterval = SMOOTH_FRAME_INTERVAL;
let averageRefreshGap = 1000 / 60;
let lastRefreshTime = 0;
let lightingFrameCount = 0;
let lastLightingView = '';
let lightingAnimationRunning = false;
let lightingAnimationStart = null;
let lastLightingRenderTime = 0;

// Lighting mode, cycled by the 🌙 button: "night" (full darkness), "dusk"
// (a softer twilight veil, lights still flickering) and "day" — light
// mode, which removes the overlay entirely so the map shows exactly as
// drawn. A display preference: kept across switching maps and remembered
// between visits (see restoreLightMode, called on entering).
const LIGHTING_MODES = ['night', 'dusk', 'day'];
const LIGHTING_MODE_INFO = {
  night: { icon: '🌙', label: 'Night' },
  dusk:  { icon: '🌆', label: 'Dusk' },
  day:   { icon: '☀️', label: 'Day (no darkness)' },
};
const LIGHTING_MODE_STORAGE_KEY = 'druskenvald_lighting_mode';
const LEGACY_LIGHT_MODE_STORAGE_KEY = 'druskenvald_light_mode';
let lightingMode = 'night';
let lightModeOn = false; // true in "day" mode, when the render loop pauses

function restoreLightMode() {
  let saved = store.get(LIGHTING_MODE_STORAGE_KEY);
  // Earlier versions only had an on/off light mode.
  if (!saved && store.get(LEGACY_LIGHT_MODE_STORAGE_KEY) === 'true') saved = 'day';
  setLightingMode(LIGHTING_MODES.includes(saved) ? saved : 'night');
}

function cycleLightingMode() {
  const next = LIGHTING_MODES[(LIGHTING_MODES.indexOf(lightingMode) + 1) % LIGHTING_MODES.length];
  setLightingMode(next);
  store.set(LIGHTING_MODE_STORAGE_KEY, next);
}

function setLightingMode(mode) {
  lightingMode = mode;
  lightModeOn = mode === 'day';
  document.body.dataset.lighting = mode; // for styles that depend on it
  const btn = document.getElementById('light-mode-btn');
  if (btn) {
    const info = LIGHTING_MODE_INFO[mode];
    const nextInfo = LIGHTING_MODE_INFO[LIGHTING_MODES[(LIGHTING_MODES.indexOf(mode) + 1) % LIGHTING_MODES.length]];
    btn.textContent = info.icon;
    btn.classList.toggle('active', mode !== 'night');
    const title = `Lighting: ${info.label}. Click for ${nextInfo.label.toLowerCase()}.`;
    btn.title = title;
    btn.setAttribute('aria-label', title);
  }
  if (lightModeOn) {
    closeDarkEyes();
    Object.values(MAP_LAYERS).forEach(layer => {
      const canvas = document.getElementById(layer.lightingCanvasId);
      // (Reset the frame's scale transform first, or only part would clear.)
      if (canvas) { const c = canvas.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, canvas.width, canvas.height); }
      // Otherwise this stays frozen with whatever colour patches it last
      // had — the render loop (which normally repaints it every frame)
      // returns early while light mode is on.
      const tintCanvas = document.getElementById(layer.tintCanvasId);
      if (tintCanvas) { const c = tintCanvas.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, tintCanvas.width, tintCanvas.height); }
    });
  }
  // Night/dusk need no explicit redraw here — the animation loop picks up
  // the new mode (and resumes, if it was paused for day) on its next tick.
}

function watchRefreshRate(timestamp) {
  const gap = timestamp - lastRefreshTime;
  lastRefreshTime = timestamp;
  if (gap > 100) return; // the tab was in the background, or something loaded
  averageRefreshGap += (gap - averageRefreshGap) * 0.01;
  if (averageRefreshGap > STRUGGLING_REFRESH_GAP) lightingFrameInterval = SLOW_FRAME_INTERVAL;
}

function lightingAnimationTick(timestamp) {
  requestAnimationFrame(lightingAnimationTick);
  watchRefreshRate(timestamp);

  if (document.hidden) return;
  if (lightModeOn) return;
  // The Codex covers the whole map — nothing to animate behind it.
  if (typeof isCodexOpen === 'function' && isCodexOpen()) return;
  if (timestamp - lastLightingRenderTime < lightingFrameInterval - FRAME_SLACK) return;

  lastLightingRenderTime = timestamp;
  if (lightingAnimationStart === null) lightingAnimationStart = timestamp;
  // The tint's changes are too faint to need every frame, except the first
  // after changing maps or lighting modes, when its canvas may be empty.
  const view = `${getActiveMapKey()} ${lightingMode}`;
  const withTint = lightingFrameCount++ % 2 === 0 || view !== lastLightingView;
  lastLightingView = view;
  renderLightingForLayer(getActiveMapKey(), (timestamp - lightingAnimationStart) / 1000, withTint);
}

function startLightingAnimation() {
  if (lightingAnimationRunning) return;
  lightingAnimationRunning = true;
  setupLightFlicker();
  setupBlinkingEyes();
  startCrows();
  setupMouseLight();
  startEyesInTheDark();
  requestAnimationFrame(lightingAnimationTick);
}

// Pending hideProvinceReveal() clear, if any, per layer — tracked so a fast
// re-hover (moving onto this or another hotspot before the fade-out
// finishes) can cancel it. Without this, the stale clear fires ~280ms later
// and wipes out whatever new reveal is currently showing, making the new
// hotspot flash and go dark even though the mouse never left it. (In
// practice only one layer is ever interactive at a time — the other is
// `pointer-events:none` while hidden — but keying by layer avoids relying
// on that.)
const hoverRevealHideTimeouts = {};

// Clip to the given province/location shape and draw that layer's map image
// through it, leaving all other pixels transparent so surrounding darkness
// is unaffected, then fade in. Called on mouseenter.
function showProvinceReveal(layerKey, dString) {
  const layer = MAP_LAYERS[layerKey];
  const hc = document.getElementById(layer.hoverCanvasId);
  const mapImg = document.getElementById(layer.mapImgId);
  if (!hc || !mapImg) return;

  if (hoverRevealHideTimeouts[layerKey] != null) {
    clearTimeout(hoverRevealHideTimeouts[layerKey]);
    hoverRevealHideTimeouts[layerKey] = null;
  }

  const CW = layer.CW, CH = layer.CH;
  if (hc.width !== CW || hc.height !== CH) { hc.width = CW; hc.height = CH; }
  const ctx = hc.getContext('2d');

  ctx.clearRect(0, 0, CW, CH);
  ctx.save();
  const shape = new Path2D(dString);
  ctx.clip(shape);
  ctx.drawImage(mapImg, 0, 0, CW, CH);
  ctx.restore();

  hc.style.opacity = '1';
  noticeFallen(dString);
}

// Fade the hover canvas out and clear it. Called on mouseleave.
function hideProvinceReveal(layerKey) {
  const layer = MAP_LAYERS[layerKey];
  const hc = document.getElementById(layer.hoverCanvasId);
  if (!hc) return;
  hc.style.opacity = '0';
  noticeFallen(null);
  if (hoverRevealHideTimeouts[layerKey] != null) clearTimeout(hoverRevealHideTimeouts[layerKey]);
  // Clear after the CSS transition completes (250ms)
  hoverRevealHideTimeouts[layerKey] = setTimeout(() => {
    const ctx = hc.getContext('2d');
    ctx.clearRect(0, 0, hc.width, hc.height);
    hoverRevealHideTimeouts[layerKey] = null;
  }, 280);
}
