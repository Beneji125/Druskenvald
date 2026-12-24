// The Codex's Party tab: a card per character of the visitor's party, with
// a portrait and a link to their sheet on D&D Beyond. The cards are PARTY in
// data/descriptions.json; the tab is only there once a sheet is linked.
//
// The site only links to the sheets. Nothing is read from them, because
// D&D Beyond's terms don't allow a site to copy sheets by itself.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// { group id: [{ name, sheet, portrait }] }. build.js ships it encoded,
// because a character's name unlocks their party's lore: like the hashes in
// GROUPS, that only keeps the names from being read at a glance.
const PARTY_CARDS = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(PARTY), c => c.charCodeAt(0))));

// The parties this visitor may see: their own, or for the GM all of them.
function visibleParties() {
  const groups = isAdminUnlocked() ? Object.keys(PARTY_CARDS) : [getRecognizedGroup()];
  return groups.filter(g => PARTY_CARDS[g]?.some(c => c.sheet));
}

function partyHtml() {
  const groups = visibleParties();
  return `<p class="codex-intro">${isAdminUnlocked() ? 'The characters of every party, and their sheets.' : 'The souls you travel with.'}</p>` +
    groups.map(g => `${isAdminUnlocked() ? `<h3 class="codex-section-title">Group ${escHtml(g)}</h3>` : ''}
      <div class="codex-grid portraits party-grid">${PARTY_CARDS[g].map(characterCardHtml).join('')}</div>`).join('');
}

function characterCardHtml(c) {
  return `<article class="codex-card">
      ${c.portrait
        ? `<img src="${escHtml(c.portrait)}" alt="" loading="lazy" decoding="async">`
        : '<span class="codex-card-noportrait" aria-hidden="true">⬡</span>'}
      <strong class="codex-card-name">${escHtml(c.name)}</strong>
      ${c.sheet ? `<a class="party-sheet" href="${escHtml(c.sheet)}" target="_blank" rel="noopener noreferrer" aria-label="${escHtml(c.name)}'s sheet on D&amp;D Beyond (opens in a new tab)">Open sheet ↗</a>` : ''}
    </article>`;
}
