// Run with node tests/test_timeline.cjs, or pass the source tree as argv[2].
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(process.argv[2] || path.join(__dirname,'..'));
const build = require(path.join(root,'js/people_timeline.js'));
const data = require(path.join(root,'data/people/people.json'));
const {at, byId} = build(data);
assert.equal(byId.size, data.people.length);
const atlas = data.people.filter(p => p.atlas);
const entries = atlas.flatMap(p => p.atlas.entries);
assert.equal(atlas.length, 193);
assert.equal(entries.length, 999);
assert.equal(entries.filter(e => e.references?.length).length, 555);
assert.equal(data.people.filter(p => p.personal_name).length, 232);
assert.equal(data.people.filter(p => p.date_status==='reference').length, 219);
const allYears = new Map();
for(let y=-1600; y<=2027; y++) {
  const rows = at(y);
  const ids = new Set(rows.map(r=>r.p.id));
  assert.equal(rows.length, ids.size);
  if (y === 0) {assert.equal(rows.length, 0); continue;}
  if (y < -403) assert.ok(ids.size >= 2, 'only one early reading entry for '+y);
  allYears.set(y, ids);
  for (const e of data.era_registry) if(e.from<=y && y<=e.to) {
    assert.ok(rows.some(r=>r.p.id===e.person_id && r.reigns.some(span=>span.era===e.era)), e.era);
  }
}
assert.equal(allYears.size, 3627);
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
  assert.ok(!p.periods.some(x => ['qing','modern','minguo','contemporary'].includes(x)),p.name);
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
      assert.ok(c.year && c.year<=1644 && allYears.get(c.year)?.has(p.id), p.name);
      if(p.birth!=null) assert.ok(c.year>=p.birth,p.name);
      if(p.death!=null) assert.ok(c.year<=p.death,p.name);
      dated++;
    }
  }
}
assert.deepEqual([related.length,links.size,dated/2],[447,424,240]);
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
  assert.ok(p.sources.some(s=>s.id==='atlas' && s.url.includes(data.atlas_edition.commit)));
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
    assert.ok(e.references?.length || (e.record?.includes(data.atlas_edition.commit) && /#L[0-9]+$/.test(e.record)));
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
assert.equal(at(1082)[0].p.name,'苏轼');
assert.equal(at(1082,'诸葛亮')[0].p.name,'诸葛亮');
assert.equal(at(1082,'未找到这个名字').length,0);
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
assert.equal(early.periods.flatMap(d=>d.phases).length,23);
assert.equal(early.periods.flatMap(d=>d.milestones).length,51);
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
