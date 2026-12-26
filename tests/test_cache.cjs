// Exercise the exported worker's event handlers without network access.
// A second site on the same origin must never lose or serve a cached file.
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scope = 'https://example.org/jiangshan-people/';
const owner = 'jiangshan-people:edition-1:/jiangshan-people/';
const version = '1212121212121212';
const current = owner + '@' + version;
const data = 'data/people/reader/guide.json?v=1122334455';
const pic = 'assets/people-previews/1234567890abcdef1234.webp';
const digest = body=>crypto.createHash('sha256').update(body).digest('hex');
const assets = {[data]:digest('directory'), [pic]:digest('picture')};
const worker = fs.readFileSync(path.join(__dirname,'../scripts/reader-worker.js'),'utf8')
  .replace('/* PUBLIC_FILES */ {}',JSON.stringify(assets))
  .replace("/* EDITION */ ''",JSON.stringify(version));
function response(url, body, extra={}) {
  return {url,body,status:200,type:'basic',redirected:false,
    clone(){return response(url,body,extra);},arrayBuffer:async()=>new TextEncoder().encode(body),...extra};
}
function request(url, extra={}) {
  return {url,method:'GET',headers:new Headers(),...extra};
}
function site() {
  const events={}, buckets=new Map(), fetches=[];
  const caches = {
    keys: async()=>[...buckets.keys()],
    delete: async key=>buckets.delete(key),
    async open(key) {
      if (!buckets.has(key)) {
        const entries=new Map();
        buckets.set(key,{
          keys:async()=>[...entries.keys()].map(url=>request(url)),
          match:async req=>entries.get(req.url||req),
          put:async(req,res)=>entries.set(req.url||req,res)
        });
      }
      return buckets.get(key);
    }
  };
  let reply = url=>response(url,url===scope+pic?'picture':'directory');
  const fetch=async(req,opts)=>{
    const url=req.url||req;
    fetches.push({url,opts});
    return reply(url);
  };
  const self={location:new URL('reader-worker.js',scope),addEventListener:(type,fn)=>{events[type]=fn;}};
  vm.runInNewContext(worker,{URL,crypto:crypto.webcrypto,caches,fetch,self});
  async function emit(type,props={}) {
    const pending=[];
    let answer;
    events[type]({...props,waitUntil:p=>pending.push(p),respondWith:p=>{answer=p;}});
    await Promise.all(pending);
    return answer;
  }
  const get=(url,extra)=>emit('fetch',{request:request(url,extra)});
  const seed=(url,urls)=>emit('message',{source:{url},data:{kind:'reader-start',urls}});
  return {caches,fetches,emit,get,seed,respond:fn=>{reply=fn;}};
}
// The atlas can arrive after both the directory and an early biography.
// Exercise the generated bootstrap with a manual timer so this also runs in CI.
async function initialFiles(search, stallAt=0) {
  const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
  const source=html.match(/<script id="reader-captions">([\s\S]*?)<\/script>/)[1];
  const timers=new Set(), signals=[], win={}, idleTimers=[];
  const files=html.match(/<script type="application\/json" id="reader-files">([\s\S]*?)<\/script>/)[1];
  const document={baseURI:scope,getElementById:id=>id==='reader-files'?{textContent:files}:{content:data}};
  function schedule(fn,ms) {
    assert.ok([30000,120000].includes(ms));
    const entry={fn,ms};
    if (ms===30000) idleTimers.push(entry);
    timers.add(entry);
    return entry;
  }
  async function fetch(url,{signal}) {
    signals.push(signal);
    if (stallAt) return new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
    });
    // Simulate an HTTP chunk boundary in the middle of a Chinese character.
    const bytes=new TextEncoder().encode(JSON.stringify({url,title:'兰亭集序'}));
    const cut=bytes.findIndex(byte=>byte>127)+1;
    return new Response(new ReadableStream({start(stream) {
      stream.enqueue(bytes.slice(0,cut));
      stream.enqueue(bytes.slice(cut));
      stream.close();
    }}));
  }
  vm.runInNewContext(source,{document,window:win,location:{search},URL,URLSearchParams,fetch,
    AbortController,TextDecoder,setTimeout:schedule,clearTimeout:id=>timers.delete(id)});
  const pending=[...win.JiangshanFirstPage];
  // The directory, and either one biography or the names and captions of the opening year.
  const count=search ? 2 : 3;
  assert.equal(pending.length,count);
  assert.equal(signals.length,count);
  const names=pending.map(([url])=>url.slice(scope.length).split('?')[0].split('/').pop());
  assert.ok(names.includes('guide.json'));
  if (!search) assert.ok(names.includes('labels-00.json') && names.includes('names-00.json'));
  else assert.match(names[0],/^[a-f0-9]{2}\.json$/);
  // Before the reader asks for these promises, only the absolute cap is active.
  assert.equal(timers.size,count);
  assert.equal(idleTimers.length,0);
  if (stallAt!==120000) {
    for (const [,entry] of pending) {
      assert.equal(entry.take(),entry.ready);
      assert.equal(entry.take(),entry.ready);
    }
    assert.equal(idleTimers.length,count);
  }
  if (stallAt) {
    assert.equal(timers.size,stallAt===120000 ? count : count*2);
    for (const {fn,ms} of timers) if (ms===stallAt) fn();
    for (const [,entry] of pending) await assert.rejects(entry.ready,{name:'AbortError'});
    assert.ok(signals.every(signal=>signal.aborted));
  } else {
    for (const [url,entry] of pending) {
      const result=await entry.ready;
      assert.equal(result.url,url);
      assert.equal(result.title,'兰亭集序');
    }
    assert.equal(idleTimers.length,count*3); // one initial timer each, two resets
    assert.ok(signals.every(signal=>!signal.aborted));
  }
  for (const [,entry] of pending) assert.equal(entry.take(),entry.ready);
  assert.equal(timers.size,0);
}
async function test() {
  await initialFiles('');
  await initialFiles('?year=1233&bio=bai_pu&chapter=2&source=1');
  await initialFiles('',30000);
  await initialFiles('',120000);
  const {caches,fetches,emit,get,seed,respond}=site();
  const prior=owner+'@abcdef1212345678';
  const other='jiangshan-people:edition-1:/other/@abcdef1212345678';
  const foreign=[other,owner+'@unrelated','another-app'];
  for (const key of foreign) await caches.open(key);
  await (await caches.open(owner)).put(scope+'old',response(scope+'old','v0'));
  const old=await caches.open(prior);
  const file=scope+data, preview=scope+pic;
  await old.put(file,response(file,'directory'));
  await old.put(preview,response(preview,'damaged'));
  await old.put(scope+'old',response(scope+'old','obsolete'));
  await emit('activate');
  assert.deepEqual((await caches.keys()).sort(),[...foreign,current].sort());
  const bucket=await caches.open(current);
  assert.deepEqual((await bucket.keys()).map(r=>r.url),[file]);
  assert.equal((await get(file)).body,'directory');
  for (const url of [scope,scope+'?year=217',scope+'api/people',file+'&extra=1',
    scope+'assets/historical-people/painting.jpg',scope+'data/people/reader/search.json',
    'https://example.org/other/'+data]) assert.equal(await get(url),undefined);
  for (const extra of [{method:'POST'},{mode:'navigate'},{headers:new Headers({Range:'bytes=0-1'})},
    {cache:'no-store'},{cache:'reload'},{cache:'no-cache'}]) assert.equal(await get(file,extra),undefined);
  await seed('https://example.org/other/',[preview]);
  assert.equal(fetches.length,0);
  for (const extra of [{status:503},{redirected:true},{type:'opaque'},{url:scope+'elsewhere'}]) {
    respond(url=>response(url,'picture',extra));
    await get(preview);
    assert.equal(await bucket.match(preview),undefined);
  }
  respond(url=>response(url,'bad bytes'));
  await get(preview);
  assert.equal(await bucket.match(preview),undefined);
  respond(url=>response(url,'picture'));
  fetches.length=0;
  await seed(scope+'?year=217',[file,scope+'no',preview,preview]);
  assert.equal(fetches.length,1);
  assert.equal(fetches[0].opts.cache,'only-if-cached');
  assert.equal(fetches[0].opts.mode,'same-origin');
  assert.equal((await get(preview)).body,'picture');
  assert.equal(fetches.length,1);
  const clean=site();
  await clean.get(file);
  await clean.get(file);
  assert.equal(clean.fetches.length,1);
  const restricted=site();
  restricted.caches.open=async()=>{throw Error('storage unavailable');};
  assert.equal((await restricted.get(file)).body,'directory');
  console.log('Reader cache checks passed');
}
test().catch(error=>{console.error(error);process.exitCode=1;});
