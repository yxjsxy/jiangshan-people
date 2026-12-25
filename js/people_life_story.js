/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
/* Literary life chapters: sourced history, editorial reading, and cultural reception stay distinct. */
(() => {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const centers = {'长安':[108.94,34.34],'开封':[114.31,34.80],'苏州':[120.59,31.30],
    '黄州':[114.87,30.45],'成都':[104.07,30.67],'柳州':[109.42,24.33],'扬州':[119.42,32.39],
    '杭州':[120.15,30.27],'临安':[120.15,30.27],'镇江':[119.43,32.19],'儋州':[109.58,19.52],
    '惠州':[114.42,23.11],'桂林':[110.29,25.27],'郴州':[113.02,25.77],'江州':[115.99,29.71],
    '南京':[118.80,32.06],'北京':[116.41,39.90],'洛阳':[112.45,34.62],'永州':[111.61,26.42],
    '眉山':[103.83,30.05],'密州':[119.41,35.99],'徐州':[117.28,34.21],'湖州':[120.09,30.89],'常州':[119.97,31.81],'秦州':[105.72,34.58],'同谷':[105.73,33.74],'嘉州':[103.76,29.58],'夔州':[109.47,31.02],'江陵':[112.19,30.35],'上饶':[117.94,28.45],'绍兴':[120.58,30.00],'荥阳':[113.38,34.79],'襄阳':[112.14,32.04]};

  // Only use reviewed town matches, never a fuzzy match against the map's
  // current year. The reader might have moved to a different chapter/era.
  const additions = [
    ['建业','南京'], ['建康','南京'], ['金陵','南京'], ['江宁','南京'],
    ['汴京','开封'], ['汴州','开封'], ['汴梁','开封'], ['大梁','开封'],
    ['平城','大同'], ['晋阳','太原'], ['太原','太原'], ['大都','北京'],
    ['蓟','北京'], ['北平','北京'], ['京口','镇江'], ['江都','扬州'],
    ['临淄','淄博'], ['邯郸','邯郸'], ['彭城','徐州'], ['咸阳','咸阳'],
    ['许','许昌','许县 许都 许昌'], ['邺城','邯郸·临漳','邺 邺城'],
    ['新郑','新郑'], ['曲阜','济宁·曲阜'], ['汉中','汉中'],
    ['南郑','汉中'], ['宛','南阳','宛 宛城'], ['寿春','淮南·寿县'],
    ['寿阳','淮南·寿县'], ['寻阳','九江'], ['平阳','临汾'], ['合肥','合肥'],
    ['广州','广州'], ['番禺','广州'], ['姑臧','武威'], ['襄平','辽阳']
  ];
  let towns;
  function chapterTowns(person) {
    if (!towns && window.DYNASTY_DATA) {
      towns = new Map();
      const gazette = window.DYNASTY_DATA.flatMap(d=>d.settlements || []);
      for (const [ancient,modern,labels=ancient] of additions) {
        const city = gazette.find(s=>s.ancient===ancient && s.modern===modern);
        if (city) for (const name of labels.split(' ')) towns.set(name,city);
      }
    }
    return name => {
      const city = towns?.get(name);
      if (city) return city;
      if (name==='武昌') {
        const old = person.periods.some(k=>['sanguo','jin','nanbei'].includes(k));
        const modern = old ? '鄂州' : person.periods.includes('ming') ? '武汉' : '';
        return modern && window.DYNASTY_DATA?.flatMap(d=>d.settlements || [])
          .find(s=>s.ancient===name && s.modern===modern);
      }
      if (name==='江州') return person.periods.includes('sanguo') ?
        {coord:[106.58,29.56],modern:'重庆'} : {coord:centers[name],modern:'九江'};
      if (name==='徐州' && person.periods.includes('sanguo')) return; // territory, not the city
      if (Object.hasOwn(centers,name)) return {coord:centers[name]};
    };
  }
  function locationButton(i, name, city, qualifier='') {
    if (!city) return '';
    const [lng,lat] = city.coord;
    const label = city.modern && city.modern!==name ? '今'+city.modern+'一带' : name+'一带';
    return `<button type="button" data-life-location="${i}" data-lng="${lng}" data-lat="${lat}"
      data-place-label="${esc(label)}" title="${esc(label)}，仅示意大致位置">地图看${esc(name)}${qualifier?` · ${esc(qualifier)}`:''}</button>`;
  }

  function folioMarkup(entry) {
    if (!entry.folios?.length) return '';
    return entry.folios.map(f => `<button type="button" class="folio-launch" data-folio="${esc(f.id)}" aria-haspopup="dialog">
      <span class="folio-crop" aria-hidden="true"><img loading="lazy" decoding="async" fetchpriority="low" src="${esc(f.preview)}" alt=""></span>
      <span><b>${esc(f.title)}</b><small>${f.width > 2 * f.height ? '展卷细读' : '放大看图'} · 查看出处</small></span>
      <svg aria-hidden="true" width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5"/></svg></button>`).join('');
  }

  function workMarkup(work, prose) {
    const anchor = work.index == null ? '' : ` id="life-work-${work.index}"`;
    const jump = Number.isInteger(work.year) ?
      `<button type="button" data-year="${work.year}" class="work-year" title="在地图上对照《${esc(work.title)}》的系年">地图看 ${work.year < 0 ? '前' : ''}${Math.abs(work.year)} 年</button> ` : '';
    return `<section class="life-work"${anchor}><h5>${esc(work.title)}</h5><blockquote>${esc(work.quote)}</blockquote>
      <p>${prose(work.context)}</p>
      ${work.appreciation ? `<div class="work-appreciation"><h6>赏析</h6><p>${prose(work.appreciation)}</p></div>` : ''}
      <p class="life-date-note">${jump}${esc(work.date_note)}</p>
      ${folioMarkup(work)}
      ${work.full_text ? `<details class="life-full-work"><summary>${work.reading_label ? esc(work.reading_label) : work.title.includes('传习录')?'展开这则语录':work.full_text.startsWith('樂府詩集')?'展开所引版本':'展开这篇作品'}</summary><div class="life-original">${esc(work.full_text)}</div></details>` : ''}
      <a href="${esc(work.source.url)}" target="_blank" rel="noopener">${/^展开(画|题|沈|苏|倪|书里|当时|元史)/.test(work.reading_label || '') ? '核对这段记载' : '核对作品原文与版本'} ↗</a>
      ${work.facsimile ? `<a href="${esc(work.facsimile)}" target="_blank" rel="noopener noreferrer">${esc(work.facsimile_label || '查看手稿影像')} ↗</a>` : ''}</section>`;
  }

  // Keep the volume visible. Several chapters compare conflicting passages in
  // the same book. "史記" twice left touch readers guessing which was which.
  function volumeLabel(source) {
    if (!source.url.startsWith('https://zh.wikisource.org/wiki/')) return '';
    const match = decodeURI(source.url).match(/\/wiki\/([^/#?]+)\/卷0*(\d+[上中下]?)/u);
    if (!match) {
      const page = decodeURI(source.url).split('/wiki/')[1]?.split(/[?#]/)[0];
      if (!page) return '';
      if (/^西夏書事\/\d+$/.test(page)) return page.replace('/', ' 卷');
      const shortNames = {
        '天籟集_(四庫全書本)/原序_(王博文)':'天籟集·王博文序',
        '清華大學藏戰國竹簡/系年':'清華簡·系年',
        '經亂離後天恩流夜郎憶舊遊書懷贈江夏韋太守良宰':'贈韋太守良宰',
        '自京赴奉先縣詠懷五百字':'赴奉先詠懷',
        '唐故工部員外郎杜君墓係銘':'杜君墓係銘',
        '亡兄子瞻端明墓誌銘':'子瞻墓誌銘',
        '大唐故婕妤上官氏墓誌銘并序':'上官氏墓誌銘',
        '走馬川行奉送封大夫出師西征':'走馬川行'
      };
      if (shortNames[page]) return shortNames[page];
      const name = page.split(/[_(/]/)[0];
      return name.length <= 10 ? name : name.slice(0,8)+'…';
    }
    const book = match[1].split(/[ _]?\(/)[0];
    const shorter = {'大唐大慈恩寺三藏法師傳':'慈恩傳','四庫全書總目提要':'四庫提要',
      '建炎以來繫年要錄':'繫年要錄','續資治通鑑長編':'長編'};
    return (shorter[book] || book) + ' 卷' + match[2];
  }
  function chapterPassage(person, citation) {
    if (!citation) return '';
    const src = person.sources.find(s=>s.id===citation.source_id);
    if (!src) return '';
    const body = (citation.reading || citation.text).split(citation.locator).map(esc).join(`<mark>${esc(citation.locator)}</mark>`);
    const href = src.url.includes('#') ? src.url : src.url+'#:~:text='+encodeURIComponent(citation.locator);
    return `<details class="chapter-passage"><summary>读原文${citation.reading ? ' · 今加标点' : ''}</summary>
      <blockquote>${body}</blockquote><a href="${esc(href)}" target="_blank" rel="noopener" title="${esc(src.title)}">维基文库 · ${esc(volumeLabel(src) || src.title)} ↗</a></details>`;
  }
  function passage(view) {
    if (!view.passage) return '';
    const body = (view.reading || view.passage).split(view.locator).map(esc).join(`<mark>${esc(view.locator)}</mark>`);
    const note = view.reading ? '<span class="life-date-note"> · 编者句读</span>' : '';
    return `<details class="life-passage"><summary>对读原文${note}</summary><blockquote>${body}</blockquote></details>`;
  }
  function voices(person, prose) {
    const views = person.life_story.appraisals;
    if (!views?.length) return '';
    return `<section class="life-voices" id="life-voices"><h3>${person.life_story.fragmentary?'后人笔下':'历史评价'}</h3>
      ${views.map(v => {
        const source = v.source_id === 'w' ? person.supplement.wikipedia : person.sources.find(s=>s.id===v.source_id);
        return `<section><h4>${esc(v.author)}</h4><p>${prose(v.text)}</p>${passage(v)}
          <a href="${esc(source.url)}" target="_blank" rel="noopener" title="${esc(source.title)}">${esc(volumeLabel(source) || (v.source_id==='w'?'查百科所引资料':'核对出处'))} ↗</a>
          <span class="life-date-note">　查找「${esc(v.locator)}」</span></section>`;
      }).join('')}</section>`;
  }

  window.JiangshanLifeStory = (person, sources, prose=esc) => {
    const story = person.life_story;
    const town = chapterTowns(person);
    // The first source on an older entry can be a reign table. Attribute
    // the synthesis to the texts used to write its biographical chapters.
    const witnesses = new Set(story.chapters.flatMap(c => c.source_ids));
    const impactSources = [...witnesses].filter(id =>
      /^(primary$|chronicle$|history_|book_|life_biography_)/.test(id)).slice(0, 3);
    const knownTitles = new Set(story.works.map(w => w.title));
    const moreWorks = (person.poems || []).filter(w => !knownTitles.has(w.title));
    const works = story.works.map((work,index) => ({...work,index}));
    const appendix = [];
    for (const work of moreWorks) {
      // A work cited in a specific chapter can be read alongside that episode.
      const i = story.chapters.findIndex(c=>c.source_ids.includes(work.source.id));
      if (i === -1) appendix.push(work);
      else works.push({...work, after_chapter:i+1});
    }
    return `<section class="life-story" aria-label="${esc(person.name)}的${story.fragmentary?'史料侧写':'生平'}">
      <ol class="life-chapters">${story.chapters.map((chapter,i) => {
        const locations=[...new Set(chapter.place.split(/[—、]/))];
        // A curated itinerary is authoritative for that episode. In particular,
        // a proposed posting or a place in a poem is not another recorded visit.
        const stations = person.itinerary?.filter(s => s.chapter===i);
        const pins = stations ? stations.map(s =>
          locationButton(i, s.place, s, s.kind==='行迹'?'':s.kind)).join('') :
          locations.map(name=>locationButton(i,name,town(name))).join('');
        return `<li id="life-chapter-${i}"><div class="life-chapter-head"><p class="life-time"><span>${String(i+1).padStart(2,'0')}</span>${esc(chapter.time_label)} · ${esc(chapter.place)}</p><h4>${esc(chapter.title)}</h4></div>
          <p>${prose(chapter.display_text||chapter.text)} ${chapter.study ? `<a href="${esc(chapter.study.url)}" target="_blank" rel="noopener noreferrer">${esc(chapter.study.work)} ↗</a>` : sources(person, chapter.source_ids)}</p>
          ${chapter.reading_note?`<details class="life-reading-note"><summary>考据与阅读说明</summary><p>${esc(chapter.reading_note)}</p></details>`:''}<div class="life-map-actions">${chapter.year != null ? `<button data-year="${chapter.year}">地图看 ${chapter.year < -841 ? '约' : ''}${chapter.year<0?'前'+(-chapter.year):chapter.year} 年</button>` : ''}
          ${pins}${chapterPassage(person,chapter.passage)}</div>
          ${folioMarkup(chapter)}
          ${i===0 && story.scene ? `<figure class="life-scene"><img width="1024" height="1024" src="${esc(story.scene.file)}" alt="${esc(story.scene.alt)}" loading="lazy"><figcaption>${esc(story.scene.caption)}</figcaption></figure>` : ''}
          ${works.filter(w => w.after_chapter === i + 1).map(w => workMarkup(w, prose)).join('')}</li>`;
      }).join('')}</ol>
      <section class="life-aftermath" id="life-impact"><h3>${story.fragmentary?'史料能告诉我们的事':'历史贡献与影响'}</h3><p>${prose(story.legacy)} ${sources(person, impactSources.length ? impactSources : undefined)}</p></section>
      ${(person.further_reading||[]).filter(r=>r.label).map(r=>`<aside class="life-passage">
        <a href="${esc(r.url)}" target="_blank" rel="noopener" title="${esc(r.work)}">${esc(r.label)} ↗</a>
        <p>${esc(r.note)}</p><small>${esc(r.locator)}</small></aside>`).join('')}
      ${voices(person, prose)}
      ${story.culture?`<section class="life-reception"><h3>文化记忆</h3><p>${prose(story.culture)}</p></section>`:''}
      ${appendix.length ? `<h3>再读几篇作品</h3>${appendix.map(w => workMarkup(w, prose)).join('')}` : ''}
    </section>`;
  };

  // The outline uses the same order and anchors as the text. A work with
  // uncertain dating belongs to a chapter, not to an inferred calendar year.
  window.JiangshanLifeStory.outline = story => {
    if (!story || (story.chapters.length < 6 && story.works.length < 2)) return '';
    const works = story.works.map((work,index) => ({...work,index}));
    return `<ol>${story.chapters.map((chapter,i) => `<li>
      <button type="button" data-section="#life-chapter-${i}">
        <span>${String(i+1).padStart(2,'0')}</span>${esc(chapter.title)}</button>
      ${works.filter(w => w.after_chapter===i+1).map(w => `<button type="button"
        class="outline-poem" data-section="#life-work-${w.index}">《${esc(w.title)}》</button>`).join('')}
    </li>`).join('')}</ol>`;
  };

  // Only link names already tied to this person by the editorial index.
  function interleavedText(p) {
    const names = new Map([...(p.connections || []), ...(p.reading_links || [])]
      .filter(c=>c.id!==p.id && c.name.length>1 && /^[\p{Script=Han}·]+$/u.test(c.name))
      .map(c=>[c.name,c.id]));
    if (!names.size) return esc;
    const linked = new Set();
    const tokens = new RegExp('(《[^》]*》|' + [...names.keys()].sort((a,b)=>b.length-a.length).join('|') + ')','g');
    return text => text.split(tokens).map(word => {
      if (!names.has(word) || linked.has(names.get(word))) return esc(word);
      linked.add(names.get(word));
      return `<button class="inline-person" data-related="${esc(names.get(word))}" title="读${esc(word)}的生平">${esc(word)}</button>`;
    }).join('');
  }
  window.JiangshanLifeStory.prose = interleavedText;
  window.JiangshanLifeStory.volumeLabel = volumeLabel;
})();
