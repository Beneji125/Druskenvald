// Players' accounts and the online store behind them (Firebase: the free
// plan's Authentication and Firestore, called over plain HTTPS, so the page
// loads no outside script).
//
// This is separate from recognising a character's name (js/unlocks.js),
// which only decides which lore is shown and proves nothing. Anything
// private goes through here: each character, and the GM, has a password, and
// what an account may read or write is decided by firestore.rules on
// Google's side, not by this page.
//
// Players only ever type a character name. Firebase wants an e-mail address
// per account, so "Sylas" signs in as sylas@druskenvald.example (.example
// addresses can't exist, so no mail ever goes anywhere). The GM makes and
// resets the accounts in the Firebase console: see README.md.
//
// Part of the site script: build.js concatenates src/js/*.js (in the
// order listed in build.js) after the data constants, into one <script>.

// The Firebase project. Both values are public by design: they say which
// project to talk to, and give no access. While they're empty, everything
// that needs an account stays hidden.
const CLOUD = {
  projectId: '',
  apiKey: '',
  auth: 'https://identitytoolkit.googleapis.com',
  token: 'https://securetoken.googleapis.com',
  db: 'https://firestore.googleapis.com',
};

const ACCOUNT_DOMAIN = 'druskenvald.example';
const GM_ACCOUNT = 'gm';
const ACCOUNT_STORAGE_KEY = 'druskenvald_account';

function cloudReady() { return !!(CLOUD.projectId && CLOUD.apiKey); }

// "Mh'ithra" -> "mhithra": the part of the address before the @, and how
// the store refers to a character. The same as accountId in build.js.
function accountId(name) {
  return String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function accountLabel(id) {
  return id === GM_ACCOUNT ? 'the Game Master' : id.charAt(0).toUpperCase() + id.slice(1);
}

// An error whose message can be shown to the visitor as it is. `code` is
// 'signed-out', 'conflict', 'denied', 'offline' or 'other'.
class CloudError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// ── Signing in and out ────────────────────────────────────────────
// Only the refresh token is kept in the browser; the short-lived token
// sent with each request is fetched again when it runs out.
let idToken = null; // { value, expires, who }

// { id, isGm, group, label } of whoever is signed in, or null.
function account() {
  if (!cloudReady()) return null;
  let saved;
  try { saved = JSON.parse(store.get(ACCOUNT_STORAGE_KEY)); }
  catch { return null; }
  if (!saved?.id || !saved.refresh) return null;
  return {
    id: saved.id,
    isGm: saved.id === GM_ACCOUNT,
    group: NAME_HASH_TO_GROUP[nameHash(saved.id)] || null,
    label: accountLabel(saved.id),
  };
}

async function cloudFetch(url, options) {
  try { return await fetch(url, options); }
  catch { throw new CloudError('offline', "The realm can't be reached. Check your connection and try again."); }
}

function keepTokens(id, token, refresh, seconds) {
  idToken = { value: token, expires: Date.now() + (Number(seconds) - 60) * 1000, who: id };
  store.set(ACCOUNT_STORAGE_KEY, JSON.stringify({ id, refresh }));
}

async function signIn(name, password) {
  const id = accountId(name);
  const res = await cloudFetch(`${CLOUD.auth}/v1/accounts:signInWithPassword?key=${CLOUD.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${id}@${ACCOUNT_DOMAIN}`, password, returnSecureToken: true }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = data.error?.message || '';
    if (reason.startsWith('TOO_MANY_ATTEMPTS')) throw new CloudError('denied', 'Too many wrong tries. Wait a few minutes, then try again.');
    if (/^(INVALID_|EMAIL_NOT_FOUND|USER_DISABLED|MISSING_)/.test(reason)) {
      throw new CloudError('denied', "That name and password don't match. If you've lost the password, ask your GM for a new one.");
    }
    throw new CloudError('other', "Signing in didn't work. Try again in a moment.");
  }
  keepTokens(id, data.idToken, data.refreshToken, data.expiresIn);
  const who = account();
  // Signing in also unlocks that character's lore, as typing the name does.
  setRecognizedIdentity(who.isGm ? { admin: true } : { groupId: who.group, name: id, displayName: who.label });
}

function signOut() {
  idToken = null;
  store.remove(ACCOUNT_STORAGE_KEY);
}

async function freshToken() {
  const who = account();
  if (!who) throw new CloudError('signed-out', 'Sign in first.');
  if (idToken && idToken.who === who.id && idToken.expires > Date.now()) return idToken.value;
  const { refresh } = JSON.parse(store.get(ACCOUNT_STORAGE_KEY));
  const res = await cloudFetch(`${CLOUD.token}/v1/token?key=${CLOUD.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }),
  });
  if (res.status >= 400 && res.status < 500 && res.status !== 429) {
    // The GM has given this character a new password, or removed it.
    signOut();
    throw new CloudError('signed-out', 'You have been signed out. Sign in again with your current password.');
  }
  if (!res.ok) throw new CloudError('other', 'The realm is not answering. Try again in a moment.');
  const data = await res.json();
  keepTokens(who.id, data.id_token, data.refresh_token, data.expires_in);
  return data.id_token;
}

// ── Reading and writing records ───────────────────────────────────
// Records are flat: text, true/false and whole numbers. Reading gives back
// the same plain values plus `id`, `created`, `updated` (set by the server)
// and `version`, which a later save or delete hands back so that it can't
// silently undo a change made on another device.
function toCloudValue(v) {
  if (typeof v === 'boolean') return { booleanValue: v };
  if (Number.isInteger(v)) return { integerValue: String(v) };
  return { stringValue: String(v) };
}

function fromCloudRecord(doc) {
  const record = {};
  for (const [key, v] of Object.entries(doc.fields || {})) {
    record[key] = 'integerValue' in v ? Number(v.integerValue) : 'booleanValue' in v ? v.booleanValue : v.stringValue;
  }
  return {
    ...record,
    id: doc.name.split('/').pop(),
    created: Date.parse(doc.createTime),
    updated: Date.parse(doc.updateTime),
    version: doc.updateTime,
  };
}

async function cloudRequest(path, body) {
  const token = await freshToken();
  const res = await cloudFetch(`${CLOUD.db}/v1/projects/${CLOUD.projectId}/databases/(default)/documents${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (res.ok) return res.json();
  const error = await res.json().catch(() => ({}));
  const status = (Array.isArray(error) ? error[0] : error)?.error?.status;
  if (['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'NOT_FOUND'].includes(status)) throw new CloudError('conflict', 'This was changed or deleted on another device.');
  if (status === 'PERMISSION_DENIED') throw new CloudError('denied', "Your account isn't allowed to do that.");
  if (status === 'RESOURCE_EXHAUSTED') throw new CloudError('other', "Today's free allowance is used up. Try again tomorrow.");
  throw new CloudError('other', "That didn't work. Try again in a moment.");
}

// Records of a collection where every field in `where` has that value. The
// query must itself ask only for what the rules allow, or all of it is refused.
async function cloudFind(collection, where = {}) {
  const filters = Object.entries(where).map(([field, value]) =>
    ({ fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: toCloudValue(value) } }));
  const rows = await cloudRequest(':runQuery', {
    structuredQuery: {
      from: [{ collectionId: collection }],
      ...(filters.length && { where: { compositeFilter: { op: 'AND', filters } } }),
    },
  });
  return rows.filter(r => r.document).map(r => fromCloudRecord(r.document));
}

async function cloudCommit(write, version) {
  const currentDocument = version ? { updateTime: version } : { exists: false };
  await cloudRequest(':commit', { writes: [{ ...write, currentDocument }] });
}

function cloudName(collection, id) {
  return `projects/${CLOUD.projectId}/databases/(default)/documents/${collection}/${id}`;
}

// Saves a whole record: a new one, or over the `version` it was read at.
async function cloudSave(collection, id, record, version) {
  const fields = Object.fromEntries(Object.entries(record).map(([k, v]) => [k, toCloudValue(v)]));
  await cloudCommit({ update: { name: cloudName(collection, id), fields } }, version);
}

async function cloudDelete(collection, id, version) {
  await cloudCommit({ delete: cloudName(collection, id) }, version);
}
