import { $, esc, norm, clean, today, validDate, uid } from './util.js';
import { t, fmtDate, withText } from './i18n.js';
import { countryName, countryOptions, deviceCountry } from './countries.js';
import * as store from './store.js';
import { titleIndex, rank, seqFor } from './model.js';
import { placed } from './cities.js';
import { layers, show, errText } from './ui.js';

let F = null, busy = false, hooks = {}, titles = new Map(), order = { venues: [], people: [] };
const KINDS = { venue: 'venues', person: 'people' };

export const isOpen = () => !!F;

const allOf = kind => order[KINDS[kind]].concat(kind === 'venue' ? F.newVenues : F.newPeople);
const byId = (kind, id) => allOf(kind).find(x => x.id === id) || store.data[KINDS[kind]].find(x => x.id === id);
const isOn = (kind, id) => kind === 'venue' ? F.venueId === id : F.personIds.includes(id);
function toggle(kind, id) {
  if (kind === 'venue') F.venueId = F.venueId === id ? null : id;
  else F.personIds = isOn(kind, id) ? F.personIds.filter(x => x !== id) : F.personIds.concat(id);
}

/* ---------- Entwurf ---------- */
const content = f => JSON.stringify([f.title, f.isNew, f.date, f.cinema, f.venueId, f.personIds, f.picker]);
const isEmpty = () => content(F) === F.start;       // nichts eingetragen bzw. nichts geändert
function touch() {
  if (!F || busy) return;
  if (isEmpty()) { store.clearDraft(); return; }
  store.saveDraft(F).then(ok => { if (!ok && F) msg($('#fMsg'), t('errDraft')); });
}
function msg(el, text) { el.textContent = text || ''; el.hidden = !text; }

/* ---------- Öffnen und schließen ---------- */
export function open(draft) {
  if (F) return;
  const d = today();
  F = draft || { id: uid(), base: null, title: '', date: d, isNew: null, known: false, cinema: false, venueId: null, personIds: [], newVenues: [], newPeople: [], picker: null };
  if (!draft) F.start = content(F);
  busy = false;
  titles = titleIndex(store.data, F.id);
  order = { venues: rank(store.data, 'venues'), people: rank(store.data, 'people') };
  $('#fHead').textContent = t(F.base ? 'editFilm' : 'fTitle');
  $('#fTitle').value = F.title; $('#fDelete').hidden = !F.base; renderDate();
  $('#fSave').disabled = false; $('#fSave').textContent = t('save');
  msg($('#fMsg'), '');
  buildChips('venue'); buildChips('person');
  renderTitle(); renderCinema();
  show('sheet', true); $('#sheetScroll').scrollTop = 0;
  if (hooks.opened) hooks.opened();
  if (F.picker) showPicker();
  else if (!draft) $('#fTitle').focus();
}
export function edit(e) {
  if (F || !e) return;
  const f = { id: e.id, base: e.updatedAt, title: e.title, date: e.date, isNew: e.isNew, known: true, cinema: e.cinema, venueId: e.venueId, personIds: e.personIds.slice(), newVenues: [], newPeople: [], picker: null };
  f.start = content(f); open(f);
}
function close() {
  F = null; busy = false;
  if (document.activeElement) document.activeElement.blur();
  $('#picker').hidden = true; $('#sheet').hidden = true; layers();
}
// Alte Einträge haben nur Monat und Jahr. Der Tag lässt sich ergänzen.
function renderDate() {
  const month = F.date.length === 7, i = $('#fDate');
  i.type = month ? 'month' : 'date'; i.value = F.date; $('#fDay').hidden = !month; $('#fDateHint').hidden = month;
}

/* ---------- Anzeige ---------- */
function renderTitle() {
  const q = norm(F.title);
  const hits = q ? [...titles].filter(([k, o]) => k.includes(q) && !(k === q && o.title === F.title.trim()))
    .sort((a, b) => b[0].startsWith(q) - a[0].startsWith(q) || b[1].n - a[1].n).slice(0, 5) : [];
  $('#fSug').innerHTML = hits.map(([, o]) => `<button type="button" data-title="${esc(o.title)}"><span>${esc(o.title)}</span><small>${esc(t('timesSeen', o.n))}</small></button>`).join('');
  $('#fSug').scrollLeft = 0;
  renderNew();
}
function renderNew() {
  const known = titles.get(norm(F.title));
  $('#fYes').setAttribute('aria-pressed', F.isNew === true);
  $('#fNo').setAttribute('aria-pressed', F.isNew === false);
  $('#sheet .yn').classList.toggle('ask', F.isNew === null && !!F.title.trim());
  $('#fNewHint').textContent = known ? t('fNewKnown', fmtDate(known.last.date)) : '';
}
function buildChips(kind) {
  $(kind === 'venue' ? '#fVenues' : '#fPeople').innerHTML = order[KINDS[kind]].slice(0, 4)
    .map(x => `<button type="button" class="chip" data-id="${esc(x.id)}">${esc(x.name)}</button>`).join('');
}
function renderCinema() {
  $('#fCinema').setAttribute('aria-checked', F.cinema);
  $('#fCinemaBox').hidden = !F.cinema;
  for (const kind of ['venue', 'person']) {
    const v = kind === 'venue', top = order[KINDS[kind]].slice(0, 4).map(x => x.id);
    for (const b of $(v ? '#fVenues' : '#fPeople').children) b.setAttribute('aria-pressed', isOn(kind, b.dataset.id));
    const others = (v ? [F.venueId] : F.personIds).filter(id => id && !top.includes(id)).map(id => byId(kind, id)).filter(Boolean).map(x => x.name);
    const more = $(v ? '#fMoreVenues' : '#fMorePeople');
    more.textContent = others.length ? '✓ ' + others.join(', ') : t(v ? 'moreVenues' : 'morePeople');
    more.classList.toggle('on', !!others.length);
  }
  $('#fWith').textContent = withText(F.personIds.map(id => byId('person', id)).filter(Boolean).map(p => p.name));
}

/* ---------- Auswahl „Mehr“ ---------- */
function showPicker() {
  const p = F.picker, v = p.kind === 'venue', form = !!p.form;
  $('#pHead').textContent = t(form ? 'newVenue' : v ? 'pickVenue' : 'pickPeople');
  $('#pDone').textContent = t(form ? 'apply' : 'done');
  $('#pListView').hidden = form; $('#pForm').hidden = !form;
  msg($('#pMsg'), '');
  if (form) {
    $('#pCountry').innerHTML = `<option value="">${esc(t('choose'))}</option>` + countryOptions().map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('');
    $('#pName').value = p.form.name; $('#pCity').value = p.form.city; $('#pCountry').value = p.form.country;
  } else {
    $('#pQ').placeholder = t(v ? 'searchVenue' : 'searchPerson'); $('#pQ').value = p.q;
    renderList();
  }
  $('#pickScroll').scrollTop = 0;
  show('picker', true);
}
function hidePicker() {
  F.picker = null;
  show('picker', false);
  renderCinema(); touch();
}
const matches = () => { const q = norm(F.picker.q); return allOf(F.picker.kind).filter(x => norm(x.name + ' ' + (x.city || '')).includes(q)); };
const exact = (kind, name) => allOf(kind).find(x => norm(x.name) === norm(name));
function renderList() {
  const { kind, q } = F.picker, v = kind === 'venue', name = clean(q), hits = matches();
  const add = norm(name) && !exact(kind, name) ? `<button type="button" class="opt add" data-add="1">${esc(t('addNew', name))}</button>` : '';
  const rows = hits.map(x => `<button type="button" class="opt" data-id="${esc(x.id)}" aria-pressed="${isOn(kind, x.id)}"><span>${esc(x.name)}${v ? `<small>${esc([x.city, countryName(x.country)].filter(Boolean).join(', '))}</small>` : ''}</span><i aria-hidden="true"></i></button>`).join('');
  $('#pList').innerHTML = add + (rows || `<p class="empty">${esc(t(norm(q) ? 'noMatch' : v ? 'noVenues' : 'noPeople'))}</p>`);
}
function addPerson() {
  const name = clean(F.picker.q); if (!norm(name)) return;
  const hidden = store.data.people.find(x => !x.active && norm(x.name) === norm(name));       // früher entfernt: wieder aufnehmen
  const p = exact('person', name) || { id: uid(), linkedUserId: null, ...hidden, name, active: true };
  if (!allOf('person').includes(p)) F.newPeople.push(p);
  if (!isOn('person', p.id)) toggle('person', p.id);
  F.picker.q = ''; $('#pQ').value = '';
}
function usualCountry() {
  const v = order.venues[0];
  return (v && v.country) || deviceCountry();
}
function applyVenue() {
  const f = F.picker.form, name = clean(f.name), typed = clean(f.city);
  if (!norm(name)) return msg($('#pMsg'), t('errVenueName'));
  if (!norm(typed)) return msg($('#pMsg'), t('errCity'));
  if (!f.country) return msg($('#pMsg'), t('errCountry'));
  const same = allOf('venue').find(x => x.city && norm(x.city) === norm(typed));       // „wien“ → „Wien“
  const city = same ? same.city : typed;
  let v = allOf('venue').find(x => norm(x.name) === norm(name) && norm(x.city) === norm(city));
  if (!v) {
    const hidden = store.data.venues.find(x => !x.active && norm(x.name) === norm(name) && norm(x.city) === norm(city));
    v = placed({ id: uid(), note: '', ...hidden, name, city, country: f.country, active: true }, hidden); F.newVenues.push(v);
  }
  F.venueId = v.id;
  hidePicker();
}

/* ---------- Speichern ---------- */
async function save() {
  if (!F || busy) return;
  const stop = text => { msg($('#fMsg'), text); $('#sheetScroll').scrollTop = 0; };
  let title = clean(F.title);
  if (!title) return stop(t('errTitle'));
  if (F.isNew === null) return stop(t('errNew'));
  if (!(F.date.length === 7 ? validDate(F.date + '-01') : validDate(F.date))) return stop(t('errDate'));
  const known = titles.get(norm(title)); if (known && norm(title)) title = known.title;
  const cinema = F.cinema, venueId = cinema ? F.venueId : null, personIds = cinema ? F.personIds.slice() : [];
  const old = F.base ? store.data.entries.find(e => e.id === F.id) : null, now = new Date().toISOString();
  const entry = { id: F.id, title, date: F.date, seq: old && old.date === F.date ? old.seq : seqFor(store.data, F.date, F.id), isNew: F.isNew, cinema, venueId, personIds, createdAt: old ? old.createdAt : now, updatedAt: now, deletedAt: null };
  await write({ entries: [entry], venues: F.newVenues.filter(v => v.id === venueId), people: F.newPeople.filter(p => personIds.includes(p.id)) }, undo => hooks.saved(entry, !old, undo));
}
async function remove() {
  const old = store.data.entries.find(e => e.id === F.id);
  if (old) await write({ entries: [{ ...old, deletedAt: new Date().toISOString() }] }, undo => hooks.deleted(old, undo));
}
async function write(change, done) {
  const b = $('#fSave'); msg($('#fMsg'), ''); busy = true; b.disabled = true; b.textContent = t('saving');
  let undo;
  try { undo = await store.commit(change, true); }
  catch (e) {
    busy = false; b.disabled = false; b.textContent = t('save');
    msg($('#fMsg'), errText(e)); touch(); return;
  }
  close(); done(undo);
}

/* ---------- Bedienung: jeder Knopf wird genau einmal verbunden ---------- */
export function init(h) {
  hooks = h;
  const on = (sel, ev, fn) => $(sel).addEventListener(ev, e => { if (F && !busy) fn(e); });

  on('#fTitle', 'input', e => {
    F.title = e.target.value;
    const known = titles.has(norm(F.title)) && !!norm(F.title);
    if (!F.base) {
      if (known && !F.known) F.isNew = false;
      else if (!known && F.known) F.isNew = null;
      if (!F.title.trim()) F.isNew = null;
    }
    F.known = known;
    msg($('#fMsg'), ''); renderTitle(); touch();
  });
  on('#fTitle', 'keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.target.blur(); } });
  on('#fSug', 'click', e => {
    const b = e.target.closest('[data-title]'); if (!b) return;
    F.title = b.dataset.title; F.known = true; if (!F.base) F.isNew = false;
    $('#fTitle').value = F.title; $('#fTitle').blur();
    msg($('#fMsg'), ''); renderTitle(); touch();
  });
  const answer = v => () => { F.isNew = v; msg($('#fMsg'), ''); renderNew(); touch(); };
  on('#fYes', 'click', answer(true)); on('#fNo', 'click', answer(false));
  const date = e => { F.date = e.target.value; msg($('#fMsg'), ''); touch(); };
  on('#fDate', 'input', date); on('#fDate', 'change', date);
  on('#fCinema', 'click', () => { F.cinema = !F.cinema; renderCinema(); touch(); });
  for (const [sel, kind] of [['#fVenues', 'venue'], ['#fPeople', 'person']])
    on(sel, 'click', e => { const b = e.target.closest('[data-id]'); if (b) { toggle(kind, b.dataset.id); renderCinema(); touch(); } });
  for (const [sel, kind] of [['#fMoreVenues', 'venue'], ['#fMorePeople', 'person']])
    on(sel, 'click', () => { F.picker = { kind, q: '', form: null }; showPicker(); touch(); });
  on('#fCancel', 'click', () => { store.clearDraft(); close(); });
  $('#fSave').addEventListener('click', save);
  on('#fDelete', 'click', remove);
  on('#fDay', 'click', () => { F.date += '-01'; renderDate(); msg($('#fMsg'), ''); touch(); });

  on('#pQ', 'input', e => { F.picker.q = e.target.value; renderList(); touch(); });
  on('#pQ', 'keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.target.blur(); } });
  on('#pList', 'click', e => {
    const p = F.picker, b = e.target.closest('button'); if (!b) return;
    if (b.dataset.add && p.kind === 'venue') { p.form = { name: clean(p.q), city: '', country: usualCountry() }; showPicker(); $('#pCity').focus(); touch(); }
    else if (b.dataset.add) { addPerson(); renderList(); touch(); }
    else if (p.kind === 'venue') { F.venueId = b.dataset.id; hidePicker(); }
    else { toggle('person', b.dataset.id); b.setAttribute('aria-pressed', isOn('person', b.dataset.id)); touch(); }
  });
  for (const [sel, key] of [['#pName', 'name'], ['#pCity', 'city'], ['#pCountry', 'country']])
    on(sel, 'input', e => { F.picker.form[key] = e.target.value; msg($('#pMsg'), ''); touch(); });
  on('#pBack', 'click', () => { if (F.picker.form) { F.picker.form = null; showPicker(); touch(); } else hidePicker(); });
  on('#pDone', 'click', () => {
    if (F.picker.form) return applyVenue();
    if (F.picker.kind === 'person' && norm(F.picker.q) && !matches().length) addPerson();   // getippter Name geht nicht verloren
    hidePicker();
  });

  // Vor dem Wechsel in eine andere App den Stand noch einmal sichern
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') touch(); });
  addEventListener('pagehide', touch);
}

// iPhone: Blatt auf den sichtbaren Bereich über der Tastatur begrenzen (Android macht das selbst)
export function followKeyboard() {
  const v = window.visualViewport; if (!v) return;
  const fit = () => {
    if (v.scale > 1.01) return;
    const s = document.documentElement.style, covered = innerHeight - v.height > 1 || v.offsetTop > 1;
    if (covered) { s.setProperty('--vh', v.height + 'px'); s.setProperty('--vt', v.offsetTop + 'px'); }
    else { s.removeProperty('--vh'); s.removeProperty('--vt'); }
  };
  v.addEventListener('resize', fit); v.addEventListener('scroll', fit);
}
