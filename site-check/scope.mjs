export const revision='wk-read-all';
export const origin='https://www.thewklyn.com';
const required=['/','/inquiry','/space','/schedule','/POPUP-ITEMS','/interview','/trend','/popup-portfolio','/ai-popup-search','/seongsu-popup-rental','/report'];
export function work(pages,part,mode,state={}){
  if(!Number.isInteger(part)||part<0||part>23||!['sample','full','daily'].includes(mode))throw Error('Invalid batch');
  const todo=[];
  const sample=['/','/space','/inquiry','/schedule'];
  for(const {url,updated} of pages){
    const u=new URL(url),name=u.pathname.replace(/\/$/,'')||'/';
    if(u.origin!==origin||u.username||u.password||(!required.includes(name) && !['/58','/main','/39','/57'].includes(name) && !/^\/shop_view\/\d+$/.test(name))||!/^[a-zA-Z0-9/?=&_-]*$/.test(u.pathname+u.search))throw Error('Unexpected URL');
    const main=!u.search;
    const route=u.searchParams.has('idx')?'post':u.searchParams.has('post')?'translation':main?'main':'collection';
    todo.push({url,updated,route,pc:false});
  }
  if(mode==='sample'){
    const subset=todo.filter(r=>sample.includes(r.url.slice(origin.length)));
    for(const kind of ['post','translation']){
      const candidate=todo.filter(r=>r.route===kind).sort((a,b)=>b.updated.localeCompare(a.updated))[0];
      if(candidate)subset.push(candidate);
    }
    return [...subset,...subset.filter(r=>r.route==='main'&&r.url===origin+'/inquiry').map(r=>({...r,pc:true}))];
  }
  const main=todo.filter(r=>r.route==='main');
  const nonmain=todo.filter(r=>r.route!=='main').sort((a,b)=>b.updated.localeCompare(a.updated));
  const batch=nonmain.filter((row,index)=>index%24===part);
  // Match by exact URL to avoid declaring a new page tested after index shifts.
  const complete=r=>mode==='daily'&&r.updated&&state[r.url]?.updated===r.updated&&state[r.url]?.passed&&state[r.url]?.revision===revision;
  const pending=batch.filter(r=>!complete(r));
  const skipped=batch.filter(complete).map(r=>({...r,skip:true}));
  const pc=main.filter(r=>required.includes(r.url.slice(origin.length))).map(r=>({...r,pc:true}));
  return [...(part===0?[...main,...pc]:[]),...pending,...skipped];
}
export function classify(row,view) {
  const errors=[],review=[];
  if(view.status!==200){
    errors.push('HTTP');
    if(view.status===403||view.status===429)errors.push('access');
    if(!view.status&&view.exception)errors.push('navigation');
    return {errors,review};
  }
  if(view.deniedResource||view.traffic?.denied){
    errors.push('access-denied');
    if(view.text==null)return {errors,review};
  }
  if(view.exception)errors.push('navigation');
  if(view.gated)errors.push('access');
  if(view.loader||view.text<80)errors.push('empty');
  if(view.script)errors.push('js');
  if(view.breakage)errors.push('broken-image');
  if(view.overflow>2)errors.push('overflow');
  if(row.route==='post'&&!view.article)errors.push('article');
  if(row.route==='translation'&&!view.translation)errors.push('language');
  if(view.status===200&&!view.exception&&!view.gated){
    if(!view.patch)errors.push('mobile-release');
    if(row.pc&&(view.selects||view.toggles||view.compact))errors.push('desktop-controls');
  }
  if(view.failedChecks)errors.push('interaction');
  if(view.long)review.push('long');
  if(view.clip)review.push('clipping');
  if(view.tiny)review.push('touch');
  if(row.url===origin+'/'&&view.footerTiny)review.push('footer-touch');
  if(view.overlap)review.push('overlap');
  if(view.missing)review.push('resource');
  return {errors,review};
}
