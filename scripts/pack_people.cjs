// Rebuild the small timeline, on-demand search and bounded biography downloads.
// Uses only Node built-ins. Run against the already filtered catalog on export.
'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const vm = require('node:vm');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
// Rows with the same fields become columns; js/people_timeline.js puts them back. A value
// that no row uses stands for an absent field.
function columnsOf(rows) {
  const keys=[...new Set(rows.flatMap(row=>Object.keys(row)))];
  return {size:rows.length, columns:keys.map(key=>{
    if (rows.every(row=>key in row)) return [key,rows.map(row=>row[key])];
    const absent=[0,'',-1].find(v=>!rows.some(row=>row[key]===v));
    if (absent===undefined) throw Error('No free value for '+key);
    return [key,rows.map(row=>key in row ? row[key] : absent),absent];
  })};
}
function slim(guide) {
  const place=new Map(guide.people.map((p,i)=>[p.id,i]));
  const ranks=[...new Set(guide.people.flatMap(p=>p.moments.map(m=>m[2]+' '+m[3])))].sort();
  const sections=[...new Set(guide.people.flatMap(p=>p.moments.map(m=>m[4]?.replace(/-[0-9]+$/,'-')).filter(Boolean)))].sort();
  if (sections.length>10) throw Error('Too many kinds of record');
  const people=guide.people.map(({moments,...row})=>{
    let last=0;
    return {...row,moments:moments.flatMap(([y,,priority,kind,section])=>{
      const key=section?.replace(/-[0-9]+$/,'-'), number=Number(section?.match(/-([0-9]+)$/)?.[1] || 0);
      const item=[y-last,ranks.indexOf(priority+' '+kind),section ? number*10+sections.indexOf(key) : -1];
      last=y;
      return item;
    })};
  });
  const each=(rows,make)=>Object.fromEntries(Object.entries(rows).map(([y,row])=>[y,make(row)]));
  return {...guide,people:columnsOf(people),moments:{ranks:ranks.map(r=>[Number(r.split(' ')[0]),r.split(' ')[1]]),sections},
    era_registry:columnsOf(guide.era_registry.map(({person_id,...era})=>({...era,person:place.get(person_id)}))),
    chronicle_picks:each(guide.chronicle_picks,row=>row.map(id=>place.get(id))),
    read_together:each(guide.read_together,({title,entries})=>[title,...entries.flatMap(e=>[place.get(e.id),e.chapter || -e.work])])};
}
function pack(root, check = false) {
  const at = file => path.join(root, file);
  const read = file => fs.readFileSync(at(file), 'utf8');
  function update(file, contents) {
    if (fs.existsSync(at(file)) && read(file) === contents) return;
    if (check) throw Error('Stale reader asset: '+file);
    fs.writeFileSync(at(file), contents);
  }
  const timeline = require(at('js/people_timeline.js'));
  const source = read('data/people/people.json');
  const full = JSON.parse(source);
  const {directory, search, works} = timeline(full).pack();
  const folder = 'data/people/reader';
  if (!check) fs.mkdirSync(at(folder), {recursive:true});
  const shards = new Map();
  const used = new Set();
  for (const [i,p] of full.people.entries()) {
    if (used.has(p.id)) throw Error('Duplicate person: '+p.id);
    used.add(p.id);
    // Stable assignment keeps unrelated articles cacheable across releases.
    const part = sha(p.id).slice(0,2);
    if (!shards.has(part)) shards.set(part, []);
    shards.get(part).push(p);
    directory.people[i].part = part;
  }
  const revisions = {};
  const sizes = [];
  function save(key, data) {
    const json = JSON.stringify(data);
    const version = sha(json).slice(0,12);
    const file = folder+'/'+key+'.json';
    const payload = '{"version":"'+version+'","items":'+json+'}\n';
    update(file,payload);
    if (key!=='search' && key!=='works') sizes.push(Buffer.byteLength(payload));
    revisions[key]=version;
  }
  for (const [part,rows] of shards) save(part,rows);
  save('works',works);
  save('search',search);
  // Only remove obsolete generated partitions. Never remove other content.
  for (const file of fs.readdirSync(at(folder))) {
    if (!/^[0-9a-f]{2}\.json$/.test(file) || shards.has(file.slice(0,2))) continue;
    if (check) throw Error('Unused reader partition: '+file);
    fs.unlinkSync(at(folder+'/'+file));
  }
  const index = JSON.stringify({...directory,revisions})+'\n';
  update(folder+'/index.json',index);
  const stamp = file => sha(fs.readFileSync(at(file))).slice(0,10);
  // The timeline always has all identities, dates and ranks. Keep the prose
  // in small, chronological volumes. A person is stored only once even when
  // their life crosses a dynasty boundary. index.json remains a lossless
  // fallback for old tabs, interrupted updates and external readers.
  const guide = JSON.parse(index);
  const birth = new Map(guide.people.map(p=>[p.id,Math.min(p.filter_start??Infinity,
    p.witness_period?.start??Infinity, ...p.moments.map(m=>m[0]))]));
  for (const era of guide.era_registry)
    birth.set(era.person_id, Math.min(era.from, birth.get(era.person_id)));
  const ordered = [...guide.people].sort((a,b)=>birth.get(a.id)-birth.get(b.id));
  const volumes={}, peopleByVolume=new Map();
  for (const [i,p] of ordered.entries()) {
    const key = 'labels-' + String(Math.floor(i/90)).padStart(2,'0');
    p.volume = key;
    if (!peopleByVolume.has(key)) peopleByVolume.set(key,[]);
    peopleByVolume.get(key).push([p.id,p.bio,p.moments.map(m=>m[1])]);
    delete p.bio;
    for (const m of p.moments) m[1]=null;
  }
  for (const [key,items] of peopleByVolume) {
    const version=sha(JSON.stringify(items)).slice(0,12);
    volumes[key]=version;
    update(folder+'/'+key+'.json',JSON.stringify({version,items})+'\n');
  }
  for (const file of fs.readdirSync(at(folder))) {
    if (!/^labels-[0-9]+\.json$/.test(file) || volumes[file.slice(0,-5)]) continue;
    if (check) throw Error('Obsolete caption file: '+file);
    fs.unlinkSync(at(folder+'/'+file));
  }
  guide.volumes=volumes;
  // A timeline visit only needs year titles, references and names. Keep the
  // editor's guide and chapter captions in the optional reading dialog.
  const notes = {};
  for (const [year,row] of Object.entries(guide.read_together)) {
    notes[year] = [row.note,row.entries.map(e=>e.label)];
    delete row.note;
    for (const item of row.entries) delete item.label;
  }
  guide.notes=sha(JSON.stringify(notes)).slice(0,12);
  update(folder+'/notes.json',JSON.stringify({version:guide.notes,items:notes})+'\n');
  // The list shows one line about its era. The full overview opens on demand.
  if (full.eras) {
    const landscape=full.landscape || [];
    const version=sha(JSON.stringify([full.eras,landscape])).slice(0,12);
    guide.eras={version,rows:full.eras.map(e=>[e.id,e.name,e.from,e.to,e.headline]),
      turns:full.eras.flatMap(e=>e.turns.map(t=>t.year)),
      landscape:landscape.map(l=>[l.year,l.title.length+l.text.length])};
    update(folder+'/eras.json',JSON.stringify({version,items:full.eras,landscape})+'\n');
  }
  // The common case is a name, a poem title or a line in a short poem.
  // Keep positional slots for longer works so a partial hit deep-links to
  // precisely the same one-based work as the complete search.
  const short = {}, longer = [];
  for (const [id,rows] of Object.entries(works)) {
    short[id]=rows.map(([title,year,body],i)=>{
      if (body.length<=200) return [title,year,body];
      longer.push([id,i,body]);
      return [title,year,''];
    });
  }
  guide.workSections={};
  for(const [key,items] of Object.entries({short,longer})) {
    const version=sha(JSON.stringify(items)).slice(0,12);
    guide.workSections[key]=version;
    update(folder+'/'+key+'.json',JSON.stringify({version,items})+'\n');
  }
  guide.complete=stamp(folder+'/index.json');
  const packed=slim(guide);
  if (!require('node:util').isDeepStrictEqual(timeline.expand(packed),guide)) throw Error('Directory columns do not restore the rows');
  const guideText=JSON.stringify(packed)+'\n';
  update(folder+'/guide.json',guideText);
  // Preload exactly the volumes needed for a numeric year, in parallel
  // with scripts. The URL values only select a row in this generated list.
  const cardIndex=timeline(guide);
  const periods=[];
  for(let y=-1600;y<=2027;y++) {
    if (!y) continue;
    const keys=[...new Set(cardIndex.at(y).map(({p})=>Number(p.volume.slice(7))))].sort((a,b)=>a-b);
    if (!periods.length || keys.join()!==periods.at(-1)[1].join()) periods.push([y,keys]);
  }
  const names = firstPages();
  // The opening year is listed before the atlas and the full directory are in. Beside each
  // caption volume goes a file with only what that list reads: dates, reigns, rank, headlines.
  function firstPages() {
    const ordinal = n => n <= 1 ? '元' : (n > 19 ? '零一二三四五六七八九'[Math.floor(n/10)] : '') + (n > 9 ? '十' : '') +
      (n%10 ? '零一二三四五六七八九'[n%10] : '');
    const box = {};
    box.window = box;
    vm.createContext(box);
    for (const file of ['js/map_data.js','js/people_origins.js','js/people_early.js']) vm.runInContext(read(file),box,{timeout:12000});
    const spans = [...box.JiangshanOrigins.periods.map(d=>[d,true]),...box.DYNASTY_DATA.map(d=>[d,false])];
    const keysAt = y => periods.findLast(([start]) => y >= start)?.[1] || [];
    const pages = new Map(Object.keys(volumes).map(key=>[Number(key.slice(7)),{people:[],era_registry:[],thrones:[],eras:[],events:{},notes:{}}]));
    const home = new Map();
    const FIELDS = ['id','name','personal_name','aliases','birth','death','filter_start','filter_end','profile_level',
      'succession_order','weight','portrait_available','portrait','historical_portrait','portrait_kind','bounds','witness_period',
      'reign_spans','approximate_dates','disputed_dates','year_filter_reliable','hasLife','volume'];
    for (const p of guide.people) {
      const n = Number(p.volume.slice(7)), row = {};
      home.set(p.id,n);
      for (const k of FIELDS) if (k in p) row[k]=p[k];
      if (p.atlas) row.atlas = true;
      row.moments = p.moments.map(([y,,priority,kind])=>[y,null,priority,kind]);
      pages.get(n).people.push(row);
    }
    for (const {track,from,to,era,base,person_id,estimated} of guide.era_registry)
      pages.get(home.get(person_id)).era_registry.push({track,from,to,era,base,person_id,...(estimated ? {estimated} : {})});
    for (const row of guide.thrones || []) pages.get(home.get(row[0])).thrones.push(row);
    for (let y=-1600;y<=2027;y++) {
      const keys = y ? keysAt(y) : [];
      if (!keys.length) continue;
      const [d,early] = spans.findLast(([d]) => y >= d.fromYear) || spans[0];
      const told = d.milestones.filter(m => m.year === y).map(m => m.headline);
      if (early) pages.get(keys[0]).notes[y] = told[0] || box.JiangshanOrigins.eraLabel({_zh:s=>s,_toChineseEraNum:ordinal},y);
      else if (told.length) pages.get(keys[0]).events[y] = told;
      for (const era of guide.eras?.rows || []) {
        const list = pages.get(keys[0]).eras;
        if (era[2] <= y && y <= era[3] && !list.includes(era)) list.push(era);
      }
    }
    const versions = [];
    for (const [n,page] of pages) {
      versions[n] = sha(JSON.stringify(page)).slice(0,12);
      update(folder+'/names-'+String(n).padStart(2,'0')+'.json',JSON.stringify({version:versions[n],...page})+'\n');
    }
    for (const file of fs.readdirSync(at(folder))) {
      if (!/^names-[0-9]+\.json$/.test(file) || pages.has(Number(file.slice(6,-5)))) continue;
      if (check) throw Error('Obsolete first page: '+file);
      fs.unlinkSync(at(folder+'/'+file));
    }
    return versions;
  }
  const personal = Object.fromEntries([...shards].map(([part,rows]) =>
    [part,[revisions[part],...rows.map(p=>p.id)]]));
  // JSON only. Keep the browser code in index.html, outside the generated data.
  const firstId = cardIndex.at(-1600)[0].p.id;
  const {name,bio,witness_period} = directory.people.find(row=>row.id===firstId);
  const title = [name,witness_period?.label].filter(Boolean).join(' · ');
  const preloadData = JSON.stringify({
    parts:personal, versions:Object.values(volumes), names, notes:guide.notes,
    bands:periods.reverse(), home:{title,bio},
  }).replace(/</g,'\\u003c');
  const slot = /(<script type="application\/json" id="reader-files">)[\s\S]*?(<\/script>)/;
  if (!slot.test(read('index.html'))) throw Error('Missing reader files');
  const entry='js/people_encyclopedia.js';
  update(entry,read(entry).replace(/(people_[a-z_]+\.js)\?v=[\w-]+/g,
    (_,name)=>name+'?v='+stamp('js/'+name)));
  const html = read('index.html')
    .replace(slot,(_,open,close)=>open+preloadData+close)
    .replace(/((?:data\/people\/reader\/(?:index|guide)\.json|js\/people_[a-z_]+\.js|css\/people\.css)\?v=)[\w-]+/g,
    (_,start)=>start+stamp(start.split('?')[0]));
  if (!html.includes(folder+'/guide.json?v='+stamp(folder+'/guide.json')) || !html.includes(folder+'/index.json?v='+guide.complete)) throw Error('Missing directory preload');
  update('index.html',html);
  return {panel:Buffer.byteLength(guideText), captions:Object.keys(volumes).length, short:Buffer.byteLength(JSON.stringify(short)), fallback:Buffer.byteLength(index), records:used.size, parts:shards.size, largest:Math.max(...sizes),
    works:Buffer.byteLength(JSON.stringify(works)), search:Buffer.byteLength(JSON.stringify(search)), full:Buffer.byteLength(source)};
}
module.exports=pack;
if (require.main===module) {
  const args=process.argv.slice(2);
  const root=path.resolve(args.find(v=>v!=='--check') || path.join(__dirname,'..'));
  console.log(JSON.stringify(pack(root,args.includes('--check'))));
}
