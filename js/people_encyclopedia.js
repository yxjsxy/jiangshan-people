/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
/* Sourced historical catalog; extends the original atlas without replacing its map. */
import './people_life_story.js?v=0e1776ae7d';
import './people_timeline.js?v=52617a3530';

(() => {
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PUBLIC_MODE=window.JIANGSHAN_PUBLIC===true;
const year=y=>y==null?'年代不详':y<0?`前${-y}`:String(y);
const portraitAlt=p=>p.name+(p.historical_portrait?'的历史图像':'的艺术想象画像');
function portraitCaption(p){const h=p.historical_portrait;if(!h)return p.portrait_available?'本地 Qwen-Image 绘画 · 艺术想象，非真实相貌':(PUBLIC_MODE?'暂未配图':'暂未配图 · 可在页尾用本机模型生成');return `${esc(h.display_type||(h.kind==='historical_photo'?'历史照片':'历史画像'))} · ${esc(h.date_label)} · ${esc(h.artist)}<br><a href="${esc(h.source_url)}" target="_blank" rel="noopener">图像出处与原始说明 ↗</a> · <a href="${esc(p.portrait)}" target="_blank" rel="noopener">查看完整图</a><details class="portrait-provenance"><summary>作者、年代与使用说明</summary><p>${esc(h.description)}<br>来源：${esc(h.credit)}<br>标注许可：${esc(h.license)}。${h.kind==='historical_photo'?'照片资料也须结合原始说明阅读。':'传世绘画可能晚于人物本人，不能据此认定真实相貌；绘制年代不等于人物生活年代。'}</p></details>`}

let app, pane, timeline, people, selected = null, job = null;
// Track the exact reading position, including expanded notes and the map year.
const trail = [];
let query = '', searching = false, savedScroll = 0, fromArticle = false, opener;
const icons = {
  search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>',
  back:'<path d="m10 5-7 7 7 7M3 12h18"/>',
  close:'<path d="M5 5l14 14M5 19 19 5"/>',
  next:'<path d="m9 5 7 7-7 7"/>'
};
function icon(key) {
  return `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${icons[key]}</svg>`;
}
const closeButton = `<button class="people-close icon-only" title="收起人物志，查看历史事件" aria-label="收起人物志">${icon('close')}</button>`;
function timespan(p) {
  if (p.witness_period && p.birth == null && p.death == null) return p.witness_period.label;
  if (p.date_basis === '单年纪事') return '纪事 ' + year(p.filter_start);
  if (p.profile_level === 'sourced_reference_card' && p.birth == null && p.reign_spans?.length)
    return '纪年 ' + year(p.filter_start) + '—' + year(p.filter_end === 0 ? -1 : p.filter_end);
  if (p.birth == null && p.death == null) {
    return p.filter_start != null && p.filter_end != null ?
      `${p.date_basis === '纪事区间'?'约活动':'活动'} ${year(p.filter_start)}—${year(p.filter_end === 0 ? -1 : p.filter_end)}` : '生卒待考';
  }
  return (p.approximate_dates && p.birth != null ? '约' : '') +
    (p.birth == null ? '?' : year(p.birth)) + '—' + (p.death == null ? '?' : year(p.death));
}
function identity(p) {
  return p.name + (p.personal_name && p.personal_name !== p.name ? ' · ' + p.personal_name : '');
}
function routeUrl(p) {
  const u = new URL(location.href);
  // The address bar can still carry the previous map stop until URL sync runs.
  const params = new URLSearchParams({year: String(app.year), bio: p.id});
  for (const key of ['lang','terrain']) if (u.searchParams.has(key)) params.set(key,u.searchParams.get(key));
  u.search = params;
  return u.pathname + u.search;
}
function sourceLink(p, ids=p.source_ids) {
  const labels = {primary:'原文', chronicle:'通鉴互读', reference:'资料导读', era_register:'纪年表', atlas:'江山时序'};
  const shortNames = {'北京市政府':'甲骨卜辞','中国国家博物馆':'国博','宝鸡市文物局':'宝鸡文物局'};
  const shown = new Set();
  return p.sources.filter(s => ids.includes(s.id) && !shown.has(s.url) && shown.add(s.url)).map(s => {
    const work = s.title.split('·')[0].trim();
    const book = s.id.startsWith('history_') ? shortNames[work] || (work.length > 8 ? '考据' : work) : '补证';
    const label = labels[s.id] || book;
    const title = [s.title,s.locator].filter(Boolean).join(' · ');
    return `<a class="source-inline" href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(title)}" aria-label="${esc(title)}">[${esc(label)}]</a>`;
  }).join(' ');
}
function momentLabel(moment) {
  return {context:'关联',period:'时代背景',estimated:'推定',connection:'交集'}[moment.kind] || '本年';
}
function row({p, moment, reigns}) {
  const era = reigns.map(r => (r.estimated?'推定 ':'') + r.era + app._toChineseEraNum(app.year-r.from+r.base) + '年').join('、');
  const thumb = p.portrait_available ? `<img src="${esc(p.portrait)}" alt="${esc(portraitAlt(p))}" loading="lazy">` : '';
  const intro = (moment?.kind === 'period' ? p.bio : moment?.text) || (era && p.profile_level==='sourced_reference_card' ? '' : p.bio);
  const regnal = p.reign_spans?.length && !era && !moment && p.profile_level==='sourced_reference_card';
  const caption = regnal ? '纪年 ' + p.reign_spans.map(r=>r.era).join('、') : intro;
  return `<button class="person-entry" data-person="${esc(p.id)}">${thumb}
    <span class="entry-text"><span class="entry-top"><strong>${esc(identity(p))}</strong><small>${esc(era || timespan(p))}</small></span>
    ${caption ? `<span class="entry-intro${moment && moment.kind!=='period'?' in-year':''}">${moment && moment.kind!=='period'?'<b>'+momentLabel(moment)+'</b> ':''}${esc(caption)}</span>` : ''}</span>${icon('next')}</button>`;
}
function formatReaderYear(y) {
  return (y < -841 ? '约' : '') + year(y) + ' 年';
}
function periodNote() {
  const d = app.dynasties[app.dynastyIdx];
  if (!d?.isSiteMap || query.trim()) return '';
  const current = d.milestones.find(m => m.year === app.year);
  const chronology = app.origins.chronology(app.year);
  const note = app.year < -841 ?
    '前841年以前按断代工程阶段年表分期。合段人物未必同年在世，王年为推定。' :
    app.year === -441 ? '哀王、思王先后短暂在位，考王即位，次年起算元年。' :
    '按周王纪年与可考活动列出。前403年接入原作的战国疆域。';
  return `<details class="early-note"><summary>${esc(current?.headline || app.formatEraLabel(app.year,d))}</summary>
    <p>${esc(note)} 图中遗址和都邑取今地附近示意。</p>
    ${current?.citations.filter(r=>r.url !== chronology.url).map(r=>`<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)}</a>`).join(' ')||''}
    <a href="${esc(chronology.url)}" target="_blank" rel="noopener">查看纪年依据</a>
    </details>`;
}
function results() {
  const rows = timeline.at(app.year, query);
  const summary = query.trim() ? '跨时期 · ' + rows.length + ' 人' : formatReaderYear(app.year) + ' · ' + rows.length + ' 人';
  pane.querySelector('.people-count').textContent = summary;
  const container = pane.querySelector('.people-results');
  const empty = query.trim() ? '未找到这个名字，可以试试本名或别号。' :
    '这一年暂无可确定的人物。可沿时间轴换一年，或点放大镜跨时期查找。';
  container.innerHTML = periodNote() + (rows.map(row).join('') || `<p class="people-empty">${empty}</p>`) +
    `<footer class="people-foot">${app.year < -841 ? '按时期收录，不代表同年在世。' : rows.some(r=>r.p.witness_period) ? '含按史事背景归组的人物，点开可查依据。' : '按生卒、纪年或可考活动列出。'}${PUBLIC_MODE?'<a href="PUBLIC_ABOUT.html" target="_blank" rel="noopener">版本与来源</a>':''}</footer>`;
  container.scrollTop = 0;
}
function list(restore=false) {
  selected = null;
  trail.length = 0;
  app._scheduleUrlSync();
  pane.innerHTML = `<header class="people-heading">
    <h2>同时期人物</h2><span class="people-count" role="status"></span>
    <button class="icon-only" id="people-find" title="跨时期查找人物" aria-label="跨时期查找人物" aria-expanded="${searching}">${icon('search')}</button>
    ${closeButton}</header>
    ${searching?`<div class="people-lookup"><input type="search" id="people-search" value="${esc(query)}" placeholder="跨时期查姓名、别号、年号或作品" aria-label="跨时期查姓名、别号、年号或作品" autocomplete="off"><button id="end-lookup">取消</button></div>`:''}
    <div class="people-results"></div>`;
  const find = pane.querySelector('#people-find');
  function exitLookup() {
    query = ''; searching = false; list(); pane.querySelector('#people-find').focus();
  }
  find.onclick = () => {
    if (searching) return exitLookup();
    app.stopAutoplay(); searching = true; list(); pane.querySelector('#people-search').focus();
  };
  if (searching) {
    const field = pane.querySelector('#people-search');
    field.oninput = () => { query = field.value; results(); };
    field.onkeydown = e => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'Escape') exitLookup();
      if (e.key === 'Enter') pane.querySelector('[data-person]')?.click();
    };
    pane.querySelector('#end-lookup').onclick = exitLookup;
  }
  pane.querySelector('.people-close').onclick = () => toggle(false);
  const container = pane.querySelector('.people-results');
  container.onclick = e => {
    const button = e.target.closest('[data-person]');
    if (!button) return;
    savedScroll = container.scrollTop;
    opener = button.dataset.person;
    const target = timeline.byId.get(opener);
    if (query.trim() && !timeline.at(app.year).some(row => row.p.id===target.id)) {
      const y = preferredYear(target);
      if (y != null && y >= app.minYear && y <= app.maxYear) {
        app.jumpToYear(y);
        opener = target.id;
      }
    }
    detail(target, true);
  };
  results();
  if (restore) {
    container.scrollTop = savedScroll;
    const button = container.querySelector(`[data-person="${opener}"]`);
    (button || find).focus({preventScroll:true});
  }
}
function references(refs) {
  return refs.map(r => {
    const label = esc([r.work, r.locator].filter(Boolean).join(' · '));
    return `<p>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${label}</a>` : label}${r.note?`<small>${esc(r.note)}</small>`:''}</p>`;
  }).join('');
}
function related(p, e) {
  // Only link another entry when its full name occurs in the text. Never infer a meeting.
  return people.filter(other => other.id !== p.id && other.name.length > 1 &&
    e.text.includes(other.name) && (!other.birth || other.birth <= e.year) && (!other.death || other.death >= e.year))
    .map(other => `<button class="crosslink" data-related="${esc(other.id)}">${esc(other.name)}</button>`).join('');
}
function yearButton(e) {
  if (e.year == null) return '<span class="person-event-date">年代未详</span>';
  const label = esc(e.year_label || year(e.year)) + '年';
  if (e.year < app.minYear || e.year > app.maxYear)
    return `<span class="person-event-date">${label} · 超出地图年代</span>`;
  return `<button class="year-link" data-year="${e.year}" ${e.coord?`data-lng="${e.coord[0]}" data-lat="${e.coord[1]}"`:''}
    title="在地图上查看该年${e.coord?'和事件地点（示意）':''}">${label}${e.place?' · '+esc(e.place):''}</button>`;
}
function atlasTimeline(p) {
  if (!p.atlas) return '';
  const items = p.atlas.entries.map(e => {
    const links = related(p,e);
    return `<li data-atlas-year="${e.year}"><div>${yearButton(e)}<small>${e.kind==='J'?'行迹':'关联史事'}</small></div>
      <p>${esc(e.text)}</p>${links?`<div class="crosslinks">另见 ${links}</div>`:''}
      ${e.references?.length?`<details class="entry-sources"><summary>查阅出处</summary>${references(e.references)}</details>`:`<a class="source-inline" href="${esc(e.record)}" target="_blank" rel="noopener">查看上游记录</a>`}</li>`;
  }).join('');
  return `<section class="atlas-reading" id="reading-atlas"><h3>行迹与史事</h3>
    <p class="person-date-note">据江山时序整理。关联史事标注事件地点，人物未必亲临。年与地名可在地图上查看。</p>
    <ol>${items}</ol></section>`;
}

function timelineMarkup(p){const items=[...p.events.map(e=>({sort:e.year??9999,html:`<li>${eventControl(e)}<span>${esc(e.text)} ${sourceLink(p,e.source_ids)}</span></li>`})),...(p.poems||[]).map(c=>({sort:c.year??c.anchor_year??9999,html:`<li class="poem-card"><span class="poem-kind">诗作名片 · ${c.year==null?'作年未定':year(c.year)+'年（通行系年）'}</span><h4>${esc(c.title)}</h4><blockquote>${esc(c.quote)}</blockquote><p>${esc(c.context)}</p><small>${esc(c.date_note)}</small><p><a href="${esc(c.source.url)}" target="_blank" rel="noopener">读作品原文 ↗</a>${c.year!=null?` · <button data-year="${c.year}">定位此年</button>`:''}</p></li>`}))];return items.sort((a,b)=>a.sort-b.sort).map(x=>x.html).join('')}
function reignMarkup(p){return p.reign_spans?.length?`<section class="person-reigns"><h3>王年与纪年范围</h3><p>按地图纪年表展示，生卒年另列。</p><ul>${p.reign_spans.map(e=>`<li><button data-year="${e.from}">${year(e.from)}—${year(e.to === 0 ? -1 : e.to)}年</button> ${esc(e.track)} · ${esc(e.era)}（起算${e.base}年${e.estimated?'，推定':''}）</li>`).join('')}</ul></section>`:''}
function eventControl(e){
 if(e.year==null)return '<span class="person-event-date">未系于确年</span>';
 const min=Math.min(...app.dynasties.map(d=>d.fromYear)),max=Math.max(...app.dynasties.map(d=>d.toYear));
 if(e.year<min||e.year>max)return `<span class="person-event-date">${esc(e.year_label||year(e.year))}年 · 超出原作地图年代</span>`;
 return `<button data-year="${e.year}">${esc(e.year_label||year(e.year))}年 · 地图</button>`;
}
function portraitTools(p){if(PUBLIC_MODE)return '';return `<details class="portrait-tools"><summary>用本机模型${p.historical_portrait?'创作替代绘画':p.portrait_available?'重新绘画':'绘制画像'}</summary><p>修改画面描述后生成艺术版本。历史图像仍保留为默认；实际排队与处理状态可见，可取消，生成不改变文字史实。</p><label>画面描述<textarea id="portrait-prompt" rows="4" maxlength="6000">${esc(p.portrait_description||p.portrait_brief)}</textarea></label><button id="portrait-generate">生成新画像</button><button id="portrait-cancel" hidden>取消本次任务</button><p id="portrait-status" role="status"></p><a id="portrait-download" hidden download>下载新画像</a></details>`;}

function preferredYear(p) {
  if (!p) return null;
  if (p.witness_period) return p.reign_spans?.[0]?.from ?? p.witness_period.start;
  return p.life_story?.works[0]?.year ?? p.reign_spans?.[0]?.from ??
    p.events.find(e => e.year != null)?.year ?? p.atlas?.entries.find(e => e.year !== p.birth)?.year ?? p.filter_start;
}
function kingSequence(p) {
  if (!p.king_sequence) return '';
  return `<nav class="king-sequence" aria-label="商周王表顺读">
    <span>王表</span>${p.king_sequence.map(k=>`<button class="crosslink" data-related="${esc(k.id)}" data-shared="${k.year}">
    ${esc(k.label)} · ${esc(k.name)}</button>`).join('')}</nav>`;
}
function connections(p) {
  if (!p.connections?.length) return '';
  return `<section id="reading-connections" class="person-connections" aria-label="人物关系">
    <h3>人物关系</h3><ol>${p.connections.map(link => {
      const target = timeline.byId.get(link.id);
      const sources = link.source_ids.map(id => p.sources.find(s => s.id === id)).map(s =>
        `<a href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.title)} · ${esc(s.locator)}">${esc(s.title)} ↗</a>`).join(' ');
      const jump = link.year == null ? '' : ` data-shared="${link.year}"`;
      return `<li><div class="connection-header">
        <button class="crosslink" data-related="${esc(target.id)}"${jump} aria-label="阅读${esc(target.name)}的人物志">${esc(target.name)}${icon('next')}</button>
        <span>${esc(link.kind)}</span>${link.year != null ? yearButton({...link,year_label:(link.year < -841 ? '约' : '') + year(link.year)}) : ''}
        </div><p>${esc(link.text)}</p><small>${sources}</small></li>`;
    }).join('')}</ol></section>`;
}
function articleYear(y) {
  if (!y || y < app.minYear || y > app.maxYear || y === app.year) return;
  fromArticle = true;
  try { app.jumpToYear(y); } finally { fromArticle = false; }
}
function followPerson(p, article, button) {
  const other = timeline.byId.get(button.dataset.related);
  if (!other) return;
  const buttons = [...article.querySelectorAll('[data-related]')];
  const open = [...article.querySelectorAll('details')].map(d => d.open);
  if (trail.length >= 100) trail.shift();
  const offset = button.getBoundingClientRect().top - article.getBoundingClientRect().top;
  trail.push({p,year:app.year,scroll:article.scrollTop,index:buttons.indexOf(button),offset,open});
  // An undated relationship does not by itself establish a shared year.
  const present = timeline.at(app.year).some(item => item.p.id === other.id);
  articleYear(Number(button.dataset.shared) || (!present && preferredYear(other)));
  detail(other, true);
}
function previousPerson() {
  const prev = trail.pop();
  if (!prev) return;
  articleYear(prev.year);
  detail(prev.p);
  const article = pane.querySelector('.person-article');
  article.querySelectorAll('details').forEach((d,i) => { d.open = !!prev.open[i]; });
  article.scrollTop = prev.scroll;
  const button = article.querySelectorAll('[data-related]')[prev.index];
  if (button) {
    // Re-align the link, even if changing year removed a temporary status
    // sentence or the reader resized the window while on the other biography.
    const offset = button.getBoundingClientRect().top - article.getBoundingClientRect().top;
    article.scrollTop += offset - prev.offset;
    button.focus({preventScroll:true});
  }
}
function detail(p, focus=false) {
  app.stopAutoplay();
  selected = p;
  app._scheduleUrlSync();
  const period = p.witness_period;
  const timing = period?.source_ids ?
    `<details class="early-note period-note"><summary>为什么列在这个时期 · ${esc(period.label)}</summary>
      <p>${esc(p.date_note)} ${sourceLink(p,period.source_ids)}</p>
      <p>${year(period.start)}—${year(period.end)}年供查找与对读，不能据此推断生卒年。</p></details>` :
    p.date_basis && !p.reign_spans?.length ? `<p class="person-date-note">${esc(p.date_note)}</p>` : '';
  const story = p.life_story ? window.JiangshanLifeStory(p,sourceLink) : '';
  const curated = p.profile_level === 'curated_biography';
  const biography = p.profile_level === 'sourced_reference_card' ? '来源导读' :
    curated ? '编辑简传' : '江山时序导读';
  const member = timeline.at(app.year).find(item => item.p.id === p.id);
  const highlight = member?.moment;
  const heading = `<header class="people-heading detail-heading">
    <button id="people-back">${icon('back')}同时期人物</button>
    ${trail.length?`<button id="previous-person" title="返回上一条人物记录">返回${esc(trail.at(-1).p.name)}</button>`:''}
    <span class="people-count">${formatReaderYear(app.year)}</span>${closeButton}</header>`;
  const intro = `<div class="person-summary"><div class="person-title"><h2 tabindex="-1">${esc(p.name)}</h2>
    <p>${esc(timespan(p))}</p><p>${esc([p.faction,...p.roles.filter(r=>r!=='其他')].filter(r=>r && r!=='参考纪年').join(' · '))}</p>
    ${p.personal_name && p.name!==p.personal_name?`<p>本名 <a href="${esc(p.name_source)}" target="_blank" rel="noopener">${esc(p.personal_name)}</a></p>`:''}</div>
    <figure class="person-image ${p.portrait_available?'':'portrait-pending'}">
      <img id="person-portrait" ${p.portrait_available?`src="${esc(p.portrait)}"`:'hidden'} alt="${esc(portraitAlt(p))}">
      <figcaption><details><summary>${p.historical_portrait?'图像出处':'艺术想象'}</summary>${portraitCaption(p)}</details></figcaption></figure></div>
    ${highlight?`<p class="reading-moment"><b>${formatReaderYear(app.year)}${highlight.kind==='life'?'':' · '+momentLabel(highlight)}</b>　${esc(highlight.text)}</p>`:''}
    <p class="person-bio">${esc(p.bio)} ${sourceLink(p)}</p>
    ${p.atlas?.bio ? `<details class="synopsis"><summary>另一则小传 · 江山时序</summary><p>${esc(p.atlas.bio)} ${sourceLink(p,['atlas'])}</p></details>`:''}
    ${p.reading_question ? `<p class="reading-question">${esc(p.reading_question)}</p>`:''}`;
  const body = story || (curated ? `<h3>生平与作品</h3><ul class="person-events">${timelineMarkup(p)}</ul>
    <h3>影响与评价</h3><p>${esc(p.achievement)} ${sourceLink(p)}</p>
    <p><b>编辑解读</b>　${esc(p.spirit)}</p>` : '');
  const sources = `<details id="reading-sources" class="person-sources"><summary>史料与考据说明</summary>
    <p>${biography} · ${esc(p.date_note)}</p>
    ${p.further_reading?`<h4>断代讨论</h4>${references(p.further_reading)}`:''}
    ${p.atlas?`<h4>上游著录的传记与卷次</h4>${references(p.atlas.references)}`:''}
    ${p.sources.map(s=>`<section><p><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>
      <small>${esc(s.type)} · ${esc(s.note)}</small><small>核对日期 ${esc(s.checked_on)}
      ${s.cached_text && s.cached_text!==s.url?` · <a href="${esc(s.cached_text)}" target="_blank" rel="noopener">本机原文快照</a>`:''}</small></p>
      ${s.excerpt?`<details class="source-excerpt"><summary>原文节选 · ${esc(s.locator||'本人相关段落')}</summary><blockquote>${esc(s.excerpt)}</blockquote></details>`:''}</section>`).join('')}
    <p>导读与编辑解读仅供参考。史料中的异说请结合原文考订。</p></details>`;
  pane.innerHTML = heading + `<article class="person-article">${intro}
    <nav class="reading-nav" aria-label="条目目录">
      ${story?'<button data-section=".life-story">人生篇章</button>':''}
      ${p.connections?.length?`<button data-section="#reading-connections">人物关系 ${p.connections.length}</button>`:''}
      ${p.life_story?.works.length?'<button data-section=".life-work">读作品</button>':''}
      ${p.atlas?`<button data-section="#reading-atlas">行迹与史事 ${p.atlas.entries.length}</button>`:''}
      ${p.route_available && p.atlas ? '<button id="person-route" title="在地图上按年浏览行迹与关联史事">地图年谱</button>' : ''}
      ${p.reign_spans?.length?'<button data-section=".person-reigns">纪年</button>':''}
      <button data-section="#reading-sources">史料</button>
    </nav>
    ${timing}${kingSequence(p)}${reignMarkup(p)}${body}${connections(p)}${atlasTimeline(p)}${sources}
    <div class="person-actions">
    <a href="${esc(routeUrl(p))}" id="person-share">人物固定链接</a><button id="person-export">保存人物资料</button></div>
    ${portraitTools(p)}</article>`;
  const article = pane.querySelector('.person-article');
  const back = pane.querySelector('#people-back');
  back.onclick = () => list(true);
  pane.querySelector('#previous-person')?.addEventListener('click',previousPerson);
  pane.querySelector('.people-close').onclick = () => toggle(false);
  article.querySelectorAll('[data-section]').forEach(button => button.onclick = () => {
    const section = (button.dataset.section==='#reading-atlas' && article.querySelector('.reading-now')) ||
      article.querySelector(button.dataset.section);
    if (!section) return;
    if (section.tagName === 'DETAILS') section.open = true;
    section.tabIndex = -1;
    section.focus({preventScroll:true});
    section.scrollIntoView({block:'start'});
  });
  article.querySelectorAll('[data-related]').forEach(b => b.onclick = () => followPerson(p,article,b));
  article.querySelectorAll('[data-year],[data-life-location]').forEach(b => b.onclick = () => {
    app.stopAutoplay();
    if (b.dataset.year) {
      articleYear(Number(b.dataset.year));
      pane.querySelector('.people-count').textContent = formatReaderYear(app.year);
      pane.querySelector('#person-share').setAttribute('href', routeUrl(p));
      pane.querySelector('.reading-moment')?.remove();
      markYear();
    }
    if (b.dataset.lng) app._panToward(Number(b.dataset.lng), Number(b.dataset.lat));
    article.querySelector('.person-map-year')?.remove();
    const feedback = document.createElement('span');
    feedback.className = 'person-map-year';
    feedback.setAttribute('role', 'status');
    feedback.textContent = b.dataset.lng ? '地图已定位 · 地点为示意' : '地图已切换到' + formatReaderYear(app.year);
    b.after(feedback);
  });
  pane.querySelector('#person-route')?.addEventListener('click', async ({currentTarget: button}) => {
    app.stopAutoplay();
    button.disabled = true;
    button.textContent = '加载年谱…';
    const status = article.querySelector('.route-status') || document.createElement('p');
    status.className = 'route-status person-date-note';
    status.setAttribute('role', 'status');
    status.remove();
    try {
      // Some profiles arrive only with lore_detail. Resolve the curated key
      // after loading it, never by guessing from a local ID or name.
      const [ready] = await Promise.all([app._ensurePerson(), app._ensureLoreDetail()]);
      if (!button.isConnected || pane.hidden || selected !== p) return;
      const key = p.atlas.key;
      if (!ready || !app._isLoreDetailLoaded() || app._resolvePersonProfiles(key)[0]?.key !== key)
        throw new Error('Missing map profile');
      const index = p.atlas.entries.findIndex(e => e.year === app.year);
      if (!app.openPersonChronicle(key, index)) throw new Error('No map events');
      toggle(false);
    } catch {
      if (!button.isConnected) return;
      status.textContent = '地图年谱暂未载入。请检查网络后重试，或点「行迹与史事」继续阅读。';
      article.querySelector('.reading-nav').after(status);
    } finally {
      button.disabled = false;
      button.textContent = '地图年谱';
    }
  });
  pane.querySelector('#person-export').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(p,null,2)],{type:'application/json'}));a.download=`${p.name}-人物资料.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
  pane.querySelector('#portrait-generate')?.addEventListener('click',()=>generate(p));
  pane.querySelector('#portrait-cancel')?.addEventListener('click',cancel);
  markYear();
  if (focus) back.focus({preventScroll:true});
  if (!PUBLIC_MODE && job?.person===p.id) poll(job.id);
}
function markYear() {
  pane.querySelectorAll('[data-atlas-year]').forEach(item =>
    item.classList.toggle('reading-now', Number(item.dataset.atlasYear) === app.year));
}

async function generate(p){
 const prompt=pane.querySelector('#portrait-prompt').value.trim();if(!prompt){pane.querySelector('#portrait-status').textContent='请先填写画面描述。';return}
 try{const r=await fetch('/api/portraits',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({person:p.id,prompt})});const a=await r.json();if(!r.ok)throw Error(a.error);job={id:a.id,person:p.id};sessionStorage.setItem('jiangshan-portrait-job',JSON.stringify(job));poll(a.id)}catch(e){pane.querySelector('#portrait-status').textContent='生成未启动：'+e.message+'；可稍后重试。'}
}
async function poll(id){
 if(selected?.id!==job?.person)return;
 const status=pane.querySelector('#portrait-status'),button=pane.querySelector('#portrait-generate'),cancelButton=pane.querySelector('#portrait-cancel');button.disabled=true;cancelButton.hidden=false;
 try{const r=await fetch('/api/portraits/'+id);const a=await r.json();if(!r.ok)throw Error(a.error);status.textContent=a.message;
 if(selected?.id!==job?.person)return;
 if(a.state==='done'){const img=pane.querySelector('#person-portrait');img.hidden=false;img.src=a.url;img.closest('figure').classList.remove('portrait-pending','historical-portrait');img.alt=selected.name+'的AI艺术想象画像';img.closest('figure').querySelector('figcaption').textContent='本机模型新绘画 · 艺术想象，非真实相貌';const link=pane.querySelector('#portrait-download');link.hidden=false;link.href=a.url;button.disabled=false;cancelButton.hidden=true;job=null;sessionStorage.removeItem('jiangshan-portrait-job');return}
 if(['error','cancelled'].includes(a.state)){button.disabled=false;cancelButton.hidden=true;job=null;sessionStorage.removeItem('jiangshan-portrait-job');return}
 setTimeout(()=>poll(id),1500);
 }catch(e){status.textContent='无法读取任务状态：'+e.message+'。请刷新人物页后重试。';button.disabled=false;cancelButton.hidden=true}
}
async function cancel(){if(!job)return;await fetch('/api/portraits/'+job.id+'/cancel',{method:'POST'});}

function toggle(open) {
  document.querySelector('#workspace-body').classList.toggle('people-mode', open);
  pane.hidden = !open;
  const button = document.querySelector('#act-people');
  button.setAttribute('aria-pressed', String(open));
  if (open && !selected && timeline) list();
  if (!open) button.focus();
  app._scheduleUrlSync();
  window.dispatchEvent(new Event('resize'));
}
const initialParams = new URLSearchParams(location.search);
async function init() {
  try { job = JSON.parse(sessionStorage.getItem('jiangshan-portrait-job')); } catch {}
  app = window.atlasApp;
  if (!app?.dynasties?.length) {setTimeout(init, 80); return;}
  pane = document.createElement('aside');
  pane.id = 'people-pane';
  pane.setAttribute('aria-label', '同时期人物百科');
  pane.innerHTML = '<p class="people-note" role="status">正在加载人物资料…</p>';
  const host = document.querySelector('#workspace-body');
  host.append(pane);
  host.classList.add('people-mode');
  const b = document.createElement('button');
  b.id = 'act-people';
  b.className = 'action-btn';
  b.textContent = '人物志';
  b.setAttribute('aria-pressed', 'true');
  b.onclick = () => {
    if (pane.hidden && app.activePerson) {
      const key = app.activePerson.profile?.key;
      const person = key && people?.find(p => p.atlas?.key === key);
      app.stopAutoplay();
      app.closeGenealogyCard();
      if (person) {
        toggle(true);
        detail(person, true);
        return;
      }
    }
    toggle(pane.hidden);
  };
  document.querySelector('.control-strip').prepend(b);
  try {
    const r = await fetch('data/people/people.json?v=5929b7a5cc');
    if (!r.ok) throw Error('HTTP ' + r.status);
    const catalog = await r.json();
    people = catalog.people;
    timeline = window.buildPeopleTimeline(catalog);
    const urlParams = app._urlStateParams;
    app._urlStateParams = function(...args) {
      const p = urlParams.apply(this, args);
      if (selected && !pane.hidden) p.set('bio', selected.id);
      return p;
    };
    const jump = app.jumpToYear;
    app.jumpToYear = function(...args) {
      const before = this.year;
      const result = jump.apply(this,args);
      if (this.year !== before) {
        query = ''; searching = false; savedScroll = 0; opener = null;
        if (!fromArticle) {
          selected = null;
          trail.length = 0;
          if (!pane.hidden) list();
        }
      }
      return result;
    };
    const bio = timeline.byId.get(initialParams.get('bio'));
    const period = catalog.periods.find(p => p.id === initialParams.get('period'));
    if (!['year','event','person','polity','trace'].some(key => initialParams.has(key))) {
      const y = preferredYear(bio) ??
        (period ? (period.from < -403 ? period.from : Math.floor((period.from + period.to) / 2)) : app.minYear);
      app.jumpToYear(Math.max(app.minYear, Math.min(y, app.maxYear)));
    }
    const mapLink = ['event','person','polity','trace'].some(key => initialParams.has(key));
    toggle(!mapLink || !!bio);
    if (bio) detail(bio);
  } catch (err) {
    pane.innerHTML = `<p role="alert">人物资料加载失败（${esc(err.message)}）。请刷新页面重试。</p>`;
  }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
