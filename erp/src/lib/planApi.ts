// 경영 계획 저장 · 집계 (DB 20270102190000_plan_money_items)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import { todayKey, addDays } from './date'
import { ADMIN_KINDS, itemProblem, type PlanApi, type PlanGoals, type PlanItem, type PlanItemDraft, type PlanMoney, type PlanRates } from './planMoney'

const COLS = 'id,kind,company,title,stage,start_on,due_on,owner_id,project_id,blocked,note,amount,admin_only,updated_at'
const clean = (d: PlanItemDraft) => { const why = itemProblem(d); if (why) throw new ApiError(why); return { ...d, title: d.title.trim(), blocked: d.blocked?.trim() || null, note: d.note?.trim() || null } }

export function createSupabasePlanApi(sb: SupabaseClient): PlanApi {
  const ok = <T,>(r: { data: unknown; error: { message: string; code?: string } | null }) => {
    if (r.error) throw new ApiError(r.error.code === '42501' ? '관리자만 할 수 있습니다.' : ['42P01', 'PGRST202', 'PGRST205'].includes(r.error.code ?? '') ? '경영 계획 서버를 준비 중입니다. 잠시 뒤 다시 열어 주세요.' : r.error.message)
    return r.data as T
  }
  return {
    async listPlanItems() { return ok<PlanItem[]>(await sb.from('plan_items').select(COLS).order('due_on', { nullsFirst: false }).order('created_at').limit(1000)) },
    async savePlanItem(id, d) {
      const row = clean(d), r = ok<{ id: string }[]>(id ? await sb.from('plan_items').update(row).eq('id', id).select('id') : await sb.from('plan_items').insert(row).select('id'))
      if (!r.length) throw new ApiError('고칠 수 있는 사람은 담당자와 관리자입니다.')
    },
    async removePlanItem(id) { if (!ok<{ id: string }[]>(await sb.from('plan_items').delete().eq('id', id).select('id')).length) throw new ApiError('지우지 못했습니다.') },
    async planMoney(year) { return ok<PlanMoney>(await sb.rpc('plan_money', { p_year: year })) },
    async planRates(year) { return ok<PlanRates>(await sb.rpc('plan_rates', { p_year: year })) },
    async planGoals(year) { return (ok<{ value: PlanGoals } | null>(await sb.from('app_settings').select('value').eq('key', `business_goals_${year}`).maybeSingle())?.value ?? {}) },
    async savePlanGoals(year, g) { ok(await sb.rpc('plan_goals_set', { p_year: year, p_goals: g })) },
  }
}

/** 체험 모드: 지어낸 항목 · 금액은 화면 확인용 시험 숫자 */
export function createDemoPlanApi(admin: () => boolean): PlanApi {
  const at = (n: number) => addDays(todayKey(), n), base = { company: null, start_on: null, due_on: null, owner_id: null, project_id: null, blocked: null, note: null, amount: null, admin_only: false, updated_at: new Date().toISOString() }
  let items: PlanItem[] = [
    { ...base, id: 'pi1', kind: '아이템', company: 'TW', title: '[예시] 대행 상품 두 가지 정하기', stage: '검증', due_on: at(20), admin_only: true },
    { ...base, id: 'pi2', kind: '신사업', company: 'AR', title: '[예시] 자동화 도구 내부 적용', stage: '시험', due_on: at(75), blocked: '시험할 프로젝트를 정해야 함' },
    { ...base, id: 'pi3', kind: '인허가', company: 'AR', title: '[예시] 업종 등록 요건 확인', stage: '진행', due_on: at(18) },
    { ...base, id: 'pi4', kind: '투자', company: 'TW', title: '[예시] 투자 자료 초안', stage: '준비', start_on: at(50), due_on: at(110), amount: 100_000_000 },
    { ...base, id: 'pi5', kind: '결정', title: '[예시] 대관 조건 정하기', stage: '대기', due_on: at(-1) },
  ]
  let goals: PlanGoals = { wkly_revenue_krw: 120_000_000, arterior_revenue_krw: 240_000_000, inner_revenue_krw: 60_000_000 }
  return {
    async listPlanItems() { return structuredClone(admin() ? items : items.filter(i => !i.admin_only && !ADMIN_KINDS.includes(i.kind))) },
    async savePlanItem(id, d) { const row = clean(d); items = id ? items.map(i => (i.id === id ? { ...i, ...row } : i)) : [...items, { ...row, id: crypto.randomUUID(), updated_at: new Date().toISOString() }] },
    async removePlanItem(id) { items = items.filter(i => i.id !== id) },
    async planMoney(year) {
      const now = year === Number(todayKey().slice(0, 4))
      return {
        year, sales: now ? [{ co: 'AR', m: 1, sum: 15_000_000, inner: 4_000_000 }] : [], files: [{ co: 'AR', n: now ? 3 : 0, last: at(-1), put: at(0) }],
        paid: now ? [{ co: 'AR', m: 1, sum: 9_000_000, n: 1 }] : [], deals: now ? [{ co: 'AR', m: 1, n: 1, sum: 22_000_000, blank: 0 }] : [],
        open: [{ co: 'AR', dir: '수금', due: at(-9), n: 2, sum: 13_200_000 }, { co: 'TW', dir: '수금', due: at(6), n: 1, sum: 5_500_000 }, { co: 'AR', dir: '수금', due: null, n: 1, sum: 2_200_000 }, { co: 'AR', dir: '지급', due: at(4), n: 3, sum: 8_800_000 }],
      }
    },
    async planRates(year) { return { TW: null, AR: year === Number(todayKey().slice(0, 4)) ? 6 : null, ALL: null } },
    async planGoals() { return structuredClone(goals) },
    async savePlanGoals(_y, g) { goals = { ...goals, ...g } },
  }
}
