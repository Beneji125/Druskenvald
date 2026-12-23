// Group-based unlocking: recognizing a character name (or the admin
// password), remembering it, and deciding which Wickermoor lore a visitor's
// group may see.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// ── Group-based unlocking ─────────────────────────────────────────
// Instead of one unique password per region, each region already explored
// in play is tagged (in UNLOCKS, from data/descriptions.json) with which of
// the campaign's groups found it — "all" for content every group can see
// (the provinces), or a list of group ids. Typing any of a group's
// character names (GROUPS) into any lock recognizes this visitor as
// belonging to that group; recognition is remembered (localStorage) and
// immediately unlocks everything tagged to that group across the whole
// site, not just the one lock they typed into.
const RECOGNIZED_GROUP_STORAGE_KEY = 'druskenvald_recognized_group';
const RECOGNIZED_NAME_STORAGE_KEY = 'druskenvald_recognized_name';
// The name exactly as typed (trimmed), only for showing "Recognised as …".
const RECOGNIZED_DISPLAY_STORAGE_KEY = 'druskenvald_recognized_display';

// nameHash(name) -> group id, built once from GROUPS. build.js ships
// GROUPS to the page already hashed (see src/js/hash.js), so the character
// names themselves never appear in the page source.
const NAME_HASH_TO_GROUP = {};
Object.entries(GROUPS).forEach(([groupId, hashes]) => {
  hashes.forEach(hash => { NAME_HASH_TO_GROUP[hash] = groupId; });
});

function getRecognizedGroup() {
  return store.get(RECOGNIZED_GROUP_STORAGE_KEY);
}

// The specific character name last used to unlock something, lowercased.
// Not used to gate access (that's still group-based, see isUnlockedForGroup)
// — kept only so revealedLoreHtml can pick a per-character variant once
// WM_LORE entries start defining a `byCharacter` map.
function getRecognizedName() {
  return store.get(RECOGNIZED_NAME_STORAGE_KEY);
}

// GM/admin backdoor — deliberately not a character name (so it can never
// collide with GROUPS) and not one of the site's own mystery reveals (see
// the "why not Kehlenn/Horned King/Rowan" discussion this came out of):
// unlocks every Wickermoor id at once regardless of UNLOCKS, without
// needing to belong to a specific party's group. Scoped to "wm_" ids only
// in isUnlockedForGroup below — main-map provinces don't have anything to
// bypass (their UNLOCKS rule is already "all"). Stored only as a hash —
// to change the password, run `node build.js --hash newpassword` and paste
// the result here.
const ADMIN_PASSWORD_HASH = '1lurl23bacu';
const ADMIN_UNLOCKED_STORAGE_KEY = 'druskenvald_admin_unlocked';

function isAdminUnlocked() {
  return store.get(ADMIN_UNLOCKED_STORAGE_KEY) === 'true';
}

// Single place that writes recognition state, so entering a new
// name/password always fully replaces whatever was recognized before
// rather than layering on top of it. Without this, admin recognition in
// particular was "sticky": isUnlockedForGroup checks isAdminUnlocked()
// first, so once it was set, typing a regular character name afterward
// (to check what a lower-access group actually sees) set the new group
// but never cleared the old admin flag — admin access silently persisted
// underneath it, making every group look like it could see everything.
function setRecognizedIdentity({ admin = false, groupId = null, name = null, displayName = null } = {}) {
  store.set(ADMIN_UNLOCKED_STORAGE_KEY, String(admin));
  if (groupId) {
    store.set(RECOGNIZED_GROUP_STORAGE_KEY, groupId);
    store.set(RECOGNIZED_NAME_STORAGE_KEY, name);
    store.set(RECOGNIZED_DISPLAY_STORAGE_KEY, displayName || name);
  } else {
    store.remove(RECOGNIZED_GROUP_STORAGE_KEY);
    store.remove(RECOGNIZED_NAME_STORAGE_KEY);
    store.remove(RECOGNIZED_DISPLAY_STORAGE_KEY);
  }
  // Hotspot labels, "new lore" markers and the 👤 status all depend on who
  // the visitor is recognized as.
  refreshHotspots();
  updateIdentityUi();
  loadSeenCodex(); // first time as this group: start its "new" markers from here
  // The Codex may be open, on top or under a locked panel's name box.
  if (isCodexOpen()) renderCodex();
}

// ── "Recognised as …" status in the topbar's 👤 popover ──────────
function updateIdentityUi() {
  const status = document.getElementById('identity-status');
  const forget = document.getElementById('forget-me-btn');
  const btn = document.getElementById('reenter-name-btn');
  if (!status || !forget || !btn) return;

  const admin = isAdminUnlocked();
  const display = store.get(RECOGNIZED_DISPLAY_STORAGE_KEY);
  const known = admin || !!getRecognizedGroup();
  const who = admin ? 'the Game Master' : display;

  status.textContent = known
    ? `Recognised as ${who}.`
    : "Not recognised yet. Enter one of your characters' names to unlock what your party has discovered.";
  forget.style.display = known ? '' : 'none';
  btn.classList.toggle('recognized', known);
  const title = known ? `Recognised as ${who}: change or forget` : "Enter a character's name";
  btn.title = title;
  btn.setAttribute('aria-label', title);
}

function forgetIdentity() {
  signOut();
  setRecognizedIdentity({});
  if (currentOpenPanelId) openPanel(currentOpenPanelId, currentOpenPanelLabel);
  document.getElementById('reenter-name-input')?.focus();
}

// ── "New lore" markers ────────────────────────────────────────────
// Remembers, per Wickermoor id, a hash of the lore text the visitor last
// read there. Anything unlocked whose current text differs — never opened,
// or updated by the GM since — counts as new, and its hotspot gets a
// gently pulsing outline (.is-new) until it's opened again.
const SEEN_STORAGE_KEY = 'druskenvald_seen_lore';

function loadSeenLore() {
  try { return JSON.parse(store.get(SEEN_STORAGE_KEY)) || {}; }
  catch { return {}; }
}

function loreSignature(id) {
  return nameHash(revealedLoreHtml(id, getRecognizedGroup(), getRecognizedName()));
}

function isNewLore(id, seen = loadSeenLore()) {
  if (!id.startsWith('wm_') || !isUnlockedForGroup(id, getRecognizedGroup())) return false;
  return seen[id] !== loreSignature(id);
}

function anyNewWickermoorLore() {
  const seen = loadSeenLore();
  return WICKERMOOR_HOTSPOTS.some(h => isNewLore(h.id, seen));
}

function markLoreSeen(id) {
  if (!isNewLore(id)) return;
  const seen = loadSeenLore();
  seen[id] = loreSignature(id);
  store.set(SEEN_STORAGE_KEY, JSON.stringify(seen));
  refreshHotspots();
}

// "Mark all as read" (in the search list and the Chronicle): every place
// at once, for a visitor who'd otherwise have to open each one.
function markAllLoreSeen() {
  const seen = loadSeenLore();
  WICKERMOOR_HOTSPOTS.filter(h => isNewLore(h.id, seen)).forEach(h => { seen[h.id] = loreSignature(h.id); });
  store.set(SEEN_STORAGE_KEY, JSON.stringify(seen));
  refreshHotspots();
}

// ── "New" creatures and people (the Codex) ────────────────────────
// Remembers, per group, the ids of the creatures and people the visitor
// has seen; anyone their group has met who isn't listed is marked "new"
// until opened. Unlike the places above:
//   - the first time a group is recognised in a browser, everyone it has
//     already met counts as seen, so only later additions are marked;
//   - only the id counts, so correcting a bio doesn't mark it new again.
// Only what the visitor may already see is ever stored or marked. The GM
// (who sees everyone) and unrecognised visitors get no markers.
const SEEN_CODEX_STORAGE_KEY = 'druskenvald_seen_codex';

// Everyone the visitor can currently see in a Codex tab: 'creature'
// (Bestiary) or 'npc' (Faces of the Hollow).
function metCodexIds(kind) {
  return kind === 'creature'
    ? Object.keys(BESTIARY).filter(hasMetCreature)
    : [...knownNpcIds()].filter(id => NPCS[id]);
}

// { creature: [ids], npc: [ids] } for the visitor's group, or null when
// markers don't apply.
function loadSeenCodex() {
  const group = getRecognizedGroup();
  if (isAdminUnlocked() || !group) return null;
  let all;
  try { all = JSON.parse(store.get(SEEN_CODEX_STORAGE_KEY)) || {}; }
  catch { all = {}; }
  if (!all[group]) {
    all[group] = { creature: metCodexIds('creature'), npc: metCodexIds('npc') };
    store.set(SEEN_CODEX_STORAGE_KEY, JSON.stringify(all));
  }
  return all[group];
}

function newCodexIds(kind) {
  const seen = loadSeenCodex();
  return new Set(seen ? metCodexIds(kind).filter(id => !seen[kind].includes(id)) : []);
}

function markCodexSeen(kind, ids) {
  const fresh = newCodexIds(kind);
  const add = ids.filter(id => fresh.has(id));
  if (!add.length) return;
  const all = JSON.parse(store.get(SEEN_CODEX_STORAGE_KEY));
  all[getRecognizedGroup()][kind].push(...add);
  store.set(SEEN_CODEX_STORAGE_KEY, JSON.stringify(all));
  refreshCodexNewMarks();
}

function isUnlockedForGroup(id, groupId) {
  if (isAdminUnlocked() && id.startsWith('wm_')) return true;
  if (!groupId) return false;
  const rule = UNLOCKS[id];
  if (!rule) return false;
  return rule === 'all' || rule.includes(groupId);
}

// Real lore for a region (WM_LORE[id], from data/descriptions.json) is
// shown once unlocked; anything not written yet falls back to the original
// placeholder, so adding lore for one location doesn't require touching
// this function again.
//
// WM_LORE[id] is either a plain HTML string (shown to everyone, no
// variants) or an object shaped like:
//   { default: "<p>...</p>", byGroup: { "1": "<p>...</p>" }, byCharacter: { "sylas": "<p>...</p>" } }
// Resolution picks the most specific match available: an exact character
// name first, then the visitor's group, then the entry's own default.
// True once `html` has actual text in it, not just empty markup — e.g.
// `<p class="panel-body"></p>` (an unwritten byGroup/byCharacter
// placeholder someone's prepared to fill in later) strips down to nothing
// and doesn't count. Without this, an empty-but-present override would
// still beat `default` below, showing visitors a blank paragraph instead
// of the general story every group can already see.
function hasMeaningfulContent(html) {
  return !!(html && html.replace(/<[^>]*>/g, '').trim().length > 0);
}

// Links to people this visitor's group mustn't know about yet (NPCS
// `knownTo`, a list of group ids) become plain text: the name stays, their
// entry isn't offered. Everyone else is linked for all. The GM keeps the links.
function withoutUnknownPeople(html, groupId) {
  if (isAdminUnlocked()) return html;
  return html.replace(/<strong [^>]*data-npc="([^"]+)"[^>]*>(.*?)<\/strong>/g, (link, id, text) => {
    const knownTo = NPCS[id]?.knownTo;
    return knownTo && !knownTo.includes(groupId) ? text : link;
  });
}

function revealedLoreHtml(id, groupId, characterName) {
  return withoutUnknownPeople(resolvedLoreHtml(id, groupId, characterName), groupId);
}

function resolvedLoreHtml(id, groupId, characterName) {
  const entry = WM_LORE[id];
  if (!entry) {
    return `<p class="panel-body" style="font-style:italic; opacity:0.5;">Content will appear here when added by the GM.</p>`;
  }
  if (typeof entry === 'string') return entry;

  if (characterName && entry.byCharacter && hasMeaningfulContent(entry.byCharacter[characterName])) {
    return entry.byCharacter[characterName];
  }
  if (groupId && entry.byGroup && hasMeaningfulContent(entry.byGroup[groupId])) {
    return entry.byGroup[groupId];
  }
  return entry.default || `<p class="panel-body" style="font-style:italic; opacity:0.5;">Content will appear here when added by the GM.</p>`;
}

// Returns { html, leftover } rather than a plain string — buildWMContent
// needs to know which images (if any) still need showing in the old
// top-of-panel block, once whatever [[image name]] tokens are in the
// resolved lore text (see interleaveImages) have claimed theirs.
function buildPasswordSection(id) {
  const recognizedGroup = getRecognizedGroup();
  const recognizedName = getRecognizedName();

  if (isUnlockedForGroup(id, recognizedGroup)) {
    const { html: loreHtml, leftover } =
      interleaveImages(revealedLoreHtml(id, recognizedGroup, recognizedName), id);
    return {
      html: `
        <div class="locked-content unlocked">
          <div class="panel-section-title">Revealed Lore</div>
          ${numberStoryBeats(loreHtml, id, recognizedGroup)}
        </div>
      `,
      leftover,
    };
  }
  // Still locked — only the name prompt. The lore text is deliberately not
  // put into the page at all (not even hidden), so it can't be read with
  // the browser's inspector; checkPassword's full panel rebuild renders it
  // once the visitor's group is recognized.
  return {
    html: `
      <div class="password-section">
        <div class="password-label">Restricted Lore</div>
        <p class="password-flavor">Some knowledge must be found, not given. If your party has explored this place, enter one of your characters' names below.</p>
        <div class="password-input-row">
          <input type="text" class="password-input" id="pw-${id}" placeholder="Enter a character's name…" aria-label="Character name" data-unlock="${id}">
          <button class="password-btn" data-unlock="${id}">Unlock</button>
        </div>
        <div class="password-error" id="pw-err-${id}"></div>
      </div>
    `,
    leftover: [],
  };
}

// Shared by the per-location lock (checkPassword) and the topbar widget
// (submitReenterName): recognizes whatever's typed into `input` as the
// admin password or a character name, remembering the result. A real
// character name records which group this visitor is even if the region
// they typed it into isn't unlocked for that group yet. Returns false (and
// shows the error, re-focusing the emptied input) if nothing matched.
function recognizeEnteredName(input, err) {
  const typed = input.value.trim();
  const entered = typed.toLowerCase();
  const hash = nameHash(entered);
  if (hash === ADMIN_PASSWORD_HASH) {
    setRecognizedIdentity({ admin: true });
    return true;
  }
  if (NAME_HASH_TO_GROUP[hash]) {
    // Typed all in lowercase ("tharn")? Show it capitalized ("Tharn").
    const displayName = typed === entered ? typed.replace(/(^|[\s-])(\S)/g, (m, sep, ch) => sep + ch.toUpperCase()) : typed;
    setRecognizedIdentity({ groupId: NAME_HASH_TO_GROUP[hash], name: entered, displayName });
    return true;
  }
  err.textContent = "That name isn't recognized here.";
  err.classList.add('show');
  input.value = '';
  input.focus();
  return false;
}

function checkPassword(id) {
  const input = document.getElementById('pw-' + id);
  const err = document.getElementById('pw-err-' + id);

  if (!recognizeEnteredName(input, err)) return;

  if (isUnlockedForGroup(id, getRecognizedGroup())) {
    // Rebuild the whole panel from scratch rather than just patching the
    // lore text in place — the panel was first rendered under the old
    // (locked) state, so its title is still "???" and its scene
    // images/portraits/track player (all gated the same way as the lore
    // text, see buildWMContent/interleaveImages/trackButtonHtml) are
    // still hidden. A full re-render is the only way all of those pick up
    // the new unlock state together, instead of only the text updating
    // while everything else stays stuck showing "still locked".
    if (currentOpenPanelId) openPanel(currentOpenPanelId, currentOpenPanelLabel);
  } else {
    err.textContent = "Your party hasn't explored this yet.";
    err.classList.add('show');
    input.value = '';
  }
}

// The lock's Unlock button, or Enter in its name box (one delegated
// listener each, since locked panels are rebuilt whenever they open).
document.addEventListener('click', e => {
  const btn = e.target.closest?.('button[data-unlock]');
  if (btn) checkPassword(btn.dataset.unlock);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches?.('input[data-unlock]')) checkPassword(e.target.dataset.unlock);
});

// Global "re-enter a character's name" widget in the topbar (see
// template.html) — the per-location password boxes above only ever come
// up contextually, inside a locked panel; this lets a visitor switch
// which character they're recognized as (or recognize themselves for the
// first time) from anywhere, not just while looking at a specific locked
// region.
function toggleReenterNamePrompt() {
  const prompt = document.getElementById('reenter-name-prompt');
  if (!prompt) return;
  const opening = !prompt.classList.contains('open');
  if (opening) closeIndex();
  prompt.classList.toggle('open', opening);
  document.getElementById('reenter-name-btn')?.setAttribute('aria-expanded', String(opening));
  if (opening) {
    updateIdentityUi();
    document.getElementById('reenter-name-input').focus();
  }
}

function closeReenterNamePrompt() {
  document.getElementById('reenter-name-prompt')?.classList.remove('open');
  document.getElementById('reenter-name-btn')?.setAttribute('aria-expanded', 'false');
}

function submitReenterName() {
  const input = document.getElementById('reenter-name-input');
  const err = document.getElementById('reenter-name-error');

  if (!recognizeEnteredName(input, err)) return;

  err.classList.remove('show');
  input.value = '';
  closeReenterNamePrompt();

  // Whatever panel is currently open (if any) was rendered under the old
  // recognition, so its title/lore/track player/images may all be stale
  // — rebuild it against the newly recognized group rather than leaving
  // it showing the previous visitor's view until manually reopened.
  if (currentOpenPanelId) openPanel(currentOpenPanelId, currentOpenPanelLabel);
}
