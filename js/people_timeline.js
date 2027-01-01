/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
/* Pure year matching shared by the reading pane and its regression tests. */
(function (host) {
  'use strict';
  // The list and an open article use the same rules, including undated lives.
  function preferredYear(p) {
    if (!p) return null;
    if (Object.hasOwn(p,'openYear')) return p.openYear;
    if (p.witness_period) return p.reign_spans?.[0]?.from ?? p.witness_period.start;
    return p.life_story?.works[0]?.year ?? p.reign_spans?.[0]?.from ??
      p.events.find(e => e.year != null)?.year ?? p.atlas?.entries.find(e => e.year !== p.birth)?.year ?? p.filter_start;
  }
  function attested(p) {
    if (p.bounds) return p.bounds;
    const dates = [...(p.life_story?.chapters || []), ...p.events]
      .filter(c => !c.context && !c.estimated && Number.isInteger(c.year)).map(c => c.year);
    return dates.length ? [Math.min(...dates), Math.max(...dates)] : [];
  }
  // Style names and studio names sit in the facts of a biography. On a single
  // line they would push out what the person actually did.
  function identityLine(p) {
    const short = p.brief?.replace(/^(?:(?:名|字|号|姓|本名|原名)[^，。；]{1,9}，)+/u,'');
    return short && short.length > 5 ? short : p.brief;
  }
  // How much this edition can say about a person: chapters, works, appraisals and ties. It
  // stands in for prominence, so that a long list opens with the best documented lives.
  function weigh(p) {
    const life = p.life_story;
    return (life ? life.chapters.length + 2*life.works.length + 3*(life.appraisals?.length || 0) : 0) +
      (p.connections?.length || 0) + (p.portrait_available ? 2 : 0);
  }
  // A temple name such as 太祖 fits several rulers at once. Only a name that
  // points to one person may put somebody into the story of an event.
  const TEMPLE = /^(?:.祖|.宗|.帝|.王|太上皇|太子|皇帝|天子|皇后|太后|国师|丞相)$/u;
  function mentioned(p, text) {
    let first = Infinity;
    for (const name of [p.name,p.personal_name,...(p.aliases || [])]) {
      if (!name || name.length < 2 || TEMPLE.test(name)) continue;
      const i = text.indexOf(name);
      if (i >= 0 && i < first) first = i;
    }
    return first;
  }
  // These fields are the sole inputs to the list, chronology and ranking.
  // Never expose citations, chapter bodies or work transcriptions in this file.
  function brief(p) {
    const {id, name, personal_name, aliases, birth, death, filter_start, filter_end, profile_level, succession_order} = p;
    // The list answers "who is this?". The narrative opening stays in the article.
    const bio = identityLine(p) || p.bio;
    const row = {id, name, personal_name, aliases, birth, death, bio, filter_start, filter_end, profile_level,
      succession_order, openYear:preferredYear(p) ?? null, weight:weigh(p)};
    if (p.reading_groups?.length) row.groupTitles = p.reading_groups.map(g=>g.title);
    if (p.approximate_dates) row.approximate_dates = true;
    if (p.disputed_dates) row.disputed_dates = true;
    if (p.year_filter_reliable === false) row.year_filter_reliable = false;
    if (p.portrait_available) {
      row.portrait_available = true;
      row.portrait = p.portrait_preview || p.portrait;
      if (p.historical_portrait) row.historical_portrait = {display_type:p.historical_portrait.display_type};
      row.portrait_kind = p.portrait_kind;
    }
    if (p.birth == null && p.death == null) row.bounds = attested(p);
    if (p.witness_period) {
      const {start,end,label}=p.witness_period;
      row.witness_period={start,end,label};
    }
    if (p.reign_spans?.length) row.reign_spans = p.reign_spans.map(({era})=>({era}));
    if (p.supplement) row.hasSupplement = true;
    if (p.life_story) row.hasLife = true;
    if (p.atlas) row.atlas = {key:p.atlas.key};
    return row;
  }
  // Reuse the atlas's OpenCC table in the Node packer. The browser gets only
  // the pairs, so lookup is independent of the lazy map locale or a CDN.
  function alphabet(catalog) {
    if (catalog.searchForms) return catalog.searchForms;
    if (typeof module !== 'undefined') require('./zh_hant.js');
    const chars = globalThis.ZH_HANT_CONV?.CHAR_T2S || {};
    return Object.entries({...chars, '鞵':'鞋','牀':'床','谿':'溪','羣':'群','呉':'吴','爲':'为','髙':'高'})
      .map(([from,to])=>from + (chars[to] || to)).join('');
  }
  // Original text remains unchanged. Retain UTF-16 offsets for exact display,
  // including supplementary plane characters and removed punctuation.
  function matcher(forms) {
    const table = Object.create(null);
    for (let i=0;i<forms.length;i+=2) table[forms[i]]=forms[i+1];
    const skip = /[\s\p{P}\u200b\ufeff]/u;
    function normalize(text, offsets) {
      let value = '', pos = 0;
      for (const ch of text || '') {
        const start = pos;
        pos += ch.length;
        if (skip.test(ch)) continue;
        const part = table[ch] || ch.toLowerCase();
        if (offsets) for (let i=0;i<part.length;i++) offsets.push([start,pos]);
        value += part;
      }
      return value;
    }
    function locate(text, term) {
      const needle = normalize(term);
      if (!needle) return null;
      const offsets = [];
      const i = normalize(text,offsets).indexOf(needle);
      if (i<0) return null;
      return [offsets[i][0],offsets[i+needle.length-1][1]];
    }
    function prepare(rows) {
      return rows.map(([title,year,text],index) =>
        ({title,year,text,index,key:normalize(title),body:normalize(text)}));
    }
    function match(items, q) {
      if (!items || q.length<2) return null;
      const titled = items.find(w=>w.key===q) || items.find(w=>w.key.includes(q));
      const w = titled || items.find(w=>w.body.includes(q));
      if (!w) return null;
      const {title,year,index,text}=w;
      const hit = locate(text,q);
      let preview = '';
      if (hit) {
        const before = [...text.slice(0,hit[0])], after = [...text.slice(hit[1])];
        preview = ((before.length>8?'…':'')+before.slice(-8).join('')+text.slice(...hit)+after.slice(0,14).join('')+
          (after.length>14?'…':'')).replace(/\s+/g,' ');
      }
      return {index,year,title,preview,priority:titled ? 0 : 1};
    }
    return {normalize,prepare,match,locate};
  }
  // The directory travels as columns, a quarter smaller than the same rows with their keys
  // repeated. A column names what stands for an absent field. See scripts/pack_people.cjs.
  function rowsOf({size,columns}) {
    const rows = Array.from({length:size},() => ({}));
    for (const [key,values,absent] of columns)
      values.forEach((value,i) => { if (absent === undefined || value !== absent) rows[i][key] = value; });
    return rows;
  }
  function expand(catalog) {
    if (!catalog.people?.columns) return catalog;
    const people = rowsOf(catalog.people), {ranks,sections} = catalog.moments;
    for (const p of people) {
      const list = p.moments;
      p.moments = [];
      let at = 0;
      for (let i=0;i<list.length;i+=3) {
        const place = list[i+2];
        at += list[i];
        p.moments.push([at,null,...ranks[list[i+1]],
          place < 0 ? null : sections[place%10]+(sections[place%10].endsWith('-') ? Math.floor(place/10) : '')]);
      }
    }
    const id = i => people[i].id, each = (rows,make) => Object.fromEntries(Object.entries(rows).map(([y,row]) => [y,make(row)]));
    const {moments,...rest} = catalog;
    return {...rest, people,
      era_registry:rowsOf(catalog.era_registry).map(({person,...era}) => ({...era,person_id:id(person)})),
      chronicle_picks:each(catalog.chronicle_picks,row => row.map(id)),
      read_together:each(catalog.read_together,([title,...list]) => ({title, entries:list.flatMap((n,i) =>
        i%2 ? [] : [{id:id(n), ...(list[i+1] > 0 ? {chapter:list[i+1]} : {work:-list[i+1]})}])}))};
  }
  function build(catalog) {
    catalog = expand(catalog);
    const byId = new Map(catalog.people.map(p => [p.id, p]));
    const periods = new Map(catalog.periods.map(p => [p.id, p.name]));
    const searchForms = alphabet(catalog);
    const {normalize,prepare,match,locate} = matcher(searchForms);
    const compact = catalog.readerVersion === 1;
    let proseReady = !compact, worksReady = !compact;
    const workRows = new Map();
    // The raw excerpts stay in the on-demand index. The slim directory
    // carries neither the original passages nor a second normalized copy.
    function preparePassages(rows) {
      if (!Array.isArray(rows) || !rows.every(r=>Array.isArray(r) && r.length===4 &&
          typeof r[0]==='string' && (r[1]===null || Number.isInteger(r[1])) &&
          typeof r[2]==='string' && Number.isInteger(r[3]) && r[3]>=0 && r[3]<9999))
        throw Error('Invalid source excerpts');
      return prepare(rows).map((r,i)=>({...r,key:'',index:rows[i][3]}));
    }
    function attachWorks(items, partial=false) {
      const rows = new Map();
      for (const [id,works] of Object.entries(items)) {
        if (!byId.has(id) || !Array.isArray(works) ||
            !works.every(w=>Array.isArray(w) && typeof w[0]==='string' && typeof w[2]==='string'))
          throw Error('Work index incomplete');
        rows.set(id,prepare(works));
      }
      if (catalog.workCount && [...rows.values()].reduce((n,a)=>n+a.length,0)!==catalog.workCount)
        throw Error('Work index incomplete');
      for (const [id,works] of rows) workRows.set(id,works);
      worksReady = !partial;
    }
    function attachLonger(items) {
      const gaps = new Set();
      for (const [id,works] of workRows) for (const w of works) {
        if (!w.text) gaps.add(id+'#'+w.index);
      }
      if (!gaps.size || !Array.isArray(items)) throw Error('Incomplete long works');
      const updates=[];
      for(const [id,i,body] of items) {
        if (!Number.isInteger(i) || typeof body!=='string' || !body || !gaps.delete(id+'#'+i)) throw Error('Invalid text index');
        updates.push([workRows.get(id)[i],body]);
      }
      if (gaps.size) throw Error('Incomplete long works');
      for (const [w,body] of updates) {
        w.text=body;
        w.body=normalize(body);
      }
      worksReady=true;
    }
    function collectWorks() {
      return Object.fromEntries(catalog.people.filter(p=>p.life_story?.works.length).map(p=>[p.id,
        p.life_story.works.map(w=>[w.title,w.year ?? null,w.full_text || ''])]));
    }
    if (!compact) attachWorks(collectWorks());
    const entries = catalog.people.map(person => {
      if (compact) {
        const moments = new Map(person.moments.map(([year,text,priority,kind,section]) =>
          [year,{text,priority,kind,section:section ?? undefined}]));
        return {person, moments};
      }
      const p = person;
      const moments = new Map();
      function add(y, text, priority, kind='life', section) {
        if (!Number.isInteger(y) || !y || (moments.get(y)?.priority ?? 99) <= priority) return;
        moments.set(y, {text, priority, kind, section});
      }
      for (const [i,w] of (p.life_story?.works || []).entries()) {
        add(w.year, '《' + w.title + '》', 0, 'life', '#life-work-' + i);
      }
      for (const [i,w] of (p.poems || []).entries()) {
        add(w.year, '《' + w.title + '》', 0, 'life', '#poem-' + i);
      }
      // A dated chapter has a direct source and an anchor in the biography.
      // Keep the atlas route available, with its own wording, under 行迹.
      for (const [i,c] of (p.life_story?.chapters || []).entries()) {
        const estimated = c.year < -841 || /^约|卒年有异说|系年有异说/.test(c.time_label);
        add(c.year, c.place + ' · ' + c.title, 1, estimated ? 'estimated' : 'life', '#life-chapter-' + i);
      }
      for (const [i,e] of (p.atlas?.entries || []).entries()) {
        add(e.year, e.place + ' · ' + (e.edition?.text.split('。')[0] || e.text.split('：')[0]), e.kind === 'J' ? 2 : 4,
          e.kind === 'J' ? 'journey' : 'context', '#atlas-event-' + i);
      }
      if (p.profile_level === 'curated_biography') {
        for (const [i,e] of p.events.entries()) {
          const estimated = e.estimated || e.year_label?.startsWith('约');
          add(e.year, e.text, 3, e.context?'context':estimated?'estimated':'life', '#reading-event-' + i);
        }
      }
      for (const e of p.period_events || []) {
        add(e.year, e.text, 3.1 + e.order / 100, e.year < -841 ? 'period' : 'context', '#chronicle-year');
      }
      for (const [i,e] of (p.connections || []).entries()) {
        add(e.year, e.name + ' · ' + e.kind + '。' + e.text, 3.5,
          e.year < -841 ? 'estimated' : 'connection', '#connection-' + i);
      }
      if (['reference', 'pinned_reference'].includes(p.date_status)) {
        const certainty = p.disputed_dates ? '（一说）' : p.approximate_dates ? '（约）' : '（参考系年）';
        add(p.death, '卒年' + certainty, 4, 'date');
        add(p.birth, '生年' + certainty, 8, 'date');
      }
      const index = normalize([p.name, ...p.aliases, ...p.periods.map(id => periods.get(id)), p.faction,
        ...p.roles, p.personal_name, p.brief, p.bio, ...(p.reign_spans || []).map(r => r.era),
        ...(p.life_story?.works || []).flatMap(w => [w.title,w.quote,w.context]), ...(p.poems || []).map(w => w.title),
        ...p.events.map(e=>e.text), ...(p.atlas?.entries || []).flatMap(e=>e.edition?[e.text,e.edition.text]:[e.text]),
        p.life_story?.title, p.life_story?.intro, p.life_story?.legacy, p.life_story?.culture,
        ...(p.life_story?.chapters || []).flatMap(c => [c.title,c.place,c.time_label,c.text]),
        ...(p.life_story?.appraisals || []).flatMap(v => [v.author,v.text,v.passage,v.reading]),
        p.supplement?.text, ...Object.values(p.facts || p.supplement?.wikipedia?.facts || {})].join('|'));
      const raw = (p.life_story?.chapters || []).flatMap((c,i) =>
        c.passage ? [[c.title,c.year ?? null,c.passage.text,i]] : []);
      return {person, moments, index, raw, passages:preparePassages(raw)};
    });
    const byEntry = new Map(entries.map(entry=>[entry.person.id,entry]));
    // Group titles are a way to find the complete reading list. They are
    // not alternate names or evidence that the members met one another.
    const exact = new Set();
    const groups = new Map();
    const keys = new Map(catalog.people.map(p=>{
      const titles = p.groupTitles || (p.reading_groups || []).map(g=>g.title);
      for (const title of titles) {
        const k=normalize(title);
        if (!groups.has(k)) groups.set(k,{title,ids:new Set(),start:Infinity});
        const item=groups.get(k);
        item.ids.add(p.id);
        item.start=Math.min(item.start,p.filter_start ?? Infinity);
      }
      const names = [p.name,p.personal_name,...p.aliases,...titles].map(name=>normalize(name));
      for (const name of names) if (name) exact.add(name);
      return [p.id,names];
    }));
    const identifies = term => exact.has(normalize(term));
    function attachLabels(volume, items) {
      const people = catalog.people.filter(p=>p.volume===volume);
      if (!people.length || !Array.isArray(items) || people.length !== items.length ||
          new Set(items.map(row=>row?.[0])).size !== items.length) throw Error('Invalid caption count');
      for (const [id,bio,lines] of items) {
        const p=byId.get(id);
        if (p?.volume!==volume || typeof bio!=='string' || !Array.isArray(lines) ||
            lines.length!==p.moments.length || !lines.every(s=>typeof s==='string'))
          throw Error('Invalid captions');
      }
      for (const [id,bio,lines] of items) {
        const {person,moments}=byEntry.get(id);
        person.bio=bio;
        person.moments.forEach((m,i)=>{
          m[1]=lines[i];
          moments.get(m[0]).text=lines[i];
        });
      }
    }
    function pack() {
      if (compact) throw Error('Full records required');
      const {periods,era_registry,thrones,chronicle_picks,read_together,calendar_notes} = catalog;
      const people = entries.map(({person,moments})=>({
        ...brief(person),
        moments: [...moments].map(([y,m])=>[y,m.text,m.priority,m.kind,m.section])
      }));
      return {
        directory:{readerVersion:1,periods,era_registry,thrones,chronicle_picks,read_together,calendar_notes,people,
          searchForms,workCount:[...workRows.values()].reduce((n,a)=>n+a.length,0)},
        works:collectWorks(),
        search:Object.fromEntries(entries.map(({person,index,raw})=>[person.id,raw.length ? [index,raw] : index]))
      };
    }
    function attachSearch(texts) {
      const next = entries.map(({person})=>{
        const value = texts[person.id];
        if (typeof value==='string') return {index:value,passages:[]};
        if (!Array.isArray(value) || value.length!==2 || typeof value[0]!=='string')
          throw Error('Search data incomplete');
        return {index:value[0],passages:preparePassages(value[1])};
      });
      entries.forEach((entry,i)=>Object.assign(entry,next[i]));
      proseReady = true;
    }
    // Who sat on a throne. The era registry counts from the first full year of a
    // reign and leaves out most regional courts, so a second list fills in both.
    const thrones = new Map();
    const MAIN = ['参考纪年','周王纪年','王年推定'];
    function enthrone(id, from, to, main, title) {
      if (!thrones.has(id)) thrones.set(id,[]);
      thrones.get(id).push({from,to,tier:main ? 0 : 1,title});
    }
    for (const r of catalog.era_registry) enthrone(r.person_id,r.from,r.to,MAIN.includes(r.track));
    for (const row of catalog.thrones || []) enthrone(...row);
    // 0 the court whose calendar the map follows, 1 every other court, 2 a ruler who has
    // already stepped down. An heir is not a ruler yet, and the dead no longer rule.
    function throneOf(p, year) {
      const spans = thrones.get(p.id);
      if (!spans || (p.death != null && year > p.death)) return null;
      let seat = null, past = false;
      for (const s of spans) {
        // The year of death still belongs to the reign when the next era began at once.
        const last = s.to === p.death-1 || (s.to === -1 && p.death === 1) ? p.death : s.to;
        if (s.from <= year && year <= last) {
          if (!seat || s.tier < seat.tier || (s.tier === seat.tier && s.from < seat.from)) seat = s;
        } else if (last < year) past = true;
      }
      return seat || (past ? {tier:2, from:year} : null);
    }
    function byThrone(a, b) {
      if (!a.throne || !b.throne) return a.throne ? -1 : b.throne ? 1 : 0;
      return a.throne.tier-b.throne.tier ||
        (a.throne.tier === 0 ? a.throne.from-b.throne.from : (b.p.weight ?? weigh(b.p))-(a.p.weight ?? weigh(a.p)));
    }
    function at(year, query = '', partial = false, namesOnly = false) {
      if (!Number.isInteger(year) || year === 0) return [];
      const q = normalize(query);
      const group = namesOnly && groups.get(q);
      if (q && !(proseReady && worksReady) && !namesOnly && !partial) throw Error('Search data not loaded');
      const rulers = new Map();
      for (const r of catalog.era_registry) {
        if (r.from > year || year > r.to) continue;
        const rows = rulers.get(r.person_id) || [];
        if (!rows.some(row => row.era === r.era)) rows.push(r);
        rulers.set(r.person_id, rows);
      }
      const results = [];
      for (const {person:p, moments, index, passages} of entries) {
        const reigns = rulers.get(p.id) || [];
        const moment = moments.get(year);
        // A discontinuous reign cannot stand in for a lifespan. A dated work may
        // establish a single year even when no biographical interval is known.
        const reignOnly = p.profile_level === 'sourced_reference_card' && p.birth == null && p.reign_spans?.length;
        const period = p.witness_period;
        const inPeriod = period && period.start <= year && year <= period.end;
        const present = reigns.length || moment || inPeriod || (!reignOnly && p.year_filter_reliable !== false &&
          p.filter_start != null && p.filter_end != null && p.filter_start <= year && year <= p.filter_end);
        let reading = null;
        if (q) {
          const identity = keys.get(p.id).some(s=>s.includes(q));
          if (namesOnly && (group ? !group.ids.has(p.id) : !identity)) continue;
          if (!identity) reading = match(workRows.get(p.id),q);
          if (!identity && !reading && passages?.length) {
            const source = match(passages,q);
            if (source) reading = {...source,kind:'passage',priority:2};
          }
          if (!identity && !reading && !index?.includes(q)) continue;
        } else if (!present || query.trim()) continue;
        // An era may continue under a successor. Preserve the calendar
        // reference, but do not recommend a dead ruler as a living peer.
        const inheritedEra = !!reigns.length && p.death != null && year > p.death;
        const rank = q && keys.get(p.id)[0] === q ? -2 : q && keys.get(p.id).includes(q,2) ? -1 :
          reading ? -0.75+reading.priority/4 : inheritedEra ? 10 : moment?.priority ?? (reigns.length ? 5 : p.hasLife || p.life_story ? 6 : p.atlas ? 7 : inPeriod ? 9 : 8);
        results.push({p, moment, reigns, rank, inheritedEra, reading, throne:throneOf(p,year)});
      }
      // A search keeps its own order. A period opens with those who ruled it.
      return results.sort((a,b) => (q ? 0 : byThrone(a,b)) || a.rank - b.rank || (a.p.filter_start ?? 9999) - (b.p.filter_start ?? 9999)
        || (a.p.succession_order ?? 999) - (b.p.succession_order ?? 999)
        || a.p.name.localeCompare(b.p.name,'zh-CN'));
    }
    // The people of an event: named in its headline, or listed with the turning point. Then
    // whoever else has a dated record of that very year.
    function cast(rows, text='', ids=new Set()) {
      const found = [];
      for (const row of rows) {
        if (row.inheritedEra) continue;
        const i = mentioned(row.p,text);
        if (i < Infinity || ids.has(row.p.id)) found.push([Math.min(i,text.length),row]);
      }
      return found.sort((a,b)=>a[0]-b[0]).map(([,row])=>row);
    }
    const onRecord = row => !row.inheritedEra && ['life','journey','connection'].includes(row.moment?.kind);
    // Everyone else, in an order that does not depend on the year. As the timeline
    // advances, a name moves only when somebody is born or dies.
    function company(rows, year) {
      const minor = ({p}) => p.birth != null && year - p.birth < 14 ? 1 : 0;
      return [...rows].sort((a,b) => a.inheritedEra-b.inheritedEra || byThrone(a,b) || minor(a)-minor(b) ||
        (b.p.weight ?? 0)-(a.p.weight ?? 0) || (a.p.filter_start ?? 9999)-(b.p.filter_start ?? 9999) ||
        a.p.name.localeCompare(b.p.name,'zh-CN'));
    }
    function readingsAt(year) {
      const rows = at(year).filter(row => !row.inheritedEra);
      const dated = rows.filter(r => r.moment && !['period','date','estimated'].includes(r.moment.kind));
      // Only move named readings to the front if the biography still has a
      // record for this exact year. Do not change the master list's order.
      const picks = catalog.chronicle_picks?.[year] || [];
      const selected = picks.map(id => dated.find(r => r.p.id === id)).filter(Boolean);
      return {
        dated: dated.length > 0,
        names: selected.concat((dated.length ? dated : rows).filter(r => !selected.includes(r))).slice(0,5).sort(byThrone)
      };
    }
    const groupTitles = [...groups.values()].sort((a,b)=>a.start-b.start).map(g=>g.title);
    return {at, byId, readingsAt, cast, company, onRecord, identifies, groupTitles, pack, attachSearch, attachWorks, attachLonger, attachLabels, locate,
      get worksReady() {return worksReady;}, get proseReady() {return proseReady;},
      get searchable() {return worksReady && proseReady;} };
  }
  build.attested = attested;
  build.expand = expand;
  build.identityLine = identityLine;
  build.preferredYear = preferredYear;
  if (typeof module !== 'undefined') module.exports = build;
  else host.buildPeopleTimeline = build;
})(typeof window !== 'undefined' ? window : null);
