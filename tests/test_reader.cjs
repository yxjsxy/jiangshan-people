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
  if(!year)continue;
  const a=lite.readingsAt(year),b=old.readingsAt(year);
  assert.equal(a.dated,b.dated);
  assert.deepEqual(compact(a.names),compact(b.names),String(year));
  years++;
}
const tests=new Set(['蘇軾','一蓑烟雨任平生','一蓑煙雨任平生','竹杖芒鞋轻胜马','归去也无风雨也无晴','简体不存在诗行','nOt-pResent','东坡','定风波','辛 弃 疾','滕王阁序','任事者如此','我姓文','清心寡欲','美利坚','孟子','建安','长安','春秋','鹊华','寒食','三长','李白','红藕','临清','宋','吴','1203','1082','于忠肃','Yang','邦','开元','正统帝','天顺帝']);
for (const p of data.people) {
  tests.add(p.name);
  for (const name of p.aliases) tests.add(name);
  assert.ok(lite.at(1082,p.name,true).some(r=>r.p.id===p.id),p.name);
}
for(const word of tests) {
  assert.deepEqual(compact(lite.at(1082,word)),compact(old.at(1082,word)),word);
}
console.log(JSON.stringify({...stats,years,searches:tests.size,biographies:restored.size}));
