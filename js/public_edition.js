/* Jiangshan People edition, modified 2026-11-29; upstream credits and licenses: NOTICE. */
document.addEventListener('DOMContentLoaded',()=>{
 const note=document.createElement('p');note.className='people-note public-edition-note';
 note.innerHTML='公开阅读版：人物、年号、诗作与政权版图。郡州府细边界因数据授权未公开。 <a href="PUBLIC_ABOUT.html" target="_blank" rel="noopener">版本与来源说明</a>';
 const timer=setInterval(()=>{const pane=document.querySelector('#people-pane');if(pane){const update=()=>{const target=pane.querySelector('.people-foot');if(target&&!target.querySelector('a')&&!pane.querySelector('.public-edition-note'))target.before(note.cloneNode(true))};update();new MutationObserver(update).observe(pane,{childList:true});clearInterval(timer)}},300);
 setTimeout(()=>clearInterval(timer),15000);
});