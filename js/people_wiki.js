/* Jiangshan People edition, added 2026-12-24; upstream credits and licenses: NOTICE. */
/* The at-a-glance layer of a biography and of a period: facts, a dated life,
 * who else was alive, and the turning points around the chosen year.
 * Everything here is derived from the catalog. Nothing is inferred. */

// East Asian reckoning: one at birth. There is no year 0.
export function ageAt(p, y) {
  if (p.birth == null || !Number.isInteger(y) || y < p.birth || (p.death != null && y > p.death)) return null;
  return y - p.birth + (p.birth < 0 && y > 0 ? 0 : 1);
}
export function lifespan(p) {
  if (p.birth == null || p.death == null || p.disputed_dates) return '';
  const age = ageAt(p,p.death);
  return age > 0 && age < 130 ? `${p.approximate_dates ? '约 ' : ''}${age} 岁` : '';
}

export function chronology(p) {
  const rows = [], covered = new Set();
  const add = (year,text,section) => {
    if (!Number.isInteger(year) || !text) return;
    rows.push({year,text,section});
    covered.add(year);
  };
  const life = p.life_story;
  life?.chapters.forEach((c,i) => add(c.year,c.title,'#life-chapter-'+i));
  life?.works.forEach((w,i) => add(w.year,w.title.startsWith('《') ? w.title : '《'+w.title+'》','#life-work-'+i));
  (p.events || []).forEach((e,i) => {
    // A full life prints these entries only beside its supplement.
    const section = !life || p.supplement ? '#reading-event-'+i : null;
    if (e.year != null && !covered.has(e.year)) rows.push({year:e.year,text:e.text,section});
  });
  if (rows.length < 2) return [];
  const years = new Set(rows.map(r=>r.year));
  if (p.birth != null && !years.has(p.birth)) rows.push({year:p.birth,text:'出生',first:true});
  if (p.death != null && !years.has(p.death)) rows.push({year:p.death,text:'去世',last:true});
  return rows.map((r,i)=>({...r,i})).sort((a,b)=>a.year-b.year || a.i-b.i);
}

export function wikiTools({esc, year}) {
  const FACTS = ['字','号','籍贯','谥号','庙号','陵墓'];
  function yearRows(p, rows) {
    let last = null;
    return rows.map(r => {
      const age = p.approximate_dates || p.disputed_dates ? null : ageAt(p,r.year);
      const same = r.year === last;
      last = r.year;
      const body = `<time>${same ? '' : esc((r.year < -841 ? '约' : '') + year(r.year))}</time><small>${same || !age ? '' : age+'岁'}</small><span>${esc(r.text)}</span>`;
      return `<li>${r.section ? `<button type="button" data-section="${r.section}">${body}</button>` : `<div>${body}</div>`}</li>`;
    }).join('');
  }
  function peerButtons(p, timeline, at) {
    const rows = timeline.at(at).filter(r => r.p.id !== p.id && !r.inheritedEra);
    // Rulers and people with a known lifespan come first. The order within is the list's.
    const known = rows.filter(r => r.throne || r.p.birth != null || r.p.death != null);
    return known.concat(rows.filter(r => !known.includes(r))).slice(0,14).map(({p:q}) => {
      const age = q.approximate_dates || q.disputed_dates ? null : ageAt(q,at);
      return `<button type="button" class="peer" data-related="${esc(q.id)}" title="${esc(q.bio || q.name)}">${esc(q.name)}${age ? `<small>${age}岁</small>` : ''}</button>`;
    }).join('');
  }
  function peers(p, timeline, current) {
    const alive = y => timeline.at(y).some(r => r.p.id === p.id && !r.inheritedEra);
    const at = alive(current) ? current : window.buildPeopleTimeline.preferredYear(p) ?? p.filter_start;
    if (at == null) return '';
    const buttons = peerButtons(p,timeline,at);
    return buttons ? `<h3>${at < -841 ? '同一时期' : '同年在世'} <small>${at < -841 ? '约' : ''}${esc(year(at))} 年</small></h3><div>${buttons}</div>` : '';
  }
  function card(p, timeline, current, roomy) {
    const facts = p.facts || p.supplement?.wikipedia?.facts || {};
    const list = FACTS.filter(k => facts[k]).map(k => `<div><dt>${k}</dt><dd>${esc(facts[k])}</dd></div>`).join('');
    const works = p.life_story?.works || [];
    const shown = works.slice(0,6).map((w,i) =>
      `<button type="button" data-section="#life-work-${i}">${esc(w.title)}</button>`).join('');
    const rows = chronology(p), lead = rows.slice(0,9), rest = rows.slice(9);
    const others = peers(p,timeline,current);
    if (!list && !shown && !rows.length && !others) return '';
    return `<aside class="person-card" aria-label="${esc(p.name)}速览">
      ${list ? `<dl class="card-facts">${list}</dl>` : ''}
      ${shown ? `<section class="card-works"><h3>作品赏析${works.length > 6 ? ` <small>共 ${works.length} 篇</small>` : ''}</h3><div>${shown}</div></section>` : ''}
      ${rows.length ? `<details class="card-years"${roomy ? ' open' : ''}><summary>一生年表 <small>${rows.length} 条</small></summary>
        <ol>${yearRows(p,lead)}</ol>${rest.length ? `<details><summary>其余 ${rest.length} 条</summary><ol>${yearRows(p,rest)}</ol></details>` : ''}</details>` : ''}
      <section class="card-peers">${others}</section></aside>`;
  }

  // Period bar -----------------------------------------------------------
  const span = (a,b) => year(a)+'—'+year(b);
  function eraBody(era, current) {
    let now = -1;
    era.turns.forEach((t,i) => { if (t.year <= current) now = i; });
    return `<p>${esc(era.summary)}</p>
      <ol class="era-turns">${era.turns.map((t,i) => `<li${i === now ? ' class="is-near" aria-current="true"' : ''}>
        <button type="button" data-era-year="${t.year}" title="到这一年">${t.year < -841 ? '约' : ''}${esc(year(t.year))}</button>
        <div><b>${esc(t.title)}</b><span>${esc(t.text)}</span>
        ${t.people.map(q => `<button type="button" class="era-person" data-era-person="${esc(q.id)}">${esc(q.name)}</button>`).join('')}
        <a href="${esc(t.source.url)}" target="_blank" rel="noopener" title="检索「${esc(t.source.locator)}」">${esc(t.source.title)}</a></div></li>`).join('')}</ol>
      <dl class="era-notes"><dt>制度与社会</dt><dd>${esc(era.society)}</dd><dt>思想与文艺</dt><dd>${esc(era.culture)}</dd></dl>`;
  }
  function eraBars(directory, items, current, open) {
    const rows = (directory.eras?.rows || []).filter(([,,from,to]) => from <= current && current <= to);
    return rows.map(([id,name,from,to,headline]) => {
      const era = items?.find(e => e.id === id);
      return `<details class="era-bar" data-era="${esc(id)}"${open === id ? ' open' : ''}>
        <summary><strong>${esc(name)}</strong> <small>${esc(span(from,to))}</small><span>${esc(headline)}</span></summary>
        <div class="era-body">${era ? eraBody(era,current) : '<p role="status">正在载入时代脉络…</p>'}</div></details>`;
    }).join('');
  }
  return {card, peers, eraBars, eraBody};
}
