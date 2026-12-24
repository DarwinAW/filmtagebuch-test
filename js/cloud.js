// Zugang zum Online-Speicher (Firebase, ohne fremde Bibliothek). Einzige Stelle mit externen Adressen.
// Der Schlüssel ist öffentlich vorgesehen: Geschützt sind die Daten durch Anmeldung und Zugriffsregeln.
const KEY = 'AIzaSyCuTwrUz4MvruzDfnci3ZmA00sE1_rZ7ys', PROJECT = 'meine-apps-7f551', SPACE = 'filmtest';
const AUTH = 'https://identitytoolkit.googleapis.com/v1/accounts:', TOKEN = 'https://securetoken.googleapis.com/v1/token';
const DOCS = `projects/${PROJECT}/databases/(default)/documents`, STORE = 'https://firestore.googleapis.com/v1/' + DOCS;
const WAIT_MS = 20000, BATCH = 200;

const fail = code => Object.assign(new Error(code), { code });
// Die Anmeldung meldet Fehler als „CODE“ oder „CODE : Text“, die Datenbank über status
const errCode = e => { const m = e && /^([A-Z][A-Z_]+)( :|$)/.exec(e.message || ''); return m ? m[1] : e && e.status; };
async function post(url, body, token, form) {
  let r, o;
  const headers = { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  try {
    r = await fetch(url, { method: 'POST', headers, body: form ? new URLSearchParams(body).toString() : JSON.stringify(body), signal: AbortSignal.timeout(WAIT_MS) });
    o = await r.json();
  } catch (e) { throw fail(r && r.status >= 400 ? 'HTTP ' + r.status : 'offline'); }
  const err = (Array.isArray(o) ? o[0] : o).error;
  if (!r.ok || err) throw fail(errCode(err) || 'HTTP ' + r.status);
  return o;
}

/* ---------- Anmeldung ---------- */
const auth = what => `${AUTH}${what}?key=${KEY}`;
let pass = null;             // kurzlebiger Ausweis, nur im Arbeitsspeicher
const keep = (id, uid, sec) => { pass = { id, uid, until: Date.now() + (Number(sec) - 120) * 1000 }; };
export async function signIn(email, password) {
  const o = await post(auth('signInWithPassword'), { email, password, returnSecureToken: true });
  keep(o.idToken, o.localId, o.expiresIn);
  return { uid: o.localId, email: o.email, refresh: o.refreshToken };
}
export const resetPassword = email => post(auth('sendOobCode'), { requestType: 'PASSWORD_RESET', email });
export const forget = () => { pass = null; };
async function token(user, fresh) {
  if (!fresh && pass && pass.uid === user.uid && pass.until > Date.now()) return pass.id;
  const o = await post(`${TOKEN}?key=${KEY}`, { grant_type: 'refresh_token', refresh_token: user.refresh }, null, true);
  keep(o.id_token, o.user_id, o.expires_in);
  if (o.refresh_token) user.refresh = o.refresh_token;
  return pass.id;
}

/* ---------- Datensätze ---------- */
// Jeder Datensatz ist ein eigenes Dokument: Art, Inhalt als Text und der Zeitpunkt laut Server.
const nameOf = (uid, key) => `${DOCS}/users/${uid}/${SPACE}/${encodeURIComponent(key)}`;
async function call(user, what, body) {
  const url = STORE + what;
  try { return await post(url, body, await token(user)); }
  catch (e) { if (e.code !== 'UNAUTHENTICATED') throw e; return post(url, body, await token(user, true)); }
}
// Alles seit einem Zeitpunkt. Liefert [{ key, text, at }], älteste zuerst.
export async function pull(user, since) {
  const at = { fieldPath: 'at' }, q = { from: [{ collectionId: SPACE }], orderBy: [{ field: at, direction: 'ASCENDING' }] };
  if (since) q.where = { fieldFilter: { field: at, op: 'GREATER_THAN_OR_EQUAL', value: { timestampValue: since } } };
  const rows = await call(user, `/users/${user.uid}:runQuery`, { structuredQuery: q });
  return rows.filter(r => r.document).map(r => ({ key: decodeURIComponent(r.document.name.split('/').pop()), text: r.document.fields.data.stringValue, at: r.document.fields.at.timestampValue }));
}
// list: [{ key, text }]. done(teil) nach jedem gesicherten Paket.
export async function push(user, list, done) {
  for (let i = 0; i < list.length; i += BATCH) {
    const part = list.slice(i, i + BATCH);
    await call(user, ':commit', { writes: part.map(x => ({ update: { name: nameOf(user.uid, x.key), fields: { data: { stringValue: x.text }, v: { integerValue: '1' } } }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] })) });
    await done(part);
  }
}
