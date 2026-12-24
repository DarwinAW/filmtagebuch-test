import { $, esc, norm, clean, uid, today } from './util.js';
import { t, lang, fmtNum, fmtDate } from './i18n.js';
import * as store from './store.js';
import { live, years, exportText, rank, byId, mergeData } from './model.js';
import { countryName, countryOptions } from './countries.js';
import { findCity, placed } from './cities.js';
import { seg, chips, options, paint, act, say, dialog, dialogMsg, closeDialog, parkDialog, refreshPage, offerUndo, changed, errText } from './ui.js';
import * as backup from './archive.js';
import * as map from './map.js';
import * as sync from './sync.js';

const D = store.data, S = { mode: 'all', year: null };
let persist = null;
store.persistState(false).then(p => { persist = p; });

const row = (act, v, name, small, o = {}) => `<button type="button" class="vrow${o.big ? ' big-row' : ''}" data-act="${act}" data-v="${esc(v)}">${o.pre || ''}<span>${esc(name)}${small ? `<small${o.miss ? ' class="miss"' : ''}>${esc(small)}</small>` : ''}</span><b>›</b></button>`;
export function render() {
  const p = (k, small, pre) => row('page', k, t(PAGES[k].name), small, { big: true, pre });
  paint($('#moreBody'), `<div class="langrow"><span>${esc(t('language'))}</span>${seg('lang', [['de', 'Deutsch'], ['en', 'English']], lang())}</div>
    <div class="menu">${p('account', syncText())}${p('colors', t('themes')[self.THEME.get()], '<i class="swatch" aria-hidden="true"></i>')}${p('backup', backup.lastText())}${p('export', t('exportHint'))}${p('rename', t('renameHint'))}</div>
    <p class="muted small foot">Filmtagebuch · ${esc(t('version', self.APP_VERSION))}</p>`);
}

/* ---------- Seiten ---------- */
const PAGES = {
  account: { name: 'account', html: () => D.settings.sync ? `<p>${esc(t('signedInAs'))} <b>${esc(D.settings.sync.email)}</b></p><p class="syncstate">${esc(syncText())}</p><button type="button" class="btn primary block" data-act="syncnow">${esc(t('syncNow'))}</button><button type="button" class="btn block" data-act="logout">${esc(t('signOut'))}</button><p class="muted small">${esc(t('syncHint'))}</p>`
    : `<p>${esc(t('accountText'))}</p><label class="lab" for="acMail">${esc(t('email'))}</label><input class="txt" id="acMail" type="email" inputmode="email" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"><label class="lab" for="acPass">${esc(t('password'))}</label><input class="txt" id="acPass" type="password" autocomplete="current-password"><button type="button" class="btn primary block" data-act="login">${esc(t('signIn'))}</button><button type="button" class="btn block" data-act="forgot">${esc(t('forgot'))}</button><p class="muted small">${esc(t('accountHint'))}</p>` },
  colors: { name: 'colors', html: () => `<div class="themes">${self.THEME.LIST.map(id => `<button type="button" class="theme" data-theme="${id}" data-act="theme" data-v="${id}" aria-pressed="${self.THEME.get() === id}"><i aria-hidden="true"></i><span>${esc(t('themes')[id])}</span><b aria-hidden="true"></b></button>`).join('')}</div>` },
  backup: { name: 'backup', html: () => `<p>${esc(backup.lastText())} ${esc(t('nFilmsStored', live(D).length))}</p><button type="button" class="btn primary block" data-act="backup"${D.entries.length ? '' : ' disabled'}>${esc(t('backupNow'))}</button><button type="button" class="btn block" data-act="restore">${esc(t('restore'))}</button>
    <p class="muted small">${esc(t(D.settings.sync ? 'backupHintSync' : 'backupHint'))}</p><p class="muted small">${esc(t(persist === true ? 'persistYes' : persist === false ? 'persistNo' : 'persistUnknown'))}</p>` },
  export: { name: 'textExport', html: () => {
    const now = today().slice(0, 4), ys = years(D, now); if (!ys.includes(S.year)) S.year = now;
    return seg('exmode', [['all', t('all')], ['new', t('new')], ['cinema', t('cinema')]], S.mode) + chips('exyear', ys.map(y => [y, y]), S.year) + `<textarea class="txt area" id="exText" readonly aria-label="${esc(t('textExport'))}">${esc(exportText(D, S.mode, S.year))}</textarea><button type="button" class="btn primary block" data-act="copy">${esc(t('copy'))}</button>`;
  } },
  rename: { name: 'rename', html: () => {
    const titles = [...new Set(live(D).map(e => e.title))].sort((a, b) => a.localeCompare(b, lang()));
    return `<p class="muted">${esc(t('renameHint'))}</p><label class="lab" for="rnFrom">${esc(t('oldTitle'))}</label><input class="txt" id="rnFrom" list="rnList" autocomplete="off"><datalist id="rnList">${titles.map(x => `<option value="${esc(x)}">`).join('')}</datalist><label class="lab" for="rnTo">${esc(t('newTitle'))}</label><input class="txt" id="rnTo" autocomplete="off"><button type="button" class="btn primary block" data-act="rename">${esc(t('renameDo'))}</button>`;
  } },
  venues: { name: 'venues', html: () => list('venue', 'addVenue', rank(D, 'venues').map(x => { const p = [x.city, countryName(x.country)].filter(Boolean).join(', '); return row('venue', x.id, x.name, (p || t('placeMissing')) + (x.note ? ` (${x.note})` : '') + (x.lat == null ? ' · ' + t('noPin') : ''), { miss: x.lat == null }); })) },
  people: { name: 'people', html: () => list('person', 'addPerson', rank(D, 'people').map(x => row('person', x.id, x.name))) },
};
// „Hinzufügen“ steht oben, damit man bei langen Listen nicht ans Ende muss
const list = (act, add, rows) => `<button type="button" class="btn block first" data-act="${act}" data-v="">+ ${esc(t(add))}</button>${rows.join('') || `<p class="empty">${esc(t('noneYet'))}</p>`}`;
export const page = k => dialog({ name: PAGES[k].name, title: t(PAGES[k].name), html: PAGES[k].html });

/* ---------- Kino und Person bearbeiten ---------- */
function removable(kind, id) { return id ? `<button type="button" class="btn danger block" data-act="remove" data-v="${kind}:${esc(id)}">${esc(t('removeFromList'))}</button><p class="muted small">${esc(t(kind === 'venues' ? 'removeHintV' : 'removeHintP'))}</p>` : ''; }
function venue(id, given) {
  const o = id ? byId(D.venues, id) : null, x = given || o || { name: '', city: '', country: '', note: '' };
  const last = rank(D, 'venues')[0];
  const read = () => ({ name: clean($('#veName').value), city: clean($('#veCity').value), country: $('#veCountry').value, note: clean($('#veNote').value) });
  const hint = () => { const v = read(); $('#veHint').textContent = !norm(v.city) || !v.country ? '' : t(findCity(v.city, v.country) ? 'cityKnown' : 'cityUnknown'); };
  const check = () => { const v = read(), twin = D.venues.find(y => y.id !== id && y.active && norm(y.name) === norm(v.name) && norm(y.city) === norm(v.city)); const m = !norm(v.name) ? 'errVenueName' : !norm(v.city) ? 'errCity' : !v.country ? 'errCountry' : twin ? 'errExists' : ''; dialogMsg(m && t(m)); return m ? null : v; };
  const save = async pos => {
    const v = check(); if (!v) return;
    const old = o || D.venues.find(y => !y.active && norm(y.name) === norm(v.name)), rec = placed({ id: uid(), ...old, ...v, active: true }, old);
    if (pos) Object.assign(rec, pos);
    closeDialog(); await act(() => store.commit({ venues: [rec] }), t(pos ? 'placeSaved' : 'saved'));
  };
  dialog({ title: id ? o.name : t('addVenue'), back: t('cancel'), main: t('save'), go: () => save(),
    html: `<label class="lab" for="veName">${esc(t('name'))}</label><input class="txt" id="veName" value="${esc(x.name)}" autocomplete="off">
      <label class="lab" for="veCity">${esc(t('city'))}</label><input class="txt" id="veCity" value="${esc(x.city)}" autocomplete="off">
      <label class="lab" for="veCountry">${esc(t('country'))}</label><select class="txt" id="veCountry">${options([['', t('choose')], ...countryOptions()], x.country || (id ? '' : (last && last.country) || ''))}</select>
      <p class="muted small" id="veHint"></p>
      <label class="lab" for="veNote">${esc(t('note'))}</label><input class="txt" id="veNote" value="${esc(x.note)}" autocomplete="off">
      ${id ? `<button type="button" class="btn block" id="vePick">${esc(t(o.lat == null ? 'pinSet' : 'pinMove'))}</button>` : ''}${removable('venues', id)}` });
  hint(); ['#veCity', '#veCountry'].forEach(s => $(s).addEventListener('input', hint));
    if (id) $('#vePick').addEventListener('click', () => {
    const v = check(); if (!v) return; const resume = parkDialog();
    map.open({ id, name: v.name, done: pos => { resume(); venue(id, v); if (pos) save(pos); } });
  });
}
function person(id) {
  const o = id ? byId(D.people, id) : null;
  dialog({ title: id ? o.name : t('addPerson'), back: t('cancel'), main: t('save'),
    html: `<label class="lab" for="peName">${esc(t('name'))}</label><input class="txt" id="peName" value="${esc(id ? o.name : '')}" autocomplete="off">${removable('people', id)}`,
    go: async () => {
      const name = clean($('#peName').value), same = y => y.id !== id && norm(y.name) === norm(name);
      if (!norm(name)) return dialogMsg(t('errName')); if (D.people.some(y => y.active && same(y))) return dialogMsg(t('errExists'));
      const old = o || D.people.find(same); closeDialog();
      await act(() => store.commit({ people: [{ id: uid(), linkedUserId: null, ...old, name, active: true }] }), t('saved'));
    } });
  }

/* ---------- Sicherung einspielen ---------- */
async function readBackup(file) {
  let d; try { d = backup.parse(await file.text()); } catch (e) { say(t(e.code === 'format' ? 'errFile' : 'errRead'), { err: true }); return; }
  const l = live(d), last = l[l.length - 1], mine = live(D).length, stat = (n, k) => `<li><span>${esc(t(k))}</span><b>${fmtNum(n)}</b></li>`;
  const merged = mine ? mergeData(D, d, new Date().toISOString()) : null; let mode = mine ? '' : 'replace';
  const choice = (v, name, small) => `<button type="button" class="choice" data-mode="${v}" aria-pressed="false"><b aria-hidden="true"></b><span>${esc(name)}<small>${esc(small)}</small></span></button>`;
  dialog({ title: t('restore'), back: t('cancel'), main: t('restoreDo'),
    html: `<ul class="toplist">${stat(l.length, 'films')}${stat(l.filter(e => e.isNew).length, 'ofNew')}${stat(l.filter(e => e.cinema).length, 'ofCinema')}${stat(d.venues.filter(v => v.active).length, 'venues')}${stat(d.people.filter(p => p.active).length, 'people')}</ul>
      ${last ? `<p>${esc(t('lastFilm'))}: <b>${esc(last.title)}</b>, ${esc(fmtDate(last.date))}</p>` : ''}${d.exportedAt ? `<p class="muted">${esc(t('fileFrom', fmtDate(d.exportedAt.slice(0, 10))))}</p>` : ''}
      ${mine ? `<h3 class="ask-head">${esc(t('restoreAsk', mine))}</h3>${choice('merge', t('modeMerge'), t('mergeInfo', merged.added, merged.same))}${choice('replace', t('modeReplace'), t('restoreReplace', mine))}` : `<p class="warnbox">${esc(t('restoreEmpty'))}</p>`}`,
    go: async () => {
      if (!mode) return dialogMsg(t('errChoose'));
      try {
        const keep = mode === 'merge', undo = await store.replaceAll(keep ? { entries: merged.entries, venues: merged.venues, people: merged.people } : { entries: d.entries, venues: d.venues, people: d.people });
        if (!keep) await store.setSetting('lastBackup', new Date().toISOString());      // beim Ergänzen steckt nicht alles in der Datei
        closeDialog(true); changed(); offerUndo(keep ? t('mergedN', merged.added) : t('restored', l.length), undo); persist = await store.persistState(true);
      } catch (e) { dialogMsg(errText(e)); }
    } });
  $('#dBody').querySelectorAll('.choice').forEach(b => b.addEventListener('click', () => { mode = b.dataset.mode; dialogMsg(''); $('#dBody').querySelectorAll('.choice').forEach(x => x.setAttribute('aria-pressed', x === b)); }));
}

/* ---------- Konto ---------- */
export function syncText() {
  const s = sync.state, l = D.settings.lastSync, d = l && new Date(l), p = n => String(n).padStart(2, '0');
  if (!D.settings.sync) return t('syncOff');
  if (s.status === 'busy') return t('syncBusy');
  if (s.status === 'login') return t('syncLogin');
  if (s.status === 'error') return t('syncError', s.code);
  if (s.status === 'offline') return t('syncOffline');
  return d ? t('syncLast', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` === today() ? t('today') : fmtDate(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`), `${p(d.getHours())}:${p(d.getMinutes())}`) : t('syncBusy');
}
// Nur den Text ändern, damit offene Felder und Knöpfe bleiben
export function syncStatus() {
  const a = $('#moreBody [data-act="page"][data-v="account"] small'), b = $('#dBody .syncstate');
  for (const x of [a, b]) if (x) x.textContent = syncText();
}
const LOGIN_ERR = { offline: 'errOffline', INVALID_LOGIN_CREDENTIALS: 'errLogin', INVALID_PASSWORD: 'errLogin', EMAIL_NOT_FOUND: 'errLogin', INVALID_EMAIL: 'errEmail', MISSING_EMAIL: 'errEmail', MISSING_PASSWORD: 'errLogin', USER_DISABLED: 'errDisabled', TOO_MANY_ATTEMPTS_TRY_LATER: 'errTooMany' };
const loginErr = e => LOGIN_ERR[e.code] ? t(LOGIN_ERR[e.code]) : t('syncError', e.code || e.name);
async function login(v, b) {
  const email = $('#acMail').value.trim(), pass = $('#acPass').value;
  if (!email || !pass) return dialogMsg(t('errBothFields'));
  dialogMsg(''); b.disabled = true; b.textContent = t('syncBusy');
  try {
    const s = await sync.signIn(email, pass), mine = live(D).length;
    const go = async () => { await s.finish(); persist = await store.persistState(true); closeDialog(true); changed(); if (sync.state.status === 'ok') say(t('signedIn')); };
    if (!mine) return await go();
    dialog({ title: t('joinTitle'), back: t('cancel'), main: t('joinDo'), html: `<ul class="toplist"><li><span>${esc(t('onDevice'))}</span><b>${fmtNum(mine)}</b></li><li><span>${esc(t('inAccount'))}</span><b>${fmtNum(s.count)}</b></li></ul><p>${esc(t(s.count ? 'joinText' : 'joinUpload'))}</p>`,
      go: async () => { try { await go(); } catch (e) { dialogMsg(e.code === 'offline' ? loginErr(e) : errText(e)); } } });
  } catch (e) { dialogMsg(loginErr(e)); if (b.isConnected) { b.disabled = false; b.textContent = t('signIn'); } }
}
async function forgot(v, b) {
  const email = $('#acMail').value.trim(); if (!email) return dialogMsg(t('errEmail'));
  b.disabled = true;
  try { await sync.resetPassword(email); say(t('resetSent')); } catch (e) { dialogMsg(loginErr(e)); } finally { b.disabled = false; }
}
async function logout() {
  let n = 0; try { n = await sync.pending(); } catch (e) { return say(errText(e), { err: true }); }
  dialog({ title: t('signOut'), back: t('cancel'), main: t('signOut'), html: `<p>${esc(t('signOutText'))}</p>${n ? `<p class="warnbox">${esc(t('signOutOpen', n))}</p>` : ''}`,
    go: async () => { try { await sync.signOut(); closeDialog(true); changed(); say(t('signedOut')); } catch (e) { dialogMsg(errText(e)); } } });
}

async function rename() {
  const from = clean($('#rnFrom').value), to = clean($('#rnTo').value); if (!from || !to) return say(t('errBoth'), { err: true });
  const all = live(D), exact = all.filter(e => e.title === from), hits = exact.length ? exact : all.filter(e => norm(e.title) === norm(from));
  if (!hits.length) return say(t('errNoTitle'), { err: true });
  await act(() => store.commit({ entries: hits.map(e => ({ ...e, title: to })) }), t('renamed', hits.length));
}
async function copy() {
  const x = $('#exText'); let ok = false;
  try { await navigator.clipboard.writeText(x.value); ok = true; } catch (e) { x.focus(); x.select(); try { ok = document.execCommand('copy'); } catch (y) { /* unten gemeldet */ } }
  say(t(ok ? 'copied' : 'copyFail'));
}
export const askPersist = async () => { persist = await store.persistState(true); };
export function init() { $('#file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) readBackup(f); }); }
export const acts = {
  exmode: v => { S.mode = v; refreshPage(); }, exyear: v => { S.year = v; refreshPage(); }, page, copy, rename, login, forgot, logout, syncnow: () => sync.run(), venue: v => venue(v), person: v => person(v),
  backup: async () => { try { if (await backup.share()) changed(); } catch (e) { say(errText(e), { err: true }); } },
  restore: () => $('#file').click(),
  remove: v => { const i = v.indexOf(':'), kind = v.slice(0, i), o = byId(D[kind], v.slice(i + 1)); closeDialog(); act(() => store.commit({ [kind]: [{ ...o, active: false }] }), t('removed')); },
};
