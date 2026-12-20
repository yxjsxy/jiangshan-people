// This file is used only in the Pages export. build_pages.py pins known
// versioned assets and their digests. Never cache HTML, searches, API calls,
// private workbench responses or arbitrary URLs on the shared origin.
'use strict';
const root = new URL('./', self.location.href);
const owner = 'jiangshan-people:edition-1:' + root.pathname;
const name = owner + '@' + /* EDITION */ '';
const assets = /* PUBLIC_FILES */ {};
const known = new Map(Object.entries(assets).map(([file, digest]) => [new URL(file, root).href, digest]));

// Wait for old tabs to finish reading before activating. Never have two
// workers rewrite the same store. WebKit may restart a worker at handover,
// so repeat this local, idempotent cleanup once on its first controlled visit.
let migration;
function migrate() {
  return migration ||= (async () => {
    const editions = (await caches.keys()).filter(key=>key!==name && (key===owner ||
      (key.startsWith(owner+'@') && /^[0-9a-f]{16}$/.test(key.slice(owner.length+1)))));
    if (!editions.length) return;
    const store = await caches.open(name);
    for (const key of editions) {
      const previous = await caches.open(key);
      for (const req of await previous.keys()) {
        if (!known.has(req.url) || await store.match(req)) continue;
        const response = await previous.match(req);
        if (response) await remember(req.url, response, store);
      }
      await caches.delete(key);
    }
  })().catch(() => { migration = undefined; });
}
self.addEventListener('activate', event => event.waitUntil(migrate()));

async function remember(url, response, store) {
  if (response.status !== 200 || response.redirected || response.type !== 'basic' ||
      !known.has(url) || response.url !== url) return;
  const bytes = await response.clone().arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const actual = [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
  if (actual === known.get(url)) await (store || await caches.open(name)).put(url, response);
}

// The opening page was already served before registration. Copy just those
// resources already in this browser's HTTP cache. Never perform a pre-crawl.
self.addEventListener('message', event => {
  if (event.data?.kind !== 'reader-start' || !Array.isArray(event.data.urls) ||
      !event.source?.url?.startsWith(root.href)) return;
  const files = [...new Set(event.data.urls)].filter(url=>known.has(url)).slice(0,48);
  event.waitUntil((async () => {
    const store = await caches.open(name);
    for (const url of files) {
      try {
        if (await store.match(url)) continue;
        const res = await fetch(url, {cache:'only-if-cached',mode:'same-origin',redirect:'error'});
        await remember(url,res);
      } catch { /* private browsing or evicted entry */ }
    }
  })().catch(() => {}));
});

self.addEventListener('fetch', event => {
  const req=event.request;
  if (req.method!=='GET' || req.mode==='navigate' || !known.has(req.url) ||
      req.headers.has('Range') || ['reload','no-cache','no-store'].includes(req.cache)) return;
  event.waitUntil(migrate());
  const delivery = (async () => {
    const hit = await caches.open(name).then(store=>store.match(req.url)).catch(()=>null);
    if (hit) return {response:hit};
    const response = await fetch(req);
    // Copy the body before respondWith hands the stream to the renderer.
    // Digest and disk I/O complete independently of the critical request.
    const write = remember(req.url,response.clone()).catch(()=>{});
    return {response,write};
  })();
  event.respondWith(delivery.then(item=>item.response));
  event.waitUntil(delivery.then(item=>item.write).catch(()=>{}));
});
