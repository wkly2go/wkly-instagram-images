// AI 화이트보드 연결 (2026-11-29 · 서버 함수 board-mcp) — 관리자가 연결 열쇠를 만들고 거둠
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'

export interface BoardAiKey {
  id: string; name: string; can_write: boolean; created_at: string; created_by: string
  last_used_at: string | null; calls: number; revoked_at: string | null
}
export interface BoardAiApi {
  boardAiKeys(): Promise<BoardAiKey[]>
  /** 만든 직후 한 번만 주소(열쇠 포함)를 돌려줌 */
  createBoardAiKey(name: string, canWrite: boolean): Promise<{ id: string; url: string }>
  revokeBoardAiKey(id: string): Promise<void>
}

const BASE = (import.meta.env?.VITE_SUPABASE_URL as string | undefined) ?? ''
/** AI 앱의 커넥터 주소 칸에 넣는 값 */
export const boardAiUrl = (token: string, base = BASE) => `${base.replace(/\/$/, '')}/functions/v1/board-mcp/${token}`

export function createSupabaseBoardAiApi(sb: SupabaseClient): BoardAiApi {
  const ok = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return r.data }
  return {
    async boardAiKeys() { return (ok(await sb.rpc('board_ai_keys')) as BoardAiKey[] | null) ?? [] },
    async createBoardAiKey(name, canWrite) {
      const d = ok(await sb.rpc('board_ai_key_create', { p_name: name, p_write: canWrite })) as { id: string; token: string }
      return { id: d.id, url: boardAiUrl(d.token) }
    },
    async revokeBoardAiKey(id) { ok(await sb.rpc('board_ai_key_revoke', { p_id: id })) },
  }
}
/** 체험 모드: 자료 없음 */
export function createDemoBoardAiApi(): BoardAiApi {
  const none = async (): Promise<never> => { throw new ApiError('AI 화이트보드 연결은 운영 계정에서만 만들 수 있습니다.') }
  return { async boardAiKeys() { return [] }, createBoardAiKey: none, revokeBoardAiKey: none }
}
