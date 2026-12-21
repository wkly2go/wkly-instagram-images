// 대표 개인 계정 (2026-12-20 대표 지시 '내 개인 계정을 넣고 외부에 노출 안되게' · '여러가지 계정' · '네이버도 연결해')
// 목록은 본인 것만 · 열쇠는 서버 금고에만 · 내용은 비서가 주인과의 1:1 대화에서만 읽음.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'

export interface PersonalAccount {
  id: string
  provider: 'google' | 'naver'
  email: string
  label: string | null
  connected_at: string
  last_used_at: string | null
  last_error: string | null
}

export interface PersonalAccountsApi {
  myPersonalAccounts(): Promise<PersonalAccount[]>
  addGooglePersonal(code: string): Promise<{ account: string }>
  addNaverPersonal(user: string, pass: string, label: string): Promise<{ account: string }>
  labelPersonalAccount(id: string, label: string): Promise<void>
  removePersonalAccount(id: string): Promise<void>
}

export function createSupabasePersonalAccountsApi(sb: SupabaseClient): PersonalAccountsApi {
  const rpc = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
    const r = await sb.rpc(fn, args)
    if (r.error) throw new ApiError(r.error.message)
    return r.data as T
  }
  const call = async (fn: string, body: Record<string, unknown>): Promise<{ account: string }> => {
    const { data, error } = await sb.functions.invoke(fn, { body })
    if (error) {
      let msg = error.message
      try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) msg = j.error } catch { /* 그대로 */ }
      throw new ApiError(msg)
    }
    if (!data || data.ok === false || data.error) throw new ApiError(data?.error ?? '넣지 못했습니다.')
    return { account: String(data.account ?? '') }
  }
  return {
    async myPersonalAccounts() { const d = await rpc<PersonalAccount[] | null>('my_personal_accounts'); return Array.isArray(d) ? d : [] },
    addGooglePersonal: code => call('gdrive', { action: 'personal_connect', code }),
    addNaverPersonal: (user, pass, label) => call('naver-mail', { action: 'personal_add', user, pass, label }),
    async labelPersonalAccount(id, label) { await rpc('my_personal_account_label', { p_id: id, p_label: label }) },
    async removePersonalAccount(id) { await rpc('my_personal_account_remove', { p_id: id }) },
  }
}

export function createDemoPersonalAccountsApi(): PersonalAccountsApi {
  const none = async (): Promise<never> => { throw new ApiError('개인 계정은 운영 계정에서만 넣을 수 있습니다.') }
  return { async myPersonalAccounts() { return [] }, addGooglePersonal: none, addNaverPersonal: none, labelPersonalAccount: none, removePersonalAccount: none }
}
