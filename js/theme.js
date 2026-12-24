// Farbwelt schon vor dem ersten Bild setzen, damit beim Start nichts umspringt.
// Maßgeblich ist die Einstellung in der Datenbank, hier liegt nur eine schnelle Kopie.
(() => {
  const KEY = 'abgleichtest:farben', LIST = ['kinorot', 'mitternacht', 'programmkino', 'samtvorhang', 'stummfilm'], root = document.documentElement;
  const get = () => root.dataset.theme || LIST[0];
  const set = id => {
    root.dataset.theme = LIST.includes(id) ? id : LIST[0];
    document.querySelector('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
    try { localStorage.setItem(KEY, get()); } catch (e) { /* gilt dann ab dem Laden der Datenbank */ }
  };
  let id = null; try { id = localStorage.getItem(KEY); } catch (e) { /* Standard */ }
  self.THEME = { LIST, get, set }; set(id);
})();
