import type { SupabaseClient } from '@supabase/supabase-js'

export type Provider = 'chatgpt' | 'claude'
export type Task = 'draft' | 'check' | 'translate' | 'reel' | 'seo' | 'facts' | 'summary'
export type ResponseText = {after:string; model:string; input:number; cached:number; output:number; usd:number}
export type Statement = {checkedUntil:string|null; gptStop:string|null; otherStop:string|null; until:string;limit:number;reserved:number;rows:{provider:Provider;model:string;ready:boolean;calls:number;usd:number;input:number;cached:number;output:number}[]}
type Input = {ref:string; confirmed:boolean; confirmedFor?:Provider; provider:Provider; task:Task; before:string; instruction:string; prior?:string}

let client: SupabaseClient | undefined
// Reuse the signed-in app client, without exporting the session.
export function bindStudioEditor(sb:SupabaseClient) { client=sb }

export async function studioText(input:Input):Promise<ResponseText> {
  if (!client) throw new Error('운영 계정으로 로그인해 주세요.')
  const { data,error }=await client.functions.invoke('wkly-studio-ai',{body:{document:'studio',...input}})
  if (error) {
    const response = error.context
    const msg = response instanceof Response ? await response.json().catch(()=>null) : null
    throw new Error(typeof msg?.error==='string'?msg.error:'요청 상태를 확인할 수 없습니다. 사용량을 먼저 확인해 주세요.')
  }
  if (typeof data?.after!=='string' || !Number.isFinite(data.usd)) throw new Error('결과를 확인해 주세요.')
  return data
}
/** 로그인한 본인 권한으로 DB 함수를 부른다 */
export async function studioRpc<T>(fn:string,args?:Record<string,unknown>):Promise<T> {
  if (!client) throw new Error('로그인이 필요합니다.')
  const {data,error}=await client.rpc(fn,args)
  if(error) throw new Error(/[가-힣]/.test(error.message)?error.message:'요청을 처리하지 못했습니다.')
  return data as T
}

/** 제작실 원문은 팀 질문 기록에 남기지 않는다. 메타 무료 경로만 허용한다. */
export async function metaContribution(question: string) {
  if (!client) throw new Error('운영 계정으로 로그인해 주세요.')
  const { data, error } = await client.functions.invoke('ai-team', { body: {
    action: 'free_contribution', provider: 'meta', confirmed: true, question,
  } })
  if (error || data?.model !== 'Llama 4 Scout' || typeof data?.text !== 'string') {
    const msg = error?.context instanceof Response ? await error.context.json().catch(() => null) : null
    throw new Error(typeof msg?.error === 'string' ? msg.error : 'Meta 응답을 확인할 수 없습니다. 다시 호출하지 않았습니다.')
  }
  return data.text as string
}
