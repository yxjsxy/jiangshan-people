/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
/* Literary life chapters: sourced history, editorial reading, and cultural reception stay distinct. */
(() => {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const centers = {'长安':[108.94,34.34],'开封':[114.31,34.80],'苏州':[120.59,31.30],
    '黄州':[114.87,30.45],'成都':[104.07,30.67],'柳州':[109.42,24.33],'扬州':[119.42,32.39],
    '杭州':[120.15,30.27],'临安':[120.15,30.27],'镇江':[119.43,32.19],'儋州':[109.58,19.52],
    '惠州':[114.42,23.11],'桂林':[110.29,25.27],'郴州':[113.02,25.77],'江州':[115.99,29.71],
    '南京':[118.80,32.06],'北京':[116.41,39.90],'洛阳':[112.45,34.62],'永州':[111.61,26.42],
    '眉山':[103.83,30.05],'密州':[119.41,35.99],'徐州':[117.28,34.21],'湖州':[120.09,30.89],'常州':[119.97,31.81],'秦州':[105.72,34.58],'同谷':[105.73,33.74],'嘉州':[103.76,29.58],'夔州':[109.47,31.02],'江陵':[112.19,30.35],'上饶':[117.94,28.45],'绍兴':[120.58,30.00],'荥阳':[113.38,34.79],'襄阳':[112.14,32.04]};

  function workMarkup(work) {
    return `<section class="life-work"><h5>${esc(work.title)}</h5><blockquote>${esc(work.quote)}</blockquote>
      <p>${esc(work.context)}</p><p class="life-date-note">${esc(work.date_note)}</p>
      ${work.full_text ? `<details class="life-full-work"><summary>${work.reading_label ? esc(work.reading_label) : work.title.includes('传习录')?'展开这则语录':work.full_text.startsWith('樂府詩集')?'展开所引版本':'展开这篇作品'}</summary><div class="life-original">${esc(work.full_text)}</div></details>` : ''}
      <a href="${esc(work.source.url)}" target="_blank" rel="noopener">核对作品原文与版本 ↗</a>
      ${work.facsimile ? `<a href="${esc(work.facsimile)}" target="_blank" rel="noopener noreferrer">查看手稿影像 ↗</a>` : ''}</section>`;
  }

  window.JiangshanLifeStory = (person, sources) => {
    const story = person.life_story;
    const knownTitles = new Set(story.works.map(w => w.title));
    const moreWorks = (person.poems || []).filter(w => !knownTitles.has(w.title));
    return `<section class="life-story" aria-label="${esc(person.name)}的人生篇章">
      <h3 class="life-title">${esc(story.title)}</h3><p class="life-intro">${esc(story.intro)}</p>
      <p class="life-editor-note">分章据所引传记整理，情感与意义为编辑互读；不虚构独白。作品作年、归属与史料异说分别标注。</p>
      ${story.scene ? `<figure class="life-scene"><img width="1024" height="1024" src="${esc(story.scene.file)}" alt="${esc(story.scene.alt)}" loading="lazy"><figcaption>${esc(story.scene.caption)}</figcaption></figure>` : ''}
      <nav class="life-route" aria-label="人生章节与地点">${story.chapters.map((c,i) => `<a href="#life-chapter-${i}">${esc(c.place)}</a>`).join('<span aria-hidden="true"> → </span>')}</nav>
      <ol class="life-chapters">${story.chapters.map((chapter,i) => {
        const locations=chapter.place.split('—').filter(name=>centers[name]);
        return `<li id="life-chapter-${i}"><div class="life-chapter-head"><p class="life-time">${esc(chapter.time_label)} · ${esc(chapter.place)}</p><h4>${esc(chapter.title)}</h4></div>
          <p>${esc(chapter.display_text||chapter.text)} ${sources(person, chapter.source_ids)}</p>
          ${chapter.reading_note?`<details class="life-reading-note"><summary>考据与阅读说明</summary><p>${esc(chapter.reading_note)}</p></details>`:''}<div class="life-map-actions">${chapter.year != null ? `<button data-year="${chapter.year}">地图看 ${chapter.year < -841 ? '约' : ''}${chapter.year<0?'前'+(-chapter.year):chapter.year} 年</button>` : ''}
          ${locations.map(name=>`<button data-life-location="${i}" data-lng="${centers[name][0]}" data-lat="${centers[name][1]}" title="今城市中心示意，不代表人物确切活动古址">地图看${esc(name)}</button>`).join('')}</div>
          ${story.works.filter(w => w.after_chapter === i + 1).map(workMarkup).join('')}</li>`;
      }).join('')}</ol>
      ${moreWorks.length ? `<h3>再读几篇作品</h3>${moreWorks.map(workMarkup).join('')}` : ''}
      <section class="life-aftermath"><h3>三点回望</h3><ul class="person-points"><li><b>人生转折</b>　${esc(story.chapters[Math.min(2,story.chapters.length-1)].title)}。 ${sources(person,story.chapters[Math.min(2,story.chapters.length-1)].source_ids)}</li><li><b>功绩与后果</b>　${esc(story.legacy)} ${sources(person)}</li><li><b>精神与局限 · 编辑解读</b>　${esc(person.spirit).replace(/。$/,'')}。</li></ul>
      <h3>后世如何记住他／她</h3><p>${esc(story.culture)}</p><p class="life-date-note">此栏属于文化接受与阅读提示；后世故事、影视对白、艺术形象均不反向当作本人史实。</p></section>
    </section>`;
  };
})();
