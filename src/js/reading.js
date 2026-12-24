// Reading comforts: the Chronicle's chapter bar, which stays at the top of
// the screen while scrolling, and the text size setting (A− / A+ on it).
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// ── Text size ─────────────────────────────────────────────────────
// Scales the text there is to read (the Chronicle, and the lore, species,
// person and creature panels) through --text-scale in styles.css; buttons
// and the map keep their size. Remembered in the visitor's browser.
const TEXT_SIZE_STORAGE_KEY = 'druskenvald_text_size';
const TEXT_SIZES = [0.9, 1, 1.15, 1.3, 1.5];
const TEXT_SIZE_NORMAL = TEXT_SIZES.indexOf(1);

function textSizeIndex() {
  const saved = TEXT_SIZES.indexOf(Number(store.get(TEXT_SIZE_STORAGE_KEY)));
  return saved === -1 ? TEXT_SIZE_NORMAL : saved;
}

function applyTextSize() {
  document.documentElement.style.setProperty('--text-scale', TEXT_SIZES[textSizeIndex()]);
  refreshTextSizeButtons();
}

// aria-disabled rather than disabled, so the button pressed last keeps the
// keyboard's focus at either end.
function refreshTextSizeButtons() {
  const i = textSizeIndex();
  document.querySelectorAll('[data-action="textSmaller"]').forEach(b => b.setAttribute('aria-disabled', String(i === 0)));
  document.querySelectorAll('[data-action="textLarger"]').forEach(b => b.setAttribute('aria-disabled', String(i === TEXT_SIZES.length - 1)));
}

function changeTextSize(by) {
  const i = clampNum(textSizeIndex() + by, 0, TEXT_SIZES.length - 1);
  if (i === textSizeIndex()) return;
  // The paragraph being read stays where it is while the text around it
  // changes length.
  const content = document.getElementById('codex-content');
  const top = chronicleReadingLine();
  const reading = [...content.querySelectorAll('.chronicle-title, .chronicle-body > *')]
    .find(el => el.getBoundingClientRect().bottom > top);
  const before = reading?.getBoundingClientRect().top;
  store.set(TEXT_SIZE_STORAGE_KEY, String(TEXT_SIZES[i]));
  applyTextSize();
  // (At the very top there's no place to keep.)
  if (reading && content.scrollTop > 0) content.scrollTop += reading.getBoundingClientRect().top - before;
}

// ── The chapter bar ───────────────────────────────────────────────
// Names the chapter being read and opens the list of all of them.
function chapterBarHtml(runs) {
  return `<div class="chronicle-bar">
    <details class="chronicle-chapters">
      <summary title="Chapters"><span class="chronicle-now">${escHtml(runs[0].label)}</span></summary>
      <ol aria-label="Chapters">` +
    runs.map((r, i) => `<li><button data-chronicle-jump="chronicle-ch-${i}"><span>${escHtml(r.label)}</span><span class="chronicle-toc-steps">${r.from === r.to ? r.from : `${r.from}–${r.to}`}</span></button></li>`).join('') +
    `</ol>
    </details>
    <button class="text-size-btn" data-action="textSmaller" title="Smaller text" aria-label="Smaller text">A<span aria-hidden="true">−</span></button>
    <button class="text-size-btn larger" data-action="textLarger" title="Larger text" aria-label="Larger text">A<span aria-hidden="true">+</span></button>
  </div>`;
}

// Where reading starts on screen: just under the bar.
function chronicleReadingLine() {
  const bar = document.querySelector('#codex-content .chronicle-bar');
  return (bar || document.getElementById('codex-content')).getBoundingClientRect()[bar ? 'bottom' : 'top'];
}

function updateChapterBar() {
  const content = document.getElementById('codex-content');
  const now = content.querySelector('.chronicle-now');
  if (!now) return;
  const line = chronicleReadingLine() + 40;
  const chapters = [...content.querySelectorAll('.chronicle-chapter')];
  const at = Math.max(0, chapters.findLastIndex(c => c.getBoundingClientRect().top <= line));
  if (now.textContent !== chapters[at].textContent) now.textContent = chapters[at].textContent;
  content.querySelectorAll('.chronicle-chapters li button').forEach((b, i) => {
    if (i === at) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  });
}

let chapterBarQueued = false;
document.getElementById('codex-content').addEventListener('scroll', () => {
  if (chapterBarQueued) return;
  chapterBarQueued = true;
  requestAnimationFrame(() => { chapterBarQueued = false; updateChapterBar(); });
}, { passive: true });

function openChapterList() {
  return document.querySelector('#codex-content .chronicle-chapters[open]');
}

// Returns whether there was a list to close.
function closeChapterList({ returnFocus = false } = {}) {
  const list = openChapterList();
  if (!list) return false;
  list.open = false;
  if (returnFocus) list.querySelector('summary').focus({ preventScroll: true });
  return true;
}

// Opening the list shows the chapter being read, however long the list is.
document.addEventListener('toggle', e => {
  if (!e.target.matches?.('.chronicle-chapters') || !e.target.open) return;
  const list = e.target.querySelector('ol');
  const current = list.querySelector('[aria-current]');
  if (current) list.scrollTop = current.offsetTop - list.clientHeight / 3;
}, true);

// Takes the reader to a chapter or step. Pictures above it that only load
// now would push it down the screen (browsers that don't correct for that
// themselves), so it's put back in place as they arrive, until the reader
// scrolls or presses something.
let stopHolding = null;

function jumpInChronicle(target) {
  const content = document.getElementById('codex-content');
  if (!target) return;
  stopHolding?.();
  const align = () => target.scrollIntoView({ block: 'start' });
  const moved = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  const timer = setTimeout(() => stopHolding?.(), 4000);
  stopHolding = () => {
    clearTimeout(timer);
    content.removeEventListener('load', align, true);
    moved.forEach(type => document.removeEventListener(type, stopHolding, true));
    stopHolding = null;
  };
  content.addEventListener('load', align, true);
  moved.forEach(type => document.addEventListener(type, stopHolding, { capture: true, passive: true }));
  align();
}

applyTextSize();
