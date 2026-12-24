// Kinokarte: Vorschau im Rückblick, Karte im Vollbild, Ort eines Kinos setzen. Rechnung und Aussehen wie in der ersten App.
import { $, esc, norm, palette } from './util.js';
import { t, fmtDate, fmtNum, withText } from './i18n.js';
import * as store from './store.js';
import { GEO } from './geodata.js';
import { countryName } from './countries.js';
import { findCity } from './cities.js';
import { venueOf, namesOf, sorted, num, byId } from './model.js';
import { paint, show, seg, say } from './ui.js';
import { current } from './review.js';

const D = store.data, R = Math.PI / 180;
const mY = lat => -Math.log(Math.tan(Math.PI / 4 + Math.max(-85, Math.min(85, lat)) * R / 2)) / R;
const mLat = y => (2 * Math.atan(Math.exp(-y * R)) - Math.PI / 2) / R;

/* ---------- Umrisse ---------- */
function decode(s, prec) {
  const pts = []; let i = 0, la = 0, lo = 0; const n = s.length;
  const next = () => { let b, sh = 0, r = 0; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32 && i < n); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < n) { la += next(); lo += next(); pts.push([lo / prec, la / prec]); }
  return pts;
}
function shape(enc, prec, dec) {
  let d = '', best = null, area = -1; const bb = [1e9, 1e9, -1e9, -1e9];
  for (const s of String(enc || '').split(' ')) {
    if (!s) continue; const p = decode(s, prec); if (p.length < 3) continue;
    const b = [1e9, 1e9, -1e9, -1e9]; let r = '';
    p.forEach(([x, lat], i) => { const y = mY(lat); b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); r += (i ? 'L' : 'M') + x.toFixed(dec) + ' ' + y.toFixed(dec); });
    d += r + 'Z'; const a = (b[2] - b[0]) * (b[3] - b[1]); if (a > area) { area = a; best = b; }
    bb[0] = Math.min(bb[0], b[0]); bb[1] = Math.min(bb[1], b[1]); bb[2] = Math.max(bb[2], b[2]); bb[3] = Math.max(bb[3], b[3]);
  }
  best = best || bb; return { d, bb, box: best, lab: [(best[0] + best[2]) / 2, (best[1] + best[3]) / 2] };
}
let AT = null, G = null;
const austria = () => AT || (AT = { states: GEO.at.map(r => ({ name: r[0], ...shape(r[1], 1000, 3) })), border: shape(GEO.ao, 1000, 3) });
function geo() {
  if (G) return G;
  const A = austria(), c = GEO.w.map(r => { const s = shape(r[1], 100, 2); return { code: r[0], ...s, p: new Path2D(s.d) }; });
  A.states.forEach(s => { s.p = new Path2D(s.d); }); A.border.p = new Path2D(A.border.d);
  c.push({ code: 'AT', ...A.border }); return G = { c, byCode: new Map(c.filter(x => x.code).map(x => [x.code, x])) };
}

/* ---------- Besuche nach Orten ---------- */
export function groups(arr) {
  const byV = new Map(), none = new Set(), cities = new Map();
  for (const e of arr) {
    if (!e.cinema) continue; const v = venueOf(D, e);
    if (!v || !num(v.lat) || !num(v.lon)) { none.add(v ? v.id : ''); continue; }
    if (!byV.has(v)) byV.set(v, []); byV.get(v).push(e);
  }
  for (const [v, list] of byV) {
    const key = norm(v.city || v.name) + '|' + v.country;
    if (!cities.has(key)) cities.set(key, { key, city: v.city || v.name, code: v.country, venues: [], n: 0 });
    const c = cities.get(key); c.venues.push({ id: v.id, v, entries: list, x: v.lon, y: mY(v.lat) }); c.n += list.length;
  }
  const out = [...cities.values()];
  for (const c of out) { c.x = c.venues.reduce((s, v) => s + v.x, 0) / c.venues.length; c.y = c.venues.reduce((s, v) => s + v.y, 0) / c.venues.length; c.venues.sort((a, b) => b.entries.length - a.entries.length || a.v.name.localeCompare(b.v.name)); }
  return { cities: out.sort((a, b) => b.n - a.n), none };
}
const pinR = n => Math.min(24, 10 + 3.6 * Math.sqrt(n));

export function previewHtml(arr) {
  const A = austria(), g = groups(arr), b = A.border.bb, p = (b[2] - b[0]) * .03, w = b[2] - b[0] + 2 * p, u = w / 320;
  const pins = g.cities.filter(c => c.code === 'AT').reverse().map(c => { const r = pinR(c.n) * .62 * u; return `<circle cx="${c.x.toFixed(3)}" cy="${c.y.toFixed(3)}" r="${r.toFixed(3)}"/><text x="${c.x.toFixed(3)}" y="${(c.y + r * .36).toFixed(3)}" font-size="${(r * 1.05).toFixed(3)}">${c.n}</text>`; }).join('');
  const tot = g.cities.reduce((s, c) => s + c.n, 0), away = g.cities.filter(c => c.code !== 'AT').length;
  return `<button type="button" class="mapcard" data-act="openmap"><svg class="mapprev" viewBox="${[b[0] - p, b[1] - p, w, b[3] - b[1] + 2 * p].map(v => v.toFixed(3)).join(' ')}" aria-hidden="true">${A.states.map(s => `<path class="st" d="${s.d}"/>`).join('')}<path class="ao" d="${A.border.d}"/><g class="pp">${pins}</g></svg>
    <p>${esc(t('mapSum', tot, g.cities.length, away))}${g.none.size ? ` <span class="muted">${esc(t('noPlaceVenues', g.none.size))}</span>` : ''}</p><span class="go">${esc(t('openMap'))} ›</span></button>`;
}

/* ---------- Vollbild ---------- */
const M = { open: false, w: 0, h: 0, ox: 0, oy: 0, v: null, cities: [], clusters: [], none: new Set(), visited: new Set(), items: [], ptr: new Map(), g0: null, p0: null, raf: 0, ct: 0, anim: 0, lastTap: null, panel: null, pick: null, mode: 'at', label: '' };
const kMin = () => M.w / 360, kMax = () => M.w / .02, lim = (a, b, c) => Math.max(a, Math.min(c, b));
function clamp(v) {
  const k = lim(kMin(), v.k, kMax()), hw = M.w / 2 / k, hh = M.h / 2 / k, Y0 = mY(84), Y1 = mY(-62);
  return { x: 360 <= 2 * hw ? 0 : lim(-180 + hw, v.x, 180 - hw), y: Y1 - Y0 <= 2 * hh ? (Y0 + Y1) / 2 : lim(Y0 + hh, v.y, Y1 - hh), k };
}
const fitBox = (b, pad) => clamp({ x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2, k: Math.min((M.w - 2 * pad) / Math.max(b[2] - b[0], 1e-4), (M.h - 2 * pad) / Math.max(b[3] - b[1], 1e-4)) });
const scr = (x, y) => [(x - M.v.x) * M.v.k + M.w / 2, (y - M.v.y) * M.v.k + M.h / 2];
const frame = () => { if (!M.raf) M.raf = requestAnimationFrame(() => { M.raf = 0; if (M.open) { draw(); place(); } }); };
function settle() { if (!M.open || !M.v) return; M.v = clamp(M.v); draw(); cluster(); scale(); }

function draw() {
  const v = M.v, x = M.ctx, k = v.k, d = M.dpr, g = geo(), A = austria(); if (!v || !x) return;
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, M.cv.width, M.cv.height);
  x.setTransform(d * k, 0, 0, d * k, d * (M.w / 2 - v.x * k), d * (M.h / 2 - v.y * k));
  const x0 = v.x - M.w / 2 / k, x1 = v.x + M.w / 2 / k, y0 = v.y - M.h / 2 / k, y1 = v.y + M.h / 2 / k, inView = b => b[2] >= x0 && b[0] <= x1 && b[3] >= y0 && b[1] <= y1;
  const list = g.c.filter(c => c.code !== 'AT' && inView(c.bb)), PAPER = M.C.bg, GOLD = M.C.visited;
  x.lineJoin = 'round'; x.strokeStyle = M.C.ink; x.lineWidth = .7 / k;
  for (const c of list) { x.fillStyle = M.visited.has(c.code) ? GOLD : PAPER; x.fill(c.p); }
  list.forEach(c => x.stroke(c.p));
  if (inView(A.border.bb)) {
    x.fillStyle = M.visited.has('AT') ? GOLD : PAPER; A.states.forEach(s => x.fill(s.p));
    x.setLineDash([3 / k, 3 / k]); A.states.forEach(s => x.stroke(s.p)); x.setLineDash([]); x.lineWidth = 1.6 / k; x.stroke(A.border.p);
  }
}
function animTo(to, ms = 300) {
  cancelAnimationFrame(M.anim); clearTimeout(M.ct); const f = { ...M.v }, t0 = performance.now();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { M.v = to; settle(); return; }
  const step = now => { if (!M.open) return; let e = lim(0, (now - t0) / ms, 1); const end = e === 1; e = 1 - Math.pow(1 - e, 3); M.v = { x: f.x + (to.x - f.x) * e, y: f.y + (to.y - f.y) * e, k: f.k * Math.pow(to.k / f.k, e) }; draw(); place(); if (!end) M.anim = requestAnimationFrame(step); else { M.anim = 0; settle(); } };
  M.anim = requestAnimationFrame(step);
}
function zoomAt(sx, sy, f, smooth) {
  const l = M.v, k = lim(kMin(), l.k * f, kMax()), wx = l.x + (sx - M.w / 2) / l.k, wy = l.y + (sy - M.h / 2) / l.k, to = clamp({ x: wx - (sx - M.w / 2) / k, y: wy - (sy - M.h / 2) / k, k });
  if (smooth) animTo(to); else { M.v = to; frame(); clearTimeout(M.ct); M.ct = setTimeout(settle, 160); }
}
function cluster() {
  const cl = [];
  if (!M.pick) for (const c of M.cities) {
    const [sx, sy] = scr(c.x, c.y), r = pinR(c.n), hit = cl.find(k => Math.hypot(k.sx - sx, k.sy - sy) < (k.r + r) * .6);
    if (hit) { hit.items.push(c); hit.n += c.n; hit.wx += c.x * c.n; hit.wy += c.y * c.n; hit.x = hit.wx / hit.n; hit.y = hit.wy / hit.n; hit.r = pinR(hit.n); [hit.sx, hit.sy] = scr(hit.x, hit.y); }
    else cl.push({ items: [c], n: c.n, wx: c.x * c.n, wy: c.y * c.n, x: c.x, y: c.y, r, sx, sy });
  }
  M.clusters = cl; pins();
}
function pins() {
  const k = M.v.k, occ = [], items = [], hit = r => occ.some(o => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]); let h = '', hp = '';
  for (const c of M.clusters) occ.push([c.sx - c.r, c.sy - c.r, c.sx + c.r, c.sy + c.r]);
  const pinItems = [];
  M.clusters.forEach((c, i) => {
    const r = c.r, multi = c.items.length > 1, lab = multi ? t('nPlaces', c.items.length) : c.items[0].city, w = lab.length * 7.6 + 16, box = [c.sx - w / 2, c.sy + r + 3, c.sx + w / 2, c.sy + r + 22], free = !hit(box); if (free) occ.push(box);
    hp += `<div class="pin${multi ? ' multi' : ''}" data-ci="${i}" data-css="width:${2 * r}px;height:${2 * r}px;margin:${-r}px 0 0 ${-r}px;font-size:${Math.round(r * .62 + 4)}px"><b>${c.n}</b>${free ? `<span class="pl">${esc(lab)}</span>` : ''}</div>`; pinItems.push([c.x, c.y]);
  });
  const labs = [];
  if (k < 14) for (const code of M.visited) { const c = geo().byCode.get(code); if (c) labs.push([...c.lab, countryName(code)]); }
  if (k >= 22 && k < 500) austria().states.forEach(s => labs.push([...s.lab, t('states')[s.name] || s.name]));
  for (const [x, y, name] of labs) { const [sx, sy] = scr(x, y), w = name.length * 8.8 + 8, box = [sx - w / 2, sy - 9, sx + w / 2, sy + 9]; if (hit(box)) continue; occ.push(box); h += `<div class="maplab"><span>${esc(name)}</span></div>`; items.push([x, y]); }
  h += hp; items.push(...pinItems);
  if (M.pick) {
    for (const c of M.cities) { h += '<div class="pin ghost"></div>'; items.push([c.x, c.y]); }
    if (M.pick.x != null) { h += '<div class="pickpin"><i></i></div>'; items.push([M.pick.x, M.pick.y]); }
  }
  paint($('#mapPins'), h); const els = $('#mapPins').children; M.items = items.map((p, i) => ({ el: els[i], x: p[0], y: p[1] })); place();
}
function place() { for (const it of M.items) { const [x, y] = scr(it.x, it.y); it.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`; } }
function scale() {
  const km = 111.32 * Math.cos(mLat(M.v.y) * R) / M.v.k; let d = 90 * km; const p = Math.pow(10, Math.floor(Math.log10(d))), n = d / p >= 5 ? 5 : d / p >= 2 ? 2 : 1; d = n * p;
  paint($('#mapScale'), `<i data-css="width:${(d / km).toFixed(0)}px"></i><span>${d >= 1 ? fmtNum(d) + ' km' : fmtNum(Math.round(d * 1000)) + ' m'}</span>`);
}

/* ---------- Kopf, Fuß, Tafel ---------- */
export function refresh() {
  if (!M.open) return;
  const P = current(), g = groups(P.arr); M.cities = g.cities; M.none = g.none; M.label = P.label;
  M.visited = new Set(P.arr.map(e => e.cinema && venueOf(D, e)).filter(v => v && v.country).map(v => v.country));
  nav(); foot(); if (M.v) { draw(); cluster(); } panel(); pick();
}
function nav() {
  $('#mapTitle').textContent = M.pick ? t('setPlace') : M.label;
  const cnt = new Map(); M.cities.forEach(c => { if (c.code !== 'AT') cnt.set(c.code, (cnt.get(c.code) || 0) + c.n); });
  $('#mapNav').innerHTML = seg('mapmode', [['at', countryName('AT')], ['world', t('world')]], M.mode) + (cnt.size && !M.pick ? `<div class="chips">${[...cnt].sort((a, b) => b[1] - a[1]).map(([c, n]) => `<button type="button" class="pill" aria-pressed="${M.mode === 'c:' + c}" data-act="mapmode" data-v="c:${c}">${esc(countryName(c) || '?')} · ${n}</button>`).join('')}</div>` : '');
}
function foot() {
  const el = $('#mapFoot'), tot = M.cities.reduce((s, c) => s + c.n, 0); el.hidden = !!M.pick;
  el.innerHTML = `<span>${esc(t('visitsPlaces', tot, M.cities.length))}</span>` + (M.none.size ? `<button type="button" class="btn" data-act="mapfix">${esc(t('noPlaceVenues', M.none.size))} ›</button>` : '');
}
function pick() {
  const el = $('#mapPick'); el.hidden = !M.pick; if (!M.pick) return;
  el.innerHTML = `<b>${esc(t('whereIs', M.pick.name))}</b><p>${esc(t('pickHint'))}</p><div class="actions"><button type="button" class="btn" data-act="mapclose">${esc(t('cancel'))}</button><button type="button" class="btn primary" data-act="pickok"${M.pick.x == null ? ' disabled' : ''}>${esc(t('takeOver'))}</button></div>`;
}
const cityOf = k => M.cities.find(c => c.key === k);
function hidePanel() { M.panel = null; $('#mapPanel').hidden = true; }
function panel() {
  const p = M.panel, el = $('#mapPanel'); if (!p) { el.hidden = true; return; }
  const fl = list => { const s = sorted(list); return `<p class="muted">${esc(t('firstVisit', fmtDate(s[0].date)))}<br>${esc(t('lastVisit', fmtDate(s[s.length - 1].date)))}</p>`; }, count = n => `<p><b>${esc(t('nVisits', n))}</b></p>`;
  let h = '';
  if (p.type === 'city') {
    const c = cityOf(p.key); if (!c) return hidePanel();
    h = `<span class="kicker2">${esc(countryName(c.code))}</span><h3>${esc(c.city)}</h3>${count(c.n)}${fl(c.venues.flatMap(v => v.entries))}` + c.venues.map(v => `<button type="button" class="vrow" data-act="mapvenue" data-v="${esc(v.id)}"><span>${esc(v.v.name)}</span><b>${v.entries.length}× ›</b></button>`).join('');
  } else if (p.type === 'venue') {
    const c = M.cities.find(x => x.venues.some(v => v.id === p.id)), v = c && c.venues.find(x => x.id === p.id); if (!v) return hidePanel();
    h = `${c.venues.length > 1 ? `<button type="button" class="mback" data-act="mapcity" data-v="${esc(c.key)}">‹ ${esc(c.city)}</button>` : ''}<span class="kicker2">${esc([v.v.city, countryName(v.v.country)].filter(Boolean).join(', ') + (v.v.note ? ' · ' + v.v.note : ''))}</span><h3>${esc(v.v.name)}</h3>${count(v.entries.length)}${fl(v.entries)}` +
      sorted(v.entries).reverse().map(e => `<button type="button" class="sight" data-act="edit" data-v="${esc(e.id)}"><b>${esc(fmtDate(e.date))}</b> ${esc(e.title)}<small>${esc(withText(namesOf(D, e)))}</small></button>`).join('');
  } else {
    const cs = p.keys.map(cityOf).filter(Boolean); if (!cs.length) return hidePanel();
    h = `<h3>${esc(t('nPlaces', cs.length))}</h3>` + cs.map(c => `<button type="button" class="vrow" data-act="mapcity" data-v="${esc(c.key)}"><span>${esc(c.city)}<small>${esc(countryName(c.code))}</small></span><b>${c.n}× ›</b></button>`).join('');
  }
  el.innerHTML = `<button type="button" class="mpx" data-act="mappanelclose" aria-label="${esc(t('close'))}">✕</button>${h}`; el.hidden = false; el.scrollTop = 0;
}
const openPanel = p => { M.panel = p; panel(); };
function openCity(key) { const c = cityOf(key); if (c) openPanel(c.venues.length === 1 ? { type: 'venue', id: c.venues[0].id } : { type: 'city', key }); }

function tap(g) {
  if (M.pick) { M.pick.x = M.v.x + (g.x - M.w / 2) / M.v.k; M.pick.y = M.v.y + (g.y - M.h / 2) / M.v.k; pins(); pick(); return; }
  if (g.pin) {
    const cl = M.clusters[+g.pin.dataset.ci]; if (!cl) return; if (cl.items.length === 1) return openCity(cl.items[0].key);
    const xs = cl.items.map(c => c.x), ys = cl.items.map(c => c.y), to = fitBox([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], 80);
    if (to.k > M.v.k * 1.3) { hidePanel(); animTo(to); } else openPanel({ type: 'multi', keys: cl.items.map(c => c.key) }); return;
  }
  const now = Date.now(); if (M.lastTap && now - M.lastTap.t < 350 && Math.hypot(g.x - M.lastTap.x, g.y - M.lastTap.y) < 40) { M.lastTap = null; zoomAt(g.x, g.y, 2.2, true); return; }
  M.lastTap = { t: now, x: g.x, y: g.y }; if (M.panel) hidePanel();
}
function measure() {
  const r = $('#mapBox').getBoundingClientRect(); M.w = Math.max(1, r.width); M.h = Math.max(1, r.height); M.ox = r.left; M.oy = r.top;
  M.dpr = Math.min(2, devicePixelRatio || 1); M.cv = $('#mapCv'); M.cv.width = Math.round(M.w * M.dpr); M.cv.height = Math.round(M.h * M.dpr); M.ctx = M.cv.getContext('2d');
}
function viewFor(mode) {
  if (mode === 'at') return fitBox(austria().border.bb, 18);
  if (mode === 'world') return fitBox([-170, mY(76), 180, mY(-56)], 4);
  const code = mode.slice(2), g = geo().byCode.get(code); let b = g ? g.box.slice() : null;
  M.cities.filter(c => c.code === code).forEach(c => { b = b ? [Math.min(b[0], c.x), Math.min(b[1], c.y), Math.max(b[2], c.x), Math.max(b[3], c.y)] : [c.x, c.y, c.x, c.y]; });
  if (!b) return M.v; if (b[2] - b[0] < .3) { const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2; b = [x - 1, y - 1, x + 1, y + 1]; } return fitBox(b, 30);
}
// p: {id, name} setzt den Ort eines Kinos, sonst normale Ansicht
export function open(p) {
  try { geo(); } catch (e) { say(t('mapFail'), { err: true }); return; }
  M.open = true; M.C = palette(); M.pick = p || null; M.panel = null; M.lastTap = null; M.v = null; show('mapWrap', true);
  refresh(); if (!p) M.mode = M.cities.length && !M.cities.some(c => c.code === 'AT') ? 'world' : 'at'; else M.mode = ''; nav(); measure();
  let to = viewFor(M.mode === 'world' ? 'world' : 'at');
  if (p) {
    const v = byId(D.venues, p.id); let pt = null;
    if (num(v.lat) && num(v.lon)) { pt = [v.lon, mY(v.lat)]; [p.x, p.y] = pt; } else { const c = findCity(v.city, v.country); if (c) pt = [c.lon, mY(c.lat)]; else if (geo().byCode.has(v.country)) to = fitBox(geo().byCode.get(v.country).box, 30); }
    if (pt) to = clamp({ x: pt[0], y: pt[1], k: M.w / .6 });
  }
  M.v = to; settle(); pick();
}
export function close() { const p = M.pick; M.open = false; cancelAnimationFrame(M.anim); clearTimeout(M.ct); M.ptr.clear(); M.g0 = M.p0 = M.pick = M.panel = null; show('mapWrap', false); if (p && p.done) p.done(null); }

export const acts = {
  openmap: () => open(), mapclose: close,
  mapmode: v => { M.mode = v; hidePanel(); nav(); animTo(viewFor(v)); },
  mapin: () => zoomAt(M.w / 2, M.h / 2, 2, true), mapout: () => zoomAt(M.w / 2, M.h / 2, .5, true),
  mapcity: openCity, mapvenue: id => openPanel({ type: 'venue', id }), mappanelclose: hidePanel,
  pickok: () => { const p = M.pick; if (!p || p.x == null) return; const r = n => Math.round(n * 1e5) / 1e5, pos = { lat: r(mLat(p.y)), lon: r(p.x) }, done = p.done; p.done = null; close(); done(pos); },
};
export function init() {
  const box = $('#mapBox'), pos = e => ({ x: e.clientX - M.ox, y: e.clientY - M.oy });
  box.addEventListener('pointerdown', e => {
    if (!M.open || e.target.closest('.mapui')) return; if (M.anim) { cancelAnimationFrame(M.anim); M.anim = 0; } clearTimeout(M.ct);
    if (e.isPrimary) { M.ptr.clear(); M.p0 = M.g0 = null; } if (M.ptr.size >= 2) return;
    try { box.setPointerCapture(e.pointerId); } catch (x) { /* egal */ }
    const p = pos(e); M.ptr.set(e.pointerId, p);
    if (M.ptr.size === 1) M.g0 = { t: Date.now(), ...p, v: { ...M.v }, moved: false, pin: e.target.closest('.pin:not(.ghost)') };
    else { const [a, b] = [...M.ptr.values()]; M.p0 = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, v: { ...M.v } }; if (M.g0) M.g0.moved = true; }
  });
  box.addEventListener('pointermove', e => {
    if (!M.ptr.has(e.pointerId)) return; const p = pos(e); M.ptr.set(e.pointerId, p);
    if (M.ptr.size >= 2 && M.p0) {
      const [a, b] = [...M.ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, v = M.p0.v, k = lim(kMin(), v.k * d / M.p0.d, kMax()), wx = v.x + (M.p0.mx - M.w / 2) / v.k, wy = v.y + (M.p0.my - M.h / 2) / v.k;
      M.v = clamp({ x: wx - (mx - M.w / 2) / k, y: wy - (my - M.h / 2) / k, k }); frame();
    } else if (M.g0) {
      const dx = p.x - M.g0.x, dy = p.y - M.g0.y, v = M.g0.v; if (Math.hypot(dx, dy) > 7) M.g0.moved = true;
      if (M.g0.moved) { M.v = clamp({ x: v.x - dx / v.k, y: v.y - dy / v.k, k: v.k }); frame(); }
    }
  });
  // Derselbe Fingertipp darf nicht noch die Tafel treffen, die er gerade geöffnet hat
  let ghost = null;
  $('#mapWrap').addEventListener('click', e => {
    const g = ghost; ghost = null;
    if (g && Date.now() - g.t < 400 && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 12) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  const up = e => {
    if (!M.ptr.delete(e.pointerId)) return;
    if (M.ptr.size === 1) { const p = [...M.ptr.values()][0]; M.p0 = null; M.g0 = { t: 0, ...p, v: { ...M.v }, moved: true, pin: null }; return; }
    const g = M.g0; M.p0 = M.g0 = null; clearTimeout(M.ct); M.ct = setTimeout(settle, 140);
    if (g && !g.moved && e.type === 'pointerup' && Date.now() - g.t < 450) { ghost = { t: Date.now(), x: e.clientX, y: e.clientY }; tap(g); }
  };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => box.addEventListener(n, up));
  box.addEventListener('touchmove', e => { if (M.open && !e.target.closest('.mappanel')) e.preventDefault(); }, { passive: false });
  box.addEventListener('wheel', e => { if (!M.open || e.target.closest('.mappanel')) return; e.preventDefault(); const p = pos(e); zoomAt(p.x, p.y, Math.exp(-e.deltaY * .0018), false); }, { passive: false });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { M.ptr.clear(); M.p0 = M.g0 = null; } });
  if (window.ResizeObserver) new ResizeObserver(() => { if (M.open && M.v) { measure(); settle(); } }).observe(box);
}
