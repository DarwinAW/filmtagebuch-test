export const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');

export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Vergleichsform: ohne Akzente, Großschreibung und Satzzeichen
export function norm(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
export const clean = s => String(s || '').trim().replace(/\s+/g, ' ');
export function today() {
  const d = new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
export function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || +s.slice(0, 4) < 1950) return false;
  const d = new Date(s + 'T12:00:00');
  return !isNaN(d) && d.getDate() === +s.slice(8);
}
export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}
// Farben der gewählten Farbwelt für alles, was gezeichnet wird (Karte, Plakat, Animation)
export function palette() {
  const c = getComputedStyle(document.documentElement), get = n => c.getPropertyValue('--' + n).trim();
  return { bg: get('bg'), field: get('field'), ink: get('ink'), muted: get('muted'), main: get('main'), bright: get('bright'), ticket: get('ticket'), visited: get('visited'), fiber: get('fiber'), inkA: a => `rgba(${get('inkc')},${a})`, mainA: a => `rgba(${get('mainc')},${a})` };
}
