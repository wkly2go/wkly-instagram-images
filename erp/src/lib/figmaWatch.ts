// 위클리 보드 › 피그마 실시간 살피기의 판단 (2027-01-02 · 편집기에서 떼어 냄 — 시험 tests/figma-watch.test.ts 가 가짜 피그마로 돌려 봄)
//  - 언제 살피고, 언제 천천히 살피고, 바뀐 것을 놓치지 않았는지 한 번 더 보는 규칙. 받아 오기 · 그리기는 BoardEditorCore.
//  - 글을 고친 것이 늦거나 빠지던 까닭 넷을 여기서 막음:
//    ① 피그마는 편집을 저장할 때 내용이 그대로여도 시각만 또 바뀜 → '바뀐 것이 없다'가 쌓여 간격이 30 · 45 · 60초로 늘던 것 → 네 번 잇따라 그대로일 때만, 30초까지만
//    ② 시각이 초 단위라 받아 오는 바로 그때 고친 것은 '같은 시각'으로 보임 → 바뀐 것을 받은 뒤에는 한 번 더 받아 확인(confirm)
//    ③ 두 번 못 읽으면 그 화면을 닫을 때까지 늦은 시각(저장 때만 바뀜)으로만 살피던 것 → 5분 뒤 다시 직접
//    ④ 누르면 맞추기가 내용을 받은 '뒤'의 시각을 적어, 그 사이 고친 것이 빠지던 것 → 편집기가 받기 '전' 시각을 적음(runSync)
import { liveGap, liveNext, needsSync, newLiveSeen, nextCheck, onHold, probeEvery, holdLabel, syncCost, type FigmaLink, type LiveOpts } from './figmaLink.ts'

/** 파일은 바뀌었는데 이 보드의 것은 그대로인 일이 이만큼 잇따르면(다른 페이지를 고치는 중) 30초마다로 */
export const CALM_AFTER = 4
export const CALM_EVERY = 30_000
/** 직접 읽기를 두 번 못 하면 쉬었다가 다시 해 보기까지 */
export const SLOW_RETRY_MS = 5 * 60_000
/** 화면에 적는 주기 — 모든 글이 이것 하나를 씀 (probeEvery 를 바꾸면 여기도 · 시험이 확인) */
export const PACE = '15초마다'
export const PACE_NOTE = `보드가 보이는 동안 ${PACE} 피그마를 확인하고, 바뀐 것은 보통 20초 안에 넣습니다. 10분 넘게 그대로면 30초마다, 한 시간이 넘으면 1분마다 확인합니다. 피그마에서 이 화면으로 돌아오면 기다리지 않고 확인합니다.`

/** 이 화면이 본 연결의 지금 (저장하지 않음) */
export interface LinkSeen { checked?: number; error?: { at: number; text: string; /** 살피다 난 오류 (다음에 살피면 지움) */ check?: boolean } | null; slow?: 'viewer' | 'fail' | null; every?: number; /** 보드에서 고쳐 그대로 둔 것 */ kept?: number }

export class FigmaWatch {
  readonly seen = newLiveSeen()
  /** 막 열었거나 이 창으로 돌아옴 */
  soon = true
  private still = 0
  private lastChange: number
  private fails: Record<string, number> = {}
  private slowTill = new Map<string, number>()
  private again = new Set<string>()
  /** 사람이 차이를 보고 고르는 중인 연결 — 그동안 저절로 바꾸지 않음 */
  picking: string | null = null
  constructor(now: number) { this.lastChange = now }

  /** 지금 살피는 간격 */
  every(now: number): number { const b = probeEvery(now - this.lastChange); return this.still >= CALM_AFTER ? Math.max(b, CALM_EVERY) : b }
  private opts(now: number, viewers: number): LiveOpts { return { every: this.every(now), viewers, soon: this.soon } }
  private wake(now: number) { for (const [k, t] of this.slowTill) if (t <= now) { this.slowTill.delete(k); this.seen.slow.delete(k); this.fails[k] = 0 } }
  /** 다음에 살필 때까지 (ms) */
  wait(links: readonly FigmaLink[], now: number, viewers = 1): number { this.wake(now); return nextCheck(links, this.seen, now, this.opts(now, viewers)) }
  /** 지금 직접 읽을 연결 (없으면 null) — 부르면 읽은 것으로 셈 */
  turn(links: readonly FigmaLink[], now: number, viewers = 1): { link: FigmaLink; since: string | null } | null {
    this.wake(now)
    const n = liveNext(links, this.seen, now, this.opts(now, viewers))
    if (!n.link || n.wait > 0) return null
    const key = n.link.key, mine = links.filter(l => l.key === key)
    this.seen.asked = [...this.seen.asked.filter(t => now - t < 60_000), now]
    this.seen.last[key] = now
    this.soon = false
    // 같은 파일을 여러 번 이었으면 가장 먼저 맞춘 것을 기준으로 · 한 번 더 확인할 것이 있으면 시각과 상관없이 구조를 받음
    const since = mine.some(l => !l.modified || (l.auto && this.again.has(l.stamp))) ? null : mine.map(l => l.modified!).sort((a, b) => Date.parse(a) - Date.parse(b))[0]
    return { link: n.link, since }
  }
  /** 직접 읽음 · viewer = 열쇠 주인이 '보기'뿐(한 달 몇 번) → 앞으로 가벼운 시각으로만 */
  read(key: string, viewer: boolean) { this.fails[key] = 0; if (viewer) { this.slowTill.delete(key); this.seen.slow.add(key) } }
  /** 직접 못 읽음 */
  failed(key: string, now: number) {
    this.fails[key] = (this.fails[key] ?? 0) + 1
    if (this.fails[key] >= 2) { this.seen.slow.add(key); this.slowTill.set(key, now + SLOW_RETRY_MS) }
  }
  slow(key: string): LinkSeen['slow'] { return !this.seen.slow.has(key) ? null : this.slowTill.has(key) ? 'fail' : 'viewer' }
  /** 이 연결을 맞춰야 하나: 피그마가 바뀌었거나, 방금 받은 것을 한 번 더 확인할 차례 */
  wants(l: FigmaLink, touched: string | null | undefined): boolean { return needsSync(l, touched) || (l.auto && !!touched && this.again.has(l.stamp)) }
  /** 저절로 맞출 차례인가 (최소 간격 · 쉬는 중을 지킴) */
  due(l: FigmaLink, touched: string | null | undefined, now: number): boolean {
    if (!l.auto || this.picking === l.stamp || onHold(l, now) || !this.wants(l, touched)) return false
    const s = l.synced_at ? Date.parse(l.synced_at) : NaN
    return !Number.isFinite(s) || now - s >= liveGap(l.nodes.length)
  }
  /** 이 연결을 실제로 살피는 간격: 보는 사람 수 · 이어 둔 파일 수 · 프레임 수만큼 나눠 씀 (화면에 적는 값) */
  pace(l: FigmaLink, links: readonly FigmaLink[], now: number, viewers = 1): number {
    const files = new Set(links.filter(v => v.auto && !this.seen.slow.has(v.key)).map(v => v.key)).size
    return Math.max(this.every(now) * Math.max(1, viewers) * Math.max(1, files), syncCost(l.nodes.length) * 3_000)
  }
  moved(now: number) { this.lastChange = now }
  /** 맞춘 뒤: 바뀐 것이 있었으면 간격을 되돌리고 한 번 더 확인 · 확인하느라 받은 것은 '그대로'로 세지 않음 */
  synced(stamp: string, changed: boolean, now: number) {
    if (changed) { this.still = 0; this.lastChange = now; this.again.add(stamp) }
    else if (!this.again.delete(stamp)) this.still++
  }
  /** 사람이 누르거나 창으로 돌아옴 → 다시 15초마다 */
  back(now: number) { this.soon = true; this.still = 0; this.lastChange = now }
  /** 사람이 '지금 맞추기'를 누른 뒤 (방금 읽었으니 바로 또 묻지는 않음) */
  pressed(now: number) { this.still = 0; this.lastChange = now }
}

export interface LinkState { tone: 'live' | 'busy' | 'pause' | 'error' | 'off'; label: string; why: string }
/** 연결 패널에 적는 지금 상태 한 가지 (급한 것부터) */
export function linkState(l: FigmaLink, s: LinkSeen | undefined, o: { now: number; busy?: boolean; bridged?: boolean; online?: boolean; picking?: boolean }): LinkState {
  if (o.busy) return { tone: 'busy', label: '맞추는 중', why: '피그마에서 받고 있습니다.' }
  if (o.online === false) return { tone: 'pause', label: '잠시 멈춤', why: '인터넷이 끊겼습니다. 다시 이어지면 저절로 확인합니다.' }
  if (o.bridged) return { tone: 'live', label: '양방향', why: '플러그인으로 바로 주고받고 있습니다.' }
  if (o.picking) return { tone: 'pause', label: '잠시 멈춤', why: '차이를 고르는 동안 저절로 바꾸지 않습니다.' }
  const hold = holdLabel(l.hold, o.now)
  if (hold) return { tone: 'pause', label: '잠시 멈춤', why: `피그마 요청 한도에 걸렸습니다. ${hold} 확인합니다.` }
  if (s?.error) return { tone: 'error', label: '오류', why: `${s.error.text}${l.auto ? ' 저절로 다시 해 봅니다.' : ''}` }
  if (!l.auto) return { tone: 'off', label: '자동 꺼짐', why: '바뀌면 알려만 드립니다. 넣으려면 ‘지금 맞추기’를 누르세요.' }
  if (s?.slow === 'viewer') return { tone: 'pause', label: '느리게 확인', why: '이 파일은 보기 권한뿐이라 피그마가 저장한 뒤에야 알 수 있습니다. 1분 넘게 걸릴 수 있습니다.' }
  if (s?.slow === 'fail') return { tone: 'pause', label: '느리게 확인', why: '피그마를 잇따라 읽지 못했습니다. 5분 안에 다시 바로 확인합니다.' }
  return { tone: 'live', label: '실시간', why: `${Math.round((s?.every ?? 15_000) / 1000)}초마다 확인합니다.` }
}
/** 시각: 오늘이면 시:분:초, 아니면 월.일 시:분 */
export function clock(at: number | string | null | undefined, now = Date.now()): string {
  const t = typeof at === 'string' ? Date.parse(at) : at ?? NaN
  if (!Number.isFinite(t)) return '아직 없음'
  const d = new Date(t), n = new Date(now), p = (v: number) => String(v).padStart(2, '0')
  return d.toDateString() === n.toDateString() ? `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` : `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
