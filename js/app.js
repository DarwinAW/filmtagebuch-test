import { $, esc } from './util.js';
import { t, lang, setLang, deviceLang, applyTexts, withText } from './i18n.js';
import * as store from './store.js';
import * as sheet from './sheet.js';
import * as lists from './lists.js';
import * as review from './review.js';
import * as map from './map.js';
import * as more from './more.js';
import * as anim from './anim.js';
import * as sync from './sync.js';
import { reminder } from './archive.js';
import { live, venueOf, namesOf } from './model.js';
import { onChange, changed, offerUndo, say, seg, errText, hush, refreshPage } from './ui.js';

const ui = { tab: 'lists', ready: false, loadErr: null, jsErr: null, update: null, install: null };
const VIEWS = { lists, review, more };

function render() {
  for (const k in VIEWS) { $('#v-' + k).hidden = k !== ui.tab; $(`#tabs [data-v="${k}"]`).setAttribute('aria-pressed', k === ui.tab); }
  banners();
  const first = ui.ready && ui.tab === 'lists' && !live(store.data).length;
  $('#welcome').hidden = !first; $('#listWrap').hidden = first || !ui.ready; $('#loading').hidden = ui.ready || !!ui.loadErr;
  if (first) $('#welcome').innerHTML = `<h2>${esc(t('welcome'))}</h2><p>${esc(t('welcomeText'))}</p>${seg('lang', [['de', 'Deutsch'], ['en', 'English']], lang())}<p>${esc(t('welcomeLocal'))}</p><button type="button" class="btn block" data-act="restore">${esc(t('restore'))}</button><button type="button" class="btn block" data-act="page" data-v="account">${esc(t('signInWith'))}</button>`;
  if (ui.ready && !first) VIEWS[ui.tab].render();
  if (ui.tab !== 'review') $('#share').hidden = true;
  $('#lens').hidden = !ui.ready || first || ui.tab !== 'lists';
  map.refresh(); refreshPage();
}

/* ---------- Hinweise ---------- */
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function banners() {
  const b = (text, act, label, err) => `<div class="banner${err ? ' err' : ''}"><span>${esc(text)}</span>${act ? `<button type="button" class="btn" data-act="${act}">${esc(t(label))}</button>` : ''}</div>`;
  const due = ui.ready && ui.tab === 'lists' ? reminder() : '';
  $('#banners').innerHTML =
    (ui.jsErr ? b(t('errUnexpected', ui.jsErr), 'reload', 'reload', true) : '') +
    (ui.loadErr ? b(t('errLoad', ui.loadErr), 'retry', 'retry', true) : '') +
    (ui.update ? b(t('updateText'), 'update', 'update') : '') +
    (standalone() ? '' : ui.install ? b(t('installText'), 'install', 'install') : isIos() ? b(t('installIos')) : '') +
    (sync.state.status === 'login' ? b(t('syncLogin'), 'account', 'signIn', true) : sync.state.status === 'error' ? b(t('syncError', sync.state.code), 'syncnow', 'retry', true) : '') +
    (due ? b(due, 'backup', 'backupShort') : '');
}
function showErr(e) {
  ui.jsErr = String((e && (e.message || e.name)) || e); banners();
  if (sheet.isOpen()) { $('#fMsg').textContent = t('errUnexpected', ui.jsErr); $('#fMsg').hidden = false; }
}
addEventListener('error', e => { if (e.message && /ResizeObserver/.test(e.message)) return; showErr(e.error || e.message); });
addEventListener('unhandledrejection', e => showErr(e.reason));

/* ---------- Tippen: ein Verteiler für alle Ansichten ---------- */
const ACTS = {
  ...lists.acts, ...review.acts, ...map.acts, ...more.acts,
  add: () => sheet.open(),
  edit: id => sheet.edit(store.data.entries.find(e => e.id === id && !e.deletedAt)),
  tab: v => { if (ui.tab === v) { scrollTo(0, 0); return; } ui.tab = v; render(); scrollTo(0, 0); },
  lang: async v => { setLang(v); applyTexts(document); render(); try { await store.setSetting('language', v); } catch (e) { say(errText(e), { err: true }); } },
  theme: async v => { self.THEME.set(v); render(); try { await store.setSetting('theme', v); } catch (e) { say(errText(e), { err: true }); } },
  account: () => more.page('account'),
  mapfix: () => { map.close(); more.page('venues'); },
  retry: () => start(), reload: () => location.reload(),
  update: () => { asked = true; if (ui.update) ui.update.postMessage('update'); },
  install: async () => { const p = ui.install; if (!p) return; ui.install = null; p.prompt(); await p.userChoice; banners(); },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  const f = ACTS[b.dataset.act]; if (f) f(b.dataset.v, b);
});

// Beim Tippen auf der Startseite Leiste und Knopf ausblenden, sonst sitzen sie über der Tastatur
for (const [ev, on] of [['focusin', true], ['focusout', false]])
  $('#home').addEventListener(ev, e => { if (e.target.matches('input,textarea:not([readonly])')) document.body.classList.toggle('kb', on); });

/* ---------- Start ---------- */
// Schriften vorab laden, damit beim ersten Öffnen des Blattes nichts verrutscht
const fonts = Promise.race([
  Promise.all(['400 20px "Abril Fatface"', '700 20px "Playfair Display"', '900 20px "Playfair Display"', 'italic 900 20px "Playfair Display"', '400 16px "Libre Baskerville"', 'italic 400 16px "Libre Baskerville"', '700 16px "Libre Baskerville"', '500 16px Oswald', '600 16px Oswald'].map(f => document.fonts.load(f))).catch(() => {}),
  new Promise(r => setTimeout(r, 1500)),
]);
async function start() {
  ui.loadErr = null; banners();
  try {
    await store.load(); ui.ready = true;
    if (store.data.settings.theme) self.THEME.set(store.data.settings.theme);
    const l = store.data.settings.language;
    if (l) { setLang(l); applyTexts(document); } else await store.setSetting('language', lang());
  } catch (e) { if (!ui.ready) ui.loadErr = e.code || e.name; }
  render();
  // Auch wenn die Datenbank klemmt: ein vorhandener Entwurf kommt immer zurück.
  if (!sheet.isOpen()) { const d = await store.loadDraft(); if (d) sheet.open(d); }
  if (ui.ready && !syncing) { syncing = true; sync.start({ status: () => { banners(); more.syncStatus(); }, data: remote }); }
  await fonts;
  document.documentElement.dataset.ready = '1';
}

/* ---------- Abgleich ---------- */
let syncing = false, later = 0;
// Neues vom anderen Gerät zeigen, aber nie eine offene Seite unter den Fingern neu zeichnen
function remote() {
  clearTimeout(later);
  if (!$('#dialog').hidden || !$('#mapWrap').hidden) { later = setTimeout(remote, 1500); return; }
  render();
}
// Browser und Home-Bildschirm zugleich offen: beim Zurückkehren zuerst den neueren Stand laden
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !ui.ready || !store.dataChanged()) return;
  try { await store.load(); remote(); } catch (e) { showErr(e); }
});

/* ---------- Offline und Updates ---------- */
let asked = false;
async function serviceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (asked && !sheet.isOpen()) location.reload(); });
  const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  const offer = w => { if (w && navigator.serviceWorker.controller) { ui.update = w; banners(); } };
  offer(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); ui.install = e; banners(); });
addEventListener('appinstalled', () => { ui.install = null; banners(); });

const cinemaLine = e => { const v = venueOf(store.data, e); return v ? v.name : withText(namesOf(store.data, e)); };
setLang(deviceLang()); applyTexts(document);
onChange(render);
lists.init(); map.init(); more.init();
sheet.init({
  opened: () => { anim.stop(); hush(); },
  saved: (e, isNew, undo) => { changed(); offerUndo(t(isNew ? 'saved' : 'edited'), undo); if (isNew) { anim.play(e, e.cinema ? cinemaLine(e) : ''); more.askPersist(); } },
  deleted: (e, undo) => { changed(); offerUndo(t('deleted'), undo); },
});
sheet.followKeyboard();
start();
serviceWorker().catch(() => { /* ohne Offline-Modus weiter */ });
