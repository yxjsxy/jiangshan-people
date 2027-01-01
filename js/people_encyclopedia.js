/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
/* Sourced historical catalog; extends the original atlas without replacing its map. */
import './people_life_story.js?v=0b9a4211d4';
import './people_journey.js?v=17e444580c';
import './people_timeline.js?v=96bc2ddf59';

import { showReadings } from './people_readings.js?v=63a4946f28';
import { installYearJump, yearGloss } from './people_year.js?v=eede4692cd';
import { bindFolios } from './people_folio.js?v=ca665e91b3';
import { installMapNotes } from './people_map_notes.js?v=a27ee38db5';
import { wikiTools, lifespan } from './people_wiki.js?v=a9a387139e';
import { lifeLine, bindLife } from './people_life_play.js?v=0f0c9d5ab1';
import { installLayers } from './people_layers.js?v=f3072272aa';
import { openLibrary } from './people_loader.js?v=7fe7b736e5';

(() => {
'use strict';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PUBLIC_MODE=window.JIANGSHAN_PUBLIC===true;
const year=y=>y==null?'年代不详':y<0?`前${-y}`:String(y);
const wiki=wikiTools({esc,year});
function portraitAlt(p){
  return p.name+'的'+(p.historical_portrait?.display_type || (p.portrait_kind?.startsWith('historical_') ? '历史图像' : '艺术想象画像'));
}
function portraitCaption(p, img){
  const h=img.dataset.local ? null : p.historical_portrait;
  const link=(url,label)=>/^https:\/\//i.test(url||'') ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>` : '';
  if(!h) return `<p>艺术想象画像 · 非历史图像，非真实相貌</p>`;
  const kind=h.display_type || (h.kind==='historical_photo'?'历史照片':'历史画像');
  const terms=link(h.license_url?.replace(/^http:/,'https:'),h.license==='Public domain'?'公有领域':h.license);
  return `<p class="portrait-meta">${esc(kind)} · ${esc(h.date_label)}<br>${esc(h.artist)}</p>
    <p>${esc(h.credit)}</p>
    <p class="portrait-links">${link(h.collection_url,'馆藏记录')}${link(h.source_url,'图像出处')}${terms||esc(h.license)}${link(h.collection_terms,'馆方条款')}</p>
    <details><summary>图像说明与使用范围</summary>
    <p>${esc(h.description)}</p><p>${h.kind==='historical_photo'?'照片资料也须结合原始说明阅读。':(/容貌|相貌/.test(h.description)?'':'画中形象不能用于认定本人的真实相貌。')}</p></details>`;
}
function showPortrait(p, img){
  const full = img.dataset.local ? img.src : p.portrait;
  const box=document.createElement('dialog');
  box.className='portrait-viewer';
  box.setAttribute('aria-labelledby','portrait-heading');
  box.innerHTML=`<form method="dialog"><h2 id="portrait-heading">${esc(p.name)}</h2>
    <button autofocus aria-label="关闭图像">关闭</button></form>
    <div class="portrait-content"><div class="portrait-plate">
      <a href="${esc(full)}" target="_blank" rel="noopener" aria-label="另页查看完整图">
        <img ${img.hidden?'hidden':`src="${esc(img.src)}"`} alt="${esc(img.alt)}"></a>
      <div class="portrait-progress" role="status"></div>
      <button type="button" class="portrait-retry" hidden>重新加载原图</button>
    </div><div class="portrait-info">
    ${portraitCaption(p,img)}<p><a href="${esc(full)}" target="_blank" rel="noopener">另页查看完整图 ↗</a></p>
    </div></div>`;
  const retry = box.querySelector('.portrait-retry');
  const status = box.querySelector('.portrait-progress');
  const plate = box.querySelector('.portrait-plate a');
  let pending;
  function enlarge() {
    retry.hidden = true;
    status.textContent = '正在加载原图…';
    const photo = pending = new Image();
    photo.alt = img.alt;
    photo.onload = () => {
      if (!box.open || pending !== photo) return;
      plate.replaceChildren(photo);
      status.textContent = '';
    };
    photo.onerror = () => {
      if (!box.open || pending !== photo) return;
      status.textContent = '原图暂时无法加载，请检查网络后重试。';
      retry.hidden = false;
    };
    photo.src = full;
  }
  retry.onclick = enlarge;
  box.addEventListener('close',()=>{
    if (pending && !pending.complete) pending.removeAttribute('src');
    box.remove();
  },{once:true});
  box.addEventListener('click',event=>{if(event.target===box)box.close();});
  box.addEventListener('keydown',event=>event.stopPropagation());
  document.body.append(box);
  box.showModal();
  if (img.src !== plate.href || img.hidden) enlarge();
}

let app, pane, timeline, people, library, selected = null, job = null;
let readingTicket = 0, searchLoad = null, searchError = false, searchTimer;
// Track the exact reading position, including expanded notes and the map year.
const trail = [];
let query = '', searching = false, savedScroll = 0, fromArticle = false, opener;
let chronicle, chronicleOrigin = null, listYear = null;
let readingPosition = null;
let eraOpen = null;
let landscape = {sync() {}, clear() {}}, life = null;
let layers = {match: () => true, keep() {}};
// Hide the map to read, or put it back. A phone starts with the text at full
// height: its map would leave barely a dozen lines. The choice is remembered.
const wideKey = () => app._isMobileViewport() ? 'jiangshan-reading-phone' : 'jiangshan-reading-wide';
let wide = null, wideMode = '';
function isWide() {
  if (wide === null || wideMode !== wideKey()) {
    wideMode = wideKey();
    let saved = null;
    try { saved = localStorage.getItem(wideMode); } catch {}
    wide = saved === null ? app._isMobileViewport() : saved === '1';
  }
  return wide;
}
function setWide(on, remember=true) {
  if (on === isWide()) return;
  wide = on;
  if (remember) try { localStorage.setItem(wideKey(), on ? '1' : '0'); } catch {}
  applyWide();
}
function applyWide() {
  const on = isWide();
  document.querySelector('#workspace-body').classList.toggle('reading-wide', on);
  const button = pane.querySelector('#reading-wide');
  if (button) {
    button.setAttribute('aria-pressed', String(on));
    button.title = on ? '显示地图' : '展开阅读';
    button.setAttribute('aria-label', button.title);
    button.innerHTML = icon(on ? 'map' : 'expand') + `<span>${on ? '地图' : '展读'}</span>`;
  }
  placeCard();
}
// One column beside the map. With room to spare the facts stand next to the text.
function placeCard() {
  const article = pane.querySelector('.person-article'), card = article?.querySelector('.person-card');
  if (!card) return;
  const aside = isWide() && app._windowSize()[0] > 900;
  article.classList.toggle('has-side', aside);
  if (aside) { if (card.parentNode !== article) article.append(card); }
  else if (card.parentNode === article) article.querySelector('.reading-moment').after(card);
}
function targetPosition(node) {
  const match = /^(life-chapter|life-work|atlas-event)-(\d+)$/.exec(node?.id || '');
  if (!match) return null;
  const key = match[1]==='atlas-event' ? 'entry' : match[1].slice(5);
  return [key, Number(match[2])+1];
}
function positionParams(params) {
  if (!readingPosition) return;
  // Chapters are inserted between existing episodes. Only at the URL
  // boundary translate display order to a stable publication number.
  const [key,n] = readingPosition;
  const refs = key==='chapter' ? selected?.life_story?.chapter_refs : null;
  params.set(key,String(refs?.[n-1] ?? n));
  if (readingPosition?.[2]==='source') params.set('source','1');
}
// Explicit reading choices can be shared right away. Timeline scrubbing and
// continuous playback keep the atlas's debounced history updates.
function syncReadingURL() {
  if (app._urlSyncArmed && !app.challenge && !app.playing && !app.isScrubbing &&
      typeof app._writeUrlState==='function') app._writeUrlState();
  else app._scheduleUrlSync();
}
function rememberPosition(position=null) {
  readingPosition = position;
  const link = pane.querySelector('#person-share');
  if (link && selected) link.href = routeUrl(selected);
  syncReadingURL();
}
const icons = {
  contents:'<path d="M8 5h13M8 12h13M8 19h13M3 5h.3M3 12h.3M3 19h.3"/>',
  switch:'<path d="M3 8h17l-4-4M21 16H4l4 4"/>',
  search:'<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>',
  back:'<path d="m10 5-7 7 7 7M3 12h18"/>',
  close:'<path d="M5 5l14 14M5 19 19 5"/>',
  next:'<path d="m9 5 7 7-7 7"/>',
  expand:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  map:'<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>'
};
function icon(key) {
  return `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${icons[key]}</svg>`;
}
const wideButton = '<button type="button" id="reading-wide" class="reading-wide-toggle"></button>';
const closeButton = `<button class="people-close icon-only" title="收起人物志，查看历史事件" aria-label="收起人物志">${icon('close')}</button>`;
function readerSwitch(history) {
  const item = (label, active, target) => active ?
    `<h2 tabindex="-1" aria-current="page">${label}</h2>` :
    `<button type="button" class="reader-switch" aria-controls="${target}">${label}</button>`;
  return `<div class="reader-views" role="group" aria-label="右栏视图">
    ${item('同时期人物',!history,'people-pane')}${item('史志',history,'chronicle-pane')}</div>`;
}
function timespan(p) {
  if (p.witness_period && p.birth == null && p.death == null) return p.witness_period.label;
  const range = (a,b) => a === b ? year(a) + ' 年' : year(a) + '—' + year(b);
  if (p.profile_level === 'sourced_reference_card' && p.birth == null && p.death == null && p.reign_spans?.length)
    return '纪年 ' + range(p.filter_start,p.filter_end === 0 ? -1 : p.filter_end);
  if (p.birth == null && p.death == null) {
    // A single attested year (e.g. 黄盖 at Red Cliffs) is not a lifespan.
    const dates = window.buildPeopleTimeline.attested(p);
    if (dates.length) return '纪事 ' + range(Math.min(...dates),Math.max(...dates));
    if (p.filter_start != null && p.filter_end != null)
      return '约活动于 ' + range(p.filter_start,p.filter_end === 0 ? -1 : p.filter_end);
    return '生卒待考';
  }
  if (p.birth == null) return '卒于 ' + year(p.death) + ' 年';
  if (p.death == null) return (p.approximate_dates?'约':'') + '生于 ' + year(p.birth) + ' 年';
  return (p.approximate_dates ? '约' : '') + range(p.birth,p.death) + (p.disputed_dates ? '（一说）' : '');
}
function identity(p) {
  return p.name + (p.personal_name && p.personal_name !== p.name ? ' · ' + p.personal_name : '');
}
function routeUrl(p) {
  const u = new URL(location.href);
  // The address bar can still carry the previous map stop until URL sync runs.
  const params = new URLSearchParams({year: String(app.year), bio: p.id});
  for (const key of ['lang','terrain']) if (u.searchParams.has(key)) params.set(key,u.searchParams.get(key));
  if (selected === p) positionParams(params);
  u.search = params;
  return u.pathname + u.search;
}
function groupedSources(sources) {
  const groups = new Map();
  for (const s of sources) {
    if (!groups.has(s.url)) groups.set(s.url, []);
    groups.get(s.url).push(s);
  }
  return [...groups.values()];
}
function referenceList(p) {
  return groupedSources(p.sources).map(group => {
    const s = group[0];
    const notes = group.map(item => `<div data-reference="${esc(item.id)}">
      ${item.title!==s.title ? `<strong>${esc(item.title)}</strong>` : ''}
      <small>${esc(item.type)} · ${esc(item.note)}</small>
      <small>核对日期 ${esc(item.checked_on)}
        ${item.cached_text && item.cached_text!==item.url ? ` · <a href="${esc(item.cached_text)}" target="_blank" rel="noopener">本机原文快照</a>` : ''}</small>
      ${item.excerpt ? `<details class="source-excerpt"><summary>原文节选 · ${esc(item.locator||'本人相关段落')}</summary><blockquote>${esc(item.excerpt)}</blockquote></details>` : ''}
    </div>`).join('');
    return `<section class="source-volume"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)} ↗</a>
      ${group.length > 1 ? `<details class="source-passages"><summary>查看 ${group.length} 处引文与出处</summary>${notes}</details>` : notes}</section>`;
  }).join('');
}

function sourceLink(p, ids=p.source_ids) {
  const labels = {primary:'原文', chronicle:'通鉴互读', reference:'资料导读', era_register:'纪年表', atlas:'江山时序'};
  const shortNames = {'北京市政府':'甲骨卜辞','中国国家博物馆':'国博','宝鸡市文物局':'宝鸡文物局'};
  return groupedSources(p.sources.filter(s => ids.includes(s.id))).map(group => {
    const s = group[0];
    const work = s.title.split('·')[0].trim();
    const book = s.id.startsWith('history_') || s.id.startsWith('book_') ? shortNames[work] || (work.length > 8 ? '考据' : work) : '补证';
    const label = window.JiangshanLifeStory.volumeLabel(s) || labels[s.id] || book;
    const title = [s.title,...new Set(group.map(item=>item.locator))].filter(Boolean).join(' · ');
    return `<a class="source-inline" href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(title)}" aria-label="${esc(title)}">[${esc(label)}]</a>`;
  }).join(' ');
}
function momentLabel(moment) {
  return {context:'关联',period:'时代背景',estimated:'推定',connection:'交集',date:'纪年',journey:'行迹'}[moment.kind] || '本年';
}
function eraNotice(p) {
  return '沿用纪年 · ' + p.name + '已于' + year(p.death) + '年去世';
}
function matchedLine(reading) {
  const title = reading.kind==='passage' ? '原文 · '+reading.title+'　' : reading.title.startsWith('《') ? reading.title : `《${reading.title}》`;
  const text = reading.preview;
  const range = text && timeline.locate(text,query);
  const excerpt = range ? esc(text.slice(0,range[0]))+`<mark>${esc(text.slice(...range))}</mark>`+esc(text.slice(range[1])) : esc(text);
  const date = reading.year ? year(reading.year)+'年' : '';
  return `<span class="entry-intro entry-line"><b>${esc(title)}${esc(date)}</b>${excerpt}</span>`;
}
function markLine(section, term, source=false) {
  const node = section.querySelector(source ? '.chapter-passage blockquote' : '.life-original');
  if (!node || !term || (!source && node.childElementCount)) return;
  const text = node.textContent;
  const hit = timeline.locate(text,term);
  if (!hit) return;
  const mark = document.createElement('mark');
  mark.className = 'matched-verse';
  mark.textContent = text.slice(...hit);
  const summary = !source && section.querySelector('.life-full-work summary');
  const title = section.querySelector('h5')?.textContent;
  if (summary && title) summary.textContent = (title.startsWith('《') ? title : '《'+title+'》')+'原文';
  node.replaceChildren(text.slice(0,hit[0]),mark,text.slice(hit[1]));
  requestAnimationFrame(()=>{
    if (!mark.isConnected || !section.contains(document.activeElement)) return;
    const pane = mark.closest('.person-article');
    if (!pane) return;
    const here = mark.getBoundingClientRect(), bounds = pane.getBoundingClientRect();
    if (here.top < bounds.top+88 || here.bottom > bounds.bottom-40)
      mark.scrollIntoView({block:'center',inline:'nearest',container:'nearest'});
  });
}
function captionHTML({p, moment, reigns, inheritedEra, reading}, era) {
  if (reading) return matchedLine(reading);
  if (p.bio == null) return '<span class="entry-intro waiting" aria-busy="true">正在载入年事…</span>';
  const dated = !inheritedEra && moment && moment.kind!=='period';
  // Always say who this is. A dated line adds what happened in the chosen year.
  const who = `<span class="entry-intro${dated || inheritedEra ? ' entry-who' : ''}">${esc(p.bio)}</span>`;
  if (inheritedEra) return who + `<span class="entry-intro in-year">${esc(eraNotice(p))}</span>`;
  return who + (dated ? `<span class="entry-intro in-year"><b>${momentLabel(moment)}</b> ${esc(moment.text)}</span>` : '');
}
// The year of an era: 元, 二 … 十九, 二十, 三十一.
function ordinal(n) {
  if (n <= 1) return '元';
  const digits = '零一二三四五六七八九', tens = Math.floor(n/10);
  return (tens > 1 ? digits[tens] : '') + (tens ? '十' : '') + (n%10 ? digits[n%10] : '');
}
function row(data) {
  const {p, reigns, reading, throne} = data;
  const era = reigns.map(r => (r.estimated?'推定 ':'') + r.era + ordinal(app.year-r.from+r.base) + '年').join('、');
  const thumb = p.portrait_available ? `<img src="${esc(p.portrait)}" alt="${esc(portraitAlt(p))}" loading="lazy">` : '';
  return `<button class="person-entry" data-person="${esc(p.id)}"${reading ? ` data-found-${reading.kind==='passage'?'chapter':'work'}="${reading.index+1}" data-found-year="${reading.year || ''}"` : ''}>${thumb}
    <span class="entry-text"><span class="entry-top"><strong>${esc(identity(p))}</strong><small>${esc(era || (!reading && throne?.title) || timespan(p))}</small></span>
    ${captionHTML(data,era)}</span>${icon('next')}</button>`;
}
// What happened in the chosen year, as the atlas and the period overview tell it.
function yearStory() {
  const d = app.dynasties[app.dynastyIdx];
  const events = d?.isSiteMap ? [] : (d?.milestones || []).filter(m => m.year === app.year).map(m => app.milestoneHeadline(d,m));
  const turns = (library.eraRows || []).flatMap(era => era.turns).filter(t => t.year === app.year);
  const land = library.landscape.find(l => l.year === app.year);
  const named = [...events,...turns.map(t => t.title)].join('；');
  return {named, land:land?.text, ids:new Set(turns.flatMap(t => t.people.map(q => q.id))),
    headline:d?.isSiteMap ? '' : events.join('；') || turns[0]?.title || land?.title || ''};
}
// The rulers of the year come first, then the people of its event. Their contemporaries
// follow in an order that does not change with the year, so the eye can keep its place.
function yearRows(rows) {
  if (app.year < -841) return rows.map(row).join('');
  const {named, ids, headline, land} = yearStory();
  const rulers = rows.filter(r => r.throne), others = rows.filter(r => !r.throne);
  const cast = timeline.cast(others,named,ids);
  const recorded = timeline.company(others.filter(r => timeline.onRecord(r) && !cast.includes(r)),app.year);
  const rest = timeline.company(others.filter(r => !cast.includes(r) && !recorded.includes(r)),app.year);
  if (!headline) return [...rulers,...cast,...recorded,...rest].map(row).join('');
  const part = (label,items) => items.length ? `<h3 class="year-others">${label}</h3>${items.map(row).join('')}` : '';
  return `<section class="year-focus" aria-label="${esc(formatReaderYear(app.year))}的大事">
    <h3 class="year-story"><span>${esc(formatReaderYear(app.year))}</span>${esc(headline)}</h3>${land ? `<p class="year-land">${esc(land)}</p>` : ''}</section>
    ${part(app.year < -221 ? '君王' : '帝王',rulers)}
    ${cast.length ? `<section class="year-focus" aria-label="当事人">${part('当事人',cast)}</section>` : ''}
    ${part('同一年里',recorded)}${part('同时期的人',rest)}`;
}
// Shared by both views. The body of a period is one small file, read on demand.
function bindEras(host, redraw, open) {
  host.addEventListener('toggle', e => {
    const bar = e.target;
    if (!bar.matches?.('.era-bar') || !bar.isConnected) return;
    if (bar.open) eraOpen = bar.dataset.era;
    else if (eraOpen === bar.dataset.era) eraOpen = null;
    if (!bar.open || library.eraRows) return;
    library.eras().then(items => {
      if (!bar.isConnected) return;
      const era = items.find(row => row.id === bar.dataset.era);
      if (era) bar.querySelector('.era-body').innerHTML = wiki.eraBody(era,app.year);
    }, () => {
      if (bar.isConnected) bar.querySelector('.era-body').innerHTML = '<p role="alert">时代脉络暂未载入，收起后再展开即可重试。</p>';
    });
  }, true);
  host.addEventListener('click', e => {
    const turn = e.target.closest('[data-era-year]'), who = e.target.closest('[data-era-person]');
    if (!turn && !who) return;
    e.stopPropagation();
    app.stopAutoplay();
    if (who) return open(who.dataset.eraPerson);
    const y = Number(turn.dataset.eraYear), top = host.scrollTop;
    if (y !== app.year) app.jumpToYear(y);
    else redraw();
    // A new year rebuilds the list. Put the reader back at the same line.
    const view = host.isConnected ? host : pane.querySelector('.people-results');
    if (!view) return;
    view.scrollTop = top;
    view.querySelector(`[data-era-year="${y}"]`)?.focus({preventScroll:true});
  });
}
function readFromEra(id) {
  const person = timeline.byId.get(id);
  if (!person) return;
  savedScroll = pane.querySelector('.people-results')?.scrollTop || 0;
  opener = id;
  detail(person,true);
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
// An exact name, alias or group lookup needs only the timeline directory.
let expandedQuery = '';
function namesOnly() {
  return query.trim() && expandedQuery!==query && timeline.identifies(query);
}
function queueSearch(field) {
  delete field.dataset.pending;
  clearTimeout(searchTimer);
  if (query !== field.value) expandedQuery = '';
  query = field.value;
  results();
  if (!query.trim() || timeline.searchable || searchLoad || namesOnly()) return;
  // Do not request a full search index in the middle of typing a name.
  const delay = query.trim().length===1 ? 480 : 135;
  searchTimer = setTimeout(()=>{
    if (field.isConnected && query.trim() && !selected && !pane.hidden && !namesOnly()) warmSearch();
  }, delay);
}
function warmSearch() {
  if (timeline.searchable || searchLoad) return;
  searchError = false;
  function updateList() {
    if (!searching || selected || !query.trim() || !pane.querySelector('.people-results')) return;
    const active = document.activeElement?.dataset.person;
    const top = pane.querySelector('.people-results').scrollTop;
    results();
    if (top) pane.querySelector('.people-results').scrollTop=top;
    if (active) [...pane.querySelectorAll('[data-person]')].find(b=>b.dataset.person===active)?.focus();
    const field = pane.querySelector('#people-search');
    if (field?.dataset.pending === query && document.activeElement === field) {
      const first = pane.querySelector('[data-person]');
      if (first || !searchLoad) delete field.dataset.pending;
      first?.click();
    }
  }
  const active = () => !!(query.trim() && searching && !selected && !pane.hidden && !namesOnly());
  searchLoad = library.search(updateList, active).catch(() => {searchError = true;}).finally(() => {
    searchLoad = null;
    updateList();
  });
}
function lookupGroups() {
  if (!searching || query.trim() || !timeline.groupTitles.length) return '';
  const choices = timeline.groupTitles.map(t=>
    `<button type="button" data-lookup-group="${esc(t)}">${esc(t)}</button>`).join('');
  return `<details class="lookup-groups"><summary>按组找人 · 建安七子、三苏等 ${timeline.groupTitles.length} 组</summary>
    <nav aria-label="选一组人物">${choices}</nav></details>`;
}
function listFoot(rows) {
  return `<footer class="people-foot">${app.year < -841 ? '按时期收录，不代表同年在世。' : rows.some(r=>r.p.witness_period) ? '含按史事背景归组的人物，点开可查依据。' : '按生卒、纪年或可考活动列出，当年有事的人在前。'}${PUBLIC_MODE?'<a href="PUBLIC_ABOUT.html" target="_blank" rel="noopener">版本与来源</a>':''}</footer>`;
}
function listHead() {
  return `<header class="people-heading">
    ${readerSwitch(false)}<span class="people-count" role="status"></span>
    <button class="icon-only" id="people-find" title="跨时期查找人物" aria-label="跨时期查找人物" aria-expanded="${searching}">${icon('search')}</button>
    ${closeButton}</header>`;
}
// The people of the opening year, from the small files started in index.html. They stand on
// the page while the atlas and the full directory are still on their way, set by the same
// functions as the list that follows, so that nothing moves when it does.
let early = null;
const buttonName = b => b.dataset.person ? `[data-person="${b.dataset.person}"]` : b.id ? '#' + b.id : '.' + b.classList[0];
// The full list replaces the early one in place: same position, pictures and focus.
function takeOver(draw) {
  const top = pane.querySelector('.people-results')?.scrollTop ?? early.list?.top, active = document.activeElement;
  const pictures = new Map([...pane.querySelectorAll('.person-entry img')].map(img => [img.getAttribute('src'),img]));
  const focused = pane.contains(active) && active.matches('button') && buttonName(active);
  eraOpen = pane.querySelector('.era-bar[open]')?.dataset.era || null;
  draw();
  const results = pane.querySelector('.people-results');
  if (!results) return;
  for (const img of results.querySelectorAll('.person-entry img')) {
    const loaded = pictures.get(img.getAttribute('src'));
    if (loaded) img.replaceWith(loaded);
  }
  results.scrollTop = top;
  if (focused) pane.querySelector(focused)?.focus({preventScroll:true});
}
async function firstPage() {
  const slot = document.querySelector('#people-wait'), pool = window.JiangshanFirstPage;
  if (!slot || !pool || document.querySelector('#workspace-body').matches('.has-article, :not(.people-mode)')) return;
  const files = JSON.parse(document.getElementById('reader-files').textContent);
  const opening = initialParams.has('year') ? Number(initialParams.get('year')) : -1600;
  const numbers = files.bands.find(([start]) => opening >= start)?.[1] || [];
  const started = kind => numbers.map(n => {
    const name = kind + '-' + String(n).padStart(2,'0') + '.json?';
    return [...pool].find(([url]) => url.includes(name))?.[1].ready;
  });
  const names = started('names'), labels = started('labels');
  if (!numbers.length || [...names,...labels].some(ready => !ready)) return;
  const pages = await Promise.all(names), captions = await Promise.all(labels);
  if (library || !slot.isConnected || pages.some((page,i) => page.version !== files.names[numbers[i]])) return;
  const all = key => pages.flatMap(page => page[key]);
  // A period that spans two volumes is in both files.
  const eras = [...new Map(all('eras').map(era => [era[0],era])).values()];
  const directory = {readerVersion:1, periods:[], searchForms:'  ', people:all('people'),
    era_registry:all('era_registry'), thrones:all('thrones'), eras:{rows:eras}};
  const brief = window.buildPeopleTimeline(directory);
  numbers.forEach((n,i) => brief.attachLabels('labels-'+String(n).padStart(2,'0'),captions[i].items));
  const told = pages.map(page => page.events[opening]).find(Boolean) || [];
  const note = pages.map(page => page.notes[opening]).find(Boolean);
  const kept = [app,library,timeline], host = slot.parentElement;
  let html, rows;
  app = {year:opening, dynastyIdx:0, milestoneHeadline:(d,m)=>m.headline,
    dynasties:[{isSiteMap:opening < -403, milestones:told.map(headline => ({year:opening,headline}))}]};
  library = {directory, landscape:[]};
  timeline = brief;
  try {
    rows = timeline.at(opening);
    html = wiki.eraBars(directory,null,opening,null) +
      (opening < -403 ? `<details class="early-note"><summary>${esc(note)}</summary></details>` : '') +
      yearRows(rows) + listFoot(rows);
    if (!rows.length) return;
  } finally {
    [app,library,timeline] = kept;
  }
  host.innerHTML = listHead() + `<div class="people-results">${html}</div>`;
  host.querySelector('.people-count').textContent = formatReaderYear(opening) + ' · ' + rows.length + ' 人';
  early = {ids:rows.map(r => r.p.id), press:null};
  // What is pressed now happens as soon as it can. A biography needs only its own file.
  for (const part of host.children) part.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    host.querySelector('[aria-busy=true]')?.removeAttribute('aria-busy');
    button.setAttribute('aria-busy','true');
    const press = early.press = buttonName(button);
    if (button.dataset.person) firstLife(button.dataset.person,opening,() => early.press === press).catch(()=>{});
  });
  window.dispatchEvent(new Event('jiangshan:names-ready'));
}
// The file a biography is in, as index.html lists them. The library finds it here later.
function lifeFile(id) {
  const pool = window.JiangshanFirstPage;
  for (const [part,ids] of Object.entries(JSON.parse(document.getElementById('reader-files').textContent).parts)) {
    if (!ids.includes(id,1)) continue;
    const url = new URL('data/people/reader/'+part+'.json?v='+ids[0],document.baseURI).href;
    if (!pool.has(url)) {
      const ready = fetch(url,{priority:'high'}).then(r => { if (!r.ok) throw Error('HTTP '+r.status); return r.json(); });
      ready.catch(()=>{});
      pool.set(url,{ready});
    }
    return pool.get(url).ready;
  }
  return null;
}
// One life, read before the directory and the atlas are in. The address of a person is what
// readers pass on, and on a slow line the text would otherwise wait for everything else.
async function firstLife(id, at=null, wanted=() => true) {
  const host = document.querySelector('#people-pane'), main = document.querySelector('#workspace-body');
  if (!host || !window.JiangshanFirstPage || !main.matches('.people-mode')) return;
  const p = (await lifeFile(id))?.items.find(row => row.id === id);
  if (!p?.life_story || library || !host.isConnected || !wanted()) return;
  const brief = lone(p);
  const names = new Map((p.connections || []).map(c => [c.id,c.name]));
  const kept = [app,library,timeline,pane], results = host.querySelector('.people-results');
  // The names stay at hand, with their place, for a reader who goes back at once.
  const list = results && {nodes:[...host.childNodes], top:results.scrollTop};
  app = {year:at ?? preferredYear(p), dynasties:[{fromYear:-1600,toYear:new Date().getFullYear()}], _isMobileViewport:() => innerWidth <= 900, _windowSize:() => [innerWidth,innerHeight]};
  timeline = {at:brief.at, byId:{get:key => key === id ? p : {id:key,name:names.get(key) || '…'}}};
  pane = host;
  try {
    const html = articleHTML(p);
    host.replaceChildren();
    host.innerHTML = html;
    main.classList.add('has-article');
    applyWide();
  } finally {
    [app,library,timeline,pane] = kept;
  }
  early = {ids:null,press:null,...early,life:id,list,moved:false,then:null};
  if (list) {
    // One entry for the article, as people_layers.js would have made it.
    const url = new URL(location.href);
    url.searchParams.set('year',at);
    url.searchParams.set('bio',id);
    try { history.pushState({layer:1},'',url); } catch {}
    addEventListener('popstate',namesAgain);
  }
  const article = host.querySelector('.person-article');
  const portrait = article.querySelector('#person-portrait');
  portrait.onerror = () => { portrait.hidden = true; };
  const target = initialParams.get('bio') === id && linkedSection(p,initialParams);
  if (target) article.querySelector(target)?.scrollIntoView({block:'start',inline:'nearest',container:'nearest'});
  for (const kind of ['wheel','touchmove','keydown','pointerdown'])
    article.addEventListener(kind,() => { early.moved = true; },{passive:true});
  host.firstElementChild.addEventListener('click',later);
  article.addEventListener('click',later);
  function later(e) {
    const button = e.target.closest('button');
    if (!button) return;
    if (list && button.id === 'people-back') return history.state?.layer ? history.back() : namesAgain();
    const section = button.dataset.section && article.querySelector(button.dataset.section);
    if (section) {
      const closed = section.closest('details');
      if (closed) closed.open = true;
      section.scrollIntoView({block:'start',inline:'nearest',container:'nearest'});
      return;
    }
    host.querySelector('[aria-busy=true]')?.removeAttribute('aria-busy');
    button.setAttribute('aria-busy','true');
    const name = button.id ? '#'+button.id : button.dataset.related ? `[data-related="${button.dataset.related}"]` :
      button.classList.length ? '.'+button.classList[0] : null;
    early.then = name && [name,[...host.querySelectorAll(name)].indexOf(button)];
  }
  window.dispatchEvent(new Event('jiangshan:names-ready'));
}
function namesAgain() {
  removeEventListener('popstate',namesAgain);
  if (library || !early?.list) return;
  const {nodes,top} = early.list;
  document.querySelector('#people-pane').replaceChildren(...nodes);
  document.querySelector('#workspace-body').classList.remove('has-article');
  const results = document.querySelector('#people-pane .people-results');
  results.querySelector('[aria-busy=true]')?.removeAttribute('aria-busy');
  results.scrollTop = top;
  Object.assign(early,{life:null,list:null,press:null,then:null});
}
// The chapter or work a shared address points to.
function linkedSection(p, params) {
  for (const key of ['chapter','work','entry']) {
    const value = Number(params?.get(key));
    const refs = key === 'chapter' && params?.has('bio') && p.life_story?.chapter_refs;
    const i = refs ? refs.indexOf(value) : value-1;
    if (Number.isInteger(i) && i >= 0 && i < 10000) return (key === 'entry' ? '#atlas-event-' : '#life-'+key+'-')+i;
  }
  return null;
}
// Where the reader has got to in the early page, and how to stand there again in the finished one.
function readingPlace() {
  const article = early?.life && pane.querySelector('.person-article');
  if (!article) return null;
  const edge = article.getBoundingClientRect().top;
  const near = [...article.querySelectorAll('.life-title,[id^="life-chapter-"],[id^="life-work-"],#life-impact,#life-voices,#reading-connections,#reading-sources')]
    .filter(node => node.getBoundingClientRect().top <= edge+80).at(-1);
  return {moved:early.moved, scroll:article.scrollTop, open:[...article.querySelectorAll('details')].map(d => d.open),
    node:near && (near.id ? '#'+near.id : '.life-title'), offset:near ? near.getBoundingClientRect().top-edge : 0};
}
function finishLife(place) {
  if (!early?.life || selected?.id !== early.life) return;
  standAt(place);
  if (!early.then) return;
  app._armUrlSync(true);
  pane.querySelectorAll(early.then[0])[early.then[1]]?.click();
}
function standAt(place) {
  const article = pane.querySelector('.person-article');
  if (!article || !place?.moved) return;
  const notes = [...article.querySelectorAll('details')];
  if (notes.length === place.open.length) notes.forEach((d,i) => { if (d.open !== place.open[i]) d.open = place.open[i]; });
  const node = place.node && article.querySelector(place.node);
  article.scrollTop = node ? article.scrollTop + node.getBoundingClientRect().top - article.getBoundingClientRect().top - place.offset :
    place.scroll;
}
function results() {
  const local = namesOnly();
  const partial = !!query.trim() && !timeline.searchable;
  const rows = timeline.at(app.year, query, partial, local);
  const summary = partial ? "已找到 " + rows.length + " 人" : query.trim() ? '跨时期 · ' + rows.length + ' 人' : formatReaderYear(app.year) + ' · ' + rows.length + ' 人';
  pane.querySelector('.people-count').textContent = summary;
  const container = pane.querySelector('.people-results');
  const empty = query.trim() ? '没有找到匹配的条目。可以换用别名、作品或史料中的短语。' :
    '这一年暂无可确定的人物。可沿时间轴换一年，或点放大镜跨时期查找。';
  const notice = !partial || local ? '' : searchError ?
    '<p class="reading-status" role="alert">其他内容暂未载入。<button type="button" data-retry-search>重试全文搜索</button></p>' :
    `<p class="reading-status" role="status">${timeline.worksReady ? '正在补查传记与史料…' : '先列姓名，正在检索作品与史料…'}</p>`;
  if (container.firstElementChild) container.scrollTop=0;
  const more = local ? '<button type="button" data-search-everywhere>继续查找相关作品和史料</button>' : '';
  const bars = query.trim() ? '' : wiki.eraBars(library.directory,library.eraRows,app.year,eraOpen);
  const people = query.trim() ? rows.map(row).join('') : yearRows(rows);
  container.innerHTML = lookupGroups() + bars + periodNote() + notice + (people || (partial ? '' : `<p class="people-empty">${empty}</p>`)) + more +
    listFoot(rows);
  const pending = [...container.querySelectorAll('.entry-intro.waiting')];
  if (!pending.length) return;
  const waiting = new Map(rows.map(r=>[r.p.id,r]));
  const fill = async () => {
    if (!pending[0].isConnected) return;
    try {
      await library.labels(pending.map(el=>waiting.get(el.closest('button').dataset.person).p));
      // Patch only the original text nodes, never replace the active list,
      // its scroll position or a newly opened biography.
      for (const el of pending) {
        if (!el.isConnected) continue;
        const data = waiting.get(el.closest('button').dataset.person);
        el.outerHTML = captionHTML(data,data.reigns.length);
      }
    } catch {
      if (!pending[0].isConnected) return;
      for (const el of pending) el.remove();
      const info=document.createElement('p');
      info.className='reading-status';
      info.innerHTML='年事暂未载入，仍可打开人物。<button type="button" data-retry-labels>重试</button>';
      container.prepend(info);
    }
  };
  // The captions wait until the slider rests on a year.
  if (app.isScrubbing) setTimeout(fill,240);
  else fill();
}
function list(restore=false) {
  ++readingTicket;
  clearReadingPin();
  leaveLife();
  selected = null;
  readingPosition = null;
  listYear = app.year;
  chronicleOrigin = null;
  trail.length = 0;
  layers.keep();
  app._scheduleUrlSync();
  document.querySelector('#workspace-body').classList.remove('has-article');
  pane.innerHTML = `${listHead()}
    ${searching?`<div class="people-lookup"><input type="search" id="people-search" value="${esc(query)}" placeholder="查姓名、年号、诗句或史料关键词" aria-label="跨时期查姓名、别号、群体、年号、作品或史料" autocomplete="off"><button id="end-lookup">取消</button></div>`:''}
    <div class="people-results"></div>`;
  const find = pane.querySelector('#people-find');
  pane.querySelector('.reader-switch').onclick = () => switchReader(false);
  function exitLookup() {
    query = ''; searching = false; list(); pane.querySelector('#people-find').focus();
  }
  find.onclick = () => {
    if (searching) return exitLookup();
    app.stopAutoplay(); searching = true; list(); pane.querySelector('#people-search').focus();
  };
  if (searching) {
    const field = pane.querySelector('#people-search');
    if (query.trim() && !namesOnly()) warmSearch();
    field.oncompositionstart = () => clearTimeout(searchTimer);
    field.oninput = (e) => {if (!e.isComposing) queueSearch(field);};
    field.oncompositionend = () => queueSearch(field);
    field.onblur = () => { delete field.dataset.pending; };
    field.onkeydown = e => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === 'Escape') exitLookup();
      if (e.key === 'Enter' && query.trim()) {
        // Focus moves to the back button while the article loads. Suppress
        // the key's native click there or a fast result immediately closes.
        e.preventDefault();
        const first = pane.querySelector('[data-person]');
        if (!first && !timeline.searchable) {
          field.dataset.pending = query;
          warmSearch();
        }
        else first?.click();
      }
    };
    pane.querySelector('#end-lookup').onclick = exitLookup;
  }
  pane.querySelector('.people-close').onclick = () => toggle(false);
  const container = pane.querySelector('.people-results');
  container.onclick = e => {
    const topic = e.target.closest('[data-lookup-group]');
    if (topic) {
      const field = pane.querySelector('#people-search');
      field.value=topic.dataset.lookupGroup;
      queueSearch(field);
      container.querySelector('[data-person]')?.focus({preventScroll:true});
      return;
    }
    if (e.target.closest('[data-retry-labels]')) {results();return;}
    if (e.target.closest('[data-search-everywhere]')) {
      expandedQuery=query;
      pane.querySelector('#people-search')?.focus({preventScroll:true});
      warmSearch(); results(); return;
    }
    if (e.target.closest('[data-retry-search]')) {warmSearch(); results(); return;}
    const button = e.target.closest('[data-person]');
    if (!button) return;
    savedScroll = container.scrollTop;
    app.stopAutoplay();
    syncReadingURL();
    opener = button.dataset.person;
    const target = timeline.byId.get(opener);
    const {foundWork:work,foundChapter:chapter} = button.dataset;
    const when = Number(button.dataset.foundYear);
    if ((work || chapter) && when) articleYear(when);
    else if (query.trim() && !timeline.at(app.year).some(row => row.p.id===target.id))
      articleYear(preferredYear(target));
    // Keep the typed phrase in memory. Share only the location in the book.
    const targetParams = chapter ? {chapter,source:'1'} : work ? {work} : null;
    detail(target,true,targetParams ? new URLSearchParams({...targetParams,term:query}) : null);
  };
  bindEras(container, () => results(), id => readFromEra(id));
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
  // The chronicle mentions the late Tang general 李克用. 李克 was a minister
  // of Wei over a millennium earlier and has no known dates to filter on.
  const text = e.text.replaceAll('李克用',' ');
  return (people || []).filter(other => other.id !== p.id && other.name.length > 1 &&
    text.includes(other.name) && (!other.birth || other.birth <= e.year) && (!other.death || other.death >= e.year))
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
function eventReferences(p,e) {
  if (e.references?.length) return `<details class="entry-sources"><summary>查阅出处</summary>${references(e.references)}</details>`;
  const upstream=`<a class="source-inline" href="${esc(e.record)}" target="_blank" rel="noopener">查看上游记录</a>`;
  if (!e.edition) return upstream;
  const passages=e.edition.source_ids.map(id=>p.sources.find(s=>s.id===id));
  return `<details class="entry-sources atlas-passages"><summary>核对原文与地图记录</summary>
    ${passages.map(s=>`<p><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)} ↗</a>
      <small>页内查找「${esc(s.locator)}」</small></p>`).join('')}
    <p>地图原记　${esc(e.text)} ${upstream}</p>
  </details>`;
}
function atlasTimeline(p) {
  const journey = window.JiangshanJourney.markup(p,app.year);
  if (!p.atlas) return journey;
  const items = p.atlas.entries.map((e,i) => {
    const text = e.edition?.text || e.text;
    const links = related(p,e.edition?{...e,text}:e);
    return `<li id="atlas-event-${i}" data-atlas-year="${e.year}"><div>${yearButton(e)}<small>${e.kind==='J'?'行迹':'关联史事'}</small></div>
      <p>${esc(text)}</p>${links?`<div class="crosslinks">另见 ${links}</div>`:''}
      ${eventReferences(p,e)}</li>`;
  }).join('');
  return `${journey}<section class="atlas-reading" id="${journey?'native-atlas':'reading-atlas'}"><h3>行迹与史事</h3>
    <p class="person-date-note">据江山时序整理。关联史事的年份与地点沿用地图索引，人物未必亲临。展开条目下的出处可核对原记。</p>
    ${p.route_available ? '<button id="person-route" title="在地图上按年浏览行迹与关联史事">地图年谱</button>' : ''}
    <ol>${items}</ol></section>`;
}

// The index is always the original record number, even after date sorting.
function eventRows(p) {
  return p.events.map((e,i)=>({year:e.year,
    html:`<li id="reading-event-${i}">${eventControl(e)}<span>${esc(e.text)} ${sourceLink(p,e.source_ids)}</span></li>`}));
}
function byYear(a,b) {return (a.year ?? 9999) - (b.year ?? 9999);}
function extraEvents(p) {
  // A dated timeline entry can have more precise dating than a multi-year
  // narrative. Keep its own source without assigning a date to the latter.
  const covered = new Set([...p.life_story.chapters,...p.life_story.works].map(c=>c.year));
  const rows = eventRows(p).filter(e=>e.year && !covered.has(e.year)).sort(byYear);
  if (!rows.length) return '';
  return `<details class="extra-events"><summary>补充纪事 · ${rows.length} 条</summary>
    <ul class="person-events">${rows.map(r=>r.html).join('')}</ul></details>`;
}
function timelineMarkup(p) {
  const poems = (p.poems || []).map((c,i)=>({year:c.year ?? c.anchor_year,
    html:`<li class="poem-card" id="poem-${i}">
      <span class="poem-kind">诗作名片 · ${c.year==null?'作年未定':year(c.year)+'年（通行系年）'}</span>
      <h4>${esc(c.title)}</h4><blockquote>${esc(c.quote)}</blockquote>
      <p>${esc(c.context)}</p><small>${esc(c.date_note)}</small>
      <p><a href="${esc(c.source.url)}" target="_blank" rel="noopener">读作品原文 ↗</a>
      ${c.year!=null?` · <button data-year="${c.year}">定位此年</button>`:''}</p></li>`}));
  return eventRows(p).concat(poems).sort(byYear).map(r=>r.html).join('');
}
function reignMarkup(p){return p.reign_spans?.length?`<section class="person-reigns"><h3>王年与纪年范围</h3><p>按地图纪年表展示，生卒年另列。</p><ul>${p.reign_spans.map(e=>`<li><button data-year="${e.from}">${year(e.from)}—${year(e.to === 0 ? -1 : e.to)}年</button> ${esc(e.track)} · ${esc(e.era)}（起算${e.base}年${e.estimated?'，推定':''}）</li>`).join('')}</ul></section>`:''}
function eventControl(e){
 if(e.year==null)return '<span class="person-event-date">未系于确年</span>';
 const min=Math.min(...app.dynasties.map(d=>d.fromYear)),max=Math.max(...app.dynasties.map(d=>d.toYear));
 if(e.year<min||e.year>max)return `<span class="person-event-date">${esc(e.year_label||year(e.year))}年 · 超出原作地图年代</span>`;
 return `<button data-year="${e.year}">${esc(e.year_label||year(e.year))}年 · 地图</button>`;
}
function portraitTools(p){if(PUBLIC_MODE)return '';return `<details class="portrait-tools"><summary>用本机模型${p.historical_portrait?'创作替代绘画':p.portrait_available?'重新绘画':'绘制画像'}</summary><p>修改画面描述后生成艺术版本。历史图像仍保留为默认；实际排队与处理状态可见，可取消，生成不改变文字史实。</p><label>画面描述<textarea id="portrait-prompt" rows="4" maxlength="6000">${esc(p.portrait_description||p.portrait_brief)}</textarea></label><button id="portrait-generate">生成新画像</button><button id="portrait-cancel" hidden>取消本次任务</button><p id="portrait-status" role="status"></p><a id="portrait-download" hidden download>下载新画像</a></details>`;}

const preferredYear = window.buildPeopleTimeline.preferredYear;
function kingSequence(p) {
  if (!p.king_sequence) return '';
  return `<nav class="king-sequence" aria-label="商周王表顺读">
    <span>王表</span>${p.king_sequence.map(k=>`<button class="crosslink" data-related="${esc(k.id)}" data-shared="${k.year}">
    ${esc(k.label)} · ${esc(k.name)}</button>`).join('')}</nav>`;
}
function groupReading(p) {
  const groups = p.reading_groups;
  if (!groups?.length) return '';
  return `<details class="reading-group">
    <summary>同读 · ${groups.map(g=>esc(g.title)).join(' · ')}</summary>
    ${groups.map(g=>`<nav aria-label="${esc(g.title)}">
      ${groups.length>1?`<strong>${esc(g.title)}</strong>`:''}
      <p>${esc(g.note)}</p><div>${g.members.map(id=>{
        const name=esc(timeline.byId.get(id)?.name);
        return id===p.id ? `<span aria-current="page">${name}</span>` :
          `<button class="crosslink" data-related="${esc(id)}">${name}</button>`;
      }).join('')}</div></nav>`).join('')}</details>`;
}
function connections(p) {
  if (!p.connections?.length) return '';
  return `<section id="reading-connections" class="person-connections" aria-label="人物关系">
    <h3>人物关系</h3><ol>${p.connections.map((link,i) => {
      const target = timeline.byId.get(link.id);
      const sources = link.source_ids.map(id => p.sources.find(s => s.id === id)).map(s =>
        `<a href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.title)} · ${esc(s.locator)}">${esc(s.title)} ↗</a>`).join(' ');
      const jump = link.year == null ? '' : ` data-shared="${link.year}"`;
      return `<li id="connection-${i}"><div class="connection-header">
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
  syncReadingURL();
  const buttons = [...article.querySelectorAll('[data-related]')];
  const open = [...article.querySelectorAll('details')].map(d => d.open);
  if (trail.length >= 100) trail.shift();
  const offset = button.getBoundingClientRect().top - article.getBoundingClientRect().top;
  trail.push({p,position:readingPosition,year:app.year,scroll:article.scrollTop,index:buttons.indexOf(button),offset,open});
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
  if (prev.position) rememberPosition(prev.position);
  const article = pane.querySelector('.person-article');
  if (!article) return;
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
function supplement(p, prose, lead) {
  const note = p.supplement;
  if (!note) return '';
  const wiki = note.wikipedia;
  const label = lead ? '生平纪略' : '史料补记';
  const source = wiki || p.sources.find(s => s.id === note.source_id);
  const url = esc(source.url);
  const locator = wiki?.locator || note.keyword;
  const finding = locator === note.keyword ? locator : locator + ' / ' + note.keyword;
  const kind = wiki && wiki.kind !== '人物' ? wiki.kind + ' · ' : '';
  const more = wiki ? `<p>参考中文维基百科贡献者编写的${esc(kind)}《${esc(wiki.title)}》，按条目线索与本页资料整理。百科属于二手参考。</p>
      <p><a href="${url}" target="_blank" rel="noopener">修订版 ${wiki.revision}</a>（${esc(wiki.revised)}）
      · <a href="https://zh.wikipedia.org/w/index.php?title=${encodeURIComponent(wiki.title)}&amp;action=history" target="_blank" rel="noopener">作者与版本历史</a>
      · <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans" target="_blank" rel="noopener">CC BY-SA 4.0</a></p>` : '';
  return `<section id="reading-supplement" class="reading-supplement" aria-label="${label}">
    <h3>${label}</h3>
    <p>${prose(note.text)}</p>
    <div class="reading-evidence">
      <a href="${url}" target="_blank" rel="noopener" title="打开核对过的版本">${wiki ? '维基百科 · ' : ''}${esc(source.title)} ↗</a>
      <details><summary>考据线索</summary>
        <p>页内查找「${esc(finding)}」。${wiki ? '读取于 ' + esc(wiki.checked) + '。' : ''}</p>
        ${more}</details>
    </div>${p.life_story ? extraEvents(p) : ''}</section>`;
}
// Keep the two halves of a headline together where there is room to do so.
function lifeHeading(title) {
  return title.split(/(?<=[，。！？])/u).map(part=>`<span>${esc(part)}</span>`).join('');
}
function momentMarkup(moment) {
  if (!moment?.text) return '';
  const when = formatReaderYear(app.year) + (moment.kind==='life'?'':' · '+momentLabel(moment));
  const text = `<b>${when}</b>　${esc(moment.text)}`;
  const label = moment.section==='#chronicle-year' ? '在史志中读这一年' :
    {context:'查看关联史事，人物未必亲临',journey:'查看这一段行迹',connection:'查看这条人物关系'}[moment.kind] || '跳至这段经历或作品';
  return moment.section
    ? `<button class="moment-link" data-section="${moment.section}" title="${label}">${text} ${icon('next')}</button>`
    : text;
}
function bindOutline(article, nav) {
  const toggle = nav.querySelector('#open-outline');
  if (!toggle) return;
  const picker = article.querySelector('#life-outline');
  const bar = nav.parentElement;
  function close() {
    picker.hidden = true;
    toggle.setAttribute('aria-expanded','false');
  }
  toggle.onclick = () => {
    if (!picker.hidden) return close();
    // Pin the bar before opening. The article can be much shorter than
    // the window, especially with the map above it on a phone.
    const top = article.getBoundingClientRect().top;
    article.scrollTop += Math.max(0, nav.getBoundingClientRect().top - top);
    picker.style.maxHeight = Math.max(80, article.clientHeight - nav.offsetHeight - 10) + 'px';
    picker.hidden = false;
    toggle.setAttribute('aria-expanded','true');
    const target = picker.querySelector('[aria-current]') || picker.querySelector('button');
    picker.scrollTop = Math.max(0, target.offsetTop - 36);
    target.focus({preventScroll:true});
  };
  bar.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || picker.hidden) return;
    e.stopPropagation();
    e.preventDefault();
    close();
    toggle.focus({preventScroll:true});
  });
  bar.addEventListener('focusout', e => {
    if (e.relatedTarget && !bar.contains(e.relatedTarget)) close();
  });
  article.addEventListener('pointerdown', e => {
    if (!picker.hidden && !bar.contains(e.target)) close();
  });
  bar.addEventListener('click', e => {
    if (e.target.closest('[data-section]')) close();
  });
}
// Locate a chapter without replacing the book with a map information card.
// The marker belongs to this reader alone and follows pan and zoom. It is
// deliberately independent of the historical event pins for the chosen year.
let releasePin;
function clearReadingPin() {
  releasePin?.();
  releasePin = null;
}
function showReadingPin(button, point=null, path=[]) {
  const rig = document.getElementById('camera-rig');
  const svg = rig?.ownerSVGElement;
  if (!svg) return;
  if (app.activeMilestone) app.closeMilestoneBalloon();
  const [lng,lat] = point?.coord || [Number(button.dataset.lng),Number(button.dataset.lat)];
  const [x,y] = app.projector.toScreen(lng,lat);
  const node = document.createElementNS(svg.namespaceURI, 'g');
  node.id = 'reading-location';
  node.setAttribute('aria-hidden','true');
  node.innerHTML = '<circle r="8"/><circle r="3.5"/><text y="-14" text-anchor="middle"></text>';
  node.lastElementChild.textContent = (point ? point.place + ' · '+point.role : button.textContent.replace(/^地图看/,''))+' · 示意';
  // Separate markers, never lines across the map or inferred intermediate towns.
  const dots = [];
  if (point) {
    const seen = new Set([String(point.coord)]);
    for (const place of path) {
      if (place.kind!=='行迹' || seen.has(String(place.coord))) continue;
      seen.add(String(place.coord));
      const dot = document.createElementNS(svg.namespaceURI,'circle');
      dot.setAttribute('r','3.2');
      dot.setAttribute('class','route-neighbour');
      dots.push([dot,...app.projector.toScreen(...place.coord)]);
      node.prepend(dot);
    }
  }
  rig.append(node);
  function scale() {
    const view = svg.viewBox.baseVal;
    if (!svg.clientWidth || !svg.clientHeight) return;
    const units = Math.max(view.width / svg.clientWidth, view.height / svg.clientHeight);
    node.setAttribute('transform',`translate(${x} ${y}) scale(${units})`);
    for (const [dot,cx,cy] of dots) {
      const dx=(cx-x)/units, dy=(cy-y)/units;
      dot.setAttribute('cx', dx);
      dot.setAttribute('cy', dy);
      dot.style.display = Math.hypot(dx,dy)<14 ? 'none' : '';
    }
  }
  scale();
  const resize = new ResizeObserver(scale);
  resize.observe(svg);
  const zoom = new MutationObserver(scale);
  zoom.observe(svg, {attributes:true,attributeFilter:['viewBox']});
  svg.addEventListener('click',clearReadingPin,{once:true});
  releasePin = () => {
    svg.removeEventListener('click',clearReadingPin);
    resize.disconnect();
    zoom.disconnect();
    node.remove();
    if (point && readingPosition?.[0]==='stop') rememberPosition();
    button.closest('.life-map-actions')?.querySelector('.person-map-year')?.remove();
  };
}
function backLabel() {
  if (chronicleOrigin?.mode==='group') return '返回互读';
  return chronicleOrigin ? '返回史志' : query.trim() ? '返回搜索' : '同时期人物';
}
function backToResults() {
  if (chronicleOrigin) return backToChronicle();
  if (query.trim()) articleYear(listYear);
  list(true);
}
// What is open, lowest first, and how the device's back button closes it (people_layers.js).
const shownDialog = () => document.querySelector('body > dialog[open]:not(#read-together)');
const isShown = id => !!document.getElementById(id) && !document.getElementById(id).classList.contains('is-hidden');
function openLayers() {
  const origin = chronicleOrigin, all = [];
  if (searching) all.push('search');
  if (isShown('genealogy-card')) all.push('card');
  if (pane.hidden || (origin && !origin.wasPeople)) all.push('record');
  if (origin?.mode==='group' || document.querySelector('#read-together[open]')) all.push('readings');
  if (selected && !(pane.hidden && origin))
    [...trail.map(step => step.p), selected].forEach((p,i) => all.push('article:' + i + ':' + p.id));
  if (shownDialog()) all.push('dialog');
  if (isShown('challenge-card')) all.push('quiz');
  return all;
}
function closeLayer(name) {
  if (name==='quiz') app.stopChallenge();
  else if (name==='dialog') shownDialog()?.close();
  else if (name==='readings') document.querySelector('#read-together[open]')?.close();
  else if (name==='card') app.closeGenealogyCard();
  else if (name==='record') toggle(true);
  else if (name==='search') { query = ''; searching = false; list(); }
  else if (trail.length) previousPerson();
  else if (chronicleOrigin) backToChronicle();
  else {
    // The names as they were left, also when the article moved the timeline.
    articleYear(Number(new URLSearchParams(location.search).get('year')) || listYear);
    list(true);
  }
}
// Forward, or back to a page from before a reload: only the address is left of it.
function followAddress(params) {
  const p = timeline.byId.get(params.get('bio')), y = Number(params.get('year'));
  if (p) {
    if (selected?.id===p.id && !pane.hidden) return;
    trail.length = 0;
    chronicleOrigin = null;
    articleYear(y);
    if (pane.hidden) toggle(true,{skipList:true});
    return detail(p,true,params);
  }
  if (['event','person','polity','trace'].some(key => params.has(key))) return;
  if (selected || pane.hidden || (y && app.year!==y)) {
    articleYear(y);
    if (selected || !pane.hidden) list();
    if (pane.hidden && params.get('view')!=='chronicle') toggle(true);
  }
  if (params.get('view')!=='chronicle') return;
  if (!pane.hidden) toggle(false); else syncChronicle();
  if (params.get('read')==='1' && library.directory.read_together?.[app.year]) openReadings(app.year);
}
// The film of one life ends with its page.
function leaveLife() {
  const last = life;
  life = null;
  last?.leave();
}
function detail(p, focus=false, params=null) {
  const ticket = ++readingTicket;
  leaveLife();
  layers.keep();
  const cached = library.cached(p.id);
  if (cached) return renderDetail(cached,focus,params);
  clearReadingPin();
  app.stopAutoplay();
  selected = p;
  readingPosition = null;
  // Keep the requested section in the URL until the chapter DOM exists.
  for (const key of ['stop','chapter','work','entry']) {
    const value = Number(params?.get(key));
    if (Number.isInteger(value) && value>0 && value<10000) {
      readingPosition=[key,value];
      if (key==='chapter' && params.get('source')==='1') readingPosition.push('source');
      break;
    }
  }
  syncReadingURL();
  pane.innerHTML = `<header class="people-heading detail-heading">
    <button id="people-back">${icon('back')}${backLabel()}</button>
    ${trail.length?`<button id="previous-person">返回${esc(trail.at(-1).p.name)}</button>`:''}
    <span class="people-count">${formatReaderYear(app.year)}</span>${closeButton}</header>
    <div class="reading-load"><h2>${esc(p.name)}</h2><p role="status">正在载入传记…</p></div>`;
  const back = pane.querySelector('#people-back');
  back.onclick = backToResults;
  pane.querySelector('#previous-person')?.addEventListener('click',previousPerson);
  pane.querySelector('.people-close').onclick = () => toggle(false);
  if (focus) back.focus({preventScroll:true});
  library.read(p.id).then(person => {
    if (ticket !== readingTicket || selected !== p) return;
    renderDetail(person,focus && !pane.hidden && document.activeElement === back,params);
  }, error => {
    if (ticket !== readingTicket || selected !== p) return;
    const node = pane.querySelector('.reading-load p');
    node.setAttribute('role','alert');
    const message = error.message.includes('正在更新') ? '版本已更新，请刷新页面。' : '暂时无法载入传记，请检查连接。';
    node.innerHTML = `${message} <button type="button">重新载入</button>`;
    node.querySelector('button').onclick = () => error.message.includes('正在更新') ? location.reload() : detail(p,true,params);
  });
}
// What the year on the map was in this life. The directory leaves the wording to the caption
// files of the lists; a full record can word its own.
function momentOf(p) {
  const row = timeline.at(app.year).find(item => item.p.id === p.id);
  if (row?.inheritedEra) return {kind:'date',text:eraNotice(p)};
  if (!row?.moment || row.moment.text) return row?.moment;
  if (ownYears.id !== p.id) Object.assign(ownYears,{id:p.id,at:lone(p).at});
  return ownYears.at(app.year)[0]?.moment;
}
const ownYears = {id:null,at:null};
const lone = p => window.buildPeopleTimeline({people:[p],periods:[],era_registry:[],thrones:[]});
// The same page is drawn early from the person's own file, and again with everything in place.
function articleHTML(p) {
  const period = p.witness_period;
  const timing = period?.source_ids ?
    `<details class="early-note period-note"><summary>为什么列在这个时期 · ${esc(period.label)}</summary>
      <p>${esc(p.date_note)} ${sourceLink(p,period.source_ids)}</p>
      <p>${year(period.start)}—${year(period.end)}年供查找与对读，不能据此推断生卒年。</p></details>` :
    p.date_basis && !p.reign_spans?.length && !p.supplement ? `<p class="person-date-note">${esc(p.date_note)}</p>` : '';
  const prose = window.JiangshanLifeStory.prose(p);
  const lead = p.life_story ? prose(p.life_story.intro) : '';
  const story = p.life_story ? window.JiangshanLifeStory(p,sourceLink,prose) : '';
  const outline = window.JiangshanLifeStory.outline(p.life_story);
  const datedWiki = p.date_status === 'pinned_reference' && p.supplement?.wikipedia;
  const dateReference = datedWiki ? ` <a href="${esc(datedWiki.url)}" target="_blank" rel="noopener">核对所引版本 ↗</a>` : '';
  const age = lifespan(p) ? ` · <span title="按虚岁计">享年 ${lifespan(p)}</span>` : '';
  const dateLine = (p.disputed_dates || datedWiki) && p.date_note ?
    `<details class="dating-note"><summary>${esc(timespan(p))}${age}</summary><p>${esc(p.date_note)}${dateReference}</p></details>` :
    `<p>${esc(timespan(p))}${age}</p>`;
  const compact = !story && p.supplement && p.supplement.text === p.bio;
  const curated = p.profile_level === 'curated_biography' || (!story && p.supplement && p.events.length);
  const noteLabel = compact ? '生平纪略' : '史料补记';
  const fragmentary = p.life_story?.fragmentary;
  const biography = fragmentary ? '史料侧写' : story ? '人物传记' : p.profile_level === 'sourced_reference_card' ? '来源导读' :
    curated ? '编辑简传' : '江山时序导读';
  const highlight = momentOf(p);
  const heading = `<header class="people-heading detail-heading">
    <button id="people-back">${icon('back')}${backLabel()}</button>
    ${trail.length?`<button id="previous-person" title="返回上一条人物记录">返回${esc(trail.at(-1).p.name)}</button>`:''}
    <span class="people-count">${formatReaderYear(app.year)}</span>
    <button type="button" id="life-to-top" hidden title="回到篇首" aria-label="回到${esc(p.name)}的篇首">${esc(p.name)} <span aria-hidden="true">↑</span></button>
    ${!chronicleOrigin ? '<button type="button" class="detail-chronicle" title="切换到本年史志">史志</button>' : ''}${wideButton}${closeButton}</header>`;
  const intro = `<div class="person-summary"><div class="person-title"><h2 tabindex="-1">${esc(p.name)}</h2>
    ${dateLine}<p>${esc([p.faction,...p.roles].filter(r=>r && !['其他','参考纪年','资料导读'].includes(r)).join(' · '))}</p>
    ${p.personal_name && p.name!==p.personal_name?`<p>本名 <a href="${esc(p.name_source)}" target="_blank" rel="noopener">${esc(p.personal_name)}</a></p>`:''}${groupReading(p)}</div>
    <figure class="person-image ${p.portrait_available?'':'portrait-pending'}">
      <button type="button" class="view-portrait" aria-haspopup="dialog" aria-label="查看${esc(p.name)}图像及出处"><img id="person-portrait" decoding="async" ${p.portrait_available?`src="${esc(p.portrait_preview || p.portrait)}"`:'hidden'} alt="${esc(portraitAlt(p))}">
      <span>${esc(p.historical_portrait?.display_type||'艺术想象')} ↗</span></button></figure></div>
    ${p.brief ? `<p class="person-lead">${prose(window.buildPeopleTimeline.identityLine(p))}。</p>` : ''}
    <p class="reading-moment">${momentMarkup(highlight)}</p>
    ${lifeLine(p,{esc,year},app.year)}
    ${wiki.card(p,timeline,app.year,app._windowSize()[0]>900)}
    ${story?`<h3 class="life-title">${lifeHeading(p.life_story.title)}</h3><p class="life-intro">${lead}</p>`:
      compact?'':`<p class="person-bio">${prose(p.bio)} ${sourceLink(p)}</p>`}`;
  const other = p.atlas?.bio && p.atlas.bio !== p.bio ? `<details class="synopsis"><summary>对读 · 江山时序小传</summary><p>${esc(p.atlas.bio)} ${sourceLink(p,["atlas"])}</p></details>` : '';
  const body = story || (curated ? `${p.events.length || p.poems?.length ? `<h3>生平纪事</h3><ul class="person-events">${timelineMarkup(p)}</ul>` : ''}
    ${p.achievement?`<h3>历史影响</h3><p>${esc(p.achievement)} ${sourceLink(p)}</p>`:''}` : '');
  const sources = `<details id="reading-sources" class="person-sources"><summary>史料与考据说明</summary>
    <p>${biography} · ${esc(p.date_note)}</p>
    ${p.supplement?.wikipedia?`<p><a href="${esc(p.supplement.wikipedia.url)}" target="_blank" rel="noopener">${noteLabel} · 中文维基百科《${esc(p.supplement.wikipedia.title)}》</a><small>${esc(p.supplement.wikipedia.kind)} · 修订号 ${p.supplement.wikipedia.revision} · 页内查找「${esc(p.supplement.wikipedia.locator)}」</small></p>`:''}
    ${p.further_reading?`<h4>研究与断代</h4>${references(p.further_reading)}`:''}
    ${p.atlas?`<h4>上游著录的传记与卷次</h4>${references(p.atlas.references)}`:''}
    ${referenceList(p)}
    ${p.facts ? '<p>速览中的字号、籍贯与谥号据本传和所引百科条目摘录，岁数按虚岁由生卒年推算。</p>' : ''}
    <p>生平据所列资料整理。${story ? "历史评价按署名来源转述。人物处境与作品的联系包含编辑解读，后世创作不可当作亲历。" : "资料有限时只列可查的事迹。"}纪年起讫与生卒分列。</p></details>`;
  const told = story ? ' has-life' : '';
  return heading + `<article class="person-article${told}"><div class="person-main${told}">${intro}
    ${outline ? '<div class="life-bar">' : ''}
    <nav class="reading-nav" aria-label="条目目录">
      ${outline ? `<button id="open-outline" aria-label="章节与作品目录" title="章节与作品目录" aria-controls="life-outline" aria-expanded="false">${icon('contents')}</button>` : ''}
      ${story?`<button data-section=".life-story">${fragmentary?'侧写':'生平'}</button>`:''}
      ${(p.life_story?.works.length || (story && p.poems?.length))?'<button data-section=".life-work" title="读作品">作品</button>':''}
      ${story?`<button data-section="#life-impact">${fragmentary?'存疑':'影响'}</button>`:''}
      ${p.life_story?.appraisals?.length?`<button data-section="#life-voices">${fragmentary?'后世':'评价'}</button>`:''}
      ${p.supplement?`<button data-section="#reading-supplement" title="${noteLabel}">${compact?'生平':'补记'}</button>`:''}
      ${p.reign_spans?.length?'<button data-section=".person-reigns">纪年</button>':''}
      ${p.connections?.length?'<button data-section="#reading-connections" title="人物关系">关系</button>':''}
      ${p.itinerary?'<button data-section="#reading-route" title="行迹与作品地图">行迹</button>':p.atlas?'<button data-section="#reading-atlas" title="行迹与地图年谱">行迹</button>':''}
      <button data-section="#reading-sources">史料</button>
    </nav>
    ${outline ? `<nav id="life-outline" aria-label="按生平顺序选读" hidden>${outline}</nav></div>` : ''}
    ${story ? body + supplement(p,prose,false) : supplement(p,prose,compact) + body}
    ${other}${timing}${kingSequence(p)}${reignMarkup(p)}${connections(p)}${atlasTimeline(p)}${sources}
    <div class="person-actions">
    <a href="${esc(routeUrl(p))}" id="person-share">人物固定链接</a><button id="person-export">保存人物资料</button></div>
    ${portraitTools(p)}</div></article>`;
}
function renderDetail(p, focus, params) {
  clearReadingPin();
  app.stopAutoplay();
  selected = p;
  readingPosition = null;
  syncReadingURL();
  pane.innerHTML = articleHTML(p);
  const article = pane.querySelector('.person-article');
  document.querySelector('#workspace-body').classList.add('has-article');
  bindFolios(article,p.life_story);
  applyWide();
  pane.querySelector('#reading-wide').onclick = () => {
    const top = article.scrollTop, height = article.scrollHeight;
    setWide(!isWide());
    // The line length changes, so keep the same proportion of the text in view.
    article.scrollTop = Math.round(top * article.scrollHeight / Math.max(1,height));
    if (!isWide()) window.dispatchEvent(new Event('resize'));
  };
  const portrait = article.querySelector('#person-portrait');
  // Missing thumbnails must not turn a whole page of small images into
  // full-size downloads. The caption remains a way to open the original.
  portrait.onerror = () => { portrait.hidden = true; };
  if (portrait.complete && !portrait.naturalWidth) portrait.hidden = true;
  article.querySelector('.view-portrait').onclick=()=>showPortrait(p,portrait);
  const back = pane.querySelector('#people-back');
  pane.querySelector('.detail-chronicle')?.addEventListener('click',()=>switchReader(false));
  back.onclick = backToResults;
  pane.querySelector('#previous-person')?.addEventListener('click',previousPerson);
  pane.querySelector('.people-close').onclick = () => toggle(false);
  const nav = article.querySelector('.reading-nav');
  bindOutline(article, nav);
  const toTop = pane.querySelector('#life-to-top');
  const name = article.querySelector('.person-title h2');
  const yearBadge = pane.querySelector('.people-count');
  toTop.onclick = () => {
    article.scrollTop = 0;
    clearReadingPin();
    rememberPosition();
    name.focus({preventScroll:true});
  };
  const contents = [...nav.querySelectorAll('[data-section]')].flatMap(button =>
    [...article.querySelectorAll(button.dataset.section)].map(section => ({button, section})));
  const outlineItems = [...article.querySelectorAll('#life-outline button')].map(button =>
    ({button, section:article.querySelector(button.dataset.section)}));
  if (contents.length > 1) {
    // Only measure when the reader scrolls. The list of chapters is short, so
    // reading order stays correct when an illustration or an entire poem opens.
    let scheduled = false;
    function markSection() {
      scheduled = false;
      const top = article.getBoundingClientRect().top;
      const pastHeading = name.getBoundingClientRect().bottom <= top;
      if (toTop.hidden === pastHeading) toTop.hidden = !pastHeading;
      if (yearBadge.hidden !== pastHeading) yearBadge.hidden = pastHeading;
      const line = top + nav.offsetHeight + 28;
      let current;
      for (const {button, section} of contents) {
        const bounds = section.getBoundingClientRect();
        if (bounds.top <= line && bounds.bottom >= line) current = button;
      }
      // A work is nested inside its biographical chapter. Last match wins.
      let chapter;
      for (const {button,section} of outlineItems) {
        const bounds = section.getBoundingClientRect();
        if (bounds.top <= line && bounds.bottom >= line) chapter = button;
      }
      const told = chapter?.dataset.section.match(/^#life-chapter-(\d+)$/)?.[1];
      if (told) life?.seen(Number(told));
      for (const [list,here] of [[outlineItems,chapter],[contents,current]]) for (const {button} of list) {
        // Several sections can share one button. Leave it alone unless its state changes.
        if ((button === here) === button.hasAttribute('aria-current')) continue;
        if (button === here) button.setAttribute('aria-current','location');
        else button.removeAttribute('aria-current');
      }
    }
    article.addEventListener('scroll', () => {
      if (!scheduled) requestAnimationFrame(markSection);
      scheduled = true;
    },{passive:true});
  }
  article.addEventListener('click', e => {
    const button = e.target.closest('button[data-section]');
    if (!button) return;
    if (button.dataset.section === '#chronicle-year') {
      if (chronicleOrigin?.year === app.year) backToChronicle();
      else switchReader(false);
      return;
    }
    openSection(button.dataset.section);
  });
  function openSection(selector) {
    const section = article.querySelector(selector);
    if (!section) return;
    const point = targetPosition(section);
    if (point) rememberPosition(point);
    else if (selector!=='#reading-route') rememberPosition();
    const disclosure = section.closest('details');
    if (disclosure) disclosure.open = true;
    if (point?.[0]==='entry') {
      const notes = section.querySelector('details.entry-sources');
      if (notes) notes.open = true;
    }
    if (point?.[0]==='work') {
      const complete = section.querySelector('.life-full-work');
      if (complete) complete.open = true;
    }
    section.tabIndex = -1;
    section.focus({preventScroll:true});
    section.scrollIntoView({block:'start',inline:'nearest',container:'nearest'});
  }
  function chapterYear(y) {
    articleYear(y);
    pane.querySelector('.people-count').textContent = formatReaderYear(app.year);
    pane.querySelector('.reading-moment').innerHTML = momentMarkup(momentOf(p));
    const company = pane.querySelector('.card-peers');
    if (company) company.innerHTML = wiki.peers(p,timeline,app.year);
    markYear();
  }
  const move = window.JiangshanJourney.wire(article,p,(stop,button,pos) => {
    app.stopAutoplay();
    clearReadingPin();
    if (stop.year) chapterYear(stop.year);
    rememberPosition(['stop',pos+1]);
    showReadingPin(button,stop,p.itinerary);
    app._panToward(...stop.coord);
  });
  life = bindLife(article,p,{app,esc,year,
    turnTo:chapterYear,
    open:i => { if (p.life_story.chapters[i].year) chapterYear(p.life_story.chapters[i].year); openSection('#life-chapter-'+i); },
    showMap:() => { if (isWide()) setWide(false,false); },
    pin:(node,stop,past) => { clearReadingPin(); showReadingPin(node,stop,past); },
    unpin:clearReadingPin});
  article.addEventListener('click', e => {
    const b = e.target.closest('[data-related]');
    if (b) followPerson(p,article,b);
  });
  article.querySelectorAll('[data-year],[data-life-location]').forEach(b => b.onclick = () => {
    app.stopAutoplay();
    // "Show on the map" has to show the map. Reading at full width resumes next time.
    if (isWide()) setWide(false,false);
    clearReadingPin();
    if (b.dataset.year) chapterYear(Number(b.dataset.year));
    rememberPosition(targetPosition(b.closest('[id^="life-work-"],[id^="life-chapter-"],[id^="atlas-event-"]')));
    if (b.hasAttribute('data-life-location')) showReadingPin(b);
    if (b.dataset.lng) app._panToward(Number(b.dataset.lng), Number(b.dataset.lat));
    article.querySelector('.person-map-year')?.remove();
    const feedback = document.createElement('span');
    feedback.className = 'person-map-year';
    feedback.setAttribute('role', 'status');
    feedback.textContent = b.dataset.placeLabel ? '已定位 · '+b.dataset.placeLabel+'（示意）' :
      b.dataset.lng ? '地图已定位 · 地点为示意' : '地图已切换到' + formatReaderYear(app.year);
    const actions = b.closest('.life-map-actions');
    if (actions) actions.append(feedback);
    else b.after(feedback);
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
      const current = readingPosition?.[0]==='entry' ? readingPosition[1]-1 : -1;
      const index = p.atlas.entries[current]?.year===app.year ? current :
        p.atlas.entries.findIndex(e => e.year === app.year);
      if (!app.openPersonChronicle(key, index)) throw new Error('No map events');
      toggle(false, {mapOnly:true});
    } catch {
      if (!button.isConnected) return;
      status.textContent = '地图年谱暂未载入。请检查网络后重试，或点「行迹与史事」继续阅读。';
      button.after(status);
    } finally {
      button.disabled = false;
      button.textContent = '地图年谱';
    }
  });
  pane.querySelector('#person-export').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(p,null,2)],{type:'application/json'}));a.download=`${p.name}-人物资料.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
  pane.querySelector('#portrait-generate')?.addEventListener('click',()=>generate(p));
  pane.querySelector('#portrait-cancel')?.addEventListener('click',cancel);
  for (const notes of article.querySelectorAll('.chapter-passage')) {
    notes.querySelector('summary').addEventListener('click',()=>{
      const point = targetPosition(notes.closest('[id^="life-chapter-"]'));
      if (point) rememberPosition(notes.open ? point : [...point,'source']);
    });
  }
  for (const notes of article.querySelectorAll('.atlas-reading .entry-sources')) {
    notes.querySelector('summary')?.addEventListener('click',()=>{
      const node = notes.closest('[data-atlas-year]');
      if (node) rememberPosition(notes.open ? null : targetPosition(node));
    });
  }
  markYear();
  if (focus) back.focus({preventScroll:true});
  if (params) {
    const stop = Number(params.get('stop'))-1;
    if (move && Number.isInteger(stop) && p.itinerary[stop]) move(stop);
    else for (const key of ['chapter','work','entry']) {
      const value = Number(params.get(key));
      const refs = key==='chapter' && params.has('bio') && p.life_story?.chapter_refs;
      const i = refs ? refs.indexOf(value) : value-1;
      if (!Number.isInteger(i) || i<0 || i>=10000) continue;
      const selector = (key==='entry' ? '#atlas-event-' : '#life-'+key+'-')+i;
      openSection(selector);
      const section = article.querySelector(selector);
      const notes = key==='chapter' && params.get('source')==='1' && section?.querySelector('.chapter-passage');
      if (notes) {
        notes.open=true;
        rememberPosition([key,i+1,'source']);
        notes.querySelector('summary').focus({preventScroll:true});
        notes.scrollIntoView({block:'center',inline:'nearest',container:'nearest'});
      }
      if (section && (key==='work' || notes)) markLine(section,params.get('term'),!!notes);
      break;
    }
  }
  if (!PUBLIC_MODE && job?.person===p.id) poll(job.id);
}
function installBack() {
  layers = installLayers({shown:openLayers, close:closeLayer, reopen:followAddress, written:syncReadingURL});
  const write = app._writeUrlState;
  // An address is only ever written to the entry it belongs to.
  app._writeUrlState = function(...args) { if (layers.match()) return write.apply(this,args); };
  new MutationObserver(layers.keep).observe(document.body,{childList:true});
  for (const id of ['genealogy-card','challenge-card']) {
    const card = document.getElementById(id);
    if (card) new MutationObserver(layers.keep).observe(card,{attributes:true,attributeFilter:['class']});
  }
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
 if(a.state==='done'){const img=pane.querySelector('#person-portrait');img.hidden=false;img.src=a.url;img.closest('figure').classList.remove('portrait-pending','historical-portrait');img.alt=selected.name+'的艺术想象画像';img.dataset.local='1';img.closest('figure').querySelector('span').textContent='艺术想象 ↗';const link=pane.querySelector('#portrait-download');link.hidden=false;link.href=a.url;button.disabled=false;cancelButton.hidden=true;job=null;sessionStorage.removeItem('jiangshan-portrait-job');return}
 if(['error','cancelled'].includes(a.state)){button.disabled=false;cancelButton.hidden=true;job=null;sessionStorage.removeItem('jiangshan-portrait-job');return}
 setTimeout(()=>poll(id),1500);
 }catch(e){status.textContent='无法读取任务状态：'+e.message+'。请刷新人物页后重试。';button.disabled=false;cancelButton.hidden=true}
}
async function cancel(){if(!job)return;await fetch('/api/portraits/'+job.id+'/cancel',{method:'POST'});}

function openReadings(year,restore,filter) {
  showReadings(app,library,year,selectReading,esc,restore,filter,syncReadingURL,yearGloss);
}
function readPeer(p,entry,mode,filter) {
  const origin = {year:app.year, scroll:chronicle.scrollTop, id:p.id, mode, filter, wasPeople:!pane.hidden};
  if (mode!=='group') syncReadingURL();
  toggle(true);
  trail.length = 0;
  chronicleOrigin = origin;
  const params = entry ? new URLSearchParams(entry.work?{work:entry.work}:{chapter:entry.chapter}) : null;
  detail(p, true, params);
}
function selectReading(y, entry, filter) {
  if (app.challenge) return;
  app.stopAutoplay();
  if (app.year!==y) app.jumpToYear(y);
  if (entry) {
    const p=timeline.byId.get(entry.id);
    if (p) readPeer(p,entry,'group',filter);
    return;
  }
  // An edition can have several dated chapters even when the atlas has no
  // milestone. In that case go to the year heading, never a nearby battle.
  if (app.activePerson) app.closeGenealogyCard();
  toggle(false);
  requestAnimationFrame(()=>{
    if (!pane.hidden || app.year!==y) return;
    const target=chronicle.querySelector('#milestone-list .is-current .ev-yr') ||
      chronicle.querySelector('#chronicle-year');
    if (target) {
      if (target.id==='chronicle-year') target.tabIndex=-1;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'center',inline:'nearest',container:'nearest'});
    }
  });
}
// The atlas owns the historical record: keep its event links, maps, polities,
// chronology and source citations. Only bridge the year and the reading pane.
function installChronicle() {
  chronicle = document.querySelector('#chronicle-pane');
  const bar = document.createElement('header');
  bar.className = 'people-heading chronicle-heading';
  bar.innerHTML = readerSwitch(true) + '<span class="people-count" role="status"></span>';
  bar.querySelector('.reader-switch').onclick = () => switchReader(true);
  chronicle.prepend(bar);
  chronicle.classList.add('has-reader');
  document.querySelector('#workspace-body').classList.add('has-reader');
  const summary = document.createElement('section');
  summary.id = 'chronicle-year';
  document.querySelector('#dynasty-summary').after(summary);
  const eraBox = document.createElement('div');
  eraBox.id = 'chronicle-era';
  bar.after(eraBox);
  bindEras(eraBox, () => syncChronicle(), id => {
    const person = timeline?.byId.get(id);
    if (person) readPeer(person,null,'shortcut');
  });
  const peers = document.createElement('div');
  peers.id = 'chronicle-peers';
  peers.className = 'peer-links';
  peers.hidden = true;
  bar.append(peers);
  peers.onclick = e => {
    if (e.target.closest('[data-read-year]')) return openReadings(app.year);
    const id = e.target.closest('[data-peer]')?.dataset.peer;
    const person = timeline?.byId.get(id);
    if (!person) return;
    const entry = library.directory.read_together?.[app.year]?.entries.find(e=>e.id===id);
    readPeer(person, entry, 'shortcut');
  };
  // The map also supports keyboard operation. Let Enter on a year follow the
  // exact same click path, including story and source affordances, as a pointer.
  const events = document.querySelector('#milestone-list');
  summary.onclick = e => {
    if (!e.target.closest('.this-year')) return;
    const label = events.querySelector('.is-current .ev-yr');
    if (!label) return;
    label.focus({preventScroll:true});
    label.scrollIntoView({block:'center',inline:'nearest',container:'nearest'});
  };
  function eventKeys() {
    for (const item of events.children) {
      if (item.classList.contains('polity-empty')) continue;
      const label = item.querySelector('.ev-yr');
      if (!label || label.hasAttribute('tabindex')) continue;
      label.tabIndex = 0;
      label.setAttribute('role','button');
      label.setAttribute('aria-label', '查看' + label.textContent + ' ' +
        (label.nextElementSibling?.textContent || '').trim());
    }
  }
  events.addEventListener('keydown', e => {
    if (!e.target.matches('.ev-yr') || !['Enter',' '].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    e.target.click();
  });
  new MutationObserver(eventKeys).observe(events,{childList:true});
  eventKeys();
}
function syncChronicle() {
  const d = app.dynasties[app.dynastyIdx];
  const era = app.formatEraLabel(app.year,d);
  const count = chronicle.querySelector('.people-count');
  count.textContent = formatReaderYear(app.year);
  count.title = era;
  const peers = chronicle.querySelector('#chronicle-peers');
  const group = library?.directory.read_together?.[app.year];
  // For a curated year, the strip previews the exact chapters in the dialog.
  // Otherwise retain the distinct, short list of contemporary biographies.
  const {names,dated} = group ? {
    dated:true, names:group.entries.slice(0,5).map(e=>({
      p:timeline.byId.get(e.id), moment:{text:e.label ? (e.work ? '《'+e.label+'》' : e.label) : group.title}
    }))
  } : timeline?.readingsAt(app.year) || {names:[]};
  if (library && !group && names.length) {
    const year = app.year;
    library.labels(names.map(item=>item.p))?.then(()=>{
      if (pane.hidden && app.year===year) syncChronicle();
    }).catch(()=>{});
  }
  const exact = (d.milestones || []).some(m=>m.year === app.year);
  const summary = chronicle.querySelector('#chronicle-year');
  summary.hidden = !names.length && !exact;
  summary.innerHTML = `<div class="chronicle-era">${esc(era)}</div>
    ${exact ? '<button type="button" class="this-year">查看本年纪事 ↓</button>' : ''}`;
  if (library) chronicle.querySelector('#chronicle-era').innerHTML =
    wiki.eraBars(library.directory,library.eraRows,app.year,eraOpen);
  peers.hidden = !names.length;
  if (peers.hidden) return;
  // Other lives in the same year, not a claim that everyone took part.
  const heading = dated ? '本年互读' : '同期人物';
  const head = group ?
    `<button type="button" data-read-year aria-haspopup="dialog" aria-label="本年互读 · ${esc(group.title)}" title="${esc(group.title)}">本年互读<span aria-hidden="true"> ›</span></button>` :
    `<span>${heading}</span>`;
  peers.innerHTML = head + `${names.map(({p,moment}) =>
      `<button type="button" data-peer="${esc(p.id)}" title="${esc(moment?.text || p.bio || p.name)}">${esc(p.name)}</button>`
    ).join('')}`;
}
function backToChronicle() {
  const prev = chronicleOrigin;
  articleYear(prev.year);
  list();
  if (prev.mode==='group') {
    toggle(prev.wasPeople);
    if (prev.wasPeople) pane.querySelector('.reader-views h2')?.focus({preventScroll:true});
    else {
      chronicle.scrollTop=prev.scroll;
      chronicle.querySelector('[data-read-year]')?.focus({preventScroll:true});
    }
    openReadings(prev.year,prev.id,prev.filter);
    return;
  }
  toggle(false);
  const target = [...chronicle.querySelectorAll('[data-peer]')].find(b => b.dataset.peer === prev.id);
  requestAnimationFrame(() => {
    if (!pane.hidden) return;
    chronicle.scrollTop = prev.scroll;
    target?.focus({preventScroll:true});
  });
}
function switchReader(peopleOpen) {
  app.stopAutoplay();
  toggle(peopleOpen);
  const target = peopleOpen ? pane : chronicle;
  (target.querySelector('.reader-views h2') || target.querySelector('#people-back'))?.focus({preventScroll:true});
}
function toggle(open, {mapOnly=false, initial=false, skipList=false} = {}) {
  if (!open) clearReadingPin();
  const host = document.querySelector('#workspace-body');
  const button = document.querySelector('#act-people');
  const mobile = app._isMobileViewport();
  if (open && app.mobileChronicleOpen) app.toggleMobileChronicle(false);
  if (!mapOnly && app.paneCollapsed) app.toggleChroniclePane(false);
  host.classList.toggle('people-mode', open);
  pane.hidden = !open;
  button.innerHTML = (open ? '人物志' : '史志') + icon('switch');
  button.title = open ? '切换到史志' : '切换到人物志';
  button.setAttribute('aria-pressed', String(open));
  if (open) {
    // Keep searches, disclosure state and the exact scroll position when the
    // reader compares both views without changing the year.
    if (!selected && timeline && !skipList && (listYear !== app.year || !pane.querySelector('.people-results'))) list();
  } else {
    syncChronicle();
    if (!mapOnly && mobile && !app.mobileChronicleOpen) app.toggleMobileChronicle(true);
    if (!initial) button.focus({preventScroll:true});
  }
  layers.keep();
  app._scheduleUrlSync();
  if (!initial || !open || !app._cameraResizeObserver) window.dispatchEvent(new Event('resize'));
}
const initialParams = new URLSearchParams(location.search);
// Start parsing the directory as soon as the response and reader module
// are ready. No need to serialize it behind atlas layout and a poll timer.
const opening = openLibrary(document.getElementById('people-directory'));
opening.catch(()=>{});
if (initialParams.has('bio')) firstLife(initialParams.get('bio'),initialParams.has('year') ? Number(initialParams.get('year')) : null).catch(()=>{});
else firstPage().catch(()=>{});
async function init() {
  try { job = JSON.parse(sessionStorage.getItem('jiangshan-portrait-job')); } catch {}
  app = window.atlasApp;
  if (document.documentElement.dataset.atlasIncomplete) return;
  if (!app?.dynasties?.length) {
    window.addEventListener('jiangshan:atlas-ready',init,{once:true});
    return;
  }
  const host = document.querySelector('#workspace-body');
  // The page usually sets the pane out while it loads (see index.html).
  pane = document.querySelector('#people-pane');
  if (!pane) {
    pane = document.createElement('aside');
    pane.id = 'people-pane';
    pane.setAttribute('aria-label', '同时期人物百科');
    pane.innerHTML = '<div id="people-wait"><p class="people-note" role="status">正在加载人物资料…</p></div>';
    host.append(pane);
  }
  host.classList.add('people-mode');
  const b = document.createElement('button');
  b.id = 'act-people';
  b.className = 'action-btn';
  b.innerHTML = '人物志' + icon('switch');
  b.title = '切换到史志';
  b.setAttribute('aria-controls','people-pane chronicle-pane');
  b.setAttribute('aria-pressed', 'true');
  installChronicle();
  installYearJump(app,()=>library,openReadings);
  let userChoseView = false;
  b.onclick = () => {
    userChoseView = true;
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
    app.stopAutoplay();
    toggle(pane.hidden);
  };
  document.querySelector('.control-strip').prepend(b);
  try {
    library = await opening;
    const catalog = library.directory;
    people = catalog.people;
    timeline = library.timeline;
    // These captions are in already. With them the list is complete when it is drawn.
    if (early?.ids) await Promise.resolve(library.labels(early.ids.map(id => timeline.byId.get(id)))).catch(()=>{});
    if (early?.life) await library.read(early.life).catch(()=>{});
    installMapNotes(app,library,(p,index)=>{
      app.stopAutoplay();
      app.closeGenealogyCard();
      articleYear(p.atlas.entries[index].year);
      toggle(true);
      detail(p,true,new URLSearchParams({entry:index+1}));
    });
    const urlParams = app._urlStateParams;
    app._urlStateParams = function(...args) {
      const groupLink = document.querySelector('#read-together[open] .read-actions a');
      if (groupLink) return new URL(groupLink.href).searchParams;
      const p = urlParams.apply(this, args);
      if (selected && !pane.hidden) {
        p.set('bio', selected.id);
        positionParams(p);
      }
      if (pane.hidden && !['event','person','polity','trace'].some(k=>p.has(k))) p.set('view','chronicle');
      return p;
    };
    // Rivers and coasts wait until the first page is up, or until playback asks for them.
    let landRequest;
    const readLand = () => landRequest ||= import('./people_landscape.js?v=4f8d43e7f2').then(({installLandscape}) => {
      landscape = installLandscape(app,library,{esc,formatYear:formatReaderYear});
      if (!selected && !fromArticle) followLand();
    }).catch(() => { landRequest = null; });
    // One play button. On a biography it plays that life, elsewhere the timeline.
    const {startAutoplay, stopAutoplay, _updateAutoplayUi} = app;
    app.startAutoplay = function(...args) {
      if (life && !pane.hidden && !this.challenge && !this.activePerson) return life.play();
      readEras();
      readLand();
      return startAutoplay.apply(this,args);
    };
    app.stopAutoplay = function(...args) {
      life?.pause();
      return stopAutoplay.apply(this,args);
    };
    app._updateAutoplayUi = function(...args) {
      _updateAutoplayUi.apply(this,args);
      if (life && !pane.hidden && !this.playing && !this.lifePlaying)
        document.querySelector('#act-autoplay').title = '播放'+(selected?.name || '')+'的一生（空格）';
    };
    // Turning points name more of the people in an event. They come after the first page.
    const readEras = () => library.eraRows ? null : library.eras().then(() => {
      const view = !pane.hidden && !selected && !query.trim() && pane.querySelector('.people-results');
      if (view && !view.scrollTop && !view.contains(document.activeElement)) results();
    }).catch(()=>{});
    window.addEventListener('jiangshan:reader-ready',() => setTimeout(readLand,900),{once:true});
    setTimeout(() => (window.requestIdleCallback || setTimeout)(readEras),3500);
    let landTimer;
    function followLand() {
      clearTimeout(landTimer);
      if (app.isScrubbing) return landTimer = setTimeout(followLand,240);
      landscape.sync();
      if (app.landscapeYears?.some(([y]) => y === app.year)) readEras();
    }
    let listTimer;
    const jump = app.jumpToYear;
    app.jumpToYear = function(...args) {
      const before = this.year;
      const result = jump.apply(this,args);
      if (this.year !== before) {
        clearReadingPin();
        if (!fromArticle) {
          query = ''; searching = false; savedScroll = 0; opener = null;
          selected = null;
          chronicleOrigin = null;
          listYear = null;
          trail.length = 0;
          // A reader who scrolled down during playback keeps that place.
          const top = this.playing ? pane.querySelector('.people-results')?.scrollTop : 0;
          clearTimeout(listTimer);
          // In a drag the map is painted first and the names in a frame of their own.
          if (!pane.hidden && this.isScrubbing) {
            listTimer = setTimeout(() => { if (!pane.hidden && !selected && listYear !== app.year) list(); },34);
          } else if (!pane.hidden) list();
          if (top) pane.querySelector('.people-results').scrollTop = top;
        }
        layers.keep();
        if (pane.hidden) syncChronicle();
        if (fromArticle) landscape.clear(); else followLand();
      }
      return result;
    };
    const bio = timeline.byId.get(initialParams.get('bio'));
    const period = catalog.periods.find(p => p.id === initialParams.get('period'));
    if (!['year','event','person','polity','trace'].some(key => initialParams.has(key))) {
      const y = preferredYear(bio) ??
        (period ? (period.from < -403 ? period.from : Math.floor((period.from + period.to) / 2)) : app.minYear);
      if (app.year !== y) app.jumpToYear(Math.max(app.minYear, Math.min(y, app.maxYear)));
    }
    const mapLink = ['event','person','polity','trace'].some(key => initialParams.has(key));
    const showPeople = userChoseView ? !pane.hidden :
      !!bio || (!mapLink && initialParams.get('view') !== 'chronicle');
    const draw = () => toggle(showPeople, {mapOnly:mapLink && !showPeople, initial:true, skipList:!!bio});
    const place = showPeople && !userChoseView ? readingPlace() : null;
    if (early?.ids && showPeople) takeOver(draw); else draw();
    // The atlas opened its callout before this pane existed. Judge it again by the year.
    if (showPeople && !mapLink) app._syncAutoMilestoneBalloon(app.dynasties[app.dynastyIdx]);
    if (bio && showPeople) detail(bio,false,place?.moved ? null : initialParams);
    const pressed = !bio && early?.press && showPeople && !userChoseView;
    // A life already on the page has its entry. Open it first, then count the layers.
    if (pressed && early.life) { app._armUrlSync(true); pane.querySelector(early.press)?.click(); }
    if (!app.embed) installBack();
    if (bio && showPeople || early?.life) finishLife(place);
    else if (pressed) {
      app._armUrlSync(true);
      pane.querySelector(early.press)?.click();
    } else if (!userChoseView && !mapLink && !app.embed && initialParams.get('read')==='1' &&
      catalog.read_together?.[app.year]) openReadings(app.year);
  } catch (err) {
    pane.innerHTML = `<div role="alert" class="people-note"><p>人物资料加载失败（${esc(err.message)}）。</p><button type="button">重新载入本页</button></div>`;
    pane.querySelector('button').onclick=()=>location.reload();
  } finally {
    window.dispatchEvent(new Event('jiangshan:reader-ready'));
  }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
