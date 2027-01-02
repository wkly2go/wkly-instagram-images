// 화이트보드 ↔ 피그마 페이지 연결 (2026-12-19 대표 '피그마 페이지 바로 연결할 수 있도록 만들고 연동 되도록')
//  - 보드에 피그마 파일의 한 페이지(또는 고른 프레임)를 이어 두고, 피그마가 바뀌면 보드의 그 요소들을 다시 맞춘다.
//  - 여기의 방향은 피그마 → 보드(피그마 열쇠가 읽기 전용이고 피그마 공개 API 에 쓰기가 없음). 피그마 원본을 고치는 것은 양방향을 켠 연결의 플러그인뿐(figmaBridge.ts).
//  - 보드에서 사람이 고친 요소는 그대로 둔다(지문 비교) · 보드에 새로 얹은 요소는 건드리지 않는다.
//  - 순수 규칙만 (시험 tests/figma-link.test.ts) — 받아 오기 · 그리기는 편집기가 함.

import { adoptLook, lean, lookAt, lookMoves, lookShifted, settle } from './figmaLook.ts'
import { orderLike } from './figmaOrder.ts'

export interface FigmaLink {
  /** 보드 요소 id 머리(fg-<stamp>-…)에 쓰는 표 — 이 연결에서 온 요소를 가려낸다 */
  stamp: string
  url: string
  key: string
  title: string
  /** 페이지 이름 (페이지 전체 연결) — 없으면 고른 프레임만 */
  page: string | null
  /** 마지막으로 맞춘 프레임 (페이지 연결에서 페이지 이름이 바뀌었을 때의 대비 · 고른 프레임 연결의 대상) */
  nodes: { id: string; name: string }[]
  /** 피그마 좌표 → 보드 좌표 (보드 = 피그마 + ox, oy) */
  ox: number
  oy: number
  /** 마지막으로 맞춘 때의 피그마 수정 시각 (ISO) */
  modified: string | null
  synced_at: string | null
  /** 마지막으로 보드가 실제로 바뀐 때 (synced_at 은 견줘 본 때라 바뀐 것이 없어도 새로 적힘 · 2027-01-02) */
  applied_at?: string | null
  /** 피그마가 바뀌면 보드를 열어 둔 화면이 저절로 맞춤 */
  auto: boolean
  by?: string | null
  /** 피그마 요청 한도에 걸렸을 때: 이 시각(ISO)까지 저절로 맞추지 않음 */
  hold?: string | null
  /** 여러 화면이 같은 변경을 동시에 받아 오지 않게: 지금 맞추고 있는 화면 */
  claim?: { by: string; at: string } | null
  /** 양방향 연결(피그마 플러그인)의 짝 번호 — 이 번호를 아는 플러그인만 이 연결과 주고받음 (lib/figmaBridge.ts · 2027-01-02) */
  bridge?: { code: string; at: string; /** 꺼 둠 — 다시 켜면 같은 번호를 씀 */ off?: boolean } | null
}

export interface LinkFrame { id: string; name: string; type: string; page: string; w: number; h: number }

/** 한 번에 잇는 프레임 수 (요소 · 그림이 많아 저장이 무거워지지 않게) */
export const LINK_MAX_FRAMES = 30
/** 실시간 맞추기(2026-12-19): 피그마 공개 API 에는 '바뀌면 바로 알려 주는' 길이 없음(알림 webhook 은 편집이 멈춘 뒤 최대 30분).
 *  그래서 보드를 열어 둔 화면이 자주 살피고(probeEvery), 바뀌었으면 바로 받아 옴.
 *  살피는 법(2027-01-01 고침): 피그마는 편집을 30 ~ 60초마다 저장하고, 가벼운 '마지막으로 만진 시각'(meta)은 그때서야 바뀜 → 그것만 물으면 늘 늦음.
 *  파일을 직접 읽으면 저장을 기다리지 않은 지금 내용이 오므로, 실시간 연결은 파일의 구조를 직접 읽어 살핌(liveNext).
 *  내용 읽기는 피그마가 분당 10번 안팎만 허용(좌석 · 요금제에 따라 다름)하므로 프레임 수에 맞춰 간격을 둠(liveGap). */
export const LIVE_NODES_PER_CALL = 3
/** 한 번 맞추는 데 드는 '내용 읽기' 요청 수 (구조 1 + 프레임 3개마다 1) */
export function syncCost(frames: number): number { return 1 + Math.ceil(Math.max(1, frames) / LIVE_NODES_PER_CALL) }
/** 저절로 맞추는 최소 간격 — 분당 10번 한도에서 여유를 두고(요청 하나에 8초), 아무리 짧아도 20초 */
export function liveGap(frames: number): number { return Math.max(20_000, syncCost(frames) * 8_000) }
/** 얼마나 자주 살피나: 바뀐 지 10분 안이면 15초 · 한 시간 안이면 30초 · 그 뒤로는 1분 (한참 안 바뀌는 파일에 요청을 쓰지 않게) */
export function probeEvery(idleMs: number): number { return idleMs < 10 * 60_000 ? 15_000 : idleMs < 60 * 60_000 ? 30_000 : 60_000 }
/** 저절로 맞추지 않는 연결만 있을 때 살피는 간격 */
export const PROBE_MANUAL_MS = 5 * 60_000
/** 다른 화면이 방금(45초 안) 맞추기 시작했으면 기다림 */
export const CLAIM_MS = 45_000
export function claimedByOther(link: Pick<FigmaLink, 'claim'>, me: string, now = Date.now()): boolean {
  const c = link.claim
  if (!c || c.by === me) return false
  const t = Date.parse(c.at)
  return Number.isFinite(t) && now - t >= 0 && now - t < CLAIM_MS
}
/** 한도에 걸려 쉬는 중인가 */
export function onHold(link: Pick<FigmaLink, 'hold'>, now = Date.now()): boolean {
  const t = link.hold ? Date.parse(link.hold) : NaN
  return Number.isFinite(t) && t > now
}
/** 피그마가 알려 준 '몇 초 뒤 다시'(없으면 2분) → 쉬는 끝 시각. 너무 짧으면 1분, 아무리 길어도 31일 */
export function holdUntil(retrySec: number | null | undefined, now = Date.now()): string {
  const sec = Number.isFinite(Number(retrySec)) && Number(retrySec) > 0 ? Number(retrySec) : 120
  return new Date(now + Math.min(31 * 86_400, Math.max(60, sec)) * 1000).toISOString()
}
/** 쉬는 시간을 사람 말로 */
export function holdLabel(hold: string | null | undefined, now = Date.now()): string {
  const t = hold ? Date.parse(hold) : NaN
  if (!Number.isFinite(t) || t <= now) return ''
  const min = Math.ceil((t - now) / 60_000)
  if (min < 60) return `${min}분 뒤 다시`
  if (min < 48 * 60) return `${Math.ceil(min / 60)}시간 뒤 다시`
  return `${Math.ceil(min / 1440)}일 뒤 다시`
}

/** 직접 읽어 살피는 횟수의 위 끝(분당) — 내용 읽기와 같은 한도(Pro 분당 10번)를 나눠 씀 */
export const LIVE_PER_MIN = 6
/** 이 화면이 직접 살핀 기록 (저장하지 않음) */
export interface LiveSeen {
  /** 파일마다 마지막으로 직접 읽은 때 */
  last: Record<string, number>
  /** 최근에 직접 읽은 때들 */
  asked: number[]
  /** 직접 읽지 않을 파일: 열쇠 주인이 '보기'뿐이라 한 달 몇 번만 되거나, 거듭 못 읽은 파일 → 가벼운 시각으로만 */
  slow: Set<string>
}
export const newLiveSeen = (): LiveSeen => ({ last: {}, asked: [], slow: new Set() })
export interface LiveOpts {
  /** 살피는 간격 (probeEvery) */
  every: number
  /** 같은 보드를 보고 있는 사람 수 — 나눠서 살핌 */
  viewers?: number
  /** 창으로 막 돌아옴: 간격을 기다리지 않음 (맞추기 간격 · 분당 횟수는 지킴) */
  soon?: boolean
}
/** 다음에 직접 읽어 살필 연결과 그때까지 남은 시간(ms) — 실시간 연결이 없으면 link 가 null */
export function liveNext(links: readonly FigmaLink[], seen: LiveSeen, now: number, o: LiveOpts): { link: FigmaLink | null; wait: number } {
  const asked = seen.asked.filter(t => now - t < 60_000)
  const lastAny = asked.length ? Math.max(...asked) : Math.max(0, ...Object.values(seen.last))
  let all = lastAny + (o.soon ? 5_000 : o.every * Math.max(1, o.viewers ?? 1))
  if (asked.length >= LIVE_PER_MIN) all = Math.max(all, asked.slice().sort((a, b) => a - b)[asked.length - LIVE_PER_MIN] + 60_000)
  let best: FigmaLink | null = null, at = Infinity
  for (const l of links) {
    if (!l.auto || onHold(l, now) || seen.slow.has(l.key)) continue
    const s = l.synced_at ? Date.parse(l.synced_at) : NaN
    const gap = liveGap(l.nodes.length)
    // 프레임이 많으면 한 번 맞추는 데 요청이 많이 드니 살피기를 그만큼 아낌
    const ready = Math.max(all, (seen.last[l.key] ?? 0) + (o.soon ? 5_000 : syncCost(l.nodes.length) * 3_000), Number.isFinite(s) ? Math.min(s, now) + gap : 0)
    if (ready < at || (ready === at && best && (seen.last[l.key] ?? 0) < (seen.last[best.key] ?? 0))) { best = l; at = ready }
  }
  return { link: best, wait: best ? Math.max(0, at - now) : Infinity }
}
/** 몇 ms 뒤에 다시 살피나 */
export function nextCheck(links: readonly FigmaLink[], seen: LiveSeen, now: number, o: LiveOpts): number {
  let ms = Math.min(PROBE_MANUAL_MS, liveNext(links, seen, now, o).wait)
  for (const l of links) {
    if (!l.auto) continue
    if (onHold(l, now)) ms = Math.min(ms, Date.parse(l.hold!) - now + 1000)
    else if (seen.slow.has(l.key)) ms = Math.min(ms, o.every)
  }
  return ms
}
export const LINK_MAX = 6

const safe = (s: string) => s.replace(/[^0-9a-z]/gi, '_')
/** 피그마 노드 id → 보드 요소 id 에 쓰는 꼴 */
export const safeNode = safe
export const linkPrefix = (stamp: string) => `fg-${stamp}-`
/** 파일 · 페이지마다 늘 같은 표 → 같은 연결을 다시 만들어도 요소 id 가 같다 */
export function linkStamp(key: string, page: string | null, nodes: readonly string[] = []): string {
  const src = `${key}|${page ?? nodes.slice().sort().join(',')}`
  let h = 5381
  for (let i = 0; i < src.length; i++) h = ((h << 5) + h + src.charCodeAt(i)) >>> 0
  return `L${h.toString(36)}`
}

/** 피그마 파일의 페이지 목록 (프레임이 있는 것만 · 나온 순서대로) */
export function pagesOf(frames: readonly LinkFrame[]): { page: string; count: number }[] {
  const out: { page: string; count: number }[] = []
  for (const f of usable(frames)) {
    const p = out.find(x => x.page === f.page)
    if (p) p.count++
    else out.push({ page: f.page, count: 1 })
  }
  return out
}
/** 잇는 대상: 섹션 자체 · 200px 보다 작은 조각(단추 · 아이콘)은 뺌 */
const usable = (frames: readonly LinkFrame[]) => frames.filter(f => f.type !== 'SECTION' && (f.w >= 200 || f.h >= 200))

/** 이번에 맞출 프레임: 페이지 연결이면 지금 그 페이지의 프레임(새로 생긴 것 포함), 페이지를 못 찾거나 프레임 연결이면 적어 둔 프레임 중 남아 있는 것 */
export function linkNodes(frames: readonly LinkFrame[], link: Pick<FigmaLink, 'page' | 'nodes'>, max = LINK_MAX_FRAMES): { nodes: LinkFrame[]; more: number; lostPage: boolean } {
  const ok = usable(frames)
  const inPage = link.page ? ok.filter(f => f.page === link.page) : []
  const lostPage = !!link.page && !inPage.length
  const want = new Set(link.nodes.map(n => n.id))
  const list = inPage.length ? inPage : ok.filter(f => want.has(f.id))
  return { nodes: list.slice(0, max), more: Math.max(0, list.length - max), lostPage }
}

/** 피그마가 마지막으로 맞춘 뒤에 바뀌었나 (1초 안쪽 차이는 같은 것으로) */
export function needsSync(link: Pick<FigmaLink, 'modified'>, touched: string | null | undefined): boolean {
  if (!touched) return false
  const t = Date.parse(touched)
  if (!Number.isFinite(t)) return false
  const m = link.modified ? Date.parse(link.modified) : NaN
  return !Number.isFinite(m) || t > m + 1000
}
/** 저절로 맞출 차례인가 */
export function autoDue(link: FigmaLink, touched: string | null | undefined, now = Date.now()): boolean {
  if (!link.auto || !needsSync(link, touched)) return false
  if (onHold(link, now)) return false
  const s = link.synced_at ? Date.parse(link.synced_at) : NaN
  return !Number.isFinite(s) || now - s >= liveGap(link.nodes.length)
}
export const laterOf = (a: string | null | undefined, b: string | null | undefined): string | null => {
  const x = a ? Date.parse(a) : NaN, y = b ? Date.parse(b) : NaN
  if (!Number.isFinite(x)) return Number.isFinite(y) ? b! : null
  if (!Number.isFinite(y)) return a!
  return x >= y ? a! : b!
}

/** 저장된 값 읽기 (모양이 어긋난 줄은 버림) */
export function readLinks(v: unknown): FigmaLink[] {
  if (!Array.isArray(v)) return []
  const out: FigmaLink[] = []
  for (const r of v as Record<string, unknown>[]) {
    if (!r || typeof r !== 'object' || typeof r.stamp !== 'string' || typeof r.url !== 'string' || typeof r.key !== 'string') continue
    if (!/^[0-9a-z]{2,24}$/i.test(r.stamp) || !/^https:\/\/([a-z0-9-]+\.)?figma\.com\//i.test(r.url)) continue
    out.push({
      stamp: r.stamp, url: r.url.slice(0, 1000), key: r.key.slice(0, 80), title: typeof r.title === 'string' ? r.title.slice(0, 200) : '',
      page: typeof r.page === 'string' && r.page ? r.page.slice(0, 200) : null,
      nodes: Array.isArray(r.nodes) ? (r.nodes as Record<string, unknown>[]).filter(n => n && typeof n.id === 'string').slice(0, 60).map(n => ({ id: String(n.id).slice(0, 40), name: typeof n.name === 'string' ? n.name.slice(0, 120) : '' })) : [],
      ox: Number.isFinite(Number(r.ox)) ? Number(r.ox) : 0, oy: Number.isFinite(Number(r.oy)) ? Number(r.oy) : 0,
      modified: typeof r.modified === 'string' ? r.modified : null, synced_at: typeof r.synced_at === 'string' ? r.synced_at : null,
      applied_at: typeof r.applied_at === 'string' && Number.isFinite(Date.parse(r.applied_at)) ? r.applied_at : null,
      auto: r.auto !== false, by: typeof r.by === 'string' ? r.by : null,
      hold: typeof r.hold === 'string' && Number.isFinite(Date.parse(r.hold)) ? r.hold : null,
      claim: r.claim && typeof r.claim === 'object' && typeof (r.claim as Record<string, unknown>).by === 'string' && typeof (r.claim as Record<string, unknown>).at === 'string'
        ? { by: String((r.claim as Record<string, unknown>).by).slice(0, 60), at: String((r.claim as Record<string, unknown>).at).slice(0, 40) } : null,
      ...(/^[0-9a-f]{64}$/.test(String((r.bridge as Record<string, unknown> | null)?.code ?? ''))
        ? { bridge: { code: String((r.bridge as Record<string, unknown>).code), at: String((r.bridge as Record<string, unknown>).at ?? '').slice(0, 40), ...((r.bridge as Record<string, unknown>).off === true ? { off: true } : {}) } } : {}),
    })
    if (out.length >= LINK_MAX) break
  }
  return out
}

// ── 보드 요소 맞추기 ──────────────────────────────────────────────

export interface LEl {
  id: string; type?: string; x: number; y: number; width: number; height: number
  version: number; versionNonce?: number; isDeleted?: boolean; frameId?: string | null
  text?: string; fontSize?: number; strokeColor?: string; backgroundColor?: string; fileId?: string | null; name?: string | null
  points?: readonly (readonly [number, number])[]; customData?: Record<string, unknown> | null; updated?: number; textAlign?: string
  roundness?: unknown
}
/** 보드에만 있는 사이 (이어 붙인 화살표 · 상자 안의 글 · 잠금 · 주소) — 피그마 내용으로 갈아 끼워도 이어 감 */
const TIES = ['startBinding', 'endBinding', 'boundElements', 'containerId', 'verticalAlign', 'elbowed', 'fixedSegments', 'startIsSpecial', 'endIsSpecial', 'link', 'locked'] as const
const r0 = (n: number | undefined) => Math.round(Number(n) || 0)

/** 요소 지문 — 프레임 안이면 프레임 기준 자리(프레임째 옮긴 것은 '고침'이 아님). 글은 폭 · 가로 자리를 뺌(글꼴을 잰 결과라 기기마다 다를 수 있음) */
export function fingerprint(e: LEl, frame?: { x: number; y: number } | null): string {
  const fx = frame ? frame.x : 0, fy = frame ? frame.y : 0
  if (e.type === 'frame') return `F|${r0(e.width)}x${r0(e.height)}|${e.name ?? ''}`
  if (e.type === 'text') return `T|${r0(e.y - fy)}|${Math.round((Number(e.fontSize) || 0) * 10)}|${e.strokeColor ?? ''}|${e.text ?? ''}`
  const box = `${r0(e.x - fx)},${r0(e.y - fy)},${r0(e.width)}x${r0(e.height)}`
  if (e.type === 'image') return `I|${box}|${e.fileId ?? ''}`
  if (e.type === 'line' || e.type === 'arrow') return `L|${box}|${e.strokeColor ?? ''}|${(e.points ?? []).map(p => `${r0(p[0])}:${r0(p[1])}`).join(' ')}`
  return `S|${e.type ?? ''}|${box}|${e.backgroundColor ?? ''}|${e.strokeColor ?? ''}`
}
/** 이 연결에서 부르는 번호: 피그마에서 온 것은 요소 id 그대로 · 보드에서 그려 피그마에 만든 것은 customData.fgAs (요소 id 를 바꾸면 보드의 되돌리기가 그 요소를 못 찾음).
 *  보드에서 복사하면 표시도 따라가므로 적힌 요소 id 가 자기 것일 때만 */
export function linkId(e: LEl): string {
  const a = e.customData?.fgAs as { as?: unknown; el?: unknown } | undefined
  return a && a.el === e.id && typeof a.as === 'string' ? a.as : e.id
}
/** 글의 가로 기준 자리(프레임 기준): 왼쪽 · 가운데 · 오른쪽 맞춤에 따라 — 글 폭은 기기마다 조금 달라 지문에는 없고 여기로 따로 봄 */
export function textAnchor(e: LEl, frame?: { x: number } | null): number {
  const x = e.x - (frame?.x ?? 0), w = Number(e.width) || 0
  return Math.round((e.textAlign === 'center' ? x + w / 2 : e.textAlign === 'right' ? x + w : x) * 10) / 10
}
const ANCHOR_GAP = 1.5
/** 사람이 옆으로 옮긴 글인가 (표시가 없는 예전 요소는 모름 → 아니오) */
export function anchorMoved(e: LEl, frame?: { x: number } | null): boolean {
  return e.type === 'text' && typeof e.customData?.fga === 'number' && Math.abs(textAnchor(e, frame) - e.customData.fga) > ANCHOR_GAP
}
/** 사각형 · 마름모의 모서리 반경 (값이 없는 둥근 모서리는 편집기의 기본: 짧은 변의 1/4, 32까지) · 다른 것은 null */
export function radiusOf(e: LEl): number | null {
  const r = e.roundness as { type?: number; value?: number } | null | undefined
  // 마름모의 기본 둥근 모서리는 편집기가 짧은 변의 1/4 그대로 그림
  if (e.type === 'diamond') return !r ? 0 : Math.round(r.value ?? Math.min(Number(e.width) || 0, Number(e.height) || 0) * 0.25)
  if (e.type !== 'rectangle') return null
  return !r ? 0 : Math.round(r.value ?? Math.min(32, Math.min(Number(e.width) || 0, Number(e.height) || 0) * 0.25))
}
/** 사람이 모서리를 바꾼 사각형인가 — 지문에 넣으면 이미 놓인 것이 모두 '고친 것'이 되므로 글의 자리(fga)처럼 따로 적음 (표시가 없는 예전 요소는 모름 → 아니오 · 2027-01-02) */
export function roundMoved(e: LEl): boolean { return typeof e.customData?.fgr === 'number' && radiusOf(e) !== null && radiusOf(e) !== e.customData.fgr }
/** 지문 말고 따로 보는 것이 달라졌나: 글의 가로 자리 · 사각형의 모서리 · 투명도와 각도 같은 모습 표시(figmaLook.ts) */
export const besideMoved = (e: LEl, frame?: { x: number } | null) => anchorMoved(e, frame) || roundMoved(e) || lookMoves(e).length > 0
/** 사람이 보드에서 고쳤거나 지운 것인가 — 맞추기가 건드리지 않는 것 (프레임은 지운 것만 · planSync 와 figmaDiff 가 같이 씀) */
export function handled(e: LEl, home: { x: number; y: number } | null | undefined, fresh: boolean): boolean {
  if (e.isDeleted) return fresh && !e.customData?.fgGone
  return e.type !== 'frame' && typeof e.customData?.fg === 'string' && (fingerprint(e, home) !== e.customData.fg || besideMoved(e, home))
}
/** 받아 온 요소에 지문을 붙임 (맞춘 뒤 사람이 고쳤는지 알아보려고) */
export function stampIncoming<T extends LEl>(incoming: readonly T[]): T[] {
  const frames = new Map(incoming.filter(e => e.type === 'frame').map(e => [e.id, e]))
  return incoming.map(e => restamp(e, e.frameId ? frames.get(e.frameId) : null))
}
const restamp = <T extends LEl>(e: T, frame: { x: number; y: number } | null | undefined): T => ({ ...e, customData: { ...(e.customData ?? {}), fg: fingerprint(e, frame), ...(e.type === 'text' ? { fga: textAnchor(e, frame) } : {}), ...(radiusOf(e) === null ? {} : { fgr: radiusOf(e) }) } })
/** 서버 함수로 받은 것을, 플러그인으로 더 자세히 받아 둔 보드의 것에 맞춤 (figmaLook.ts settle) */
export function settled<T extends LEl>(e: T, got: T, home: LEl | null | undefined, ghome: LEl | null | undefined): T {
  const was = e.customData?.fg
  return settle(e, got, home, ghome, typeof was === 'string' && (fingerprint(e, home) !== was || besideMoved(e, home)), v => restamp(v, ghome))
}
/** 보드에서 프레임을 옮겨 두었으면 새로 받은 그 프레임과 안의 것도 같은 자리로 */
export function followMovedFrames<T extends LEl>(current: readonly LEl[], incoming: readonly T[]): T[] {
  const cur = new Map(current.filter(e => e.type === 'frame' && !e.isDeleted).map(e => [e.id, e]))
  const delta = new Map<string, { dx: number; dy: number }>()
  for (const f of incoming) if (f.type === 'frame') { const c = cur.get(f.id); if (c && (r0(c.x) !== r0(f.x) || r0(c.y) !== r0(f.y))) delta.set(f.id, { dx: c.x - f.x, dy: c.y - f.y }) }
  if (!delta.size) return incoming as T[]
  return incoming.map(e => { const d = delta.get(e.type === 'frame' ? e.id : e.frameId ?? ''); return d ? { ...e, x: e.x + d.dx, y: e.y + d.dy } : e })
}

const NONE: ReadonlySet<string> = new Set()
export interface SyncStats { added: number; updated: number; removed: number; kept: number; same: number }

/**
 * 보드 요소(current · 지운 것 포함)에 이 연결의 새 요소(incoming · 지문 붙인 것)를 맞춘 결과.
 *  - 그대로인 것은 손대지 않음(버전도 그대로) · 피그마에서 바뀐 것은 같은 id 로 갈아 끼움(버전 +1)
 *  - 피그마에서 없어진 것은 지움 표시 · 새로 생긴 것은 맨 뒤에
 *  - 보드에서 사람이 고쳤거나 지운 것은 그대로 둠(overwrite 면 피그마 내용으로)
 *  - 이 연결에서 오지 않은 요소는 건드리지 않음
 *  - 양방향(2027-01-02): accept = 피그마에 보낸 것이라 받은 내용으로 갈아 끼움 · scope = 이번에 받은 프레임의 것만 · keepDead = 보드에서 지운 프레임은 되살리지 않음
 */
export function planSync<T extends LEl>(current: readonly T[], incoming: readonly T[], stamp: string, o: { overwrite?: boolean; now?: number; nonce?: () => number; accept?: ReadonlySet<string>; scope?: (id: string) => boolean; keepDead?: boolean; /** 겹침 순서를 피그마의 것으로 확정할 것 (안 넘기면 accept) · 방금 피그마에 만든 것 */ acceptZ?: ReadonlySet<string>; /** 보내지 않고 쥐고 있는 앞뒤 */ heldZ?: { has(id: string): boolean }; made?: ReadonlySet<string>; /** incoming 이 고른 것뿐일 때 피그마의 전체 (프레임 자리 · 겹침 순서를 재는 데만) */ whole?: readonly LEl[] } = {}): { elements: T[]; stats: SyncStats } {
  const prefix = linkPrefix(stamp)
  const now = o.now ?? Date.now()
  const nonce = o.nonce ?? (() => Math.floor(Math.random() * 2_000_000_000) + 1)
  const inc = new Map(incoming.map(e => [e.id, e]))
  const incFrames = new Map((o.whole ?? incoming).filter(e => e.type === 'frame').map(e => [e.id, e as LEl]))
  const curFrames = new Map(current.filter(e => e.type === 'frame').map(e => [e.id, e]))
  const stats: SyncStats = { added: 0, updated: 0, removed: 0, kept: 0, same: 0 }
  const seen = new Set<string>()
  const out: T[] = []
  for (const e of current) {
    const lid = linkId(e)
    if (!lid.startsWith(prefix)) { out.push(e); continue }
    seen.add(lid)
    if ((o.scope && !o.scope(lid)) || (o.keepDead && e.type === 'frame' && e.isDeleted && !e.customData?.fgGone)) { out.push(e); continue }
    const home = e.frameId ? curFrames.get(e.frameId) : null
    const got0 = inc.get(lid), got = got0 && settled(e, got0, home, got0.frameId ? incFrames.get(got0.frameId) : null)
    // 보드에서 그린 것은 요소 id 와 표시를 이어 감 · 양방향에서는 보드의 묶음(그룹)도
    const held = e as unknown as { groupIds?: readonly string[] }
    const fresh = got && { ...got, ...(lid === e.id ? {} : { id: e.id, customData: { ...(got.customData ?? {}), fgAs: e.customData?.fgAs } }), ...(o.keepDead && held.groupIds?.length ? { groupIds: held.groupIds } : {}) }
    if (fresh && typeof e.customData?.fgz === 'number') (fresh as LEl).customData = { ...(fresh.customData ?? {}), fgz: e.customData.fgz, ...(typeof e.customData.fgzf === 'string' ? { fgzf: e.customData.fgzf } : e.frameId ? { fgzf: e.frameId } : {}) }
    // 같은 그림이면 보드에서 자른 자리 · 꾸민 모양은 그대로
    if (fresh && got?.type === 'image' && e.type === 'image' && got.fileId === e.fileId) {
      for (const k of ['crop', 'scale', 'roundness'] as const) if (k in e) (fresh as Record<string, unknown>)[k] = (e as Record<string, unknown>)[k]
      if (e.customData?.photo) (fresh as LEl).customData = { ...(fresh.customData ?? {}), photo: e.customData.photo }
    }
    if (fresh && got?.type === e.type) for (const k of TIES) { const v = (e as Record<string, unknown>)[k]; if (v !== undefined && v !== null && v !== false) (fresh as Record<string, unknown>)[k] = v }
    const was = typeof e.customData?.fg === 'string' ? (e.customData.fg as string) : null
    const mine = !e.isDeleted && was !== null && (fingerprint(e, home) !== was || besideMoved(e, home))
    // 보드에서 지운 것(지움 표시가 남아 있는 동안 · 프레임도)은 사람이 고친 것으로 봄
    const edited = handled(e, home, !!fresh)
    // 지웠다가 보드에서 되살린 것: '피그마에서도 숨긴 것' 표시를 뗌 — 남겨 두면 다시 지웠을 때 피그마로 가지 않음
    const back = !!fresh && !e.isDeleted && !!e.customData?.fgGone
    if (edited && !o.overwrite && !o.accept?.has(e.id)) { stats.kept++; out.push(back ? { ...e, customData: { ...(e.customData ?? {}), fgGone: undefined }, version: e.version + 1, versionNonce: nonce(), updated: now } : e); continue }
    if (!fresh) {
      if (e.isDeleted) { out.push(o.accept?.has(e.id) && !e.customData?.fgGone ? { ...e, customData: { ...(e.customData ?? {}), fgGone: true }, version: e.version + 1, versionNonce: nonce(), updated: now } : e); continue }
      stats.removed++
      out.push({ ...e, isDeleted: true, customData: { ...(e.customData ?? {}), fgGone: true }, version: e.version + 1, versionNonce: nonce(), updated: now })
      continue
    }
    const next = fresh.customData?.fg as string | undefined
    const moved = e.type === 'frame' && (r0(e.x) !== r0(fresh.x) || r0(e.y) !== r0(fresh.y))
    const slid = typeof e.customData?.fga === 'number' && typeof fresh.customData?.fga === 'number' && Math.abs(e.customData.fga - fresh.customData.fga) > ANCHOR_GAP
      || typeof e.customData?.fgr === 'number' && typeof fresh.customData?.fgr === 'number' && e.customData.fgr !== fresh.customData.fgr
      || lookShifted(lookAt(e), fresh ? lookAt(fresh) : null)
      // 피그마에서 다른 슬라이드의 같은 자리로 옮긴 것 (보드에서 옮긴 것은 적어 둔 슬라이드와 달라 여기 들지 않음)
      || (typeof e.customData?.fgzf === 'string' && e.customData.fgzf === e.frameId && !!fresh.frameId && fresh.frameId !== e.frameId)
    if (!e.isDeleted && !mine && was !== null && was === next && !moved && !slid) {
      const patch: Record<string, unknown> = {}, mark: Record<string, unknown> = {}
      // 가로 기준 자리 표시가 없는 예전 글: 내용은 그대로 두고 표시만 붙임
      if (e.type === 'text' && typeof e.customData?.fga !== 'number' && typeof fresh.customData?.fga === 'number') { patch.x = fresh.x; patch.width = fresh.width; mark.fga = fresh.customData.fga }
      // 모서리 표시가 없는 예전 사각형: 보드에서 값을 정한 적이 있으면 그것을 두고(고친 것으로 봄), 아니면 피그마의 모서리로
      //  피그마는 둥근데 보드는 각진 것은 누가 바꿨는지 알 수 없음(사람이 0 으로 · 그 뒤 피그마에서 둥글게) → 모르는 채로 두고 아무것도 바꾸지 않음. 피그마에서 그 요소가 바뀔 때 함께 맞춰짐
      if (typeof fresh.customData?.fgr === 'number' && typeof e.customData?.fgr !== 'number' && (e.roundness || fresh.customData.fgr === 0)) {
        const own = typeof (e.roundness as { value?: number } | null | undefined)?.value === 'number' && radiusOf(e) !== fresh.customData.fgr
        if (!own) patch.roundness = fresh.roundness
        mark.fgr = fresh.customData.fgr
      }
      // 그림의 내용 표(fgs)만 달라짐: 모양은 그대로 두고 표만 새로
      if (typeof fresh.customData?.fgs === 'string' && fresh.customData.fgs !== e.customData?.fgs) mark.fgs = fresh.customData.fgs
      // 투명도 · 선 굵기 … 표시가 없는 예전 것 (figmaLook.ts)
      const look = adoptLook(e, fresh)
      if (back) mark.fgGone = undefined
      out.push(look || Object.keys(patch).length || Object.keys(mark).length ? { ...e, ...patch, ...(look ?? {}), customData: { ...((look?.customData ?? e.customData) ?? {}), ...mark }, version: e.version + 1, versionNonce: nonce(), updated: now } : e)
      stats.same++
      continue
    }
    stats.updated++
    out.push({ ...fresh, version: e.version + 1, versionNonce: nonce(), updated: now })
  }
  // 보드에서 지운 프레임에 피그마가 새로 만든 것은 넣지 않음 (프레임 없이 떠 있게 됨)
  const dead = new Set(out.filter(e => e.type === 'frame' && e.isDeleted && !e.customData?.fgGone).map(e => e.id))
  const added = new Set(o.made)
  for (const e of incoming) if (!seen.has(e.id) && !dead.has(e.frameId ?? '')) { stats.added++; out.push(lean(e)); added.add(e.id) }
  // 겹침 순서 (figmaOrder.ts)
  const all = o.overwrite ? new Set(out.map(e => e.id)) : null
  const vers = new Map(current.map(e => [e.id, e.version]))
  const z = orderLike(out, o.whole ?? incoming, added, o.acceptZ ?? all ?? o.accept ?? NONE, o.whole ? o.accept ?? NONE : null, (e, p) => { const v = vers.get(e.id); return { ...e, ...p, ...(v === undefined || e.version !== v ? {} : { version: v + 1, versionNonce: nonce(), updated: now }) } }, o.heldZ)
  stats.updated += z.moved
  return { elements: z.elements as T[], stats }
}

/** 그림 내용이 바뀌면 파일 id 도 바뀌게 하는 짧은 표 (같은 id 의 파일은 다시 올리지 않으므로) */
export function imageTag(data: string): string {
  let h = 2166136261 ^ data.length
  // 홀수 간격으로 훑고(되풀이되는 무늬에 걸리지 않게) 끝 64자는 모두 봄
  const step = Math.max(1, Math.floor(data.length / 4096)) | 1
  const mix = (c: number) => { h ^= c; h = Math.imul(h, 16777619) >>> 0 }
  for (let i = 0; i < data.length; i += step) mix(data.charCodeAt(i))
  for (let i = Math.max(0, data.length - 64); i < data.length; i++) mix(data.charCodeAt(i))
  return h.toString(36)
}

export function syncSummary(s: SyncStats): string {
  const parts = [s.added && `새로 ${s.added}`, s.updated && `바뀜 ${s.updated}`, s.removed && `없어짐 ${s.removed}`, s.kept && `보드에서 고친 ${s.kept}개는 그대로`].filter(Boolean)
  return parts.length ? parts.join(' · ') : '바뀐 것이 없습니다'
}
export { safe as figmaSafeId }

/** 피그마 요청 한도 오류인가 (figmaApi 의 FigmaLimitError — 여기서는 모양만 봄) */
export function limitOf(e: unknown): { retry: number; low: boolean } | null {
  const r = e as { retry?: unknown; low?: unknown } | null
  return r && typeof r === 'object' && typeof r.retry === 'number' && Number.isFinite(r.retry) ? { retry: r.retry, low: r.low === true } : null
}
/** 실시간 맞추기에서 다시 받지 않을 그림: 보드에 이미 있는 이 연결의 그림 요소 → 노드 id(안전한 꼴) : 파일 id */
export function keptImages(all: readonly LEl[], stamp: string, has: (fileId: string) => boolean): Map<string, string> {
  const prefix = linkPrefix(stamp)
  const out = new Map<string, string>()
  for (const e of all) {
    if (out.size >= 400) break
    const lid = linkId(e)
    if (e.type !== 'image' || !e.fileId || !lid.startsWith(prefix) || !has(e.fileId)) continue
    out.set(lid.slice(prefix.length), e.fileId)
  }
  return out
}
/** 보드에 있는 그림마다 받을 때의 내용 표 — 서버가 지금 피그마의 표와 견줘, 달라진 그림만 다시 보냄 (표가 없는 예전 그림은 한 번 다시 받음) */
export function keptSigs(all: readonly LEl[], stamp: string): Record<string, string> {
  const prefix = linkPrefix(stamp), out: Record<string, string> = {}
  for (const e of all) if (e.type === 'image' && linkId(e).startsWith(prefix) && typeof e.customData?.fgs === 'string') out[linkId(e).slice(prefix.length)] = e.customData.fgs
  return out
}
/** 지금 실시간으로 살피는 연결이 있나 (단추의 '실시간' 표시) */
export function liveCount(links: readonly FigmaLink[], now = Date.now()): number { return links.filter(l => l.auto && !onHold(l, now)).length }
