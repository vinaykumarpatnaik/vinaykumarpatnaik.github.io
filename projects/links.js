// Keeps the address on the section being read, so a reload, a bookmark or a shared link opens the same place.
// Every section is a path, such as /projects/ on the home page or /projects/price-upload/how/ on a project page.
// Reading only replaces the address and never adds a Back step. A link that was just followed is left alone.
{
  const parts=[...document.querySelectorAll('main section[id], footer[id]')], end=document.querySelector('footer');
  const base=new URL(document.querySelector('link[rel="canonical"]').href).pathname, home=base==='/';
  // Each heading's link says which path opens it. A card that has a page of its own links there instead, so it is left out.
  const places=new Map([...document.querySelectorAll('.here:not(.away)')].map(a=>[a.pathname,{part:a.closest('[id]'),name:a.getAttribute('aria-label').slice(8)}]));
  const first=places.get(location.pathname), plain=home?document.querySelector('meta[property="og:title"]').content:document.title.slice(first?first.name.length+2:0);
  const onLine=new Set();   // sections crossing a line about a third of the way down the screen
  let reading='', named=null, seen=false, atEnd=false, landing=true, pause=0, limit=0, opened=null, still=0;

  const partAt=path=>places.get(path)?.part;
  let older=null;   // what an address from before, with # in it, asked for
  const target=()=>older??partAt(location.pathname);
  const entitle=()=>{ const place=places.get(location.pathname); document.title=!place?plain:home?place.name+' — Vinay Kumar Patnaik':place.name+', '+plain; };
  const replace=to=>{ if(location.pathname+location.hash!==to) history.replaceState(history.state,'',to); entitle(); };
  const write=id=>{ older=null; replace(base+(id?id+'/':'')); };

  const now=()=>atEnd?parts.at(-1).id:parts.findLast(p=>onLine.has(p))?.id??(parts[0].getBoundingClientRect().top>0?'':reading);
  const follow=()=>{ if(landing) return; const id=now(); if(id!==reading){ reading=id; write(id); } };
  const soon=()=>{ clearTimeout(pause); pause=setTimeout(follow,150); };

  // A followed link keeps its address until its target has been reached, and then for as long as it is on screen.
  const view=new IntersectionObserver(list=>{
    for(const e of list){ if(e.target===end) atEnd=e.intersectionRatio>.98; if(e.target===named) seen=e.isIntersecting; }
    if(!landing&&named&&!seen){ named=null; reading=now(); write(reading); }
    soon();
  },{threshold:[0,.99]});
  const line=new IntersectionObserver(list=>{ for(const e of list) e.isIntersecting?onLine.add(e.target):onLine.delete(e.target); soon(); },{rootMargin:'-35% 0px -64% 0px'});
  const settle=late=>{
    if(!landing||(!late&&named&&!seen)) return;
    landing=false; reading=now(); if(named&&!seen){ named=null; write(reading); }
  };
  const land=()=>{
    if(named&&named!==end) view.unobserve(named);
    landing=true; seen=false; named=target()??null; opened=named;
    clearTimeout(still); still=setTimeout(()=>{ opened=null; },5000);
    if(named===end) view.unobserve(end);
    if(named) view.observe(named);
    clearTimeout(limit); limit=setTimeout(settle,1500,true);
  };

  // Some demos grow while they start. For a few seconds the section that was asked for stays in place, unless the person moves the page.
  for(const type of ['wheel','touchmove','keydown','pointerdown']) addEventListener(type,()=>{ opened=null; },{passive:true});
  const hold=()=>{
    if(!opened) return;
    const {top,bottom}=opened.getBoundingClientRect();
    if(bottom<0||top>innerHeight*.35) opened.scrollIntoView({behavior:'instant'});
  };

  // An address from before, such as /#projects or /projects/price-upload/#how, becomes the path of that section.
  const tidy=()=>{
    older=location.hash?document.getElementById(location.hash.slice(1)):null;
    for(let el=older;older&&el;el=el.parentElement){ const path=[...places].find(([,p])=>p.part===el)?.[0]; if(path){ replace(path); break; } }
    if(older&&location.hash) replace(base);
    entitle();
  };
  const open=behavior=>{ const el=target(); el?el.scrollIntoView({behavior}):scrollTo({top:0,behavior}); };
  tidy();
  // The browser puts a reloaded page or a Back step where it was. Anything else opens at the section in the address.
  if(performance.getEntriesByType('navigation')[0]?.type==='navigate'&&target()){
    open('instant');
    addEventListener('load',()=>{ if(opened) open('instant'); },{once:true});
  }
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href]');
    if(!a||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||a.origin!==location.origin||a.download||(a.pathname!==base&&!partAt(a.pathname))) return;
    e.preventDefault(); older=null;
    if(a.pathname!==location.pathname||location.hash) history.pushState(null,'',a.pathname);
    entitle(); land(); open(matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth');
    const el=target(), heading=el&&(el.querySelector('h2')??el.querySelector('h3'));   // keyboard and screen reader go on from there
    if(heading){ heading.tabIndex=-1; heading.focus({preventScroll:true}); }
  });
  addEventListener('popstate',()=>{ tidy(); land(); });

  if(end) view.observe(end);
  parts.forEach(p=>line.observe(p));
  new ResizeObserver(hold).observe(document.body);
  addEventListener('scrollend',()=>settle(false));
  land();
}
