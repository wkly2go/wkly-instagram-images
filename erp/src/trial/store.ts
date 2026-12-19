import { createClient } from '@supabase/supabase-js'
import { createSupabaseDesignApi } from '../lib/designApi'
import type { PlanGeometry } from '../lib/designPlan'
import type { Api } from '../lib/api'
import { seed } from './catalog'
import { mergePlans, conflict, vector, readDrawing } from './vector'

const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_ANON_KEY
export const client=createClient(url,key,{auth:{persistSession:true,storageKey:'wkly-trial-v1',detectSessionInUrl:false}})
const board=client.storage.from('project-boards')
const api=createSupabaseDesignApi(client)
export const room = ['a','b','c'].includes(location.hash.slice(1))?location.hash.slice(1):'a'
export const name = room==='a'?'쇼룸 A':room==='b'?'쇼룸 B':'빈 도면 C'
const prefix='arterior-design-trial-v1/'+room
const pad=(n:number)=>'revision-'+String(n).padStart(10,'0')+'.svg'
const starter=()=>seed(room==='c')
let current=0
async function latest(){
  const {data,error}=await board.list(prefix,{limit:1,sortBy:{column:'name',order:'desc'},search:'revision-'})
  if(error)throw error
  if(!data.length)return {rev:0,plan:starter()}
  const m=/^revision-(\d{10})\.svg$/.exec(data[0].name)
  if(!m)throw Error('도면 파일 이름을 확인하세요.')
  const rev=Number(m[1])
  const r=await board.download(prefix+'/'+pad(rev))
  if(r.error)throw r.error
  const plan=readDrawing(await r.data.text())
  current=Math.max(current,rev)
  return {rev,plan}
}
export function revision(){return current}
export async function saveTrialPlan(_pid:string,mine:PlanGeometry,base:PlanGeometry|null) {
  if(!base)throw conflict()
  for(let attempt=0;attempt<7;attempt++){
    const {rev,plan}=await latest()
    const out=mergePlans(base,mine,plan)
    if(JSON.stringify(out)===JSON.stringify(plan)&&rev>0)return out
    const blob=new Blob([vector(out)],{type:'image/svg+xml'})
    if(blob.size>3500000)throw Error('도면이 너무 큽니다. 도면을 나눠 주세요.')
    const {error}=await board.upload(prefix+'/'+pad(rev+1),blob,{upsert:false,contentType:'image/svg+xml',cacheControl:'31536000'})
    if(!error){current=rev+1;return out}
    if(!/already exists|duplicate|conflict|resource exists/i.test(error.message)&&!['409','400'].includes(String((error as {statusCode?:string}).statusCode)))throw error
    if((await latest()).rev===rev)throw error
    await new Promise(resolve=>setTimeout(resolve,30+Math.random()*160))
  }
  throw conflict()
}
export const searchPrices=api.listPriceRefs
const noWrite=async()=>{throw Error('시험판에서는 회사 공용 자료를 변경할 수 없습니다.')}
export const trialApi={
  getDesignPlan:async()=> (await latest()).plan,saveDesignPlan:noWrite,
  watchDesignPlan:api.watchDesignPlan,
  listSpecItems:async()=>[],listPlanLibrary:async()=>[],
  savePlanLibrary:noWrite,deletePlanLibrary:noWrite,
  listDesignJobs:async()=>[],listPlacements:async()=>[],planVersionIsWeb:async()=>true,
  applyDesignPlan:noWrite,requestDesignJob:noWrite,
} as unknown as Api
