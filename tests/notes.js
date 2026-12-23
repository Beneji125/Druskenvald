#!/usr/bin/env node
// Tests the players' notes against local copies of Firebase's sign-in and
// database, so firestore.rules is really applied; nothing online is touched.
// First what each account may do when it asks the database directly, past
// the page; then the Notes tab itself in a headless browser.
//
//   node build.js
//   npx firebase-tools@14 emulators:exec --project demo-druskenvald "node tests/notes.js"
//
// Needs Playwright (see tests/smoke.js) and Java. SHOTS=<folder> also saves
// screenshots there.

const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium, devices } = require('playwright');

const DOCS = path.join(__dirname, '..', 'docs');
const PROJECT = 'demo-druskenvald';
const AUTH = 'http://127.0.0.1:9099';
const DB = 'http://127.0.0.1:8080';
const DOCUMENTS = `${DB}/v1/projects/${PROJECT}/databases/(default)/documents`;
const PASSWORD = 'moonlit-crow';

const failures = [];
const check = (what, ok) => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${what}`); if (!ok) failures.push(what); };

const post = async (url, body, token) => {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
  return { ok: res.ok, data: await res.json() };
};
const signUp = async email => (await post(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x`, { email, password: PASSWORD, returnSecureToken: true })).data.idToken;

const fields = n => ({ fields: Object.fromEntries(Object.entries(n).map(([k, v]) => [k, typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v }])) });
const write = async (token, id, note) => (await fetch(`${DOCUMENTS}/notes/${id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(fields(note)) })).ok;
const read = async (token, id) => (await fetch(`${DOCUMENTS}/notes/${id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })).ok;
const remove = async (token, id) => (await fetch(`${DOCUMENTS}/notes/${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })).ok;
const listAll = async token => (await post(`${DOCUMENTS}:runQuery`, { structuredQuery: { from: [{ collectionId: 'notes' }] } }, token)).ok;

async function checkRules() {
  const [sylas, tharn, bersha, gm, stranger, outsider] = await Promise.all(
    ['sylas@druskenvald.example', 'tharn@druskenvald.example', 'bersha@druskenvald.example', 'gm@druskenvald.example', 'nobody@druskenvald.example', 'gm@elsewhere.example'].map(signUp));
  const note = { author: 'sylas', group: '1', date: '2026-12-20', title: '', body: 'We met the crow.', onlyGm: false };

  check('a player can write a note', await write(sylas, 'open', note));
  check('a player can write a note only for the GM', await write(sylas, 'secret', { ...note, onlyGm: true }));
  check('the party can read a shared note', await read(tharn, 'open'));
  check("the party can't read an only-the-GM note", !await read(tharn, 'secret'));
  check('the author can read their own only-the-GM note', await read(sylas, 'secret'));
  check("another party can't read either", !await read(bersha, 'open') && !await read(bersha, 'secret'));
  check('the GM can read both, and list everything', await read(gm, 'open') && await read(gm, 'secret') && await listAll(gm));
  check("a player can't list everything", !await listAll(sylas));
  check("nobody signed out, unknown or from elsewhere can read", !await read(null, 'open') && !await read(stranger, 'open') && !await read(outsider, 'open'));
  check("an unknown account can't write", !await write(stranger, 'x', { ...note, author: 'nobody' }));
  check("a player can't write as someone else", !await write(tharn, 'x', note));
  check("a player can't write into another party", !await write(sylas, 'x', { ...note, group: '3' }));
  check("a player can't change or delete another's note", !await write(tharn, 'open', { ...note, author: 'tharn' }) && !await remove(tharn, 'open'));
  check("the GM can't change a player's note", !await write(gm, 'open', { ...note, body: 'x' }) && !await remove(gm, 'open'));
  check('odd records are refused', !await write(sylas, 'x', { ...note, extra: 'x' }) && !await write(sylas, 'x', { ...note, body: '' }) && !await write(sylas, 'x', { ...note, date: 'soon' }) && !await write(sylas, 'x', { ...note, body: 'x'.repeat(100001) }));
  check('the author can change and delete their note', await write(sylas, 'open', { ...note, body: 'Changed.' }) && await remove(sylas, 'open') && await remove(sylas, 'secret'));
}

function serve() {
  const types = { '.html': 'text/html', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg' };
  const server = http.createServer((req, res) => {
    const file = path.join(DOCS, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
    if (!file.startsWith(DOCS) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function checkPage() {
  const server = await serve();
  const browser = await chromium.launch();
  const visit = async (options = {}) => {
    const page = await (await browser.newContext(options)).newPage();
    page.on('pageerror', e => failures.push(`script error: ${e.message}`));
    page.open = async () => {
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.evaluate(({ PROJECT, AUTH, DB }) => {
        Object.assign(CLOUD, { projectId: PROJECT, apiKey: 'x', db: DB, auth: `${AUTH}/identitytoolkit.googleapis.com`, token: `${AUTH}/securetoken.googleapis.com` });
        enterSite();
      }, { PROJECT, AUTH, DB });
      await page.waitForFunction(() => routerReady);
      await page.evaluate(() => openCodex('notes'));
      if (process.env.SHOTS) await page.waitForTimeout(1200); // the page fades in
    };
    page.signIn = async (name, password = PASSWORD) => {
      await page.fill('#account-form [name=username]', name);
      await page.fill('#account-form [name=password]', password);
      await page.click('#account-form button');
    };
    page.shot = name => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
    page.see = text => page.locator('#notes-list', { hasText: text }).waitFor({ timeout: 5000 }).then(() => true, () => false);
    await page.open();
    return page;
  };

  const sylas = await visit({ viewport: { width: 1280, height: 850 } });
  await sylas.shot('sign-in');
  await sylas.signIn('Sylas', 'wrong-one');
  check('a wrong password is refused in words', await sylas.locator('#account-error', { hasText: "don't match" }).waitFor().then(() => true, () => false));
  await sylas.signIn('Sylas');
  check('a new player sees an empty list', await sylas.see('No notes yet'));
  check("signing in unlocks the party's lore", await sylas.evaluate(() => getRecognizedGroup()) === '1');

  await sylas.click('[data-action=newNote]');
  await sylas.fill('#note-form textarea', 'The crow spoke.\n<img src=x onerror=alert(1)>');
  await sylas.open();
  check('unsaved text survives a reload', (await sylas.inputValue('#note-form textarea')).startsWith('The crow spoke.'));
  await sylas.fill('#note-form [name=title]', 'Into Hartsblight');
  await sylas.shot('writing');
  // The answer to the first save is lost on the way: trying again must not
  // make a second note.
  await sylas.route('**/documents:commit', async route => { await route.fetch(); await route.abort(); }, { times: 1 });
  await sylas.click('#note-form .password-btn');
  await sylas.locator('#note-error.show').waitFor();
  check('a lost connection keeps the text', (await sylas.inputValue('#note-form textarea')).startsWith('The crow spoke.'));
  await sylas.click('#note-form .password-btn');
  check('the note is saved and listed', await sylas.see('The crow spoke.'));
  check('trying again saved it only once', await sylas.locator('.note').count() === 1);
  check('a note is shown as plain text', await sylas.locator('.note img').count() === 0);

  await sylas.click('[data-action=newNote]');
  await sylas.fill('#note-form textarea', 'I stole the medallion.');
  await sylas.check('#note-form [name=onlyGm]');
  await sylas.click('#note-form .password-btn');
  check('the author sees their only-the-GM note', await sylas.see('I stole the medallion.'));
  await sylas.shot('player');

  const tharn = await visit(devices['iPhone 13']);
  await tharn.shot('phone-sign-in');
  await tharn.signIn('tharn');
  check('the party sees the shared note', await tharn.see('The crow spoke.'));
  check("the party doesn't see the only-the-GM note", !(await tharn.textContent('#notes-list')).includes('medallion'));
  check("others' notes have no Edit button", await tharn.locator('[data-action=editNote]').count() === 0);
  check('the tabs fit on a phone', await tharn.evaluate(() => document.querySelector('.codex-tabs').getBoundingClientRect().right <= innerWidth && document.getElementById('codex-content').scrollWidth <= innerWidth));
  await tharn.shot('phone-party');
  await tharn.setViewportSize({ width: 320, height: 640 });
  check('the tabs fit on a very small phone', await tharn.evaluate(() => document.querySelector('.codex-tabs').getBoundingClientRect().right <= innerWidth));
  await tharn.shot('phone-small');
  await tharn.setViewportSize({ width: 390, height: 664 });
  await tharn.click('[data-action=newNote]');
  await tharn.shot('phone-writing');

  // The same note changed on a second device while it's being edited here.
  await sylas.locator('.note', { hasText: 'crow' }).locator('[data-action=editNote]').click();
  const second = await visit();
  await second.signIn('SYLAS');
  await second.locator('.note', { hasText: 'crow' }).locator('[data-action=editNote]').click();
  await second.fill('#note-form textarea', 'The crow sang.');
  await second.click('#note-form .password-btn');
  check('an edit is saved', await second.see('The crow sang.'));
  await sylas.fill('#note-form textarea', 'The crow lied.');
  await sylas.click('#note-form .password-btn');
  check("an older copy doesn't overwrite a newer one", await sylas.locator('#note-error', { hasText: 'another device' }).waitFor({ timeout: 5000 }).then(() => true, () => false));
  await sylas.click('[data-action=discardNote]');
  await sylas.click('[data-action=discardNote]');

  const gm = await visit({ viewport: { width: 1280, height: 850 } });
  await gm.signIn('GM');
  check('the GM sees every note', await gm.see('The crow sang.') && await gm.see('I stole the medallion.'));
  check('signing in as the GM unlocks everything', await gm.evaluate(() => isAdminUnlocked()));
  await gm.shot('gm');
  await gm.click('[data-action=showNotesOf][data-group="3"]');
  check('the GM can pick a party', await gm.see('No notes yet'));

  await second.click('[data-action=deleteNote] >> nth=0');
  await second.click('[data-action=deleteNote] >> nth=0');
  await second.waitForFunction(() => document.querySelectorAll('.note').length === 1, null, { timeout: 5000 }).catch(() => {});
  check('a note can be deleted', await second.locator('.note').count() === 1);

  // A reset password: the GM deletes the account and adds it again.
  await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  await sylas.open();
  check('after a reset, the old sign-in ends', await sylas.locator('#account-error', { hasText: 'signed out' }).waitFor({ timeout: 5000 }).then(() => true, () => false));
  await signUp('sylas@druskenvald.example');
  await sylas.signIn('Sylas');
  await sylas.locator('.note').first().waitFor({ timeout: 5000 }).catch(() => {});
  check('after a reset, the notes are still theirs', await sylas.locator('[data-action=editNote]').count() === 1);
  await sylas.click('[data-action=signOutOfNotes]');
  check('signing out hides the notes', await sylas.locator('#account-form').count() === 1 && await sylas.locator('.note').count() === 0);

  await browser.close();
  server.close();
}

(async () => {
  await checkRules();
  await checkPage();
  if (failures.length) { console.error(`\n${failures.length} problem(s):\n  ${failures.join('\n  ')}`); process.exit(1); }
  console.log('All good.');
})().catch(e => { console.error(e); process.exit(1); });
