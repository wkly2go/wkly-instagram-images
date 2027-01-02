// 관리 › 작은 대시보드 · Claude Console · 사용 중인 API (2026-11-29 대표 지시)
// 순수 규칙: 서버가 준 금고 '이름' 목록과 아래 표를 맞춰 연결 상태를 정함. 열쇠 값은 어디에도 없음.
import type { AiBudgetApi } from './aiBudget'
interface ConsoleAgent {
  code: string; name: string; group: string | null; menu: string | null; model: string; enabled: boolean
  times: string[] | null; weekdays: number[] | null; web_max: number | null; skills: number
  console: boolean; console_agent_id: string | null; console_env_id: string | null; owner: string | null
  last_run_at: string | null; last_status: string | null; runs: number; usd: number; failed: number
}
interface ConsoleSession {
  id: string; code: string; name: string; started_at: string; finished_at: string | null; status: string; model: string
  tokens_in: number; tokens_out: number; web: number; tools: number; usd: number | null; session_id: string | null; by_hand: boolean; error: string
}
interface ConsoleGrant { name: string; left_usd?: number; total_usd?: number; expires_at?: string; assumed?: boolean }
export interface ConsoleOverview {
  at: string; month_start: string
  agents: ConsoleAgent[]; sessions: ConsoleSession[]
  usage: {
    agents_usd: number; agents_runs: number; other_usd: number; other_calls: number
    by_source: { source: string; model: string; calls: number; usd: number; tokens_in: number; tokens_out: number }[]
    by_model: { model: string; runs: number; usd: number }[]
    days: { day: string; usd: number }[]
  }
  billing: {
    credit: { balance_usd?: number; balance_as_of?: string; monthly_credit_usd?: number; paid_allowed?: boolean; renews_monthly?: boolean; grants?: ConsoleGrant[]
      console?: { org_month_used_usd?: number; org_month_limit_usd?: number; org_month_resets?: string; seen?: string } } | null
    agent_budget: { monthly_usd?: number } | null
    month_cap: number | null
  }
  secrets: string[]
  dash: {
    members: number; ai_members: number; agents_on: number; agents_all: number; runs_24h: number; runs_failed_24h: number
    cron_failed_24h: number; cron_jobs: number; db_mb: number; subs: { currency: string; monthly: number }[]; subs_n: number
  }
}
/** Claude Console 이 알려 준 실제 비용 (관리자용 열쇠로 하루 네 번 받음) */
export interface ConsoleCost { ok?: boolean; error?: string; tried_at?: string; synced_at?: string; month?: string; month_usd?: number; prev_month_usd?: number; days?: { day: string; usd: number }[] }
export interface ConsoleCostState { has_key: boolean; key_set_at: string | null; cost: ConsoleCost | null }
export interface AdminCare {
  errors: { area: string; note: string; n: number; last_at: string; build: string }[]
  deleted: { id: number; at: string; who: string | null; title: string | null; project: string | null; payee: string | null; amount: number | null; restored: boolean }[]
}
export interface AdminConsoleApi extends AiBudgetApi {
  adminConsoleOverview(): Promise<ConsoleOverview | null>
  anthropicConsoleCost(): Promise<ConsoleCostState | null>
  /** 관리자용 열쇠를 금고에 넣고 바로 한 번 받아 봄 (열쇠는 다시 보여 주지 않음) */
  setAnthropicAdminKey(value: string): Promise<ConsoleCost>
  refreshAnthropicCost(): Promise<ConsoleCost>
  /** 자동으로 도는 일 (예약 작업 · 영업 맥박 단계 · 관리자만 · 읽기만) */
  adminAutomation(): Promise<import('./automation').AutomationOverview | null>
  /** 살펴볼 것 — 최근 화면 오류와 지운 결제 (관리자만) */
  adminCare(): Promise<AdminCare | null>
  restorePayment(logId: number): Promise<string>
  /** 대표 확인 목록 — 바깥 설정이 끝났는지 (관리자만 · 읽기만) */
  ownerChecklist(): Promise<import('./ownerChecklist').OwnerChecklistState | null>
}
/** 관리자용 열쇠 모양인지 (일반 API 열쇠 sk-ant-api… 는 거절) */
export const isAdminKey = (v: string) => /^sk-ant-admin[0-9A-Za-z_-]{20,300}$/.test(v.trim())
/** 잔액을 기록한 날 뒤로 쓴 금액을 빼서 어림한 잔액 — 기록한 달 안에서만 (달이 바뀌면 충전이 섞여 어림 못 함) */
export function estimatedBalance(balance: number | undefined, asOf: string | undefined, cost: ConsoleCost | null, now = new Date()): number | null {
  if (balance == null || !asOf || !cost?.ok || !cost.days) return null
  const d0 = asOf.slice(0, 10)
  if (d0.slice(0, 7) !== now.toISOString().slice(0, 7)) return null
  const spent = cost.days.filter(d => d.day > d0).reduce((a, d) => a + d.usd, 0)
  return Math.max(0, Math.round((balance - spent) * 100) / 100)
}

interface ApiEntry {
  /** 서비스 이름 */ name: string
  /** 어디에 쓰나 */ use: string
  /** 금고 이름 (하나라도 없으면 '열쇠 없음') · 빈 배열 = 서버 함수 비밀이라 DB 에서 확인 못 함 */ keys: string[]
  /** 요금 */ cost: '무료' | '크레딧' | '종량'
  /** 열쇠 넣는 곳 */ where: string
}
/** 인트라넷이 부르는 바깥 서비스 전부. 새 연결을 만들면 여기에도 한 줄. */
export const API_CATALOG: ApiEntry[] = [
  { name: 'Anthropic (Claude Console)', use: 'API 에이전트 · 내 비서 · 광고/콘텐츠 글 · 영상 편집 지시서 · 회의록', keys: [], cost: '크레딧', where: '서버 함수 비밀 ANTHROPIC_API_KEY' },
  { name: 'Google Drive · Gmail', use: '프로젝트 폴더 · 수신방 · 메일 색인 · 문서 미리보기', keys: ['GOOGLE_CLIENT_SECRET', 'GOOGLE_DRIVE_REFRESH_TOKEN'], cost: '무료', where: '금고' },
  { name: 'YouTube Data API', use: '인기 영상 · 경쟁사 채널 · 우리 계정 영상', keys: ['YOUTUBE_API_KEY'], cost: '무료', where: '금고' },
  { name: 'Instagram (Meta)', use: '게시 · DM · 우리 계정 글 · 토큰 자동 갱신', keys: ['INSTAGRAM_ACCESS_TOKEN', 'INSTAGRAM_APP_SECRET'], cost: '무료', where: '영업 › Instagram DM 연결' },
  { name: 'Meta 광고', use: '광고 자동 운영 · 광고 만들기', keys: ['META_ADS_TOKEN'], cost: '종량', where: '콘텐츠 제작실 › 광고 › 자동 운영' },
  { name: '네이버 검색광고', use: '광고 자동 운영 (네이버)', keys: ['NAVER_SEARCHAD_KEY', 'NAVER_SEARCHAD_SECRET'], cost: '종량', where: '콘텐츠 제작실 › 광고 › 자동 운영' },
  { name: 'Figma', use: '피그마 불러오기 · 제출용 PDF', keys: ['FIGMA_TOKEN'], cost: '무료', where: '관리 › 피그마 열쇠' },
  { name: 'Slack', use: '프로젝트 슬랙 대화 가져오기', keys: ['SLACK_BOT_TOKEN'], cost: '무료', where: '프로젝트 화면' },
  { name: '공공데이터포털 (data.go.kr)', use: '나라장터 · 물가 기준 · K-Startup · 기업마당 · 공휴일', keys: ['DATA_GO_KR_KEY'], cost: '무료', where: '금고' },
  { name: '도로명주소 (juso.go.kr)', use: '주소 찾기 · 좌표', keys: ['JUSO_SEARCH_KEY', 'JUSO_COORD_KEY'], cost: '무료', where: '금고' },
  { name: '네이버 클라우드 지도', use: '지도 · 길 찾기', keys: ['NCP_APIGW_API_KEY_ID', 'NCP_APIGW_API_KEY'], cost: '무료', where: '금고' },
  { name: '통계청 KOSIS', use: '상권 · 통계 자료', keys: ['KOSIS_KEY'], cost: '무료', where: '금고' },
  { name: '서울 열린데이터', use: '서울 상권 · 유동 인구', keys: ['SEOUL_DATA_KEY'], cost: '무료', where: '금고' },
  { name: 'ChatGPT (OpenAI)', use: '함께 묻기 · 제작실 AI 협업', keys: ['AI_KEY_OPENAI'], cost: '종량', where: '외부 연결 › AI 회사' },
  { name: 'Gemini (구글)', use: '함께 묻기', keys: ['AI_KEY_GOOGLE'], cost: '무료', where: '외부 연결 › AI 회사' },
  { name: '그록 (xAI)', use: '함께 묻기', keys: ['AI_KEY_XAI'], cost: '종량', where: '외부 연결 › AI 회사' },
  { name: '메타 AI (Muse)', use: '함께 묻기 (열쇠가 없으면 무료 Llama)', keys: ['AI_KEY_META'], cost: '종량', where: '외부 연결 › AI 회사' },
  { name: 'Google Gemini', use: '구글 검색 근거 (꺼 둠 · 크레딧 소진)', keys: ['GEMINI_API_KEY'], cost: '종량', where: '금고' },
  { name: 'Supabase', use: 'DB · 로그인 · 파일 · 서버 함수 · 예약 작업', keys: [], cost: '종량', where: 'Supabase 대시보드' },
  { name: 'Cloudflare Pages', use: '인트라넷 화면 배포', keys: [], cost: '무료', where: 'Cloudflare 대시보드' },
  { name: 'GitHub', use: '저장소 · 자동 검사 · PC/안드로이드 앱 빌드', keys: [], cost: '무료', where: 'GitHub' },
]
type ApiState = '연결됨' | '열쇠 없음' | '확인 불가'
export function apiState(e: ApiEntry, secrets: readonly string[]): ApiState {
  if (!e.keys.length) return '확인 불가'
  const have = new Set(secrets.map(s => s.trim()))
  return e.keys.every(k => have.has(k)) ? '연결됨' : '열쇠 없음'
}
/** 표에 없는 금고 이름 (새로 넣었는데 목록에 안 적은 것을 알아채려고) */
export function unlistedSecrets(secrets: readonly string[], catalog: readonly ApiEntry[] = API_CATALOG): string[] {
  const known = new Set(catalog.flatMap(e => e.keys))
  const inner = /^(API_AGENT_TOKEN|GDRIVE_SYNC_KEY|WKLY_EDGE_ANON_KEY|ANDROID_KEYSTORE_.*|INSTAGRAM_VERIFY_TOKEN|DATA_GO_KR|JUSO_.*)$/
  return secrets.map(s => s.trim()).filter(s => s && !known.has(s) && !inner.test(s))
}
export const usd = (n: number | null | undefined) => `$${(Number(n) || 0).toFixed(2)}`
/** 이번 달 계산 사용액과 한도 → 0~100 */
export const usedPct = (used: number, limit: number | null | undefined) => (limit && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0)
/** 기록한 잔액에서 그 뒤 계산 사용액을 뺀 어림 잔액 (기록일 뒤 사용액을 모르면 null) */
export function monthTotal(o: Pick<ConsoleOverview, 'usage'>): number { return Math.round(((o.usage.agents_usd || 0) + (o.usage.other_usd || 0)) * 100) / 100 }

