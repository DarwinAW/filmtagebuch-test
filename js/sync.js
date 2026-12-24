// Abgleich zwischen Geräten. Der Speicher am Gerät bleibt führend, das Konto verbindet nur.
import * as store from './store.js';
import * as cloud from './cloud.js';
import { joinFirst } from './model.js';

// off = kein Konto, ok, busy, offline = kein Internet, login = neu anmelden, error
export const state = { status: 'off', code: '' };
const LOGIN = ['TOKEN_EXPIRED', 'INVALID_REFRESH_TOKEN', 'USER_DISABLED', 'USER_NOT_FOUND', 'UNAUTHENTICATED'];
let hooks = { status: () => {}, data: () => {} }, active = null, again = false, timer = 0;
const user = () => store.data.settings.sync || null;
const set = (status, code = '') => { if (state.status === status && state.code === code) return; Object.assign(state, { status, code }); hooks.status(); };

const read = rows => rows.map(r => {
  const i = r.key.indexOf(':'), kind = r.key.slice(0, i); let rec = null;
  try { rec = JSON.parse(r.text); } catch (e) { /* unlesbar, wird übergangen */ }
  return store.DATA.includes(kind) && rec && rec.id === r.key.slice(i + 1) && !isNaN(Date.parse(rec.updatedAt)) ? { kind, rec } : null;
}).filter(Boolean);
const lastAt = (rows, old) => rows.length ? rows[rows.length - 1].at : old || null;
// Etwas überlappen, damit nichts durchrutscht, was der Server gerade erst geschrieben hat
const since = c => c ? new Date(Date.parse(c) - 60000).toISOString() : null;

async function once() {
  const u = user(), before = u.refresh, rows = await cloud.pull(u, since(store.data.settings.cursor));
  if (user() !== u && (user() || {}).uid !== u.uid) return;               // inzwischen abgemeldet
  if (rows.length && await store.applyRemote(read(rows), lastAt(rows))) hooks.data();
  const list = await store.waiting();
  if (list.length) await cloud.push(u, list.map(x => ({ key: x.key, rec: x.rec, text: JSON.stringify(x.rec) })), store.sent);
  if (!user()) return;
  await store.setSettings({ lastSync: new Date().toISOString(), ...(u.refresh !== before ? { sync: { ...user(), refresh: u.refresh } } : {}) });
}
// Höchstens ein Abgleich zur gleichen Zeit. Kommt währenddessen etwas dazu, folgt gleich noch einer.
export function run() {
  if (!user()) { set('off'); return Promise.resolve(); }
  if (active) { again = true; return active; }
  clearTimeout(timer); set('busy');
  active = (async () => {
    try { do { again = false; await once(); } while (again && user()); set(user() ? 'ok' : 'off'); }
    catch (e) { const c = e.code || e.name; set(!user() ? 'off' : c === 'offline' ? 'offline' : LOGIN.includes(c) ? 'login' : 'error', c); }
    finally { active = null; }
  })();
  return active;
}
export const soon = () => { if (!user()) return; clearTimeout(timer); timer = setTimeout(run, 800); };

/* ---------- An- und abmelden ---------- */
// Meldet an und holt den Bestand des Kontos, ändert aber am Gerät noch nichts. Erst finish() führt zusammen.
export async function signIn(email, password) {
  const u = await cloud.signIn(email, password), rows = await cloud.pull(u), R = { entries: [], venues: [], people: [] };
  for (const { kind, rec } of read(rows)) R[kind].push(rec);
  return {
    count: R.entries.filter(e => !e.deletedAt).length, any: rows.length > 0,
    finish: async () => {
      const { dirty, ...d } = joinFirst(store.data, R, new Date().toISOString(), store.newer);
      await store.connect(d, { sync: u, dirty, cursor: lastAt(rows) });
      hooks.data(); await run();
    },
  };
}
export async function signOut() {
  cloud.forget(); await store.setSettings({ sync: undefined, dirty: undefined, cursor: undefined, lastSync: undefined });
  set('off');
}
export const resetPassword = cloud.resetPassword;
export const pending = async () => (await store.waiting()).length;

export function start(h) {
  hooks = h; store.onCommit(soon);
  addEventListener('online', () => run());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') run(); });
  setInterval(() => { if (document.visibilityState === 'visible' && !active) run(); }, 60000);    // zwei offene Geräte nebeneinander
  return run();
}
