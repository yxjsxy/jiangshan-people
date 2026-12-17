/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
/* The first request contains year rows. Read a text index or an id partition
 * only on demand. A failed request can be retried without losing the timeline. */
async function readJSON(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const result = await fetch(url, {signal:controller.signal,priority:'high'});
    if (!result.ok) throw Error('HTTP ' + result.status);
    return await result.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function openLibrary(url) {
  const directory = await readJSON(url);
  if (directory.readerVersion !== 1) throw Error('人物目录版本不符');
  const timeline = window.buildPeopleTimeline(directory);
  const loaded = new Map(), pending = new Map();
  const parts = new Map();
  for (const {id,part} of directory.people) {
    if (!parts.has(part)) parts.set(part,[]);
    parts.get(part).push(id);
  }
  async function populate(key) {
    if (pending.has(key)) return pending.get(key);
    const version = directory.revisions[key];
    if (!/^(?:works|search|[a-f0-9]{2})$/.test(key) || !/^[a-f0-9]{12}$/.test(version)) throw Error('索引缺失');
    const target = new URL(key+'.json?v='+version,url);
    const request = readJSON(target).then(data => {
      if (data.version !== version) throw Error('人物资料正在更新，请刷新');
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
    directory, timeline,
    cached: id => loaded.get(id),
    async read(id) {
      if (!loaded.has(id)) await populate(timeline.byId.get(id).part);
      return loaded.get(id);
    },
    async search(onWorks) {
      // Return exact lines first. A lost work index must not block biographies.
      let issue;
      if (!timeline.worksReady) {
        try { await populate('works'); } catch (error) { issue = error; }
        if (!issue) onWorks?.();
      }
      if (!timeline.proseReady) await populate('search');
      if (issue) throw issue;
    }
  };
}
