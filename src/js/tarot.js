// Adela Druskenvald's tarot reading: a card drawn from the 22 Major Arcana
// (TAROT in data/tarot.json), with what she says about it. Opened from the
// Druskenvald Estate on the village map and from her own page.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

const TAROT_READER = 'adela'; // her id in NPCS

// Whichever card is picked, it's the one meant for that character: worked
// out from who they are and how far their party's story (STORY_ORDER) has
// come. So it's the same on every device, stays until the story goes on,
// and no two characters of a party hold the same one.
function fatedCard() {
  const group = getRecognizedGroup();
  // Each party has its own shuffled deck, and every new step of its story
  // moves everyone 7 cards on (7 and 22 share no factor, so the card only
  // stays the same if exactly 22 steps are added at once).
  const deck = TAROT.map((card, i) => i)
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
  return canVisitTarot() ? '<button class="wm-track-btn tarot-door" data-action="openTarot">Draw a card</button>' : '';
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

// The cards face down to pick from, or the one already drawn.
const TAROT_SPREAD = 5;
function renderTarot() {
  if (hasDrawnTarot()) { showTarotCard(fatedCard()); return; }
  const portrait = visiblePortrait(NPCS[TAROT_READER]);
  const back = i => `<button class="tarot-pick" style="--i: ${i - (TAROT_SPREAD - 1) / 2}" data-action="drawTarot" aria-label="Card ${i + 1} of ${TAROT_SPREAD}, face down">
    <img src="${escAttr(TAROT_BACK)}" width="700" height="1204" alt="">
  </button>`;
  setTarotContent(`${portrait ? `<div class="tarot-reader" style="background-image: url('${escAttr(portrait)}')"></div>` : ''}
    <div class="panel-eyebrow">Adela Druskenvald</div>
    <h2 class="panel-title">A Card for the Road</h2>
    <p class="codex-intro">“Sit, sit! Take whichever one you like, honey. The right card always finds its way.”</p>
    <div class="tarot-spread">${Array.from({ length: TAROT_SPREAD }, (_, i) => back(i)).join('')}</div>`);
}

// The GM has no character for a card to be meant for, so theirs are random.
function drawTarot() {
  const card = isAdminUnlocked() ? Math.floor(Math.random() * TAROT.length) : fatedCard();
  if (!isAdminUnlocked()) {
    store.set(TAROT_STORAGE_KEY, JSON.stringify({ ...loadTarotDraws(), [tarotDrawer()]: STORY_ORDER[getRecognizedGroup()].length }));
  }
  showTarotCard(card, { turning: true });
  document.getElementById('tarot-content').focus({ preventScroll: true });
}

function showTarotCard(index, { turning = false } = {}) {
  const { name, image, words } = TAROT[index];
  setTarotContent(`<div class="tarot-drawn${turning ? ' turning' : ''}">
    <div class="tarot-card">
      <img class="tarot-face" src="${escAttr(image)}" width="700" height="1204" alt="${escAttr(name)}" data-lightbox="${escAttr(image)}" tabindex="0" role="button" aria-label="${escAttr(`${name}: show the card larger`)}">
      <img class="tarot-back" src="${escAttr(TAROT_BACK)}" width="700" height="1204" alt="">
    </div>
    <div class="tarot-words">
      <div class="panel-eyebrow">Your card</div>
      <h2 class="panel-title">${escHtml(name)}</h2>
      <blockquote>“${escHtml(words)}”</blockquote>
      <p class="tarot-by">Adela Druskenvald</p>
      ${isAdminUnlocked()
        ? '<button class="wm-track-btn" data-action="shuffleTarot">Shuffle and draw again</button>'
        : '<p class="tarot-until">This card is yours until your party’s story goes on. Then Adela will draw you another.</p>'}
    </div>
  </div>`);
}

function setTarotContent(html) {
  const content = document.getElementById('tarot-content');
  content.innerHTML = html;
  content.scrollTop = 0;
}
