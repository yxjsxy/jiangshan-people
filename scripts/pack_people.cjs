// Rebuild the small timeline, on-demand search and bounded biography downloads.
// Uses only Node built-ins. Run against the already filtered catalog on export.
'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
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
  const guideText=JSON.stringify(guide)+'\n';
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
  const personal = Object.fromEntries([...shards].map(([part,rows]) =>
    [part,[revisions[part],...rows.map(p=>p.id)]]));
  const preloads = '  <script id="reader-captions">\n'+
    '    (function () {\n'+
    '      // Consume the very same response on WebKit and Chromium.\n'+
    '      const pool = window.JiangshanFirstPage = new Map();\n'+
    '      function start(file) {\n'+
    '        const url = new URL(file, document.baseURI).href;\n'+
    '        const controller = new AbortController();\n'+
    '        const timer = setTimeout(()=>controller.abort(), 30000);\n'+
    '        const response = fetch(url, {signal:controller.signal,priority:"high"});\n'+
    '        response.catch(()=>{});\n'+
    '        pool.set(url, {controller,timer,response});\n'+
    '      }\n'+
    '      start(document.getElementById("people-directory").content);\n'+
    '      const args = new URLSearchParams(location.search);\n'+
    '      if (args.has("bio")) {\n'+
    '        const id = args.get("bio"), parts = '+JSON.stringify(personal)+';\n'+
    '        for (const part in parts) if (parts[part].includes(id,1)) {\n'+
    '          start("data/people/reader/"+part+".json?v="+parts[part][0]); break;\n'+
    '        }\n'+
    '        return;\n'+
    '      }\n'+
    '      if (args.get("read")==="1") start("data/people/reader/notes.json?v='+guide.notes+'");\n'+
    '      const year = Number(args.get("year") || -1600);\n'+
    '      if (!Number.isInteger(year) || !year || args.has("period") || args.has("place") || args.has("event") || args.has("person") || args.has("trace")) return;\n'+
    '      const bands = '+JSON.stringify([...periods].reverse())+';\n'+
    '      const versions = '+JSON.stringify(Object.values(volumes))+';\n'+
    '      const band = bands.find(([start])=>year >= start);\n'+
    '      for (const i of band?.[1] || []) {\n'+
    '        start("data/people/reader/labels-" + String(i).padStart(2,"0") + ".json?v=" + versions[i]);\n'+
    '      }\n'+
    '    })();\n'+
    '  </script>\n';

  const entry='js/people_encyclopedia.js';
  update(entry,read(entry).replace(/(people_[a-z_]+\.js)\?v=[\w-]+/g,
    (_,name)=>name+'?v='+stamp('js/'+name)));
  const html = read('index.html')
    .replace(/  <script id="reader-captions">[\s\S]*?<\/script>\n/, '')
    .replace('  <script async type="module" src="js/people_encyclopedia',preloads+'  <script async type="module" src="js/people_encyclopedia')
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
