// 개발 서버 전용(VITE_ADMIN_HARNESS=1) 지어낸 [시험] 자료 — 배포 묶음에 안 들어감
import type { ConsoleOverview } from '../lib/adminConsole'
const iso = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
const agent = (code: string, name: string, menu: string, runs: number, usd: number, on = true): ConsoleOverview['agents'][number] => ({
  code, name: `[시험] ${name}`, group: '시험', menu, model: 'claude-sonnet-5-5', enabled: on, times: ['07:23'], weekdays: null, web_max: 8, skills: 2,
  console: code !== 'PROJ', console_agent_id: code !== 'PROJ' ? `agent_01TEST${code}xxxxxxxx` : null, console_env_id: 'env_01TEST', owner: '[시험] 담당',
  last_run_at: iso(3), last_status: '완료', runs, usd, failed: 0,
})
export const ADMIN_CONSOLE_SAMPLE: ConsoleOverview = {
  at: iso(0), month_start: iso(24 * 28),
  agents: [agent('AD', '광고 자동화 AI', '광고 › 자동 운영', 12, 1.42), agent('HQ', '경영 브리핑 AI', '홈', 20, 1.9), agent('PROJ', '프로젝트 팀장 AI', '프로젝트', 1, 0.05), agent('SEO', '검색 노출 AI', '광고 › 검색 노출', 3, 0.61, false)],
  sessions: [0, 1, 2, 3, 4].map(i => ({ id: `s${i}`, code: 'HQ', name: '[시험] 경영 브리핑 AI', started_at: iso(i * 5 + 1), finished_at: iso(i * 5 + 0.99), status: i === 3 ? '실패' : '완료', model: 'claude-sonnet-5-5',
    tokens_in: 60399 - i * 900, tokens_out: 2065, web: i, tools: 5, usd: 0.0883, session_id: i === 4 ? null : `sesn_01TEST${i}`, by_hand: i === 2, error: i === 3 ? '[시험] 시간 초과' : '' })),
  usage: { agents_usd: 6.94, agents_runs: 64, other_usd: 3.7, other_calls: 212,
    by_source: [{ source: 'agent-chat', model: 'claude-opus-5-5', calls: 80, usd: 2.9, tokens_in: 900000, tokens_out: 40000 }, { source: 'video-plan', model: 'claude-opus-5-5', calls: 2, usd: 0.8, tokens_in: 9000, tokens_out: 900 }],
    by_model: [{ model: 'claude-sonnet-5-5', runs: 60, usd: 6.11 }, { model: 'claude-haiku-5-5', runs: 2, usd: 0 }],
    days: Array.from({ length: 14 }, (_, i) => ({ day: new Date(Date.now() - (13 - i) * 86400_000).toISOString().slice(0, 10), usd: [0.2, 0.4, 0.1, 0.9, 0.3, 0.5, 1.2, 0.6, 0.2, 0.8, 0.4, 1.6, 2.1, 3.44][i] })) },
  billing: { credit: { balance_usd: 171.39, balance_as_of: '2026-11-27', monthly_credit_usd: 200, paid_allowed: false, renews_monthly: true,
    grants: [{ name: '[시험] API credit A', left_usd: 63.18, total_usd: 100, expires_at: '2026-12-11T00:00:00Z' }, { name: '[시험] API credit B', left_usd: 128.95, total_usd: 128.95, expires_at: '2026-12-20T00:00:00Z', assumed: true }],
    console: { org_month_used_usd: 62.58, org_month_limit_usd: 190 } }, agent_budget: { monthly_usd: 150 }, month_cap: 500 },
  secrets: ['YOUTUBE_API_KEY', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_DRIVE_REFRESH_TOKEN', 'FIGMA_TOKEN', 'DATA_GO_KR_KEY', 'INSTAGRAM_ACCESS_TOKEN', 'INSTAGRAM_APP_SECRET', 'META_ADS_TOKEN', 'JUSO_SEARCH_KEY', 'JUSO_COORD_KEY'],
  dash: { members: 6, ai_members: 8, agents_on: 3, agents_all: 4, runs_24h: 14, runs_failed_24h: 1, cron_failed_24h: 0, cron_jobs: 56, db_mb: 360, subs: [{ currency: 'USD', monthly: 100 }, { currency: 'KRW', monthly: 53600 }], subs_n: 2 },
}

export const AI_BUDGET_SAMPLE: import('../lib/aiBudget').AiBudget = {
  since: '2027-01-01T00:00:00Z', until: '2027-02-01T00:00:00Z', limit: 190, cap: 180.5, spent: 106.4, pace: 81.2, day_usd: 6.8, forecast: 212.1, runs_out: '2027-01-26T03:00:00Z', spare: { on: true, ok: true, used: 640, day: 9000, calls: 14 }, trend_self: true,
  groups: [{ key: 'chat', share: 63.18, spent: 46.2, calls: 402, ok: true, mode: 'saver' }, { key: 'reels', share: 43.32, spent: 44.1, calls: 88, ok: false, mode: 'stop' }, { key: 'agents', share: 39.71, spent: 9.6, calls: 121, ok: true },
    { key: 'write', share: 23.47, spent: 5.3, calls: 19, ok: true }, { key: 'reply', share: 7.22, spent: 0.9, calls: 7, ok: true }, { key: 'etc', share: 3.61, spent: 0.3, calls: 2, ok: true }],
}
/** 시험 화면에서 쓰는 방법 바꾸기 (이 탭에서만) */
export function setAiUseSample(key: string, use: import('../lib/aiBudget').AiUse) {
  AI_BUDGET_SAMPLE.groups = AI_BUDGET_SAMPLE.groups.map(g => (g.key === key ? { ...g, use } : g))
  return { ...AI_BUDGET_SAMPLE }
}

/** 시험 화면: 한도에 닿아 무료 AI 가 잇는 달 (주소에 ?spare 를 붙이면) */
if (typeof location !== 'undefined' && location.search.includes('spare')) Object.assign(AI_BUDGET_SAMPLE, { spent: 180.9, pace: 170, forecast: 183.2, runs_out: null, groups: AI_BUDGET_SAMPLE.groups.map(g => ({ ...g, ok: false, mode: 'stop' as const, use: 'ask' as const })) })
export function setTrendSelfSample(on: boolean) { AI_BUDGET_SAMPLE.trend_self = on; return { ...AI_BUDGET_SAMPLE } }
export function setAiSpareSample(on: boolean) {
  AI_BUDGET_SAMPLE.spare = { ...AI_BUDGET_SAMPLE.spare!, on, ok: on }
  return { ...AI_BUDGET_SAMPLE }
}

// 자동으로 도는 일 [시험]
const job = (name: string, schedule: string, o: Partial<import('../lib/automation').AutoJob> = {}): import('../lib/automation').AutoJob => ({ name, schedule, active: true, last_status: 'succeeded', last_start: iso(0.2), last_ms: 120, last_note: null, runs_24h: 24, fails_24h: 0, ...o })
export const AUTOMATION_SAMPLE: import('../lib/automation').AutomationOverview = {
  at: new Date().toISOString(),
  jobs: [
    job('wkly_absent_alert', '7,17,27,37,47,57 * * * *', { runs_24h: 144 }), job('approval_stale', '12 0 * * 1-5', { last_status: null, last_start: null, last_ms: null, runs_24h: 0 }),
    job('wkly_daily_digest', '0 0 * * 1-5', { runs_24h: 1 }), job('wkly_worklog_reminder', '0 9 * * 1-5', { runs_24h: 1 }), job('wkly_weekly_report_drafts', '30 7 * * 5', { runs_24h: 0, last_start: iso(30) }),
    job('wkly_gmail_sync', '8,18,28,38,48,58 * * * *', { runs_24h: 144, fails_24h: 2, last_status: 'failed', last_note: '[시험] job startup timeout', last_ms: 61000 }),
    job('wkly_gdrive_sync', '4,9,14,19,24,29,34,39,44,49,54,59 * * * *', { runs_24h: 288 }), job('figma_sync', '17,47 * * * *', { runs_24h: 48 }),
    job('wkly_sales_pulse', '2-59/5 * * * *', { runs_24h: 288, last_ms: 1400 }), job('ad_autopilot', '7 22 * * *', { runs_24h: 1 }), job('seo_auto_check', '7 21 * * *', { runs_24h: 1, last_ms: 8200 }),
    job('design_g2b_mall', '10 18 * * *', { active: false, runs_24h: 0, last_start: iso(200) }), job('acct_tax_alert', '45 23 * * *', { runs_24h: 1 }), job('gov_daily_alert', '40 23 * * 0-4', { runs_24h: 1 }),
    job('api_agents', '3,8,13,18,23,28,33,38,43,48,53,58 * * * *', { runs_24h: 288 }), job('anthropic_cost_sync', '19 0,6,12,18 * * *', { runs_24h: 4 }), job('kma_weather', '17 2,5,8,11,14,17,20,23 * * *', { runs_24h: 8 }),
    job('wkly_server_health', '2,7,12,17,22,27,32,37,42,47,52,57 * * * *', { runs_24h: 288 }), job('chat_archive_quiet', '10 19 * * 0', { last_status: null, last_start: null, last_ms: null, runs_24h: 0 }), job('test_unknown_job', '*/20 * * * *', { runs_24h: 72 }),
  ],
  steps: [
    { step: 'receive', label: '[시험] 영업 대화 결과 받기', every_min: 1, at_hours: null, at_minutes: null, at_dow: null, enabled: true, last_ok: iso(0.05), last_error_at: null, fails: 0, last_ms: 12 },
    { step: 'inquiry_threads', label: '[시험] 문의 메일 응대 추적', every_min: 10, at_hours: null, at_minutes: null, at_dow: null, enabled: true, last_ok: iso(0.1), last_error_at: null, fails: 0, last_ms: 340 },
    { step: 'ops_check', label: '[시험] 운영 점검', every_min: null, at_hours: [15], at_minutes: [5], at_dow: null, enabled: true, last_ok: iso(13), last_error_at: null, fails: 0, last_ms: 90 },
    { step: 'collect', label: '[시험] 자료 수집', every_min: null, at_hours: [21], at_minutes: [0], at_dow: null, enabled: false, last_ok: iso(600), last_error_at: null, fails: 0, last_ms: null },
  ],
  agents: { n: 10, on: 8 },
}
