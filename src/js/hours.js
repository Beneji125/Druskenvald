// The six hours of Druskenvald: how each lights the maps, which one it is
// now, and the clock that chooses between them.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// In the clock's order, starting at 7 in the morning; four hours each.
// `veil` is the colour laid over the map: at its top, just below the middle
// and at the bottom, each as red, green, blue and strength. `dark` hours are
// those when eyes open in the dark.
const HOURS = {
  twilight:  { name: 'Twilight Hour',  when: 'Morning, 7am–11am',      veil: [[30, 36, 92, 0.70], [54, 44, 116, 0.62], [98, 58, 122, 0.54]] },
  dusk:      { name: 'Dusk Hour',      when: 'Midday, 11am–3pm',       veil: [[24, 20, 28, 0.62], [44, 36, 34, 0.55], [92, 68, 28, 0.44]] },
  nightfall: { name: 'Nightfall Hour', when: 'Afternoon, 3pm–7pm',     veil: [[26, 14, 26, 0.80], [56, 24, 30, 0.72], [116, 48, 34, 0.60]], dark: true },
  evening:   { name: 'Evening Hour',   when: 'Evening, 7pm–11pm',      veil: [[6, 12, 24, 0.89], [8, 22, 32, 0.86], [18, 52, 46, 0.79]], dark: true },
  midnight:  { name: 'Midnight Hour',  when: 'Late night, 11pm–3am',   veil: [[4, 4, 7, 0.92], [4, 4, 7, 0.92], [4, 5, 10, 0.92]], dark: true },
  witching:  { name: 'Witching Hour',  when: 'Early morning, 3am–7am', veil: [[6, 8, 20, 0.92], [20, 10, 30, 0.89], [50, 22, 54, 0.80]], dark: true },
};
const HOUR_KEYS = Object.keys(HOURS);

// The hour it is where the visitor is.
function hourNow(date = new Date()) {
  return HOUR_KEYS[Math.floor(((date.getHours() + 24 - 7) % 24) / 4)];
}

// ── Choosing ───────────────────────────────────────────────────
// `chosenHour` is what the visitor picked: one of the hours (midnight, until
// they choose), 'now' (follow their own time of day), or 'day' — the maps
// exactly as drawn, with no lighting at all. It's remembered between visits.
// `lightingMode` is what that comes to at the moment: an hour, or 'day'.
const HOUR_STORAGE_KEY = 'druskenvald_hour';
const LEGACY_LIGHTING_STORAGE_KEYS = ['druskenvald_lighting_mode', 'druskenvald_light_mode'];
const FIRST_HOUR = 'midnight';
let chosenHour = FIRST_HOUR;
let lightingMode = 'midnight';
let lightModeOn = false; // true in 'day', when the render loop pauses

// Called on entering.
function restoreLightMode() {
  let saved = store.get(HOUR_STORAGE_KEY);
  // Earlier versions had night, dusk and day, or an on/off light mode. Only
  // a choice of day carries over.
  if (!saved && LEGACY_LIGHTING_STORAGE_KEYS.some(k => ['day', 'true'].includes(store.get(k)))) saved = 'day';
  chooseHour(saved);
  setInterval(applyHour, 20000); // the hour may change while the page is open
}

function chooseHour(hour) {
  chosenHour = hour === 'day' || hour === 'now' || HOURS[hour] ? hour : FIRST_HOUR;
  applyHour();
  updateClock();
}

// The clock's buttons.
function setHour(hour) {
  chooseHour(hour);
  store.set(HOUR_STORAGE_KEY, chosenHour);
  closeClock();
}

function applyHour() {
  const mode = chosenHour === 'now' ? hourNow() : chosenHour;
  if (mode === lightingMode && document.body.dataset.lighting) return;
  lightingMode = mode;
  lightModeOn = mode === 'day';
  document.body.dataset.lighting = mode; // for styles that depend on it
  updateClock();
  if (!HOURS[mode]?.dark) closeDarkEyes();
  if (!lightModeOn) return; // the animation loop picks up the new hour
  veilNow = null;
  Object.values(MAP_LAYERS).forEach(layer => {
    [layer.lightingCanvasId, layer.tintCanvasId].forEach(id => {
      const canvas = document.getElementById(id);
      if (!canvas) return;
      // (Reset the frame's scale transform first, or only part would clear.)
      const c = canvas.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
    });
  });
}

// ── The veil ───────────────────────────────────────────────────
// Eases from one hour's colours to the next's.
let veilNow = null; // like an hour's `veil`
let veilTime = 0;

function hourVeil(ctx, height, t) {
  const target = HOURS[lightingMode].veil;
  const seconds = clampNum(t - veilTime, 0, 0.2);
  veilTime = t;
  const step = veilNow && !prefersReducedMotion() ? 1 - Math.exp(-seconds * 1.8) : 1;
  veilNow = target.map((stop, i) => stop.map((v, j) => {
    const from = veilNow ? veilNow[i][j] : v;
    return from + (v - from) * step;
  }));
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  [0, 0.55, 1].forEach((at, i) => sky.addColorStop(at, `rgba(${veilNow[i].map(v => +v.toFixed(3)).join(',')})`));
  return sky;
}

// ── The clock ──────────────────────────────────────────────────
// The button on each map shows the hour on a small face; it opens the
// realm's own clock, where each hour can be picked.
function updateClock() {
  const drawn = lightingMode === 'day';
  const label = drawn ? 'The map as drawn' : `${HOURS[lightingMode].name}${chosenHour === 'now' ? ', by your own time of day' : ''}`;
  document.querySelectorAll('.clock-btn').forEach(btn => {
    btn.title = `${label}. Open the clock.`;
    btn.setAttribute('aria-label', btn.title);
    btn.classList.toggle('drawn', drawn);
    // Turned so that the hour's own slice of the face is the bright one.
    if (!drawn) btn.style.setProperty('--slice', HOUR_KEYS.indexOf(lightingMode) - 1);
  });
  document.querySelectorAll('#clock [data-hour]').forEach(btn => {
    btn.setAttribute('aria-pressed', btn.dataset.hour === chosenHour);
    btn.classList.toggle('current', btn.dataset.hour === lightingMode);
  });
  document.getElementById('clock').classList.toggle('drawn', drawn);
}

function openClock() {
  const clock = document.getElementById('clock');
  const wasOpen = isPanelOpen('clock');
  const picture = clock.querySelector('img');
  if (!picture.getAttribute('src')) picture.src = picture.dataset.src;
  clock.classList.add('open');
  afterPanelOpened('clock', document.getElementById('clock-face'), wasOpen);
  syncUrl();
}

function closeClock() {
  const wasOpen = isPanelOpen('clock');
  document.getElementById('clock').classList.remove('open');
  afterPanelClosed('clock', wasOpen);
  if (wasOpen) syncUrl();
}
