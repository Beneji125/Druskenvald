// The 🔍 quick-jump index: a filterable list of everything this visitor
// can see — the main map's places, Wickermoor locations their group has
// discovered (undiscovered ones are only counted, never named), species,
// and the people mentioned in lore they can read. Opened from the topbar,
// from the Codex's own 🔍, or with the "/" key in either. Typing three or more letters also searches the
// text of everything the visitor can read ("In the lore", below).
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

function npcIdsIn(html) {
  return [...String(html || '').matchAll(/data-npc="([^"]+)"/g)].map(m => m[1]);
}

// The people a visitor knows of — named in the provinces' lore (open to
// all) or in Wickermoor lore their group has unlocked, or marked in NPCS
// as met by their group (`metBy`, for people the story text doesn't name).
// Listing every NPC would spoil who turns up in places their party hasn't
// been (the GM, though, sees everyone). Shared with the Codex's Faces of
// the Hollow.
function knownNpcIds() {
  // The GM knows everyone (as the Bestiary shows them every creature).
  if (isAdminUnlocked()) return new Set(Object.keys(NPCS));
  const group = getRecognizedGroup();
  const name = getRecognizedName();
  const ids = new Set();
  Object.entries(NPCS).forEach(([id, n]) => { if (group && n.metBy?.includes(group)) ids.add(id); });
  Object.values(LORE).forEach(l => npcIdsIn(l.body).forEach(id => ids.add(id)));
  WICKERMOOR_HOTSPOTS
    .filter(hs => isUnlockedForGroup(hs.id, group))
    .forEach(hs => npcIdsIn(revealedLoreHtml(hs.id, group, name)).forEach(id => ids.add(id)));
  return ids;
}

// Built fresh each time the index opens or the filter changes, since what's
// visible depends on who the visitor is recognized as.
function indexSections() {
  const group = getRecognizedGroup();

  const places = MAIN_HOTSPOTS_SVG.map(hs => hs.isWickermoor
    // (Closing the Codex, if searching from there, as it covers the map.)
    ? { label: 'Wickermoor Hollow', go: () => { openWickermoor(); closeCodex(); } }
    : { label: hs.label, go: () => { if (getActiveMapKey() !== 'main') returnToMain(); openPanel(hs.id, hs.label); } });

  const unlocked = WICKERMOOR_HOTSPOTS.filter(hs => isUnlockedForGroup(hs.id, group));
  const seen = loadSeenLore();
  const hollow = unlocked.map(hs => ({
    label: hs.label,
    isNew: isNewLore(hs.id, seen),
    go: () => { if (getActiveMapKey() !== 'wickermoor') openWickermoor(); openPanel(hs.id, hs.label); },
  }));
  const undiscovered = WICKERMOOR_HOTSPOTS.length - unlocked.length;

  const species = Object.entries(SPECIES).map(([id, sp]) => ({ label: sp.name, go: () => openSpeciesPanel(id) }));

  const newPeople = newCodexIds('npc');
  const people = metCodexIds('npc').map(id => ({ label: NPCS[id].name, isNew: newPeople.has(id), go: () => openNpcPanel(id) }));

  const newCreatures = newCodexIds('creature');
  const creatures = metCodexIds('creature')
    .map(id => ({ label: BESTIARY[id].name, isNew: newCreatures.has(id), go: () => openCreaturePanel(id) }));

  const byLabel = (a, b) => a.label.localeCompare(b.label);
  return [
    { title: 'Druskenvald', items: places.sort(byLabel) },
    {
      title: 'Wickermoor Hollow',
      items: hollow.sort(byLabel),
      canMarkRead: hollow.some(item => item.isNew),
      note: undiscovered ? `${undiscovered} ${undiscovered === 1 ? 'place remains' : 'places remain'} undiscovered.` : '',
    },
    { title: 'Species', items: species.sort(byLabel) },
    { title: 'People', items: people.sort(byLabel) },
    { title: 'Bestiary', items: creatures.sort(byLabel) },
  ];
}

// ── Searching the lore itself ─────────────────────────────────────
// Every passage this visitor can read, split at its headings so a result
// can say where it is and jump there: the provinces' lore, their party's
// unlocked Wickermoor lore, the species, and the bios of the people and
// creatures they've met. Nothing they can't read is searched, so a search
// never reveals what's behind a "???". Built once per identity and kept.
const LORE_HEADING_CLASSES = ['panel-subheader', 'panel-section-title', 'panel-subsection-title'];
let searchDocsCache = { key: null, docs: [] };

// Lowercased with accents dropped, so "sean" finds "Seán". Returns the
// folded text and, for each of its characters, where it came from in the
// original (folding can change the length).
function foldText(text) {
  let folded = '';
  const from = [];
  for (let i = 0; i < text.length; i++) {
    const f = text[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (let k = 0; k < f.length; k++) from.push(i);
    folded += f;
  }
  return { folded, from };
}

function foldTerm(term) { return foldText(term).folded; }

// Lore HTML -> [{ section, text }], split at its headings. DOMParser,
// not innerHTML on a live element, so no pictures are fetched.
function loreTextSections(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const sections = [{ section: '', text: '' }];
  doc.body.childNodes.forEach(node => {
    const isHeading = node.nodeType === 1 && LORE_HEADING_CLASSES.some(c => node.classList.contains(c));
    const text = (node.textContent || '').replace(/\[\[[^\]]*\]\]/g, ' ');
    if (isHeading) sections.push({ section: text.replace(/\s+/g, ' ').trim(), text: '' });
    else sections[sections.length - 1].text += ' ' + text;
  });
  return sections
    .map(s => ({ section: s.section, text: s.text.replace(/\s+/g, ' ').trim() }))
    .filter(s => s.text);
}

function searchDocuments() {
  const group = getRecognizedGroup();
  const name = getRecognizedName();
  const key = `${isAdminUnlocked()}|${group}|${name}`;
  if (searchDocsCache.key === key) return searchDocsCache.docs;

  const docs = [];
  const add = (kind, label, html, open) => loreTextSections(html).forEach(({ section, text }) => {
    docs.push({ kind, label, section, text, ...foldText(text), open });
  });

  WICKERMOOR_HOTSPOTS.filter(hs => isUnlockedForGroup(hs.id, group)).forEach(hs => add('hollow', hs.label,
    revealedLoreHtml(hs.id, group, name),
    () => { if (getActiveMapKey() !== 'wickermoor') openWickermoor(); openPanel(hs.id, hs.label); return 'panel-content'; }));
  MAIN_HOTSPOTS_SVG.filter(hs => !hs.isWickermoor && LORE[hs.id]).forEach(hs => {
    const lore = LORE[hs.id];
    add('province', lore.title || hs.label, `${lore.quote ? `<p>${lore.quote}</p>` : ''}${lore.body || ''}`,
      () => { if (getActiveMapKey() !== 'main') returnToMain(); openPanel(hs.id, hs.label); return 'panel-content'; });
  });
  [...knownNpcIds()].filter(id => NPCS[id]?.body).forEach(id => add('person', NPCS[id].name, NPCS[id].body,
    () => { openNpcPanel(id); return 'npc-panel-content'; }));
  Object.keys(BESTIARY).filter(id => hasMetCreature(id) && BESTIARY[id].body).forEach(id => add('creature', BESTIARY[id].name, BESTIARY[id].body,
    () => { openCreaturePanel(id); return 'creature-panel-content'; }));
  Object.entries(SPECIES).filter(([, sp]) => sp.body).forEach(([id, sp]) => add('species', sp.name, sp.body,
    () => { openSpeciesPanel(id); return 'species-panel-content'; }));

  searchDocsCache = { key, docs };
  return docs;
}

const LORE_SEARCH_MIN = 3;
const LORE_SEARCH_LIMIT = 40;

// Passages containing every word of the query (in any order), in the
// order above — the party's own story first.
function searchLore(query) {
  const terms = query.split(/\s+/).map(foldTerm).filter(Boolean);
  if (!terms.length || query.replace(/\s+/g, '').length < LORE_SEARCH_MIN) return { terms, hits: [], more: 0 };
  const matches = searchDocuments().filter(d => terms.every(t => d.folded.includes(t)));
  return { terms, hits: matches.slice(0, LORE_SEARCH_LIMIT), more: Math.max(0, matches.length - LORE_SEARCH_LIMIT) };
}

// A short excerpt around the first match, with every match marked.
function snippetHtml(doc, terms) {
  const at = doc.folded.indexOf(terms[0]);
  const start0 = doc.from[at] ?? 0;
  let start = Math.max(0, start0 - 50);
  let end = Math.min(doc.text.length, start0 + 110);
  if (start > 0) start = doc.text.indexOf(' ', start) + 1 || start;
  if (end < doc.text.length) end = doc.text.lastIndexOf(' ', end) > start0 ? doc.text.lastIndexOf(' ', end) : end;
  const excerpt = doc.text.slice(start, end);
  return (start > 0 ? '…' : '') + markTerms(excerpt, terms) + (end < doc.text.length ? '…' : '');
}

// Escapes `text` and wraps each occurrence of any of `terms` in <mark>.
function markTerms(text, terms) {
  const { folded, from } = foldText(text);
  const marks = new Array(text.length).fill(false);
  terms.forEach(t => {
    for (let i = folded.indexOf(t); i !== -1; i = folded.indexOf(t, i + 1)) {
      for (let k = from[i]; k <= from[i + t.length - 1]; k++) marks[k] = true;
    }
  });
  let out = '';
  for (let i = 0; i < text.length;) {
    let j = i;
    while (j < text.length && marks[j] === marks[i]) j++;
    const chunk = escHtml(text.slice(i, j));
    out += marks[i] ? `<mark>${chunk}</mark>` : chunk;
    i = j;
  }
  return out;
}

// After a lore result opens its panel: every match in the panel is
// highlighted, and the reader is taken to the first one in the passage
// that matched (just below its heading), not merely the top of the panel.
function highlightInPanel(contentId, terms, section) {
  const content = document.getElementById(contentId);
  if (!content || !terms.length) return;
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(node => {
    if (!node.nodeValue.trim() || node.parentElement.closest('button, .panel-title')) return;
    const html = markTerms(node.nodeValue, terms);
    if (!html.includes('<mark>')) return;
    const span = document.createElement('span');
    span.innerHTML = html.replace(/<mark>/g, '<mark class="search-hit">');
    node.replaceWith(...span.childNodes);
  });
  const hits = [...content.querySelectorAll('mark.search-hit')];
  const heading = section && [...content.querySelectorAll(LORE_HEADING_CLASSES.map(c => '.' + c).join(','))]
    .find(h => (h.dataset.beat || h.textContent).replace(/\s+/g, ' ').trim() === section);
  const target = (heading && hits.find(m => heading.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING)) || hits[0];
  if (target) requestAnimationFrame(() => target.scrollIntoView({ block: 'center' }));
}

// Items rendered by the last renderIndex(), in on-screen order, so Enter in
// the filter box can open the first match.
let indexVisibleItems = [];

function renderIndex() {
  const results = document.getElementById('index-results');
  const filter = (document.getElementById('index-filter')?.value || '').trim().toLowerCase();
  if (!results) return;

  results.innerHTML = '';
  indexVisibleItems = [];
  indexSections().forEach(section => {
    const items = section.items.filter(item => !filter || item.label.toLowerCase().includes(filter));
    if (!items.length && (filter || !section.note)) return;

    const heading = document.createElement('div');
    heading.className = 'index-section-title';
    heading.textContent = section.title;
    if (section.canMarkRead && !filter) {
      heading.insertAdjacentHTML('beforeend',
        '<button class="mark-all-btn" data-action="markPlacesRead" aria-label="Mark all Wickermoor places as read">Mark all as read</button>');
    }
    results.appendChild(heading);

    items.forEach(item => {
      const btn = document.createElement('button');
      btn.className = 'index-item';
      btn.textContent = item.label;
      if (item.isNew) {
        const badge = document.createElement('span');
        badge.className = 'index-new';
        badge.textContent = 'new';
        btn.appendChild(badge);
      }
      btn.addEventListener('click', () => openIndexItem(item));
      results.appendChild(btn);
      indexVisibleItems.push(item);
    });

    if (section.note && !filter) {
      const note = document.createElement('div');
      note.className = 'index-note';
      note.textContent = section.note;
      results.appendChild(note);
    }
  });

  // Passages of lore containing the words typed.
  const { terms, hits, more } = searchLore(filter);
  if (hits.length) {
    const heading = document.createElement('div');
    heading.className = 'index-section-title';
    heading.textContent = 'In the lore';
    results.appendChild(heading);
    hits.forEach(doc => {
      const btn = document.createElement('button');
      btn.className = 'index-item index-lore-hit';
      btn.innerHTML = `<span class="index-hit-where">${escHtml(doc.label)}${doc.section ? ` <span class="index-hit-section">· ${escHtml(doc.section)}</span>` : ''}</span>` +
        `<span class="index-snippet">${snippetHtml(doc, terms)}</span>`;
      const item = {
        label: doc.label,
        go: () => { const contentId = doc.open(); highlightInPanel(contentId, terms, doc.section); },
      };
      btn.addEventListener('click', () => openIndexItem(item));
      results.appendChild(btn);
      indexVisibleItems.push(item);
    });
    if (more) {
      const note = document.createElement('div');
      note.className = 'index-note';
      note.textContent = `…and ${more} more. Add another word to narrow it down.`;
      results.appendChild(note);
    }
  }

  if (!indexVisibleItems.length) {
    const empty = document.createElement('div');
    empty.className = 'index-note';
    empty.textContent = 'Nothing by that name… yet.';
    results.appendChild(empty);
  }
}

// Focus goes back to where the search was opened from first, so that's
// where it returns when the panel this opens is closed (the list item
// itself is about to vanish).
function openIndexItem(item) {
  closeIndex();
  focusIndexOrigin();
  item.go();
}

// The 🔍 button — or, for a search made inside the Codex (which covers that
// button), whatever had focus there.
let indexCodexFocus = null;

function focusIndexOrigin() {
  const target = !isCodexOpen() ? document.getElementById('index-btn')
    : indexCodexFocus?.isConnected ? indexCodexFocus
    : document.getElementById('codex-content');
  target?.focus({ preventScroll: true });
}

function isIndexOpen() {
  return !!document.getElementById('index-popover')?.classList.contains('open');
}

function toggleIndex() {
  if (isIndexOpen()) { closeIndex(); return; }
  closeReenterNamePrompt();
  closeChapterList();
  const filter = document.getElementById('index-filter');
  if (filter) filter.value = '';
  renderIndex();
  // The Codex covers the topbar and makes it inert, so while it's open the
  // popover moves into it.
  const popover = document.getElementById('index-popover');
  const codex = document.getElementById('codex');
  const inCodex = isCodexOpen();
  indexCodexFocus = inCodex && codex.contains(document.activeElement) ? document.activeElement : null;
  const home = inCodex ? codex : document.getElementById('index-widget');
  if (popover.parentElement !== home) home.appendChild(popover);
  popover.classList.add('open');
  document.getElementById(inCodex ? 'codex-search' : 'index-btn')?.setAttribute('aria-expanded', 'true');
  filter?.focus();
}

function closeIndex() {
  document.getElementById('index-popover')?.classList.remove('open');
  ['index-btn', 'codex-search'].forEach(id => document.getElementById(id)?.setAttribute('aria-expanded', 'false'));
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('index-filter')?.addEventListener('keydown', e => {
    if (e.key === 'Enter' && indexVisibleItems.length) {
      e.preventDefault();
      openIndexItem(indexVisibleItems[0]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      document.querySelector('#index-results .index-item')?.focus();
    }
  });
  // Up/Down arrows move between results once one has focus.
  document.getElementById('index-results')?.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = [...document.querySelectorAll('#index-results .index-item')];
    const i = items.indexOf(document.activeElement);
    if (i === -1) return;
    e.preventDefault();
    if (e.key === 'ArrowUp' && i === 0) document.getElementById('index-filter')?.focus();
    else items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
  });
});
