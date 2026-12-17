/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
/* The early atlas is an independent set of site maps. Never borrow later polygons. */
(() => {
  'use strict';
  const atlas = window.JiangshanOrigins;
  if (!atlas) return;
  atlas.snapshots = {};
  for (const d of atlas.periods) {
    for (const ph of d.phases) {
      atlas.snapshots[ph.snap] = {caption:ph.overview, note:d.summary,
        isSiteMap:true, polities:[], prefectures:[], regions:[]};
    }
  }
  atlas.chronology = year => atlas.sources.find(s=>s.id===(year < -770 ? 'xs' : 'king'));
  atlas.periodAt = year => atlas.years.find(row => row.start <= year && year <= row.end);
  atlas.eraLabel = (app, year) => {
    const row = atlas.periodAt(year);
    if (!row) return '';
    if (row.kind === 'period' || row.kind === 'succession') return app._zh(row.label);
    const num = app._toChineseEraNum(year - row.start + 1);
    return app._zh(row.label + num + '年' + (row.kind === 'estimated' ? '（推定）' : ''));
  };
  atlas.cite = (li, m) => {
    const line = document.createElement('div');
    line.className = 'ev-src';
    const hit = document.createElement('span');
    hit.textContent = '据 ';
    line.append(hit);
    for (const ref of m.citations) {
      const a = document.createElement('a');
      a.href = ref.url;
      a.textContent = ref.title;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.addEventListener('click', e => e.stopPropagation());
      line.append(a, ' ');
    }
    li.append(line);
  };
  atlas.siteKey = (app, d) => {
    const box = document.createElement('div');
    box.className = 'site-key';
    const title = document.createElement('p');
    title.textContent = d.key === 'shang' ? '同期遗址对照 · 不划疆界' : '古都与史事地点 · 不划疆界';
    box.append(title);
    const links = document.createElement('div');
    links.className = 'site-key-links';
    for (const site of d.settlements) {
      if (app.year < site.appear || app.year >= site.vanish) continue;
      const b = document.createElement('button');
      b.textContent = site.ancient;
      b.type = 'button';
      b.title = site.modern + ' · ' + site.remark;
      b.onclick = () => {
        app.stopAutoplay();
        app._panToward(...site.coord);
        const desc = document.createElement('p');
        desc.className = 'site-key-place';
        desc.setAttribute('role','status');
        const a = document.createElement('a');
        a.href = site.citation;
        a.textContent = site.chronicle ? '遗址资料' : '出处';
        if (site.citationTitle) a.title = site.citationTitle;
        a.target = '_blank';
        a.rel = 'noopener';
        desc.append(site.modern + ' · ' + site.remark + ' ',a);
        if (site.chronicle) {
          const text = document.createElement('a');
          text.href = site.chronicle;
          text.title = site.chronicleTitle;
          text.target = '_blank';
          text.rel = 'noopener';
          text.textContent = '史籍';
          desc.append(' · ', text);
        }
        box.querySelector('.site-key-place')?.remove();
        box.append(desc);
      };
      links.append(b);
    }
    box.append(links);
    app.mapKey.append(box);
  };
  atlas.camera = app => {
    // The reader opens after the initial camera calculation. Frame the sites,
    // not the pre-layout window, so a short phone map keeps the same geography.
    const [x,y] = app.projector.toScreen(112.4,33.7);
    const w = 278, h = 163;
    return {x:x - w/2, y:y - h/2, w,h, zoom:1000/w};
  };
})();
