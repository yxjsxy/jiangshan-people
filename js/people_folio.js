/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
// The thumbnail belongs to the article. Request the full image only on opening.
export function bindFolios(article, story) {
  const plates = article.querySelectorAll('button[data-folio]');
  if (!story || !plates.length) return;
  const byId = new Map();
  for (const section of [...story.chapters, ...story.works]) {
    for (const f of section.folios || []) byId.set(f.id, f);
  }
  for (const button of plates) {
    button.addEventListener('click', () => readPlate(button, byId.get(button.dataset.folio)));
  }
}

function readPlate(button, plate) {
  if (!plate || document.querySelector('#folio-reader')) return;
  const wide = plate.width > 2 * plate.height;
  const tall = plate.height > 1.8 * plate.width;
  const box = document.createElement('dialog');
  box.id = 'folio-reader';
  box.setAttribute('aria-labelledby','folio-title');
  box.setAttribute('aria-describedby','folio-copy');
  box.innerHTML = `
    <header><div><h2 id="folio-title"></h2><p class="folio-owner"></p></div>
      <form method="dialog"><button autofocus aria-label="关闭图版，返回原文">关闭</button></form></header>
    <div class="folio-frame" tabindex="0" role="group" aria-label="图版，可拖动和双指缩放。方向键平移，加减键缩放">
      <div class="folio-paper"><img draggable="false" decoding="async"></div>
    </div>
    <div class="folio-message" role="status"><span>正在载入图版…</span>
      <button type="button" hidden>重新载入</button></div>
    <div class="folio-strip" hidden>
      <span aria-hidden="true">尾</span><div class="folio-rail">
        <img alt=""><i aria-hidden="true"></i>
        <input type="range" min="0" max="1000" aria-label="卷中位置，从右向左读" dir="ltr">
      </div><span aria-hidden="true">首</span>
    </div>
    <div class="folio-controls" role="group" aria-label="查看图版">
      <button type="button" data-view="fit">全图</button>
      <button type="button" data-view="read">${wide ? '展卷' : '细读'}</button>
      <button type="button" data-view="out" aria-label="缩小">−</button>
      <button type="button" data-view="native" aria-label="恢复图版原始尺寸" title="原始尺寸"></button>
      <button type="button" data-view="in" aria-label="放大">＋</button>
      <span></span>
    </div>
    <footer><p id="folio-copy"></p><div class="folio-links"></div></footer>`;
  const $ = sel => box.querySelector(sel);
  const frame = $('.folio-frame'), paper = $('.folio-paper'), pic = $('.folio-paper img');
  const status = $('.folio-message'), retry = $('.folio-message button');
  const strip = $('.folio-strip'), slide = $('.folio-strip input'), sight = $('.folio-strip i');
  const view = key => $(`[data-view="${key}"]`);
  const license = plate.license === 'Public domain' ? '公有领域' : 'CC0';
  $('#folio-title').textContent = pic.alt = plate.title;
  $('.folio-owner').textContent = plate.credit;
  $('#folio-copy').textContent = plate.caption;
  $('.folio-controls span').textContent = wide ? '从右向左读 · 拖动移卷' : '可拖动 · 双击放大或还原';
  function cite(url, label) {
    const a = document.createElement('a');
    a.textContent = label + ' ↗';
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    $('.folio-links').append(a);
  }
  if (plate.catalogue_url) cite(plate.catalogue_url, plate.catalogue_label);
  cite(plate.source_url, '图版来源');
  cite(plate.file, '单看大图');
  $('.folio-links').append(document.createTextNode(license + ' · ' + plate.width + ' × ' + plate.height));
  if (wide) {
    strip.hidden = false;
    $('.folio-strip img').src = plate.preview;
  }

  let scale = 1, mode = wide || tall ? 'read' : 'fit';
  let cw = 0, ch = 0, iw = 0, ih = 0;
  const bound = (v,min,max) => Math.min(Math.max(min, v),max);
  const fit = () => Math.min(cw/plate.width,ch/plate.height);
  const minimum = () => Math.min(1,fit());
  const maximum = () => Math.max(4,fit()*2);
  const inset = (area,size) => Math.max(0,(area-size)/2);
  // Track a point in image space, including the margin around a small image.
  function point(x, y) {
    return [bound((frame.scrollLeft+x-inset(cw,iw))/iw,0,1),
            bound((frame.scrollTop+y-inset(ch,ih))/ih,0,1)];
  }
  function move([u,v],x,y) {
    frame.scrollLeft = u * iw + inset(cw,iw) - x;
    frame.scrollTop = v * ih + inset(ch,ih) - y;
    measure();
  }
  function measure() {
    if (!wide) return;
    const extent = frame.scrollWidth;
    const span = extent - frame.clientWidth;
    slide.disabled = span < 1;
    slide.value = span ? Math.round(frame.scrollLeft/span*1000) : 1000;
    slide.setAttribute('aria-valuetext', `${Math.round((1000 - slide.value)/10)}%`);
    sight.style.width = `${frame.clientWidth/extent*100}%`;
    sight.style.left = `${frame.scrollLeft/extent*100}%`;
  }
  function size(request, focus, x = cw/2, y = ch/2) {
    scale = bound(request,minimum(),maximum());
    iw = Math.round(plate.width*scale);
    ih = Math.round(plate.height*scale);
    pic.style.width = `${iw}px`;
    pic.style.height = `${ih}px`;
    paper.style.width = `${iw}px`;
    paper.style.height = `${ih}px`;
    frame.classList.toggle('can-drag', iw>cw || ih>ch);
    view('native').textContent = Math.round(scale*100)+'%';
    view('out').disabled = scale<=minimum()+1e-6;
    view('in').disabled = scale>=maximum()-1e-6;
    for (const key of ['fit','read','native']) view(key).setAttribute('aria-pressed',String(mode===key));
    move(focus,x,y);
  }
  function preset(key, keep) {
    mode = key;
    const z = key==='fit' ? fit() : key==='native' ? 1 :
      Math.max(fit()*1.6,Math.max(cw/plate.width,ch/plate.height));
    if (key==='read') {
      // Long scrolls start on the right. Tall paintings start at the top.
      const read = wide ? ch/plate.height : tall ? cw/plate.width : z;
      size(read, keep || (wide ? [1,.5] : [.5,0]));
    } else {
      size(z,keep || [.5,.5]);
    }
  }
  function zoom(factor,x=cw/2,y=ch/2,anchor=point(x,y)) {
    mode = 'custom';
    size(scale*factor,anchor,x,y);
  }
  function layout() {
    const keep = iw && ih ? point(cw/2,ch/2) : null;
    if (!frame.clientWidth || !frame.clientHeight) return;
    if (cw===frame.clientWidth && ch===frame.clientHeight) return;
    cw=frame.clientWidth; ch=frame.clientHeight;
    if (mode==='custom') size(scale,keep);
    else preset(mode,keep);
  }
  for (const el of box.querySelectorAll('[data-view]')) {
    el.addEventListener('click', () => {
      const key = el.dataset.view;
      if (key==='in' || key==='out') zoom(key==='in' ? 1.4 : 1/1.4);
      else preset(key,key==='native' ? point(cw/2,ch/2) : null);
    });
  }
  slide.oninput = () => { frame.scrollLeft = Number(slide.value)/1000*(frame.scrollWidth-frame.clientWidth); };
  frame.addEventListener('scroll',measure,{passive:true});
  function xy(e) {
    const rect=frame.getBoundingClientRect();
    return [e.clientX-rect.left,e.clientY-rect.top];
  }
  frame.addEventListener('wheel',e=>{
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      zoom(Math.exp(bound(-e.deltaY*.01,-.4,.4)),...xy(e));
    } else if (wide && ih<=ch+1 && Math.abs(e.deltaY)>Math.abs(e.deltaX) && !e.shiftKey) {
      e.preventDefault();
      frame.scrollLeft -= e.deltaY * (e.deltaMode===1 ? 18 : 1);
    }
  },{passive:false});
  frame.addEventListener('dblclick',e=>{
    e.preventDefault();
    if (scale > fit()*1.05) preset('fit');
    else zoom(Math.max(2,Math.min(1.5,Math.max(cw/plate.width,ch/plate.height))/scale),...xy(e));
  });

  // Pan one pointer or keep the midpoint beneath two fingers during a pinch.
  const pointers=new Map();
  function gesture() {
    const [[x,y], b] = pointers.values();
    return b ? {x:(x+b[0])/2,y:(y+b[1])/2,d:Math.hypot(b[0]-x,b[1]-y)} : {x,y};
  }
  frame.addEventListener('pointerdown',e=>{
    if (e.button!==0 || pointers.size>=2) return;
    pointers.set(e.pointerId,xy(e));
    frame.setPointerCapture(e.pointerId);
    frame.classList.add('dragging');
  });
  frame.addEventListener('pointermove',e=>{
    if (!pointers.has(e.pointerId)) return;
    const prev=gesture();
    pointers.set(e.pointerId,xy(e));
    const next=gesture();
    if (pointers.size===1) {
      frame.scrollBy(prev.x-next.x,prev.y-next.y);
    } else if (prev.d>1 && next.d>1) {
      zoom(next.d/prev.d,next.x,next.y,point(prev.x,prev.y));
    }
  });
  function release(e) {
    pointers.delete(e.pointerId);
    if (!pointers.size) frame.classList.remove('dragging');
  }
  for (const name of ['pointerup','pointercancel','lostpointercapture']) frame.addEventListener(name,release);
  box.addEventListener('keydown',e=>{
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.altKey || e.target===slide) return;
    const keys = {ArrowRight:[80,0],ArrowLeft:[-80,0],ArrowDown:[0,80],ArrowUp:[0,-80]};
    if (Object.hasOwn(keys,e.key)) frame.scrollBy(...keys[e.key]);
    else if (e.key==='Home') frame.scrollTo(wide ? iw : 0,0);
    else if (e.key==='End') frame.scrollTo(0,ih);
    else if (['+','=','-','_'].includes(e.key)) zoom('+='.includes(e.key) ? 1.4 : 1/1.4);
    else if (e.key==='0') preset('fit');
    else return;
    e.preventDefault();
  });
  const observer = new ResizeObserver(layout);
  box.addEventListener('close',()=>{
    observer.disconnect();
    pic.onload=pic.onerror=null;
    pic.removeAttribute('src');
    box.remove();
    if (button.isConnected) button.focus({preventScroll:true});
  },{once:true});
  box.addEventListener('click',e=>{ if (e.target===box) box.close(); });
  pic.onload=()=>{status.hidden=true;};
  pic.onerror=()=>{
    status.hidden=false;
    $('.folio-message span').textContent='图版没有载入，可重试或打开下方图版来源。';
    retry.hidden=false;
  };
  function load() {
    retry.hidden=true;
    $('.folio-message span').textContent='正在载入图版…';
    pic.src=plate.file;
  }
  retry.onclick=load;
  document.body.append(box);
  box.showModal();
  layout();
  observer.observe(frame);
  load();
}
