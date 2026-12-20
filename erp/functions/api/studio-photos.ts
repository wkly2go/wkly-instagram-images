import {maxSourcePages,parseListing} from '../../src/trial/gallery'

// Only the public board and a bounded page number are allowed. Cache compact
// results across staff browsers without forwarding any user headers or cookies.
export async function onRequestGet({request}:{request:Request}){
  const url=new URL(request.url)
  const page=Number(url.searchParams.get('page')??1)
  if(!Number.isInteger(page)||page<1||page>maxSourcePages)return new Response(null,{status:400})
  const cache=typeof caches==='undefined'?undefined:(caches as unknown as {default?:Cache}).default
  const cacheKey=new Request(url.origin+'/api/studio-photos?page='+page+'&format=2')
  try{
    const hit=await cache?.match(cacheKey).catch(()=>undefined)
    if(hit)return hit
    const r=await fetch('https://www.thewklyn.com/POPUP-ITEMS/?page='+page,{redirect:'error',signal:AbortSignal.timeout(15000)})
    if(!r.ok)throw Error()
    const html=await r.text()
    if(!html.includes('<ul class="pagination">'))throw Error()
    const result=parseListing(html,page)
    if(!result.cards.length)throw Error()
    const response=Response.json(result,{headers:{'Cache-Control':'public, max-age=300, s-maxage=900','X-Content-Type-Options':'nosniff'}})
    if(cache)await cache.put(cacheKey,response.clone()).catch(()=>{})
    return response
  }catch{return Response.json({cards:[]},{status:502,headers:{'Cache-Control':'no-store'}})}
}
