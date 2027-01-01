// 대표 개인 계정 (2026-12-20 대표 지시 '내 개인 계정을 넣고 외부에 노출 안되게' · '여러가지 계정' · '네이버도 연결해')
// 목록은 본인 것만 · 열쇠는 서버 금고에만 · 내용은 비서가 주인과의 1:1 대화에서만 읽음.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import { addDays, todayKey } from './date'
import type { MyEvent } from '../../supabase/functions/my-calendar/rules'

export type { MyEvent }
/** 내 구글 캘린더 일정 (본인에게만 · 저장하지 않음) */
export interface MyCalendar { events: MyEvent[]; errors: { account: string; error: string }[]; accounts: number }

/** 개인 계정을 연결하거나 끊으면 window 에 알림 — 달력이 다시 읽음 */
export const ACCOUNTS_CHANGED = 'wkly-my-accounts'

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
  addNaverPersonal(user: string, pass: string, label: string): Promise<{ account: string }>
  /** 구글 계정 연결 — 팀원은 캘린더만, 관리자는 메일 · 드라이브 읽기까지 허락한 코드로 */
  addMyCalendar(code: string): Promise<{ account: string }>
  /** 개인 지메일 — 일정은 구글 캘린더의 비공개 주소, 메일은 앱 비밀번호(관리자). 둘 중 하나만 넣어도 됨 (회사 로그인 창은 회사 계정만 받음) */
  addMyGmail(v: { email: string; url: string; pass: string }): Promise<{ account: string }>
  myCalendarEvents(from: string, to: string): Promise<MyCalendar>
  labelPersonalAccount(id: string, label: string): Promise<void>
  removePersonalAccount(id: string): Promise<void>
}

export function createSupabasePersonalAccountsApi(sb: SupabaseClient): PersonalAccountsApi {
  const rpc = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
    const r = await sb.rpc(fn, args)
    if (r.error) throw new ApiError(r.error.message)
    return r.data as T
  }
  const invoke = async (fn: string, body: Record<string, unknown>): Promise<Record<string, unknown>> => {
    const { data, error } = await sb.functions.invoke(fn, { body })
    if (error) {
      let msg = error.message
      try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) msg = j.error } catch { /* 그대로 */ }
      throw new ApiError(msg)
    }
    if (!data || data.ok === false || data.error) throw new ApiError(data?.error ?? '넣지 못했습니다.')
    return data
  }
  const call = async (fn: string, body: Record<string, unknown>) => ({ account: String((await invoke(fn, body)).account ?? '') })
  return {
    async myPersonalAccounts() { const d = await rpc<PersonalAccount[] | null>('my_personal_accounts'); return Array.isArray(d) ? d : [] },
    addNaverPersonal: (user, pass, label) => call('naver-mail', { action: 'personal_add', user, pass, label }),
    addMyCalendar: code => call('my-calendar', { action: 'connect', code }),
    addMyGmail: v => call('my-calendar', { action: 'gmail', ...v }),
    async myCalendarEvents(from, to) {
      const d = (await invoke('my-calendar', { action: 'events', from, to })) as Partial<MyCalendar>
      return { events: d.events ?? [], errors: d.errors ?? [], accounts: d.accounts ?? 0 }
    },
    async labelPersonalAccount(id, label) { await rpc('my_personal_account_label', { p_id: id, p_label: label }) },
    async removePersonalAccount(id) { await rpc('my_personal_account_remove', { p_id: id }) },
  }
}

export function createDemoPersonalAccountsApi(): PersonalAccountsApi {
  const none = async (): Promise<never> => { throw new ApiError('개인 계정은 운영 계정에서만 넣을 수 있습니다.') }
  let on = true
  const account: PersonalAccount = { id: 'demo-cal', provider: 'google', email: 'my-mail@example.com', label: null, connected_at: new Date().toISOString(), last_used_at: null, last_error: null }
  return {
    async myPersonalAccounts() { return on ? [{ ...account }] : [] },
    addMyCalendar: none,
    addMyGmail: none,
    async myCalendarEvents(from, to) {
      const day = todayKey()
      const one = (key: string, title: string, time: string | null, d: string): MyEvent => ({ key, title, from: d, to: d, time, place: null, link: null, account: account.email })
      if (!on) return { accounts: 0, errors: [], events: [] }
      return { accounts: 1, errors: [], events: [one('demo1', '[예시] 치과 예약', '18:30', day), one('demo2', '[예시] 가족 모임', null, addDays(day, 2))].filter(e => e.from >= from && e.from <= to) }
    },
    addNaverPersonal: none,
    async labelPersonalAccount(_, label) { account.label = label.trim() || null },
    async removePersonalAccount() { on = false },
  }
}
