// Run against the portable checkout, or pass the working edition root as argv[2].
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(process.argv[2] || path.join(__dirname,'..'));
const build=require(path.join(root,'js/people_timeline.js'));
const stats=require(path.join(root,'scripts/pack_people.cjs'))(root,true);
const read=file=>JSON.parse(fs.readFileSync(path.join(root,'data/people',file+'.json'),'utf8'));
const data=read('people'), directory=read('reader/index');
const old=build(data), lite=build(directory);
const packed=read('reader/guide'), guide=build.expand(packed);
assert.ok(packed.people.columns && !directory.people.columns);
const first=build(guide);
assert.equal(first.byId.size,old.byId.size);
assert.ok(guide.people.every(p=>!p.bio && p.moments.every(m=>m[1]===null)));
assert.ok(stats.panel<stats.fallback*0.75);
assert.throws(()=>first.attachLabels('labels-00',[]),/caption/);
// The name index alone must find every member, without downloading prose.
const lists = new Map();
for (const p of data.people) {
  for (const group of p.reading_groups || []) {
    assert.ok(group.members.includes(p.id) && group.note, group.title);
    if (lists.has(group.title)) assert.deepEqual(group,lists.get(group.title));
    lists.set(group.title,group);
  }
}
assert.ok(lists.size>=20);
assert.deepEqual([...lists.keys()].sort(),[...first.groupTitles].sort());
for (const {title,members} of lists.values()) {
  assert.equal(new Set(members).size,members.length);
  assert.ok(first.identifies(title));
  for (const id of members) assert.ok(first.byId.get(id).groupTitles.includes(title));
  const ids=first.at(208,title,true).map(r=>r.p.id);
  assert.deepEqual([...ids].sort(),[...members].sort(),title);
  const fullIds=old.at(208,title,false,true).map(r=>r.p.id);
  assert.deepEqual([...fullIds].sort(),[...members].sort(),title);
}
assert.equal(first.at(208,'建安七子',true).length,7);
assert.equal(first.at(208,'竹林七賢',true).length,7);
assert.equal(first.at(208,'唐宋八大家',true).length,8);
for (const name of ['蘇門四學士','吳中四才子','元曲四大家']) {
  assert.equal(first.at(208,name,true,true).length,4);
}
assert.ok(first.identifies('蘇軾') && !first.identifies('轻骑一日一夜'));
for(const [id,hash] of Object.entries(guide.volumes)){
  assert.match(id,/^labels-[0-9]{2}$/);
  const payload=read('reader/'+id);
  assert.equal(hash,payload.version);
  first.attachLabels(id,payload.items);
}
for (const p of directory.people) {
  const {volume,...record} = first.byId.get(p.id);
  assert.ok(guide.volumes[volume]);
  assert.deepEqual(record,p);
}
// The opening page lists its year from the small files of that year alone. For every year
// it must hold the same people as the full directory, in the same order and words.
const started=JSON.parse(fs.readFileSync(path.join(root,'index.html'),'utf8')
  .match(/id="reader-files">([\s\S]*?)<\/script>/)[1]);
const shown=(timeline,year)=>{
  const rows=timeline.at(year), others=rows.filter(r=>!r.throne);
  const cast=timeline.cast(others,'',new Set());
  return [rows,cast,timeline.company(others.filter(r=>!cast.includes(r)),year)].map(list=>list.map(r=>[
    r.p.id,r.p.name,r.p.personal_name,r.p.bio,r.p.birth,r.p.death,r.p.portrait,r.p.reign_spans,r.throne,r.inheritedEra,
    timeline.onRecord(r),r.moment && [r.moment.year,r.moment.text,r.moment.kind],
    r.reigns.map(({era,from,base,estimated})=>[era,from,base,!!estimated])]));
};
started.bands.forEach(([start,volumes],i)=>{
  const pages=volumes.map(n=>read('reader/names-'+String(n).padStart(2,'0')));
  pages.forEach((page,k)=>assert.equal(page.version,started.names[volumes[k]]));
  if (!volumes.length) return;
  const all=key=>pages.flatMap(page=>page[key]);
  const early=build({readerVersion:1,periods:[],searchForms:'  ',people:all('people'),era_registry:all('era_registry'),thrones:all('thrones')});
  for (const n of volumes) {
    const id='labels-'+String(n).padStart(2,'0');
    early.attachLabels(id,read('reader/'+id).items);
  }
  const eras=new Set(all('eras').map(e=>e[0])), end=i ? started.bands[i-1][0] : 1912;
  for (let year=start;year<end;year++) if (year) {
    assert.deepEqual(shown(early,year),shown(first,year),'opening page of '+year);
    for (const [id,,from,to] of guide.eras.rows) if (from<=year && year<=to) assert.ok(eras.has(id),year+' '+id);
    if (year<-403) assert.ok(pages.some(page=>page.notes[year]),'dating of '+year);
  }
});
// The list shows one line per period. Its full overview is one small file.
const eras=read('reader/eras');
assert.equal(guide.eras.version,eras.version);
assert.deepEqual(eras.items,data.eras);
assert.deepEqual(guide.eras.rows,data.eras.map(e=>[e.id,e.name,e.from,e.to,e.headline]));
for (let y=-1600;y<1840;y++) if (y) assert.ok(data.eras.some(e=>e.from<=y && y<=e.to),'No era for '+y);
for (const era of data.eras) {
  assert.ok(era.turns.length>=4 && era.summary && era.society && era.culture, era.name);
  era.turns.reduce((last,t)=>{assert.ok(t.year>=last,era.name); return t.year;},-Infinity);
  for (const t of era.turns) {
    assert.ok(t.source.url.startsWith('https://') && t.source.locator, t.title);
    for (const q of t.people) assert.equal(old.byId.get(q.id)?.name,q.name);
  }
}
for (const p of data.people) {
  assert.ok(p.brief && p.brief.length>=6 && !/。$/.test(p.brief),p.name);
  assert.equal(directory.people.find(row=>row.id===p.id).bio,build.identityLine(p));
}
const notes=read('reader/notes');
assert.equal(guide.notes,notes.version);
for (const [y,row] of Object.entries(guide.read_together)) {
  assert.ok(row.note==null && row.entries.every(e=>e.label==null));
  const [note,labels]=notes.items[y];
  assert.deepEqual({title:row.title,note,entries:row.entries.map((item,i)=>({...item,label:labels[i]}))},
    directory.read_together[y]);
}
assert.equal(Object.keys(guide.read_together).length,Object.keys(directory.read_together).length);
assert.deepEqual(guide.era_registry, directory.era_registry);
assert.deepEqual(directory.read_together,data.read_together);
assert.deepEqual(directory.chronicle_picks,data.chronicle_picks);
assert.equal(lite.byId.size, old.byId.size);
assert.ok(!lite.searchable);
assert.throws(()=>lite.at(1082,'黄州'),/not loaded/);
assert.throws(()=>lite.attachSearch({}),/incomplete/);
assert.throws(()=>lite.attachWorks({}),/incomplete/);
const worksFirst=build(directory);
worksFirst.attachWorks(read('reader/works').items);
assert.ok(worksFirst.worksReady && !worksFirst.searchable);
assert.equal(worksFirst.at(208,'蘇軾',true)[0].p.name,'苏轼');
for (const q of ['一蓑烟雨任平生','一蓑煙雨任平生','竹杖芒鞋轻胜马','归去也无风雨也无晴']) {
  const {p,reading} = worksFirst.at(208,q,true)[0];
  assert.equal(p.name,'苏轼');
  assert.equal(reading.year,1082);
  assert.match(reading.title,/定风波/);
  assert.ok(reading.preview);
  const original = old.byId.get(p.id).life_story.works[reading.index].full_text;
  const hit = lite.locate(original,q);
  assert.ok(hit && original.slice(...hit).length >= q.length);
}
assert.deepEqual(lite.locate('一𠀀。二','𠀀二'),[1,5]);
assert.equal(lite.locate('一二','。，'),null);
assert.equal(worksFirst.at(208,'。',true).length,0);
assert.ok(stats.panel<stats.full/6);
assert.ok(stats.largest<400*1024);
const restored=new Set();
for(const key of Object.keys(directory.revisions)){
  const {version,items}=read('reader/'+key);
  assert.equal(version,directory.revisions[key]);
  if (key==='works') {lite.attachWorks(items);continue;}
  if (key==='search') {lite.attachSearch(items); continue;}
  assert.match(key,/^[a-f0-9]{2}$/);
  for(const p of items) {
    assert.deepEqual(p,old.byId.get(p.id));
    const summary=lite.byId.get(p.id);
    assert.ok(!restored.has(p.id));
    restored.add(p.id);
    assert.equal(summary.part,key);
    if (p.portrait_available) assert.equal(summary.portrait,p.portrait_preview);
    assert.equal(build.preferredYear(p)??null,build.preferredYear(summary));
    if (p.birth==null && p.death==null) assert.deepEqual(build.attested(p),build.attested(summary));
    assert.equal(!!summary.hasSupplement,!!p.supplement);
    assert.equal(!!summary.hasLife,!!p.life_story);
    assert.equal(summary.atlas?.key,p.atlas?.key);
    assert.ok(!summary.events && !summary.sources && !summary.life_story && !summary.atlas?.entries);
  }
}
assert.equal(restored.size,old.byId.size);
assert.ok(lite.searchable);
function compact(rows) {
  return rows.map(({p,rank,inheritedEra,moment,reigns,reading})=>[p.id,rank,inheritedEra,moment,reigns,reading]);
}
let years=0;
for(let year=-1600;year<=2027;year++) {
  assert.deepEqual(compact(lite.at(year)),compact(old.at(year)),String(year));
  assert.deepEqual(compact(first.at(year)),compact(old.at(year)),String(year));
  if(!year)continue;
  const a=lite.readingsAt(year),b=old.readingsAt(year);
  assert.equal(a.dated,b.dated);
  assert.deepEqual(compact(a.names),compact(b.names),String(year));
  years++;
}
const short=read('reader/short'), longer=read('reader/longer');
assert.equal(short.version,guide.workSections.short);
assert.equal(longer.version,guide.workSections.longer);
first.attachWorks(short.items,true);
assert.equal(first.at(208,'一蓑烟雨任平生',true)[0].p.name,'苏轼');
assert.ok(!first.worksReady);
assert.throws(()=>first.attachLonger(longer.items.slice(1)),/Incomplete/);
first.attachLonger(longer.items);
first.attachSearch(read('reader/search').items);
assert.ok(first.searchable);
for(const [id,i,text] of longer.items) short.items[id][i][2]=text;
assert.deepEqual(short.items,read('reader/works').items);
const tests=new Set(['蘇軾','一蓑烟雨任平生','一蓑煙雨任平生','竹杖芒鞋轻胜马','归去也无风雨也无晴','简体不存在诗行','nOt-pResent','东坡','定风波','辛 弃 疾','滕王阁序','任事者如此','我姓文','清心寡欲','美利坚','孟子','建安','长安','春秋','鹊华','寒食','三长','李白','红藕','临清','宋','吴','1203','1082','于忠肃','Yang','邦','开元','正统帝','天顺帝']);
for (const p of data.people) {
  tests.add(p.name);
  for (const name of p.aliases) tests.add(name);
  assert.ok(lite.at(1082,p.name,true).some(r=>r.p.id===p.id),p.name);
}
for(const word of tests) {
  assert.deepEqual(compact(lite.at(1082,word)),compact(old.at(1082,word)),word);
  assert.deepEqual(compact(first.at(1082,word)),compact(old.at(1082,word)),word);
}
// A phrase in a source jumps to the actual episode, including when some
// intervening episodes have no standalone witness in the reading edition.
const figures = data.people.filter(p=>p.life_story);
let excerpts=0, readings=0;
for (const p of figures) {
  const {chapters,chapter_refs:refs}=p.life_story;
  if (refs) assert.deepEqual([...refs].sort((a,b)=>a-b),chapters.map((c,i)=>i+1));
  const used=new Set();
  for (const {passage,source_ids} of chapters) {
    if (!passage) continue;
    const {text,locator,source_id}=passage;
    assert.ok(source_ids.includes(source_id));
    const record=p.sources.find(s=>s.id===source_id);
    // A book without a verified page name is linked by an exact-phrase search.
    assert.match(record?.url,/^https:\/\/zh\.wikisource\.org\/(wiki\/|w\/index\.php\?search=%22)/);
    assert.ok(text.length>=16 && [...text].length<=112 && text.includes(locator));
    if (passage.reading) {
      assert.equal(passage.reading.replace(/[，。：「」『』、！？]/g,''),text);
      assert.ok(passage.reading.includes(locator));
    }
    assert.ok(!used.has(text));
    used.add(text); excerpts++;
  }
  if (used.size) readings++;
}
const publication = JSON.parse(fs.readFileSync(path.join(root,'PUBLICATION.json'),'utf8'));
assert.ok(excerpts>=5657 && readings>=1143);
// The ID in an already shared URL stays with its chapter after insertions.
function sharedChapter(id, number) {
  const {chapters,chapter_refs:refs}=old.byId.get(id).life_story;
  return chapters[refs ? refs.indexOf(number) : number-1];
}
assert.match(sharedChapter('jiangwei',4).title,/剑阁/);
assert.equal(sharedChapter('lukang',2).year,246);
assert.match(sharedChapter('lukang',5).passage.text,/權涕泣與別/);
assert.match(sharedChapter('bai_pu',2).passage.reading,/臂上得汗而愈/);
assert.match(sharedChapter('yuan_haowen',7).passage.reading,/遺山遂挈以北渡/);
const totals=Object.values(publication).find(o=>o?.chapter_passages);
assert.equal(totals.reading_groups,lists.size);
assert.equal(totals.group_members,data.people.filter(p=>p.reading_groups?.length).length);
assert.equal(totals.chapter_passages,excerpts);
assert.equal(totals.people_with_passages,readings);
for (const q of ['輕騎一日一夜','轻骑，一日一夜']) {
  const item=first.at(1082,q).find(row=>row.p.id==='zhugeliang');
  assert.equal(item.reading.kind,'passage');
  assert.equal(item.reading.year,208);
  const c=old.byId.get(item.p.id).life_story.chapters[item.reading.index];
  assert.equal(c.title,item.reading.title);
  assert.ok(first.locate(c.passage.text,q));
  assert.deepEqual(item.reading,old.at(1082,q).find(row=>row.p.id===item.p.id).reading);
}
const broken=read('reader/search').items;
broken.zhugeliang=[broken.zhugeliang[0],[['chapter',1,'text',-1]]];
assert.throws(()=>first.attachSearch(broken),/excerpts/);
assert.ok(first.at(208,'轻骑一日一夜').some(x=>x.reading?.kind==='passage'));

// Run the actual public decoders in fresh realms. Independent ring tables
// must restore exactly the same points, labels and metadata as the fallback.
const vm=require('node:vm');
const decode=(file,window={})=>{
  const code=fs.readFileSync(path.join(root,'js',file),'utf8');
  vm.runInNewContext(code,{window},{filename:file,timeout:12000});
  return window;
};
const all=decode('atlas_snapshots.js').ATLAS_SNAPSHOTS;
const files=fs.readdirSync(path.join(root,'js/snapshots')).filter(f=>f.endsWith('.js'));
assert.equal(files.length,18);
const session=decode('atlas_boot.js');
assert.deepEqual(Object.keys(session.ATLAS_SNAPSHOTS).sort(),['neighbors','s_zhanguo_a']);
for (const file of files) decode('snapshots/'+file,session);
const combined=session.ATLAS_SNAPSHOTS;
assert.ok(!session.ATLAS_FULL_SNAPSHOTS_LOADED);
assert.deepEqual(Object.keys(combined).sort(),Object.keys(all).sort());
for (const k in all) assert.ok(JSON.stringify(combined[k])===JSON.stringify(all[k]),'Map changed at '+k);
console.log(JSON.stringify({...stats,years,searches:tests.size,biographies:restored.size,
  excerpts,readings,eras:files.length,snapshots:Object.keys(all).length}));
// Playback, changing rivers and the curve of a life share these records.
require('./test_motion.cjs');
require('./test_back.cjs');
