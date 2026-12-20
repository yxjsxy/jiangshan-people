// Runs only in the public Pages build. Scope the optional repeat-visit cache
// to this site, leaving other projects on the same GitHub origin untouched.
(() => {
  if (!window.JIANGSHAN_PUBLIC || !window.isSecureContext ||
      !navigator.serviceWorker || new URL('./', location.href).pathname !== '/jiangshan-people/') return;
  async function enable() {
    try {
      const registration=await navigator.serviceWorker.register('./reader-worker.js',
        {scope:'./', updateViaCache:'none'});
      if (navigator.serviceWorker.controller) return;
      const worker=(await navigator.serviceWorker.ready).active;
      if (worker && worker.scriptURL === new URL('reader-worker.js',registration.scope).href) {
        const urls = performance.getEntriesByType('resource').map(e=>e.name)
          .filter(href=>href.startsWith(registration.scope) &&
            (/\?v=[a-f0-9]{10,12}$/.test(href) || /\/people-previews\/[a-f0-9]{20}\.webp$/.test(href)));
        worker.postMessage({kind:'reader-start',urls});
      }
    } catch { /* offline, file preview, strict storage and private browsing */ }
  }
  if (document.readyState==='complete') enable();
  else window.addEventListener('load',enable,{once:true});
})();
