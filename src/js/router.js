// Shareable links: the address bar mirrors what's on screen, so any page
// can be bookmarked or sent to another player, and the browser's Back
// button steps back out of panels and maps.
//
//   (no hash)                 the main map
//   #ardengloom               the main map with a province's panel open
//   #wickermoor               the Wickermoor Hollow map
//   #wickermoor/wm_crimson    Wickermoor with a location's panel open
//   #codex/bestiary           the Codex, on a tab (bestiary, gallery,
//                             chronicle, party) — over whichever map was showing
//   #codex/gallery/<key>      the Codex with one person's page open, one
//                             creature's (#codex/bestiary/<key>), or at one
//                             step of the story (#codex/chronicle/<key>)
//
// A link to a Wickermoor location the visitor's group hasn't unlocked
// simply opens its locked "???" panel — the link itself gives nothing away.
// The same goes for the links with a <key>: see followCodexLink in
// js/codex.js. They're for arriving by (🔗 copies them); once followed, the
// address goes back to the Codex tab's own.
//
// A person, species or creature panel, the bookstore, a book in it, Adela's
// cards, the clock and an enlarged picture have no
// address of their own, but each still gets a history entry (same address,
// with `depth` in its state saying how many of them are open), so Back
// closes whatever is on top before it closes the page underneath.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// Off until the visitor has entered from the title screen (see enterSite),
// and suppressed while applyRoute is itself driving the UI, so that
// responding to a URL change doesn't push yet another history entry.
let routerReady = false;
let applyingRoute = false;

// True between stepping back through history ourselves (see stepBack) and
// the browser reporting that it has: until then history.state is out of
// date, so nothing may be compared with it.
let steppingBack = false;

// What can be open without an address of its own, top-most first (the
// order Escape closes them in too).
const OVERLAYS = [
  { id: 'lightbox', close: () => closeLightbox() },
  { id: 'clock', close: () => closeClock() },
  { id: 'tarot', close: () => closeTarot() },
  { id: 'book-reader', close: () => closeBook() },
  { id: 'bookshop', close: () => closeBookshop() },
  ...['creature', 'npc', 'species'].map(kind => ({ id: `${kind}-panel`, close: () => closeSecondaryPanel(kind) })),
  { id: 'village', close: () => closeVillage() },
];

function openOverlays() {
  return OVERLAYS.filter(o => isPanelOpen(o.id));
}

function historyDepth() {
  return history.state?.depth || 0;
}

// Drops our own entries for things the visitor has just closed. The
// popstate this causes only has to catch up with what's on screen, not
// drive it.
function stepBack(steps) {
  steppingBack = true;
  history.go(-steps);
  // A browser that has discarded those entries reports nothing at all;
  // don't leave the address stuck if so.
  setTimeout(() => {
    if (!steppingBack) return;
    steppingBack = false;
    history.replaceState({}, '', currentRouteHash() || location.pathname + location.search);
  }, 1000);
}

function routeHash(mapKey, panelId) {
  if (mapKey === 'wickermoor') return panelId ? `#wickermoor/${panelId}` : '#wickermoor';
  return panelId ? `#${panelId}` : '';
}

// What the address should be right now: an open lore panel wins, then
// the Codex, then just the map.
function currentRouteHash() {
  if (!currentOpenPanelId && isCodexOpen()) return `#codex/${codexTab}`;
  return routeHash(getActiveMapKey(), currentOpenPanelId);
}

// Called after anything that changes the map, open panel, Codex or overlays.
// `replace` updates the current history entry instead of adding one.
function syncUrl({ replace = false } = {}) {
  if (!routerReady || applyingRoute || steppingBack) return;
  const target = currentRouteHash();
  if (target === location.hash) { syncOverlays(); return; }
  if (replace) {
    history.replaceState(history.state, '', target || location.pathname + location.search);
    return;
  }

  // Closing a panel that was opened on top of this exact page: step back
  // through history instead of piling up a new entry, so Back afterwards
  // leaves the page rather than re-opening the panel just closed.
  const state = history.state;
  if (state && state.openedFrom !== undefined && state.openedFrom === target) {
    stepBack(historyDepth() + 1);
    return;
  }
  const newState = (currentOpenPanelId || isCodexOpen()) ? { openedFrom: location.hash } : {};
  history.pushState(newState, '', target || location.pathname + location.search);
  syncOverlays();
}

// Matches the history entries for this address to the overlays open on it:
// one more for each just opened, stepping back over any just closed.
function syncOverlays() {
  const open = openOverlays().length;
  if (open < historyDepth()) { stepBack(historyDepth() - open); return; }
  while (historyDepth() < open) {
    history.pushState({ ...history.state, depth: historyDepth() + 1 }, '');
  }
}

function parseRoute(hash) {
  const raw = decodeURIComponent(hash.replace(/^#/, ''));
  if (raw === 'codex' || raw.startsWith('codex/')) {
    const [, tab, key] = raw.split('/');
    return { codexTab: tab || 'bestiary', codexKey: CODEX_TABS.includes(tab) ? key : '' };
  }
  if (raw === 'wickermoor') return { mapKey: 'wickermoor', panelId: null };
  if (raw.startsWith('wickermoor/')) return { mapKey: 'wickermoor', panelId: raw.slice('wickermoor/'.length) };
  return { mapKey: 'main', panelId: raw || null };
}

// Brings the UI in line with the current address (on entering the site,
// and on Back/Forward). Unknown ids are ignored and the address tidied up.
function applyRoute() {
  applyingRoute = true;
  try {
    openOverlays().slice(0, Math.max(0, openOverlays().length - historyDepth())).forEach(o => o.close());
  } finally {
    applyingRoute = false;
  }
  applyAddress();
  // An entry for an overlay that isn't open any more (reached with Forward,
  // or by reloading the page) would make the next Back seem to do nothing:
  // step off it.
  // And a person or creature opened by a link needs an entry for Back to
  // close.
  syncOverlays();
}

function applyAddress() {
  const route = parseRoute(location.hash);
  if (route.codexTab) {
    applyingRoute = true;
    try {
      if (currentOpenPanelId) closePanel();
      if (!isCodexOpen()) openCodex(route.codexTab);
      else if (codexTab !== route.codexTab || route.codexKey) showCodexTab(route.codexTab);
      if (route.codexKey) followCodexLink(route.codexKey);
    } finally {
      applyingRoute = false;
    }
    if (currentRouteHash() !== location.hash) history.replaceState(history.state, '', currentRouteHash());
    return;
  }

  const { mapKey, panelId } = route;
  const hotspots = mapKey === 'wickermoor' ? WICKERMOOR_HOTSPOTS : MAIN_HOTSPOTS_SVG;
  const hs = panelId ? hotspots.find(h => h.id === panelId && !h.isWickermoor) : null;

  applyingRoute = true;
  try {
    if (getActiveMapKey() !== mapKey) {
      if (mapKey === 'wickermoor') openWickermoor();
      else returnToMain();
    }
    if (hs && currentOpenPanelId !== hs.id) openPanel(hs.id, hs.label);
    else if (!hs && currentOpenPanelId) closePanel();
    // A plain map address means the Codex was left (a panel address may
    // sit on top of it — e.g. a Chronicle entry being read).
    if (!hs && isCodexOpen()) closeCodex();
  } finally {
    applyingRoute = false;
  }

  const actual = currentRouteHash();
  if (actual !== location.hash) history.replaceState({}, '', actual || location.pathname + location.search);
}

window.addEventListener('popstate', () => {
  if (!routerReady) return;
  if (steppingBack) {
    steppingBack = false;
    syncUrl(); // in case something else opened or closed meanwhile
    return;
  }
  endHollowEntrance();
  applyRoute();
});

// The 🔗 button in the lore panel.
function copyPanelLink() {
  copyLink(document.getElementById('panel-link'), location.href, '✓');
}

// The 🔗 buttons in a person's and a creature's panel, which lead to them
// in their Codex tab.
function setPanelLink(kind, id) {
  const btn = document.getElementById(`${kind}-panel-link`);
  const tab = Object.keys(CODEX_TAB_KINDS).find(t => CODEX_TAB_KINDS[t] === kind);
  if (!btn) return;
  btn.dataset.key = codexLinkKey(tab, id);
  btn.dataset.tab = tab;
  // Nothing to share about someone the visitor can't see themselves.
  btn.hidden = !metCodexIds(kind).includes(id);
}

function copyCodexLink(btn, tab, done) {
  copyLink(btn, `${location.href.split('#')[0]}#codex/${tab}/${btn.dataset.key}`, done);
}

// Copies an address and says so on the button for a moment.
async function copyLink(btn, url, done) {
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    // Clipboard access can be refused (older browsers, some privacy
    // settings) — fall back to showing the link to copy by hand.
    window.prompt('Copy this link:', url);
    return;
  }
  if (!btn || btn.dataset.copied) return;
  const { textContent, title } = btn;
  btn.dataset.copied = 'true';
  btn.textContent = done;
  btn.title = 'Link copied';
  setTimeout(() => {
    delete btn.dataset.copied;
    btn.textContent = textContent;
    btn.title = title;
  }, 1500);
}
