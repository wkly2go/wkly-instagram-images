// 화이트보드 ↔ 피그마 페이지 연결 (2026-12-19 대표 '피그마 페이지 바로 연결할 수 있도록 만들고 연동 되도록')
//  - 보드에 피그마 파일의 한 페이지(또는 고른 프레임)를 이어 두고, 피그마가 바뀌면 보드의 그 요소들을 다시 맞춘다.
//  - 방향은 피그마 → 보드 하나뿐(피그마 열쇠가 읽기 전용이고 피그마 공개 API 에 쓰기가 없음). 피그마 원본은 바뀌지 않는다.
//  - 보드에서 사람이 고친 요소는 그대로 둔다(지문 비교) · 보드에 새로 얹은 요소는 건드리지 않는다.
//  - 순수 규칙만 (시험 tests/figma-link.test.ts) — 받아 오기 · 그리기는 편집기가 함.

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
  /** 피그마가 바뀌면 보드를 열어 둔 화면이 저절로 맞춤 */
  auto: boolean
  by?: string | null
}

export interface LinkFrame { id: string; name: string; type: string; page: string; w: number; h: number }

/** 한 번에 잇는 프레임 수 (요소 · 그림이 많아 저장이 무거워지지 않게) */
export const LINK_MAX_FRAMES = 30
/** 저절로 맞추는 최소 간격 (피그마에서 계속 고치는 동안 쉬지 않고 받아 오지 않게) */
export const LINK_AUTO_GAP_MS = 10 * 60_000
export const LINK_MAX = 6

const safe = (s: string) => s.replace(/[^0-9a-z]/gi, '_')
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
  const s = link.synced_at ? Date.parse(link.synced_at) : NaN
  return !Number.isFinite(s) || now - s >= LINK_AUTO_GAP_MS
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
      auto: r.auto !== false, by: typeof r.by === 'string' ? r.by : null,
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
  points?: readonly (readonly [number, number])[]; customData?: Record<string, unknown> | null; updated?: number
}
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
/** 받아 온 요소에 지문을 붙임 (맞춘 뒤 사람이 고쳤는지 알아보려고) */
export function stampIncoming<T extends LEl>(incoming: readonly T[]): T[] {
  const frames = new Map(incoming.filter(e => e.type === 'frame').map(e => [e.id, e]))
  return incoming.map(e => ({ ...e, customData: { ...(e.customData ?? {}), fg: fingerprint(e, e.frameId ? frames.get(e.frameId) : null) } }))
}
/** 보드에서 프레임을 옮겨 두었으면 새로 받은 그 프레임과 안의 것도 같은 자리로 */
export function followMovedFrames<T extends LEl>(current: readonly LEl[], incoming: readonly T[]): T[] {
  const cur = new Map(current.filter(e => e.type === 'frame' && !e.isDeleted).map(e => [e.id, e]))
  const delta = new Map<string, { dx: number; dy: number }>()
  for (const f of incoming) if (f.type === 'frame') { const c = cur.get(f.id); if (c && (r0(c.x) !== r0(f.x) || r0(c.y) !== r0(f.y))) delta.set(f.id, { dx: c.x - f.x, dy: c.y - f.y }) }
  if (!delta.size) return incoming as T[]
  return incoming.map(e => { const d = delta.get(e.type === 'frame' ? e.id : e.frameId ?? ''); return d ? { ...e, x: e.x + d.dx, y: e.y + d.dy } : e })
}

export interface SyncStats { added: number; updated: number; removed: number; kept: number; same: number }

/**
 * 보드 요소(current · 지운 것 포함)에 이 연결의 새 요소(incoming · 지문 붙인 것)를 맞춘 결과.
 *  - 그대로인 것은 손대지 않음(버전도 그대로) · 피그마에서 바뀐 것은 같은 id 로 갈아 끼움(버전 +1)
 *  - 피그마에서 없어진 것은 지움 표시 · 새로 생긴 것은 맨 뒤에
 *  - 보드에서 사람이 고쳤거나 지운 것은 그대로 둠(overwrite 면 피그마 내용으로)
 *  - 이 연결에서 오지 않은 요소는 건드리지 않음
 */
export function planSync<T extends LEl>(current: readonly T[], incoming: readonly T[], stamp: string, o: { overwrite?: boolean; now?: number; nonce?: () => number } = {}): { elements: T[]; stats: SyncStats } {
  const prefix = linkPrefix(stamp)
  const now = o.now ?? Date.now()
  const nonce = o.nonce ?? (() => Math.floor(Math.random() * 2_000_000_000) + 1)
  const inc = new Map(incoming.map(e => [e.id, e]))
  const curFrames = new Map(current.filter(e => e.type === 'frame').map(e => [e.id, e]))
  const stats: SyncStats = { added: 0, updated: 0, removed: 0, kept: 0, same: 0 }
  const seen = new Set<string>()
  const out: T[] = []
  for (const e of current) {
    if (!e.id.startsWith(prefix)) { out.push(e); continue }
    seen.add(e.id)
    const fresh = inc.get(e.id)
    const was = typeof e.customData?.fg === 'string' ? (e.customData.fg as string) : null
    const mine = !e.isDeleted && was !== null && fingerprint(e, e.frameId ? curFrames.get(e.frameId) : null) !== was
    // 보드에서 지운 것(지움 표시가 남아 있는 동안)도 사람이 고친 것으로 봄
    const edited = e.type !== 'frame' && (mine || (!!e.isDeleted && !!fresh && !e.customData?.fgGone))
    if (edited && !o.overwrite) { stats.kept++; out.push(e); continue }
    if (!fresh) {
      if (e.isDeleted) { out.push(e); continue }
      stats.removed++
      out.push({ ...e, isDeleted: true, customData: { ...(e.customData ?? {}), fgGone: true }, version: e.version + 1, versionNonce: nonce(), updated: now })
      continue
    }
    const next = fresh.customData?.fg as string | undefined
    const moved = e.type === 'frame' && (r0(e.x) !== r0(fresh.x) || r0(e.y) !== r0(fresh.y))
    if (!e.isDeleted && !mine && was !== null && was === next && !moved) { stats.same++; out.push(e); continue }
    stats.updated++
    out.push({ ...fresh, version: e.version + 1, versionNonce: nonce(), updated: now })
  }
  for (const e of incoming) if (!seen.has(e.id)) { stats.added++; out.push(e) }
  return { elements: out, stats }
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
