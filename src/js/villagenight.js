// The village map in the dark: windows that light up and go out with the
// hours, candles in the church, smoke from the chimneys and sparks
// at the smithy. The houses are VILLAGE_LIGHTS in data/village-lights.json.
//
// The darkness and the glows are drawn by the night lighting
// (js/lighting.js), as on the other maps; the panes and the candles
// are a drawing laid over it, so that they stay sharp.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// When a house's windows are lit, by its `lit` in the data. The village
// sleeps and works by its own clock: midday is only dusk. At midnight, the hour
// the map opens at, every house is lit; in the witching hour only the bakery,
// the attic of the Crooked House and the Old Pyemether House.
const VILLAGE_LIT = {
  always: ['twilight', 'dusk', 'nightfall', 'evening', 'midnight'],
  home: ['twilight', 'nightfall', 'evening', 'midnight'],
  owl: ['nightfall', 'evening', 'midnight'],
  shop: ['twilight', 'dusk', 'nightfall', 'midnight'],
  late: ['dusk', 'nightfall', 'evening', 'midnight'],
  school: ['twilight', 'dusk', 'midnight'],
  bakery: ['witching', 'twilight', 'dusk', 'nightfall', 'midnight'],
  forge: ['twilight', 'dusk', 'nightfall', 'evening', 'midnight'],
  inn: ['twilight', 'dusk', 'nightfall', 'evening', 'midnight'],
  estate: ['nightfall', 'evening', 'midnight'],
  attic: ['witching'],
  pyemether: ['witching'],
  church: ['nightfall', 'evening', 'midnight'],
};

// Every light on the village map: a house's windows share a `group`, which
// comes on and goes out as one, a little before or after its neighbours.
const villageGroups = [];

function buildVillageLights() {
  const lights = [];
  const group = lit => {
    const g = { lit, on: 0, wait: Math.random() * 3.5, el: null };
    villageGroups.push(g);
    return g;
  };
  VILLAGE_LIGHTS.forEach(house => {
    const candles = house.candles || [];
    if (house.windows.length || candles.length) {
      house.group = group(VILLAGE_LIT[house.lit]);
      house.windows.map(windowBox).forEach(({ x, y, w, h }) => lights.push({
        name: 'Window', x, y, r: 19 + (w + h) / 3, tier: 'flavor', color: house.color || '#ffb248', strong: !!house.color, group: house.group, tintExempt: true,
      }));
      candles.forEach(([x, y]) => lights.push({ name: 'Candle', x, y: y - 5, r: 25, tier: 'flavor', color: '#ffb347', group: house.group, tintExempt: true }));
    }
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
// A window is the outline of its glass, traced from the map: "x,y x,y ...",
// and " / " between its panes, which leaves the wood of the frame dark.
function windowPath(outline) {
  return outline.split(' / ').map(pane => `M${pane}Z`).join('');
}

// The middle of a window and its size, for the light it gives.
function windowBox(outline) {
  const points = outline.split(' / ').join(' ').split(' ').map(p => p.split(',').map(Number));
  const [left, top] = [0, 1].map(i => Math.min(...points.map(p => p[i])));
  const [right, bottom] = [0, 1].map(i => Math.max(...points.map(p => p[i])));
  return { x: (left + right) / 2, y: (top + bottom) / 2, w: right - left, h: bottom - top };
}

function villageNightHtml() {
  const { width, height } = VILLAGE_MAP;
  const houses = VILLAGE_LIGHTS.filter(house => house.group).map(house => `<g class="village-windows"${house.color ? ` style="fill:${escAttr(house.color)}"` : ''} data-group="${villageGroups.indexOf(house.group)}">
    <path d="${house.windows.map(windowPath).join('')}"/>
    ${(house.candles || []).map(([x, y]) => `<path d="M${x - 1.5},${y}V${y - 5}H${x + 1.5}V${y}Z M${x},${y - 11}Q${x + 3.5},${y - 6} ${x},${y - 5.5}Q${x - 3.5},${y - 6} ${x},${y - 11}Z"/>`).join('')}
  </g>`);
  return `<canvas id="village-lighting-canvas" width="${Math.round(width * LIGHTING_RESOLUTION)}" height="${Math.round(height * LIGHTING_RESOLUTION)}"></canvas>
    <svg class="village-night" viewBox="0 0 ${width} ${height}" aria-hidden="true">${houses.join('')}</svg>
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

// Windows burn steadily, candles like any other flame.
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
    const { r, g, b } = light._rgb;
    drawSpeck(ctx, glowSprite(60, `${r},${g},${b}`, DARK_GLOW_STOPS), light.x, light.y, light.r * 1.7, (light.strong ? 0.6 : 0.3) * light._level);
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
