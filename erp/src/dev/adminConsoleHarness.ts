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
