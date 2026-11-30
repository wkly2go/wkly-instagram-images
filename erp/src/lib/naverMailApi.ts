// 네이버 메일 가져오기 (2026-11-30) — 관리 › 외부 연결 · 네이버 메일. 서버 함수 naver-mail + RPC naver_mail_*.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'

export interface NaverFolder { raw: string; name: string; skipped: boolean; sent: boolean }
export interface NaverFolderState { v?: string; hi?: number; lo?: number; done?: boolean; name?: string; count?: number }
export interface NaverMailStatus {
  connected: boolean
  mails: number
  linked: number
  state: {
    account?: string; since?: string; skip?: string[]; list?: NaverFolder[]; folders?: Record<string, NaverFolderState>
    synced_at?: string; ok_at?: string; error?: string | null; fetched?: number; saved?: number; total?: number; running_until?: string
  }
}

export interface NaverMailApi {
  naverMailStatus(): Promise<NaverMailStatus | null>
  setNaverMail(user: string, password: string): Promise<void>
  naverMailSettings(skip: string[], since: string | null): Promise<void>
  naverMailTest(): Promise<{ ok: boolean; error?: string; folders?: NaverFolder[] }>
  naverMailRun(): Promise<void>
}

/** 예전 메일 진행: 메일함마다 '끝까지 읽음'이면 완료 */
export function naverBackfill(st: NaverMailStatus['state']): { done: number; total: number } {
  const live = (st.list ?? []).filter(f => !f.skipped)
  const done = live.filter(f => st.folders?.[f.raw]?.done).length
  return { done, total: live.length }
}

export function createSupabaseNaverMailApi(sb: SupabaseClient): NaverMailApi {
  const rpc = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
    const r = await sb.rpc(fn, args)
    if (r.error) throw new ApiError(r.error.message)
    return r.data as T
  }
  const call = async <T>(action: string): Promise<T> => {
    const { data, error } = await sb.functions.invoke('naver-mail', { body: { action } })
    if (error) {
      let msg = error.message
      try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) msg = j.error } catch { /* 그대로 */ }
      if (/Failed to send|FunctionsFetchError|not found/i.test(msg)) msg = '네이버 메일 연결 서버를 준비 중입니다. 잠시 뒤 다시 해 주세요.'
      throw new ApiError(msg)
    }
    if (data?.error && action !== 'test') throw new ApiError(data.error)
    return data as T
  }
  return {
    naverMailStatus: () => rpc<NaverMailStatus>('naver_mail_status'),
    async setNaverMail(user, password) { await rpc('naver_mail_secret_set', { p_user: user, p_password: password }) },
    async naverMailSettings(skip, since) { await rpc('naver_mail_settings', { p_skip: skip, p_since: since }) },
    naverMailTest: () => call('test'),
    async naverMailRun() { await call('run') },
  }
}

export function createDemoNaverMailApi(): NaverMailApi {
  const none = async (): Promise<never> => { throw new ApiError('네이버 메일 연결은 운영 계정에서만 쓸 수 있습니다.') }
  return { async naverMailStatus() { return null }, setNaverMail: none, naverMailSettings: none, naverMailTest: none, naverMailRun: none }
}
