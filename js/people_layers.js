/* Jiangshan People edition, 2026-12-26; upstream credits and licenses: NOTICE. */
// The back button of a phone closes what the reader opened last: a biography, the record of the
// year, a search, a dialog. Each has one history entry, so the site is left only from the view
// it was entered on. Buttons on the page close the same layers and take their entries away.
//
// shown() names the open layers, lowest first. Two names never mean the same layer.
// close(name) does what the page's own button does, reopen(params) follows an address,
// written() brings the address up to date once the entry it belongs to is the current one.
export function installLayers({shown, close, reopen, written}) {
  const depthOf = state => state?.layer || 0;
  const kind = name => name?.split(':')[0];
  // These have no address of their own. After a reload their entries are stepped over.
  const addressed = name => !name || ['article','record','readings'].includes(kind(name));
  let stack = shown();
  let at = depthOf(history.state);
  // Layers under the first entry of this page. Below zero: entries from before a reload.
  let base = stack.length - at;
  let goal = null, timer, busy = false, queued = false, touched = false;

  function refresh() {
    const open = shown(), kept = stack.filter(name => open.includes(name));
    if (base > 0) base = stack.slice(0,base).filter(name => open.includes(name)).length;
    stack = [...kept, ...open.filter(name => !kept.includes(name))];
    if (!stack.length && base < 0) base = 0;
  }
  function travel(to) {
    goal = to;
    clearTimeout(timer);
    // Some embedded browsers never report the arrival.
    timer = setTimeout(() => arrive(depthOf(history.state)),2000);
    history.go(to - at);
  }
  function arrive(to) {
    clearTimeout(timer);
    goal = null;
    at = to;
    if (match()) written();
  }
  const mark = () => {
    const top = stack.at(-1), state = {layer:at};
    if (at && !addressed(top)) state.only = kind(top);
    return state;
  };
  // Browsers limit how often this may be called, some with an error.
  function record(how) {
    try { history[how](mark(),'',location.href); } catch {}
  }
  // True when the current entry is the one for what is on the screen.
  function match() {
    if (goal !== null || busy) return false;
    refresh();
    // What an address opened by itself, however late, belongs to the entry it came with.
    if (!touched) base = stack.length - at;
    const want = stack.length - base;
    if (at > want) { travel(want); return false; }
    while (at < want) {
      ++at;
      record('pushState');
      if (depthOf(history.state) === at) continue;
      // Refused. The layer opens all the same, without an entry.
      at = depthOf(history.state);
      base = stack.length - at;
      break;
    }
    if (at && history.state?.only !== mark().only) record('replaceState');
    return true;
  }
  // After the handler that is running, when it has finished opening and closing.
  function keep() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; match(); });
  }
  const touch = () => { touched = true; };
  for (const type of ['pointerdown','keydown','click']) addEventListener(type,touch,{capture:true,once:true});
  addEventListener('popstate', e => {
    const to = depthOf(e.state);
    if (goal === to) return arrive(to);
    clearTimeout(timer);
    goal = null;
    const from = at;
    at = to;
    touched = busy = true;
    let skip;
    try {
      refresh();
      while (stack.length - base > to) {
        const top = stack.at(-1);
        close(top);
        refresh();
        if (stack.includes(top)) break;
      }
      skip = e.state?.only && !stack.some(name => kind(name) === e.state.only);
      if (!skip && (base < 0 || stack.length - base !== to)) {
        reopen(new URLSearchParams(location.search));
        refresh();
      }
    } finally { busy = false; }
    if (skip) {
      // Going forward stays where it was. Going back takes one more step.
      const next = to > from ? from : to - 1;
      base = stack.length - next;
      return travel(next);
    }
    base = stack.length - to;
    if (match()) written();
  });
  // Reloaded on an entry that cannot be opened again.
  const only = history.state?.only;
  if (only && !stack.some(name => kind(name) === only)) {
    base = stack.length - (at-1);
    travel(at-1);
  }
  return {match, keep};
}
