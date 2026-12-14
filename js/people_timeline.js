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
      function add(y, text, priority, kind='life') {
        if (!Number.isInteger(y) || !y || (moments.get(y)?.priority ?? 99) <= priority) return;
        moments.set(y, {text, priority, kind});
      }
      for (const w of [...(p.life_story?.works || []), ...(p.poems || [])]) add(w.year, '《' + w.title + '》', 0);
      for (const e of p.atlas?.entries || []) {
        add(e.year, e.place + ' · ' + e.text.split('：')[0], e.kind === 'J' ? 1 : 4, e.kind === 'J' ? 'journey' : 'context');
      }
      for (const c of p.life_story?.chapters || []) {
        add(c.year, c.place + ' · ' + c.title, 2, c.year < -841 ? 'estimated' : 'life');
      }
      if (p.profile_level === 'curated_biography') {
        for (const e of p.events) add(e.year, e.text, 3, e.context?'context':e.estimated?'estimated':'life');
      }
      for (const e of p.period_events || []) {
        add(e.year, e.text, 3.1 + e.order / 100, e.year < -841 ? 'period' : 'context');
      }
      for (const e of p.connections || []) {
        add(e.year, e.name + ' · ' + e.kind + '。' + e.text, 3.5, e.year < -841 ? 'estimated' : 'connection');
      }
      if (p.date_status === 'reference') {
        add(p.death, '卒于这一年', 4);
        add(p.birth, '生于这一年', 8);
      }
      const index = normalize([p.name, ...p.aliases, ...p.periods.map(id => periods.get(id)), p.faction,
        ...p.roles, ...(p.reign_spans || []).map(r => r.era),
        ...(p.life_story?.works || []).map(w => w.title), ...(p.poems || []).map(w => w.title)].join('|'));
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
        const rank = q && normalize(p.name) === q ? -2 : q && p.aliases.some(a => normalize(a) === q) ? -1 :
          moment?.priority ?? (reigns.length ? 5 : p.life_story ? 6 : p.atlas ? 7 : inPeriod ? 9 : 8);
        results.push({p, moment, reigns, rank});
      }
      return results.sort((a,b) => a.rank - b.rank || (a.p.filter_start ?? 9999) - (b.p.filter_start ?? 9999)
        || (a.p.succession_order ?? 999) - (b.p.succession_order ?? 999)
        || a.p.name.localeCompare(b.p.name,'zh-CN'));
    }
    return {at, byId};
  }
  if (typeof module !== 'undefined') module.exports = build;
  else host.buildPeopleTimeline = build;
})(typeof window !== 'undefined' ? window : null);
