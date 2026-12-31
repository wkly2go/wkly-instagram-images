// '나를 기다리는 것' 통신 — 홈을 처음 열 때 불러옴 (규칙은 lib/waiting.ts)
import type { SupabaseClient } from '@supabase/supabase-js'
import type { WaitingApi, WaitRow } from './waiting'

export function createSupabaseWaitingApi(sb: SupabaseClient): WaitingApi {
  return {
    async waitingForMe() {
      const { data, error } = await sb.rpc('waiting_for_me')
      if (error) throw new Error(error.message)
      return (data ?? []) as WaitRow[]
    },
    async skipWaiting(k, ref, on) {
      const { error } = await sb.rpc('waiting_skip', { p_k: k, p_ref: ref, p_on: on })
      if (error) throw new Error(error.message)
    },
  }
}
