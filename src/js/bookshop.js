// The antique bookstore in Wickermoor Village: a shelf of the books written
// for the players (BOOKS in data/books.json), and the reader they open in.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// The way in, on Wickermoor Village's own panel once it's unlocked.
function bookshopButtonHtml(id) {
  if (id !== 'wm_village') return '';
  return `<div class="bookshop-door"><button class="wm-track-btn" data-action="openBookshop">Browse the antique bookstore</button></div>`;
}

// The books this visitor may read: everyone's, and those only some parties
// have found (`groups`, a list of group ids). The GM sees them all.
function canReadBook(id) {
  const { groups } = BOOKS[id] || { groups: [] };
  return !groups || isAdminUnlocked() || groups.includes(getRecognizedGroup());
}

// ── The shelf ─────────────────────────────────────────────────────
function openBookshop() {
  const content = document.getElementById('bookshop-content');
  const shelf = ids => `<div class="book-shelf">${ids.map(bookCoverHtml).join('')}</div>`;
  const ids = Object.keys(BOOKS).filter(canReadBook);
  const found = ids.filter(id => BOOKS[id].groups);
  const wasOpen = isPanelOpen('bookshop');
  content.innerHTML = `<div class="panel-eyebrow">Wickermoor Village</div>
    <h2 class="panel-title">The Antique Bookstore</h2>
    <p class="codex-intro">The air smells of old paper and ink. Take down whatever you like, and mind the bindings.</p>
    ${shelf(ids.filter(id => !BOOKS[id].groups))}
    ${found.length ? `<h3 class="codex-section-title">Found on your travels</h3>${shelf(found)}` : ''}`;
  document.getElementById('bookshop').classList.add('open');
  content.scrollTop = 0;
  afterPanelOpened('bookshop', content, wasOpen);
  syncUrl();
}

function closeBookshop() {
  const wasOpen = isPanelOpen('bookshop');
  document.getElementById('bookshop').classList.remove('open');
  afterPanelClosed('bookshop', wasOpen);
  if (wasOpen) syncUrl();
}

function bookCoverHtml(id) {
  const book = BOOKS[id];
  return `<button class="book-cover" data-action="openBook" data-book="${escAttr(id)}" style="--cover:${escAttr(book.cover)}">
    <span class="book-cover-title">${escHtml(book.title)}</span>
    <span class="book-cover-author">${escHtml(book.author)}</span>
    <span class="book-cover-place">${bookPlaceText(id)}</span>
  </button>`;
}

function bookPlaceText(id) {
  const count = BOOKS[id].pages.length;
  const at = bookmarkedPage(id);
  return at ? `Page ${at + 1} of ${count}` : `${count} pages`;
}

// ── Bookmarks ─────────────────────────────────────────────────────
// The page each book was left at, remembered in the visitor's browser.
const BOOKMARKS_STORAGE_KEY = 'druskenvald_bookmarks';

function loadBookmarks() {
  try { return JSON.parse(store.get(BOOKMARKS_STORAGE_KEY)) || {}; }
  catch { return {}; }
}

function bookmarkedPage(id) {
  const at = loadBookmarks()[id];
  return Number.isInteger(at) ? clampNum(at, 0, BOOKS[id].pages.length - 1) : 0;
}

// ── The reader ────────────────────────────────────────────────────
const BOOK_ZOOMS = [1, 1.6, 2.4];
const reader = { book: null, at: 0, zoom: 0 };

function openBook(id) {
  if (!canReadBook(id)) return;
  const wasOpen = isPanelOpen('book-reader');
  const panel = document.getElementById('book-reader');
  Object.assign(reader, { book: id, at: bookmarkedPage(id), zoom: 0 });
  panel.setAttribute('aria-label', BOOKS[id].title);
  document.getElementById('book-title').textContent = BOOKS[id].title;
  panel.classList.add('open');
  renderBookPage();
  afterPanelOpened('book-reader', document.getElementById('book-page'), wasOpen);
  syncUrl();
}

function closeBook() {
  const wasOpen = isPanelOpen('book-reader');
  document.getElementById('book-reader').classList.remove('open');
  // The shelf underneath shows where the book was left.
  const place = document.querySelector(`.book-cover[data-book="${reader.book}"] .book-cover-place`);
  if (place) place.textContent = bookPlaceText(reader.book);
  afterPanelClosed('book-reader', wasOpen);
  if (wasOpen) syncUrl();
}

// A page is either a picture (its path) or text: { heading, number, html }.
function bookPageHtml(book, at) {
  const page = book.pages[at];
  if (typeof page === 'string') {
    return `<img src="${escAttr(page)}" alt="${escAttr(`${book.title}, page ${at + 1}`)}" width="1024" height="1536">`;
  }
  return `<div class="book-text">
    ${page.number ? `<p class="book-note">${escHtml(page.number)}</p>` : ''}
    ${page.heading ? `<h3>${escHtml(page.heading)}</h3>` : ''}
    ${page.html}
  </div>`;
}

function renderBookPage() {
  const book = BOOKS[reader.book];
  const { at } = reader;
  const holder = document.getElementById('book-page');
  holder.innerHTML = `<div class="book-leaf">${bookPageHtml(book, at)}</div>`;
  holder.scrollTo(0, 0);
  document.getElementById('book-count').textContent = `${at + 1} / ${book.pages.length}`;
  // aria-disabled rather than disabled, so the button pressed last keeps the
  // keyboard's focus at either end.
  document.getElementById('book-back').setAttribute('aria-disabled', String(at === 0));
  document.getElementById('book-on').setAttribute('aria-disabled', String(at === book.pages.length - 1));
  applyBookZoom();
  store.set(BOOKMARKS_STORAGE_KEY, JSON.stringify({ ...loadBookmarks(), [reader.book]: at }));
  // Have the next page ready for turning to.
  const next = book.pages[at + 1];
  if (typeof next === 'string') new Image().src = next;
}

function turnPage(by) {
  const to = clampNum(reader.at + by, 0, BOOKS[reader.book].pages.length - 1);
  if (to === reader.at) return;
  reader.at = to;
  renderBookPage();
}

// Text pages have no picture to enlarge: the zoom buttons change the site's
// text size there instead (see js/reading.js).
function bookPageIsText() {
  return typeof BOOKS[reader.book].pages[reader.at] !== 'string';
}

function applyBookZoom() {
  const text = bookPageIsText();
  const step = text ? textSizeIndex() : reader.zoom;
  const last = (text ? TEXT_SIZES : BOOK_ZOOMS).length - 1;
  document.getElementById('book-page').style.setProperty('--book-zoom', text ? 1 : BOOK_ZOOMS[reader.zoom]);
  document.getElementById('book-smaller').setAttribute('aria-disabled', String(step === 0));
  document.getElementById('book-larger').setAttribute('aria-disabled', String(step === last));
}

// Keeps the given point of the page (by default the middle of what's in
// view, or its top at first) under the same spot of the screen.
function zoomBook(by, point) {
  if (bookPageIsText()) { changeTextSize(by); applyBookZoom(); return; }
  const to = clampNum(reader.zoom + by, 0, BOOK_ZOOMS.length - 1);
  if (to === reader.zoom) return;
  const holder = document.getElementById('book-page');
  const leaf = holder.querySelector('.book-leaf');
  const view = holder.getBoundingClientRect();
  const before = leaf.getBoundingClientRect();
  const x = point ? point.x : view.left + view.width / 2;
  const y = point ? point.y : view.top + (holder.scrollTop ? view.height / 2 : 0);
  const fx = (x - before.left) / before.width;
  const fy = (y - before.top) / before.height;
  reader.zoom = to;
  applyBookZoom();
  const after = leaf.getBoundingClientRect();
  holder.scrollBy(after.left + fx * after.width - x, after.top + fy * after.height - y);
}

// Tapping a page picture enlarges it where it was tapped, and back again.
document.getElementById('book-page').addEventListener('click', e => {
  if (e.target.tagName !== 'IMG') return;
  zoomBook(reader.zoom ? -reader.zoom : BOOK_ZOOMS.length - 1, { x: e.clientX, y: e.clientY });
});

document.addEventListener('keydown', e => {
  if (!isPanelOpen('book-reader') || e.ctrlKey || e.metaKey || e.altKey) return;
  // Enlarged, the arrows look around the page as usual.
  if (reader.zoom && !bookPageIsText()) return;
  if (e.key === 'ArrowRight') turnPage(1);
  else if (e.key === 'ArrowLeft') turnPage(-1);
});

// Swiping sideways turns the page, unless it's enlarged and so is being
// moved around.
enableSwipeToClose('book-page', -1, () => { if (!reader.zoom || bookPageIsText()) turnPage(1); });
enableSwipeToClose('book-page', 1, () => { if (!reader.zoom || bookPageIsText()) turnPage(-1); });
