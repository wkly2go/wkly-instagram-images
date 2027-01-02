import type { SupabaseClient } from '@supabase/supabase-js'

import type { Provider, Task } from '../../supabase/functions/wkly-studio-ai/tasks.ts'
export type { Provider, Task }
export { tasks, providers } from '../../supabase/functions/wkly-studio-ai/tasks.ts'
export type ResponseText = {after:string; model:string; input:number; cached:number; output:number; usd:number}
export type Statement = {checkedUntil:string|null; gptStop:string|null; otherStop:string|null; until:string;limit:number;reserved:number;rows:{provider:Provider;model:string;ready:boolean;calls:number;usd:number;input:number;cached:number;output:number}[]}
type Input = {ref:string; confirmed:boolean; confirmedFor:Provider; provider:Provider; task:Task; before:string; instruction:string}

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
