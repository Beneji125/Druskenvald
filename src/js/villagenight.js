// The village map in the dark: windows that light up and go out with the
// hours, lanterns in front of the houses, smoke from the chimneys and sparks
// at the smithy. The houses are VILLAGE_LIGHTS in data/village-lights.json.
//
// The darkness and the glows are drawn by the night lighting
// (js/lighting.js), as on the other maps; the panes and the lantern posts
// are a drawing laid over it, so that they stay sharp.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// When a house's windows are lit, by its `lit` in the data. The village
// sleeps and works by its own clock: midday is only dusk. In the witching
// hour nothing burns but the baker's ovens and one light, in the attic of the
// Crooked House.
const VILLAGE_LIT = {
  always: ['twilight', 'dusk', 'nightfall', 'evening', 'midnight'],
  home: ['twilight', 'nightfall', 'evening'],
  owl: ['nightfall', 'evening', 'midnight'],
  shop: ['twilight', 'dusk', 'nightfall'],
  late: ['dusk', 'nightfall', 'evening', 'midnight'],
  school: ['twilight', 'dusk'],
  bakery: ['witching', 'twilight', 'dusk', 'nightfall'],
  forge: ['twilight', 'dusk', 'nightfall', 'evening'],
  inn: ['twilight', 'dusk', 'nightfall', 'evening', 'midnight'],
  estate: ['nightfall', 'evening', 'midnight'],
  attic: ['nightfall', 'evening', 'midnight', 'witching'],
  church: ['nightfall', 'evening', 'midnight'],
};
// The lamplighter puts out every other lantern at midnight, and the rest
// before the witching hour.
const VILLAGE_LAMPS_LIT = [['nightfall', 'evening', 'midnight'], ['nightfall', 'evening']];

// Every light on the village map: a house's windows share a `group`, which
// comes on and goes out as one, a little before or after its neighbours.
const villageGroups = [];

function buildVillageLights() {
  const lights = [];
  let lamps = 0;
  const group = lit => {
    const g = { lit, on: 0, wait: Math.random() * 3.5, el: null };
    villageGroups.push(g);
    return g;
  };
  VILLAGE_LIGHTS.forEach(house => {
    const candles = house.candles || [];
    if (house.windows.length || candles.length) {
      house.group = group(VILLAGE_LIT[house.lit]);
      house.windows.forEach(([x, y, w, h]) => lights.push({
        name: 'Window', x, y, r: 13 + (w + h) / 3, tier: 'flavor', color: '#ffbe5a', group: house.group, tintExempt: true,
      }));
      candles.forEach(([x, y]) => lights.push({ name: 'Candle', x, y: y - 5, r: 25, tier: 'flavor', color: '#ffb347', group: house.group, tintExempt: true }));
    }
    house.lampGroups = house.lamps.map(([x, y]) => {
      const g = group(VILLAGE_LAMPS_LIT[lamps++ % 2]);
      lights.push({ name: 'Lamp', x, y: y - 20, r: 46, tier: 'minor', color: '#ffb347', group: g, tintExempt: true });
      return g;
    });
  });
  return lights;
}

MAP_LAYERS.village = {
  CW: VILLAGE_MAP.width, CH: VILLAGE_MAP.height,
  lightingCanvasId: 'village-lighting-canvas',
  lights: buildVillageLights(),
  hasMoon: false,
};

// ── The drawing over the darkness ──────────────────────────────
// A window is its middle, width, height, and how far its right side sits
// below its left.
function windowPath([x, y, w, h, slope]) {
  const l = x - w / 2, r = x + w / 2, t = y - h / 2, b = y + h / 2, s = slope / 2;
  return `M${l},${t - s} ${r},${t + s} ${r},${b + s} ${l},${b - s}Z`;
}

// The bars across the bigger ones.
function windowBars([x, y, w, h, slope]) {
  const bars = [];
  if (w >= 7) bars.push(`M${x},${y - h / 2}V${y + h / 2}`);
  if (h >= 7) bars.push(`M${x - w / 2},${y - slope / 2}L${x + w / 2},${y + slope / 2}`);
  return bars.join('');
}

function villageNightHtml() {
  const { width, height } = VILLAGE_MAP;
  const houses = VILLAGE_LIGHTS.filter(house => house.group).map(house => `<g class="village-windows" data-group="${villageGroups.indexOf(house.group)}">
    <path d="${house.windows.map(windowPath).join('')}"/><path class="village-bars" d="${house.windows.map(windowBars).join('')}"/>
    ${(house.candles || []).map(([x, y]) => `<path d="M${x - 1.5},${y}V${y - 5}H${x + 1.5}V${y}Z M${x},${y - 11}Q${x + 3.5},${y - 6} ${x},${y - 5.5}Q${x - 3.5},${y - 6} ${x},${y - 11}Z"/>`).join('')}
  </g>`);
  const lamps = VILLAGE_LIGHTS.flatMap(house => house.lamps.map(([x, y], i) => `<g class="village-lamp" transform="translate(${x} ${y})">
    <path class="village-post" d="M0,0V-15M-4,0H4M-3.5,-15H3.5M-3,-25L0,-29L3,-25Z"/>
    <path class="village-flame" data-group="${villageGroups.indexOf(house.lampGroups[i])}" d="M-3,-25H3L2.4,-15.5H-2.4Z"/>
  </g>`));
  return `<canvas id="village-lighting-canvas" width="${Math.round(width * LIGHTING_RESOLUTION)}" height="${Math.round(height * LIGHTING_RESOLUTION)}"></canvas>
    <svg class="village-night" viewBox="0 0 ${width} ${height}" aria-hidden="true">${houses.join('')}${lamps.join('')}</svg>
    <div class="map-sky" aria-hidden="true"><div id="village-sky"></div></div>`;
}

// Once the map is on the page.
function setupVillageNight() {
  document.querySelectorAll('.village-night [data-group]').forEach(el => { villageGroups[el.dataset.group].el = el; });
  watchMouseLight(document.getElementById('village-view'));
}

// ── Each frame ─────────────────────────────────────────────────
let villageHour = null; // the hour the lights were last told about
let villageHourAt = 0;
let villageTime = 0;

function updateVillageLights(t) {
  const seconds = clampNum(t - villageTime, 0, 0.2);
  villageTime = t;
  // On opening the map, or without motion, the lights are simply on or off.
  const atOnce = villageHour === null || prefersReducedMotion();
  if (villageHour !== lightingMode) { villageHour = lightingMode; villageHourAt = t; }
  villageGroups.forEach(g => {
    const target = g.lit.includes(lightingMode) ? 1 : 0;
    if (!atOnce && t - villageHourAt < g.wait) return;
    const on = atOnce ? target : clampNum(g.on + (target ? 1 : -1) * seconds * 2.5, 0, 1);
    if (on === g.on && g.shown) return;
    g.on = on;
    g.shown = true;
    if (g.el) g.el.style.opacity = on;
  });
}

// Windows burn steadily, lanterns and candles like any other flame.
function villageLightLevel(light, t) {
  if (light.name === 'Window' && prefersReducedMotion()) return light.group.on * 0.93;
  if (light.name === 'Window') return light.group.on * (0.93 + 0.05 * Math.sin(t * 1.1 + light.x));
  return light.group.on * flameLevel(light._flicker, t) * windOn(light);
}

const CHIMNEYS = [
  { x: 145, y: 1264, lit: 'forge', size: 1.5 }, { x: 395, y: 1330, lit: 'late', size: 1 }, { x: 612, y: 1304, lit: 'inn', size: 1.3 },
  { x: 866, y: 1030, lit: 'bakery', size: 1.4 }, { x: 675, y: 952, lit: 'home', size: 1 }, { x: 254, y: 1140, lit: 'late', size: 1 },
  { x: 1303, y: 1412, lit: 'home', size: 1 }, { x: 1235, y: 1118, lit: 'shop', size: 1 }, { x: 378, y: 1652, lit: 'home', size: 1 },
  { x: 1243, y: 1656, lit: 'late', size: 1 }, { x: 1114, y: 1272, lit: 'home', size: 1 }, { x: 945, y: 1248, lit: 'shop', size: 1 },
];
const SMOKE_PUFFS = 7;
const FORGE = { x: 192, y: 1392 };
const FORGE_SPARKS = Array.from({ length: 12 }, () => ({
  offset: Math.random(), seconds: randomBetween(1.2, 2.6), dx: randomBetween(-34, 40), rise: randomBetween(26, 75), r: randomBetween(3, 5),
}));

function drawVillageSpecks(ctx, t) {
  // The warmth of each light, on top of the darkness it has cleared.
  MAP_LAYERS.village.lights.forEach(light => {
    if (light._level < 0.02 || light.glow) return; // (not an easter egg's)
    const lamp = light.name === 'Lamp';
    drawSpeck(ctx, glowSprite(60, lamp ? '255,150,50' : '255,178,72', DARK_GLOW_STOPS), light.x, light.y, lamp ? 74 : light.r * 1.7, (lamp ? 0.34 : 0.4) * light._level);
  });
  if (prefersReducedMotion()) return;

  const smoke = glowSprite(60, '150,150,165', DARK_GLOW_STOPS);
  CHIMNEYS.forEach((c, n) => {
    if (!VILLAGE_LIT[c.lit].includes(lightingMode)) return;
    for (let i = 0; i < SMOKE_PUFFS; i++) {
      const age = (i / SMOKE_PUFFS + t / 9 + n * 0.37) % 1;
      drawSpeck(ctx, smoke, c.x + 46 * age * age + 6 * Math.sin(t * 0.6 + i * 2 + n), c.y - 86 * age * c.size, (6 + 20 * age) * c.size, 0.2 * Math.sin(Math.PI * Math.sqrt(age)));
    }
  });
  if (VILLAGE_LIT.forge.includes(lightingMode)) {
    const glow = 0.4 + 0.12 * Math.sin(t * 2.1) + 0.06 * Math.sin(t * 7);
    drawSpeck(ctx, glowSprite(60, '255,96,28', DARK_GLOW_STOPS), FORGE.x, FORGE.y, 58, glow);
    const spark = glowSprite(24, '255,196,96', SPECK_STOPS);
    FORGE_SPARKS.forEach(s => {
      const age = (s.offset + t / s.seconds) % 1;
      drawSpeck(ctx, spark, FORGE.x + s.dx * age, FORGE.y - s.rise * age * (2 - age), s.r, 1 - age);
    });
  }
}
