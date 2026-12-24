// Gruß nach dem Speichern: Karteikarte wird gestempelt (zu Hause) oder der Ticketabschnitt abgerissen (Kino).
// Alle Teile werden vorab als fertige Bilder gezeichnet. Bewegt werden nur Lage und Deckkraft, das übernimmt der Grafikchip.
import { t, fmtDate } from './i18n.js';

import { palette } from './util.js';
const PAD = 34, DUR = 980;
let C = null;                                      // Farben der gewählten Farbwelt
const MAST = '"Abril Fatface", Georgia, serif', HEAD = '"Playfair Display", Georgia, serif', LABEL = 'Oswald, "Arial Narrow", sans-serif', BODY = '"Libre Baskerville", Georgia, serif';
let box = null, run = 0, full = 0;
const height = () => (window.visualViewport ? visualViewport.height : innerHeight);
const measure = () => { full = Math.max(full, height()); };
measure(); addEventListener('orientationchange', () => { full = 0; setTimeout(measure, 500); }); addEventListener('resize', measure);

export function stop() { run++; if (box) box.remove(); box = null; }

export async function play(e, line) {
  stop();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  C = palette();
  const me = run, frame = () => new Promise(r => requestAnimationFrame(r));
  // Erst wenn die Tastatur ganz zu ist, sonst verrutscht das Bild mitten in der Bewegung
  for (const t0 = performance.now(); height() < full - 90 && performance.now() - t0 < 450;) await frame();
  if (me !== run || document.hidden) return;
  const w = Math.min(innerWidth - 44, 344), h = e.cinema ? 172 : 212;
  box = document.createElement('div'); box.className = 'fx'; box.setAttribute('aria-hidden', 'true');
  const dim = document.createElement('i'), stage = document.createElement('div');
  stage.style.cssText = `width:${w}px;height:${h}px;left:${Math.round((innerWidth - w) / 2)}px;top:${Math.round(innerHeight * .43 - h / 2)}px`;
  box.append(dim, stage);
  const moves = e.cinema ? ticket(stage, w, h, e, line) : card(stage, w, h, e);
  document.body.append(box);
  await frame(); await frame();                                  // Bilder sind geladen, bevor es losgeht
  if (me !== run) return;
  const all = [[dim, { opacity: [0, 1, 1, 0], offset: [0, .22, .78, 1] }], ...moves].map(([el, m]) => el.animate(m.frames || m, { duration: DUR, fill: 'both', easing: 'linear' }));
  try { await all[0].finished; } catch (x) { /* abgebrochen */ }
  if (me === run) stop();
}

/* ---------- Bewegung ---------- */
const clamp = x => Math.max(0, Math.min(1, x)), part = (ms, a, b) => clamp((ms - a) / (b - a));
const out = x => 1 - Math.pow(1 - x, 4), into = x => x * x * x, lerp = (a, b, x) => a + (b - a) * x;
const spring = (ms, at, f, d) => ms < at ? 0 : Math.exp(-(ms - at) / d) * Math.cos((ms - at) / 1000 * f * Math.PI * 2);
// Kurve in feine Schritte zerlegen, damit nirgends abgebremst wird
function curve(fn) {
  const n = 60, frames = [];
  for (let i = 0; i <= n; i++) { const o = fn(i / n * DUR); frames.push({ offset: i / n, transform: `translate3d(${(o.x || 0).toFixed(2)}px,${(o.y || 0).toFixed(2)}px,0) rotate(${(o.r || 0).toFixed(3)}deg) scale(${(o.s == null ? 1 : o.s).toFixed(4)})`, opacity: clamp(o.o == null ? 1 : o.o).toFixed(3) }); }
  return { frames };
}
// Hereingleiten und am Ende weich abheben
const inOut = (ms, r) => { const a = out(part(ms, 0, 260)), b = into(part(ms, 780, DUR)); return { y: lerp(54, 0, a) - 30 * b, r: lerp(r + 3, r, a), s: lerp(.92, 1, a) + .03 * b, o: part(ms, 0, 110) * (1 - b) }; };

function card(stage, w, h, e) {
  layer(stage, w, h, x => {
    sheet(x, () => { x.beginPath(); x.rect(0, 0, w, h); }, C.field, w, h);
    x.strokeStyle = C.ink; x.lineWidth = 1.5; x.strokeRect(8.5, 8.5, w - 17, h - 17); x.lineWidth = .75; x.strokeRect(12, 12, w - 24, h - 24);
    label(x, 'FILMTAGEBUCH', w / 2, 34, 12, C.main, 'center', '4px');
    x.fillStyle = C.ink; x.fillRect(26, 43, w - 52, 2.5); x.fillRect(26, 47.5, w - 52, .8);
    const y = title(x, e.title, 26, 74, w - 52, 25, 2);
    x.font = `italic 400 13.5px ${BODY}`; x.fillStyle = C.muted; x.fillText(fmtDate(e.date), 26, y + 4);
  });
  const mw = 150, mh = 54, mark = layer(stage, mw, mh, x => stampMark(x, mw, mh, t('stamp').toUpperCase()), w - mw - 18, h - mh - 22);
  const HIT = 420;
  return [
    [stage, curve(ms => { const m = inOut(ms, -2), k = spring(ms, HIT, 4.2, 95); return { ...m, y: m.y + 5 * k, r: m.r + 1.5 * k, s: m.s - .035 * k }; })],
    [mark, curve(ms => { const f = into(part(ms, 270, HIT)); return { r: lerp(-19, -9, f), s: lerp(2.3, 1, f), x: lerp(26, 0, f), y: lerp(-46, 0, f), o: ms < 270 ? 0 : lerp(.1, 1, part(ms, 270, HIT)) }; })],
  ];
}

function ticket(stage, w, h, e, line) {
  const P = 92, seam = []; for (let y = 0; y <= h; y += 4) seam.push([P + (Math.random() - .5) * 4.2, y]); seam[seam.length - 1][1] = h;
  // Außenkante mit halbrunden Kerben wie bei einer Kinokarte
  const notch = (x, X, from, to, dir) => { const n = 9, s = h / n; for (let i = 0; i < n; i++) { const y = from + dir * (i + .5) * s; x.lineTo(X, y - dir * 4); x.arc(X, y, 4, -dir * Math.PI / 2, dir * Math.PI / 2, X > P); } x.lineTo(X, to); };
  const stubPath = x => { x.beginPath(); x.moveTo(0, h); notch(x, 0, h, 0, -1); seam.forEach(p => x.lineTo(...p)); x.closePath(); };
  const mainPath = x => { x.beginPath(); x.moveTo(w, 0); notch(x, w, 0, h, 1); seam.slice().reverse().forEach(p => x.lineTo(...p)); x.closePath(); };
  const face = (x, path) => {
    sheet(x, () => path(x), C.ticket, w, h, true);
    x.save(); path(x); x.clip();
    x.fillStyle = C.mainA(.055); for (let i = 0; i < w; i += 6) x.fillRect(i, 0, 2, h);
    x.strokeStyle = C.ink; x.lineWidth = 1.5; x.strokeRect(11, 9, w - 22, h - 18);
    // Gerissene Papierfasern und halbe Lochung an der Kante
    x.beginPath(); seam.forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.strokeStyle = C.fiber; x.lineWidth = 4; x.stroke();
    x.fillStyle = C.inkA(.72); for (let y = 7; y < h; y += 9) { x.beginPath(); x.arc(P, y, 1.7, 0, 7); x.fill(); }
  };
  const shade = path => layer(stage, w, h, x => { x.shadowColor = C.inkA(.42); x.shadowBlur = 20 * x.dpr; x.shadowOffsetY = 9 * x.dpr; x.fillStyle = C.ink; x.globalAlpha = .9; path(x); x.fill(); });
  const s1 = shade(mainPath), s2 = shade(stubPath);
  const main = layer(stage, w, h, x => {
    face(x, mainPath); const L = P + 20, W = w - L - 24;
    label(x, 'FILMTAGEBUCH', L, 36, 11, C.main, 'left', '3px');
    const y = title(x, e.title, L, 64, W, 21, 3);
    x.font = `italic 400 12.5px ${BODY}`; x.fillStyle = C.muted; if (line) x.fillText(clip(x, line, W), L, Math.min(y + 2, h - 24)); x.restore();
  });
  const stub = layer(stage, w, h, x => {
    face(x, stubPath); const c = 12 + (P - 16) / 2;
    label(x, t('admit').toUpperCase(), c, 48, 10.5, C.muted, 'center', '2px');
    x.textAlign = 'center'; x.fillStyle = C.main; x.font = `400 46px ${MAST}`; x.fillText(String(+e.date.slice(8, 10) || '–'), c, 98);
    label(x, t('monthsShort')[+e.date.slice(5, 7) - 1].toUpperCase(), c, 122, 16, C.ink, 'center', '2px'); x.restore();
  });
  const RIP = 470;
  // Der Riss öffnet sich oben, während der Abschnitt unten noch hängt. Dann reißt er los und fällt.
  const tear = curve(ms => { const pull = part(ms, 280, RIP), g = Math.max(0, ms - RIP) / 1000; return { r: -9 * pull * pull - 120 * g, x: -2 * pull - 70 * g, y: -70 * g + 1500 * g * g, o: 1 - part(ms, 720, 900) }; });
  const rest = curve(ms => { const pull = part(ms, 280, RIP); return { r: ms < RIP ? .9 * pull * pull : .9 * spring(ms, RIP, 4, 110), x: ms < RIP ? -3 * pull * pull : -3 * spring(ms, RIP, 4, 110) + 3 * out(part(ms, RIP, 640)) }; });
  for (const el of [s2, stub]) el.style.transformOrigin = `${PAD + P}px ${PAD + h}px`;
  return [[stage, curve(ms => inOut(ms, -4))], [s1, rest], [s2, tear], [main, rest], [stub, tear]];
}

/* ---------- Zeichnen ---------- */
function layer(stage, w, h, draw, left = 0, top = 0) {
  const c = document.createElement('canvas'), d = Math.min(3, devicePixelRatio || 1), x = c.getContext('2d'), W = w + 2 * PAD, H = h + 2 * PAD;
  c.width = Math.round(W * d); c.height = Math.round(H * d); c.style.cssText = `width:${W}px;height:${H}px;left:${left - PAD}px;top:${top - PAD}px`;
  x.scale(d, d); x.translate(PAD, PAD); x.dpr = d; draw(x); stage.append(c); return c;
}
function sheet(x, path, color, w, h, flat) {
  x.save(); if (!flat) { x.shadowColor = C.inkA(.42); x.shadowBlur = 22 * x.dpr; x.shadowOffsetY = 10 * x.dpr; }
  x.fillStyle = color; path(); x.fill(); x.restore();
  x.save(); path(); x.clip();
  for (let i = 0; i < 420; i++) { x.fillStyle = i % 2 ? 'rgba(120,90,50,.07)' : 'rgba(255,255,255,.22)'; x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 5, .8); }
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(255,255,255,.28)'); g.addColorStop(.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(120,85,40,.16)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.restore();
}
function label(x, s, px, py, size, color, align, space) {
  x.font = `600 ${size}px ${LABEL}`; x.fillStyle = color; x.textAlign = align;
  if ('letterSpacing' in x) x.letterSpacing = space; x.fillText(s, px + (align === 'center' && 'letterSpacing' in x ? parseFloat(space) / 2 : 0), py); if ('letterSpacing' in x) x.letterSpacing = '0px'; x.textAlign = 'left';
}
const clip = (x, s, max) => { if (x.measureText(s).width <= max) return s; while (s.length > 1 && x.measureText(s + '…').width > max) s = s.slice(0, -1); return s.trimEnd() + '…'; };
// Titel in höchstens n Zeilen, bei langen Titeln kleiner. Ergebnis: Grundlinie für die nächste Zeile
function title(x, s, px, py, max, size, n) {
  let lines; x.fillStyle = C.ink; x.textAlign = 'left';
  for (;; size -= 2) {
    x.font = `900 ${size}px ${HEAD}`; lines = [];
    for (const word of s.toLocaleUpperCase().split(' ')) { const l = lines[lines.length - 1]; if (l != null && x.measureText(l + ' ' + word).width <= max) lines[lines.length - 1] = l + ' ' + word; else lines.push(word); }
    if ((lines.length <= n && lines.every(l => x.measureText(l).width <= max)) || size <= 15) break;
  }
  if (lines.length > n) lines = [...lines.slice(0, n - 1), lines.slice(n - 1).join(' ')];
  lines.forEach((l, i) => x.fillText(clip(x, l, max), px, py + i * size * 1.16));
  return py + lines.length * size * 1.16;
}
// Stempelabdruck mit unregelmäßiger Farbe
function stampMark(x, w, h, s) {
  x.strokeStyle = C.main; x.fillStyle = C.main; x.globalAlpha = .9; x.lineJoin = 'round';
  x.lineWidth = 4; x.strokeRect(3, 3, w - 6, h - 6); x.lineWidth = 1.4; x.strokeRect(9, 9, w - 18, h - 18);
  let size = 34; do { x.font = `600 ${size}px ${LABEL}`; if ('letterSpacing' in x) x.letterSpacing = '4px'; size -= 2; } while (x.measureText(s).width > w - 30 && size > 12);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s, w / 2 + 2, h / 2 + 2);
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 520; i++) { x.globalAlpha = .25 + Math.random() * .75; x.beginPath(); x.arc(Math.random() * w, Math.random() * h, Math.random() ** 3 * 1.7 + .25, 0, 7); x.fill(); }
  for (let i = 0; i < 5; i++) { const px = Math.random() * w, py = Math.random() * h, r = 16 + Math.random() * 22, g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.globalAlpha = 1; x.fillStyle = g; x.fillRect(0, 0, w, h); }
}
