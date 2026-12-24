/* Jiangshan People edition, added 2026-12-24; upstream credits and licenses: NOTICE. */
/* Rivers, lakes and coasts that moved. In the year of a change the former course stays
 * on the map as a dashed line, the new one is drawn over it, and one card says what
 * happened. The lines are the atlas's own (appear / vanish in china_geo_data.js);
 * the words and their sources come from data/people/history/landscape.txt. */
// In 1128 the river opens a way to the south. The coast it will build belongs in the view.
const FRAMES = {1128:[[113.6,32],[122.4,39.4]], 1823:[[119.2,22.4],[121.3,24]]};
// The atlas also adjusts minor rivers in these years. The story is about the Yellow River
// and the Huai basin it took over, so only those courses are laid over each other.
const MAIN = new Set(['Huang','Huai','Si']);
const NS = 'http://www.w3.org/2000/svg';
const key = pt => pt[0].toFixed(2)+','+pt[1].toFixed(2);

// What leaves and what arrives in one year. Points shared by both courses did not move.
export function changes(hydro, year) {
  const of = (list,field) => (hydro?.[list] || []).filter(item => item[field] === year);
  const courses = field => of('rivers',field).filter(r => MAIN.has(r.name));
  const lines = items => items.flatMap(r => r.lines || []);
  // 废黄河 enters the atlas in 1855 as the dry bed of the course that ended that year.
  const old = {rivers:courses('vanish').concat(of('rivers','appear').filter(r => r.name === 'Feihuang')), lakes:of('lakes','vanish'), labels:of('labels','vanish'), sea:of('paleoSea','vanish')};
  const now = {rivers:courses('appear'), lakes:of('lakes','appear'), labels:of('labels','appear'), sea:of('paleoSea','appear')};
  const before = new Set(lines(old.rivers).flat().map(key)), after = new Set(lines(now.rivers).flat().map(key));
  const moved = lines(old.rivers).flat().filter(pt => !after.has(key(pt)))
    .concat(lines(now.rivers).flat().filter(pt => !before.has(key(pt))));
  const water = [...old.lakes,...now.lakes].flatMap(l => l.rings || []).flat();
  // A coastline runs along the whole sheet. It only frames the view if nothing else moved.
  const coast = moved.length || water.length ? [] : old.sea.flatMap(s => s.polys || []).flat(2);
  return {old, now, points:moved.concat(water,coast),
    any:[...old.rivers,...old.lakes,...old.sea,...now.rivers,...now.lakes].length > 0};
}

export function installLandscape(app, library, {esc, formatYear}) {
  const years = library.directory.eras?.landscape || [];
  if (!years.length || !app.hydroData) return {sync() {}, clear() {}};
  app.landscapeYears = years;
  app.turningYears = new Set(library.directory.eras.turns || []);
  app._autoplayStopList = null;
  const order = years.map(([y]) => y);
  const frame = document.querySelector('#viewport-frame');
  let shown = null, node = null, card = null, release = null, closeUp = null, ticket = 0;

  const path = pts => pts.map((pt,i) => {
    const [x,y] = app.projector.toScreen(pt[0],pt[1]);
    return (i ? 'L' : 'M')+x.toFixed(1)+' '+y.toFixed(1);
  }).join('');
  function add(d, className) {
    if (!d) return;
    const el = document.createElementNS(NS,'path');
    el.setAttribute('d',d);
    el.setAttribute('class',className);
    if (className === 'land-new') el.setAttribute('pathLength','1');
    node.append(el);
  }
  function clear() {
    ++ticket;
    release?.();
    release = null;
    node?.remove();
    card?.remove();
    node = card = shown = null;
    frame.classList.remove('has-landscape');
    // Step back, unless the reader has moved the map in the meantime.
    const cam = app._cameraTarget || app.camera, near = closeUp;
    closeUp = null;
    if (near && ['x','y','w'].every(k => Math.abs(cam[k]-near[k]) < 3)) app._followTerritory({force:true});
  }
  // Former names stay readable at any zoom.
  function names(items) {
    const svg = node.ownerSVGElement;
    const texts = items.filter(l => l.coord && l.zh).map(l => {
      const el = document.createElementNS(NS,'text');
      el.textContent = '旧 '+l.zh.replace(/[（(].*$/u,'');
      el.setAttribute('text-anchor','middle');
      const [x,y] = app.projector.toScreen(l.coord[0],l.coord[1]);
      node.append(el);
      return [el,x,y];
    });
    const scale = () => {
      const view = svg.viewBox.baseVal;
      if (!svg.clientWidth || !svg.clientHeight) return;
      const unit = Math.max(view.width/svg.clientWidth, view.height/svg.clientHeight);
      node.style.setProperty('--u',unit);
      for (const [el,x,y] of texts) el.setAttribute('transform',`translate(${x} ${y}) scale(${unit})`);
    };
    scale();
    const watch = new MutationObserver(scale), size = new ResizeObserver(scale);
    watch.observe(svg,{attributes:true,attributeFilter:['viewBox']});
    size.observe(svg);
    release = () => { watch.disconnect(); size.disconnect(); };
  }
  function draw(diff) {
    const rig = document.getElementById('camera-rig');
    node = document.createElementNS(NS,'g');
    node.id = 'landscape-change';
    node.setAttribute('aria-hidden','true');
    rig.append(node);
    for (const s of diff.old.sea) add((s.polys || []).flat().map(r => path(r)+'Z').join(''),'land-sea');
    for (const l of diff.old.lakes) add((l.rings || []).map(r => path(r)+'Z').join(''),'land-lake');
    for (const r of diff.old.rivers) add((r.lines || []).map(path).join(''),'land-old');
    for (const r of diff.now.rivers) for (const line of r.lines || []) add(path(line),'land-new');
    for (const l of diff.now.lakes) add((l.rings || []).map(r => path(r)+'Z').join(''),'land-lake-new');
    names(diff.old.labels);
  }
  // Fit what moved, with the upper left corner of the map left to the card.
  function zoom(points, year) {
    points = FRAMES[year] || points;
    if (!points.length) return;
    const xy = points.map(pt => app.projector.toScreen(pt[0],pt[1]));
    const xs = xy.map(p => p[0]), ys = xy.map(p => p[1]);
    const box = [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
    const aspect = app._getViewportAspect();
    const phone = app._isMobileViewport();
    const w = Math.max(FRAMES[year] ? 40 : phone ? 150 : 190, (box[2]-box[0])*1.5, (box[3]-box[1])*1.55/aspect);
    const h = w*aspect;
    closeUp = {x:(box[0]+box[2]-w)/2, y:(box[1]+box[3])/2-h*(phone ? .6 : .54), w, h};
    app._animateCameraTo(closeUp,{duration:1300});
  }
  function legend(diff) {
    const items = [];
    if (diff.old.rivers.length) items.push('<i class="key-old"></i>旧河道');
    if (diff.now.rivers.length) items.push('<i class="key-new"></i>新河道');
    if (diff.old.lakes.length) items.push('<i class="key-lake"></i>消失的湖泽');
    if (diff.old.sea.length) items.push('<i class="key-sea"></i>从前的海');
    return items.map(t => `<span>${t}</span>`).join('');
  }
  function write(year, diff) {
    const note = library.landscape.find(l => l.year === year);
    if (!note || shown !== year) return;
    const i = order.indexOf(year);
    const step = (to,label) => to === undefined ? '' :
      `<button type="button" data-land="${to}" title="${label}">${label} · ${esc(formatYear(to))}</button>`;
    card = document.createElement('aside');
    card.id = 'landscape-note';
    card.setAttribute('aria-label','山河变迁');
    // A phone shows the heading over the map and the story in the list below it.
    card.innerHTML = `<details${app._isMobileViewport() ? '' : ' open'}><summary class="land-title"><span>${esc(formatYear(year))}</span>${esc(note.title)}</summary>
      <p>${esc(note.text)}</p></details><p class="land-key">${legend(diff)}
      ${note.sources.map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener" title="检索「${esc(s.locator)}」">${esc(s.title)}</a>`).join('')}</p>
      <p class="land-steps">${step(order[i-1],'上一次变迁')}${step(order[i+1],'下一次变迁')}</p>
      <button type="button" class="land-close" aria-label="收起山河变迁">×</button>`;
    card.onclick = e => {
      const to = e.target.closest('[data-land]')?.dataset.land;
      if (to) return visit(Number(to));
      if (e.target.closest('.land-close')) clear();
    };
    frame.append(card);
    frame.classList.add('has-landscape');
  }
  function sync({focus=false}={}) {
    const year = app.year;
    if (shown === year && !focus) return;
    if (!order.includes(year) || app.activePerson || app.challenge || app.isScrubbing) {
      if (shown !== null) clear();
      return;
    }
    clear();
    const diff = changes(app.hydroData,year);
    shown = year;
    draw(diff);
    if (focus || (app.playing ? app._playFollow : app._atHomeCamera())) zoom(diff.points,year);
    const mine = ticket;
    library.eras().then(() => { if (mine === ticket) write(year,diff); }, () => {});
  }
  function visit(year) {
    app.stopAutoplay();
    if (app.year !== year) app.jumpToYear(year);
    sync({focus:true});
  }
  // The way back to them: one row in the layers menu, starting from the year on the map.
  const menu = document.querySelector('#layers-popover');
  if (menu) {
    const row = document.createElement('div');
    row.className = 'layers-pop-section';
    row.innerHTML = '<button type="button" class="land-menu">山河变迁 <small>黄河改道、湖泽与海岸</small></button>';
    row.firstElementChild.onclick = () => {
      app._closeLayersPopover();
      visit(order.find(y => y >= app.year) ?? order[0]);
    };
    menu.append(row);
  }
  return {sync, clear, visit};
}
