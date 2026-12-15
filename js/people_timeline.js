/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
/* Pure year matching shared by the reading pane and its regression tests. */
(function (host) {
  'use strict';
  function build(catalog) {
    const byId = new Map(catalog.people.map(p => [p.id, p]));
    const periods = new Map(catalog.periods.map(p => [p.id, p.name]));
    const normalize = s => s.toLowerCase().replace(/\s/g, '');
    const entries = catalog.people.map(person => {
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
        add(e.year, e.place + ' · ' + e.text.split('：')[0], e.kind === 'J' ? 2 : 4,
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
        ...p.events.map(e=>e.text), ...(p.atlas?.entries || []).map(e=>e.text),
        p.life_story?.title, p.life_story?.legacy, p.life_story?.culture,
        ...(p.life_story?.chapters || []).flatMap(c => [c.title,c.place,c.time_label,c.text]),
        ...(p.life_story?.appraisals || []).flatMap(v => [v.author,v.text,v.passage,v.reading]),
        p.supplement?.text, ...Object.values(p.supplement?.wikipedia?.facts || {})].join('|'));
      return {person, moments, index};
    });
    function at(year, query = '') {
      if (!Number.isInteger(year) || year === 0) return [];
      const q = normalize(query);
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
        if (q ? !index.includes(q) : !present) continue;
        // An era may continue under a successor. Preserve the calendar
        // reference, but do not recommend a dead ruler as a living peer.
        const inheritedEra = !!reigns.length && p.death != null && year > p.death;
        const rank = q && normalize(p.name) === q ? -2 : q && p.aliases.some(a => normalize(a) === q) ? -1 :
          inheritedEra ? 10 : moment?.priority ?? (reigns.length ? 5 : p.life_story ? 6 : p.atlas ? 7 : inPeriod ? 9 : 8);
        results.push({p, moment, reigns, rank, inheritedEra});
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
    return {at, byId, readingsAt};
  }
  if (typeof module !== 'undefined') module.exports = build;
  else host.buildPeopleTimeline = build;
})(typeof window !== 'undefined' ? window : null);
