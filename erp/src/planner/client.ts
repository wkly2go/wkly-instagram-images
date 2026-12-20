import {createClient} from '@supabase/supabase-js'
import auth from './auth.generated.json'
import type {RequestPlan,Studio,manifest} from './service'
export const client=createClient(auth.url,auth.key,{auth:{storageKey:'wkly-planner-pilot-session',detectSessionInUrl:false}})
export async function request(floors?:RequestPlan[]){
 const {data}=await client.auth.getSession()
 if(!data.session)throw Error('로그인이 필요합니다.')
 const r=await fetch('/api/planner',{method:floors?'POST':'GET',headers:{Authorization:'Bearer '+data.session.access_token,...(floors?{'Content-Type':'application/json'}:{})},cache:'no-store',body:floors?JSON.stringify({floors}):undefined})
 if(!r.ok)throw Error(r.status===403?'현재 계정으로 이 기능을 이용할 수 없습니다.':r.status===401?'다시 로그인하세요.':r.status===422?'배치 범위와 집기 간격을 확인하세요.':'서버 연결을 확인하고 다시 시도하세요.')
 const result=await r.json()
 return {id:data.session.user.id,studio:result as Studio,pages:result.pages as ReturnType<typeof manifest>}
}
