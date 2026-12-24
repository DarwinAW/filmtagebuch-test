// Reine Auswertung der Daten, ohne Oberfläche und ohne Speicherzugriff.
import { norm } from './util.js';
import { t, lang, fmtDate, fmtDay, withText } from './i18n.js';
import { countryName, countryNames } from './countries.js';

export const ym = e => e.date.slice(0, 7);
export const dayOf = e => e.date.length > 7 ? +e.date.slice(8, 10) : null;
const bySeq = (x, y) => { const a = ym(x), b = ym(y); return a < b ? -1 : a > b ? 1 : x.seq - y.seq || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0); };
export const sorted = list => list.slice().sort(bySeq);
export const live = D => sorted(D.entries.filter(e => !e.deletedAt));
export const byId = (list, id) => list.find(x => x.id === id) || null;
export const venueOf = (D, e) => e.venueId ? byId(D.venues, e.venueId) : null;
export const namesOf = (D, e) => (e.personIds || []).map(id => (byId(D.people, id) || {}).name).filter(Boolean);
export const num = x => typeof x === 'number' && isFinite(x);

export function years(D, now) {
  const s = new Set(live(D).map(e => e.date.slice(0, 4))); s.add(now);
  return [...s].sort((a, b) => b - a);
}
// Wievieltes Mal im selben Kalenderjahr
export function nthMap(D) {
  const m = new Map(), c = {};
  for (const e of live(D)) { const k = e.date.slice(0, 4) + '|' + norm(e.title); c[k] = (c[k] || 0) + 1; m.set(e.id, c[k]); }
  return m;
}
export function titleIndex(D, exceptId) {
  const idx = new Map();
  for (const e of live(D)) {
    const k = norm(e.title); if (!k || e.id === exceptId) continue;
    const o = idx.get(k) || { n: 0 }; o.n++; o.title = e.title; o.last = e; idx.set(k, o);
  }
  return idx;
}
// Platz im Monat: nach dem letzten Film mit gleichem oder früherem Tag. Zwischenwerte, damit andere Einträge unberührt bleiben.
export function seqFor(D, date, id) {
  const inM = sorted(D.entries.filter(e => !e.deletedAt && e.id !== id && ym(e) === date.slice(0, 7)));
  const d = date.length > 7 ? +date.slice(8) : null; let pos = inM.length;
  if (d != null) {
    let le = -1, gt = -1;
    inM.forEach((x, i) => { const dx = dayOf(x); if (dx != null) { if (dx <= d) le = i; else if (gt < 0) gt = i; } });
    if (le >= 0) pos = le + 1; else if (gt >= 0) pos = gt;
  }
  const a = pos > 0 ? inM[pos - 1].seq : null, b = pos < inM.length ? inM[pos].seq : null;
  if (a == null && b == null) return 1;
  return b == null ? Math.floor(a) + 1 : a == null ? b - 1 : (a + b) / 2;
}
/* ---------- Sicherung mit vorhandenen Filmen zusammenführen ---------- */
// Nichts Vorhandenes geht verloren. Derselbe Film am selben Tag wird nicht doppelt angelegt.
export function mergeData(D, F, now) {
  const join = (mine, theirs, same) => {
    const out = new Map(mine.map(x => [x.id, x])), ids = new Map();
    for (const x of theirs) {
      const hit = out.get(x.id) || [...out.values()].find(y => same(x, y));
      if (!hit) { out.set(x.id, x); ids.set(x.id, x.id); continue; }
      ids.set(x.id, hit.id);
      const next = hit.id === x.id && x.updatedAt > hit.updatedAt ? { ...x } : { ...hit };
      if ((x.active && !hit.active)) { next.active = true; next.updatedAt = now; }
      if (next.lat === null && x.lat != null) { next.lat = x.lat; next.lon = x.lon; next.updatedAt = now; }
      out.set(hit.id, next);
    }
    return { list: [...out.values()], ids };
  };
  const name = (x, y) => norm(x.name) === norm(y.name), city = (x, y) => name(x, y) && (norm(x.city) === norm(y.city) || !x.city || !y.city);
  const V = join(D.venues, F.venues, city), P = join(D.people, F.people, name);
  const out = new Map(D.entries.map(e => [e.id, e])), key = e => norm(e.title) + '|' + e.date + '|' + e.cinema, spare = new Map(), added = new Set();
  const inFile = new Set(F.entries.map(e => e.id));
  for (const e of live(D)) if (!inFile.has(e.id)) { const k = key(e); if (!spare.has(k)) spare.set(k, []); spare.get(k).push(e); }
  let same = 0;
  for (const f of sorted(F.entries)) {
    if (f.deletedAt) { if (!out.has(f.id)) out.set(f.id, f); continue; }
    const e = { ...f, venueId: f.venueId ? V.ids.get(f.venueId) || null : null, personIds: [...new Set(f.personIds.map(id => P.ids.get(id)).filter(Boolean))] }, mine = out.get(f.id);
    if (mine && !mine.deletedAt) { same++; if (f.updatedAt > mine.updatedAt) out.set(e.id, e); continue; }
    if (mine) { out.set(e.id, { ...e, updatedAt: now }); added.add(e.id); continue; }     // hier gelöscht, in der Sicherung noch da
    const twin = spare.get(key(f));
    if (twin && twin.length) { twin.shift(); same++; continue; }
    out.set(e.id, e); added.add(e.id);
  }
  weave(out, added, now);
  return { entries: [...out.values()], venues: V.list, people: P.list, added: added.size, same };
}
// Monate mit Filmen aus beiden Beständen neu reihen: die kleinere Gruppe wird nach dem Tag einsortiert
function weave(out, added, now) {
  const months = new Map();
  for (const e of sorted([...out.values()].filter(x => !x.deletedAt))) { const m = months.get(ym(e)) || { a: [], b: [] }; m[added.has(e.id) ? 'a' : 'b'].push(e); months.set(ym(e), m); }
  for (const { a, b } of months.values()) {
    if (!a.length || !b.length) continue;
    const [base, rest] = a.length >= b.length ? [a, b] : [b, a], tmp = { entries: base.map((e, i) => ({ ...e, seq: i + 1 })) };
    for (const e of rest) tmp.entries.push({ ...e, seq: seqFor(tmp, e.date, e.id) });
    sorted(tmp.entries).forEach((e, i) => { const o = out.get(e.id); if (o.seq !== i + 1) out.set(e.id, { ...o, seq: i + 1, updatedAt: now }); });
  }
}
/* ---------- Gerät zum ersten Mal mit dem Konto verbinden ---------- */
// L = dieses Gerät, R = Konto. Der jüngere Stand gilt, auch bei Gelöschtem. Was nur hier existiert, kommt ins Konto,
// außer es ist dort schon unter anderer Kennung da (gleiches Kino, gleiche Person, gleicher Film am selben Tag).
export function joinFirst(L, R, now, newer) {
  const out = {}, there = {}, ids = new Map(), added = new Set();
  for (const k of ['entries', 'venues', 'people']) {
    there[k] = new Map(R[k].map(x => [x.id, x])); out[k] = new Map(there[k]);
    for (const x of L[k]) { const r = there[k].get(x.id); if (!r || newer(x, r) < 0) out[k].set(x.id, x); }
  }
  const same = { venues: (x, y) => norm(x.name) === norm(y.name) && norm(x.city) === norm(y.city), people: (x, y) => norm(x.name) === norm(y.name) };
  for (const k of ['venues', 'people']) for (const x of L[k]) {
    if (there[k].has(x.id)) continue;
    const twin = R[k].find(y => same[k](x, y)); if (!twin) continue;
    ids.set(x.id, twin.id); out[k].delete(x.id);
    if (x.active && !out[k].get(twin.id).active) out[k].set(twin.id, { ...twin, active: true, updatedAt: now });
  }
  const key = e => norm(e.title) + '|' + e.date + '|' + e.cinema, spare = new Map(), here = new Set(L.entries.map(e => e.id));
  for (const e of live(R)) if (!here.has(e.id)) spare.set(key(e), (spare.get(key(e)) || 0) + 1);
  for (const e of [...out.entries.values()]) {
    if (there.entries.get(e.id) === e) continue;
    if (!there.entries.has(e.id) && !e.deletedAt) {
      if (spare.get(key(e))) { spare.set(key(e), spare.get(key(e)) - 1); out.entries.delete(e.id); continue; }
      added.add(e.id);
    }
    if (ids.has(e.venueId) || e.personIds.some(i => ids.has(i))) out.entries.set(e.id, { ...e, venueId: ids.get(e.venueId) || e.venueId, personIds: [...new Set(e.personIds.map(i => ids.get(i) || i))], updatedAt: now });
  }
  weave(out.entries, added, now);
  const dirty = {};
  for (const k in out) for (const x of out[k].values()) if (there[k].get(x.id) !== x) dirty[k + ':' + x.id] = x.updatedAt;
  return { entries: [...out.entries.values()], venues: [...out.venues.values()], people: [...out.people.values()], dirty };
}
// Zuerst die zwei zuletzt genutzten, danach nach Häufigkeit
export function rank(D, kind) {
  const use = new Map(D[kind].filter(x => x.active).map(x => [x.id, { x, n: 0, last: -1 }]));
  live(D).forEach((e, i) => {
    if (!e.cinema) return;
    for (const id of kind === 'venues' ? [e.venueId] : e.personIds) { const u = use.get(id); if (u) { u.n++; u.last = i; } }
  });
  const all = [...use.values()], recent = all.filter(u => u.n).sort((a, b) => b.last - a.last).slice(0, 2);
  const rest = all.filter(u => !recent.includes(u)).sort((a, b) => b.n - a.n || a.x.name.localeCompare(b.x.name, lang()));
  return recent.concat(rest).map(u => u.x);
}

/* ---------- Texte zu einem Eintrag ---------- */
export function tags(e, nth, noCinema) {
  const r = []; if (e.isNew) r.push(t('isNew'));
  const n = nth.get(e.id); if (n > 1) r.push(t('nth', n));
  if (e.cinema && !noCinema) r.push(t('inCinema')); return r;
}
export function ticketLine(D, e) {
  const v = venueOf(D, e);
  return `(${fmtDay(e.date)}${v ? ', ' + v.name : ''}) (${withText(namesOf(D, e))})`;
}
export function filterList(list, mode) { return mode === 'new' ? list.filter(e => e.isNew) : mode === 'cinema' ? list.filter(e => e.cinema) : list; }
export const LIST_NAMES = { all: 'listAll', new: 'listNew', cinema: 'listCinema' };
export function byMonth(list) {
  const g = new Map(); list.forEach(e => { const m = ym(e); if (!g.has(m)) g.set(m, []); g.get(m).push(e); }); return g;
}
export function exportText(D, mode, year) {
  const nth = nthMap(D), list = filterList(live(D).filter(e => e.date.startsWith(year)), mode), out = [`${t(LIST_NAMES[mode])} ${year} (${list.length})`];
  for (const [m, l] of byMonth(list)) {
    out.push('', `${t('months')[+m.slice(5) - 1]} (${l.length})`);
    for (const e of l) {
      if (mode === 'cinema') out.push(`${e.title} ${ticketLine(D, e)}`);
      else { const g = mode === 'new' ? (e.cinema ? [t('inCinema')] : []) : tags(e, nth); out.push(e.title + (g.length ? ` (${g.join(', ')})` : '')); }
    }
  }
  return out.join('\n');
}

/* ---------- Statistik ---------- */
export function statsOf(D, arr) {
  const st = { total: arr.length, neu: 0, kino: 0, alone: 0, byMonth: Array(12).fill(0), wd: Array(7).fill(0), wdKnown: 0, noPlace: 0 };
  const titles = new Map(), venues = new Map(), people = new Map(), ymc = new Map(), inc = (m, k) => m.set(k, (m.get(k) || 0) + 1);
  for (const e of arr) {
    if (e.isNew) st.neu++;
    const k = norm(e.title), o = titles.get(k) || { n: 0 }; o.n++; o.title = e.title; titles.set(k, o);
    st.byMonth[+e.date.slice(5, 7) - 1]++; inc(ymc, ym(e));
    const d = dayOf(e); if (d != null) { st.wd[(new Date(+e.date.slice(0, 4), +e.date.slice(5, 7) - 1, d).getDay() + 6) % 7]++; st.wdKnown++; }
    if (e.cinema) { st.kino++; if (e.venueId) inc(venues, e.venueId); if (e.personIds.length) e.personIds.forEach(p => inc(people, p)); else st.alone++; }
  }
  st.rep = st.total - st.neu;
  st.top = [...titles.values()].filter(o => o.n > 1).sort((a, b) => b.n - a.n || a.title.localeCompare(b.title, lang()));
  const geo = new Map();
  for (const [id, c] of venues) {
    const v = byId(D.venues, id); if (!v || !v.country) { st.noPlace += c; continue; }
    const g = geo.get(v.country) || { n: 0, cities: new Map() }; g.n += c;
    const ci = g.cities.get(v.city || '–') || { n: 0, notes: [] }; ci.n += c; if (v.note) ci.notes.push(`${v.name} (${v.note})`);
    g.cities.set(v.city || '–', ci); geo.set(v.country, g);
  }
  st.noPlace += arr.filter(e => e.cinema && !e.venueId).length;
  const desc = m => [...m].sort((a, b) => b[1].n - a[1].n);
  st.geo = desc(geo).map(([code, g]) => ({ code, n: g.n, cities: desc(g.cities).map(([city, x]) => ({ city, ...x })) }));
  const top = (m, list) => [...m].sort((a, b) => b[1] - a[1]).map(([id, n]) => [(byId(list, id) || { name: '–' }).name, n]);
  st.venues = top(venues, D.venues); st.people = top(people, D.people);
  st.best = null; for (const [m, c] of ymc) if (!st.best || c > st.best[1]) st.best = [m, c];
  return st;
}
export function period(D, y, m) {
  const all = live(D);
  if (y === 'all') { const yy = [...new Set(all.map(e => e.date.slice(0, 4)))]; return { kind: 'all', arr: all, label: yy.length > 1 ? yy[0] + '–' + yy[yy.length - 1] : yy[0] || t('allYears') }; }
  if (m) return { kind: 'month', arr: all.filter(e => ym(e) === y + '-' + String(m).padStart(2, '0')), label: t('months')[m - 1] + ' ' + y };
  return { kind: 'year', arr: all.filter(e => e.date.startsWith(y)), label: y };
}

/* ---------- Suche ---------- */
const ALIAS = {};
[['janner', 'januar', 'jan', 'january'], ['feb', 'februar', 'february'], ['mar', 'marz', 'march'], ['apr', 'april'], ['mai', 'may'], ['jun', 'juni', 'june'], ['jul', 'juli', 'july'], ['aug', 'august'], ['sep', 'sept', 'september'], ['okt', 'oktober', 'oct', 'october'], ['nov', 'november'], ['dez', 'dezember', 'dec', 'december']]
  .forEach((l, i) => l.forEach(a => { ALIAS[a] = i + 1; }));
// „14.3.“, „14.3.2024“, „14. März 2024“, „March 14, 2024“, „14 March“, „März 2024“, „3.2024“, „März“
export function parseDate(raw) {
  const s = norm(raw); let m; const D31 = d => +d >= 1 && +d <= 31, M12 = x => +x >= 1 && +x <= 12;
  if ((m = s.match(/^(\d{1,2}) (\d{1,2})(?: (\d{4}))?$/)) && D31(m[1]) && M12(m[2])) return { d: +m[1], m: +m[2], y: m[3] || null };
  if ((m = s.match(/^(\d{1,2}) ([a-z]+)(?: (\d{4}))?$/)) && ALIAS[m[2]] && D31(m[1])) return { d: +m[1], m: ALIAS[m[2]], y: m[3] || null };
  if ((m = s.match(/^([a-z]+) (\d{1,2})(?: (\d{4}))?$/)) && ALIAS[m[1]] && D31(m[2])) return { d: +m[2], m: ALIAS[m[1]], y: m[3] || null };
  if ((m = s.match(/^([a-z]+)(?: (\d{4}))?$/)) && ALIAS[m[1]] && (m[2] || m[1].length >= 3)) return { d: null, m: ALIAS[m[1]], y: m[2] || null };
  if ((m = s.match(/^(\d{1,2}) (\d{4})$/)) && M12(m[1])) return { d: null, m: +m[1], y: m[2] };
  return null;
}
const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };
const toks = s => norm(s).split(' ').filter(Boolean).map(x => ROMAN[x] || x);
function dist(a, b) {
  const m = a.length, n = b.length, d = [];
  for (let i = 0; i <= m; i++) d[i] = [i];
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[m][n];
}
function fuzzy(q, x) {
  const lim = L => L >= 8 ? 2 : 1;
  if (q.every((w, i) => x.some(y => y === w || (i === q.length - 1 && w.length >= 2 && y.startsWith(w)) || (w.length >= 4 && Math.abs(y.length - w.length) <= lim(w.length) && dist(w, y) <= lim(w.length))))) return true;
  const a = q.join(''), b = x.join('');
  return a.length >= 5 && Math.abs(a.length - b.length) <= lim(a.length) && dist(a, b) <= lim(a.length);
}
// Liefert Treffergruppen: {type, title, all, hits}
export function search(D, raw, onlyCinema, onlyNew) {
  const q = norm(raw), all = live(D), pass = e => (!onlyCinema || e.cinema) && (!onlyNew || e.isNew), out = [];
  if (!q) return out;
  const push = (type, title, list, extra) => { const hits = list.filter(pass); if (hits.length) out.push({ type, title, all: list, hits: hits.reverse(), ...extra }); };
  const dp = parseDate(raw);
  if (dp) {
    const list = all.filter(e => +e.date.slice(5, 7) === dp.m && (!dp.y || e.date.startsWith(dp.y)) && (!dp.d || dayOf(e) === dp.d)), hits = list.filter(pass).reverse();
    out.push({ type: 'date', date: dp, all: list, hits });
  }
  const groups = new Map(), similar = new Set();
  for (const e of all) { const k = norm(e.title); if (k.includes(q)) { if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); } }
  const keys = [...groups.keys()].sort((a, b) => (b === q) - (a === q) || b.startsWith(q) - a.startsWith(q) || groups.get(b).length - groups.get(a).length);
  if (q.replace(/ /g, '').length >= 4 && keys.length < 5) {
    const qt = toks(raw), g = new Map();
    for (const e of all) { const k = norm(e.title); if (groups.has(k)) continue; if (!g.has(k)) { if (!fuzzy(qt, toks(e.title))) continue; g.set(k, []); } g.get(k).push(e); }
    [...g].sort((a, b) => b[1].length - a[1].length).slice(0, 8).forEach(([k, l]) => { groups.set(k, l); keys.push(k); similar.add(k); });
  }
  const start = out.length;
  for (const k of keys) { if (out.length - start >= 15) break; const l = groups.get(k); push('title', l[l.length - 1].title, l, { similar: similar.has(k) }); }
  const collect = (type, pairs) => {
    const g = new Map(); for (const [k, title, e] of pairs) { if (!g.has(k)) g.set(k, { title, l: [] }); const o = g.get(k); if (o.l[o.l.length - 1] !== e) o.l.push(e); }
    [...g].sort((a, b) => b[1].l.length - a[1].l.length).forEach(([k, o]) => push(type, o.title, o.l, { key: k }));
  };
  const geo = [], ven = [], per = [];
  for (const e of all) {
    if (!e.cinema) continue;
    const v = venueOf(D, e);
    if (v) {
      if (v.city && norm(v.city).includes(q)) geo.push(['s' + norm(v.city), v.city, e]);
      if (v.country && countryNames(v.country).some(n => norm(n).includes(q))) geo.push(['l' + v.country, countryName(v.country), e]);
      if (norm(v.name).includes(q)) ven.push([v.id, v.name, e]);
    }
    for (const id of e.personIds) { const p = byId(D.people, id); if (p && norm(p.name).includes(q)) per.push([id, p.name, e]); }
  }
  collect('place', geo); collect('venue', ven); collect('person', per);
  return out;
}
export function agoText(date, now) {
  const [y, m] = [+date.slice(0, 4), +date.slice(5, 7)], approx = date.length === 7, d = approx ? 15 : +date.slice(8), n = new Date(now + 'T12:00:00');
  const days = Math.round((n - new Date(y, m - 1, d, 12)) / 864e5);
  if (!approx) { if (days <= 0) return t('today'); if (days === 1) return t('yesterday'); if (days < 31) return t('ago', t('nDays', days), false); }
  let mo = (n.getFullYear() - y) * 12 + n.getMonth() - (m - 1); if (!approx && n.getDate() < d) mo--;
  if (mo < 1) return approx ? t('thisMonth') : t('ago', t('nDays', days), false);
  const Y = Math.floor(mo / 12), R = mo % 12, p = []; if (Y) p.push(t('nYears', Y)); if (R) p.push(t('nMonths', R));
  return t('ago', p.join(' ' + t('and') + ' '), approx);
}
