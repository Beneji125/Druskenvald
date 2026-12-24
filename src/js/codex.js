// The Codex (📜): a full-screen book over the map with these tabs —
//   Bestiary         the creatures (BESTIARY, data/bestiary.json) the
//                    visitor's group has met; the rest aren't shown at all.
//                    Tag who has met what in each entry's `groups` list.
//   Faces of the Hollow
//                    portraits of the people the visitor's group has met
//                    (named in lore they can read, or NPCS `metBy`),
//                    grouped by location (each NPC's `location`), or as
//                    GALLERY_SECTIONS says (named groups, combined places).
//   Chronicle        the group's story in the order it was played
//                    (STORY_ORDER), filed under chapter headings
//                    (WM_CHAPTERS), each beat written out in full, with a
//                    chapter list and a "Continue reading" bookmark —
//                    and that place's own ambience track (WM_TRACKS), for
//                    the places that have one.
//   Party            the visitor's party and their D&D Beyond sheets
//                    (js/party.js); only there once a sheet is linked.
// Also the creature panel, opened from a Bestiary card or a
// {{creature:id}} link in lore.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

const CODEX_TABS = ['bestiary', 'gallery', 'chronicle', 'party'];
let codexTab = 'bestiary';

// The tab asked for, or the first one if there's nothing in it to show.
function validCodexTab(tab) {
  return CODEX_TABS.includes(tab) && (tab !== 'party' || visibleParties().length) ? tab : 'bestiary';
}

const CREATURE_KIND_LABELS = {
  legendary: { section: 'Legendary Monsters', single: 'Legendary Monster' },
  monster:   { section: 'Crooked Moon Monsters', single: 'Crooked Moon Monster' },
  familiar:  { section: 'Familiars', single: 'Familiar' },
};

function hasMetCreature(id) {
  const c = BESTIARY[id];
  if (!c) return false;
  if (isAdminUnlocked()) return true;
  const group = getRecognizedGroup();
  return !!group && (c.groups || []).includes(group);
}

// A creature's pictures this visitor may see. An entry can limit a
// picture to certain groups with `imageGroups` ({ "path": ["1", "2"] }) —
// e.g. the Vermin Familiar's weasel, centipede and pigeon forms, so each
// group sees only the forms it actually met. Unlisted pictures show to
// everyone who has met the creature.
function visibleCreatureImages(c) {
  const limits = c.imageGroups || {};
  if (isAdminUnlocked()) return c.images || [];
  const group = getRecognizedGroup();
  return (c.images || []).filter(src => !limits[src] || limits[src].includes(group));
}

// ── Creature panel ────────────────────────────────────────────────
function buildCreaturePanelContent(id) {
  const c = BESTIARY[id];
  if (!c) return `<div class="panel-title">This creature hasn't been recorded yet.</div>`;
  const kind = CREATURE_KIND_LABELS[c.kind]?.single || 'Creature';

  if (!hasMetCreature(id)) {
    return `
      <div class="panel-eyebrow">${kind}</div>
      <div class="panel-title">???</div>
      <div class="panel-divider"></div>
      <p class="panel-body" style="font-style:italic; opacity:0.7;">Your party has not yet crossed paths with this creature, or lived to describe it.</p>`;
  }
  const images = visibleCreatureImages(c).map(src => imageFrameHtml(src, c.name)).join('');
  const body = hasMeaningfulContent(c.body)
    ? c.body
    : `<p class="panel-body" style="font-style:italic; opacity:0.6;">No account of this creature has yet been recorded.</p>`;
  return `
    <div class="panel-eyebrow">${kind}</div>
    <div class="panel-title">${escHtml(c.name)}</div>
    ${c.subtitle ? `<div class="panel-pronunciation">${escHtml(c.subtitle)}</div>` : ''}
    ${images}
    <div class="panel-divider"></div>
    ${body}`;
}

function openCreaturePanel(id) {
  openSecondaryPanel('creature', buildCreaturePanelContent(id));
  setPanelLink('creature', id);
  markCodexSeen('creature', [id]);
}
function closeCreaturePanel()  { closeSecondaryPanel('creature'); }

// ── Opening, closing, tabs ────────────────────────────────────────
function isCodexOpen() {
  return isPanelOpen('codex');
}

function openCodex(tab = codexTab) {
  const codex = document.getElementById('codex');
  const content = document.getElementById('codex-content');
  if (!codex || !content) return;
  const wasOpen = isCodexOpen();
  closeIndex();
  closeReenterNamePrompt();
  codexTab = validCodexTab(tab);
  // A fresh opening starts at the top (where "Continue reading" is), and
  // before rendering, so the Chronicle doesn't count whatever happened to
  // be on screen last time as read.
  if (!wasOpen) content.scrollTop = 0;
  codexLink = null;
  renderCodex();
  codex.classList.add('open');
  afterPanelOpened('codex', content, wasOpen);
  syncUrl();
}

function closeCodex() {
  const wasOpen = isCodexOpen();
  closeIndex();
  document.getElementById('codex')?.classList.remove('open');
  afterPanelClosed('codex', wasOpen);
  syncUrl();
}

// Switching tabs replaces the current history entry rather than adding
// one, so Back leaves the Codex instead of stepping through tabs.
function showCodexTab(tab) {
  codexLink = null;
  codexTab = validCodexTab(tab);
  renderCodex();
  document.getElementById('codex-content').scrollTop = 0;
  syncUrl({ replace: true });
}

function renderCodex() {
  const content = document.getElementById('codex-content');
  if (!content) return;
  codexTab = validCodexTab(codexTab);
  document.getElementById('codex-tab-party').hidden = !visibleParties().length;
  document.querySelectorAll('.codex-tab').forEach(btn => {
    const active = btn.dataset.tab === codexTab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
    btn.tabIndex = active ? 0 : -1;
  });
  content.setAttribute('aria-labelledby', `codex-tab-${codexTab}`);
  if (codexTab === 'gallery') content.innerHTML = galleryHtml();
  else if (codexTab === 'chronicle') {
    content.innerHTML = chronicleHtml();
    watchChronicleReading(content);
    refreshTextSizeButtons();
    updateChapterBar();
  }
  else if (codexTab === 'party') content.innerHTML = partyHtml();
  else content.innerHTML = bestiaryHtml();
  refreshCodexNewMarks();
}

// ── "New" markers (see newCodexIds in js/unlocks.js) ──────────────
const NEW_BADGE = '<span class="index-new">new</span>';
const CODEX_TAB_KINDS = { bestiary: 'creature', gallery: 'npc' };

function markAllSeenHtml(fresh) {
  return fresh.size
    ? `<div class="codex-mark-row"><button class="mark-all-btn" data-action="markCodexTabSeen">Mark all as seen</button></div>`
    : '';
}

// Brings the tabs' and cards' labels up to date in place (no re-render, so
// the scroll position and keyboard focus stay where they are).
function refreshCodexNewMarks() {
  const content = document.getElementById('codex-content');
  Object.entries(CODEX_TAB_KINDS).forEach(([tab, kind]) => {
    const fresh = newCodexIds(kind);
    const btn = document.getElementById(`codex-tab-${tab}`);
    btn?.querySelector('.index-new')?.remove();
    if (fresh.size) btn?.insertAdjacentHTML('beforeend', ` ${NEW_BADGE}`);
    if (tab !== codexTab) return;
    content?.querySelectorAll('.codex-card .index-new').forEach(badge => {
      if (!fresh.has(badge.closest('.codex-card').dataset[kind])) badge.remove();
    });
    if (!fresh.size) content?.querySelector('.codex-mark-row')?.remove();
  });
}

function markCodexTabSeen() {
  const kind = CODEX_TAB_KINDS[codexTab];
  if (!kind) return;
  markCodexSeen(kind, [...newCodexIds(kind)]);
  // The button has just gone; keep keyboard focus inside the Codex.
  document.getElementById('codex-content')?.focus({ preventScroll: true });
}

// The places' own "Mark all as read", in the search list or the Chronicle.
function markPlacesRead() {
  markAllLoreSeen();
  const content = document.getElementById('codex-content');
  if (isCodexOpen()) {
    content.querySelectorAll('.chronicle-entry .index-new, .chronicle-toc .mark-all-btn').forEach(n => n.remove());
    content.focus({ preventScroll: true });
  }
  // (The search can be open over the Codex.)
  if (isIndexOpen()) {
    renderIndex();
    document.getElementById('index-filter')?.focus();
  }
}

// Shown at the top of every tab until the visitor is recognised, or when a
// link led to something their party hasn't discovered (see followCodexLink).
function notRecognizedHint() {
  if (isAdminUnlocked() || getRecognizedGroup()) {
    return codexLink ? `<p class="codex-link-note" role="status">${CODEX_LINK_NOTES[codexTab]}</p>` : '';
  }
  return `<div class="codex-name-entry">
        <label class="codex-name-label" for="codex-name-input">Enter one of your characters' names to ${codexLink ? 'follow this link' : 'see what your party has discovered'}.</label>
        <div class="password-input-row">
          <input type="text" class="password-input" id="codex-name-input" placeholder="Enter a character's name…" autocomplete="off">
          <button class="password-btn" data-action="submitCodexName">Unlock</button>
        </div>
        <div class="password-error" id="codex-name-error" role="alert"></div>
      </div>`;
}

// The name box above: the Codex covers the topbar's 👤, so someone arriving
// by a shared link is recognised right here. setRecognizedIdentity redraws
// the open tab, which takes the box away — so focus moves to the content.
function submitCodexName() {
  const input = document.getElementById('codex-name-input');
  const err = document.getElementById('codex-name-error');
  if (!input || !err || !recognizeEnteredName(input, err)) return;
  const content = document.getElementById('codex-content');
  content.scrollTop = 0;
  content.focus({ preventScroll: true });
  if (codexLink) followCodexLink(codexLink);
}

// ── Links to one person, creature or step ─────────────────────────
// #codex/gallery/<key>, #codex/bestiary/<key> and #codex/chronicle/<key>
// (see js/router.js). The key is a hash, so the link itself doesn't say who
// or what it leads to; and it's only looked up among what the visitor can
// already see, so anything else (not met yet, another party's, mistyped)
// gets the same answer, below, and gives nothing away.
const CODEX_LINK_NOTES = {
  bestiary: "This link leads to a creature your party hasn't met.",
  gallery: "This link leads to someone your party hasn't met.",
  chronicle: "This link leads to a part of the story that isn't in your party's Chronicle.",
};

// The key of a link that couldn't be followed (yet): kept while its tab is
// showing, so it opens once the visitor enters a name that allows it.
let codexLink = null;

// A step is known by its party, place and heading rather than its number,
// which changes when something is added before it.
function codexLinkKey(tab, ...what) {
  return nameHash([tab, ...what].join('|'));
}

function stepLinkKey(group, step) {
  return codexLinkKey('chronicle', group, step.place, step.beat);
}

// Called with the link's tab already showing.
function followCodexLink(key) {
  codexLink = null;
  if (codexTab === 'chronicle') {
    const groups = isAdminUnlocked() ? Object.keys(GROUPS) : [getRecognizedGroup()];
    for (const group of groups) {
      const step = timelineSteps(group).find(s => stepLinkKey(group, s) === key);
      if (!step) continue;
      if (group !== chronicleGroup()) {
        chronicleGroupChoice = group; // only the GM can get here
        renderCodex();
        refreshRoute();
      }
      const entry = document.getElementById(`chronicle-step-${step.step}`);
      jumpInChronicle(entry);
      entry.querySelector('.chronicle-title').classList.add('met-mention');
      return;
    }
  } else {
    const kind = CODEX_TAB_KINDS[codexTab];
    const id = metCodexIds(kind).find(x => codexLinkKey(codexTab, x) === key);
    if (id) {
      if (kind === 'npc') openNpcPanel(id);
      else openCreaturePanel(id);
      return;
    }
  }
  codexLink = key;
  renderCodex();
}

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'codex-name-input') submitCodexName();
});

// ── Bestiary ──────────────────────────────────────────────────────
// Only creatures the visitor's group has met appear — nothing at all
// (name, art, outline or a count) for the rest.
function bestiaryHtml() {
  const ids = Object.keys(BESTIARY);
  const met = ids.filter(hasMetCreature);
  const fresh = newCodexIds('creature');
  let html = `<p class="codex-intro">Every horror your party has faced and lived to describe.</p>`;
  html += notRecognizedHint();
  html += markAllSeenHtml(fresh);

  ['legendary', 'monster', 'familiar'].forEach(kind => {
    const inKind = met.filter(id => BESTIARY[id].kind === kind);
    if (!inKind.length) return;
    html += `<h3 class="codex-section-title">${CREATURE_KIND_LABELS[kind].section}</h3><div class="codex-grid">`;
    inKind.forEach(id => {
      const c = BESTIARY[id];
      const img = visibleCreatureImages(c)[0];
      html += `<button class="codex-card" data-creature="${escHtml(id)}">
        ${img ? `<img src="${img}" alt="" loading="lazy" decoding="async">` : ''}
        <span class="codex-card-name">${escHtml(c.name)}</span>
        ${fresh.has(id) ? NEW_BADGE : ''}
      </button>`;
    });
    html += `</div>`;
  });

  if (!met.length) html += `<p class="codex-note">Nothing has crossed your path yet… that you know of.</p>`;
  return html;
}

// ── Faces of the Hollow ───────────────────────────────────────────────
// Where an NPC is listed: their `location` in NPCS (a Wickermoor id) if
// set; otherwise the first place, in chapter order, whose readable lore
// mentions them — so a newly added NPC still lands somewhere sensible.
function npcGalleryLocation(id) {
  const group = getRecognizedGroup();
  if (NPCS[id]?.location) return NPCS[id].location;
  const name = getRecognizedName();
  const mention = WICKERMOOR_HOTSPOTS
    .filter(hs => isUnlockedForGroup(hs.id, group) && npcIdsIn(revealedLoreHtml(hs.id, group, name)).includes(id))
    .sort((a, b) => (WM_CHAPTERS[a.id]?.chapter ?? 99) - (WM_CHAPTERS[b.id]?.chapter ?? 99))[0];
  return mention ? mention.id : null;
}

// GALLERY_SECTIONS (data/descriptions.json) can file people differently
// from one section per place:
//   { "title": "Outsiders", "npcs": ["phillip", ...] }
//       these people under their own heading, in the order listed, at
//       the top, before the places;
//   { "places": ["wm_dawns_gate", "wm_crimson"] }
//       the people of several places shown as one section. Its heading
//       names only the places the visitor has unlocked, so it gives
//       nothing away, and anyone from one of them goes here as soon as the
//       visitor has unlocked any of them.
function gallerySectionConfig() {
  return (typeof GALLERY_SECTIONS !== 'undefined' && GALLERY_SECTIONS) || [];
}

// "The Crimson Monastery" reads "the Crimson Monastery" after an "&".
function joinPlaceLabels(ids) {
  return ids
    .map((id, i) => {
      const label = WICKERMOOR_HOTSPOTS.find(h => h.id === id)?.label || id;
      return i > 0 ? label.replace(/^The /, 'the ') : label;
    })
    .join(' & ');
}

function galleryHtml() {
  const group = getRecognizedGroup();
  const known = [...knownNpcIds()].filter(id => NPCS[id]);
  const config = gallerySectionConfig();
  const npcSection = new Map();
  const placeSection = new Map();
  config.forEach((s, i) => {
    (s.npcs || []).forEach(id => npcSection.set(id, i));
    (s.places || []).forEach(place => placeSection.set(place, i));
  });
  const unlockedOf = i => (config[i].places || []).filter(place => isUnlockedForGroup(place, group));

  // Each person's section: a GALLERY_SECTIONS entry ("cfg:<index>"), their
  // place's id, or null — "Elsewhere in the Hollow", for people from a
  // place the visitor hasn't unlocked, which mustn't be named.
  const sections = new Map();
  known.forEach(id => {
    let key = null;
    if (npcSection.has(id)) key = `cfg:${npcSection.get(id)}`;
    else {
      const loc = npcGalleryLocation(id);
      if (loc && placeSection.has(loc)) key = unlockedOf(placeSection.get(loc)).length ? `cfg:${placeSection.get(loc)}` : null;
      else if (loc && isUnlockedForGroup(loc, group)) key = loc;
    }
    if (!sections.has(key)) sections.set(key, []);
    sections.get(key).push(id);
  });

  // The named groups such as Outsiders, in the order listed; then places by
  // chapter (a combined section by its earliest place); then Elsewhere.
  const placeOrder = id => [WM_CHAPTERS[id]?.chapter ?? 99, chapterListOrder(id)];
  const sortKey = key => {
    if (key === null) return [999, 0];
    if (!key.startsWith('cfg:')) return placeOrder(key);
    const i = Number(key.slice(4));
    if (config[i].npcs) return [-1, i];
    return unlockedOf(i).map(placeOrder).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0];
  };
  const title = key => {
    if (key === null) return 'Elsewhere in the Hollow';
    if (!key.startsWith('cfg:')) return joinPlaceLabels([key]);
    const s = config[Number(key.slice(4))];
    return s.npcs ? s.title : joinPlaceLabels(unlockedOf(Number(key.slice(4))));
  };
  const sorted = [...sections.keys()].sort((a, b) => {
    const [a1, a2] = sortKey(a), [b1, b2] = sortKey(b);
    return a1 - b1 || a2 - b2;
  });

  let html = `<p class="codex-intro">Faces your party has come to know in the hollow — friend, foe, and everything between.</p>`;
  html += notRecognizedHint();
  const fresh = newCodexIds('npc');
  html += markAllSeenHtml(fresh);
  sorted.forEach(key => {
    const listed = key && key.startsWith('cfg:') && config[Number(key.slice(4))].npcs;
    const ids = sections.get(key).sort(listed
      ? (a, b) => listed.indexOf(a) - listed.indexOf(b)
      : (a, b) => NPCS[a].name.localeCompare(NPCS[b].name));
    html += `<h3 class="codex-section-title">${escHtml(title(key))}</h3><div class="codex-grid portraits">`;
    ids.forEach(id => {
      const portrait = visiblePortrait(NPCS[id]);
      html += `<button class="codex-card${NPCS[id].wideCard ? ' wide' : ''}" data-npc="${escHtml(id)}">
        ${portrait
          ? `<img src="${portrait}" alt="" loading="lazy" decoding="async">`
          : '<span class="codex-card-noportrait" aria-hidden="true">⬡</span>'}
        <span class="codex-card-name">${escHtml(NPCS[id].name)}</span>
        ${fresh.has(id) ? NEW_BADGE : ''}
      </button>`;
    });
    html += `</div>`;
  });
  return html;
}

// Places sharing a chapter keep the order they're listed in WM_CHAPTERS —
// so the data's order is the travel order (and the place to change it).
function chapterListOrder(id) {
  const i = Object.keys(WM_CHAPTERS).indexOf(id);
  return i === -1 ? Infinity : i;
}

// ── Chronicle ─────────────────────────────────────────────────────
// Whose story the Chronicle shows: the visitor's own group — or, for the
// GM (admin), whichever group they've picked with the switcher.
let chronicleGroupChoice = null;

function chronicleGroup() {
  if (isAdminUnlocked()) return chronicleGroupChoice || Object.keys(GROUPS)[0];
  return getRecognizedGroup();
}

function groupCanSee(place, group) {
  const rule = UNLOCKS[place];
  return !!group && (rule === 'all' || (Array.isArray(rule) && rule.includes(group)));
}

// Splits a lore entry at its section headings (<p class="panel-subheader">)
// into [{ title, html }]; text before the first heading has title ''.
function loreSections(html) {
  const sections = [{ title: '', html: '' }];
  String(html || '').split(/(<p class="panel-subheader">[\s\S]*?<\/p>)/).forEach(part => {
    const m = part.match(/^<p class="panel-subheader">([\s\S]*?)<\/p>$/);
    if (m) sections.push({ title: m[1].replace(/<[^>]*>/g, '').trim(), html: '' });
    else sections[sections.length - 1].html += part;
  });
  return sections.filter(s => s.title || hasMeaningfulContent(s.html));
}

// A group's story as numbered steps, in the order it was played:
// STORY_ORDER[group] lists beats ({ place, beat?, date?, at? }; `at` is
// only for the route on the map, see js/route.js). Anything the
// group has unlocked that the order doesn't mention yet follows at the
// end, by chapter, so a new unlock shows up even before it's been placed.
// Shared by the Chronicle and the step numbers in each place's panel.
function timelineSteps(group) {
  if (!group) return [];
  const steps = [];
  const listed = new Set();
  ((typeof STORY_ORDER !== 'undefined' && STORY_ORDER[group]) || []).forEach(b => {
    if (!groupCanSee(b.place, group) || !WICKERMOOR_HOTSPOTS.some(h => h.id === b.place)) return;
    steps.push({ place: b.place, beat: b.beat || '', date: b.date || '', at: b.at || '' });
    listed.add(b.place);
  });
  WICKERMOOR_HOTSPOTS
    .filter(hs => groupCanSee(hs.id, group) && !listed.has(hs.id))
    .sort((a, b) => (WM_CHAPTERS[a.id]?.chapter ?? 99) - (WM_CHAPTERS[b.id]?.chapter ?? 99) || chapterListOrder(a.id) - chapterListOrder(b.id))
    .forEach(hs => steps.push({ place: hs.id, beat: '', date: '' }));
  return steps.map((s, i) => ({ ...s, step: i + 1 }));
}

// Puts each beat's timeline step number in front of its heading in a
// place's panel (and in front of the panel's lore when the whole place is
// one beat), so the order things happened in can be followed from the map
// too — gaps in the numbers are what happened elsewhere in between.
function numberStoryBeats(html, place, group) {
  const steps = timelineSteps(group).filter(s => s.place === place);
  if (!steps.length) return html;
  const chip = n => `<span class="beat-step" title="Step ${n} of your party's story">${n}</span>`;
  const whole = steps.find(s => !s.beat);
  let out = html.replace(/<p class="panel-subheader">([\s\S]*?)<\/p>/g, (m, inner) => {
    const title = inner.replace(/<[^>]*>/g, '').trim();
    const s = steps.find(x => x.beat === title);
    return s ? `<p class="panel-subheader" data-beat="${escHtml(title)}">${chip(s.step)}${inner}</p>` : m;
  });
  if (whole) out = `<p class="beat-whole">${chip(whole.step)}In your party's story</p>` + out;
  return out;
}

// The images a place's text can name with [[image]] tokens.
function placeImages(place) {
  return [...(WM_SCENES[place] || []), ...(WM_PORTRAITS[place] || [])];
}

// One beat of the Chronicle, written out in full: the beat's own section of
// the group's write-up (or the whole text). The images the section names
// become its pictures (shown beside the text, not in it); without any, the
// place's chapter art is offered instead.
function timelineBeat(step, group, seen) {
  const { place, beat: beatTitle, date } = step;
  const hs = WICKERMOOR_HOTSPOTS.find(h => h.id === place);
  if (!hs) return null;
  const ch = WM_CHAPTERS[place] || {};
  const entry = WM_LORE[place];
  const own = !!(entry && typeof entry === 'object' && entry.byGroup && hasMeaningfulContent(entry.byGroup[group]));
  const name = group === getRecognizedGroup() ? getRecognizedName() : null;
  const raw = revealedLoreHtml(place, group, name);

  let body = raw;
  let beat = '';
  if (beatTitle) {
    const sections = loreSections(raw);
    const i = sections.findIndex(s => s.title === beatTitle);
    if (i !== -1) {
      beat = beatTitle;
      body = sections[i].html;
      // Whatever comes before the first heading (often the place's opening
      // picture) belongs with the first beat.
      const firstTitled = sections.findIndex(s => s.title);
      if (i === firstTitled && i > 0) body = sections[0].html + body;
    }
  }

  const images = placeImages(place);
  const pictures = [];
  body = body.replace(/\[\[([^\]]+)\]\]/g, (m, rawName) => {
    const src = images.find(s => !pictures.includes(s) && imageBasename(s) === rawName.trim());
    if (src) pictures.push(src);
    return '';
  });
  if (!pictures.length && ch.art) pictures.push(ch.art);

  return {
    hs, beat, date, step: step.step,
    linkBeat: beatTitle,
    chapter: ch.chapter ?? 99,
    title: ch.title || '',
    heading: ch.heading || '',
    pictures,
    own,
    isNew: isNewLore(place, seen),
    body,
  };
}

// Each picture appears once, at the first beat that has it — a place
// visited over several beats doesn't repeat the same image every time.
function chronicleEntries() {
  const group = chronicleGroup();
  const seen = loadSeenLore();
  const shown = new Set();
  return timelineSteps(group).map(s => timelineBeat(s, group, seen)).filter(Boolean).map(e => {
    e.pictures = e.pictures.filter(src => !shown.has(src));
    e.pictures.forEach(src => shown.add(src));
    return e;
  });
}

// The heading an entry is filed under. WM_CHAPTERS can give a `heading`
// of its own — e.g. "Interlude · The Webwoods" for a homebrew session that
// isn't one of the book's chapters.
function chronicleHeading(e) {
  if (e.heading) return e.heading;
  if (e.chapter === 99) return 'Elsewhere in the Hollow';
  return `Chapter ${e.chapter}${e.title ? ' · ' + e.title : ''}`;
}

function chronicleHtml() {
  let html = `<p class="codex-intro">The tale of your party's wanderings through Wickermoor Hollow, in the order it happened.</p>`;
  if (isAdminUnlocked()) {
    const current = chronicleGroup();
    html += `<div class="chronicle-groups" role="group" aria-label="Show the story of">` +
      Object.keys(GROUPS).map(g => `<button class="chronicle-group${g === current ? ' active' : ''}" data-chronicle-group="${escHtml(g)}" aria-pressed="${g === current}">Group ${escHtml(g)}</button>`).join('') +
      `</div>`;
  }
  html += notRecognizedHint();
  const entries = chronicleEntries();
  if (!entries.length) return html;

  // Chapter list: one link per heading, in story order (a chapter the
  // party came back to later is listed again, with its own steps).
  const runs = [];
  entries.forEach(e => {
    const label = chronicleHeading(e);
    const last = runs[runs.length - 1];
    if (last && last.label === label) last.to = e.step;
    else runs.push({ label, from: e.step, to: e.step });
  });

  const resume = chronicleResumeStep(entries);
  html += `<nav class="chronicle-toc" aria-label="Reading the Chronicle">` +
    `<button class="chronicle-print" data-print-top title="Print the Chronicle, or save it as a PDF">Print / PDF</button>` +
    (resume ? `<button class="chronicle-resume" data-chronicle-jump="chronicle-step-${resume}">Continue reading · step ${resume}</button>` : '') +
    (entries.some(e => e.isNew) ? `<button class="mark-all-btn" data-action="markPlacesRead">Mark all as read</button>` : '') +
    `</nav>` + chapterBarHtml(runs);

  // The last beat of each place: reading to the end of it counts as having
  // read that place's lore (clears its "new" marker on the map).
  const lastOfPlace = new Map();
  entries.forEach(e => lastOfPlace.set(e.hs.id, e.step));

  let run = -1;
  let lastHeading = null;
  const trackShown = new Set();
  html += `<ol class="chronicle">`;
  entries.forEach(e => {
    const label = chronicleHeading(e);
    if (label !== lastHeading) {
      lastHeading = label;
      run++;
      html += `<li class="chronicle-chapter" id="chronicle-ch-${run}" aria-hidden="true">${escHtml(label)}</li>`;
    }
    // A place's ambience track is offered once, at its first beat.
    const track = trackShown.has(e.hs.id) ? '' : trackButtonHtml(e.hs.id);
    trackShown.add(e.hs.id);
    html += `<li class="chronicle-entry" id="chronicle-step-${e.step}" data-step="${e.step}" data-place="${escHtml(e.hs.id)}"${lastOfPlace.get(e.hs.id) === e.step ? ' data-last-of-place' : ''}>
      <div class="chronicle-head">
        <div class="chronicle-meta"><span class="chronicle-step">${e.step}</span>${e.beat ? escHtml(e.hs.label) : ''}${e.date ? `<span class="chronicle-date">${escHtml(e.date)}</span>` : ''}</div>
        <h4 class="chronicle-title">${escHtml(e.beat || e.hs.label)}
          ${e.own ? '' : `<span class="chronicle-tag">Visited</span>`}
          ${e.isNew ? `<span class="index-new">new</span>` : ''}
        </h4>
      </div>
      ${e.pictures.length ? `<div class="chronicle-figures">${e.pictures.map(src =>
        `<button class="chronicle-figure" data-lightbox="${escHtml(src)}" aria-label="Show the picture larger"><img src="${src}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div>` : ''}
      <div class="chronicle-body">${e.body}</div>
      <div class="chronicle-actions">
        <button class="chronicle-read" data-chronicle="${escHtml(e.hs.id)}" data-beat="${escHtml(e.beat)}">Show on the map</button>
        <button class="chronicle-read" data-action="copyStepLink" data-key="${stepLinkKey(chronicleGroup(), { place: e.hs.id, beat: e.linkBeat })}" title="Copy a link to this step">Copy link</button>
        ${track}
      </div>
    </li>`;
  });
  html += `</ol>`;
  return html;
}

// ── Reading progress ──────────────────────────────────────────────
// Remembers, per group, every step read to its end, so the Chronicle can
// offer "Continue reading" at the earliest one that hasn't been — also for
// a reader who jumped ahead, or once a new session's beats have been added.
// (Saves from before this was a list hold just the furthest step read;
// everything up to it still counts as read.)
const CHRONICLE_PROGRESS_KEY = 'druskenvald_chronicle_read';

function loadChronicleProgress() {
  try { return JSON.parse(store.get(CHRONICLE_PROGRESS_KEY)) || {}; }
  catch { return {}; }
}

function chronicleStepsRead(group) {
  const saved = loadChronicleProgress()[group];
  if (Array.isArray(saved)) return new Set(saved);
  return new Set(Array.from({ length: Number(saved) || 0 }, (_, i) => i + 1));
}

function chronicleResumeStep(entries) {
  const read = chronicleStepsRead(chronicleGroup());
  const next = entries.find(e => !read.has(e.step));
  return read.size && next ? next.step : null;
}

function noteChronicleStepRead(step) {
  const group = chronicleGroup();
  const read = chronicleStepsRead(group);
  if (read.has(step)) return;
  const progress = loadChronicleProgress();
  progress[group] = [...read, step].sort((a, b) => a - b);
  store.set(CHRONICLE_PROGRESS_KEY, JSON.stringify(progress));
}

// Watches for the end of each beat scrolling into view: that step counts
// as read, and at a place's last beat, so does the place's lore — but only
// in the visitor's own group's story (not one the GM is browsing).
let chronicleObserver = null;

function watchChronicleReading(content) {
  chronicleObserver?.disconnect();
  chronicleObserver = null;
  if (typeof IntersectionObserver === 'undefined') return;
  const ownStory = chronicleGroup() === getRecognizedGroup();
  chronicleObserver = new IntersectionObserver(seen => {
    seen.forEach(({ isIntersecting, target }) => {
      if (!isIntersecting) return;
      chronicleObserver.unobserve(target);
      const entry = target.closest('.chronicle-entry');
      noteChronicleStepRead(Number(entry.dataset.step));
      if (ownStory && entry.hasAttribute('data-last-of-place')) {
        const place = entry.dataset.place;
        markLoreSeen(place);
        content.querySelectorAll(`.chronicle-entry[data-place="${place}"] .index-new`).forEach(n => n.remove());
        if (!content.querySelector('.chronicle-entry .index-new')) content.querySelector('.chronicle-toc .mark-all-btn')?.remove();
      }
    });
  }, { root: content });
  content.querySelectorAll('.chronicle-actions').forEach(n => chronicleObserver.observe(n));
}

// "Show on the map" opens the location's own panel over the Codex,
// scrolled to the beat's section; closing it (or Back) returns here.
function openChronicleEntry(id, beatTitle) {
  const hs = WICKERMOOR_HOTSPOTS.find(h => h.id === id);
  if (!hs) return;
  if (getActiveMapKey() !== 'wickermoor') openWickermoor();
  openPanel(hs.id, hs.label);
  if (!beatTitle) return;
  const heading = [...document.querySelectorAll('#panel-content .panel-subheader')]
    .find(h => (h.dataset.beat || h.textContent.trim()) === beatTitle);
  if (heading) requestAnimationFrame(() => heading.scrollIntoView({ block: 'start' }));
}

// ── Where the party met someone ───────────────────────────────────
// The steps of the group's story whose text names this person, in story
// order. Built only from what the Chronicle itself shows that group, so a
// person's page never points at anything the visitor can't already read.
function npcStorySteps(id) {
  const group = chronicleGroup();
  const seen = loadSeenLore();
  return timelineSteps(group)
    .map(s => timelineBeat(s, group, seen))
    .filter(e => e && npcIdsIn(e.body).includes(id));
}

// The place a person is filed under in Faces of the Hollow, for those the
// story text doesn't name. Only a place the visitor has unlocked, and not
// for people filed under a heading of their own (Outsiders), whose place
// the gallery doesn't tell either.
function npcKnownPlace(id) {
  if (!knownNpcIds().has(id) || gallerySectionConfig().some(s => s.npcs?.includes(id))) return null;
  const place = npcGalleryLocation(id);
  if (!place || !isUnlockedForGroup(place, getRecognizedGroup())) return null;
  return WICKERMOOR_HOTSPOTS.find(h => h.id === place) || null;
}

// The links under a person's bio (see buildNpcPanelContent in js/panels.js).
function npcMeetingsHtml(id) {
  const steps = npcStorySteps(id);
  if (steps.length) {
    const title = isAdminUnlocked() ? `In group ${escHtml(chronicleGroup())}'s story` : "In your party's story";
    return `<div class="panel-section-title">${title}</div><ul class="met-list">` + steps.map(e =>
      `<li><button class="met-link" data-action="openMeeting" data-person="${escHtml(id)}" data-place="${escHtml(e.hs.id)}" data-beat="${escHtml(e.beat)}" data-step="${e.step}">
        <span class="chronicle-step">${e.step}</span>
        <span>${escHtml(e.beat || e.hs.label)}${e.beat ? `<span class="met-place">${escHtml(e.hs.label)}</span>` : ''}</span>
      </button></li>`).join('') + `</ul>`;
  }
  const hs = npcKnownPlace(id);
  return hs
    ? `<div class="panel-section-title">Known from</div><ul class="met-list"><li><button class="met-link" data-action="openMeeting" data-place="${escHtml(hs.id)}">${escHtml(hs.label)}</button></li></ul>`
    : '';
}

// Follows one of those links: the person's page gives way to the place's
// own panel, at the passage that names them. The GM's place panels show
// the general text rather than a group's, so for them it's the Chronicle
// of the group they're reading.
function openMeeting({ person, place, beat, step }) {
  closeNpcPanel();
  closeVillage();
  let link;
  if (step && isAdminUnlocked()) {
    if (currentOpenPanelId) closePanel();
    if (isCodexOpen()) showCodexTab('chronicle');
    else openCodex('chronicle');
    link = document.querySelector(`#chronicle-step-${step} .chronicle-body [data-npc="${person}"]`);
  } else {
    openChronicleEntry(place, beat);
    if (!person) return;
    // The first mention under the beat's heading; a place's first beat also
    // has the text before any heading.
    let heading = '';
    const links = [];
    document.querySelectorAll('#panel-content .panel-subheader, #panel-content [data-npc]').forEach(el => {
      if (!el.dataset.npc) heading = el.dataset.beat || '';
      else if (el.dataset.npc === person) links.push({ el, heading });
    });
    link = (links.find(l => l.heading === (beat || '')) || links[0])?.el;
  }
  if (!link) return;
  link.classList.add('met-mention');
  link.focus({ preventScroll: true });
  requestAnimationFrame(() => link.scrollIntoView({ block: 'center' }));
}

document.addEventListener('click', e => {
  const read = e.target.closest?.('[data-chronicle]');
  if (read) { openChronicleEntry(read.dataset.chronicle, read.dataset.beat); return; }
  const figure = e.target.closest?.('[data-lightbox]');
  if (figure) { openLightbox(figure.dataset.lightbox); return; }
  const jump = e.target.closest?.('[data-chronicle-jump]');
  if (jump) {
    closeChapterList({ returnFocus: true });
    jumpInChronicle(document.getElementById(jump.dataset.chronicleJump));
    return;
  }
  if (e.target.closest?.('[data-print-top]')) { printTopLayer(); return; }
  const pick = e.target.closest?.('[data-chronicle-group]');
  if (pick) {
    chronicleGroupChoice = pick.dataset.chronicleGroup;
    renderCodex();
    refreshRoute(); // the GM's route follows the group being read
  }
});

// A picture (from the Chronicle or any lore panel) shown full size over
// everything; any click or Escape closes it (before Escape reaches the
// panel or Codex underneath), and focus goes back to the picture it came
// from.
let lightboxReturnFocus = null;

function openLightbox(src) {
  let box = document.getElementById('lightbox');
  if (!box) {
    box = document.createElement('div');
    box.id = 'lightbox';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Picture (click or press Escape to close)');
    box.tabIndex = -1;
    box.innerHTML = '<img alt="">';
    box.addEventListener('click', closeLightbox);
    document.body.appendChild(box);
  }
  lightboxReturnFocus = document.activeElement;
  box.querySelector('img').src = src;
  box.classList.add('open');
  box.focus({ preventScroll: true });
  syncUrl();
}

function closeLightbox() {
  const box = document.getElementById('lightbox');
  if (!box?.classList.contains('open')) return;
  box.classList.remove('open');
  if (lightboxReturnFocus?.isConnected) lightboxReturnFocus.focus({ preventScroll: true });
  lightboxReturnFocus = null;
  syncUrl();
}

// Panel pictures are <img role="button"> rather than real buttons (so the
// frame's styling stays as it is), so Enter/Space are handled here.
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const pic = e.target.closest?.('img[data-lightbox]');
  if (!pic) return;
  e.preventDefault();
  openLightbox(pic.dataset.lightbox);
});

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !document.getElementById('lightbox')?.classList.contains('open')) return;
  e.stopImmediatePropagation();
  closeLightbox();
}, true);

// Arrow keys move between the tabs (standard tablist behaviour).
document.addEventListener('keydown', e => {
  if (!e.target.classList?.contains('codex-tab')) return;
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const tabs = CODEX_TABS.filter(tab => validCodexTab(tab) === tab);
  const i = tabs.indexOf(codexTab);
  const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
  showCodexTab(next);
  document.getElementById(`codex-tab-${next}`)?.focus();
});
