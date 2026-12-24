import { $, esc, today, norm } from './util.js';
import { t, fmtDate, fmtNum, withText } from './i18n.js';
import * as store from './store.js';
import { LIST_NAMES, live, years, nthMap, filterList, byMonth, dayOf, tags, ticketLine, search, agoText, venueOf, namesOf } from './model.js';
import { seg, chips, paint } from './ui.js';

const S = { mode: 'all', year: null, open: false, q: '', cinema: false, fresh: false };
const D = store.data;

export function render() {
  const now = today().slice(0, 4), ys = years(D, now); if (!ys.includes(S.year)) S.year = now;
  const q = norm(S.q);
  $('#searchBar').hidden = !S.open; $('#lens').setAttribute('aria-expanded', S.open);
  $('#listCtl').innerHTML = q
    ? `<div class="chips"><button type="button" class="pill" aria-pressed="${S.cinema}" data-act="fCin">${esc(t('onlyCinema'))}</button><button type="button" class="pill" aria-pressed="${S.fresh}" data-act="fNew">${esc(t('onlyNew'))}</button></div>`
    : seg('mode', [['all', t('all')], ['new', t('new')], ['cinema', t('cinema')]], S.mode) + chips('year', ys.map(y => [y, y]), S.year);
  paint($('#listBody'), q ? results() : list());
}
function list() {
  const nth = nthMap(D), arr = filterList(live(D).filter(e => e.date.startsWith(S.year)), S.mode);
  const g = byMonth(arr);
  const body = [...g.keys()].reverse().map(m => {
    const i = +m.slice(5) - 1, l = g.get(m);
    const rows = l.map(e => {
      if (S.mode === 'cinema') return `<button type="button" class="ticket" data-act="edit" data-v="${esc(e.id)}"><span class="stub"><i>${esc(t('admit'))}</i><b>${dayOf(e) || '–'}</b><small>${esc(t('monthsShort')[i])}</small></span><span class="tbody"><span class="tt">${esc(e.title)}</span><span class="tm">${esc(ticketLine(D, e))}</span></span><i class="seen" aria-hidden="true">${esc(t('stamp'))}</i></button>`;
      const g = S.mode === 'new' ? (e.cinema ? [t('inCinema')] : []) : tags(e, nth);
      return `<button type="button" class="film" data-act="edit" data-v="${esc(e.id)}"><span>${esc(e.title)}${g.length ? ` <em${e.cinema ? ' class="cin"' : ''}>(${esc(g.join(', '))})</em>` : ''}</span></button>`;
    }).join('');
    return `<section class="month"><h3><span>${esc(t('months')[i])}</span><b>${l.length}</b></h3>${rows}</section>`;
  }).join('');
  const n = k => D[k].filter(x => x.active).length;
  const manage = S.mode === 'cinema' ? `<div class="duo"><button type="button" class="btn" data-act="page" data-v="venues">${esc(t('venues'))} <b>${n('venues')}</b></button><button type="button" class="btn" data-act="page" data-v="people">${esc(t('people'))} <b>${n('people')}</b></button></div>` : '';
  return manage + `<h2 class="listhead">${esc(t(LIST_NAMES[S.mode]))} ${S.year} (${fmtNum(arr.length)})</h2>` + (body || `<p class="empty">${esc(t({ all: 'emptyAll', new: 'emptyNew', cinema: 'emptyCinema' }[S.mode], S.year))}</p>`);
}
function results() {
  const nth = nthMap(D), groups = search(D, S.q, S.cinema, S.fresh);
  if (!groups.length) return `<p class="empty">${esc(t(S.cinema || S.fresh ? 'noHitsFilter' : 'noHits', S.q.trim()))}</p>`;
  const cin = e => { const v = venueOf(D, e); return `${t('inCinema')}${v ? ': ' + v.name : ''}, ${withText(namesOf(D, e))}`; };
  const row = (e, main, sub) => `<button type="button" class="sight" data-act="edit" data-v="${esc(e.id)}"><b>${esc(fmtDate(e.date))}</b> ${main}${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
  const tg = e => { const x = tags(e, nth, true); return x.length ? `<em>(${esc(x.join(', '))})</em>` : ''; };
  return groups.map(g => {
    const n = g.all.length, few = g.hits.length !== n ? ` <span class="muted">(${esc(t('fitsFilter', g.hits.length))})</span>` : '';
    let head, info;
    if (g.type === 'date') {
      const d = g.date, m = t('months')[d.m - 1];
      head = d.d && d.y ? t('dateFull', d.d, m, d.y) : d.d ? t('dateShort', d.d, m) : m + (d.y ? ' ' + d.y : '');
      info = `<p><b>${esc(t('nFilms', g.hits.length))}</b>${d.y ? '' : ' ' + esc(t('overAllYears'))}</p>${d.d ? `<p class="muted">${esc(t('dayNote'))}</p>` : ''}`;
    } else if (g.type === 'title') {
      const last = g.all[n - 1], first = g.all.find(e => e.isNew);
      head = g.title;
      info = `${g.similar ? `<p class="muted">${esc(t('similar'))}</p>` : ''}<p><b>${esc(t('seenN', n))}</b>${few}</p><p class="muted">${esc(t('lastSeen', agoText(last.date, today()), fmtDate(last.date)))}</p><p class="muted">${esc(first ? t('firstSeen', fmtDate(first.date)) : t('firstBefore', live(D)[0].date.slice(0, 4)))}</p>`;
    } else {
      head = g.type === 'place' ? t('inPlace', g.title) : g.type === 'person' ? t('withPerson', g.title) : g.title;
      info = `<p><b>${esc(t(g.type === 'venue' ? 'thereN' : 'cinemaN', n))}</b>${few}</p><p class="muted">${esc(t('firstSeen', fmtDate(g.all[0].date)))}</p>`;
    }
    const rows = g.hits.map(e => {
      const title = esc(e.title) + ' ' + tg(e), v = venueOf(D, e);
      if (g.type === 'title') return row(e, tg(e), e.cinema ? cin(e) : '');
      if (g.type === 'date') return row(e, title, e.cinema ? cin(e) : '');
      if (g.type === 'venue') return row(e, title, withText(namesOf(D, e)));
      return row(e, title, `${v ? v.name : t('cinema')}, ${withText(namesOf(D, e))}`);
    }).join('');
    return `<section class="card hit"><h4>${esc(head)}</h4>${info}<div>${rows}</div></section>`;
  }).join('');
}
function shut() { S.open = S.cinema = S.fresh = false; S.q = $('#q').value = ''; $('#q').blur(); render(); }
export function init() {
  $('#q').addEventListener('input', e => { S.q = e.target.value; render(); });
  $('#q').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  $('#qClear').addEventListener('click', shut);
  // Lupe: Suchfeld aufklappen und gleich lostippen, noch einmal tippen schließt es wieder
  $('#lens').addEventListener('click', () => { if (S.open) return shut(); S.open = true; render(); $('#q').focus(); });
}
export const acts = {
  mode: v => { S.mode = v; render(); }, year: v => { S.year = v; render(); },
  fCin: () => { S.cinema = !S.cinema; render(); }, fNew: () => { S.fresh = !S.fresh; render(); },
};
