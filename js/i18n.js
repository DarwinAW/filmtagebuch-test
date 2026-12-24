import de from './lang/de.js';
import en from './lang/en.js';
const ALL = { de, en };
let cur = 'en';

export const lang = () => cur;
export const deviceLang = () => /^de\b/i.test((navigator.languages && navigator.languages[0]) || navigator.language || '') ? 'de' : 'en';
export const fmtNum = n => n.toLocaleString(cur === 'de' ? 'de-AT' : 'en');
export function setLang(l) { cur = ALL[l] ? l : 'en'; document.documentElement.lang = cur; }

export function t(key, ...args) {
  const v = ALL[cur][key];
  if (v === undefined) { console.error('Text fehlt: ' + key); return key; }
  return typeof v === 'function' ? v(...args) : v;
}
export function applyTexts(root) {
  root.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
  root.querySelectorAll('[data-ph]').forEach(el => { el.placeholder = t(el.dataset.ph); });
  root.querySelectorAll('[data-al]').forEach(el => { el.setAttribute('aria-label', t(el.dataset.al)); });
}
export function fmtDate(date) {
  const m = t('months')[+date.slice(5, 7) - 1], y = date.slice(0, 4);
  return date.length > 7 ? t('dateFull', +date.slice(8, 10), m, y) : m + ' ' + y;
}
// Ohne Jahr, für Kinoliste und Export
export function fmtDay(date) {
  const m = t('months')[+date.slice(5, 7) - 1];
  return date.length > 7 ? t('dateShort', +date.slice(8, 10), m) : m;
}
export function withText(names) {
  if (!names.length) return t('alone');
  return t('with', names.length < 2 ? names[0] : names.slice(0, -1).join(', ') + ' ' + t('and') + ' ' + names[names.length - 1]);
}
