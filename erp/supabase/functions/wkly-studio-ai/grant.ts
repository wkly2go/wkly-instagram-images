// One reservation and one outbound request. Only settlement can be retried.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3'
export const models = { claude: 'claude-haiku-5-5', chatgpt: 'gpt-5.4-mini-2026-03-17' }

type Block = { type?: string; text?: string; content?: Block[]; role?: string }
type Reply = {
  status?: string; stop_reason?: string; content?: Block[]; output?: Block[]
  usage?: { input_tokens: number; output_tokens: number; input_tokens_details?: { cached_tokens?: number }; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }
}

export class GrantError extends Error { constructor(public status:number,message:string){super(message)} }
function fail(status:number,msg:string):never{throw new GrantError(status,msg)}
const encoder=new TextEncoder()
export async function grantText(meter:SupabaseClient,provider:keyof typeof models,source:string,context:string,prompt:string,input:string) {
 if(!Object.hasOwn(models,provider)||!input.trim()||encoder.encode(input+prompt).length>17000)fail(400,'요청 내용이나 분량을 확인하세요.')
 const claude=provider==='claude', model=models[provider]
 const key=Deno.env.get(claude?'ANTHROPIC_API_KEY':'WKLY_OPENAI_PILOT_KEY')
 if(!key)fail(503,'승인된 전용 연결이 없습니다.')
 const sig=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify([context,model,source,prompt,input])))),x=>x.toString(16).padStart(2,'0')).join('')
 const hold=await meter.rpc('wkly_grant_hold',{p_provider:provider,p_source:source,p_signature:sig})
 if(hold.error||!hold.data)fail(503,'사용 한도를 확인할 수 없어 호출하지 않았습니다.')
 const h=hold.data
 if(!h.job){
  if(h.stop==='duplicate')fail(409,'동일 요청이 처리 중이거나 최근 처리됐습니다. 결과를 확인하세요.')
  if(h.stop==='rate')fail(503,'모델 단가가 등록되지 않아 요청을 멈췄습니다.')
  fail(429,h.say||(h.stop==='credit'?'확인된 무료 크레딧 또는 시범 기간이 끝났습니다.':'공동 사용 한도에 도달해 중단했습니다.'))
 }
 const done=async(state:string,tag:string|null=null,i=0,o=0,r=0,w=0)=>{
  const args={p_job:h.job,p_state:state,p_tag:tag,p_in:i,p_out:o,p_read:r,p_write:w}
  // Metering is idempotent. Never repeat the provider request on a timeout.
  for(let k=0;k<2;k++){
   try{const v=await meter.rpc('wkly_editor_finish',args)
    if(!v.error&&v.data?.state===state)return v.data
   }catch{ /* retry settlement only */ }
  }
  return null
 }

 if(h.model!==model||(!claude&&(!(typeof h.org==='string'&&/^org-[A-Za-z0-9_-]{8,100}$/.test(h.org))||
   !(typeof h.project==='string'&&/^proj_[A-Za-z0-9_-]{8,100}$/.test(h.project))||!(Date.parse(h.valid_until)>Date.now()+60000)))){
   await done('rejected');fail(503,'지급 계정과 결제 차단 확인이 필요합니다.')
 }
 const url=claude?'https://api.anthropic.com/v1/messages':'https://api.openai.com/v1/responses'
 const headers:Record<string,string>=claude?{'x-api-key':key,'anthropic-version':'2023-06-01'}:{Authorization:'Bearer '+key,'OpenAI-Organization':h.org,'OpenAI-Project':h.project}
 const body=claude?{model,system:prompt,max_tokens:2300,messages:[{role:'user',content:input}]}:
  {model,instructions:prompt,input,store:false,service_tier:'default',max_output_tokens:2300,reasoning:{effort:'none'}}
 let res:Response
 try{res=await fetch(url,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(35000)})}
 catch{await done('unknown');fail(503,'응답이 불확실해 중복 호출을 보류했습니다. 사용 기록을 확인하세요.')}
 const tag=res.headers.get(claude?'request-id':'x-request-id')
 if(!res.ok){
  await res.body?.cancel().catch(()=>{})
  await done([400,401,402,403,404,413,422,429].includes(res.status)?'rejected':'unknown',tag)
  const msg=res.status===401||res.status===403?'모델 권한과 서버 연결을 확인하세요.':res.status===429||res.status===402?'공급사 잔액 또는 호출 한도를 확인하세요.':'AI 요청이 처리되지 않았습니다.'
  fail(res.status===429?429:502,msg+' ('+res.status+')')
 }
 const reply: (Reply & {id?:string})|null=await res.json().catch(()=>null)
 const u=reply?.usage
 const read=(claude?u?.cache_read_input_tokens:u?.input_tokens_details?.cached_tokens)??0
 const write=claude?(u?.cache_creation_input_tokens??0):0
 if(!reply||!u||![u.input_tokens,u.output_tokens,read,write].every(n=>Number.isSafeInteger(n)&&n>=0)||(!claude&&(read>u.input_tokens||u.input_tokens>20000||u.output_tokens>2300||!u.input_tokens||!u.output_tokens))){
  await done('unknown',tag);fail(502,'사용량 확인을 위해 중복 요청을 보류했습니다.')
 }
 const billed=await done('done',tag||reply.id||h.job,u.input_tokens-(claude?0:read),u.output_tokens,read,write)
 if(!billed||!Number.isFinite(billed.usd)||billed.usd<=0)fail(503,'정산 확인이 필요합니다. 다시 요청하지 마세요.')
 const blocks=claude?reply.content?.filter(b=>b.type==='text'):reply.output?.filter(b=>b.type==='message'&&b.role==='assistant').flatMap(b=>b.content??[])
 const after=blocks?.length===1&&blocks[0].type===(claude?'text':'output_text')?blocks[0].text?.trim():''

 if((claude?reply.stop_reason!=='end_turn':reply.status!=='completed')||!after)fail(422,'답변이 비었거나 길이 제한을 넘었습니다.')
 return {job:h.job,after,model,usd:billed.usd,input:u.input_tokens+(claude?read+write:0),output:u.output_tokens,cached:read}
}
