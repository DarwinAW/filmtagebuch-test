import { $, esc, today, palette } from './util.js';
import { t, lang, fmtNum } from './i18n.js';
import * as store from './store.js';
import { statsOf, period, years, nthMap, tags, live, dayOf } from './model.js';
import { countryName } from './countries.js';
import { chips, paint, dialog, shareFile, say } from './ui.js';
import * as map from './map.js';

const D = store.data, S = { y: null, m: 0 };
export const current = () => period(D, S.y || today().slice(0, 4), S.m);

const bars = (vals, labels, hi) => { const max = Math.max(1, ...vals); return `<div class="bars">${vals.map((v, i) => `<div class="${i === hi ? 'hi' : ''}"><em>${v ? fmtNum(v) : ''}</em><i data-css="height:${Math.round(v / max * 100)}%"></i><span>${esc(labels[i])}</span></div>`).join('')}</div>`; };
const li = (a, b) => `<li><span>${a}</span>${b}</li>`;
const top = list => `<ul class="toplist">${list.map(([n, c]) => li(esc(n), `<b>${c}×</b>`)).join('')}</ul>`;
// Die ersten fünf, der Rest klappt auf
const folded = list => list.length <= 6 ? top(list) : `<div class="fold">${top(list)}<button type="button" class="unfold" data-act="unfold" data-v="${list.length}" aria-expanded="false">${esc(t('showAll', list.length))}</button></div>`;
const card = (key, body) => `<section class="card"><h4>${esc(t(key))}</h4>${body}</section>`;
const monthYear = m => t('months')[+m.slice(5) - 1] + ' ' + m.slice(0, 4);

export function render() {
  const now = today().slice(0, 4), ys = years(D, now); if (S.y !== 'all' && !ys.includes(S.y)) { S.y = now; S.m = 0; }
  const P = current(), st = statsOf(D, P.arr);
  const keep = [...document.querySelectorAll('#revCtl .chips')].map(c => c.scrollLeft);
  $('#revCtl').innerHTML = chips('ryear', [['all', t('allYears')], ...ys.map(y => [y, y])], S.y) + (S.y === 'all' ? '' : chips('rmonth', [['0', t('wholeYear')], ...t('monthsShort').map((m, i) => [String(i + 1), m])], String(S.m)));
  document.querySelectorAll('#revCtl .chips').forEach((c, i) => { c.scrollLeft = keep[i] || 0; });
  let h = `<section class="card hero"><h4>${esc(P.label)}</h4><div class="num">${fmtNum(st.total)}<span>${esc(t('filmWord', st.total))}</span></div>
    <div class="trio"><div><b>${fmtNum(st.neu)}</b><small>${esc(t('isNew'))}</small></div><div><b>${fmtNum(st.rep)}</b><small>${esc(t('repeated'))}</small></div><div><b>${fmtNum(st.kino)}</b><small>${esc(t('inCinema'))}</small></div></div></section>`;
  $('#share').hidden = !st.total;
  if (!st.total) { paint($('#revBody'), h + `<p class="empty">${esc(t('emptyPeriod'))}</p>`); return; }
  if (P.kind === 'year') { const hi = st.byMonth.indexOf(Math.max(...st.byMonth)); h += card('perMonth', bars(st.byMonth, t('months').map(m => m[0]), hi) + `<p class="muted">${esc(t('bestMonth'))}: ${esc(t('months')[hi])} (${st.byMonth[hi]})</p>`); }
  if (P.kind === 'month') { const nth = nthMap(D); h += card('theFilms', `<ul class="toplist">${P.arr.map(e => li(esc(e.title), `<em>${esc(tags(e, nth).join(', '))}</em>`)).join('')}</ul>`); }
  if (P.kind === 'all') h += card('bestMonth', `<p>${esc(t('monthWith', monthYear(st.best[0]), st.best[1]))}</p>`);
  h += card('mostSeen', st.top.length ? top(st.top.slice(0, 6).map(o => [o.title, o.n])) : `<p class="muted">${esc(t('noRepeat'))}</p>`);
  if (st.kino) {
    if (st.venues.length) h += card('favVenues', folded(st.venues));
    // Karte und Länder gehören zusammen: beide zeigen, wo die Besuche waren
    h += card('map', map.previewHtml(P.arr) + `<div class="lands">${st.geo.map(g => `<details><summary><span>${esc(countryName(g.code))}</span><b>${g.n}×</b></summary><ul class="toplist">${g.cities.map(c => li(esc(c.city) + (c.notes.length ? `<small>${esc(t('incl', c.notes.join(', ')))}</small>` : ''), `<b>${c.n}×</b>`)).join('')}</ul></details>`).join('')}</div>`
      + (st.noPlace ? `<p class="muted">${esc(t('noPlaceN', st.noPlace))}</p>` : ''));
    h += card('company', (st.people.length ? folded(st.people) : `<p class="muted">${esc(t('noCompany'))}</p>`) + `<p class="muted">${esc(t('aloneOf', st.alone, st.kino))}</p>`);
  }
  if (st.wdKnown) { const hi = st.wd.indexOf(Math.max(...st.wd)); h += card('weekdays', bars(st.wd, t('weekdaysShort'), hi) + `<p class="muted">${esc(t('wdNote', st.wdKnown, st.total))}</p>`); }
  if (P.kind !== 'month') {
    const all = live(D), yc = ys.slice().reverse().map(y => { const a = all.filter(e => e.date.startsWith(y)); return { y, n: a.length, neu: a.filter(e => e.isNew).length, kino: a.filter(e => e.cinema).length }; });
    if (yc.length > 1) h += card('compare', bars(yc.map(x => x.n), yc.map(x => x.y), P.kind === 'year' ? yc.findIndex(x => x.y === S.y) : -1) + `<ul class="toplist">${yc.reverse().map(x => li(x.y, `<em>${esc(t('yearLine', x.n, x.neu, x.kino))}</em>`)).join('')}</ul>`);
  }
  h += `<button type="button" class="btn primary block" data-act="poster">${esc(t('shareImage'))}</button>`;
  paint($('#revBody'), h);
}

/* ---------- Bild im Filmplakat-Stil ---------- */
export async function posterCanvas() {
  const P = current(), st = statsOf(D, P.arr), nth = nthMap(D);
  try { await Promise.all(['120px "Abril Fatface"', '600 36px Oswald', '500 36px Oswald'].map(f => document.fonts.load(f, P.label + 'ÄÖÜäöüß×'))); } catch (e) { /* Ersatzschrift */ }
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const SERIF = '"Abril Fatface", Georgia, serif', SANS = 'Oswald, "Arial Narrow", sans-serif', C = palette(), INK = C.ink, RED = C.main, PAPER = C.bg, MUTED = C.muted;
  const text = (s, px, py, font, color) => { x.font = font; x.fillStyle = color; x.fillText(s, px, py); };
  const fit = (s, size, font, max) => { while (size > 18) { x.font = font(size); if (x.measureText(s).width <= max) break; size -= 4; } return font(size); };
  const clip = (s, max) => { if (x.measureText(s).width <= max) return s; while (s.length > 1 && x.measureText(s + '…').width > max) s = s.slice(0, -1); return s.trimEnd() + '…'; };
  x.fillStyle = PAPER; x.fillRect(0, 0, W, H); x.fillStyle = RED; x.fillRect(40, 40, W - 80, 280);
  x.strokeStyle = INK; x.lineWidth = 6; x.strokeRect(40, 40, W - 80, H - 80); x.lineWidth = 2; x.strokeRect(56, 56, W - 112, H - 112);
  x.textAlign = 'center';
  text(t('presents'), W / 2, 122, `600 30px ${SANS}`, C.bright);
  text(P.label, W / 2, 262, fit(P.label, 124, s => `${s}px ${SERIF}`, W - 200), PAPER);
  text(fmtNum(st.total), W / 2, 580, `300px ${SERIF}`, RED);
  text(t('filmWord', st.total).toLocaleUpperCase(lang()), W / 2, 646, `500 42px ${SANS}`, INK);
  [[st.neu, 'isNew'], [st.rep, 'repeated'], [st.kino, 'inCinema']].forEach(([v, k], i) => { const cx = W / 2 + (i - 1) * 300; text(fmtNum(v), cx, 774, `84px ${SERIF}`, INK); text(t(k), cx, 818, `500 30px ${SANS}`, RED); });
  x.beginPath(); x.moveTo(140, 868); x.lineTo(W - 140, 868); x.stroke();
  let head, items;
  if (P.kind === 'month') { head = 'seenCap'; items = P.arr.map(e => { const n = nth.get(e.id); return [e.title, e.isNew ? t('isNew') : n > 1 ? t('nth', n) : e.cinema ? t('cinema') : '']; }); }
  else if (st.top.length) { head = 'mostSeen'; items = st.top.map(o => [o.title, o.n + '×']); }
  else { head = 'lastCap'; items = P.arr.slice().reverse().map(e => [e.title, '']); }
  text(t(head), W / 2, 934, `46px ${SERIF}`, RED);
  items.slice(0, 5).forEach(([a, b], i) => {
    const y = 996 + i * 50; x.font = `500 34px ${SANS}`; const suf = b ? '  ' + b : '', sw = b ? x.measureText(suf).width : 0, s = clip(a, 760 - sw), w = x.measureText(s).width, sx = W / 2 - (w + sw) / 2;
    x.textAlign = 'left'; x.fillStyle = INK; x.fillText(s, sx, y); if (b) { x.fillStyle = RED; x.fillText(suf, sx + w, y); } x.textAlign = 'center';
  });
  if (items.length > 5) text(t('andMore', items.length - 5), W / 2, 1240, `500 28px ${SANS}`, MUTED);
  const bill = [];
  if (st.venues.length) bill.push(t('favVenue') + ': ' + st.venues[0][0]);
  if (st.people.length) bill.push(t('mostlyWith') + ': ' + st.people[0][0]);
  if (P.kind === 'year') bill.push(t('bestMonth') + ': ' + t('months')[st.byMonth.indexOf(Math.max(...st.byMonth))]);
  if (P.kind === 'all' && st.best) bill.push(t('bestMonth') + ': ' + monthYear(st.best[0]));
  const line = bill.join('   ') || 'Filmtagebuch', f = fit(line, 25, s => `500 ${s}px ${SANS}`, W - 160);
  x.font = f; text(clip(line, W - 160), W / 2, 1282, f, MUTED);
  return { c, label: P.label };
}
async function poster() {
  const { c, label } = await posterCanvas(), blob = await new Promise(r => c.toBlob(r, 'image/png')), url = URL.createObjectURL(blob);
  dialog({ title: t('posterTitle'), main: t('share'), html: `<img class="poster" src="${url}" alt="${esc(label)}"><p class="muted small">${esc(t('posterHint'))}</p>`,
    closed: () => URL.revokeObjectURL(url),
    go: async () => { const r = await shareFile(blob, `filmtagebuch-${label.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.png`, 'Filmtagebuch'); if (r === 'saved') say(t('imageSaved')); } });
}
export const acts = {
  ryear: v => { S.y = v; if (v === 'all') S.m = 0; render(); }, rmonth: v => { S.m = +v; render(); }, poster,
  unfold: (n, b) => { const open = b.parentElement.classList.toggle('all'); b.setAttribute('aria-expanded', open); b.textContent = t(open ? 'showLess' : 'showAll', n); if (!open) b.closest('.card').scrollIntoView({ block: 'nearest' }); },
};
