/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
/* Modified 2026-11-29: this edition routes feedback to its own GitHub issues; no upstream service requests. GPL-3.0. */
(() => {
  function install(Ctrl) {
    class Feedback {
      openFeedbackModal() { window.open('https://github.com/yxjsxy/jiangshan-people/issues', '_blank', 'noopener,noreferrer'); return true; }
      _closeFeedbackModal() { return false; }
    }
    Ctrl._extendPrototype(Feedback);
  }
  const Ctrl = window.HistoricalAtlasController;
  if (Ctrl && typeof Ctrl._extendPrototype === 'function') install(Ctrl);
  else (window.__ATLAS_MIXINS = window.__ATLAS_MIXINS || []).push(install);
})();
