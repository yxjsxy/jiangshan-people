/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
// Preserve the original map order and events. Hydrate only the profiles the
// visitor actually opened. A translated quotation or another person's stop
// in the same year must never acquire someone else's sources.
export function installMapNotes(app, library, openEntry) {
  const ids = new Map(library.directory.people.filter(p=>p.atlas).map(p=>[p.atlas.key,p.id]));
  function render(list, state) {
    if (!state || !list || app.locale==='en' || state.profile.isStory || state.profile.isRelic) return;
    const {events} = state;
    const keys = state.profiles?.map(p=>p.key) || [state.profile.key];
    const tab = new Map();
    const waiting = [];
    for (const key of keys) {
      const id = ids.get(key);
      if (!id) continue;
      const cached = library.cached(id);
      if (cached) tab.set(key,cached);
      else waiting.push(library.read(id).then(p=>tab.set(key,p)));
    }
    // Several movements can be coalesced in a comparison. Check each displayed
    // line against its own participant and text, never a nearby year alone.
    const first = list.firstElementChild;
    function refresh() {
      if (app.activePerson!==state || !list.isConnected || first!==list.firstElementChild ||
          app.locale==='en') return;
      for (const row of list.querySelectorAll('.person-ev-row[data-ev-idx]')) {
        const event = events[Number(row.dataset.evIdx)];
        if (!event) continue;
        row.querySelectorAll('.person-ev-copy').forEach((line,n)=>{
          if (line.querySelector('.map-citation')) return;
          const part = event.distinctNotes?.[n] || event;
          const key = event.participants?.find(p=>p.textZh===part.textZh)?.personKey;
          const person = tab.get(key || part.personKey);
          if (!person) return;
          const index = person.atlas.entries.findIndex(e=>e.year===part.year && e.text===part.textZh &&
            (event.isSharedEncounter || e.place===event.siteZh));
          const entry = person.atlas.entries[index];
          if (!entry || !(entry.edition || entry.references?.length)) return;
          if (entry.edition) {
            const dot=line.querySelector('.person-ev-dot');
            line.textContent=entry.edition.text;
            if (dot) line.prepend(dot);
          }
          const note = document.createElement('button');
          note.type = 'button';
          note.className = 'map-citation';
          note.textContent = entry.edition ? '查原文' : '出处';
          note.ariaLabel = `${person.name} · ${entry.place} · 查看出处`;
          note.onclick = e => {
            e.stopPropagation();
            openEntry(person,index);
          };
          line.append(note);
          if (app.locale==='zh-tw') app._applyZhHantDom(line);
        });
      }
    }
    // Never interrupt an otherwise working map if a text partition is offline.
    if (waiting.length) Promise.allSettled(waiting).then(refresh);
    else refresh();
  }
  app.annotatePeopleMap = render;
  if (app.activePerson) render(document.getElementById('genealogy-timeline'),app.activePerson);
}
