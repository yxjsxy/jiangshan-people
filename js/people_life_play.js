/* Jiangshan People edition, added 2026-12-24; upstream credits and licenses: NOTICE. */
/* A life as a sequence. The year, the map and the text move on together, one chapter at a
 * time. The curve above it is an editorial reading of the same chapters (fortunes.txt):
 * every point belongs to one chapter, whose text and sources are its evidence. */

export function dwell(chars, speed=1) {
  // About nine characters a second, plus a moment to look at the map.
  return Math.max(4200, Math.min(24000, 2200 + chars*105)) / (speed > 0 ? speed : 1);
}
// Without a few dated chapters, or an edited curve, there is no sequence to follow.
export function playable(p) {
  const life = p.life_story;
  return !!life && (!!life.fortunes || life.chapters.filter(c => c.year != null).length >= 3);
}
const height = level => 50 - level*13.5;
const across = (i,n) => n < 2 ? 50 : 3 + i*94/(n-1);

// Open on the chapter of the year on the map; before the first date, at the beginning.
function today(chapters, y) {
  const dated = chapters.map((c,i) => [c.year,i]).filter(([at]) => at != null && at <= y);
  const last = Math.max(...dated.map(([at]) => at));
  return dated.length ? dated.find(([at]) => at === last)[1] : 0;
}
function told(p, i, {esc,year}) {
  const c = p.life_story.chapters[i];
  const when = c.year == null ? c.time_label : (c.year < -841 ? '约' : '')+year(c.year)+' 年';
  return `<b>${esc(when)}</b> ${esc(p.life_story.fortunes?.[i]?.[2] || '')}<button type="button" data-life-step="${i}">${esc(c.title)}</button>`;
}
export function lifeLine(p, {esc,year}, current=null) {
  if (!playable(p)) return '';
  const {chapters, fortunes} = p.life_story, n = chapters.length;
  const label = c => c.year == null ? c.time_label : (c.year < -841 ? '约' : '')+year(c.year);
  const button = `<button type="button" class="life-play" aria-label="播放${esc(p.name)}的一生" title="年份、地图和正文按章节一起往前走">
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M4 2.5 13.5 8 4 13.5z" fill="currentColor"/></svg><span>播放一生</span><small>${n} 章</small></button>`;
  if (!fortunes) return `<section class="life-line is-plain">${button}</section>`;
  const at = fortunes.map(([i,level,tag]) => ({i,level,tag,x:across(i,n),y:height(level),c:chapters[i]}));
  // The extremes carry their names, unless a neighbour already took the space. Widths are
  // those of the narrowest phone, where a character is about four hundredths of the curve.
  const named = new Set(), taken = {up:[],down:[]};
  const half = tag => [...tag].length*2.15;
  const edge = f => f.x-half(f.tag) < 0 ? ' at-start' : f.x+half(f.tag) > 100 ? ' at-end' : '';
  const middle = f => edge(f) === ' at-start' ? f.x-2+half(f.tag) : edge(f) ? f.x+2-half(f.tag) : f.x;
  for (const f of [...at].sort((a,b) => Math.abs(b.level)-Math.abs(a.level) || a.i-b.i)) {
    if (Math.abs(f.level) < 2) break;
    const side = f.level > 0 ? 'up' : 'down';
    if (taken[side].some(o => Math.abs(middle(o)-middle(f)) < half(o.tag)+half(f.tag)+1.6 && Math.abs(o.y-f.y) < 17)) continue;
    // Nor may a name cover the point of another chapter.
    const covers = o => { const d = (f.y-o.y)*Math.sign(f.level); return o !== f && Math.abs(o.x-middle(f)) < half(f.tag)+2.5 && d > 5 && d < 30; };
    if (at.some(covers)) continue;
    taken[side].push(f);
    named.add(f.i);
  }
  const now = current == null ? -1 : today(chapters,current);
  const line = at.map((f,k) => (k ? 'L' : 'M')+f.x.toFixed(2)+' '+f.y.toFixed(2)).join('');
  return `<section class="life-line" aria-label="${esc(p.name)}的人生起伏">
    <div class="life-line-top"><h3>人生起伏</h3>${button}</div>
    <div class="life-curve">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <line x1="0" y1="50" x2="100" y2="50"/><path d="${line}"/></svg>
      ${at.map(f => `<button type="button" class="life-point ${f.level > 0 ? 'is-up' : f.level < 0 ? 'is-down' : ''}${edge(f)}${f.i === now ? ' is-now' : ''}" data-life-step="${f.i}"
        style="left:${f.x.toFixed(2)}%;top:${f.y.toFixed(2)}%" title="${esc(label(f.c))} · ${esc(f.tag)}　${esc(f.c.title)}"
        aria-label="${esc(label(f.c))}，${esc(f.tag)}，读${esc(f.c.title)}">${named.has(f.i) ? `<span>${esc(f.tag)}</span>` : ''}</button>`).join('')}
    </div>
    <div class="life-ends"><span>${esc(label(chapters[0]))}</span><span>${esc(label(chapters[n-1]))}</span></div>
    <p class="life-now" aria-live="off">${now < 0 ? '' : told(p,now,{esc,year})}</p>
    <p class="life-basis">起落是编辑按各章史事所作的判断，按章节先后排列。点任意一点，可读那一章的正文与出处。</p></section>`;
}

export function bindLife(article, p, ctx) {
  const {app, esc, year} = ctx;
  if (!playable(p)) return null;
  const {chapters, fortunes} = p.life_story, n = chapters.length;
  const section = article.querySelector('.life-line');
  const start = section.querySelector('.life-play');
  const points = [...section.querySelectorAll('.life-point')];
  const now = section.querySelector('.life-now');
  const tag = i => fortunes?.[i]?.[2] || '';
  const chapterNode = i => article.querySelector('#life-chapter-'+i);
  const when = c => c.year == null ? c.time_label : (c.year < -841 ? '约' : '')+year(c.year)+' 年';
  let current = 0, done = false, held = -1e6, pausedAt = -1e6, timer = null, playing = false, frame, bar = null, framed = false;

  // Only places the biography ties to the person. A poem's setting is not a visit.
  function place(i) {
    const node = chapterNode(i);
    const stops = p.itinerary?.filter(s => s.chapter === i);
    if (stops?.length) {
      const s = stops.find(s => s.kind === '行迹' || s.kind === '乡里') || null;
      return s && {coord:s.coord, place:s.place};
    }
    const b = node?.querySelector('[data-life-location][data-lng]');
    return b ? {coord:[Number(b.dataset.lng),Number(b.dataset.lat)], place:b.textContent.replace(/^\s*地图看\s*/,'').split(' · ')[0].trim()} : null;
  }
  const places = () => chapters.map((_,i) => place(i));
  let route = null, shown = null;
  function mark(i) {
    if (!playing) current = i;
    if (i === shown) return;
    shown = i;
    points.forEach((b,k) => b.classList.toggle('is-now', k === i));
    if (now && i >= 0) now.innerHTML = told(p,i,ctx);
  }
  function player() {
    bar = document.createElement('div');
    bar.className = 'life-player';
    const curve = section.querySelector('.life-curve path')?.getAttribute('d');
    bar.innerHTML = `<button type="button" class="life-pause" aria-label="暂停">
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 3h3v10H4zM9 3h3v10H9z" fill="currentColor"/></svg></button>
      <div class="life-told"></div>
      <div class="life-track">${curve ? `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${curve}"/></svg>` : ''}<i></i></div>`;
    bar.querySelector('.life-pause').onclick = () => app.stopAutoplay();
    article.querySelector('.person-main').prepend(bar);
  }
  function camera(i) {
    if (!route) route = places();
    const known = route.filter(Boolean).map(s => app.projector.toScreen(...s.coord));
    if (!known.length || !app.svg.clientWidth) return;
    const aspect = app._getViewportAspect();
    const xs = known.map(c => c[0]), ys = known.map(c => c[1]);
    const w = Math.max(250, (Math.max(...xs)-Math.min(...xs))*1.45, (Math.max(...ys)-Math.min(...ys))*1.6/aspect);
    const to = (x,y,w) => ({x:x-w/2, y:y-w*aspect*.54, w, h:w*aspect});
    if (w <= 620) frame = to((Math.max(...xs)+Math.min(...xs))/2,(Math.max(...ys)+Math.min(...ys))/2,w);
    else {
      // A life that crosses the whole map is followed from place to place.
      const here = route[i] && app.projector.toScreen(...route[i].coord);
      if (!here && frame) return;
      const [x,y] = here || known[0];
      if (frame && Math.abs(x-frame.x-frame.w/2) < frame.w*.3 && Math.abs(y-frame.y-frame.h/2) < frame.h*.28) return;
      frame = to(x,y,430);
    }
    const cam = app._cameraTarget || app.camera;
    framed = true;
    if (Math.abs(cam.x-frame.x)+Math.abs(cam.y-frame.y)+Math.abs(cam.w-frame.w) > 3) app._animateCameraTo(frame,{duration:1100});
  }
  function step(i) {
    current = i;
    const c = chapters[i], node = chapterNode(i);
    article.querySelectorAll('.is-told').forEach(el => el.classList.remove('is-told'));
    // An undated chapter stays in the year it follows. Before the first date, wait at that date.
    const at = chapters.slice(0,i+1).findLast(ch => ch.year != null) || chapters.find(ch => ch.year != null);
    if (at) ctx.turnTo(at.year);
    mark(i);
    if (route || app.svg.clientWidth) camera(i);
    const spot = route?.[i];
    if (spot) ctx.pin(node, {coord:spot.coord, place:spot.place, role:when(c)},
      route.slice(0,i).filter(Boolean).map(s => ({kind:'行迹',coord:s.coord})));
    else ctx.unpin();
    if (bar) {
      bar.querySelector('.life-told').innerHTML = `<b>${esc(when(c))}</b>${tag(i) ? `<em>${esc(tag(i))}</em>` : ''}<span>${esc(c.title)}</span>`;
      const dot = bar.querySelector('.life-track i');
      dot.style.left = across(i,n)+'%';
      if (fortunes) dot.style.top = height(fortunes[i][1])+'%';
    }
    node.classList.add('is-told');
    const top = article.scrollTop + node.getBoundingClientRect().top - article.getBoundingClientRect().top - (bar?.offsetHeight || 0) - 14;
    article.scrollTo({top, behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (current+1 < n) step(current+1);
      else { done = true; app.stopAutoplay(); }
    }, dwell([...(c.display_text || c.text)].length, Number(app.playSpeed) || 1));
  }
  function play() {
    if (playing) return;
    playing = true;
    app.lifePlaying = true;
    ctx.showMap();
    article.classList.add('is-life-playing');
    if (!bar) player();
    app._updateAutoplayUi();
    const next = done ? 0 : current;
    done = false;
    // The map may just have been uncovered. Give it one frame to take its size.
    requestAnimationFrame(() => requestAnimationFrame(() => { if (playing) step(next); }));
  }
  function pause() {
    if (!playing) return;
    playing = false;
    app.lifePlaying = false;
    clearTimeout(timer);
    held = article.scrollTop;
    pausedAt = performance.now();
    bar?.remove();
    bar = null;
    article.classList.remove('is-life-playing');
    start.querySelector('span').textContent = current > 0 && !done ? '接着播放' : '播放一生';
    app._updateAutoplayUi();
  }
  mark(today(chapters,app.year));
  current = 0;
  start.onclick = () => app.startAutoplay();
  // Taking hold of the text stops the film where it is.
  for (const type of ['wheel','touchmove']) article.addEventListener(type, () => { if (playing) app.stopAutoplay(); }, {passive:true});
  article.addEventListener('keydown', e => {
    if (playing && ['ArrowDown','ArrowUp','PageDown','PageUp','Home','End'].includes(e.key)) app.stopAutoplay();
  });
  section.addEventListener('click', e => {
    const b = e.target.closest('[data-life-step]');
    if (!b) return;
    const i = Number(b.dataset.lifeStep);
    app.stopAutoplay();
    done = false;
    mark(i);
    ctx.open(i);
  });
  return {
    play, pause,
    // The reader scrolled to another chapter. The last glide of the film, or a few lines
    // after a pause, are not a choice.
    seen(i) {
      if (playing) return;
      if (performance.now()-pausedAt < 1200) { held = article.scrollTop; return; }
      if (Math.abs(article.scrollTop-held) > 140) mark(i);
    },
    get playing() {return playing;},
    // Leaving the page hands the camera back to the atlas.
    leave() {
      pause();
      if (framed) app._followTerritory({force:true});
    }
  };
}
