// 이번 달 AI 몫 (2026-12-27 대표 지시 '클로드 콘솔의 사용을 월 한도에 맞출 수 있게') — 계산과 멈춤은 DB(20261227150000 ai_budget_now), 여기는 보이는 말만
type BudgetMode = 'normal' | 'saver' | 'light' | 'stop'
/** 쓰는 방법 (2026-12-30 대표 지시 '인트라넷의 ai 사용을 최소한으로 만들어') — off 어떤 경우에도 안 씀 · ask 사람이 누르거나 물을 때만 · auto 저절로도 씀 */
export type AiUse = 'off' | 'ask' | 'auto'
export const AI_USES: [AiUse, string][] = [['off', 'AI 없이'], ['ask', '필요할 때만'], ['auto', '예전처럼']]
interface BudgetGroup { key: string; share: number; spent: number; calls: number; ok: boolean; mode?: BudgetMode; use?: AiUse }
export interface AiBudget {
  since: string; until: string; limit: number; cap: number; spent: number; pace: number; groups: BudgetGroup[]
  /** 요즘 하루에 쓰는 돈 · 이 속도면 달 끝에 쓸 돈 · 한도에 닿을 때(닿지 않으면 없음) · Console 이 먼저 멈춘 때 */
  day_usd?: number; forecast?: number; runs_out?: string | null; blocked_until?: string | null
  /** 한도에 닿으면 대신 답하는 무료 AI (Cloudflare · 하루 몫 · 매일 오전 9시에 새로) */
  spare?: { on: boolean; ok: boolean; used: number; day: number; calls: number }
  /** 트렌드 원고를 날마다 저절로 쓰는지 (2027-01-01 대표 '앞으로 계속 자동' · 원고 몫까지만) */
  trend_self?: boolean
}
export interface AiBudgetApi {
  /** 이번 달 한도와 하는 일마다의 몫 · 쓴 돈 (관리자만) */
  aiBudget(): Promise<AiBudget | null>
  /** Console 에 정해 둔 한도를 여기에도 적는다 (관리자만) */
  setAiBudgetLimit(limit: number): Promise<AiBudget>
  /** 하는 일 하나의 쓰는 방법을 바꾼다 (관리자만) */
  setAiUse(group: string, use: AiUse): Promise<AiBudget>
  /** 한도에 닿으면 무료 AI 로 이을지 (관리자만) */
  setAiSpare(on: boolean): Promise<AiBudget>
  /** 트렌드 원고를 저절로 쓸지 (관리자만) */
  setTrendSelf(on: boolean): Promise<AiBudget>
}
export const BUDGET_GROUPS: Record<string, { name: string; use: string }> = {
  chat: { name: '비서 채팅', use: '내 비서와 AI 팀원의 답' },
  reels: { name: '릴스', use: '기사 찾기, 대본, 장면 확인' },
  agents: { name: '정해진 시간에 도는 AI', use: '검색 노출, 트렌드 조사' },
  write: { name: '원고', use: '트렌드 원고, 카드 글, 홈페이지 글' },
  reply: { name: '댓글 · 섭외', use: '댓글 답글, 섭외 메일' },
  etc: { name: '그 밖', use: '사업계획서, 포트폴리오, 광고 소재' },
}
/** 절약 때 더 가벼운 모델로 바꿀 것이 있는 일. 나머지는 처음부터 가벼운 모델이라 그대로 쓴다 */
const SAVES = ['chat', 'reels']
/** 한도에 닿으면 무료 AI 가 잇는 일 (DB private.ai_spare_allows 와 같은 범위) */
const SPARED = ['chat', 'write', 'etc']
/** 한 줄의 상태. 몫을 넘었어도 전체가 덜 쓰고 있으면 계속 된다 */
export function budgetState(g: BudgetGroup, b: Pick<AiBudget, 'spent' | 'cap' | 'spare'>): '여유' | '몫 넘음' | '절약' | '가벼운 답' | '무료 AI' | '멈춤' | '안 씀' {
  if (g.use === 'off') return '안 씀'
  if (g.mode === 'light') return '가벼운 답'
  if (g.ok && g.mode === 'saver' && SAVES.includes(g.key)) return '절약'
  if (!g.ok || b.spent >= b.cap) return b.spare?.ok && SPARED.includes(g.key) ? '무료 AI' : '멈춤'
  return g.spent >= g.share ? '몫 넘음' : '여유'
}
const monthDay = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' })
/** 몫을 다 쓰면 그 일은 어떻게 되는지 (화면의 표) */
export const WHEN_OUT: [string, string][] = [
  ['비서 채팅', '가벼운 모델로 계속 답합니다. 지우기, 승인, 입출금 적기는 쉽니다. 그마저 다 쓰거나 Console 이 멈추면 무료 AI가 답합니다. 묻고 답하기, 글쓰기, 본인 할 일 넣기까지 되고 나머지 저장과 돈 일은 쉽니다.'],
  ['릴스', 'AI 대본은 멈추지만 요청할 때 직접 쓰기를 고르면 AI 없이 만들 수 있습니다. 만든 릴스를 고치고 배포하는 일은 그대로 됩니다.'],
  ['원고', '카드 글, HOW TO 다시 쓰기, 백링크 글은 누르면 무료 AI가 씁니다. 트렌드 원고는 저절로 쓰기를 멈추고 쉽니다. 급한 트렌드 원고는 회사 Claude 앱(구독)에서 써서 제작소 트렌드 나우에 붙여 넣습니다.'],
  ['댓글 · 섭외', '제작소 댓글 화면에서 사람이 직접 답합니다. 섭외 메일은 확인하고 보내는 것까지 그대로 되고, 새 팝업 찾기와 온 답 읽기는 쉽니다.'],
  ['정해진 시간에 도는 AI', '쉽니다. 광고 숫자, 검색 순위의 기술 점검, 알림처럼 AI를 쓰지 않는 일은 그대로 됩니다.'],
  ['그 밖', '포트폴리오, 광고 소재는 누르면 무료 AI가 씁니다. 회사 숫자가 있는 사업계획서와 투자유치는 무료 AI에 맡기지 않고 쉽니다.'],
  ['꼭 이어 가야 할 때', 'Console 에서 한도를 올리고 여기에도 같은 숫자를 적으면 바로 다시 됩니다.'],
]
/** 맨 위 한 줄 — 지금 어떤 상태인지 */
export function budgetLine(b: AiBudget): string {
  const day = monthDay(b.until)
  if (b.blocked_until || b.spent >= b.cap) {
    const chat = b.groups.some(g => g.mode === 'light' && g.use !== 'off')
    if (!chat && b.spare?.ok && b.groups.some(g => SPARED.includes(g.key) && g.use !== 'off')) return `이번 달 한도에 닿아 비서와 글쓰기는 무료 AI가 대신합니다. ${day} 오전 9시에 원래 AI로 돌아옵니다.`
    return `이번 달 한도에 닿아 ${chat ? '비서만 가벼운 모델로 답하고 나머지 AI는' : '모든 AI가'} 쉬고 있습니다. ${day} 오전 9시에 다시 시작합니다.`
  }
  if (b.runs_out) return `이 속도면 ${monthDay(b.runs_out)}쯤 한도에 닿습니다. 비서와 릴스는 몫을 빨리 쓰면 저절로 가벼운 모델로 바뀝니다.`
  const rest = b.groups.filter(g => !g.ok && g.mode !== 'light' && g.use !== 'off').map(g => BUDGET_GROUPS[g.key]?.name ?? g.key)
  if (rest.length) return `${rest.join(', ')} 몫을 다 써 잠시 쉽니다. 전체 사용이 날짜에 맞게 내려오면 다시 됩니다.`
  if (b.groups.some(g => g.mode === 'light' && g.use !== 'off')) return '비서 채팅은 몫을 다 써 가벼운 모델로 답합니다. 전체 사용이 날짜에 맞게 내려오면 돌아옵니다.'
  return b.spent > b.pace ? '날짜보다 조금 빨리 쓰고 있습니다. 몫이 남은 일은 그대로 됩니다.' : '날짜에 맞게 쓰고 있습니다.'
}
/** 적은 한도 → 숫자. 10에서 1,000 사이가 아니면 null */
export function readLimit(v: string): number | null {
  const n = Number(v.replace(/[,$\s]/g, ''))
  return v.trim() && Number.isFinite(n) && n >= 10 && n <= 1000 ? n : null
}
