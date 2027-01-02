// 함께 만들기의 모양과 진행 글 (화면 · 시험이 같이 씀 · 2027-01-02)
import { ahead, GOAL_MAX, GOAL_MIN, ORDER, STAGE_MAX, STEPS, TALK_NAMES, TALKERS, sealed, seatsFor, type Fit, type Step, type Talker, type TalkReport, type TalkStatus, type TalkTurn } from '../../supabase/functions/ai-team/talk.ts'
import { TRACKS, type Track } from '../../supabase/functions/ai-team/roles.ts'

export { GOAL_MAX, GOAL_MIN, ORDER, STAGE_MAX, STEPS, TALK_NAMES, TALKERS, TRACKS, sealed, seatsFor }
export type { Fit, Step, Talker, TalkReport, TalkStatus, TalkTurn, Track }
/** 참여할 수 있는지. why 가 있으면 막힌 까닭 */
export interface TalkGate { provider: Talker; model: string; route: string; why: string | null }
export interface AiTalk { id: string; created_at: string; goal: string; track: Track; providers: Talker[]; seats: Talker[]; stages: number; status: TalkStatus; turns: TalkTurn[]; reports: TalkReport[]; error: string | null; lease_until: string | null; done_at: string | null }
export interface TalkMark { talk_id: string; seq: number; good: boolean }

export const leftTurns = (t: AiTalk) => (t.done_at ? 0 : t.stages * ORDER.length - t.turns.length)
/** 지금 어디까지 왔는지 한 줄 */
export function talkProgress(t: AiTalk): string {
  if (t.done_at || !leftTurns(t)) return t.status
  const i = t.turns.length, total = t.stages * ORDER.length
  return `${Math.floor(i / ORDER.length) + 1}구간 ${STEPS[ORDER[i % ORDER.length]].label} 차례입니다. ${TALK_NAMES[t.seats[i % ORDER.length]]} · ${i}/${total}`
}
/** 하던 서버가 3분 넘게 소식이 없는지. 저절로 다시 부르지 않고 사람에게 알린다 */
export const stalled = (t: AiTalk, now = Date.now()) => !t.done_at && t.status === '진행 중' && (!t.lease_until || now - Date.parse(t.lease_until) > 3 * 60_000)
/** 구간마다: 끝난 차례(몇 번째인지와 함께), 남은 차례, 보고 */
export function stageRows(t: AiTalk) {
  return Array.from({ length: t.stages }, (_, n) => {
    const stage = n + 1, turns = t.turns.map((x, seq) => ({ ...x, seq })).filter(x => x.stage === stage)
    const waiting = t.done_at ? [] : ORDER.map((step, i) => ({ step, provider: t.seats[i] })).filter((_, i) => n * ORDER.length + i >= t.turns.length)
    return { stage, turns, waiting, report: t.reports.find(r => r.stage === stage) ?? null }
  }).filter(r => r.turns.length || r.waiting.length)
}
export const marksOf = (marks: TalkMark[], id: string): Record<number, boolean> => Object.fromEntries(marks.filter(m => m.talk_id === id).map(m => [m.seq, m.good]))
/** 일마다 지금까지 누가 더 도움이 됐는지 한 줄씩 (자리 배정과 같은 규칙) */
export function fitNote(fit: Fit, who: readonly Talker[]): string[] {
  const n = (p: Talker, s: Step) => { const f = fit.find(x => x.provider === p && x.step === s); return f ? `${f.good}/${f.all}` : '0/0' }
  return ORDER.map(s => {
    const best = who.length === 2 ? ahead(fit, who[0], who[1], s) : null
    return `${STEPS[s].label}: ${best ? `${TALK_NAMES[best]} 쪽이 더 도움이 됐습니다` : '아직 가리지 못했습니다'} (${who.map(p => `${TALK_NAMES[p]} ${n(p, s)}`).join(' · ')})`
  })
}

/** 체험 모드와 화면 확인에 쓰는 예시 */
export function demoTalk(v: { goal?: string; track?: Track; providers?: Talker[]; seats?: Talker[]; stages?: number } = {}, id = 'demo-talk'): AiTalk {
  const providers = v.providers ?? ['claude', 'openai'], seats = v.seats ?? seatsFor(providers, providers[0]), at = new Date().toISOString()
  const text: Record<Step, string> = {
    shape: '[예시] 결과물은 세 칸으로 나눕니다.\n1. 줄이 생기는 때와 길이\n2. 줄 선 분께 드리는 안내 순서\n3. 현장에 붙일 문구\n다음 차례는 2번과 3번의 내용을 채워 주세요.',
    make: '[예시] 안내 순서는 입구 앞 인사, 기다리는 시간 알림, 번호표 나눔, 차례 알림 순서로 합니다.\n문구는 한 줄에 한 가지만 적습니다.\n다음 차례는 비가 오는 날과 줄이 길어진 때를 보태 주세요.',
    grow: '[예시] 비가 오는 날에는 줄을 건물 처마 아래로 옮기고, 그 자리를 입구에서 먼저 알립니다.\n줄이 길어지면 번호표 나눔을 앞당깁니다.\n기다리는 시간은 확인이 필요합니다.',
    wrap: '[예시] 대기 줄 안내를 한 장으로 묶었습니다.',
  }
  return { id, created_at: at, done_at: at, lease_until: null, goal: v.goal ?? '[예시] 성수 팝업의 대기 줄 안내 방법을 정리해 주세요.', track: v.track ?? 'wkly', providers, seats, stages: v.stages ?? 1, status: '완료', error: null,
    turns: ORDER.map((step, i) => ({ stage: 1, step, provider: seats[i], model: '예시', text: text[step] })),
    reports: [{ stage: 1, by: seats[3], done: true, result: '[예시] 대기 줄 안내\n입구 앞에서 먼저 인사하고 기다리는 시간을 알립니다.\n번호표를 나눈 뒤 차례가 되면 부릅니다.\n비가 오면 줄을 처마 아래로 옮깁니다.',
      made: ['안내 순서 네 단계', '비 오는 날과 줄이 길 때의 대응'], next: [], check: ['기다리는 시간은 현장에서 재어 봐야 합니다.', '처마 아래에 줄을 세워도 되는지 건물에 확인이 필요합니다.'] }] }
}
