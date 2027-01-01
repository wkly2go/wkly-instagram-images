// 한 주 자동 생성 (DB 20261226180000_auto_week · 함수 auto-make · 편성 weekPlan.ts)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { Service } from '../reelPublish'
import type { SeriesKey, StudioDoc } from './model'
import type { Meal } from './autoMake'
import { ROUNDUP_FILTER } from './roundup'
import type { Line } from './weekPlan'

export type AutoStatus = '자료 기다림' | '만드는 중' | '확인 대기' | '승인' | '올리는 중' | '올림' | '확인 필요' | '실패' | '쉼'
export interface AutoSlot {
  id: string; day: string; hm: string; line: Line; form: string; status: AutoStatus; title: string; wait: string[]; services: Service[]
  studio_id: string | null; job_id: string | null; review_id: string | null
  studio: { series: SeriesKey; doc: StudioDoc; title: string; review_id: string | null; /** 마지막으로 고친 때 */ updated_at?: string } | null
  job: { preview_path: string | null; status: string; /** 릴스 커버 그림의 보관함 자리 */ cover?: string | null } | null
  /** ROUTE: 다녀온 사람이 적은 맛집 */
  meal: Meal | null
  /** 이 편을 만든 자료의 번호 (인터뷰는 첫 번째가 그 인터뷰) */
  used?: string[]
}
/** trend: 트렌드 원고를 지금 저절로 쓰는지 (끄거나 이번 달 몫을 다 쓰면 아님) */
export interface AutoDesk { make: boolean; publish: boolean; admin: boolean; reviewer: boolean; trend?: boolean }
export interface AutoPopup { slug: string; title: string; region: string; start_on: string; end_on: string; ok: boolean | null }
export interface AutoWeekApi {
  autoDesk(): Promise<AutoDesk | null>
  autoSlots(from: string, to: string): Promise<AutoSlot[]>
  /** 고른 주와 상관없이 이름에 '결산'이 있는 자리 모두 (roundup.ts) */
  autoRoundups(): Promise<AutoSlot[]>
  /** 그 기간에 볼 수 있는 팝업과 이미지 사용 허락 */
  autoPopups(from: string, to: string): Promise<AutoPopup[]>
  setPermit(p: AutoPopup, ok: boolean): Promise<void>
  switchAuto(make: boolean, publish: boolean): Promise<void>
  /** 관리자: 비어 있는 자리를 지금 채운다 */
  makeAuto(): Promise<number>
  /** 검수자: HOW TO 한 편의 글과 번호 자리를 AI 로 다시 쓴다. 누른 이 요청에서만 AI 를 쓴다 */
  rewriteHowto(id: string): Promise<void>
  /** 검수에서 승인한 이 콘텐츠를 적힌 시각에 올린다 */
  approveAuto(id: string, review: string, x: { caption: string; title: string; services: Service[] }): Promise<void>
  setAuto(id: string, to: '멈춤' | '쉼' | '다시'): Promise<void>
  /** 모자란 사진을 다 넣은 자리를 바로 확인 대기로 */
  readyAuto(id: string): Promise<boolean>
  /** ROUTE: 다녀온 맛집을 적으면 다음 차례에 릴스를 만든다 */
  saveMeal(id: string, meal: Meal): Promise<void>
}

const SLOT = 'id,day,hm,line,form,status,title,wait,services,studio_id,job_id,review_id,meal,used,studio:studio_items(series,doc,title,review_id,updated_at),job:video_edit_jobs(preview_path,status,cover:plan->cover->>path)'

export function createSupabaseAutoWeekApi(sb: SupabaseClient): AutoWeekApi {
  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(e.message) }
  const make = async <T>(body: Record<string, unknown>): Promise<T> => {
    const { data, error } = await sb.functions.invoke('auto-make', { body })
    if (!error) return data as T
    const said = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null | undefined
    throw new ApiError(said?.error ?? '연결하지 못했습니다. 잠시 뒤 다시 해 주세요.')
  }
  return {
    async autoDesk() { const r = await sb.rpc('auto_week_desk'); fail(r.error); return r.data as AutoDesk | null },
    async autoSlots(from, to) {
      const r = await sb.from('auto_slots').select(SLOT).gte('day', from).lte('day', to).order('day').order('hm').order('form').limit(200)
      fail(r.error)
      return (r.data ?? []) as unknown as AutoSlot[]
    },
    async autoRoundups() {
      const r = await sb.from('auto_slots').select(SLOT).or(ROUNDUP_FILTER).order('day', { ascending: false }).limit(60)
      fail(r.error)
      return (r.data ?? []) as unknown as AutoSlot[]
    },
    async autoPopups(from, to) {
      const [p, k] = await Promise.all([sb.from('auto_popups').select('slug,title,region,start_on,end_on').lte('start_on', to).gte('end_on', from).order('end_on').limit(200), sb.from('auto_permits').select('slug,ok').limit(1000)])
      fail(p.error); fail(k.error)
      const ok = new Map((k.data ?? []).map(x => [x.slug as string, x.ok as boolean]))
      return (p.data ?? []).map(x => ({ ...x, ok: ok.get(x.slug as string) ?? null })) as AutoPopup[]
    },
    async setPermit(p, ok) { fail((await sb.rpc('auto_permit_set', { p_slug: p.slug, p_title: p.title, p_ok: ok })).error) },
    async switchAuto(make, publish) { fail((await sb.rpc('auto_week_switch', { p_make: make, p_publish: publish })).error) },
    async makeAuto() { return (await make<{ n: number }>({ action: 'make' })).n },
    async rewriteHowto(id) { await make({ action: 'howto_ai', id }) },
    async approveAuto(id, review, x) { fail((await sb.rpc('auto_slot_approve', { p_id: id, p_review: review, p_caption: x.caption, p_title: x.title, p_services: x.services })).error) },
    async setAuto(id, to) { fail((await sb.rpc('auto_slot_set', { p_id: id, p_to: to })).error) },
    // DB 에 아직 없으면(PGRST202) 오류 대신 false: 넣은 사진은 이미 저장됐고, 서버가 다시 볼 때 확인 대기가 됨
    async readyAuto(id) { const r = await sb.rpc('auto_slot_ready', { p_id: id }); if (r.error?.code === 'PGRST202') return false; fail(r.error); return r.data as boolean },
    async saveMeal(id, meal) { fail((await sb.rpc('auto_meal_save', { p_id: id, p_name: meal.name, p_dish: meal.dish, p_taste: meal.taste, p_ad: meal.ad })).error) },
  }
}
