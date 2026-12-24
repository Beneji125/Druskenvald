// The clickable map of Wickermoor Village: its places (VILLAGE_PLACES in
// data/village.json) with a card about each, and the way into the bookstore.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// The ways in, on Wickermoor Village's own panel once it's unlocked.
function villageButtonsHtml(id) {
  if (id !== 'wm_village') return '';
  return `<div class="village-doors">
    <button class="wm-track-btn" data-action="openVillage">Walk the village map</button>
    <button class="wm-track-btn" data-action="openBookshop">Browse the antique bookstore</button>
  </div>`;
}

// ── The map ───────────────────────────────────────────────────────
// How wide the map can be drawn, in pixels. The first is the least that
// keeps the names readable; it starts there, or as wide as the screen up
// to the picture's own size.
const VILLAGE_WIDTHS = [900, 1200, 1500, 2100];
let villageZoom = 0;

function openVillage() {
  const view = document.getElementById('village-view');
  const wasOpen = isPanelOpen('village');
  if (!view.firstElementChild) {
    view.innerHTML = villageMapHtml();
    setupVillageNight();
  }
  villageHour = null; // no lighting up one by one on the way in
  closeVillagePlace();
  document.getElementById('village').classList.add('open');
  villageZoom = Math.max(0, VILLAGE_WIDTHS.findLastIndex(w => w <= Math.min(view.clientWidth, VILLAGE_MAP.width)));
  sizeVillage();
  centreVillageOn(760, 1200);
  afterPanelOpened('village', view, wasOpen);
  syncUrl();
}

function closeVillage() {
  const wasOpen = isPanelOpen('village');
  document.getElementById('village').classList.remove('open');
  afterPanelClosed('village', wasOpen);
  if (wasOpen) syncUrl();
}

function villageMapHtml() {
  const { image, width, height } = VILLAGE_MAP;
  const place = p => `<g class="village-place" role="button" tabindex="0" aria-label="${escAttr(p.name)}" data-action="openVillagePlace" data-place="${escAttr(p.id)}">
    <path d="${escAttr(p.shape)}"/>
    ${p.label ? `<text x="${p.at[0]}" y="${p.at[1]}">${escHtml(p.label)}</text>` : ''}
  </g>`;
  return `<div class="village-map">
    <img src="${escAttr(image)}" width="${width}" height="${height}" alt="" draggable="false">
    ${villageNightHtml()}
    <svg class="village-places" viewBox="0 0 ${width} ${height}">${VILLAGE_PLACES.map(place).join('')}</svg>
  </div>`;
}

function sizeVillage() {
  document.querySelector('.village-map').style.width = `${VILLAGE_WIDTHS[villageZoom]}px`;
  document.getElementById('village-smaller').setAttribute('aria-disabled', villageZoom === 0);
  document.getElementById('village-larger').setAttribute('aria-disabled', villageZoom === VILLAGE_WIDTHS.length - 1);
}

// Scrolls a point of the picture to the middle of the view, or of the part
// `below` leaves uncovered (a card along the bottom of a phone).
function centreVillageOn(x, y, below = 0) {
  const view = document.getElementById('village-view');
  const scale = VILLAGE_WIDTHS[villageZoom] / VILLAGE_MAP.width;
  view.scrollLeft = x * scale - view.clientWidth / 2;
  view.scrollTop = y * scale - (view.clientHeight - below) / 2;
}

function zoomVillage(by) {
  const view = document.getElementById('village-view');
  const scale = VILLAGE_WIDTHS[villageZoom] / VILLAGE_MAP.width;
  const x = (view.scrollLeft + view.clientWidth / 2) / scale;
  const y = (view.scrollTop + view.clientHeight / 2) / scale;
  villageZoom = clampNum(villageZoom + by, 0, VILLAGE_WIDTHS.length - 1);
  sizeVillage();
  centreVillageOn(x, y);
}

// ── A place's card ────────────────────────────────────────────────
function openVillagePlace(id) {
  const place = VILLAGE_PLACES.find(p => p.id === id);
  if (!place) return;
  const card = document.getElementById('village-card');
  // Only the people this visitor's party has met.
  const met = metCodexIds('npc');
  const people = (place.people || []).filter(p => met.includes(p));
  const { action } = place;
  card.innerHTML = `<button class="book-close" data-action="closeVillagePlace" title="Close" aria-label="Close">✕</button>
    <h2>${escHtml(place.name)}</h2>
    <p>${escHtml(place.text)}</p>
    ${action ? `<button class="wm-track-btn" data-action="${escAttr(action.do)}">${escHtml(action.label)}</button>` : ''}
    ${people.length ? `<div class="village-people">${people.map(villagePersonHtml).join('')}</div>` : ''}`;
  card.hidden = false;
  card.scrollTop = 0;
  card.setAttribute('aria-label', place.name);
  markVillagePlace(id);
  card.focus({ preventScroll: true });
  // On a phone the card covers the bottom of the map: keep the place above it.
  const spot = document.querySelector('.village-place.current path').getBoundingClientRect();
  if (card.getBoundingClientRect().left === 0 && spot.bottom > card.getBoundingClientRect().top) {
    const view = document.getElementById('village-view').getBoundingClientRect();
    document.getElementById('village-view').scrollTop += spot.top + spot.height / 2 - (view.top + card.getBoundingClientRect().top) / 2;
  }
}

function villagePersonHtml(id) {
  const image = visiblePortrait(NPCS[id]);
  return `<button class="village-person" data-npc="${escAttr(id)}">${image ? `<img src="${escAttr(image)}" alt="">` : ''}${escHtml(NPCS[id].name)}</button>`;
}

// Whether there was a card to close.
function closeVillagePlace() {
  const card = document.getElementById('village-card');
  if (card.hidden) return false;
  const place = document.querySelector('.village-place.current');
  card.hidden = true;
  markVillagePlace(null);
  place?.focus({ preventScroll: true });
  return true;
}

function markVillagePlace(id) {
  document.querySelectorAll('.village-place').forEach(g => g.classList.toggle('current', g.dataset.place === id));
}

// ── Mouse and keyboard ────────────────────────────────────────────
// Touch scrolls the map by itself; a mouse drags it. A drag that ends on a
// place isn't a click on it.
(() => {
  const view = document.getElementById('village-view');
  let drag = null;
  let dragged = false;
  view.addEventListener('pointerdown', e => {
    dragged = false;
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, left: view.scrollLeft, top: view.scrollTop };
  });
  window.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!dragged && Math.hypot(dx, dy) < 5) return;
    dragged = true;
    view.classList.add('dragging');
    view.scrollLeft = drag.left - dx;
    view.scrollTop = drag.top - dy;
  });
  const drop = () => { drag = null; view.classList.remove('dragging'); };
  window.addEventListener('pointerup', drop);
  window.addEventListener('pointercancel', drop);
  view.addEventListener('click', e => {
    if (dragged) { dragged = false; e.stopPropagation(); }
    else if (!e.target.closest('.village-place')) closeVillagePlace();
  });
  // The places aren't real buttons, so Enter and Space need a hand.
  view.addEventListener('keydown', e => {
    const place = e.target.closest?.('.village-place');
    if (!place || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    openVillagePlace(place.dataset.place);
  });
})();
