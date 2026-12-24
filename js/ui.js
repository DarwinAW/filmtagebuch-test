import { $, esc } from './util.js';
import { t } from './i18n.js';

/* ---------- Darstellung ---------- */
// Maße und Positionen über data-css setzen, weil die Sicherheitsregeln der Seite style-Attribute sperren
export function paint(el, html) {
  el.innerHTML = html;
  el.querySelectorAll('[data-css]').forEach(x => { x.style.cssText = x.dataset.css; });
}
export const options = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(l)}</option>`).join('');
export const seg = (act, list, sel) => `<div class="seg">${list.map(([v, l]) => `<button type="button" aria-pressed="${v === sel}" data-act="${act}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
export const chips = (act, list, sel) => `<div class="chips">${list.map(([v, l]) => `<button type="button" class="pill" aria-pressed="${v === sel}" data-act="${act}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;

/* ---------- Ebenen: nur die oberste ist bedienbar ---------- */
const LAYERS = ['home', 'mapWrap', 'dialog', 'sheet', 'picker'];
export function layers() {
  const open = LAYERS.filter(id => !$('#' + id).hidden), top = open[open.length - 1];
  for (const id of LAYERS) $('#' + id).inert = id !== top;
  document.body.classList.toggle('locked', top !== 'home');
  $('#toast').classList.toggle('under', top === 'sheet' || top === 'picker');
}
export function show(id, on) { if (on) hush(); if (!on && document.activeElement) document.activeElement.blur(); $('#' + id).hidden = !on; layers(); }

/* ---------- Meldung unten links, neben „+ Film“ ---------- */
let timer = 0, undoFn = null;
export function say(text, { undo, err } = {}) {
  clearTimeout(timer); undoFn = undo || null;
  $('#toastMsg').textContent = text; $('#toastBtn').hidden = !undo;
  $('#toast').classList.toggle('err', !!err); $('#toast').hidden = false;
  timer = setTimeout(hush, err ? 9000 : undo ? 7000 : 3000);
}
export function hush() { clearTimeout(timer); $('#toast').hidden = true; undoFn = null; }

let refresh = () => {};
export const onChange = fn => { refresh = fn; };
export const changed = () => refresh();
export const errText = e => e.code === 'QuotaExceededError' ? t('errFull') : t('errSave', e.code || e.name);

// Änderung ausführen, erst danach „erledigt“ melden, mit Rückgängig
export async function act(fn, done) {
  try { const undo = await fn(); changed(); offerUndo(done, undo); return true; }
  catch (e) { say(errText(e), { err: true }); return false; }
}
export function offerUndo(text, undo) {
  say(text, { undo: async () => { try { await undo(); changed(); say(t('undone')); } catch (e) { say(errText(e), { err: true }); } } });
}
$('#toastBtn').addEventListener('click', () => { const f = undoFn; hush(); if (f) f(); });

/* ---------- Vollbild-Seiten mit Zurück und höchstens einer Hauptaktion ---------- */
// Seiten mit html als Funktion (z. B. die Liste der Kinos) bleiben im Hintergrund: „Zurück“ führt wieder zu ihnen.
let D = null, trail = [];
function open() {
  $('#dBack').textContent = D.back || t('back'); $('#dMain').textContent = D.main || ''; $('#dMain').hidden = !D.main; $('#dMain').disabled = false;
  $('#dHead').textContent = D.title; paint($('#dBody'), typeof D.html === 'function' ? D.html() : D.html); $('#dBody').oninput = () => dialogMsg(''); dialogMsg('');
  $('#dScroll').scrollTop = D.top || 0;
}
export function dialog(o) {
  if (D && typeof D.html === 'function') { D.top = $('#dScroll').scrollTop; trail.push(D); }
  D = o; const fresh = $('#dialog').hidden; open(); if (fresh) show('dialog', true);
}
export function dialogMsg(text) { $('#dMsg').textContent = text || ''; $('#dMsg').hidden = !text; }
// Nach Änderungen die offene Seite neu zeichnen, ohne dass sie springt
export function refreshPage() { if (!D || typeof D.html !== 'function') return; D.title = D.name ? t(D.name) : D.title; D.top = $('#dScroll').scrollTop; const side = [...$('#dBody').querySelectorAll('.chips')].map(c => c.scrollLeft); open(); $('#dBody').querySelectorAll('.chips').forEach((c, i) => { c.scrollLeft = side[i] || 0; }); }
export function closeDialog(all) {
  const o = D; if (all === true) trail = []; D = trail.pop() || null;
  if (D) { if (document.activeElement) document.activeElement.blur(); open(); } else { show('dialog', false); $('#dBody').innerHTML = ''; }
  if (o && o.closed) o.closed();
}
// Kurz weglegen (für die Karte) und den Rückweg merken
export function parkDialog() { const back = trail; D = null; trail = []; show('dialog', false); return () => { trail = back; }; }
$('#dBack').addEventListener('click', () => closeDialog());
$('#dMain').addEventListener('click', async () => { if (!D || !D.go) return; const b = $('#dMain'); b.disabled = true; try { await D.go(); } finally { b.disabled = false; } });

/* ---------- Teilen: Teilen-Menü, sonst Herunterladen ---------- */
// Ergebnis: 'shared' | 'saved' | 'cancelled'
export async function shareFile(blob, name, title) {
  const file = new File([blob], name, { type: blob.type });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title }); return 'shared'; }
  } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'saved';
}
