// Entry point and page-wide listeners: entering from the title screen,
// clicks/keys on lore links, keyboard shortcuts, Escape handling, and
// printing.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

function enterSite() {
  const ts = document.getElementById('title-screen');
  const app = document.getElementById('app');
  initMusic(); // called directly from this click handler so the browser
               // still counts it as tied to a user gesture, satisfying
               // autoplay-blocking policies
  ts.classList.add('fade-out');
  setTimeout(() => {
    ts.style.display = 'none';
    app.classList.add('visible');
    buildHotspots();
    restoreLightMode();
    updateIdentityUi();
    loadSeenCodex(); // a returning visitor's "new" markers start from here
    // Arriving through a shared link (e.g. #wickermoor/wm_crimson) goes
    // straight there; from here on the address follows what's on screen.
    applyRoute();
    routerReady = true;
  }, 800);
}

function buildHotspots() {
  setupCanvasSizes();
  buildSvgHotspots('main', 'hotspots-main-svg', MAIN_HOTSPOTS_SVG);
  buildSvgHotspots('wickermoor', 'hotspots-wickermoor-svg', WICKERMOOR_HOTSPOTS);
  addEggs('main', document.getElementById('hotspots-main-svg'));
  addEggs('wickermoor', document.getElementById('hotspots-wickermoor-svg'));
  startLightingAnimation();
  initZoomPan();
  setupHotspotDisarm();
  refreshHotspots();
}

// ── The page's buttons ────────────────────────────────────────────
// Buttons in template.html say what they do with data-action="<name>"
// rather than inline onclick="…" handlers: one listener here runs the
// matching entry. (Each takes the clicked element, though few need it.) A data-action not listed here does nothing, and a
// warning in the console says so.
const ACTIONS = {
  enterSite: () => enterSite(),
  toggleMusic: () => toggleMusic(),
  resetToDefaultTrack: () => resetToDefaultTrack(),
  openCodex: () => openCodex(),
  closeCodex: () => closeCodex(),
  showCodexTab: el => showCodexTab(el.dataset.tab),
  markCodexTabSeen: () => markCodexTabSeen(),
  openMeeting: el => openMeeting(el.dataset),
  markPlacesRead: () => markPlacesRead(),
  toggleIndex: () => toggleIndex(),
  toggleReenterNamePrompt: () => toggleReenterNamePrompt(),
  submitReenterName: () => submitReenterName(),
  submitCodexName: () => submitCodexName(),
  forgetIdentity: () => forgetIdentity(),
  returnToMain: () => returnToMain(),
  toggleRoute: () => toggleRoute(),
  openRouteStep: el => openRouteStep(Number(el.dataset.step)),
  startWalk: () => startWalk(),
  toggleWalk: () => toggleWalk(),
  walkBack: () => walkTo(walk.at - 1),
  walkOn: () => walkTo(walk.at + 1),
  readWalkStep: () => readWalkStep(),
  stopWalk: () => stopWalk(),
  openClock: () => openClock(),
  closeClock: () => closeClock(),
  setHour: el => setHour(el.dataset.hour),
  zoomIn: () => zoomIn(),
  zoomOut: () => zoomOut(),
  resetZoomView: () => resetZoomView(),
  copyPanelLink: () => copyPanelLink(),
  copyEntryLink: el => copyCodexLink(el, el.dataset.tab, '✓'),
  copyStepLink: el => copyCodexLink(el, 'chronicle', 'Copied ✓'),
  textSmaller: () => changeTextSize(-1),
  textLarger: () => changeTextSize(1),
  openBookshop: () => openBookshop(),
  closeBookshop: () => closeBookshop(),
  openVillage: () => openVillage(),
  closeVillage: () => closeVillage(),
  openVillagePlace: el => openVillagePlace(el.dataset.place),
  closeVillagePlace: () => closeVillagePlace(),
  villageSmaller: () => zoomVillage(-1),
  villageLarger: () => zoomVillage(1),
  openTarot: () => openTarot(),
  closeTarot: () => closeTarot(),
  tarotTable: () => renderTarot(),
  tarotCard: () => openTarotCard(),
  tarotReading: () => openTarotReading(),
  tarotAgain: () => openTarotReading({ again: true }),
  drawTarot: el => drawTarot(el),
  playEgg: el => playEgg(el.dataset.egg),
  openBook: el => openBook(el.dataset.book),
  closeBook: () => closeBook(),
  pageBack: () => turnPage(-1),
  pageOn: () => turnPage(1),
  bookSmaller: () => zoomBook(-1),
  bookLarger: () => zoomBook(1),
  closePanel: () => closePanel(),
  closeSpeciesPanel: () => closeSpeciesPanel(),
  closeNpcPanel: () => closeNpcPanel(),
  closeCreaturePanel: () => closeCreaturePanel(),
};

document.addEventListener('click', e => {
  const el = e.target.closest?.('[data-action]');
  if (!el) return;
  const action = ACTIONS[el.dataset.action];
  if (action) action(el);
  else console.warn(`No action "${el.dataset.action}" (see ACTIONS in js/main.js)`);
});

// The inputs: music volume, the search filter, and Enter in the 👤 name box.
document.getElementById('music-volume-slider')?.addEventListener('input', e => setMusicVolume(e.target.value));
document.getElementById('index-filter')?.addEventListener('input', () => renderIndex());
document.getElementById('reenter-name-input')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') submitReenterName();
});

// Species/NPC mentions inside lore text are plain markup carrying
// data-species / data-npc (written by hand, or expanded by build.js from
// the {{species:id}} / {{npc:id}} shorthand) rather than inline onclick
// handlers — one delegated listener here opens the matching panel, by
// click or, since the links are focusable, by Enter/Space.
function openLoreLink(el) {
  if (el.dataset.npc) openNpcPanel(el.dataset.npc);
  else if (el.dataset.species) openSpeciesPanel(el.dataset.species);
  else if (el.dataset.creature) openCreaturePanel(el.dataset.creature);
}

const LORE_LINK_SELECTOR = '[data-npc], [data-species], [data-creature]';

document.addEventListener('click', e => {
  const link = e.target.closest(LORE_LINK_SELECTOR);
  if (link) openLoreLink(link);
});

// (Real <button>s, like the Codex cards, already turn Enter/Space into a
// click — this is for the <strong> links inside lore text.)
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const link = e.target.closest?.(LORE_LINK_SELECTOR);
  if (!link || link.tagName === 'BUTTON') return;
  e.preventDefault(); // Space would otherwise scroll the panel
  openLoreLink(link);
});

// Escape unwinds one layer at a time, top-most first: the clock; Adela's
// cards; a book, the
// bookstore; a secondary
// (species/NPC/creature) panel; the topbar's popovers (search, name
// prompt), returning focus to their button; a route marker's list of steps;
// the lore panel; the Chronicle's chapter list; the Codex; the walk along
// the route.
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const isOpen = id => document.getElementById(id)?.classList.contains('open');
  if (isOpen('clock')) {
    closeClock();
  } else if (isOpen('tarot')) {
    closeTarot();
  } else if (isOpen('book-reader')) {
    closeBook();
  } else if (isOpen('bookshop')) {
    closeBookshop();
  } else if (isOpen('creature-panel')) {
    closeCreaturePanel();
  } else if (isOpen('npc-panel')) {
    closeNpcPanel();
  } else if (isOpen('species-panel')) {
    closeSpeciesPanel();
  } else if (isOpen('village')) {
    if (!closeVillagePlace()) closeVillage();
  } else if (isOpen('index-popover')) {
    closeIndex();
    focusIndexOrigin();
  } else if (isOpen('reenter-name-prompt')) {
    closeReenterNamePrompt();
    document.getElementById('reenter-name-btn')?.focus();
  } else if (isOpen('route-steps')) {
    closeRouteSteps({ returnFocus: true });
  } else if (isOpen('lore-panel')) {
    closePanel();
  } else if (isOpen('codex')) {
    if (!closeChapterList({ returnFocus: true })) closeCodex();
  } else if (walk) {
    stopWalk();
  }
});

// "/" opens the search index from anywhere on the map or in the Codex (not
// while typing, and not while a panel is on top of them).
document.addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest?.('input, textarea, [contenteditable="true"]')) return;
  if (!document.getElementById('app')?.classList.contains('visible')) return;
  if (document.getElementById(isCodexOpen() ? 'codex' : 'topbar')?.inert) return;
  e.preventDefault();
  if (!isIndexOpen()) toggleIndex();
});

// Clicking/tapping outside a popover closes it.
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('#route-steps')) closeRouteSteps();
  if (isIndexOpen() && !e.target.closest('#index-widget, #index-popover, #codex-search')) closeIndex();
  if (!e.target.closest('.chronicle-chapters')) closeChapterList();
  if (document.getElementById('reenter-name-prompt')?.classList.contains('open') && !e.target.closest('#reenter-name-widget')) {
    closeReenterNamePrompt();
  }
});

// ── Printing ──────────────────────────────────────────────────────
// Printing (Ctrl/Cmd+P, or the Chronicle's own button) prints just the
// top-most open panel or the Codex, laid out as plain pages — see the
// PRINTING section of styles.css, keyed off body[data-print]. With
// nothing open, the browser's default printout is left alone.
const PRINT_LAYERS = ['tarot', 'book-reader', 'bookshop', 'creature-panel', 'npc-panel', 'species-panel', 'village', 'lore-panel', 'codex'];

// Marks what to print, and switches its lazy-loaded pictures to load now —
// otherwise any the reader never scrolled to would print as blanks.
// Returns those pictures, so printTopLayer can wait for them.
function preparePrint() {
  const top = PRINT_LAYERS.find(id => isPanelOpen(id));
  if (!top) { delete document.body.dataset.print; return []; }
  document.body.dataset.print = top;
  const lazy = [...document.getElementById(top).querySelectorAll('img[loading="lazy"]')];
  lazy.forEach(img => { img.loading = 'eager'; });
  return lazy;
}

window.addEventListener('beforeprint', preparePrint);
window.addEventListener('afterprint', () => { delete document.body.dataset.print; });

// The browser doesn't wait for pictures still loading when printing
// starts, so the button waits for them first (for up to 10 seconds).
async function printTopLayer() {
  const pending = preparePrint().filter(img => !img.complete);
  if (pending.length) {
    const loaded = Promise.all(pending.map(img => new Promise(done => {
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    })));
    await Promise.race([loaded, new Promise(done => setTimeout(done, 10000))]);
  }
  window.print();
}
