// Run with node tests/test_timeline.cjs, or pass the source tree as argv[2].
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(process.argv[2] || path.join(__dirname,'..'));
const build = require(path.join(root,'js/people_timeline.js'));
const data = require(path.join(root,'data/people/people.json'));
const {at, byId, readingsAt} = build(data);
assert.equal(byId.size, data.people.length);
const mingEras = data.era_registry.filter(e=>e.track==='参考纪年' && e.from>=1368 && e.from<1644);
assert.equal(mingEras.length,17);
for (const e of mingEras) {
  for (const name of [e.era.slice(1)+'帝', e.era+'帝']) {
    assert.equal(at(1082,name)[0]?.p.id,e.person_id,name+' must lead to the ruler even outside his reign');
  }
}
for (const name of ['朱载垕','朱载坖']) assert.equal(at(1082,name)[0]?.p.name,'明穆宗',name);
assert.equal(at(1440,'正统帝')[0].p.id,at(1460,'天顺帝')[0].p.id);
assert.equal(byId.get('sushi').life_story.works.find(w=>w.title==='寒食雨二首').facsimile,
  'https://digitalarchive.npm.gov.tw/Collection/Detail/14714?dep=P');
// Editorial places are tied to a specific chapter. A poem, family grave,
// historical backdrop or friend's exile is not a verified personal journey.
const tours = data.people.filter(p=>p.itinerary);
assert.equal(tours.length,53);
assert.equal(tours.filter(p=>!p.atlas).length,37);
const tour = name => tours.find(p=>p.name===name).itinerary;
for (const p of tours) {
  const {chapters,works}=p.life_story;
  assert.ok(chapters.length>=6 && works.length>=3,p.name);
  assert.ok(new Set(p.itinerary.map(s=>s.coord.join(','))).size>=2,p.name);
  for (const [i,s] of p.itinerary.entries()) {
    const c=chapters[s.chapter];
    assert.ok(c?.source_ids?.length && s.kind && s.place && s.role && s.modern,p.name);
    assert.ok(!i || p.itinerary[i-1].chapter<=s.chapter,p.name);
    assert.ok(s.coord[0]>75 && s.coord[0]<140 && s.coord[1]>15 && s.coord[1]<54);
    if (s.year!==null) {
      assert.equal(s.year,c.year);
      assert.ok(s.year<=1644);
    }
  }
}
const atPlace=(n,s)=>tour(n).find(e=>e.place===s);
assert.match(atPlace('范仲淹','应天府').modern,/商丘/);
assert.match(atPlace('宋濂','应天').modern,/南京/);
assert.match(atPlace('元稹','通州').modern,/达州/);
assert.match(atPlace('元稹','鄂州').modern,/武汉/);
assert.equal(atPlace('张元幹','新州').kind,'他人');
assert.equal(atPlace('李清照','洪州').kind,'藏品');
assert.equal(atPlace('蒋捷','吴江').kind,'作品');
assert.equal(atPlace('晏殊','开封').year,1005);
assert.equal(atPlace('黄庭坚','戎州').year,null);
assert.ok(!tour('陈亮').some(s=>s.place==='建康' && s.year===1194));
assert.deepEqual(tour('杜甫').filter(s=>s.year===763).map(s=>s.place),['梓州']);
console.log(JSON.stringify({itineraries:tours.length,places:tours.flatMap(p=>p.itinerary).length}));
const atlas = data.people.filter(p => p.atlas);
const entries = atlas.flatMap(p => p.atlas.entries);
assert.equal(atlas.length, 215);
assert.equal(entries.length, 1084);
assert.equal(entries.filter(e => e.references?.length).length, 662);
const annotated = entries.filter(e => e.edition);
assert.deepEqual(data.atlas_edition.passages,{events:277,entries:319});
assert.equal(annotated.length, 319);
assert.equal(new Set(annotated.map(e=>JSON.stringify([e.kind,e.year,e.place,e.text]))).size,277);
assert.equal(entries.filter(e=>!e.references?.length && !e.edition).length,103);
assert.match(annotated.find(e=>e.year===1043 && e.text.includes('欧阳修')).edition.text,/不能把这份奏议署成三人联名/);
assert.match(annotated.find(e=>e.year===1114 && e.place.includes('黄龙府')).edition.text,/1115年/);
assert.match(annotated.find(e=>e.year===1642 && e.place.includes('开封')).edition.text,/两段并读/);
assert.equal(data.people.filter(p => p.personal_name).length, 232);
assert.equal(data.people.filter(p => p.date_status==='reference').length, 219);
const checkedDates = data.people.filter(p => p.date_status==='pinned_reference');
assert.ok(checkedDates.length >= 111);
for (const p of checkedDates) {
  assert.equal(p.supplement.wikipedia.kind,'人物');
  assert.ok(p.supplement.wikipedia.revision && p.date_note && (p.birth || p.death),p.name);
  if (p.birth) assert.equal(p.filter_start,p.birth,p.name);
  if (p.death) assert.equal(p.filter_end,p.death,p.name);
}
const allYears = new Map();
const anchors = new Map();
for(let y=-1600; y<=2027; y++) {
  const rows = at(y);
  const ids = new Set(rows.map(r=>r.p.id));
  assert.equal(rows.length, ids.size);
  if (y === 0) {assert.equal(rows.length, 0); continue;}
  if (y < -403) assert.ok(ids.size >= 2, 'only one early reading entry for '+y);
  allYears.set(y, ids);
  for (const {p,moment} of rows) {
    if (!moment || moment.kind === 'date') continue;
    assert.ok(moment.section, p.name+' has an unlinked entry for '+y);
    const mask = moment.section.replace(/-\d+$/, '');
    const dest = {
      '#life-chapter': p.life_story?.chapters, '#life-work': p.life_story?.works,
      '#reading-event': p.events, '#poem': p.poems, '#connection': p.connections,
      '#atlas-event': p.atlas?.entries, '#chronicle-year': p.period_events
    }[mask];
    assert.ok(dest, p.name+' '+moment.section);
    if (mask === '#chronicle-year') assert.ok(dest.some(e=>e.year===y));
    else assert.equal(dest[Number(moment.section.split('-').at(-1))].year,y,p.name+' '+moment.section);
    anchors.set(mask, (anchors.get(mask)||0) + 1);
  }
  for (const e of data.era_registry) if(e.from<=y && y<=e.to) {
    assert.ok(rows.some(r=>r.p.id===e.person_id && r.reigns.some(span=>span.era===e.era)), e.era);
  }
}
assert.equal(allYears.size, 3627);
console.log(JSON.stringify({anchors:Object.fromEntries(anchors)}));
assert.deepEqual(at(1.5), []);
assert.deepEqual(at(-1601), []);
assert.deepEqual(at(2028), []);
assert.equal(data.people.filter(p=>p.expanded_reference).length, 15);
const related = data.people.filter(p=>p.connections?.length);
const links = new Set();
let dated = 0;
for (const p of related) {
  const used = new Set();
  const sources = new Map(p.sources.map(s=>[s.id,s]));
  assert.equal(sources.size,p.sources.length,p.id);
  // Relationships after the fall of the Ming belong to the 2026-12-24 lives only.
  assert.ok(!p.periods.some(x => ['qing','modern','minguo','contemporary'].includes(x)) ||
    p.connections.every(c => c.added_on),p.name);
  for (const c of p.connections) {
    const q = byId.get(c.id);
    assert.ok(q && q !== p && q.name === c.name, p.name);
    assert.ok(!used.has(q.id), p.name + ' + ' + c.name);
    used.add(q.id);
    const reverse = q.connections.find(r=>r.id===p.id);
    assert.ok(reverse && reverse.text===c.text && reverse.kind===c.kind && reverse.year===c.year);
    assert.ok(c.source_ids.length && c.source_ids.every(id=>sources.get(id)?.locator), p.name);
    links.add([p.id,q.id].sort().join('/'));
    if (c.year !== null) {
      assert.ok(c.year && c.year<=(c.added_on ? 1799 : 1644) && allYears.get(c.year)?.has(p.id), p.name);
      if(p.birth!=null) assert.ok(c.year>=p.birth,p.name);
      if(p.death!=null) assert.ok(c.year<=p.death,p.name);
      dated++;
    }
  }
}
assert.deepEqual([related.length,links.size,dated/2],[963,1153,862]);
const visible = new Set([...allYears.values()].flatMap(ids=>[...ids]));
const scoped = data.people.filter(p=>!p.periods.some(x=>['qing','modern','minguo','contemporary'].includes(x)));
for(const p of scoped) assert.ok(visible.has(p.id),p.name+' cannot be reached by year');
const contextual = scoped.filter(p=>p.witness_period?.source_ids?.length);
assert.equal(contextual.length,34);
for (const p of contextual) {
  const w = p.witness_period;
  assert.ok(w.source_ids.every(id=>p.sources.some(s=>s.id===id && s.locator)),p.name);
  assert.ok(w.start <= w.end && w.end<=1644 && p.date_note,p.id);
  assert.ok(allYears.get(w.start).has(p.id) && allYears.get(w.end).has(p.id));
}
const line = data.people.filter(p=>p.king_sequence);
assert.equal(line.length,67);
for(const p of line) for(const k of p.king_sequence) {
  const q = byId.get(k.id);
  assert.ok(q?.king_sequence?.some(r=>r.id===p.id) && k.name===q.name,p.name);
  assert.ok(allYears.get(k.year)?.has(q.id),k.name+' @ '+k.year);
}
assert.equal(at(-1600)[0].p.name, '商汤');
assert.equal(at(-1250)[0].p.name, '武丁');
assert.equal(at(1082,'婦好')[0].p.name, '妇好');
assert.equal(byId.get('fuhao').birth, null);
assert.equal(byId.get('fuhao').death, null);
assert.equal(byId.get('fuhao').filter_start, null);
assert.equal(byId.get('fuhao').connections[0].year, null);
assert.equal(byId.get('sushi').connections.find(c=>c.name==='王安石').year,1084);
for(const p of atlas) {
  const edition = p.supplement ? data.atlas_edition.commit : '2e621f3f3831dc5ca4d12399e9f0de08b8f05a03';
  assert.ok(p.sources.some(s=>s.id==='atlas' && s.url.includes(edition)), p.name);
  assert.ok(p.atlas.references.length && p.atlas.entries.length);
  let last = -Infinity;
  const seen = new Set();
  for (const e of p.atlas.entries) {
    assert.ok(Number.isInteger(e.year) && e.year && e.year>=last, p.name);
    last = e.year;
    if(p.birth != null) assert.ok(e.year>=p.birth,p.name);
    if(p.death != null) assert.ok(e.year<=p.death,p.name);
    assert.ok(allYears.get(e.year)?.has(p.id),p.name+' '+e.year);
    assert.ok(['L','J','M'].includes(e.kind) && e.coord.every(Number.isFinite) && e.text);
    assert.ok(Math.abs(e.coord[0])<=180 && Math.abs(e.coord[1])<=90);
    const key = [e.year,e.place,e.text].join('|');
    assert.ok(!seen.has(key)); seen.add(key);
    assert.ok(e.references?.length || (e.record?.includes(edition) && /#L[0-9]+$/.test(e.record)));
    const required = !!p.supplement && !e.references?.length && e.year<=1644;
    assert.equal(!!e.edition,required, p.name + ' ' + e.year);
    if (required) {
      const ids = e.edition.source_ids;
      assert.ok(e.edition.text.length>=12 && ids.length && ids.length===new Set(ids).size,p.name);
      for (const id of ids) {
        const src = p.sources.find(s=>s.id===id);
        assert.ok(src?.locator && src.url.startsWith('https://') && src.title, p.name+' '+id);
      }
    }
    for(const r of e.references||[]) assert.ok(r.work && (!r.url || r.url.startsWith('https://')));
  }
}
function includes(y, ...names) {
  const rows = at(y);
  for(const n of names) assert.ok(rows.some(r=>r.p.name===n), n+' @ '+y);
}
includes(-1600, '商汤','伊尹');
includes(-1250, '武丁','妇好','傅说','祖己');
includes(-1147, '武乙', '季历', '古公亶父');
includes(-1101, '帝乙','微子启');
includes(-1046, '周武王','帝辛','周公旦');
includes(-1020, '周康王','毕公','盂');
includes(-899, '周懿王','师酉','史墙');
for (const id of ['shi_qiang','shi_you']) {
  assert.ok(byId.get(id).further_reading[0].url.startsWith('https://'));
}
includes(-841, '周厉王','召穆公');
includes(-770, '周平王');
includes(-697, '祭仲','雍姬','郑昭公','郑厉公');
includes(14,'汉孺子婴');
includes(25,'汉孺子婴','更始帝');
assert.ok(!at(26).some(r=>r.p.name==='汉孺子婴'));
assert.equal(at(1402).find(r=>r.p.name==='建文帝').p.death,null);
includes(676,'上官婉儿');
for (const [year,name] of [[913,'朱温'],[943,'石敬瑭']]) {
  assert.ok(at(year).find(row=>row.p.name===name)?.inheritedEra);
  assert.ok(!readingsAt(year).names.some(row=>row.p.name===name));
}
includes(-594, '子反','华元');
includes(-579, '郤至','子反','华元');
includes(-575, '郤至','楚共王','晋厉公');
includes(-569, '晋悼公','魏绛');
includes(-555, '师旷','叔向');
includes(-551, '孔子');
assert.deepEqual(at(-441).slice(0,3).map(r=>r.p.name), ['周哀王','周思王','周考王']);
includes(-404, '周威烈王');
includes(-403, '周威烈王','魏文侯');
includes(-283, '廉颇');
includes(-99, '苏武');
includes(-123, '卫青');
includes(212,'刘璋','张郃');
includes(1276,'张世杰');
assert.equal(at(-123,'卫青')[0].p.birth, null);
assert.equal(at(209,'周瑜')[0].moment.kind, 'estimated');
assert.ok(!readingsAt(209).names.some(row => row.p.name==='周瑜'));
assert.equal(at(209,'周瑜')[0].moment.section,'#life-chapter-'+byId.get('zhouyu').life_story.chapters.findIndex(c=>c.year===209&&c.text.includes('曹仁')));
assert.equal(at(196,'郭嘉')[0].moment.kind, 'estimated');
assert.ok(!readingsAt(196).names.some(row => row.p.name === '郭嘉'));
includes(-110, '司马迁');
includes(100, '班昭','班超');
includes(200, '蔡琰','张仲景','华佗');
includes(211, '孙夫人','刘禅');
includes(748, '王昌龄');
includes(1082, '晏几道');
includes(1191, '姜夔','杨万里','范成大');
includes(1290, '关汉卿','马致远','王实甫');
includes(208, '诸葛亮','刘备','周瑜','鲁肃');
includes(744, '李白','杜甫','鉴真');
includes(1057, '苏轼','曾巩');
includes(1082, '宋神宗','辽道宗','夏惠宗','王安石','司马光');
includes(1644, '崇祯帝','顺治帝','李自成');
includes(1928, '张学良','张作霖','冯玉祥');
assert.equal(at(1644).find(r=>r.p.name==='崇祯帝').reigns.length,0);
assert.equal(at(208,'赵顼')[0].p.name,'宋神宗');
assert.equal(at(208,'定风波')[0].p.name,'苏轼');
assert.equal(at(1082).find(r=>!r.throne).p.name,'苏轼');
// Whoever ruled in the chosen year opens the list: the court whose calendar the map
// follows, the other courts of the day, then rulers who had already stepped down.
{
  const court = y => at(y).filter(r=>r.throne).map(r=>r.p.name);
  assert.deepEqual(court(-632),['周襄王','晋文公','秦穆公','楚成王']);
  assert.deepEqual(court(230),['曹叡','孙权','刘禅','汉献帝']);
  assert.deepEqual(court(1082),['宋神宗','辽道宗','夏惠宗']);
  assert.deepEqual(court(1130),['宋高宗','金太宗','夏崇宗','宋徽宗','宋钦宗']);
  // A new ruler counts from the accession, not from the first full year of his era.
  assert.deepEqual(court(1085).slice(0,2),['宋神宗','宋哲宗']);
  assert.deepEqual(court(1661),['顺治帝','康熙帝']);
  assert.deepEqual(court(1644).slice(0,2),['崇祯帝','顺治帝']);
  // An heir, a warlord and a dead ruler whose era name lives on are not on a throne.
  assert.ok(!court(1084).includes('宋哲宗') && !court(208).includes('曹操') && !court(913).includes('朱温'));
  for (let y=-1600;y<1912;y++) {
    if (!y) continue;
    const rows=at(y), n=court(y).length;
    assert.ok(n,'No ruler in '+y);
    assert.ok(rows.slice(0,n).every(r=>r.throne),'Rulers must lead '+y);
  }
}
assert.equal(at(1082,'诸葛亮')[0].p.name,'诸葛亮');
assert.equal(at(1082,'未找到这个名字').length,0);
assert.equal(at(1082,'小屯村')[0].p.name, '妇好');
assert.equal(at(208,'辛评一家')[0].p.name, '审配');
assert.equal(at(208,'子长')[0].p.name, '司马迁');
const alliance = byId.get('zhugeliang').life_story.chapters.findIndex(c=>c.year===208 && c.title.includes('出使'));
assert.ok(alliance>=0);
assert.equal(at(208).find(r=>r.p.name==='诸葛亮').moment.section, '#life-chapter-'+alliance);
assert.ok(!at(208).find(r=>r.p.name==='诸葛亮').moment.text.includes('舌战'));
function assertReading(year, id, title) {
  const p = byId.get(id);
  const index = p.life_story.works.findIndex(w => w.title === title && w.year === year);
  assert.notEqual(index, -1, title);
  assert.equal(at(year,p.name)[0].moment.section, '#life-work-' + index, title);
}
assertReading(-196, 'liubang', '大风歌');
assertReading(1075, 'sushi', '江城子·乙卯正月二十日夜记梦');
assertReading(1082, 'sushi', '定风波·莫听穿林打叶声');
assertReading(756, 'dufu', '月夜');
assertReading(757, 'dufu', '春望');
assertReading(1134, 'liqingzhao', '打马图序');
assert.deepEqual(readingsAt(208).names.map(r=>r.p.name), ['周瑜','孙权','刘备','曹操','黄盖'], '208: nobody of the five was on a throne yet');
assert.deepEqual(readingsAt(0), {dated:false, names:[]});
assert.equal(readingsAt(-1250).dated, false, 'A Shang period is not an exact year');
assert.ok(readingsAt(-1250).names.some(r=>r.p.name==='妇好'));
// The shelf, unlike generic same-year recommendations, is hand curated.
// Every destination must still be the named chapter or an attested reading.
const notes = data.calendar_notes;
assert.ok(Object.keys(notes).length >= 32);
for (const [key, item] of Object.entries(notes)) {
  assert.ok(allYears.has(Number(key)) && Number(key) !== 0, key);
  assert.ok(item.note.length >= 8 && item.refs.length, key);
  for (const ref of item.refs) {
    const u = new URL(ref.url);
    assert.equal(u.protocol,'https:');
    assert.ok(['ytliu0.github.io','zh.wikisource.org'].includes(u.hostname), ref.url);
  }
}
assert.ok(notes[265].note.includes('266 年 2 月 8 日'));
assert.ok(notes[1127].note.includes('靖康元年闰十一月'));
assert.ok(notes[1639].note.includes('崇祯十一年十二月'));
assert.ok(notes[1644].note.includes('李自成建大顺，改元永昌'));
assert.ok(notes[1644].note.includes('张献忠建大西，改元大顺'));
const shelf = data.read_together;
assert.ok(Object.keys(shelf).length>=512);
assert.ok(Object.values(shelf).flatMap(g=>g.entries).filter(e=>e.work).length>=59);
assert.ok(shelf[1070].entries.filter(e=>e.work).length>=2);
for (const [key,{entries,title,note}] of Object.entries(shelf)) {
  const y=Number(key);
  assert.ok(Number.isInteger(y) && y>=-841 && y<=1644 && y!==0 && title && note);
  assert.ok(entries.length>=2 && entries.length<=12);
  assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
  const active=at(y);
  for (const e of entries) {
    const p=byId.get(e.id);
    assert.ok((p.supplement || p.added_on) && p.life_story);
    const visible=active.find(r=>r.p.id===p.id);
    assert.ok(visible && !visible.inheritedEra && visible.moment &&
      !['period','date','estimated'].includes(visible.moment.kind), key+' '+p.name);
    assert.notEqual('chapter' in e, 'work' in e);
    const index=e.work||e.chapter;
    assert.ok(Number.isInteger(index) && index>=1);
    const row=p.life_story[e.work?'works':'chapters'][index-1];
    assert.equal(row.title, e.label, key);
    assert.equal(row.year, y, key);
    if (e.work) {
      assert.ok(row.source && row.full_text);
      assert.doesNotMatch(row.date_note||'',/争议|异说|难定|暂从|暂系|或作|待考|系年有|不定|不详|未能确定|未详|推定|约作/);
    } else {
      assert.ok(row.source_ids.length);
      assert.doesNotMatch(row.time_label,/^约|卒年有异说|系年有异说|一说|系年未定|存疑/);
    }
  }
}
assert.match(shelf[485].title,/均田/);
assert.match(shelf[486].title,/三长/);
assert.ok(shelf[208].entries.length>=7);
assert.ok(shelf[1620].entries.some(e=>byId.get(e.id).name==='明熹宗'));
for (const e of mingEras) {
  const s=byId.get(e.person_id).life_story;
  assert.ok(s.chapters.length>=10 && s.appraisals.length>=2, e.era);
}
assert.ok(byId.get(mingEras.find(e=>e.era==='明万历').person_id).life_story.chapters
  .some(c=>c.year===1572 && /八月.*未满九岁/.test(c.text)));
assert.ok(Object.keys(data.chronicle_picks).length >= 32);
for (const [year, ids] of Object.entries(data.chronicle_picks)) {
  const {names, dated} = readingsAt(Number(year));
  assert.ok(dated && names.length <= 5);
  // Hand-picked readings keep their order, apart from rulers moving to the front.
  const picked=names.map(r=>r.p.id).filter(id=>ids.includes(id)), seated=names.filter(r=>r.throne).map(r=>r.p.id);
  assert.deepEqual(picked,[...seated.filter(id=>ids.includes(id)),...ids.filter(id=>!seated.includes(id))],year);
  assert.deepEqual(names.slice(0,seated.length).map(r=>r.p.id),seated,year);
  assert.ok(names.every(r=>r.moment && !['date','period','estimated'].includes(r.moment.kind)),year);
}
assert.equal(byId.get('simaqian').atlas.entries.find(e=>e.year===-110).place,'河洛之间');
assert.equal(byId.get('wangben').birth,null);
assert.equal(byId.get('wangben').death,null);
assert.ok(!allYears.get(-260).has('wangben'));
assert.ok(!allYears.get(1645).has(at(1644).find(r=>r.p.name==='崇祯帝').p.id));
const testYears = [-1600,-1250,-1046,-841,-770,-441,-404,-403,-110,208,744,1057,1082,1644,1928];
console.log(JSON.stringify({years:allYears.size, regimes:data.era_registry.length, profiles:atlas.length,
  entries:entries.length, counts:Object.fromEntries(testYears.map(y=>[y,at(y).length]))}));

// Load the shipped controller, including the deferred profiles. A nonempty
// catalog alone does not guarantee a usable map chronicle.
const fs = require('node:fs');
const vm = require('node:vm');
// Exercise the real chapter renderer for every life, including biographies
// without a portrait and texts whose original chapter numbers have moved.
const reader = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(root,'js/map_data.js'),'utf8'),reader);
vm.runInNewContext(fs.readFileSync(path.join(root,'js/people_life_story.js'),'utf8'),reader);
const linkText = reader.window.JiangshanLifeStory.prose;
const byName = new Map(data.people.map(p=>[p.name,p]));
assert.deepEqual(byName.get('汉孺子婴').roles,['皇太子','定安公']);
assert.equal(byName.get('苏轼').faction,'北宋');
assert.equal(byName.get('李清照').faction,'两宋之际');
assert.equal(byName.get('关羽').faction,'东汉末');
assert.ok(at(1082,'定安公').some(r=>r.p.name==='汉孺子婴'));
assert.ok(at(1082,'復為之未必及此').some(r=>r.p.name==='苏轼'));
for (const p of scoped.filter(p=>p.supplement)) {
  assert.ok(!['参考纪年','资料导读'].includes(p.faction) && p.faction,p.name);
  assert.ok(p.roles.length && !p.roles.some(s=>!s || ['其他','纪年人物'].includes(s)),p.name);
}
const volumeLabel = reader.window.JiangshanLifeStory.volumeLabel;
const zhao = byName.get('赵括').sources.map(volumeLabel);
assert.ok(zhao.includes('史記 卷81') && zhao.includes('史記 卷73'));
assert.ok(byName.get('杜甫').sources.map(volumeLabel).includes('舊唐書 卷190下'));
assert.ok(byName.get('苏轼').sources.map(volumeLabel).includes('子瞻墓誌銘'));
assert.equal(volumeLabel(byName.get('妇好').sources[0]),'');
// These names either refer to a different person, or only look like a name.
// Exercise actual prose, not just the editorial allow list.
for (const [author, homonym, target=homonym] of [
  ['汉成帝','一行'], ['赵充国','李广'], ['张鲁','张衡'], ['虞翻','刘基'], ['明孝宗','李广'], ['黄巢','李克'],
  ['司马迁','李广'], ['汉武帝','李广'], // 李广利
  ['颜杲卿','一行'], ['唐代宗','一行'], ['唐武宗','张先'],
  ['长孙无忌','敬宗','唐敬宗'], ['司马昭','文帝','曹丕'],
  ['王贲','一行'], ['陈子昂','文宗','唐文宗'], ['韩愈','何进'], ['上官婉儿','何进'], ['安禄山','张先'], ['张骞','一行'], ['马致远','一行']
]) {
  const p = byName.get(author), life = p.life_story;
  const text = [life.intro,...life.chapters.map(c=>c.text),life.legacy,p.supplement.text,
    ...life.appraisals.map(v=>v.text),...life.works.map(w=>w.context),life.culture].join('\n');
  assert.ok(text.includes(homonym), author);
  assert.ok(!linkText(p)(text).includes('data-related="'+byName.get(target).id+'"'), author);
}
const once = linkText(byName.get('李淳风'));
assert.equal(once('《一行传》'),'《一行传》');
assert.match(once('一位法号一行的僧人'),/data-related="yixing"/);
assert.equal(once('一行 < &'), '一行 &lt; &amp;');
assert.match(linkText(byName.get('颜杲卿'))('李光弼收复常山'),/data-related="li_guangbi"/);
const son = linkText(byName.get('唐肃宗'))('广平王李俶');
assert.ok(son.includes('data-related="'+byName.get('唐代宗').id+'"'));
assert.equal(son.split('data-related=').length,2);
for (const person of data.people.filter(p=>p.life_story)) {
  const {chapters,works,appraisals} = person.life_story;
  const prose = linkText(person);
  const beginning = prose(person.life_story.intro);
  const html = reader.window.JiangshanLifeStory(person,()=> '',prose);
  const workYears = [...html.matchAll(/data-year="(-?\d+)" class="work-year"/g)].map(m=>Number(m[1]));
  assert.deepEqual(workYears,works.filter(w=>Number.isInteger(w.year)).map(w=>w.year),person.name);
  const links = [...(beginning+html).matchAll(/data-related="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(links.length, new Set(links).size, person.name);
  for (const id of links) assert.ok(byId.has(id) && id!==person.id, person.name);
  if (person.name==='孟尝君') assert.ok(links.includes(byName.get('王安石').id));
  if (person.name==='苏轼') assert.ok(links.includes(byName.get('周瑜').id));
  if (person.name==='忽必烈') assert.ok(links.includes(byName.get('马可·波罗').id));
  const labels = [...html.matchAll(/ id="(life-[^"]+)"/g)].map(m=>m[1]);
  assert.equal(labels.length, new Set(labels).size, person.name);
  const outline = reader.window.JiangshanLifeStory.outline(person.life_story);
  if (outline) {
    const targetIds = [...outline.matchAll(/data-section="#([^"]+)"/g)].map(m=>m[1]);
    assert.deepEqual(targetIds, labels.filter(id=>/^life-(?:chapter|work)-/.test(id)), person.name);
    assert.equal(targetIds.length, chapters.length + works.length);
  }
  if (works.length >= 2 || chapters.length >= 6) assert.ok(outline,person.name);
  if (works.length === 0 && chapters.length < 6) assert.equal(outline,'');
  assert.ok(labels.includes('life-impact'));
  if (person.supplement) {
    assert.ok(labels.includes('life-voices') && appraisals.length, person.name);
    if (person.life_story.fragmentary) {
      assert.ok(html.includes('史料能告诉我们的事') && html.includes('后人笔下'));
      assert.ok(!html.includes('历史贡献与影响'));
    } else assert.ok(html.includes('历史贡献与影响') && html.includes('历史评价'));
    const excerpts = appraisals.filter(v=>v.passage);
    assert.equal((html.match(/<details class="life-passage">/g)||[]).length, excerpts.length);
    assert.equal((html.match(/<span class="life-date-note"> · 编者句读<\/span>/g)||[]).length,
      excerpts.filter(v=>v.reading).length, person.name);
    assert.equal((html.match(/<details class="life-full-work">/g)||[]).length,
      works.filter(w=>w.full_text).length,person.name);
    assert.equal((html.match(/<summary>展开全文 · 编者句读<\/summary>/g)||[]).length,
      works.filter(w=>w.full_text && w.reading_label==='展开全文 · 编者句读').length,person.name);
    for (const v of appraisals) {
      assert.ok(html.includes(v.locator),person.name);
      if (v.passage) {
        assert.ok(html.includes('<mark>'+v.locator+'</mark>'), person.name);
        const text = html.replace(/<\/?mark>/g,'').replaceAll('&quot;', '"')
          .replaceAll('&#39;', "'").replaceAll('&amp;', '&');
        assert.ok(text.includes(v.reading || v.passage), person.name);
      }
    }
  }
  chapters.forEach((c,i)=>assert.ok(labels.includes('life-chapter-'+i),person.name));
  works.forEach((w,i)=>{
    const pos = labels.indexOf('life-work-'+i);
    assert.ok(pos > labels.indexOf('life-chapter-'+(w.after_chapter-1)),w.title);
    assert.ok(pos < labels.indexOf(w.after_chapter < chapters.length ?
      'life-chapter-'+w.after_chapter : 'life-impact'),w.title);
  });
  if (person.name==='白居易') assert.ok(html.includes('data-lng="115.99"'));
  if (person.name==='张飞') assert.ok(html.includes('data-lng="106.58"'));
  if (person.name==='孙权') {
    assert.ok(html.includes('今鄂州一带') && html.includes('地图看建业'));
    assert.ok(!html.includes('今武汉一带'));
  }
  if (person.name==='张献忠') assert.ok(html.includes('今武汉一带'));
  if (person.name==='孔子') assert.ok(html.includes('地图看曲阜'));
  if (person.name==='刘裕') assert.ok(html.includes('地图看京口'));
  if (person.name==='宋文帝') assert.ok(html.includes('地图看建康'));
  if (person.name==='曹操') assert.ok(html.includes('地图看许县'));
  assert.ok(!/data-l(?:ng|at)="(?:undefined|NaN)"/.test(html));
}
const sandbox = vm.createContext({window: {addEventListener() {}}, URLSearchParams,
  location: {search: '', origin: 'https://example.org', pathname: '/jiangshan-people/'},
  setTimeout, clearTimeout});
const win = sandbox.window;
Object.assign(win, {location: sandbox.location, URLSearchParams});
for (const name of ['china_geo_data', 'atlas_boot', 'atlas_snapshots', 'map_data', 'lore_core',
  'i18n_dict', 'zh_hant', 'people_origins', 'people_early', 'app', 'atlas_person', 'atlas_search', 'atlas_api', 'lore_detail']) {
  const file = name + '.js';
  vm.runInContext(fs.readFileSync(path.join(root, 'js', file), 'utf8'), sandbox, {filename:file});
}
const ctrl = Object.assign(Object.create(win.HistoricalAtlasController.prototype), {
  origins:win.JiangshanOrigins, dynasties:[...win.JiangshanOrigins.periods,...win.DYNASTY_DATA], provinces:[], snapshots:win.ATLAS_SNAPSHOTS, enLocale:win.EN_LOCALE,
  locale:'zh', year:200, minYear:-1600, maxYear:2027,
  projector:new win.MercatorProjector(1000,700,{west:66,east:142,south:14,north:55}),
});
ctrl._hydrateSnapshots();
const early=ctrl.origins;
assert.equal(early.periods.length,4);
assert.deepEqual(Array.from(early.periods,d=>d.title),['商','西周','春秋','战国早期']);
assert.equal(early.periods.flatMap(d=>d.phases).length,23);
assert.equal(early.periods.flatMap(d=>d.milestones).length,62);
assert.equal(early.periods.flatMap(d=>d.settlements).length,39);
// The site view must work before the reader has measured its final height.
const frame=early.camera(ctrl);
for (const d of early.periods) for (const site of d.settlements) {
  const [x,y]=ctrl.projector.toScreen(...site.coord);
  assert.ok(x>frame.x+10 && x<frame.x+frame.w-10 && y>frame.y+10 && y<frame.y+frame.h-10,site.ancient);
}
assert.ok(Math.min(390/frame.w,208/frame.h)>1.2);
for(let y=-1600;y<-403;y++) {
  const dynasty=ctrl.dynasties[ctrl._findDynastyIndex(y)];
  assert.ok(dynasty.isSiteMap && dynasty.fromYear<=y && y<=dynasty.toYear, String(y));
  assert.ok(early.periodAt(y), String(y));
  assert.ok(ctrl.formatEraLabel(y,dynasty),String(y));
  const snap=ctrl.snapshots[ctrl._resolveSnapKey(dynasty,y)];
  assert.ok(snap?.isSiteMap && !snap.polities.length && !snap.regions.length && !snap.prefectures.length, String(y));
  const active=dynasty.settlements.filter(s=>s.appear<=y && y<s.vanish);
  assert.ok(active.length && active.every(s=>s.citation.startsWith('https://') && s.coord.every(Number.isFinite)),String(y));
}
for(const d of early.periods) for(const m of d.milestones) {
  assert.ok(m.citations.length && m.citations.every(c=>c.url.startsWith('https://')));
  includes(m.year,...m.people);
}
for(const [y,label] of [[-1600,'商前期'],[-1250,'武丁元年（推定）'],[-841,'共和元年'],
  [-441,'哀王、思王更立'],[-404,'周威烈王二十二年'],[-403,'周威烈王二十三年']]){
  assert.equal(ctrl.formatEraLabel(y,ctrl.dynasties[ctrl._findDynastyIndex(y)]),label);
}
console.log(JSON.stringify({earlyYears:1197, scoped:scoped.length, contextual:contextual.length, rulers:line.length, peopleWithLinks:related.length, links:links.size, dated:dated/2}));
const eastHan = ctrl.dynasties.find(d => d.key === 'donghan');
// Deep links may be opened before the optional genealogy script is ready.
assert.equal(ctrl._inspectCoord(114.3, 34.8, eastHan, null, 200).nearestCity, null);
for (const y of [199,200,201,202,203,204]) {
  const key = ctrl._resolveSnapKey(eastHan, y);
  assert.equal(key === 's_donghan_200', y >= 200 && y <= 203, String(y));
}
const xiKey = ctrl._resolveSnapKey(ctrl.dynasties.find(d=>d.key==='qin'), -206);
assert.equal(xiKey,'s_qin_206');
assert.ok(ctrl.snapshots[xiKey].caption.includes('分封'));
// Preserve the chosen calendar and the other historical witness on subsequent exports.
for (const [id, year, pattern, witnesses] of [
  ['weiqing', -129, /龙城.*元光五年.*六年/, ['史記/卷111','漢書/卷055','漢書/卷006']],
  ['luxun', 234, /石阳.*嘉禾五年/, ['三國志/卷58','資治通鑑/卷072']]
]) {
  const profile=data.people.find(p=>p.id===id);
  const scene=profile.life_story.chapters.find(c=>c.year===year && pattern.test(c.text));
  assert.ok(scene, id);
  const books=profile.sources.filter(s=>scene.source_ids.includes(s.id)).map(s=>decodeURI(s.url));
  for (const title of witnesses) assert.ok(books.some(b=>b.includes(title)), title);
}
const land = data.people.find(p=>p.name==='北魏孝文帝');
const decree = land.atlas.entries.find(e=>e.year===485);
assert.match(decree.text,/均田诏/);
assert.doesNotMatch(decree.text,/三长制/);
assert.match(ctrl.dynasties.find(d=>d.key==='nanbei').milestones.find(e=>e.year===485).headline,/均田诏.*次年.*三长制/);
assert.ok(decree.references.length && decree.references.every(r=>r.locator));
for (const place of ['临淄','新田']) {
  const points = early.periods.flatMap(d=>d.settlements).filter(s=>s.ancient===place);
  assert.equal(points.length,2);
  for (const s of points) {
    assert.equal(new URL(s.citation).host, place==='临淄'?'wh.zibo.gov.cn':'archaeology.sxu.edu.cn');
    assert.match(s.chronicle, /zh\.wikisource\.org/);
  }
}
const guandu = ctrl.snapshots.s_donghan_200;
assert.match(guandu.caption, /官渡/);
for (const title of ['曹操','袁绍','孙权']) assert.ok(guandu.polities.some(p=>p.title===title), title);
for (const d of ctrl.dynasties) {
  for (let y=d.fromYear; y<d.toYear; y++) {
    if (!y) continue;
    const key=ctrl._resolveSnapKey(d,y);
    const snap=ctrl.snapshots[key];
    assert.ok(snap, key);
    if (snap.regionRef) assert.ok(ctrl.snapshots[snap.regionRef], key);
  }
}
assert.equal(data.people.filter(p=>p.route_available).length,atlas.length);
const native=win.ATLAS_LORE_DATA.PERSON_PROFILES.filter(p=>!p.isStory && !p.isRelic);
assert.equal(native.length,atlas.length);
assert.equal(new Set(atlas.map(p=>p.atlas.key)).size,native.length);
assert.equal(byId.get('tang_xianzu').atlas.key, 'tangxianzu');
// Kaifeng is the site of two separate events. Do not merge adjacent years
// or borrow Taiyuan from Liu Chong's clause on the same chronicle line.
const guo=atlas.find(p=>p.atlas.key==='guowei').atlas.entries;
assert.deepEqual(guo.map(e=>e.year),[950,951,952]);
assert.equal(guo[1].place,'汴州');
assert.match(guo[1].text,/郭威在汴州建后周/);
assert.ok(guo[1].coord[0]>114.2 && guo[1].coord[0]<114.5);
assert.ok(guo[1].references.some(r=>r.locator.includes('卷290')));
let uncertain=0;
for (const p of atlas) {
  assert.ok(p.route_available,p.id);
  const [profile]=ctrl._resolvePersonProfiles(p.atlas.key);
  assert.equal(profile?.key,p.atlas.key,p.id);
  assert.ok(!profile.isStory && !profile.isRelic);
  const stops=ctrl._buildPersonTracksAndEvents([profile]).events;
  assert.equal(stops.length,p.atlas.entries.length,p.id);
  for (const [i, entry] of p.atlas.entries.entries()) {
    const e=stops[i];
    assert.deepEqual([e.year,e.textZh,e.siteZh,...e.coord],[entry.year,entry.text,entry.place,...entry.coord],p.id);
    if (entry.kind==='J' && entry.sourceKey) assert.equal(e.journeySourceKey,entry.sourceKey,p.id);
  }
  if (profile.spanUnknown) {
    uncertain++;
    const span=ctrl._inspectPersonSpan(profile);
    for (const [i,side] of ['birth','death'].entries()) {
      if ([side,'both'].includes(profile.spanUnknown)) assert.equal(span[i],null,p.id);
    }
  }
}
assert.ok(uncertain > 0);
console.log(JSON.stringify({routes:atlas.length, matchedStops:entries.length, uncertain, guandu:guandu.caption}));
