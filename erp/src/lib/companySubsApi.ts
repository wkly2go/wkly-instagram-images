// 구독 자동 갱신 (2026-12-25 대표 '프로그램 구독을 항상 업데이트하고' · DB 20261225170000 · 함수 subs-sync)
//  매일 08:40 회사 메일의 결제 · 갱신 · 해지를 서버가 읽어 표를 고친다. 화면은 결과를 보이고, 처음 보는 곳만 관리자가 고른다
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import type { CompanySub } from './companyRules'

export interface CompanySubEvent {
  id: string; sub_id: string | null; service: string; sender: string; kind: string; happened_on: string; plan: string | null
  amount: number | null; currency: 'KRW' | 'USD' | null; next_on: string | null; prev_amount: number | null; state: '반영' | '기록' | '확인 필요' | '구독 아님'
}
export interface CompanySubsStatus { at: string; ok: boolean; error?: string; missed?: number }
export interface CompanySubsApi {
  listCompanySubEvents(): Promise<CompanySubEvent[]>
  companySubsStatus(): Promise<CompanySubsStatus | null>
  decideCompanySubEvent(id: string, add: boolean): Promise<void>
  /** 지금 메일을 확인 — 시킨 뒤 새 결과가 적힐 때까지 기다림(60초까지) */
  refreshCompanySubs(): Promise<CompanySubsStatus | null>
}

/** 요금을 내지 않는 플랫폼 계정 줄 */
export const isAccountOnly = (s: Pick<CompanySub, 'name'>) => s.name.startsWith('[계정]')

export function createSupabaseCompanySubsApi(sb: SupabaseClient): CompanySubsApi {
  const check = (error: { message: string } | null) => { if (error) throw new ApiError(error.message) }
  const status = async () => {
    const { data, error } = await sb.from('app_settings').select('value').eq('key', 'company_subs_sync').maybeSingle()
    check(error)
    return (data?.value as CompanySubsStatus | undefined) ?? null
  }
  return {
    async listCompanySubEvents() {
      const { data, error } = await sb.from('company_sub_events').select('id, sub_id, service, sender, kind, happened_on, plan, amount, currency, next_on, prev_amount, state').order('happened_on', { ascending: false }).limit(300)
      check(error)
      return ((data ?? []) as CompanySubEvent[]).map(e => ({ ...e, amount: e.amount == null ? null : Number(e.amount), prev_amount: e.prev_amount == null ? null : Number(e.prev_amount) }))
    },
    companySubsStatus: status,
    async decideCompanySubEvent(id, add) { check((await sb.rpc('company_sub_event_decide', { p_event: id, p_add: add })).error) },
    async refreshCompanySubs() {
      const before = (await status())?.at
      check((await sb.rpc('company_subs_refresh')).error)
      for (let i = 0; i < 20; i++) {
        await new Promise(r => setTimeout(r, 3000))
        const now = await status()
        if (now && now.at !== before) return now
      }
      return null
    },
  }
}

/** 체험 모드: 개발 서버 VITE_COMPANY_HARNESS=1 일 때만 지어낸 [시험] 기록 */
export function createDemoCompanySubsApi(): CompanySubsApi {
  const on = Boolean(import.meta.env?.DEV && import.meta.env?.VITE_COMPANY_HARNESS === '1')
  const ev = (o: Partial<CompanySubEvent>): CompanySubEvent => ({ id: Math.random().toString(36), sub_id: null, service: '[시험] 새 도구', sender: 'example.com', kind: '결제', happened_on: '2026-12-20', plan: null, amount: 12, currency: 'USD', next_on: null, prev_amount: null, state: '확인 필요', ...o })
  const last: CompanySubsStatus = { at: '2026-12-24T23:40:12Z', ok: true }
  return {
    async listCompanySubEvents() { return on ? [ev({}), ev({ sub_id: '[시험] 디자인 도구', service: '[시험] 디자인 도구', amount: 48, prev_amount: 45, state: '반영', happened_on: '2026-12-02' })] : [] },
    async companySubsStatus() { return on ? last : null },
    async decideCompanySubEvent() { throw new ApiError('운영 계정에서만 고를 수 있습니다.') },
    async refreshCompanySubs() { return on ? last : null },
  }
}
