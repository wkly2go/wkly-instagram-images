import {origin} from './scope.mjs';

// Collect only public asset paths, response codes and stack coordinates.
// Never copy exception strings, request bodies, cookies or query parameters.
export function asset(raw) {
 try {
  const u=new URL(raw);
  if(u.protocol!=='https:')return 'other';
  const path=u.pathname;
  if(u.hostname==='qtfxdqvrqtwuswjriosj.supabase.co'&&path==='/functions/v1/wkly-static'){
   const module=u.searchParams.get('n')||'';
   return /^[a-z0-9-]{1,60}$/.test(module)?'wkly-static/'+module:'wkly-static';
  }
  if(u.origin===origin||u.hostname==='vendor-cdn.imweb.me'||u.hostname==='cdn.imweb.me'){
   if(/^\/(?:js|css|upload|thumbnail|froala_311|minify_css)\/[A-Za-z0-9_./-]{1,156}$/.test(path))return u.hostname+path;
   return u.hostname;
  }
  return 'external';
 } catch {return 'unknown'}
}

export function exceptionDetails(error) {
 const type=['Error','TypeError','ReferenceError','RangeError','SyntaxError','URIError'].includes(error.name)?error.name:'Other';
 const frame=String(error.stack||'').split('\n').slice(1).join('\n').match(/(https:\/\/[^\s)]+?):(\d+):(\d+)\)?(?:\s|$)/);
 return frame?{type,source:asset(frame[1]),line:Number(frame[2]),column:Number(frame[3])}:{type};
}

export function recordFailures(page,result){
 const exceptions=result.exceptions=[],resources=result.resources=[];
 page.on('pageerror',err=>{
  result.script++;
  if(exceptions.length<5)exceptions.push(exceptionDetails(err));
 });
 page.on('response',r=>{
  const status=r.status();
  if(status<400)return;
  const sameSite=r.url().startsWith(origin+'/');
  if(sameSite&&(status===403||status===429))result.deniedResource=true;
  if(sameSite&&status===429)result.limit=true;
  result.missing++;
  if(resources.length<8)resources.push({status,kind:r.request().resourceType(),source:asset(r.url())});
 });
}
