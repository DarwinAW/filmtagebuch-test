// Bekannte Städte: setzt den Pin auf der Kinokarte automatisch.
import { CITIES } from './geodata.js';
import { norm } from './util.js';
const key = s => norm(s).replace(/ /g, '');
let idx = null;
export function findCity(city, code) {
  if (!idx) {
    idx = new Map();
    for (const line of CITIES.split('\n')) {
      const c = line.slice(0, 2);
      for (const e of line.slice(3).split(';')) {
        const j = e.lastIndexOf('='); if (j < 0) continue;
        const names = e.slice(0, j).split('/'), [lat, lon] = e.slice(j + 1).split(',').map(Number);
        if (!isFinite(lat) || !isFinite(lon)) continue;
        for (const n of names) { const k = key(n); if (!k) continue; if (!idx.has(k)) idx.set(k, []); idx.get(k).push({ name: names[0], code: c, lat, lon }); }
      }
    }
  }
  const l = idx.get(key(city)); if (!l) return null;
  return (code ? l.find(x => x.code === code) : l[0]) || null;
}
// Koordinaten für ein Kino: eigene behalten, solange der Ort gleich bleibt, sonst die der Stadt
export function placed(v, old) {
  if (old && old.lat != null && key(old.city) === key(v.city) && old.country === v.country) return { ...v, lat: old.lat, lon: old.lon };
  const c = findCity(v.city, v.country);
  return { ...v, lat: c ? c.lat : null, lon: c ? c.lon : null };
}
