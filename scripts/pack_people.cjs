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
  const entry='js/people_encyclopedia.js';
  update(entry,read(entry).replace(/(people_[a-z_]+\.js)\?v=[\w-]+/g,
    (_,name)=>name+'?v='+stamp('js/'+name)));
  const html = read('index.html').replace(/((?:data\/people\/reader\/index\.json|js\/people_[a-z_]+\.js|css\/people\.css)\?v=)[\w-]+/g,
    (_,start)=>start+stamp(start.split('?')[0]));
  if (!html.includes(folder+'/index.json?v='+stamp(folder+'/index.json'))) throw Error('Missing directory preload');
  update('index.html',html);
  return {panel:Buffer.byteLength(index), records:used.size, parts:shards.size, largest:Math.max(...sizes),
    works:Buffer.byteLength(JSON.stringify(works)), search:Buffer.byteLength(JSON.stringify(search)), full:Buffer.byteLength(source)};
}
module.exports=pack;
if (require.main===module) {
  const args=process.argv.slice(2);
  const root=path.resolve(args.find(v=>v!=='--check') || path.join(__dirname,'..'));
  console.log(JSON.stringify(pack(root,args.includes('--check'))));
}
