/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
/* The first request contains year rows. Read a text index or an id partition
 * only on demand. A failed request can be retried without losing the timeline. */
async function readJSON(url, priority='high') {
  const started = window.JiangshanFirstPage?.get(String(url));
  window.JiangshanFirstPage?.delete(String(url));
  if (started?.take) return started.take();
  if (started?.ready) return started.ready;
  // An older tab can supply the previous {response, controller, timer} form.
  const controller = started?.controller || new AbortController();
  const timer = started?.timer || setTimeout(() => controller.abort(), 30000);
  try {
    const result = await (started?.response || fetch(url, {signal:controller.signal,priority}));
    if (!result.ok) throw Error('HTTP ' + result.status);
    return await result.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function openLibrary(link) {
  const url = new URL(link.content || link.href, document.baseURI).href;
  const complete = new URL(link.dataset.complete, document.baseURI);
  let directory;
  try {
    directory = window.buildPeopleTimeline.expand(await readJSON(url));
    if (!directory.volumes || directory.complete !== complete.searchParams.get('v') ||
        directory.readerVersion !== 1) throw Error('人物目录版本不符');
  } catch (err) {
    // A stalled request won't be rescued by fetching a much larger copy.
    if (err?.name === 'AbortError') throw Error('人物目录下载超时，请检查网络后重试');
    // Each release keeps its self-contained index. No cross-version rows.
    directory = await readJSON(complete);
    if (directory.readerVersion !== 1 || directory.volumes) throw Error('人物目录版本不符');
  }
  const timeline = window.buildPeopleTimeline(directory);
  const loaded = new Map(), pending = new Map();
  const parts = new Map();
  for (const {id,part} of directory.people) {
    if (!parts.has(part)) parts.set(part,[]);
    parts.get(part).push(id);
  }
  const captions = new Set();
  let poemsReady = false;
  let recovery, notesRequest;
  function notes() {
    if (!directory.notes || directory.notesReady) return null;
    if (!notesRequest) notesRequest = (async () => {
      const menu=directory.read_together;
      let rows;
      try {
        const payload = await readJSON(new URL('notes.json?v='+directory.notes,url));
        if (payload.version!==directory.notes ||
            !Object.entries(menu).every(([year,group])=>{
              const row=payload.items[year];
              return Array.isArray(row) && typeof row[0]==='string' &&
                Array.isArray(row[1]) && row[1].length===group.entries.length &&
                row[1].every(v=>typeof v==='string');
            })) throw Error('史事版本不符');
        rows=payload.items;
      } catch (err) {
        if (err?.name === 'AbortError') throw err;
        // Reuse only a complete edition with the same targets and order.
        const full=await readJSON(complete);
        rows={};
        for (const [year,group] of Object.entries(menu)) {
          const original=full.read_together?.[year];
          if (!original?.note || original.title!==group.title || original.entries.length!==group.entries.length ||
              original.entries.some((item,i)=>['id','chapter','work'].some(k=>item[k]!==group.entries[i][k])))
            throw Error('史事版本不符');
          rows[year]=[original.note,original.entries.map(e=>e.label)];
        }
      }
      for (const [year,group] of Object.entries(menu)) {
        group.note=rows[year][0];
        group.entries.forEach((entry,i)=>{entry.label=rows[year][1][i];});
      }
      directory.notesReady=true;
    })().finally(()=>{notesRequest=null;});
    return notesRequest;
  }
  // One small file with the overview and turning points of every period.
  let eraRows, landscape = [], eraRequest;
  function eras() {
    if (eraRows || !directory.eras) return Promise.resolve(eraRows || []);
    if (!eraRequest) eraRequest = readJSON(new URL('eras.json?v='+directory.eras.version,url)).then(data => {
      if (data.version !== directory.eras.version || !Array.isArray(data.items)) throw Error('时代脉络版本不符');
      landscape = data.landscape || [];
      return eraRows = data.items;
    }).finally(()=>{eraRequest=null;});
    return eraRequest;
  }
  async function recoverLabels(err) {
    if (err?.name === 'AbortError') throw err;
    if (!recovery) recovery = readJSON(complete).then(full => {
      if (full.readerVersion !== directory.readerVersion || full.people.length !== directory.people.length ||
          Object.keys(directory.revisions).some(k=>directory.revisions[k] !== full.revisions[k]))
        throw Error('人物资料正在更新，请刷新');
      const rows = new Map();
      full.people.forEach((row,i)=>{
        const p=directory.people[i];
        if (p.id !== row.id || row.moments.length !== p.moments.length ||
            row.moments.some((m,j)=>m[0] !== p.moments[j][0])) throw Error('人物目录版本不符');
        if (!rows.has(p.volume)) rows.set(p.volume, []);
        rows.get(p.volume).push([row.id,row.bio,row.moments.map(m=>m[1])]);
      });
      for (const [key,items] of rows) {
        timeline.attachLabels(key,items);
        captions.add(key);
      }
    }).finally(()=>{recovery=null;});
    return recovery;
  }
  function labels(records) {
    const ids = new Set(records.map(p=>p.volume).filter(k=>k && !captions.has(k)));
    if (!ids.size) return null;
    return Promise.all([...ids].map(populate)).catch(recoverLabels);
  }
  async function populate(key) {
    if (pending.has(key)) return pending.get(key);
    const isCaption = /^labels-[0-9]{2}$/.test(key);
    const version = isCaption ? directory.volumes?.[key] : directory.workSections?.[key] || directory.revisions[key];
    if ((!isCaption && !/^(?:short|longer|works|search|[a-f0-9]{2})$/.test(key)) || !/^[a-f0-9]{12}$/.test(version)) throw Error('索引缺失');
    const target = new URL(key+'.json?v='+version,url);
    const request = readJSON(target,key==='search'?'low':'high').then(data => {
      if (data.version !== version) throw Error('人物资料正在更新，请刷新');
      if (isCaption) {
        timeline.attachLabels(key,data.items);
        captions.add(key);
        return;
      }
      if (key === 'short') {
        timeline.attachWorks(data.items,true);
        poemsReady=true;
        return;
      }
      if (key === 'longer') {
        timeline.attachLonger(data.items);
        return;
      }
      if (key === 'works') {
        timeline.attachWorks(data.items);
        return;
      }
      if (key === 'search') {
        timeline.attachSearch(data.items);
        return;
      }
      const ids = parts.get(key);
      if (!Array.isArray(data.items) || ids.length !== data.items.length ||
          ids.some((id,i) => id !== data.items[i]?.id)) throw Error('传记数据不完整');
      for (const p of data.items) loaded.set(p.id,p);
    }).finally(()=>pending.delete(key));
    pending.set(key,request);
    return request;
  }
  return {
    directory, timeline, labels, notes, eras,
    get eraRows() {return eraRows;},
    get landscape() {return landscape;},
    cached: id => loaded.get(id),
    async read(id) {
      const p = timeline.byId.get(id);
      // Detail pages contain their own complete introduction. Captions
      // are only required by the list, which requests them on return.
      if (!loaded.has(id)) await populate(p.part);
      return loaded.get(id);
    },
    async search(onWorks, active) {
      // Return exact lines first. A lost work index must not block biographies.
      let issue;
      if (!timeline.worksReady) {
        if (directory.workSections && !poemsReady) {
          try {
            await populate('short');
            onWorks?.();
          } catch { /* complete works are still available */ }
        }
        if (!active()) return;
        try { await populate(poemsReady ? 'longer' : 'works'); } catch (error) { issue = error; }
        if (!issue) onWorks?.();
      }
      if (active() && !timeline.proseReady) await populate('search');
      if (issue) throw issue;
    }
  };
}
