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
for(let y=-403; y<=2027; y++) {
  const rows = at(y);
  const ids = new Set(rows.map(r=>r.p.id));
  assert.equal(rows.length, ids.size);
  if (y === 0) {assert.equal(rows.length, 0); continue;}
  allYears.set(y, ids);
  for (const e of data.era_registry) if(e.from<=y && y<=e.to) {
    assert.ok(rows.some(r=>r.p.id===e.person_id && r.reigns.some(span=>span.era===e.era)), e.era);
  }
}
assert.deepEqual(at(1.5), []);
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
includes(-110, '司马迁');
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
const testYears = [-110,208,744,1057,1082,1644,1928];
console.log(JSON.stringify({years:allYears.size, regimes:data.era_registry.length, profiles:atlas.length,
  entries:entries.length, counts:Object.fromEntries(testYears.map(y=>[y,at(y).length]))}));
