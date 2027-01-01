#!/usr/bin/env node
/* Playback: the people of an event, the changing rivers and coasts, and one life at a time. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=name=>JSON.parse(fs.readFileSync(path.join(root,'data/people',name+'.json'),'utf8'));
const text=name=>fs.readFileSync(path.join(root,name),'utf8');
const build=require(path.join(root,'js/people_timeline.js'));

const data=read('people'), guide=build.expand(read('reader/guide')), eras=read('reader/eras');
const timeline=build(guide);
const names=rows=>rows.map(r=>r.p.name);

// 1. The people of an event --------------------------------------------------
{
  const rows=timeline.at(1069), headline='宋神宗任用王安石推行熙宁变法';
  assert.deepEqual(names(timeline.cast(rows,headline)),['宋神宗','王安石']);
  const ids=new Set([data.people.find(p=>p.name==='司马光').id]);
  assert.deepEqual(names(timeline.cast(rows,headline,ids)),['宋神宗','王安石','司马光']);
  // A temple name on its own fits more than one ruler, so nobody is singled out.
  assert.deepEqual(names(timeline.cast(timeline.at(980),'太宗亲征')),[]);
  // 李克 lived a millennium before 李克用.
  assert.ok(!names(timeline.cast(timeline.at(883),'李克用收复长安')).includes('李克'));
}
{
  // Everyone alive in both years keeps the same relative order.
  for (const [a,b] of [[1069,1072],[742,744],[208,211],[1582,1587]]) {
    const first=names(timeline.company(timeline.at(a),a)), second=names(timeline.company(timeline.at(b),b));
    const grown=n=>{const p=data.people.find(q=>q.name===n);return p.birth==null || a-p.birth>=14;};
    const shared=first.filter(n=>second.includes(n) && grown(n));
    assert.ok(shared.length>4);
    assert.deepEqual(second.filter(n=>shared.includes(n)),shared,`${a}-${b}`);
  }
  const rows=timeline.at(1069);
  assert.equal(timeline.company(rows,1069).length,rows.length);
  assert.ok(rows.filter(timeline.onRecord).every(r=>r.moment && r.moment.kind!=='context'));
}

// 2. Rivers, lakes and coasts ------------------------------------------------
const page={};
page.window=page;
vm.runInContext(text('js/china_geo_data.js'),vm.createContext(page));
const module_=source=>source.replace(/^import .*$/gm,'').replace(/^export (?=function|const)/gm,'');
const {changes}=new Function(module_(text('js/people_landscape.js'))+';return {changes}')();
assert.deepEqual(eras.landscape,data.landscape);
assert.deepEqual(guide.eras.landscape,data.landscape.map(l=>[l.year,l.title.length+l.text.length]));
assert.deepEqual(guide.eras.turns,data.eras.flatMap(e=>e.turns.map(t=>t.year)));
assert.ok(data.landscape.length>=22);
const corridors=new Function('window',text('js/map_data.js')+';return window.CORRIDOR_DATA')({});
for (const note of data.landscape) {
  const diff=changes(page.HYDRO_DATA,note.year);
  assert.ok(note.marks || diff.any && (diff.points.length || note.year===1128),'Nothing moves in '+note.year);
  for (const m of note.marks || []) {
    if (m.at) assert.ok(m.at.length>=(m.kind==='canal' ? 2 : 1) && m.at.every(([x,y])=>x>73 && x<136 && y>18 && y<54),note.title);
    else assert.ok(m.kind==='lake' ? page.HYDRO_DATA.lakes.some(l=>l.name===m.key) : corridors.some(c=>c.key===m.key),note.title+m.key);
  }
  assert.ok(note.text.length>40 && note.text.length<125,note.title);
  assert.ok(note.sources.length && note.sources.every(s=>s.url.startsWith('https://') && s.locator),note.title);
}
assert.ok(changes(page.HYDRO_DATA,1855).old.rivers.length && changes(page.HYDRO_DATA,1855).now.rivers.length);
assert.equal(changes(page.HYDRO_DATA,1300).any,false);
// The dry bed left behind in 1855 is an old course, not a new river.
assert.ok(changes(page.HYDRO_DATA,1855).old.rivers.some(r=>r.name==='Feihuang'));
assert.ok(!changes(page.HYDRO_DATA,1855).now.rivers.some(r=>r.name==='Feihuang'));

// 3. One life at a time ------------------------------------------------------
const {dwell,playable,lifeLine}=new Function(module_(text('js/people_life_play.js'))+';return {dwell,playable,lifeLine}')();
assert.ok(dwell(100)>dwell(40) && dwell(100,2)===dwell(100)/2);
assert.ok(dwell(0)>=4000 && dwell(9999)<=24000);
const esc=s=>String(s??''), year=y=>y<0?'前'+-y:String(y);
let curves=0, points=0, played=0;
for (const p of data.people) {
  const life=p.life_story;
  if (playable(p)) played++;
  if (!life?.fortunes) continue;
  curves++;
  assert.ok(playable(p),p.name);
  assert.deepEqual(life.fortunes.map(f=>f[0]),life.chapters.map((_,i)=>i),p.name);
  for (const [i,level,label] of life.fortunes) {
    points++;
    assert.ok(Number.isInteger(level) && Math.abs(level)<=3,p.name);
    assert.ok(label.length>1 && label.length<7,p.name+label);
    // The evidence of a point is its chapter, which has to carry sources.
    const c=life.chapters[i];
    assert.ok(c.source_ids?.length || c.study,p.name+' '+c.title);
  }
  const levels=life.fortunes.map(f=>f[1]);
  assert.ok(Math.max(...levels)-Math.min(...levels)>=3,p.name+' never rises or falls');
  const html=lifeLine(p,{esc,year});
  // With a year, the page already stands at its chapter when it is first drawn.
  const at=life.chapters.findLast(c=>c.year!=null)?.year;
  if (at!=null) assert.match(lifeLine(p,{esc,year},at),/life-point [^"]*is-now"[^>]*[\s\S]*class="life-now" aria-live="off"><b>/,p.name);
  assert.equal(html.match(/class="life-point /g).length,life.chapters.length);
  assert.ok(html.includes('编辑按各章史事所作的判断'));
}
assert.ok(curves>=493 && points>=4556,`${curves} ${points}`);
assert.ok(played>600,String(played));
const plain=data.people.find(p=>playable(p) && !p.life_story.fortunes);
assert.ok(!lifeLine(plain,{esc,year}).includes('life-curve'));
assert.equal(lifeLine(data.people.find(p=>!p.life_story),{esc,year}),'');

// 4. Playback time follows the words -----------------------------------------
const app=text('js/app.js');
assert.match(app,/_autoplayDwellTicks\(stop\)/);
assert.match(app,/_followTerritory\(/);
// Light outlines -----------------------------------------------------------
{
  const app=text('js/app.js');
  const from=app.indexOf('  const OUTLINE_SLACK'), to=app.indexOf('  // fine => path string');
  assert.ok(from>0 && to>from);
  const {lightLine,lightPath}=vm.runInNewContext('(()=>{'+app.slice(from,to)+';return {lightLine,lightPath}})()');
  const points=d=>[...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m=>[+m[1],+m[2]]);
  const away=([x,y],line)=>Math.min(...line.slice(1).map(([bx,by],i)=>{
    const [ax,ay]=line[i], dx=bx-ax, dy=by-ay, l=dx*dx+dy*dy;
    const u=l ? Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/l)) : 0;
    return Math.hypot(x-ax-u*dx,y-ay-u*dy);
  }));
  // A coast with bays, in the density of the real borders.
  const xs=[], ys=[];
  for (let i=0;i<1500;i++) {
    const a=i/1500*2*Math.PI, r=120+14*Math.sin(a*9)+3*Math.sin(a*41)+.15*Math.sin(a*733);
    xs.push(400+r*Math.cos(a)); ys.push(300+r*Math.sin(a));
  }
  const ring=lightLine(xs,ys,xs.length,true), kept=points(ring);
  assert.ok(ring.startsWith('M') && ring.endsWith('Z'));
  assert.ok(kept.length>40 && kept.length<xs.length/3, kept.length+' points kept');
  kept.push(kept[0]);
  xs.forEach((x,i)=>assert.ok(away([x,ys[i]],kept)<=.2+.08));
  // Open lines keep both ends, curves are followed, and separate pieces stay separate.
  assert.equal(lightPath('M1 1L2 1L3 1L9 1'),'M1 1L9 1');
  assert.equal((lightPath('M0 0L5 0L5 5L0 5ZM20 20L25 20L25 25Z').match(/M/g)||[]).length,2);
  const bend=points(lightPath('M0 0Q10 0 10 10L10 20'));
  assert.ok(bend.length>3 && Math.min(...bend.map(([x,y])=>Math.hypot(x-7.5,y-2.5)))<1);
}
{
  // Rules that made every scrolled frame restyle the page, or repaint the map for ever.
  const css=text('css/people.css')+text('css/style.css');
  assert.ok(!/#workspace-body(?:\.[\w-]+|:not\([^)]*\))*:has\(/.test(css));
  assert.ok(!/\.person-(?:article|main):has\(/.test(css));
  assert.ok(!/animation:[^;}]*\binfinite\b/.test(css));
}
console.log(JSON.stringify({curves,points,played,landscape:data.landscape.length}));
