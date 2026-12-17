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
  // These fields are the sole inputs to the list, chronology and ranking.
  // Never expose citations, chapter bodies or work transcriptions in this file.
  function brief(p) {
    const {id, name, personal_name, aliases, birth, death, bio, filter_start, filter_end, profile_level, succession_order} = p;
    const row = {id, name, personal_name, aliases, birth, death, bio, filter_start, filter_end, profile_level,
      succession_order, openYear:preferredYear(p) ?? null};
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
  function build(catalog) {
    const byId = new Map(catalog.people.map(p => [p.id, p]));
    const periods = new Map(catalog.periods.map(p => [p.id, p.name]));
    const searchForms = alphabet(catalog);
    const {normalize,prepare,match,locate} = matcher(searchForms);
    const compact = catalog.readerVersion === 1;
    let proseReady = !compact, worksReady = !compact;
    const workRows = new Map();
    function attachWorks(items) {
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
      worksReady = true;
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
        ...p.roles, p.personal_name, p.bio, ...(p.reign_spans || []).map(r => r.era),
        ...(p.life_story?.works || []).flatMap(w => [w.title,w.quote,w.context]), ...(p.poems || []).map(w => w.title),
        ...p.events.map(e=>e.text), ...(p.atlas?.entries || []).flatMap(e=>e.edition?[e.text,e.edition.text]:[e.text]),
        p.life_story?.title, p.life_story?.intro, p.life_story?.legacy, p.life_story?.culture,
        ...(p.life_story?.chapters || []).flatMap(c => [c.title,c.place,c.time_label,c.text]),
        ...(p.life_story?.appraisals || []).flatMap(v => [v.author,v.text,v.passage,v.reading]),
        p.supplement?.text, ...Object.values(p.supplement?.wikipedia?.facts || {})].join('|'));
      return {person, moments, index};
    });
    function pack() {
      if (compact) throw Error('Full records required');
      const {periods,era_registry,chronicle_picks,read_together,calendar_notes} = catalog;
      const people = entries.map(({person,moments})=>({
        ...brief(person),
        moments: [...moments].map(([y,m])=>[y,m.text,m.priority,m.kind,m.section])
      }));
      return {
        directory:{readerVersion:1,periods,era_registry,chronicle_picks,read_together,calendar_notes,people,
          searchForms,workCount:[...workRows.values()].reduce((n,a)=>n+a.length,0)},
        works:collectWorks(),
        search:Object.fromEntries(entries.map(({person,index})=>[person.id,index]))
      };
    }
    function attachSearch(texts) {
      if (!entries.every(({person})=>typeof texts[person.id] === 'string')) throw Error('Search data incomplete');
      for (const entry of entries) entry.index = texts[entry.person.id];
      proseReady = true;
    }
    function at(year, query = '', partial = false) {
      if (!Number.isInteger(year) || year === 0) return [];
      const q = normalize(query);
      if (q && !(proseReady && worksReady) && !partial) throw Error('Search data not loaded');
      const rulers = new Map();
      for (const r of catalog.era_registry) {
        if (r.from > year || year > r.to) continue;
        const rows = rulers.get(r.person_id) || [];
        if (!rows.some(row => row.era === r.era)) rows.push(r);
        rulers.set(r.person_id, rows);
      }
      const results = [];
      for (const {person:p, moments, index} of entries) {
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
          const identity = [p.name,p.personal_name,...p.aliases].some(s=>s && normalize(s).includes(q));
          if (!identity) reading = match(workRows.get(p.id),q);
          if (!identity && !reading && !index?.includes(q)) continue;
        } else if (!present || query.trim()) continue;
        // An era may continue under a successor. Preserve the calendar
        // reference, but do not recommend a dead ruler as a living peer.
        const inheritedEra = !!reigns.length && p.death != null && year > p.death;
        const rank = q && normalize(p.name) === q ? -2 : q && p.aliases.some(a => normalize(a) === q) ? -1 :
          reading ? -0.75+reading.priority/4 : inheritedEra ? 10 : moment?.priority ?? (reigns.length ? 5 : p.hasLife || p.life_story ? 6 : p.atlas ? 7 : inPeriod ? 9 : 8);
        results.push({p, moment, reigns, rank, inheritedEra, reading});
      }
      return results.sort((a,b) => a.rank - b.rank || (a.p.filter_start ?? 9999) - (b.p.filter_start ?? 9999)
        || (a.p.succession_order ?? 999) - (b.p.succession_order ?? 999)
        || a.p.name.localeCompare(b.p.name,'zh-CN'));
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
        names: selected.concat((dated.length ? dated : rows).filter(r => !selected.includes(r))).slice(0,5)
      };
    }
    return {at, byId, readingsAt, pack, attachSearch, attachWorks, locate,
      get worksReady() {return worksReady;}, get proseReady() {return proseReady;},
      get searchable() {return worksReady && proseReady;} };
  }
  build.attested = attested;
  build.preferredYear = preferredYear;
  if (typeof module !== 'undefined') module.exports = build;
  else host.buildPeopleTimeline = build;
})(typeof window !== 'undefined' ? window : null);
