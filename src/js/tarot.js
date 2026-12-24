// Adela Druskenvald's tarot table: one card for each character, drawn from
// the Major Arcana with what she says about it, or a whole reading (past,
// present and future) from all 78 cards (TAROT in data/tarot.json). Opened
// from the Druskenvald Estate on the village map and from her own page.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

const TAROT_READER = 'adela'; // her id in NPCS

// The one card is always one of the 22 Major Arcana: those she has words for.
const MAJOR_ARCANA = TAROT.filter(card => card.words);

// ── The one card ──────────────────────────────────────────────────
// Whichever card is picked, it's the one meant for that character: worked
// out from who they are and how far their party's story (STORY_ORDER) has
// come. So it's the same on every device, stays until the story goes on,
// and no two characters of a party hold the same one.
function fatedCard() {
  const group = getRecognizedGroup();
  // Each party has its own shuffled deck, and every new step of its story
  // moves everyone 7 cards on (7 and 22 share no factor, so the card only
  // stays the same if exactly 22 steps are added at once).
  const deck = MAJOR_ARCANA.map((card, i) => i)
    .sort((a, b) => (nameHash(`${group}:${a}`) < nameHash(`${group}:${b}`) ? -1 : 1));
  return deck[(tarotSeat(group) + 7 * STORY_ORDER[group].length) % deck.length];
}

// The character's place in their party. A name listed in two spellings
// ("Mhithra", "Mh'ithra") is one character.
function tarotSeat(group) {
  const name = getRecognizedName() || '';
  const seats = [name.replace(/[^\p{L}]/gu, ''), name].map(n => GROUPS[group].indexOf(nameHash(n)));
  return seats.find(seat => seat >= 0) ?? 0;
}

// ── What's been drawn ─────────────────────────────────────────────
// Remembered so that a card already turned over is shown at once: per
// character, the length of the story when they drew it.
const TAROT_STORAGE_KEY = 'druskenvald_tarot';

function loadTarotDraws() {
  try { return JSON.parse(store.get(TAROT_STORAGE_KEY)) || {}; }
  catch { return {}; }
}

function tarotDrawer() {
  if (isAdminUnlocked()) return 'gm';
  return `${getRecognizedGroup()}:${tarotSeat(getRecognizedGroup())}`;
}

function hasDrawnTarot() {
  return !isAdminUnlocked() && loadTarotDraws()[tarotDrawer()] === STORY_ORDER[getRecognizedGroup()].length;
}

// ── The table ─────────────────────────────────────────────────────
// Only for those who've met her: the GM and recognised visitors.
function canVisitTarot() {
  return (isAdminUnlocked() || !!getRecognizedGroup()) && metCodexIds('npc').includes(TAROT_READER);
}

function tarotButtonHtml() {
  return canVisitTarot() ? '<button class="wm-track-btn tarot-door" data-action="openTarot">Have her read your cards</button>' : '';
}

function openTarot() {
  if (!canVisitTarot()) return;
  const wasOpen = isPanelOpen('tarot');
  document.getElementById('tarot').classList.add('open');
  renderTarot();
  afterPanelOpened('tarot', document.getElementById('tarot-content'), wasOpen);
  syncUrl();
}

function closeTarot() {
  const wasOpen = isPanelOpen('tarot');
  document.getElementById('tarot').classList.remove('open');
  afterPanelClosed('tarot', wasOpen);
  if (wasOpen) syncUrl();
}

// Adela at her table: the cards are laid out over the picture of it, which
// dims once there are cards to look at (data-view).
function setTarotView(view, html) {
  const content = document.getElementById('tarot-content');
  const hadFocus = content.contains(document.activeElement);
  document.getElementById('tarot').dataset.view = view;
  content.innerHTML = html;
  content.scrollTop = 0;
  // The button just pressed is gone: keep the keyboard's focus in here.
  if (hadFocus) content.focus({ preventScroll: true });
}

function renderTarot() {
  document.getElementById('tarot-scene').style.backgroundImage = `url('${TAROT_SCENE}')`;
  setTarotView('table', `<h2 class="panel-title">Adela’s Table</h2>
    <p class="tarot-says">“Sit, sit! What’ll it be, honey? One little card, or shall we ask about everything?”</p>
    <div class="tarot-choices">
      <button class="wm-track-btn" data-action="tarotCard">${hasDrawnTarot() ? 'See your card' : 'One card'}</button>
      <button class="wm-track-btn" data-action="tarotReading">${loadTarotReading() ? 'See your reading' : 'The whole reading'}</button>
    </div>`);
}

// Cards face down to pick from, in a fan (--i counts from the middle one).
function layTarotFan(count, says) {
  const back = i => `<button class="tarot-pick" style="--i: ${i - (count - 1) / 2}" data-action="drawTarot" aria-label="Card ${i + 1} of ${count}, face down">
    <img src="${escAttr(TAROT_BACK)}" width="700" height="1204" alt="">
  </button>`;
  setTarotView('table', `<p class="tarot-says" aria-live="polite">${says}</p>
    <div class="tarot-spread" style="--count: ${count}">${Array.from({ length: count }, (_, i) => back(i)).join('')}</div>`);
}

function tarotCardHtml({ name, image }, reversed = false) {
  return `<div class="tarot-card${reversed ? ' reversed' : ''}">
    <img class="tarot-face" src="${escAttr(image)}" width="700" height="1204" alt="${escAttr(name)}" data-lightbox="${escAttr(image)}" tabindex="0" role="button" aria-label="${escAttr(`${name}: show the card larger`)}">
    <img class="tarot-back" src="${escAttr(TAROT_BACK)}" width="700" height="1204" alt="">
  </div>`;
}

const TAROT_LEAVE = '<button class="wm-track-btn" data-action="tarotTable">Back to the table</button>';

let tarotPicks = null; // cards picked so far for a whole reading, or null when it's the one card

function drawTarot(button) {
  if (tarotPicks) { pickForReading(button); return; }
  // The GM has no character for a card to be meant for, so theirs are random.
  const card = isAdminUnlocked() ? Math.floor(Math.random() * MAJOR_ARCANA.length) : fatedCard();
  if (!isAdminUnlocked()) {
    store.set(TAROT_STORAGE_KEY, JSON.stringify({ ...loadTarotDraws(), [tarotDrawer()]: STORY_ORDER[getRecognizedGroup()].length }));
  }
  showTarotCard(card, { turning: true });
}

// The cards to pick from, or the one already drawn.
function openTarotCard() {
  tarotPicks = null;
  if (hasDrawnTarot()) showTarotCard(fatedCard());
  else layTarotFan(5, '“Take whichever one you like, honey. The right card always finds its way.”');
}

function showTarotCard(index, { turning = false } = {}) {
  const card = MAJOR_ARCANA[index];
  setTarotView('cards', `<div class="tarot-drawn${turning ? ' turning' : ''}">
    ${tarotCardHtml(card)}
    <div class="tarot-words">
      <div class="panel-eyebrow">Your card</div>
      <h2 class="panel-title">${escHtml(card.name)}</h2>
      <blockquote>“${escHtml(card.words)}”</blockquote>
      <p class="tarot-by">Adela Druskenvald</p>
      ${isAdminUnlocked() ? '' : '<p class="tarot-until">This card is yours until your party’s story goes on. Then Adela will draw you another.</p>'}
      <div class="tarot-choices">
        ${isAdminUnlocked() ? '<button class="wm-track-btn" data-action="tarotCard">Shuffle and draw again</button>' : ''}
        ${TAROT_LEAVE}
      </div>
    </div>
  </div>`);
}

// ── The whole reading ─────────────────────────────────────────────
// Three of the 78 cards, any of which can come out reversed. Unlike the one
// card it can be asked for as often as they like; the latest is remembered,
// per character, as [card's place in TAROT, reversed] three times.
const TAROT_READING_STORAGE_KEY = 'druskenvald_tarot_reading';
const TAROT_PLACES = [
  { name: 'Past', says: '“Pick three for me. The first one’s your past.”' },
  { name: 'Present', says: '“Now one for the present. Go on.”' },
  { name: 'Future', says: '“And the last one… that’s what’s to come.”' },
];

function loadTarotReadings() {
  try { return JSON.parse(store.get(TAROT_READING_STORAGE_KEY)) || {}; }
  catch { return {}; }
}

function loadTarotReading() {
  const reading = loadTarotReadings()[tarotDrawer()];
  return Array.isArray(reading) && reading.length === TAROT_PLACES.length && reading.every(([card]) => TAROT[card]) ? reading : null;
}

// The latest reading, or cards to pick for a new one.
function openTarotReading({ again = false } = {}) {
  const reading = loadTarotReading();
  if (reading && !again) { showTarotReading(reading); return; }
  tarotPicks = [];
  layTarotFan(7, TAROT_PLACES[0].says);
}

function pickForReading(button) {
  const left = TAROT.map((card, i) => i).filter(i => !tarotPicks.some(([card]) => card === i));
  tarotPicks.push([left[Math.floor(Math.random() * left.length)], Math.random() < 0.5]);
  if (tarotPicks.length === TAROT_PLACES.length) {
    store.set(TAROT_READING_STORAGE_KEY, JSON.stringify({ ...loadTarotReadings(), [tarotDrawer()]: tarotPicks }));
    showTarotReading(tarotPicks, { turning: true });
    return;
  }
  (button.nextElementSibling || button.previousElementSibling).focus({ preventScroll: true });
  button.remove();
  document.querySelector('#tarot .tarot-says').textContent = TAROT_PLACES[tarotPicks.length].says;
}

function showTarotReading(reading, { turning = false } = {}) {
  const place = ([index, reversed], i) => {
    const card = TAROT[index];
    return `<section class="tarot-place" style="--i: ${i}">
      <h3>${TAROT_PLACES[i].name}</h3>
      ${tarotCardHtml(card, reversed)}
      <div class="tarot-meaning">
        <h4>${escHtml(card.name)}</h4>
        <div class="tarot-way">${reversed ? 'Reversed' : 'Upright'}</div>
        <p>${escHtml(reversed ? card.reversed : card.upright)}</p>
        <p class="tarot-about">${escHtml(card.about)}</p>
      </div>
    </section>`;
  };
  setTarotView('cards', `<h2 class="panel-title">Your Reading</h2>
    <div class="tarot-reading${turning ? ' turning' : ''}">${reading.map(place).join('')}</div>
    <p class="tarot-says">“Though the tarot may guide your hand, the tapestry you weave is entirely your choice.”</p>
    <div class="tarot-choices">
      <button class="wm-track-btn" data-action="tarotAgain">Ask the cards again</button>
      ${TAROT_LEAVE}
    </div>`);
}
