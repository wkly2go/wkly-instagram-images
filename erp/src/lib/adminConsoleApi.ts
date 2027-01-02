// 관리 › Claude Console 자료 읽기 (목록 · 규칙은 adminConsole.ts — 첫 화면 묶음에 넣지 않으려고 나눔)
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AdminCare, AdminConsoleApi, ConsoleCost, ConsoleCostState, ConsoleOverview } from './adminConsole'
import type { AiBudget } from './aiBudget'
import { ApiError } from './api'

export function createSupabaseAdminConsoleApi(sb: SupabaseClient): AdminConsoleApi {
  const ok = <T,>(r: { data: unknown; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return r.data as T }
  return {
    async adminConsoleOverview() { const r = await sb.rpc('admin_console_overview'); return r.error ? null : (r.data as ConsoleOverview) },
    async aiBudget() { const r = await sb.rpc('ai_budget_overview'); return r.error ? null : (r.data as AiBudget) },
    async setAiBudgetLimit(limit) { return ok<AiBudget>(await sb.rpc('ai_budget_set_limit', { p_limit: limit })) },
    async setAiUse(group, use) { return ok<AiBudget>(await sb.rpc('ai_use_set', { p_group: group, p_use: use })) },
    async setAiSpare(on) { return ok<AiBudget>(await sb.rpc('ai_spare_set', { p_on: on })) },
    async setTrendSelf(on) { return ok<AiBudget>(await sb.rpc('ai_trend_self_set', { p_on: on })) },
    async anthropicConsoleCost() { const r = await sb.rpc('anthropic_console_cost'); return r.error ? null : (r.data as ConsoleCostState | null) },
    async setAnthropicAdminKey(value) { return ok<ConsoleCost>(await sb.rpc('anthropic_admin_key_set', { p_value: value })) },
    async refreshAnthropicCost() { return ok<ConsoleCost>(await sb.rpc('anthropic_cost_refresh')) },
    async adminAutomation() { const r = await sb.rpc('admin_automation_overview'); return r.error ? null : (r.data as import('./automation').AutomationOverview) },
    async adminCare() { const r = await sb.rpc('admin_care'); return r.error ? null : (r.data as AdminCare) },
    async restorePayment(logId) { return ok<string>(await sb.rpc('payment_restore', { p_log: logId })) },
    async ownerChecklist() { const r = await sb.rpc('admin_owner_checklist'); return r.error ? null : (r.data as import('./ownerChecklist').OwnerChecklistState) },
  }
}
/** 체험 모드: 자료 없음 */
export function createDemoAdminConsoleApi(): AdminConsoleApi {
  const dev = import.meta.env?.DEV && import.meta.env?.VITE_ADMIN_HARNESS === '1'
  const none = async (): Promise<never> => { throw new ApiError('운영 계정에서만 넣을 수 있습니다.') }
  return {
    async adminConsoleOverview() { return dev ? (await import('../dev/adminConsoleHarness')).ADMIN_CONSOLE_SAMPLE : null },
    async aiBudget() { return dev ? (await import('../dev/adminConsoleHarness')).AI_BUDGET_SAMPLE : null },
    setAiBudgetLimit: none,
    async setAiUse(group, use) { return dev ? (await import('../dev/adminConsoleHarness')).setAiUseSample(group, use) : none() },
    async setAiSpare(on) { return dev ? (await import('../dev/adminConsoleHarness')).setAiSpareSample(on) : none() },
    async setTrendSelf(on) { return dev ? (await import('../dev/adminConsoleHarness')).setTrendSelfSample(on) : none() },
    async anthropicConsoleCost() { return dev ? { has_key: false, key_set_at: null, cost: null } : null },
    setAnthropicAdminKey: none, refreshAnthropicCost: none,
    async adminAutomation() { return dev ? (await import('../dev/adminConsoleHarness')).AUTOMATION_SAMPLE : null },
    async adminCare() { return dev ? { errors: [{ area: '프로젝트', note: "TypeError: Cannot read properties of undefined (reading 'map')", n: 3, last_at: '2027-01-02T01:00:00Z', build: 'sample' }], deleted: [{ id: 1, at: '2027-01-02T02:00:00Z', who: '담당자', title: '가상 결제', project: '가상 프로젝트', payee: '가상 업체', amount: 1000, restored: false }] } : null },
    restorePayment: none,
    async ownerChecklist() { return dev ? { kma: false, holiday: false, calendar: true, drive_connected_at: '2026-12-18T01:00:00Z', anthropic_admin: false, naver_mail: false, figma_boards: 0, photos_no_project: 0, ledger_ar_last: '2026-11-11', ledger_tw_last: null } : null },
  }
}
