// Keeps the address on the section being read, so a reload, a bookmark or a shared link opens the same place.
// On the home page a section is a path, such as /projects/. Inside a project page it is #how.
// Reading only replaces the address and never adds a Back step. A link that was just followed is left alone.
{
  const parts=[...document.querySelectorAll('main section[id], footer[id]')], end=document.querySelector('footer');
  const home=!!document.getElementById('top'), homeTitle=document.querySelector('meta[property="og:title"]')?.content;
  const onLine=new Set();   // sections crossing a line about a third of the way down the screen
  let reading='', named=null, seen=false, atEnd=false, landing=true, pause=0, limit=0, opened=null, still=0;

  const partAt=path=>home?parts.find(p=>path===`/${p.id}/`):undefined;
  const target=()=>document.getElementById(location.hash.slice(1))??partAt(location.pathname);
  const headingOf=part=>part.querySelector('h2');
  const entitle=()=>{ if(!home) return; const part=partAt(location.pathname); document.title=part?part.querySelector('.here').getAttribute('aria-label').slice(8)+' — Vinay Kumar Patnaik':homeTitle; };
  const replace=to=>{ if(location.pathname+location.hash!==to) history.replaceState(history.state,'',to); entitle(); };
  const write=id=>replace(home?(id?`/${id}/`:'/'):location.pathname+(id?'#'+id:''));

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

  if(home){
    // An older address, such as /#projects, becomes the section's path. A project inside a section keeps its name after it.
    const tidy=()=>{
      const el=location.hash&&document.getElementById(location.hash.slice(1)), part=el&&parts.find(p=>p.contains(el));
      if(part) replace(`/${part.id}/`+(el===part||el===headingOf(part)?'':'#'+el.id)); else if(el) replace('/');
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
      if(!a||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||a.origin!==location.origin||a.download||(a.pathname!=='/'&&!partAt(a.pathname))) return;
      e.preventDefault();
      if(a.pathname+a.hash!==location.pathname+location.hash) history.pushState(null,'',a.pathname+a.hash);
      entitle(); land(); open(matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth');
      const el=target(), heading=el&&(el.querySelector('h2')??el.querySelector('h3'));   // keyboard and screen reader go on from there
      if(heading){ heading.tabIndex=-1; heading.focus({preventScroll:true}); }
    });
    addEventListener('popstate',()=>{ tidy(); land(); });
  } else addEventListener('hashchange',land);

  if(end) view.observe(end);
  parts.forEach(p=>line.observe(p));
  new ResizeObserver(hold).observe(document.body);
  addEventListener('scrollend',()=>settle(false));
  land();
}
