import type { SupabaseClient } from '@supabase/supabase-js'

export type Provider = 'chatgpt' | 'claude'
export type Task = 'draft' | 'check' | 'translate' | 'reel' | 'seo' | 'facts' | 'summary'
export type ResponseText = {after:string; model:string; input:number; cached:number; output:number; usd:number}
export type Statement = {until:string;limit:number;reserved:number;rows:{provider:Provider;model:string;ready:boolean;calls:number;usd:number;input:number;cached:number;output:number}[]}
/** 무료로 쓸 수 있는지 확인될 때까지 멈춤 (2027-01-02). 막는 곳은 서버(DB wkly_editor_hold)이고 이 글은 화면 안내다. 서버가 열릴 때 함께 null 로 */
export const PAIR_HOLD: string | null = '무료로 쓸 수 있는지 확인될 때까지 새 초안과 검토를 멈췄습니다. 글은 제작의 편집 화면에서 고쳐 주세요.'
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
export async function studioStatement():Promise<Statement> {
  if (!client) throw new Error('로그인이 필요합니다.')
  const {data,error}=await client.rpc('wkly_editor_totals')
  if(error || !Array.isArray(data?.rows)) throw new Error('사용량을 가져오지 못했습니다.')
  return data
}
