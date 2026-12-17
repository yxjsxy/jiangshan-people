/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
/* The same era label as the map. The control is useful when the numeric
 * stepper input is hidden on touch screens. */
export function installYearJump(app, library, showReadings) {
  const trigger = document.getElementById('scrubber-Bubble');
  if (!trigger || app.embed) return;
  trigger.setAttribute('role','button');
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.setAttribute('aria-description','点击输入年份，查看对应纪年');
  trigger.tabIndex = 0;
  trigger.addEventListener('keydown', e=>{
    if (['Enter',' '].includes(e.key)) {e.preventDefault(); e.stopPropagation(); show();}
  });
  trigger.addEventListener('click',show);
  function show() {
    if (app.challenge || document.querySelector('dialog[open]')) return;
    app.stopAutoplay();
    const frame=document.createElement('dialog');
    frame.id='year-jump';
    frame.setAttribute('aria-labelledby','year-title');
    frame.innerHTML=`<form>
      <header><h2 id="year-title">跳到哪一年</h2><button type="button" class="year-dismiss" aria-label="取消跳转">取消</button></header>
      <div class="year-fields">
        <select aria-label="公元或公元前" name="period"><option value="1">公元</option><option value="-1">公元前</option></select>
        <label><input name="year" inputmode="numeric" enterkeyhint="go" autocomplete="off" maxlength="6" aria-label="年份" autofocus><span>年</span></label>
        <button type="submit">前往</button>
      </div>
      <div class="era-preview" role="status"></div>
      <div class="year-choices"></div>
    </form>`;
    const form=frame.querySelector('form');
    const field=form.elements.year;
    const sign=form.elements.period;
    const hint=frame.querySelector('.era-preview');
    const button=frame.querySelector('[type="submit"]');
    const choices=frame.querySelector('.year-choices');
    let targetYear;
    function offerReadings(y) {
      const menu=library()?.directory.read_together;
      choices.replaceChildren();
      if (!menu || !showReadings || !y) return;
      const link=document.createElement('button');
      link.type='button';
      link.setAttribute('aria-haspopup','dialog');
      const row=menu[y];
      const name=document.createElement('b');
      name.textContent=row ? row.title : '按史事或人名选读';
      link.append('同年互读',name,'›');
      link.onclick=()=>{targetYear=y;frame.close();};
      choices.append(link);
    }
    function update() {
      let value=field.value.normalize('NFKC').trim();
      if (/^[-−前]/.test(value)) {
        sign.value='-1';
        field.value=value=value.slice(1);
      }
      const y=/^\d{1,4}$/.test(value)?Number(value)*Number(sign.value):NaN;
      const valid = y && y>=app.minYear && y<=app.maxYear;
      button.disabled=!valid;
      offerReadings(valid && y);
      field.setAttribute('aria-invalid',String(!valid && !!value));
      if (!valid) {
        hint.textContent=value && y===0 ? '没有公元 0 年。前 1 年之后是公元 1 年。' :
          '请输入 '+app.formatYear(app.minYear)+'至'+app.formatYear(app.maxYear)+'之间的年份。';
        return;
      }
      const dynasty=app.dynasties[app._findDynastyIndex(y)];
      const label=app.formatEraLabel(y,dynasty);
      previewYear(app, library(), y, dynasty, label, hint);
      return y;
    }
    function go(y) {
      if (!y || app.challenge) return;
      frame.close();
      app.jumpToYear(y);
    }
    field.value=String(Math.abs(app.year));
    sign.value=app.year<0?'-1':'1';
    form.onsubmit=e=>{e.preventDefault();go(update());};
    field.oninput=sign.onchange=update;
    frame.querySelector('.year-dismiss').onclick=()=>frame.close();
    frame.addEventListener('keydown',e=>e.stopPropagation());
    frame.onclick=e=>{if(e.target===frame)frame.close();};
    frame.addEventListener('close',()=>{
      frame.remove();
      trigger.focus({preventScroll:true});
      if (targetYear) showReadings(targetYear);
    },{once:true});
    document.body.append(frame);
    update();
    frame.showModal();
    field.select();
  }
}
/* A timeline sorts people by the interest of their lives that year. That
 * order says nothing about which court issued the map's reference era. */
function previewYear(app, library, y, dynasty, label, hint) {
  const head = document.createElement('span');
  head.textContent = [app.formatYear(y), label].filter(Boolean).join(' · ');
  hint.replaceChildren(head);
  if (!library || y < -403 || y >= 1912) return;
  const [start, era, base=1] = app._resolveEraSpan(y, dynasty);
  const seen = new Set();
  for (const r of library.directory.era_registry) {
    if (r.from > y || r.to < y) continue;
    const p = library.timeline.byId.get(r.person_id);
    const n = y - r.from + r.base;
    const key = [p.id, r.era, n].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    const inherited = p.death != null && p.death < y;
    const name = app._zh(p.name);
    if (r.era === era && n === y - start + base) {
      head.dataset.regnal = key;
      if (inherited) head.textContent += '（沿用纪年）';
      else if (!label.includes(name) && !label.includes(app._zh(r.monarch_label))) head.textContent += ' · ' + name;
      continue;
    }
    const row = document.createElement('span');
    row.dataset.regnal = key;
    row.textContent = app._zh(r.era + app._toChineseEraNum(n) + '年') +
      (inherited ? '（沿用纪年）' : ' · ' + name);
    hint.append(row);
  }
  const gloss = yearGloss(library.directory, y);
  if (gloss) hint.append(gloss);
}


export function yearGloss(directory, year) {
  const entry = directory.calendar_notes?.[year];
  if (!entry) return;
  const gloss = document.createElement('small');
  gloss.className = 'era-gloss';
  gloss.textContent = entry.note;
  for (const {title, url} of entry.refs) {
    const ref = document.createElement('a');
    ref.href = url;
    ref.target = '_blank';
    ref.rel = 'noopener noreferrer';
    ref.textContent = title;
    gloss.append(' ', ref);
  }
  return gloss;
}
