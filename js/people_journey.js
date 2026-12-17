/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
/* A short, chapter-based route. Contextual places never imply a personal visit. */
(() => {
  'use strict';
  const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const label = e => e.kind === '行迹' ? e.role : `${e.kind} · ${e.role}`;
  function caption(p,e) {
    const chapter = p.life_story.chapters[e.chapter];
    const dated = e.year ? `${e.year} 年` : '仅定位';
    const slot = chapter.time_label;
    return `${esc(dated)} · ${esc(slot)}`;
  }
  function panel(p,i) {
    const e = p.itinerary[i];
    const chapter = p.life_story.chapters[e.chapter];
    const works = p.life_story.works.flatMap((w,j) =>
      w.after_chapter === e.chapter+1 ? `<button type="button" data-section="#life-work-${j}">《${esc(w.title)}》</button>` : []);
    return `<div class="stop-date">${caption(p,e)}</div>
      <h4>${esc(e.place)}<small>${esc(label(e))}</small></h4>
      <p>今${esc(e.modern)}一带 · ${e.basis==='江山时序'?'据江山时序':'区域示意'}${e.note?`<br>${esc(e.note)}`:''}</p>
      <button type="button" data-section="#life-chapter-${e.chapter}" class="stop-chapter">读第 ${e.chapter+1} 章　${esc(chapter.title)} <span aria-hidden="true">↗</span></button>
      ${works.length ? `<div class="stop-works">${works.join('')}</div>` : ''}`;
  }
  function markup(p, y) {
    if (!p.itinerary) return '';
    const path = p.itinerary;
    const pos = Math.max(0, path.findIndex(e => e.year===y));
    return `<section class="reading-route" id="reading-route" aria-label="${esc(p.name)}的分章地图">
      <h3>行迹与作品</h3>
      <p class="person-date-note">按传记顺序选读。年代未定只标地点，作品与关联史事所指不一定是本人足迹。</p>
      <div class="route-steps">
        <button type="button" data-move="-1" ${pos===0?'disabled':''}>上一站</button>
        <button type="button" data-move="0">定位 ${pos+1} / ${path.length}</button>
        <button type="button" data-move="1" ${pos===path.length-1?'disabled':''}>下一站</button>
      </div>
      <div class="route-place" aria-live="polite" aria-atomic="true">${panel(p,pos)}</div>
      <ol>${path.map((e,i)=>`<li><button type="button" data-stop="${i}" ${pos===i?'aria-current="step"':''}>
        <span class="stop-year">${e.year ?? '—'}</span><b>${esc(e.place)}</b><span>${esc(label(e))}</span></button></li>`).join('')}</ol>
      ${p.atlas?'<button type="button" class="native-journey" data-section="#native-atlas">对读江山时序年谱 ↓</button>':''}
    </section>`;
  }
  function wire(article,p,locate) {
    if (!p.itinerary) return;
    const wrap = article.querySelector('#reading-route');
    const steps = [...wrap.querySelectorAll('[data-stop]')];
    const [back, here, next] = wrap.querySelectorAll('[data-move]');
    const panelEl = wrap.querySelector('.route-place');
    let pos = steps.findIndex(b=>b.hasAttribute('aria-current'));
    function move(i,scroll=true) {
      if (!Number.isInteger(i) || !p.itinerary[i]) return;
      const e = p.itinerary[i];
      steps[pos]?.removeAttribute('aria-current');
      steps[i].setAttribute('aria-current','step');
      pos = i;
      here.textContent = `定位 ${pos+1} / ${steps.length}`;
      const last = article.ownerDocument.activeElement;
      back.disabled = i===0;
      next.disabled = i===steps.length-1;
      if ((last===back && back.disabled) || (last===next && next.disabled))
        here.focus({preventScroll:true});
      panelEl.innerHTML = panel(p,pos);
      locate(e,steps[pos],pos);
      if (scroll) {
        here.focus({preventScroll:true});
        wrap.querySelector('.route-steps').scrollIntoView({block:'start'});
      }
    }
    wrap.addEventListener('click', event => {
      const b = event.target.closest('button');
      if (b?.hasAttribute('data-stop')) move(Number(b.dataset.stop));
      if (b?.hasAttribute('data-move')) move(pos+Number(b.dataset.move),false);
    });
    // Ordinary navigation into 行迹 should also show the selected pin.
    article.querySelector('[data-section="#reading-route"]').addEventListener('click', () => move(pos,false));
    return move;
  }
  window.JiangshanJourney = {markup,wire};
})();
