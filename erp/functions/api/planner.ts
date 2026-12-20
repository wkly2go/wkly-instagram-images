import auth from '../../src/planner/auth.generated.json'
import {tier,type Session} from '../../src/planner/policy'
import {manifest,workspace} from '../../src/planner/service'

type Context={request:Request;env:{PLANNER_MODE?:string}}
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}})
export async function onRequest({request,env}:Context){
 if(!['GET','POST'].includes(request.method))return reply({},405)
 const authorization=request.headers.get('Authorization')
 if(!authorization||!/^Bearer [a-zA-Z0-9._-]+$/.test(authorization))return reply({},401)
 const api=(path:string)=>fetch(auth.url+path,{headers:{authorization,apikey:auth.key},redirect:'error',signal:AbortSignal.timeout(10000)})
 try{
   const userResult=await api('/auth/v1/user')
   if(!userResult.ok)return reply({},userResult.status>=500?503:401)
   const user=await userResult.json() as Session
   if(!user?.id)return reply({},401)
   const profile=await api('/rest/v1/profiles?select=id,active,is_agent&id=eq.'+encodeURIComponent(user.id)+'&limit=1')
   if(!profile.ok)return reply({},503)
   const rows=await profile.json() as {id:string;active:boolean;is_agent:boolean}[]
   const isStaff=rows[0]?.id===user.id&&rows[0].active===true&&rows[0].is_agent===false
   if(rows.length&&!isStaff)return reply({},403)
   const plan=tier(user,env.PLANNER_MODE,isStaff)
   if(!plan)return reply({},403)
   if(request.method==='GET'){
     const data=workspace(plan)
     return data.floors.length?reply(data):reply({},403)
   }
   if(plan==='free')return reply({},403)
   if(!request.headers.get('content-type')?.startsWith('application/json'))return reply({},415)
   if(Number(request.headers.get('content-length'))>60000)return reply({},413)
   try{
     const raw=await request.text()
     if(raw.length>60000)return reply({},413)
     return reply({pages:manifest(plan,JSON.parse(raw).floors)})
   }catch(e){return reply({},e instanceof Error&&e.message==='document'?403:422)}
 }catch{return reply({},503)}
}
