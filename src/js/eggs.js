// The maps' easter eggs (EGGS in data/eggs.json): small things in the art
// that do something when clicked, with a line about it. The figures were cut
// out of the maps by source-assets/easter-eggs/cut.py. While one moves, a
// picture of what's behind it covers the original; afterwards both go, and
// the map is as it was.
//
// They lie under the maps' darkness, like the art, so at night each brings a
// light of its own for as long as it lasts. For visitors who ask for reduced
// motion only the light and the line show.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

const EGGS_STORAGE_KEY = 'druskenvald_eggs_found';
const EGG_NOTE_MS = 6500;

const eggsPlaying = new Set();
let eggNoteTimer = null;

// ── Where to click ─────────────────────────────────────────────
// On top of the clickable places, so one lying inside a place can be reached.
function eggSpotsHtml(mapKey) {
  return EGGS.filter(egg => egg.map === mapKey).map(({ id, spot: [x, y, r] }) =>
    `<circle class="map-egg" cx="${x}" cy="${y}" r="${r}" role="button" tabindex="0" aria-label="A detail on the map" data-action="playEgg" data-egg="${escAttr(id)}"/>`).join('');
}

// Called for the two big maps on entering, and for the village's when it's
// first opened.
function addEggs(mapKey, svg) {
  svg.insertAdjacentHTML('beforeend', eggSpotsHtml(mapKey));
  svg.querySelectorAll('.map-egg').forEach(spot => {
    // Fetches the pictures as the mouse arrives, so the click isn't kept waiting.
    spot.addEventListener('pointerenter', () => loadEggArt(findEgg(spot.dataset.egg)), { once: true });
    // Not real buttons, so Enter and Space need a hand.
    spot.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      playEgg(spot.dataset.egg);
    });
  });
}

const findEgg = id => EGGS.find(egg => egg.id === id);

// ── Playing one ────────────────────────────────────────────────
async function playEgg(id) {
  const egg = findEgg(id);
  if (!egg || justPanned || eggsPlaying.has(id)) return;
  eggsPlaying.add(id);
  const app = document.getElementById('app');
  app.classList.add('egg-playing'); // see styles.css
  if (egg.map !== 'village') {
    // A tap may have left a place lit up.
    armedHotspot = null;
    hideTooltip();
    hideProvinceReveal(egg.map);
  }
  showEggNote(egg);
  const light = lightEgg(egg);
  let scene = null;
  if (!prefersReducedMotion()) {
    await loadEggArt(egg);
    scene = document.createElement('div');
    scene.className = 'egg';
    scene.style.setProperty('--d', `${egg.seconds}s`);
    scene.innerHTML = eggSceneHtml(egg);
    document.getElementById(`eggs-${egg.map}`).appendChild(scene);
  }
  setTimeout(() => {
    scene?.remove();
    if (light) MAP_LAYERS[egg.map].lights.splice(MAP_LAYERS[egg.map].lights.indexOf(light), 1);
    eggsPlaying.delete(id);
    app.classList.toggle('egg-playing', eggsPlaying.size > 0);
  }, egg.seconds * 1000);
}

// ── What moves ─────────────────────────────────────────────────
const eggArtNames = egg => [...egg.pieces.map(p => p.art), ...(egg.behind ? [egg.behind] : [])];
const eggFiles = name => Object.keys(EGG_ART[name]).map(kind => `eggs/${name}${kind === 'behind' ? '-behind' : ''}.webp`);

function loadEggArt(egg) {
  return Promise.all(eggArtNames(egg).flatMap(eggFiles).map(src => {
    const img = new Image();
    img.src = src;
    return img.decode().catch(() => {}); // the line and the light still show
  }));
}

// Positions and sizes are map pixels; styles.css turns them into screen ones.
const eggBox = ([x, y, w, h]) => `--x:${x};--y:${y};--w:${w};--h:${h}`;

function eggSceneHtml(egg) {
  const behind = eggArtNames(egg).filter(name => EGG_ART[name].behind).map(name =>
    `<img class="egg-part egg-behind${egg.pieces.some(p => p.move === 'vanish') ? ' egg-vanish' : ''}" src="eggs/${name}-behind.webp" alt="" style="${eggBox(EGG_ART[name].behind)}">`);
  const figures = egg.pieces.filter(p => EGG_ART[p.art].figure).map(p => {
    const box = EGG_ART[p.art].figure;
    const [px, py] = p.pivot || [box[0] + box[2] / 2, box[1] + box[3] / 2];
    const style = `${eggBox(box)};--px:${px - box[0]};--py:${py - box[1]};--angle:${p.angle || 0}deg;--dx:${p.by?.[0] || 0};--dy:${p.by?.[1] || 0}`;
    return `${p.thread ? `<i class="egg-part egg-thread" style="${eggBox(box)}"></i>` : ''}
      <div class="egg-part egg-${p.move}${p.flap ? ' egg-flap' : ''}" style="${style}"><img src="eggs/${p.art}.webp" alt=""></div>`;
  });
  return behind.join('') + figures.join('') + (egg.extra ? EGG_EXTRAS[egg.extra](egg) : '');
}

// Things that aren't in the art.
const EGG_EXTRAS = {
  petals: egg => Array.from({ length: 8 }, (_, i) => {
    const [x, y] = egg.spot;
    return `<i class="egg-part egg-petal" style="${eggBox([x + randomBetween(-24, 18), y + randomBetween(-16, 12), 13, 9])};--dx:${randomBetween(-55, 55)};--dy:${randomBetween(90, 165)};--turn:${randomBetween(-320, 320)}deg;--wait:${i * 0.09}s"></i>`;
  }).join(''),
  candle: egg => `<svg class="egg-part egg-candle" viewBox="0 0 20 40" style="${eggBox([egg.at[0] - 7, egg.at[1] - 28, 14, 28])}">
    <path d="M6,18 C6,16 14,16 14,18 L14.5,37 C12,39.5 8,39.5 5.5,37 Z" fill="#d8c69c" stroke="#2a2014" stroke-width="1.3"/>
    <path d="M12,17.5 L12.4,25 C12.4,27 10.8,27 10.8,25 L10.6,18 Z" fill="#eee0bb"/>
    <path d="M10,17 L10,13.5" stroke="#2a2014" stroke-width="1.2"/>
    <path class="egg-flame" d="M10,2 C13.5,7 14,9.5 13,12 C12,14.6 8,14.6 7,12 C6,9.5 8.5,7 10,2 Z" fill="#ffc34d" stroke="#d9771e" stroke-width="0.9"/>
  </svg>`,
  crow: egg => `<div class="egg-part egg-crow" style="${eggBox([egg.at[0] - 27, egg.at[1] - 18, 54, 36])}">${CROW_SVG}</div>`,
  eyes: egg => `<svg class="egg-part egg-eyes" viewBox="-8 -5 16 10" style="${eggBox([egg.at[0] - 8, egg.at[1] - 5, 16, 10])}">
    <ellipse cx="-1.7" cy="0" rx="1.15" ry="1.5"/><ellipse cx="1.7" cy="0.2" rx="1.15" ry="1.5"/>
  </svg>`,
};

// ── Its light, at night ────────────────────────────────────────
function lightEgg(egg) {
  if (!egg.light) return null;
  const [r, color] = egg.light;
  const light = movableLight({ r, color });
  [light.x, light.y] = egg.spot;
  const start = performance.now();
  light.glow = () => {
    const into = (performance.now() - start) / 1000;
    return smoothStep(into / 0.4) * smoothStep((egg.seconds - into) / 0.8);
  };
  MAP_LAYERS[egg.map].lights.push(light);
  return light;
}

// ── The line about it, and how many have been found ────────────
function foundEggs() {
  try {
    const ids = JSON.parse(store.get(EGGS_STORAGE_KEY));
    return new Set(EGGS.map(egg => egg.id).filter(id => ids.includes(id)));
  } catch { return new Set(); }
}

function showEggNote(egg) {
  const found = foundEggs().add(egg.id);
  store.set(EGGS_STORAGE_KEY, JSON.stringify([...found]));
  const note = document.getElementById('egg-note');
  note.innerHTML = `<p>${escHtml(egg.words)}</p>
    <span>${found.size === EGGS.length ? `All ${EGGS.length} secrets found` : `Secrets found: ${found.size} of ${EGGS.length}`}</span>`;
  note.classList.add('show');
  clearTimeout(eggNoteTimer);
  eggNoteTimer = setTimeout(() => note.classList.remove('show'), EGG_NOTE_MS);
}
