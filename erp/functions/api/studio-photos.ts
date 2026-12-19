import {parsePhotos} from '../../src/trial/gallery'
export async function onRequestGet({request}:{request:Request}){
  const page=Number(new URL(request.url).searchParams.get('page')??1)
  if(!Number.isInteger(page)||page<1||page>50)return new Response(null,{status:400})
  try{
    const r=await fetch('https://www.thewklyn.com/POPUP-ITEMS/?page='+page,{redirect:'error',signal:AbortSignal.timeout(10000)})
    if(!r.ok)throw Error()
    const cards=parsePhotos(await r.text())
    if(!cards.length)throw Error()
    return Response.json({cards},{headers:{'Cache-Control':'public, max-age=900, s-maxage=3600','X-Content-Type-Options':'nosniff'}})
  }catch{return Response.json({cards:[]},{status:502})}
}
