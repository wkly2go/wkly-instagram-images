// Only return the combined amount for a comparable site. Never expose the
// individual purchase orders, customer, crew, spreadsheet or supplier.
type Profile={effective:string;expires:string;capacity:number;floors:string[];
  installation:number;dismantling:number}
type Context={request:Request;env:{VISITOR_WORK?:string;VISITOR_RATES?:{get:(key:string)=>Promise<string|null>}}}
export function sitePackage(raw:string|undefined,units:number,floor:string,today:string){
 if(!raw||!Number.isInteger(units)||units<1||units>36||!['a1','a2','d1'].includes(floor))return null
 let p:Profile
 try{p=JSON.parse(raw)}catch{return null}
 const date=(d:string)=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d
 if(!p||!date(today)||!Number.isInteger(p.capacity)||units>p.capacity||p.capacity>36||
    !Array.isArray(p.floors)||!p.floors.includes(floor))return null
 if('version' in p){
   type PriceBook={version:number;checked:string;prices:Record<string,{asOf:string;amount:number}>}
   const book=p as unknown as PriceBook
   const fresh=(d:string,limit:number)=>date(d)&&d<=today&&Date.parse(today)-Date.parse(d)<=limit*86400000
   if(book.version!==2||!fresh(book.checked,2)||p.capacity>3)return null
   let amount=0,oldest=today,latest=''
   for(const [key,days] of Object.entries({wood:365,paint:365,installation:90,dismantling:90,transport:90})){
     const item=book.prices?.[key]
     if(!item||!fresh(item.asOf,days)||item.asOf>book.checked||!Number.isSafeInteger(item.amount)||
        item.amount<10000||item.amount>10000000)return null
     amount+=item.amount
     if(item.asOf<oldest)oldest=item.asOf
     if(item.asOf>latest)latest=item.asOf
   }
   return {amount,asOf:latest,oldest,scope:'indoor-basic'}
 }
 if(!p||!date(p.effective)||!date(p.expires)||!date(today)||p.effective>today||today>p.expires||
    Date.parse(today)-Date.parse(p.effective)>90*86400000||
    !Number.isInteger(p.capacity)||units>p.capacity||p.capacity>36||
    !Array.isArray(p.floors)||!p.floors.includes(floor))return null
 for(const cost of [p.installation,p.dismantling]){
   if(!Number.isSafeInteger(cost)||cost<=0||cost>50000000)return null
 }
 return {amount:p.installation+p.dismantling,asOf:p.effective}
}
// The preview reads an aggregate only. No Google credential or private
// spreadsheet identifier is passed to the Pages project.
export async function previewEstimate(units:number,floor:string,today:string,load:typeof fetch=(url,init)=>fetch(url,init),status={code:"skipped"}){
 if(!Number.isInteger(units)||units<1||units>3||!['a1','a2'].includes(floor))return null
 const valid=(x:string)=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x
 if(!valid(today))return null
 const control=new AbortController()
 const timer=setTimeout(()=>control.abort(),3200)
 try{
   const response=await load('https://hophgcpszenrvchvbkav.supabase.co/functions/v1/popup-preview-prices',{
     method:'GET',redirect:'manual',signal:control.signal,headers:{Accept:'application/json'}
   })
   status.code='upstream-'+response.status
   if(response.ok){
     const data=await response.json() as {amount:number;asOf:string;oldest:string;checked:string}
     if(!data||!Number.isSafeInteger(data.amount)||data.amount<50000||data.amount>50000000||
       !valid(data.oldest)||!valid(data.asOf)||!valid(data.checked)||data.oldest>data.asOf||
       data.asOf>data.checked||data.checked>today||Date.parse(today)-Date.parse(data.checked)>2*86400000||
       Date.parse(today)-Date.parse(data.asOf)>90*86400000||Date.parse(today)-Date.parse(data.oldest)>365*86400000)return null
     status.code='current'
     return {scope:'indoor-basic',amount:data.amount,oldest:data.oldest,asOf:data.asOf,checked:data.checked,source:'server'}
   }
   if(response.status!==404)return null
 }catch{status.code='unavailable';return null}finally{clearTimeout(timer)}
 // One dated visitor-visible total while the intranet function awaits provisioning.
 if(today<'2026-12-20'||today>'2026-12-22')return null
 return {scope:'indoor-basic',amount:1430000,oldest:'2026-07-05',asOf:'2026-12-11',checked:'2026-12-20',source:'snapshot'}
}
export async function onRequest({request,env}:Context){
 const query=new URL(request.url).searchParams
 const day=new Date(Date.now()+32400000).toISOString().slice(0,10)
 let raw=env.VISITOR_WORK
 if(env.VISITOR_RATES&&request.method==='GET'){
   try{raw=await env.VISITOR_RATES.get('visitor-prices-v2')??undefined}catch{raw=undefined}
 }
 const units=Number(query.get('units')),floor=query.get('floor')||''
 const status={code:'skipped'}
 const result=request.method!=='GET'?null:
   new URL(request.url).hostname==='wkly-popup-demo.wkly-erp.pages.dev'
     ?await previewEstimate(units,floor,day,undefined,status):sitePackage(raw,units,floor,day)
 return Response.json(result,{headers:{'X-Price-Status':status.code,'Cache-Control':'no-store','X-Robots-Tag':'noindex'}})
}
