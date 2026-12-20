import {records} from '../../src/planner/records'
import {newest,processed,type Processed} from '../../src/planner/watch'

// This endpoint is read-only. Do not accept URLs, cookies, tokens, or page numbers.
const source='https://www.thewklyn.com/POPUP-ITEMS/?'
const snapshot='https://raw.githubusercontent.com/wkly2go/wkly-instagram-images/wkly-popup-demo/erp/src/planner/popup-updates.json'
const baseline=new Set(records.map(r=>r[0]))
const safe={'X-Robots-Tag':'noindex, noarchive','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}
const pending=new Map<string,Promise<string>>()
async function feed(mode:string){
 const controller=new AbortController()
 const clock=setTimeout(()=>controller.abort(),22000)
 const get=async(url:string)=>{
   const result=await fetch(url,{redirect:'manual',signal:controller.signal}).catch(()=>{throw Error('network')})
   if(!result.ok)throw Error('remote-'+result.status)
   if(Number(result.headers.get('content-length'))>8000000)throw Error('size')
   return result
 }
 try{
 if(mode==='models'){
   const data=await (await get(snapshot)).json() as {version:number;items:Processed[]}
   if(data.version!==1||!Array.isArray(data.items)||!data.items.every(processed))throw Error('data')
   return JSON.stringify(data)
 }
 const result=await newest(baseline,async query=>{
   if(!/^(?:page=[1-8]|bmode=view&idx=\d{4,12})$/.test(query))throw Error('scope')
   const html=await (await get(source+query)).text()
   if(!query.startsWith('page='))return html
   const a=html.indexOf("class='list-style-card "),b=html.indexOf('<ul class="pagination">',a)
   return a>=0&&b>a?html.slice(a,html.indexOf('</ul>',b)+5):html
 })
 return JSON.stringify({...result,checked:Date.now(),version:1})
 }finally{clearTimeout(clock)}
}
export async function onRequest({request,waitUntil}:{request:Request;waitUntil:(p:Promise<unknown>)=>void}){
 const url=new URL(request.url)
 if(request.method!=='GET'||!['','?models=1'].includes(url.search))return new Response(null,{status:404,headers:safe})
 const mode=url.search?'models':'board'
 const key=new Request(url.origin+'/api/popup-feed?key=v1-'+mode)
 const cache=(globalThis.caches as unknown as {default?:Cache}|undefined)?.default
 try{
   const hit=await cache?.match(key).catch(()=>undefined)
   if(hit)return new Response(hit.body,{headers:{...safe,'Content-Type':'application/json'}})
   let work=pending.get(mode)
   if(!work){
     work=feed(mode).finally(()=>pending.delete(mode));pending.set(mode,work)
   }
   const raw=await work
   if(cache)waitUntil(cache.put(key,new Response(raw,{headers:{'Cache-Control':'public, max-age='+(mode==='models'?60:23)}})).catch(()=>{}))
   return new Response(raw,{headers:{...safe,'Content-Type':'application/json'}})
 }catch(e){
   const msg=e instanceof Error?e.message:''
   const issue=/^(network|remote-[0-9]{3}|size|data|scope|page|layout|listing)$/.test(msg)?msg:'runtime'
   return Response.json({retry:true,issue},{status:503,headers:safe})
 }
}
