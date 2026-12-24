import { lang } from './i18n.js';
export const CODES = ('AD AE AF AG AI AL AM AO AR AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CU CV CW CY CZ ' +
  'DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MQ MR MS MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NZ ' +
  'OM PA PE PF PG PH PK PL PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ ' +
  'UA UG US UY UZ VA VC VE VG VI VN VU WS XK YE ZA ZM ZW').split(' ');

let cache = {};
export function countryName(code) {
  const l = lang();
  if (!cache[l]) {
    try { cache[l] = new Intl.DisplayNames([l === 'de' ? 'de-AT' : 'en'], { type: 'region' }); }
    catch (e) { cache[l] = { of: c => c }; }
  }
  if (code === 'US' && l === 'de') return 'USA';
  try { return code ? cache[l].of(code) || code : ''; } catch (e) { return code; }
}
export function countryOptions() {
  return CODES.map(c => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1], lang()));
}
// Land laut Handy-Einstellung, z. B. „de-AT“ → AT
export function deviceCountry() {
  for (const l of navigator.languages || [navigator.language || '']) {
    const m = /-([A-Z]{2})\b/.exec(l || '');
    if (m && CODES.includes(m[1])) return m[1];
  }
  return '';
}
// Name in beiden Sprachen, damit die Suche „Austria“ und „Österreich“ findet
const both = new Map();
export function countryNames(code) {
  if (!both.has(code)) both.set(code, ['de-AT', 'en'].map(l => { try { return new Intl.DisplayNames([l], { type: 'region' }).of(code) || code; } catch (e) { return code; } }).concat(code === 'US' ? ['USA'] : []));
  return both.get(code);
}
