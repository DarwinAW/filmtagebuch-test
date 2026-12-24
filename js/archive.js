import * as store from './store.js';
import { today } from './util.js';
import { t, fmtDate } from './i18n.js';
import { shareFile, say } from './ui.js';
import { live } from './model.js';

export const FORMAT = 2;
export function make() {
  const { entries, venues, people } = store.data;
  return JSON.stringify({ app: 'Filmtagebuch', format: FORMAT, exportedAt: new Date().toISOString(), entries, venues, people }, null, 1);
}
const str = x => typeof x === 'string' ? x : '', time = x => typeof x === 'string' && !isNaN(Date.parse(x)) ? x : null, num = x => typeof x === 'number' && isFinite(x) ? x : null;
// Prüft eine Datei und liefert saubere Datensätze oder wirft einen Fehler
export function parse(text) {
  const bad = () => { throw Object.assign(new Error('format'), { code: 'format' }); };
  let o; try { o = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { bad(); }
  if (!o || o.app !== 'Filmtagebuch' || o.format !== FORMAT || !['entries', 'venues', 'people'].every(k => Array.isArray(o[k]))) bad();
  const now = new Date().toISOString(), ids = l => new Set(l.map(x => x.id));
  const check = l => { if (l.some(x => !x || !str(x.id)) || ids(l).size !== l.length) bad(); return l; };
  const venues = check(o.venues).map(v => ({ id: v.id, name: str(v.name) || '–', city: str(v.city), country: /^[A-Z]{2}$/.test(v.country) ? v.country : '', note: str(v.note), lat: num(v.lat), lon: num(v.lon), active: v.active !== false, updatedAt: time(v.updatedAt) || now }));
  const people = check(o.people).map(p => ({ id: p.id, name: str(p.name) || '–', active: p.active !== false, linkedUserId: p.linkedUserId || null, updatedAt: time(p.updatedAt) || now }));
  const vi = ids(venues), pi = ids(people);
  const entries = check(o.entries).map(e => {
    if (!str(e.title).trim() || !/^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/.test(e.date)) bad();
    return { id: e.id, title: e.title, date: e.date, seq: num(e.seq) == null ? 0 : e.seq, isNew: !!e.isNew, cinema: !!e.cinema,
      venueId: e.cinema && vi.has(e.venueId) ? e.venueId : null, personIds: e.cinema && Array.isArray(e.personIds) ? e.personIds.filter(x => pi.has(x)) : [],
      createdAt: time(e.createdAt) || now, updatedAt: time(e.updatedAt) || now, deletedAt: time(e.deletedAt) };
  });
  return { entries, venues, people, exportedAt: time(o.exportedAt) };
}
export async function share() {
  // Chrome auf Android teilt keine .json-Dateien, wohl aber .txt mit demselben Inhalt.
  const android = /Android/i.test(navigator.userAgent), json = make();
  const r = await shareFile(new Blob([json], { type: android ? 'text/plain' : 'application/json' }), `filmtagebuch-sicherung-${today()}.${android ? 'txt' : 'json'}`, 'Filmtagebuch');
  if (r === 'cancelled') return false;
  say(t(r === 'saved' ? 'backupSaved' : 'backupShared'));
  await store.setSetting('lastBackup', new Date().toISOString());
  return true;
}
const days = (a, b) => Math.floor((b - new Date(a)) / 864e5);
// Erinnerung nach 7 Tagen, wenn es seither neue Einträge gibt
export function reminder() {
  const l = store.data.settings.lastBackup, list = live(store.data), now = Date.now(); if (!list.length) return '';
  if (!l) return days(list.reduce((m, e) => e.createdAt < m ? e.createdAt : m, list[0].createdAt), now) >= 7 ? t('backupNever') : '';
  return days(l, now) >= 7 && list.some(e => e.createdAt > l) ? t('backupAge', days(l, now)) : '';
}
export function lastText() {
  const l = store.data.settings.lastBackup; if (!l) return t('backupNever');
  const d = new Date(l), p = n => String(n).padStart(2, '0');
  return t('backupLast', fmtDate(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`));
}
