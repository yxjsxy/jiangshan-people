#!/usr/bin/env node
/* The back button closes what was opened last and leaves the site only from the first view. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.resolve(__dirname,'../js/people_layers.js'),'utf8').replace(/^export /gm,'');
const settle=()=>new Promise(done=>setTimeout(done,2));

// A tab: entries of this page above one of another site.
function tab(entries=[{state:null,url:'/?year=1082'}],index=entries.length-1) {
  const self={entries,index,left:false,events:{}};
  const location={get href(){return self.entries[self.index].url;},
    get search(){return self.entries[self.index].url.replace(/^[^?]*/,'');}};
  const history={
    get state(){return self.entries[self.index].state;},
    pushState(state,_,url){if (self.refuse) throw Error('SecurityError'); self.entries.splice(++self.index,Infinity,{state,url});},
    replaceState(state,_,url){self.entries[self.index]={state,url};},
    go(n){setTimeout(()=>self.press(n),0);},
  };
  self.press=n=>{
    if (self.index+n<0) {self.left=true;return;}
    if (!self.entries[self.index+n]) return;
    self.index+=n;
    self.events.popstate({state:history.state});
  };
  // The page: names of the open layers, lowest first, and the year of the list.
  self.open=(names=[])=>{
    self.page=names;
    const layers=new Function('history','location','addEventListener','setTimeout','clearTimeout','queueMicrotask',
      source+';return installLayers')(history,location,(type,fn)=>{self.events[type]=fn;},
      (fn,ms)=>setTimeout(fn,ms).unref(),clearTimeout,queueMicrotask)({
        shown:()=>[...self.page],
        close:name=>{assert.equal(name,self.page.at(-1));self.page.pop();},
        reopen:params=>{self.page=params.has('bio') ? ['article:0:'+params.get('bio')] : [];},
        written:()=>self.write(),
      });
    self.layers=layers;
    return self;
  };
  self.write=()=>{
    if (!self.layers.match()) return;
    const bio=self.page.filter(n=>n.startsWith('article')).at(-1)?.split(':')[2];
    history.replaceState(history.state,'','/?year=1082'+(bio ? '&bio='+bio : ''));
  };
  self.show=async(...names)=>{self.events.pointerdown?.();self.page=names;self.layers.keep();await settle();self.write();await settle();};
  self.back=async()=>{self.press(-1);await settle();await settle();};
  self.forward=async()=>{self.press(1);await settle();await settle();};
  return self;
}

(async()=>{
  // List, one life, a relation of that life, and back again step by step.
  let t=tab().open();
  await t.show('article:0:sushi');
  await t.show('article:0:sushi','article:1:hanyu');
  assert.deepEqual(t.entries.map(e=>e.url),['/?year=1082','/?year=1082&bio=sushi','/?year=1082&bio=hanyu']);
  await t.back(); assert.deepEqual(t.page,['article:0:sushi']);
  await t.back(); assert.deepEqual(t.page,[]); assert.equal(t.left,false);
  await t.forward(); assert.deepEqual(t.page,['article:0:sushi']);
  await t.back(); await t.back(); assert.equal(t.left,true);

  // The page's own button takes the entries away. The next press leaves.
  t=tab().open();
  await t.show('article:0:sushi'); await t.show('article:0:sushi','article:1:hanyu');
  await t.show();
  assert.equal(t.index,0); assert.equal(t.entries[0].url,'/?year=1082');
  assert.equal(t.entries[2].url,'/?year=1082&bio=hanyu');
  await t.back(); assert.equal(t.left,true);

  // Two presses in a row, and two entries at once.
  t=tab().open();
  await t.show('search'); await t.show('search','article:0:libai');
  t.press(-1); t.press(-1); await settle(); await settle();
  assert.deepEqual([t.page,t.index,t.left],[[],0,false]);
  t=tab().open();
  await t.show('record'); await t.show('record','article:0:libai');
  t.press(-2); await settle(); assert.deepEqual([t.page,t.index],[[],0]);

  // What was opened last closes first, whichever kind it is.
  t=tab().open();
  await t.show('card'); await t.show('card','article:0:libai'); await t.show('card','article:0:libai','dialog');
  await t.back(); assert.deepEqual(t.page,['card','article:0:libai']);
  await t.back(); assert.deepEqual(t.page,['card']);
  await t.back(); assert.deepEqual(t.page,[]);
  // A dialog or search has no address: forward stays on the list.
  await t.forward(); assert.deepEqual([t.page,t.index],[[],0]);

  // An address that opens a life by itself. Its own layer is not another entry.
  t=tab([{state:null,url:'/?bio=libai'}]).open(['article:0:libai']);
  await t.show('article:0:libai','article:1:dufu'); assert.equal(t.index,1);
  await t.back(); assert.deepEqual(t.page,['article:0:libai']);
  await t.show(); await t.show('article:0:dufu'); assert.equal(t.index,1);
  await t.back(); assert.deepEqual(t.page,[]);
  // One that opens a card late, before any touch, does not add an entry either.
  t=tab().open(); t.page=['card']; t.layers.keep(); await settle(); assert.equal(t.entries.length,1);

  // A browser that refuses another entry must not stop the page.
  t=tab().open(); t.refuse=true;
  await t.show('article:0:sushi'); assert.deepEqual([t.page,t.entries.length],[['article:0:sushi'],1]);
  t.refuse=false;
  await t.show('article:0:sushi','article:1:hanyu'); assert.equal(t.index,1);
  await t.back(); await t.show(); assert.deepEqual([t.page,t.index],[[],0]);

  // Reloaded on the third entry: the earlier ones are followed by address.
  const old=()=>[{state:null,url:'/?year=1082'},{state:{layer:1},url:'/?year=1082&bio=sushi'},{state:{layer:2},url:'/?year=1082&bio=hanyu'}];
  t=tab(old()).open(['article:0:hanyu']);
  await t.back(); assert.deepEqual([t.page,t.index],[['article:0:sushi'],1]);
  await t.back(); assert.deepEqual([t.page,t.index,t.left],[[],0,false]);
  t=tab(old()).open(['article:0:hanyu']);
  await t.show(); assert.equal(t.index,0);
  // Reloaded with a dialog open: it is gone, and so is its entry.
  t=tab([...old().slice(0,2),{state:{layer:2,only:'dialog'},url:'/?year=1082&bio=sushi'}]).open(['article:0:sushi']);
  await settle(); await settle(); assert.equal(t.index,1);
  await t.back(); assert.deepEqual([t.page,t.index,t.left],[[],0,false]);
  console.log('back button: ok');
})().catch(error=>{console.error(error);process.exit(1);});
