/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
// Facts live in the biographies. The index only carries an editor's introduction,
// the titles and one-based anchors, so browsing does not load every biography.
export function showReadings(app, catalog, initialYear, onChoose, esc, restore=null, filter='', syncURL, yearGloss) {
  const groups = catalog?.directory.read_together;
  if (!groups || app.challenge || document.querySelector('dialog[open]')) return;
  const years = Object.keys(groups).map(Number).sort((a,b)=>a-b);
  if (!years.length) return;
  const names = catalog.timeline.byId;
  const frame = document.createElement('dialog');
  frame.id = 'read-together';
  frame.setAttribute('aria-labelledby','read-heading');
  document.body.append(frame);
  let active = initialYear, pick;
  const q = selector => frame.querySelector(selector);
  const format = y => (y<0 ? '前'+(-y) : y)+' 年';
  const control = (key, name) => `<button type="button" data-move="${key}">${name}</button>`;
  const close = '<button type="button" data-dismiss aria-label="关闭互读">关闭</button>';
  function entries(row) {
    return row.entries.map(e=>[e,names.get(e.id)]).filter(([,p])=>p);
  }
  function fixedURL() {
    const u = new URL(location.href);
    const params = new URLSearchParams({year:String(active),view:'chronicle',read:'1'});
    for (const key of ['lang','terrain']) if (u.searchParams.has(key)) params.set(key,u.searchParams.get(key));
    u.search = params;
    u.hash = '';
    return u.href;
  }
  function group(y, selected) {
    const index = years.indexOf(y);
    if (index < 0) return;
    active = y;
    const row = groups[active];
    const era = app.formatEraLabel(active, app.dynasties[app._findDynastyIndex(active)]);
    frame.innerHTML = `<section class="booklet">
      <header>${control('index','全部互读')}<span>${index+1} / ${years.length}</span>${close}</header>
      <div class="read-pages">
        <div class="reading-date">${esc(format(active))}${era?' · '+esc(era):''}</div>
        <h2 id="read-heading" tabindex="-1" autofocus>${esc(row.title)}</h2>
        <p class="read-lead">${esc(row.note)}</p>
        <div class="read-parts">${entries(row).map(([e,p])=>
          `<button type="button" data-person-link="${esc(e.id)}"><b>${esc(p.name)}</b><span>${e.work?'《'+esc(e.label)+'》':esc(e.label)}</span><i aria-hidden="true">›</i></button>`
        ).join('')}</div>
        <div class="read-actions">${control('year','到这年史志')}<a href="${esc(fixedURL())}" target="_blank" rel="noopener">这组的固定链接 ↗</a></div>
      </div>
      <footer>${control('previous','‹ 上一组')}<span>同年互读</span>${control('next','下一组 ›')}</footer>
    </section>`;
    const gloss = yearGloss?.(catalog.directory, y);
    if (gloss) q('.read-lead').after(gloss);
    q('[data-move=previous]').disabled = index===0;
    q('[data-move=next]').disabled = index===years.length-1;
    if (!frame.open) frame.showModal();
    const target=[...frame.querySelectorAll('[data-person-link]')].find(b=>b.dataset.personLink===selected);
    (target || q('#read-heading')).focus({preventScroll:true});
    q('.read-pages').scrollTop=0;
    if (target) target.scrollIntoView({block:'nearest',inline:'nearest'});
    syncURL();
  }
  function browse() {
    frame.innerHTML = `<section class="booklet browse">
      <header><h2 id="read-heading" tabindex="-1" autofocus>同年互读</h2>${close}</header>
      <div class="pick-controls"><input type="search" autocomplete="off" placeholder="查年份、史事或人名" aria-label="查互读年份、史事或人名"><span role="status"></span></div>
      <div class="read-pages" aria-label="按年代排列的互读篇目"></div>
    </section>`;
    const normalize = s=>String(s).normalize('NFKC').replace(/[\s·，、。]/g,'').toLowerCase();
    const documents = years.map(y=>{
      const row=groups[y];
      const keys=entries(row).flatMap(([e,p])=>[p.name,...p.aliases,e.label]);
      return [y,[y,format(y),row.title,row.note,...keys].map(normalize)];
    });
    const field = q('input'), pages = q('.read-pages');
    field.value=filter;
    function update() {
      filter=field.value;
      const key=normalize(filter).replace(/^公元/,'');
      const number=/^(?:前|-)?\d+年?$/.test(key) ? Number(key.replace(/^前/,'-').replace(/年$/,'')) : null;
      const found=documents.filter(([y,terms])=>number!==null?y===number:terms.some(t=>t.includes(key)));
      q('[role=status]').textContent=found.length+' 组';
      pages.innerHTML=found.map(([y])=> `<button type="button" data-open-year="${y}"${y===active?' aria-current="true"':''}>
        <b>${format(y)}</b><span>${esc(groups[y].title)}<small>${entries(groups[y]).map(([,p])=>esc(p.name)).join('　')}</small></span><i aria-hidden="true">›</i>
      </button>`).join('') || '<p class="read-lead">还没有这组互读。可换个名字，或回时间轴查这一年的全部人物。</p>';
      pages.scrollTop=0;
    }
    field.oninput=update;
    field.onkeydown=e=>{
      if (e.key==='Enter' && !e.isComposing && pages.childElementCount===1) {
        e.preventDefault(); pages.querySelector('button')?.click();
      }
    };
    update();
    if (!frame.open) frame.showModal();
    const options = [...pages.querySelectorAll('button')];
    const near = options.find(e=>Number(e.dataset.openYear)>=active) || options.at(-1);
    if (near && groups[active]) near.focus({preventScroll:true});
    else q('h2').focus({preventScroll:true});
    near?.scrollIntoView({block:'center',inline:'nearest'});
    syncURL();
  }
  frame.onclick=e=>{
    if (e.target===frame || e.target.closest('[data-dismiss]')) return frame.close();
    const b=e.target.closest('button');
    if (!b || b.disabled) return;
    const {move,openYear,personLink}=b.dataset;
    if (openYear) return group(Number(openYear));
    if (move==='index') return browse();
    if (move==='previous' || move==='next') return group(years[years.indexOf(active)+(move==='next'?1:-1)]);
    if (personLink || move==='year') {
      const entry = personLink && groups[active]?.entries.find(e=>e.id===personLink);
      if (personLink && !entry) return;
      pick={year:active,entry,filter};
      frame.close();
    }
  };
  frame.addEventListener('keydown',e=>e.stopPropagation());
  frame.addEventListener('close',()=>{
    frame.remove();
    if (pick) onChoose(pick.year,pick.entry,pick.filter);
    syncURL();
  },{once:true});
  // Display a closeable dialog immediately, even on a slow connection.
  // Do not reopen it if the reader already dismissed it during the fetch.
  function prepare() {
    const pending = catalog.notes?.();
    const ready = () => groups[active] ? group(active,restore) : browse();
    if (!pending) return ready();
    frame.innerHTML = `<section class="booklet"><header><h2 id="read-heading">同年互读</h2>${close}</header>
      <div class="read-pages"><p role="status">正在载入篇目…</p></div></section>`;
    if (!frame.open) frame.showModal();
    pending.then(()=>{
      if (frame.open) ready();
    },()=>{
      if (!frame.open) return;
      q('[role=status]').textContent='篇目暂时无法载入，请检查连接后重试。';
      const retry=document.createElement('button');
      retry.textContent='重新载入篇目';
      retry.type='button';
      retry.onclick=prepare;
      q('.read-pages').append(retry);
    });
  }
  prepare();
}
