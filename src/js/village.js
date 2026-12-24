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
// It can be drawn at any width from the whole map in view to this, in pixels.
const VILLAGE_WIDEST = 2100;
const VILLAGE_ZOOM_STEP = 1.35; // one press of + or −
let villageWidth = 0; // 0: the whole map, however large that is on this screen

// It opens on the part with the houses: these rows of the picture. A narrow
// screen would show too little of them side by side at that size, so there
// the map is only as large as it takes to fill the screen.
const VILLAGE_HOUSES = { top: 790, bottom: 1985, middle: 760 };
function villageOpeningWidth() {
  const view = document.getElementById('village-view');
  const { width, height } = VILLAGE_MAP;
  const houses = view.offsetHeight * width / (VILLAGE_HOUSES.bottom - VILLAGE_HOUSES.top);
  const filling = Math.max(view.offsetWidth, view.offsetHeight * width / height);
  return Math.min(houses, filling, VILLAGE_WIDEST);
}

function openVillage() {
  const view = document.getElementById('village-view');
  const wasOpen = isPanelOpen('village');
  if (!view.firstElementChild) {
    view.innerHTML = villageMapHtml();
    setupVillageNight();
    addEggs('village', view.querySelector('.village-places'));
  }
  villageHour = null; // no lighting up one by one on the way in
  closeVillagePlace();
  document.getElementById('village').classList.add('open');
  villageWidth = villageOpeningWidth();
  sizeVillage();
  centreVillageOn(VILLAGE_HOUSES.middle, (VILLAGE_HOUSES.top + VILLAGE_HOUSES.bottom) / 2);
  afterPanelOpened('village', view, wasOpen);
  syncUrl();
}

function closeVillage() {
  const wasOpen = isPanelOpen('village');
  if (villageHasRoomBeside()) closeNpcPanel();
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
    <div class="egg-stage" aria-hidden="true"><div id="eggs-village"></div></div>
    ${villageNightHtml()}
    <svg class="village-places" viewBox="0 0 ${width} ${height}">${VILLAGE_PLACES.map(place).join('')}</svg>
  </div>`;
}

// The width at which the whole map just fits.
function villageFit() {
  const view = document.getElementById('village-view');
  return Math.floor(Math.min(view.offsetWidth, view.offsetHeight * VILLAGE_MAP.width / VILLAGE_MAP.height));
}

function villageScale() {
  return (villageWidth || villageFit()) / VILLAGE_MAP.width;
}

function sizeVillage() {
  document.querySelector('.village-map').style.width = `${villageWidth || villageFit()}px`;
  document.getElementById('village-smaller').setAttribute('aria-disabled', !villageWidth);
  document.getElementById('village-larger').setAttribute('aria-disabled', villageWidth === VILLAGE_WIDEST);
  fitVillageNames();
}

// Keeps the names readable on a small map: they're never drawn smaller than
// this many pixels, and one that would then run into another is left out
// until the map is enlarged (the place itself can still be picked).
const VILLAGE_NAME_SIZE = 27; // in the picture's own pixels
const VILLAGE_NAME_LEAST = 11;
let villageNameSize = 0;
function fitVillageNames() {
  const size = Math.max(VILLAGE_NAME_SIZE, VILLAGE_NAME_LEAST / villageScale());
  // From this size up they're all shown: nothing to work out again.
  if (size === VILLAGE_NAME_SIZE && villageNameSize === size) return;
  villageNameSize = size;
  const shown = [];
  // The bookstore, where there's something to do, goes before the rest.
  const doors = new Set(VILLAGE_PLACES.filter(p => p.action).map(p => p.id));
  const names = [...document.querySelectorAll('.village-place text')];
  const isDoor = name => doors.has(name.parentElement.dataset.place);
  [...names.filter(isDoor), ...names.filter(n => !isDoor(n))].forEach(name => {
    name.style.fontSize = `${size}px`;
    name.style.display = '';
    const { x, y, width, height } = name.getBBox();
    const clashes = shown.some(o => x < o.x + o.width && o.x < x + width && y < o.y + o.height && o.y < y + height);
    if (size > VILLAGE_NAME_SIZE && (clashes || x < 0 || x + width > VILLAGE_MAP.width)) name.style.display = 'none';
    else shown.push({ x, y, width, height });
  });
}

// Scrolls a point of the picture to the middle of the view.
function centreVillageOn(x, y) {
  const view = document.getElementById('village-view');
  const scale = villageScale();
  view.scrollLeft = x * scale - view.clientWidth / 2;
  view.scrollTop = y * scale - view.clientHeight / 2;
}

// The point of the picture at a point of the window.
function villagePointAt(clientX, clientY) {
  const map = document.querySelector('.village-map').getBoundingClientRect();
  return { x: (clientX - map.left) / villageScale(), y: (clientY - map.top) / villageScale() };
}

function setVillageWidth(width) {
  villageWidth = width <= villageFit() * 1.02 ? 0 : Math.min(width, VILLAGE_WIDEST);
  sizeVillage();
}

// Enlarges or shrinks the map by some steps, around the picked place or else
// the middle of the view.
function zoomVillage(by) {
  const view = document.getElementById('village-view');
  const { left, top } = view.getBoundingClientRect();
  let { x, y } = villagePointAt(left + view.clientWidth / 2, top + view.clientHeight / 2);
  const picked = document.querySelector('.village-place.current path')?.getBBox();
  if (picked && picked.width < VILLAGE_MAP.width / 2) { // not the homes, all over the village
    x = picked.x + picked.width / 2;
    y = picked.y + picked.height / 2;
  }
  setVillageWidth((villageWidth || villageFit()) * VILLAGE_ZOOM_STEP ** by);
  centreVillageOn(x, y);
  clearOfVillageCard();
}

// The mouse wheel, or a pinch on a trackpad, zooms as on the other maps:
// what's under the pointer stays there. (Sideways scrolling still scrolls.)
document.getElementById('village-view').addEventListener('wheel', e => {
  if (!e.deltaY || (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY))) return;
  e.preventDefault();
  const view = document.getElementById('village-view');
  const { x, y } = villagePointAt(e.clientX, e.clientY);
  setVillageWidth((villageWidth || villageFit()) * wheelZoomFactor(e));
  const now = document.querySelector('.village-map').getBoundingClientRect();
  view.scrollLeft += now.left + x * villageScale() - e.clientX;
  view.scrollTop += now.top + y * villageScale() - e.clientY;
}, { passive: false });

window.addEventListener('resize', () => {
  if (!isPanelOpen('village')) return;
  setVillageWidth(villageWidth);
  clearOfVillageCard();
  updatePanelInertness();
});

// ── A place's card ────────────────────────────────────────────────
function openVillagePlace(id) {
  const place = VILLAGE_PLACES.find(p => p.id === id);
  if (!place) return;
  const card = document.getElementById('village-card');
  if (villageHasRoomBeside()) closeNpcPanel(); // someone from the last place
  // Only the people this visitor's party has met.
  const met = metCodexIds('npc');
  const people = (place.people || []).filter(p => met.includes(p));
  // Some of what there is to do needs someone they've met (`action.with`).
  const action = !place.action?.with || met.includes(place.action.with) ? place.action : null;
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
  clearOfVillageCard();
}

// Moves the map if the card (on the right, or on a phone along the bottom)
// covers the place it's about.
function clearOfVillageCard() {
  const view = document.getElementById('village-view');
  const place = document.querySelector('.village-place.current path');
  view.style.padding = '';
  if (!place || place.getBBox().width > VILLAGE_MAP.width / 2) return;
  const card = document.getElementById('village-card').getBoundingClientRect();
  const along = card.left === 0;
  if (along) view.style.paddingBottom = `${card.height}px`; // so the map's end can be scrolled clear too
  const spot = place.getBoundingClientRect();
  if (spot.bottom < card.top || spot.top > card.bottom || spot.right < card.left) return;
  if (along) view.scrollTop += spot.top + spot.height / 2 - (view.getBoundingClientRect().top + card.top) / 2;
  else {
    view.style.paddingRight = `${view.clientWidth - card.left}px`;
    view.scrollLeft += place.getBoundingClientRect().right - card.left + 20;
  }
}

// On a wide enough screen a person's panel, on the left, leaves the card and
// the map in use, to go from one person to the next. The width is also in
// styles.css (#village.open ~ #npc-overlay).
function villageHasRoomBeside() {
  return isPanelOpen('village') && matchMedia('(min-width: 900px)').matches;
}

function markVillagePerson(id) {
  document.querySelectorAll('.village-person').forEach(b => b.classList.toggle('current', b.dataset.npc === id));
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
  document.getElementById('village-view').style.padding = '';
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
    else if (!e.target.closest('.village-place')) { closeNpcPanel(); closeVillagePlace(); }
  });
  // The places aren't real buttons, so Enter and Space need a hand.
  view.addEventListener('keydown', e => {
    const place = e.target.closest?.('.village-place');
    if (!place || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    openVillagePlace(place.dataset.place);
  });
})();
