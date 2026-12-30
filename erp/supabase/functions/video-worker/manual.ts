// 직접 쓰는 릴스(look.manual) — AI 를 부르지 않고 장면과 컷만 채운 시작 지시서 (2026-12-30 대표 '릴스제작을 ai 사용안하고 할 수 없어?')
//  - 장면의 수와 차례는 reel.ts SERIES_PLAN · 처리기 reel-plan.mjs SPACES 와 같다. ROUTE 는 자동 만들기가 맡아서 뺀다
//  - 안내 글에는 GUIDE 표시를 붙인다. 이 표시가 남은 장면은 화면(reelEdit.ts planProblem · videoEdits.ts scriptProblem)과 DB(reel_plan_problem · video_script_confirm)가 만들지 못하게 막는다
//  - 네트워크 없는 함수만 (화면도 함께 씀 · 시험 tests/reel-manual.test.ts)

export type ManualSeries = 'curation' | 'tips' | 'spot'
type Role = 'open' | 'brand' | 'space' | 'close'
interface Scene { role: Role; name: string; ask: string; step?: number; frame?: boolean }

/** 아직 사람이 쓰지 않은 글의 표시 */
export const GUIDE = '(안내)'
export const isGuide = (s: unknown) => typeof s === 'string' && s.includes(GUIDE)
/** 멘트를 모두 더한 글자 수의 한도 (reel-plan.mjs TWO_LIMIT) · 한 칸의 글자 수 */
export const MANUAL_LIMIT = 340, SAY_MAX = 90
export const MANUAL_NOTE = '직접 쓴 멘트입니다. 기간과 장소를 올리기 전에 확인해 주세요.'
/** AI 를 못 쓸 때 알려 줄 다른 길 */
export const MANUAL_HINT = "요청할 때 '직접 쓰기'를 고르면 AI 없이 만들 수 있습니다."

const SCENES: Record<ManualSeries, Scene[]> = {
  curation: [
    { role: 'open', name: '여는 질문', ask: '장소와 고른 까닭이 든 질문 한 문장' },
    { role: 'brand', name: '입구와 이름', ask: '어떤 팝업인지 이름과 함께 한 문장' },
    { role: 'space', name: '볼 것 1', ask: '첫 번째 볼 것 하나를 한 문장으로' },
    { role: 'space', name: '볼 것 2', ask: '두 번째 볼 것 하나를 한 문장으로' },
    { role: 'space', name: '볼 것 3', ask: '세 번째 볼 것 하나를 한 문장으로' },
    { role: 'space', name: '가는 정보', ask: '동네와 마지막 날. 모르면 동네만' },
    { role: 'close', name: '닫는 말', ask: '한 마디로 닫고 댓글을 부르는 질문' },
  ],
  tips: [
    { role: 'open', name: '여는 질문', ask: '방문객이 겪는 일을 콕 집은 질문' },
    { role: 'brand', name: '1단계', ask: '먼저 할 일. 어디로 가는지까지', step: 1 },
    { role: 'space', name: '2단계', ask: '그다음 할 일 한 문장', step: 2 },
    { role: 'space', name: '3단계', ask: '마지막 할 일 한 문장', step: 3 },
    { role: 'close', name: '닫는 말', ask: '저장해 두면 언제 쓸모 있는지' },
  ],
  spot: [
    { role: 'open', name: '여는 질문', ask: '어느 동네 어떤 자리인지 담은 질문' },
    { role: 'brand', name: '팝업과 자리', ask: '팝업 이름과 그 자리 한 문장' },
    { role: 'space', name: '서는 자리', ask: '어디에 서면 되는지 한 문장' },
    { role: 'space', name: '담을 것', ask: '화면에 무엇을 담을지 한 문장', frame: true },
    { role: 'close', name: '닫는 말', ask: '같이 갈 사람에게 보내 달라는 말' },
  ],
}
const PLACE: Record<ManualSeries, string> = { curation: '더위클리가 고른 팝업', tips: '바로 따라 하는 법', spot: '사진 찍는 자리' }

export const manualSeries = (s: unknown): ManualSeries | null => (s === 'curation' || s === 'tips' || s === 'spot' ? s : null)
export const isManual = (look: unknown) => (look as { manual?: unknown } | null | undefined)?.manual === true
export const manualScenes = (s: ManualSeries) => SCENES[s].map(x => x.name)
/** 소리 내어 읽는 글자 수 (reel-plan.mjs syllables 와 같게) */
export const manualCount = (say: string) => say.replace(/[^0-9A-Za-z가-힣]/g, '').length

/** 지시를 장면 수와 똑같은 줄로 적었으면 그 줄이 멘트다. 줄 앞의 번호와 점은 뺀다. 줄 수가 다르면 null */
export function manualLines(text: string | null | undefined, series: ManualSeries): string[] | null {
  const rows = String(text ?? '').split(/\r?\n/).map(l => l.replace(/^\s*(?:\d{1,2}\s*[.)]\s*(?!\d)|[①-⑨]\s*|[-•·*]\s+)/, '').replace(/\s+/g, ' ').trim()).filter(Boolean)
  return rows.length === SCENES[series].length ? rows : null
}
/** 다시 요청할 때 채울 글: 편집 화면에서 다 적은 멘트가 있으면 그것(만들다 실패해도 다시 쓰지 않게), 없으면 처음 적은 글 */
export function manualAgain(plan: { blocks?: { say?: string }[] } | null | undefined, instructions: string | null | undefined): string {
  const says = (plan?.blocks ?? []).map(b => String(b.say ?? '').replace(/\s+/g, ' ').trim())
  return says.length && says.every(s => s && !isGuide(s)) ? says.join('\n') : instructions ?? ''
}
/** 줄로 적은 멘트가 너무 긴지. 잘라서 읽히지 않게 요청할 때 알린다 */
export function manualProblem(text: string | null | undefined, series: ManualSeries): string | null {
  const rows = manualLines(text, series)
  if (!rows) return null
  const long = rows.findIndex(r => r.length > SAY_MAX), total = rows.reduce((a, r) => a + manualCount(r), 0)
  if (long >= 0) return `${long + 1}번째 줄이 ${SAY_MAX}자를 넘습니다. 줄여 주세요.`
  return total > MANUAL_LIMIT ? `멘트가 모두 ${total}자입니다. 59초에 맞게 ${MANUAL_LIMIT}자까지 줄여 주세요.` : null
}

/** 낱말 중간에서 끊지 않고 n 자까지. 빈칸 없는 긴 낱말만 자른다 */
function fit(s: string, n: number): string {
  if (s.length <= n) return s
  const at = s.slice(0, n + 1).lastIndexOf(' ')
  return (at > 0 ? s.slice(0, at) : s.slice(0, n)).replace(/[\s·,/(&_-]+$/, '') || s.slice(0, n).trim()
}
/** 제목을 위쪽 두 줄로. 한 낱말이면 둘째 줄은 시리즈가 하는 일 */
function twoLines(title: string, series: ManualSeries): [string, string] {
  const words = title.split(' ')
  if (words.length < 2) return [fit(title, 18), PLACE[series]]
  let best = 1
  const widest = (i: number) => Math.max(words.slice(0, i).join(' ').length, words.slice(i).join(' ').length)
  for (let i = 2; i < words.length; i++) if (widest(i) < widest(best)) best = i
  return [fit(words.slice(0, best).join(' '), 18), fit(words.slice(best).join(' '), 18)]
}

export interface ManualShot { clip: number; start: number; seconds: number; people: true }
/** 장면마다 다른 클립을 고르게. 클립이 모자라면 같은 클립의 다른 때를, 남으면 장면마다 하나씩 더. 자리가 모자라면 null
 *  people 은 늘 켠다: 누가 방문객인지 AI 로 가리지 않으니 맥이 찾은 얼굴을 모두 가린다 */
export function manualShots(durations: number[], scenes: number, single: number[] = []): ManualShot[][] | null {
  // 한 클립에서 1초씩 띄워 쓸 수 있는 자리의 수 (처리기는 같은 클립의 같은 초를 두 번 쓰지 않는다)
  const room = durations.map(d => (d >= 1 ? Math.max(1, Math.floor(d - 1)) : 0)), count = durations.length, main: number[] = [], uses = durations.map(() => 0)
  for (let i = 0; i < scenes; i++) {
    const want = count >= scenes ? Math.floor(i * count / scenes) : i % count
    const pick = durations.map((_, c) => c).filter(c => uses[c] < room[c]).sort((a, b) => uses[a] - uses[b] || Math.abs(a - want) - Math.abs(b - want) || a - b)[0]
    if (pick === undefined) return null
    uses[pick]++; main.push(pick)
  }
  const turn = durations.map(() => 0)
  const shot = (c: number): ManualShot => {
    const k = uses[c] > 1 ? Math.round(turn[c]++ * (room[c] - 1) / (uses[c] - 1)) : room[c] > 3 ? 1 : 0, start = k + 0.3
    return { clip: c + 1, start, seconds: Number(Math.max(0.8, Math.min(3, durations[c] - start - 0.1)).toFixed(2)), people: true }
  }
  const out = main.map(c => [shot(c)])
  for (let i = 0; i < scenes; i++) {
    if (single.includes(i)) continue
    const spare = durations.map((_, c) => c).filter(c => !uses[c] && room[c]).sort((a, b) => Math.abs(a - main[i]) - Math.abs(b - main[i]) || b - a)[0]
    if (spare === undefined) break
    uses[spare] = 1
    out[i].push(shot(spare))
  }
  return out
}

/** 장면마다 쓸 글자 수: 고른 길이에서 로고 · 쉬는 시간 4초를 빼고 고르게 (5자 단위) */
export const sayRoom = (seconds: number, scenes: number) => Math.max(10, Math.min(45, Math.round((Math.min(59, seconds) - 4) * 6.1 / scenes / 5) * 5))

export interface ManualJob { title: string; instructions: string | null; target_seconds: number; look?: unknown }
/** AI 없이 만드는 시작 지시서. 만들 수 없으면 까닭 */
export function manualPlan(job: ManualJob, durations: number[]): { plan: Record<string, unknown> } | { reason: string } {
  const series = manualSeries((job.look as { series?: unknown } | null)?.series)
  if (!series) return { reason: '직접 쓰기는 CURATION, TIPS, SPOT 에서만 됩니다.' }
  const why = manualProblem(job.instructions, series)
  if (why) return { reason: why }
  const scenes = SCENES[series], shots = manualShots(durations, scenes.length, scenes.flatMap((s, i) => (s.frame ? [i] : [])))
  if (!shots) return { reason: `촬영 영상이 모자랍니다. 장면 ${scenes.length}개에 쓸 영상을 더 넣고 다시 요청해 주세요.` }
  const lines = manualLines(job.instructions, series), room = sayRoom(job.target_seconds, scenes.length)
  const title = job.title.replace(/\s+/g, ' ').trim(), [first, second] = twoLines(title, series)
  return { plan: {
    form: 'two', title: first, place: second, note: MANUAL_NOTE, sources: [], partner: null,
    cover: { photos: shots.slice(0, 4).map(s => s[0]), series: { name: fit(title, 14), lines: [fit(title, 26)], tags: [] } },
    blocks: scenes.map((s, i) => ({ role: s.role, label: '', say: lines?.[i] ?? `${GUIDE} ${s.ask}. ${room}자쯤`, shots: shots[i],
      ...(s.step ? { card: { kind: 'steps', from: s.step, steps: [{ label: `${GUIDE}할 일` }] } } : {}), ...(s.frame ? { here: { frame: true } } : {}) })),
  } }
}
