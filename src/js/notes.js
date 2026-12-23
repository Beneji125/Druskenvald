// The Codex's Notes tab: players write their session notes, their party
// reads them, and the GM reads everyone's. Needs an account (js/account.js);
// who may read what is enforced by firestore.rules.
//
// A note is { author, group, date, title, body, onlyGm }. `date` is the day
// the session was played, and notes are listed under it.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

const NOTE_MAX = 100000; // characters; firestore.rules has the same limit
const NOTE_DRAFT_KEY = 'druskenvald_note_draft';
const NOTES_SEEN_KEY = 'druskenvald_notes_seen';

let notes = null;           // what was last loaded, or null
let notesOwner = null;      // whose view `notes` is
let notesSeenBefore = 0;    // notes changed after this are "new" this visit
let notesGroup = null;      // the GM's choice of party (null = all)
let noteToDelete = null;    // the note whose Delete was pressed once

// ── The draft ─────────────────────────────────────────────────────
// What's being written is kept in the browser at every keystroke, per
// character, until it's saved online or discarded. So closing the Codex,
// losing the connection or being signed out never loses it.
function noteDraftKey() { return `${NOTE_DRAFT_KEY}_${account()?.id}`; }

function loadNoteDraft() {
  try { return JSON.parse(store.get(noteDraftKey())); }
  catch { return null; }
}

function keepNoteDraft(draft) { store.set(noteDraftKey(), JSON.stringify(draft)); }

function readNoteForm() {
  const form = document.getElementById('note-form');
  const draft = loadNoteDraft();
  if (!form || !draft) return draft;
  return {
    ...draft,
    date: form.elements.date.value,
    title: form.elements.title.value.trim(),
    body: form.elements.body.value,
    onlyGm: form.elements.onlyGm.checked,
  };
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ── Drawing the tab ───────────────────────────────────────────────
function notesHtml() {
  const who = account();
  if (!who) {
    return `<p class="codex-intro">Write down what happened, for your party and your Game Master.</p>
      <form class="codex-name-entry" id="account-form">
        <label class="codex-name-label" for="account-name">Sign in with your character's name and the password your GM gave you.</label>
        <input class="password-input" id="account-name" name="username" autocomplete="username" autocapitalize="words" placeholder="Character's name" aria-label="Character's name" value="${escHtml(isAdminUnlocked() ? 'GM' : getRecognizedName() ? store.get(RECOGNIZED_DISPLAY_STORAGE_KEY) : '')}" required>
        <input class="password-input" name="password" type="password" autocomplete="current-password" placeholder="Password" aria-label="Password" required>
        <button class="password-btn">Sign in</button>
        <div class="password-error" id="account-error" role="alert"></div>
      </form>`;
  }
  return `<p class="codex-intro">${who.isGm
      ? 'What your players have written. Notes marked “Only the GM” are hidden from the rest of the party.'
      : 'Your party reads what you write here, and so does your GM. You can also mark a note as only for the GM.'}</p>
    <div class="notes-bar">
      <span>Signed in as ${escHtml(who.label)}.</span>
      <button class="mark-all-btn" data-action="signOutOfNotes">Sign out</button>
    </div>
    ${who.isGm ? '' : `<div id="note-editor">${noteEditorHtml()}</div>`}
    <div id="notes-list">${notesListHtml()}</div>`;
}

function noteEditorHtml() {
  const draft = loadNoteDraft();
  if (!draft) return `<div class="notes-new"><button class="password-btn" data-action="newNote">Write a note</button></div>`;
  return `<form id="note-form">
      <div class="note-form-row">
        <label>Session played on <input type="date" class="password-input" name="date" value="${escHtml(draft.date)}" required></label>
        <label class="note-form-title">Title (optional) <input class="password-input" name="title" maxlength="120" value="${escHtml(draft.title)}"></label>
      </div>
      <textarea name="body" maxlength="${NOTE_MAX}" aria-label="Your note" placeholder="What happened?" required>${escHtml(draft.body)}</textarea>
      <label class="note-only-gm"><input type="checkbox" name="onlyGm"${draft.onlyGm ? ' checked' : ''}> Only the GM may read this</label>
      <div class="note-form-actions">
        <button class="password-btn">Save</button>
        <button type="button" class="mark-all-btn" data-action="discardNote">${draft.id ? 'Discard changes' : 'Discard'}</button>
        <span class="note-kept">Unsaved text is kept on this device.</span>
      </div>
      <div class="password-error" id="note-error" role="alert"></div>
    </form>`;
}

function noteDateLabel(date) {
  const d = new Date(`${date}T12:00:00`);
  return isNaN(d) ? date : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

function shownNotes() {
  return (notes || []).filter(n => !notesGroup || n.group === notesGroup);
}

function notesListHtml() {
  const who = account();
  if (!notes || notesOwner !== who?.id) return `<p class="codex-note">Fetching the notes…</p>`;
  let html = '';
  if (who.isGm) {
    html += `<div class="chronicle-groups" role="group" aria-label="Show the notes of">` +
      [null, ...Object.keys(GROUPS)].map(g =>
        `<button class="chronicle-group${g === notesGroup ? ' active' : ''}" data-action="showNotesOf" data-group="${escHtml(g || '')}" aria-pressed="${g === notesGroup}">${g ? `Group ${escHtml(g)}` : 'All'}</button>`).join('') +
      `</div>`;
  }
  const list = shownNotes();
  if (!list.length) return html + `<p class="codex-note">No notes yet.</p>`;

  const sessions = new Map();
  [...list]
    .sort((a, b) => b.date.localeCompare(a.date) || a.group.localeCompare(b.group) || a.created - b.created)
    .forEach(n => {
      const key = `${n.date}|${n.group}`;
      if (!sessions.has(key)) sessions.set(key, []);
      sessions.get(key).push(n);
    });
  const editing = !!loadNoteDraft();
  sessions.forEach((group, key) => {
    const { date, group: party } = group[0];
    html += `<h3 class="codex-section-title">${escHtml(noteDateLabel(date))}${who.isGm ? ` · Group ${escHtml(party)}` : ''}` +
      (who.isGm ? `<button class="mark-all-btn" data-action="copySessionNotes" data-session="${escHtml(key)}">Copy all</button>` : '') + `</h3>`;
    group.forEach(n => {
      const mine = n.author === who.id;
      html += `<article class="note">
          <div class="note-head">
            <strong>${escHtml(accountLabel(n.author))}</strong>${n.title ? ` · ${escHtml(n.title)}` : ''}
            ${n.onlyGm ? '<span class="note-secret">Only the GM</span>' : ''}
            ${!mine && n.updated > notesSeenBefore ? NEW_BADGE : ''}
          </div>
          <div class="note-body">${escHtml(n.body)}</div>
          ${mine && !editing ? `<div class="note-actions">
            <button class="mark-all-btn" data-action="editNote" data-note="${escHtml(n.id)}">Edit</button>
            <button class="mark-all-btn" data-action="deleteNote" data-note="${escHtml(n.id)}">${noteToDelete === n.id ? 'Delete for good?' : 'Delete'}</button>
          </div>` : ''}
        </article>`;
    });
  });
  return html;
}

function refreshNotesList(message) {
  const list = document.getElementById('notes-list');
  if (list) list.innerHTML = (message ? `<p class="codex-note" role="alert">${escHtml(message)}</p>` : '') + (message && !notes ? '' : notesListHtml());
}

// The editor and the list together: starting or ending a draft changes both.
function refreshNoteEditor() {
  const editor = document.getElementById('note-editor');
  if (editor) editor.innerHTML = noteEditorHtml();
  refreshNotesList();
}

// Redraws the tab if it's still the one on screen.
function redrawNotes() {
  if (isCodexOpen() && codexTab === 'notes') renderCodex();
}

// ── Loading ───────────────────────────────────────────────────────
// A player's view is two questions, because the rules check each one as a
// whole: what the party shares, and everything of their own.
async function loadNotes() {
  const who = account();
  if (!who) return;
  if (notesOwner !== who.id) { notes = null; noteToDelete = null; notesGroup = null; }
  try {
    const found = who.isGm
      ? await cloudFind('notes')
      : (await Promise.all([
          cloudFind('notes', { group: who.group, onlyGm: false }),
          cloudFind('notes', { author: who.id }),
        ])).flat();
    if (account()?.id !== who.id) return; // signed out or switched meanwhile
    if (notesOwner !== who.id) notesSeenBefore = Number(store.get(`${NOTES_SEEN_KEY}_${who.id}`)) || Infinity;
    notes = [...new Map(found.map(n => [n.id, n])).values()];
    notesOwner = who.id;
    store.set(`${NOTES_SEEN_KEY}_${who.id}`, String(Math.max(1, ...notes.map(n => n.updated))));
    refreshNotesList();
  } catch (e) {
    if (e.code === 'signed-out') redrawNotes();
    refreshNotesList(e.message);
    showNoteError('account-error', e.message);
  }
}

function showNoteError(id, message) {
  const err = document.getElementById(id);
  if (!err) return;
  err.textContent = message;
  err.classList.add('show');
}

// ── What the buttons do ───────────────────────────────────────────
function newNote() {
  keepNoteDraft({ date: today(), title: '', body: '', onlyGm: false });
  refreshNoteEditor();
  document.querySelector('#note-form textarea')?.focus();
}

function editNote(id) {
  const n = notes?.find(x => x.id === id);
  if (!n) return;
  keepNoteDraft({ id, version: n.version, date: n.date, title: n.title, body: n.body, onlyGm: n.onlyGm });
  refreshNoteEditor();
  document.getElementById('note-editor')?.scrollIntoView({ block: 'nearest' });
  document.querySelector('#note-form textarea')?.focus();
}

// Asks once more only if there is something to lose.
function discardNote(btn) {
  const draft = readNoteForm();
  const original = notes?.find(n => n.id === draft?.id);
  const changed = draft && ['date', 'title', 'body', 'onlyGm'].some(k => draft[k] !== (original || { ...draft, title: '', body: '' })[k]);
  if (changed && !btn.dataset.sure) {
    btn.dataset.sure = 'yes';
    btn.textContent = 'Discard for good?';
    return;
  }
  store.remove(noteDraftKey());
  refreshNoteEditor();
  document.getElementById('codex-content')?.focus({ preventScroll: true });
}

async function saveNote(form) {
  const who = account();
  const draft = readNoteForm();
  if (!who || !draft) return;
  if (!draft.body.trim()) { showNoteError('note-error', 'Write something first.'); return; }
  // Text typed while the save is on its way would be lost, so none can be.
  const fields = [...form.elements];
  fields.forEach(el => { el.disabled = true; });
  // A new note's id is settled before the first try, so that trying again
  // after a lost answer can't save it twice.
  if (!draft.id) draft.newId ||= crypto.randomUUID();
  keepNoteDraft(draft);
  const { date, title, body, onlyGm } = draft;
  const record = { author: who.id, group: who.group, date, title, body, onlyGm };
  try {
    await cloudSave('notes', draft.id || draft.newId, record, draft.version);
  } catch (e) {
    if (e.code !== 'conflict' || !(await alreadySaved(draft, record))) {
      fields.forEach(el => { el.disabled = false; });
      if (e.code === 'signed-out') redrawNotes();
      showNoteError(document.getElementById('note-error') ? 'note-error' : 'account-error', e.code === 'conflict'
        ? 'This note was changed or deleted on another device. Copy your text, discard the changes here, and open the note again.'
        : `${e.message} Your text is kept on this device.`);
      return;
    }
  }
  store.remove(`${NOTE_DRAFT_KEY}_${who.id}`);
  if (account()?.id !== who.id) return;
  refreshNoteEditor();
  document.getElementById('codex-content')?.focus({ preventScroll: true });
  await loadNotes();
}

// After a "conflict": did an earlier try, whose answer never came back, in
// fact save exactly this?
async function alreadySaved(draft, record) {
  try {
    const saved = (await cloudFind('notes', { author: record.author })).find(n => n.id === (draft.id || draft.newId));
    return !!saved && Object.keys(record).every(k => saved[k] === record[k]);
  } catch { return false; }
}

async function deleteNote(id) {
  const n = notes?.find(x => x.id === id);
  if (!n) return;
  if (noteToDelete !== id) {
    noteToDelete = id;
    refreshNotesList();
    document.querySelector(`[data-action="deleteNote"][data-note="${id}"]`)?.focus();
    return;
  }
  noteToDelete = null;
  let message;
  try { await cloudDelete('notes', id, n.version); }
  catch (e) { message = e.message; }
  await loadNotes();
  if (message && account()) refreshNotesList(message);
}

function showNotesOf(group) {
  notesGroup = group || null;
  refreshNotesList();
}

// A session's notes as plain text, for pasting elsewhere.
async function copySessionNotes(btn) {
  const [date, group] = btn.dataset.session.split('|');
  const text = shownNotes()
    .filter(n => n.date === date && n.group === group)
    .sort((a, b) => a.created - b.created)
    .map(n => `${accountLabel(n.author)}${n.title ? `: ${n.title}` : ''}${n.onlyGm ? ' (only the GM)' : ''}\n\n${n.body}`)
    .join('\n\n---\n\n');
  try {
    await navigator.clipboard.writeText(`${noteDateLabel(date)}, group ${group}\n\n${text}`);
    btn.textContent = 'Copied';
  } catch { btn.textContent = "Couldn't copy"; }
}

function signOutOfNotes() {
  signOut();
  notes = null;
  notesOwner = null;
  redrawNotes();
  document.getElementById('codex-content')?.focus({ preventScroll: true });
}

async function submitAccount(form) {
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    await signIn(form.elements.username.value, form.elements.password.value); // redraws the Codex
  } catch (e) {
    button.disabled = false;
    showNoteError('account-error', e.message);
  }
}

document.addEventListener('submit', e => {
  if (e.target.id === 'account-form') { e.preventDefault(); submitAccount(e.target); }
  if (e.target.id === 'note-form') { e.preventDefault(); saveNote(e.target); }
});

document.addEventListener('input', e => {
  if (e.target.closest?.('#note-form')) keepNoteDraft(readNoteForm());
});
