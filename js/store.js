// Einziger Zugang zum Speicher am Gerät. Die Oberfläche greift nie direkt auf die Datenbank zu.
const DB_NAME = 'abgleichtest', DB_VERSION = 1, DRAFT_KEY = DB_NAME + ':entwurf', STAMP_KEY = DB_NAME + ':stand', WAIT_MS = 8000;
export const DATA = ['entries', 'venues', 'people'], STORES = [...DATA, 'settings'];

export const data = { entries: [], venues: [], people: [], settings: {} };
let db = null, opening = null;
const fail = (code, e) => Object.assign(new Error((e && e.message) || code), { code });

function open() {
  if (db) return Promise.resolve(db);
  if (opening) return opening;
  opening = new Promise((res, rej) => {
    if (!('indexedDB' in self)) return rej(fail('NoIndexedDB'));
    const timer = setTimeout(() => rej(fail('Timeout')), WAIT_MS);
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      for (const s of DATA) r.result.createObjectStore(s, { keyPath: 'id' });
      r.result.createObjectStore('settings', { keyPath: 'key' }).put({ key: 'schemaVersion', value: DB_VERSION });
      r.result.createObjectStore('draft', { keyPath: 'key' });
    };
    r.onerror = () => { clearTimeout(timer); rej(fail((r.error && r.error.name) || 'Open', r.error)); };
    r.onsuccess = () => {
      clearTimeout(timer);
      db = r.result;
      db.onclose = () => { db = null; };                       // vom System geschlossen: beim nächsten Zugriff neu öffnen
      db.onversionchange = () => { db.close(); db = null; };
      res(db);
    };
  });
  const done = () => { opening = null; };
  opening.then(done, done);
  return opening;
}

// Führt fn in einem Vorgang aus und meldet erst Erfolg, wenn er wirklich abgeschlossen ist.
async function run(stores, mode, fn, again) {
  const d = await open();
  try {
    return await new Promise((res, rej) => {
      let out, tx;
      try { tx = d.transaction(stores, mode, { durability: 'strict' }); }
      catch (e) { return rej(fail(e.name, e)); }
      const timer = setTimeout(() => { try { tx.abort(); } catch (e) { /* schon beendet */ } rej(fail('Timeout')); }, WAIT_MS);
      tx.oncomplete = () => { clearTimeout(timer); res(out); };
      tx.onabort = () => { clearTimeout(timer); rej(fail((tx.error && tx.error.name) || 'Abort', tx.error)); };
      try { out = fn(tx); } catch (e) { try { tx.abort(); } catch (x) { /* schon beendet */ } clearTimeout(timer); rej(fail(e.name, e)); }
    });
  } catch (e) {
    // Verbindung verloren (kommt am iPhone nach langem Hintergrund vor): einmal neu öffnen und wiederholen.
    if (!again && ['InvalidStateError', 'UnknownError', 'Timeout'].includes(e.code)) {
      try { d.close(); } catch (x) { /* schon zu */ }
      db = null;
      return run(stores, mode, fn, true);
    }
    throw e;
  }
}

// Marke für andere offene Fenster: Hat sich der Bestand geändert, laden sie ihn beim Zurückkehren neu.
let stamp = null, onWrite = () => {};
const readStamp = () => { try { return localStorage.getItem(STAMP_KEY); } catch (e) { return stamp; } };
function mark() { stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); try { localStorage.setItem(STAMP_KEY, stamp); } catch (e) { /* egal */ } }
export const dataChanged = () => readStamp() !== stamp;
export const onCommit = fn => { onWrite = fn; };

export async function load() {
  const s0 = readStamp();
  const got = await run(STORES, 'readonly', tx => {
    const o = {};
    for (const s of STORES) tx.objectStore(s).getAll().onsuccess = e => { o[s] = e.target.result; };
    return o;
  });
  for (const s of DATA) data[s] = got[s];
  data.settings = Object.fromEntries(got.settings.map(x => [x.key, x.value]));
  stamp = s0;
}

export async function setSetting(key, value) {
  await run(['settings'], 'readwrite', tx => { tx.objectStore('settings').put({ key, value }); });
  data.settings[key] = value;
}

// Inhalt in fester Reihenfolge, zum Vergleichen
const flat = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [c]) => a < c ? -1 : 1)) : v);
// Für den Abgleich: Eine Änderung ist immer jünger als der Stand davor, auch wenn die Uhr eines Geräts falsch geht.
const later = (now, old) => old && old.updatedAt >= now ? new Date(Date.parse(old.updatedAt) + 1).toISOString() : now;
export const keyOf = (kind, id) => kind + ':' + id;
// Merkt im selben Vorgang vor, was noch hochgeladen werden muss (nur wenn ein Gerät angemeldet ist)
function queue(tx, list) {
  const o = tx.objectStore('settings');
  o.get('sync').onsuccess = e => {
    if (!e.target.result) return;
    o.get('dirty').onsuccess = x => { const d = (x.target.result || {}).value || {}; for (const [k, at] of list) d[k] = at; o.put({ key: 'dirty', value: d }); };
  };
}

// Schreibt geänderte Datensätze in einem Vorgang, ganz oder gar nicht.
// Ergebnis ist eine Funktion, die alles wieder rückgängig macht.
export async function commit(change, dropDraft) {
  const now = new Date().toISOString(), next = {}, undo = {};
  for (const s of DATA) {
    next[s] = (change[s] || []).map(x => ({ ...x, updatedAt: later(now, data[s].find(o => o.id === x.id)) }));
    undo[s] = next[s].map(x => data[s].find(o => o.id === x.id) || (s === 'entries' ? { ...x, deletedAt: now } : { ...x, active: false }));
  }
  const used = DATA.filter(s => next[s].length);
  if (!used.length) return async () => {};
  await run([...used, 'settings', ...(dropDraft ? ['draft'] : [])], 'readwrite', tx => {
    for (const s of used) next[s].forEach(x => tx.objectStore(s).put(x));
    queue(tx, used.flatMap(s => next[s].map(x => [keyOf(s, x.id), x.updatedAt])));
    if (dropDraft) tx.objectStore('draft').delete('entry');
  });
  for (const s of used) {
    const m = new Map(next[s].map(x => [x.id, x]));
    data[s] = data[s].map(o => { const n = m.get(o.id); m.delete(o.id); return n || o; }).concat([...m.values()]);
  }
  if (dropDraft) try { localStorage.removeItem(DRAFT_KEY); } catch (x) { /* Entwurf wird über die ID als erledigt erkannt */ }
  mark(); onWrite();
  return () => commit(undo);
}

// Ersetzt den ganzen Bestand (Sicherung einspielen), ebenfalls ganz oder gar nicht.
export async function replaceAll(d) {
  if (data.settings.sync) return replaceSynced(d);
  const before = { entries: data.entries, venues: data.venues, people: data.people };
  await run(DATA, 'readwrite', tx => {
    for (const s of DATA) { const o = tx.objectStore(s); o.clear(); d[s].forEach(x => o.put(x)); }
  });
  for (const s of DATA) data[s] = d[s];
  mark();
  return () => replaceAll(before);
}
// Mit Konto: nur die Unterschiede schreiben und Fehlendes als gelöscht vermerken, sonst käme es vom anderen Gerät zurück.
function replaceSynced(d) {
  const change = {}, now = new Date().toISOString(), text = x => flat({ ...x, updatedAt: 0 });
  for (const s of DATA) {
    const mine = new Map(data[s].map(x => [x.id, x])), theirs = new Set(d[s].map(x => x.id));
    change[s] = d[s].filter(x => !mine.has(x.id) || text(mine.get(x.id)) !== text(x))
      .concat(data[s].filter(x => !theirs.has(x.id) && (s === 'entries' ? !x.deletedAt : x.active)).map(x => s === 'entries' ? { ...x, deletedAt: now } : { ...x, active: false }));
  }
  return commit(change);
}

// ---------- Abgleich mit dem Konto ----------
// Werte setzen, undefined löscht
export async function setSettings(o) {
  await run(['settings'], 'readwrite', tx => { const s = tx.objectStore('settings'); for (const key in o) o[key] === undefined ? s.delete(key) : s.put({ key, value: o[key] }); });
  for (const key in o) if (o[key] === undefined) delete data.settings[key]; else data.settings[key] = o[key];
}
// Erstes Verbinden: zusammengeführten Bestand und Kontodaten gemeinsam schreiben
export async function connect(d, settings) {
  await run(STORES, 'readwrite', tx => {
    for (const s of DATA) { const o = tx.objectStore(s); o.clear(); d[s].forEach(x => o.put(x)); }
    for (const key in settings) tx.objectStore('settings').put({ key, value: settings[key] });
  });
  for (const s of DATA) data[s] = d[s];
  Object.assign(data.settings, settings); mark();
}
// Übernimmt Datensätze aus dem Konto: der jüngere Stand gilt. Ist der eigene jünger, wird er noch einmal hochgeladen.
export async function applyRemote(list, cursor) {
  const o = await run(STORES, 'readwrite', tx => {
    const res = { n: 0 }, mine = [], set = tx.objectStore('settings');
    set.put({ key: 'cursor', value: cursor });
    let open = list.length;
    for (const { kind, rec } of list) tx.objectStore(kind).get(rec.id).onsuccess = e => {
      const old = e.target.result, w = old ? newer(old, rec) : 1;
      if (w > 0) { tx.objectStore(kind).put(rec); res.n++; } else if (w < 0) mine.push([keyOf(kind, rec.id), old.updatedAt]);
      if (!--open && mine.length) queue(tx, mine);
    };
    return res;
  });
  data.settings.cursor = cursor;
  if (o.n) { await load(); mark(); }
  return o.n;
}
// > 0: der andere Stand gilt, < 0: der eigene, 0: gleich. Bei gleicher Zeit entscheidet der Inhalt, damit alle Geräte dasselbe wählen.
export function newer(mine, other) {
  if (mine.updatedAt !== other.updatedAt) return other.updatedAt > mine.updatedAt ? 1 : -1;
  const a = flat(mine), b = flat(other); return a === b ? 0 : b > a ? 1 : -1;
}
// Alles, was noch hochgeladen werden muss
export async function waiting() {
  const o = await run(STORES, 'readonly', tx => {
    const x = { list: [] };
    tx.objectStore('settings').get('dirty').onsuccess = e => {
      for (const key in (e.target.result || {}).value || {}) { const i = key.indexOf(':'), kind = key.slice(0, i); if (DATA.includes(kind)) tx.objectStore(kind).get(key.slice(i + 1)).onsuccess = r => { if (r.target.result) x.list.push({ key, rec: r.target.result }); }; }
    };
    return x;
  });
  return o.list;
}
// Hochgeladen: nur streichen, wenn sich seither nichts geändert hat
export async function sent(list) {
  await run(['settings'], 'readwrite', tx => {
    const s = tx.objectStore('settings');
    s.get('dirty').onsuccess = e => { const d = (e.target.result || {}).value || {}; for (const x of list) if (d[x.key] === x.rec.updatedAt) delete d[x.key]; s.put({ key: 'dirty', value: d }); };
  });
}

// ---------- Entwurf ----------
// Doppelt gesichert: localStorage schreibt sofort (auch wenn das Handy die App gleich danach beendet),
// die Datenbank dient als zweite Kopie. Beim Laden gilt die neuere.
let rev = 0;
const nextRev = () => rev = Math.max(rev + 1, Date.now());
export async function saveDraft(d) {
  const rec = { key: 'entry', rev: nextRev(), d };
  let ok = false;
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(rec)); ok = true; } catch (e) { /* zweite Kopie versuchen */ }
  try { await run(['draft'], 'readwrite', tx => { tx.objectStore('draft').put(rec); }); ok = true; } catch (e) { /* unten gemeldet */ }
  return ok;
}
export async function loadDraft() {
  let a = null, b = null;
  try { a = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) { /* unlesbar */ }
  try {
    const o = await run(['draft'], 'readonly', tx => { const x = {}; tx.objectStore('draft').get('entry').onsuccess = e => { x.r = e.target.result; }; return x; });
    b = o.r || null;
  } catch (e) { /* nur die erste Kopie */ }
  const r = a && b ? (a.rev >= b.rev ? a : b) : a || b;
  if (!r || !r.d || !r.d.id) return null;
  const e = data.entries.find(x => x.id === r.d.id);
  const done = r.d.base ? !e || e.deletedAt || e.updatedAt !== r.d.base : !!e;     // schon gespeichert oder inzwischen geändert
  if (done) { await clearDraft(); return null; }
  return r.d;
}
export async function clearDraft() {
  // Sofort als gelöscht vermerken: Die zweite Kopie braucht einen Moment und darf bis dahin nicht zurückkommen.
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ key: 'entry', rev: nextRev(), d: null })); } catch (e) { /* egal */ }
  try { await run(['draft'], 'readwrite', tx => { tx.objectStore('draft').delete('entry'); }); } catch (e) { /* egal */ }
}

export async function persistState(ask) {
  try {
    if (!navigator.storage || !navigator.storage.persisted) return null;
    return await navigator.storage.persisted() || (ask ? await navigator.storage.persist() : false);
  } catch (e) { return null; }
}
// Reste des Mini-Tests entfernen
export function dropTest() {
  try { localStorage.removeItem('filmtagebuch-test:entwurf'); indexedDB.deleteDatabase('filmtagebuch-test'); } catch (e) { /* egal */ }
}
