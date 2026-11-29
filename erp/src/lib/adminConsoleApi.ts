// 관리 › Claude Console 자료 읽기 (목록 · 규칙은 adminConsole.ts — 첫 화면 묶음에 넣지 않으려고 나눔)
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AdminConsoleApi, ConsoleOverview } from './adminConsole'

export function createSupabaseAdminConsoleApi(sb: SupabaseClient): AdminConsoleApi {
  return { async adminConsoleOverview() { const r = await sb.rpc('admin_console_overview'); return r.error ? null : (r.data as ConsoleOverview) } }
}
/** 체험 모드: 자료 없음 */
export function createDemoAdminConsoleApi(): AdminConsoleApi {
  return { async adminConsoleOverview() {
    if (import.meta.env?.DEV && import.meta.env?.VITE_ADMIN_HARNESS === '1') return (await import('../dev/adminConsoleHarness')).ADMIN_CONSOLE_SAMPLE
    return null
  } }
}
