// 협업 화이트보드 (로드맵 3단계 · 2026-11-20) — 그림 자료를 다루는 순수 함수만 (시험: tests/board.test.ts)
//  - 그림(scene)은 Excalidraw 요소 배열 + 붙인 사진 목록. 사진 본문(dataURL)은 DB 에 넣지 않고 보관함 경로만 적는다.
//  - 동시 편집: 같은 요소를 두 사람이 고치면 version 이 큰 쪽(같으면 versionNonce 가 작은 쪽)을 남긴다(요소별 합치기).

/** 요소에서 우리가 보는 칸만 (Excalidraw 요소는 이 밖에도 칸이 많지만 그대로 실어 나름) */
export interface BoardElement { id: string; version: number; versionNonce: number; isDeleted?: boolean; type?: string; fileId?: string | null; [k: string]: unknown }
/** 보관함에 올린 사진 한 장 (dataURL 대신 경로) */
export interface BoardFileRef { id: string; mimeType: string; path: string; created: number }
export interface BoardScene { elements: BoardElement[]; files: Record<string, BoardFileRef>; background?: string }

/** 보드에 넣을 수 있는 웹 임베드 주소: 영상 · 피그마만 (서버 collab-board/board.ts EMBED_OK 와 같아야 함 — 시험이 확인) */
export const EMBED_OK = /^https:\/\/([a-z0-9-]+\.)*(youtube\.com|youtu\.be|vimeo\.com|figma\.com)\//i

/** 받은 요소에서 위험한 것을 뺌 (바꿀 것이 없으면 받은 그대로 돌려줌)
 *  - 만든 웹 페이지 틀(customData.generationData 의 HTML): 편집기가 그 안의 스크립트를 돌리므로 지움
 *  - 웹 임베드(embeddable): 영상 · 피그마 주소가 아니면 주소를 비움 (빈 틀만 남음) */
export function safeElement(e: BoardElement): BoardElement {
  let out = e
  const cd = e.customData as Record<string, unknown> | null | undefined
  if (cd && typeof cd === 'object' && 'generationData' in cd) {
    const { generationData: _drop, ...rest } = cd
    out = { ...out, customData: rest }
  }
  if (e.type === 'embeddable' && e.link != null && !(typeof e.link === 'string' && EMBED_OK.test(e.link))) out = { ...out, link: null }
  return out
}

/** DB 에서 읽은 값을 안전하게 그림 자료로 (모양이 틀린 줄은 버림 · 위험한 틀은 뺌) */
export function readScene(raw: unknown): BoardScene {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const elements = Array.isArray(o.elements)
    ? (o.elements as unknown[]).filter((e): e is BoardElement => !!e && typeof e === 'object' && typeof (e as BoardElement).id === 'string' && typeof (e as BoardElement).version === 'number').map(safeElement)
    : []
  const files: Record<string, BoardFileRef> = {}
  if (o.files && typeof o.files === 'object')
    for (const [k, v] of Object.entries(o.files as Record<string, unknown>)) {
      const f = v as BoardFileRef
      if (f && typeof f.path === 'string' && typeof f.mimeType === 'string') files[k] = { id: k, mimeType: f.mimeType, path: f.path, created: Number(f.created) || 0 }
    }
  return { elements, files, background: typeof o.background === 'string' ? o.background : undefined }
}

/** 요소별 합치기: 두 쪽에 다 있으면 더 새 판, 한쪽에만 있으면 그대로 */
export function mergeElements(mine: readonly BoardElement[], theirs: readonly BoardElement[]): BoardElement[] {
  const out = new Map<string, BoardElement>()
  for (const e of theirs) out.set(e.id, e)
  for (const e of mine) {
    const t = out.get(e.id)
    if (!t || e.version > t.version || (e.version === t.version && e.versionNonce < t.versionNonce)) out.set(e.id, e)
  }
  // 순서: index(위아래 자리)를 따름 — 예전엔 내 쪽에만 있는 것을 늘 맨 뒤에 붙여, 뒤에 깐 사진이 글을 덮었음 (Excalidraw 는 받은 차례대로 index 를 새로 매길 뿐 다시 정렬하지 않음 · 2026-12-26)
  const theirIds = new Set(theirs.map(e => e.id))
  const order = [...theirs.map(e => e.id), ...mine.filter(e => !theirIds.has(e.id)).map(e => e.id)]
  const list = order.map(id => out.get(id)!).filter(Boolean)
  // 서버가 만든 그림(AI · 피그마)은 index 가 차례와 어긋날 수 있어, 그때는 예전 방식 그대로
  const key = (e: BoardElement) => (typeof e.index === 'string' ? e.index : null)
  let last = ''
  for (const e of theirs) { const k = key(e); if (k === null) continue; if (k < last) return list; last = k }
  last = ''
  const keyed = list.map((e, i) => { const k = key(e) ?? last; last = k; return { e, k, i } })
  return keyed.sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.i - b.i)).map(v => v.e)
}

/** 바뀌었는지 빠르게 보는 표시 (요소 id · version 합) — 같으면 저장할 것이 없음 */
export function sceneSignature(elements: readonly Pick<BoardElement, 'id' | 'version'>[]): string {
  let h = 0
  for (const e of elements) {
    const s = `${e.id}:${e.version}`
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  }
  return `${elements.length}:${h}`
}

/** 쓰는 사진 — 보정 · 모양을 바꾼 사진은 그 원본(customData.photo.src)도 함께 (되돌리거나 다시 고칠 때 씀 · 2026-12-26) */
export function usedFiles(elements: readonly BoardElement[]): Set<string> {
  const out = new Set<string>()
  for (const e of elements) {
    if (e.isDeleted || !e.fileId) continue
    out.add(e.fileId as string)
    const src = (e.customData as { photo?: { src?: unknown } } | null | undefined)?.photo?.src
    if (typeof src === 'string' && src) out.add(src)
  }
  return out
}

/** 저장할 그림: 지운 요소는 30일 지난 것만 버리지 않고 그대로 두되(합치기에 필요), 쓰는 사진만 남김 */
export function sceneForSave(elements: readonly BoardElement[], files: Record<string, BoardFileRef>, background?: string, now = Date.now(), links?: readonly string[]): BoardScene {
  const used = usedFiles(elements)
  const keep: Record<string, BoardFileRef> = {}
  for (const id of used) if (files[id]) keep[id] = files[id]
  // 지운 요소는 함께 보는 사람과 합칠 때 필요해 남기되, 하루 지난 것은 버림 (2026-11-27 · 피그마를 크게 불러왔다 지워도 저장 크기가 계속 커지지 않게)
  // 단 이어 둔 피그마에서 온 것은 흔적이 없으면 새로 생긴 것으로 보고 다시 넣으므로 연결이 있는 동안 남김 (2027-01-02 · links = 이어 둔 연결의 표, 모르면 피그마에서 온 것 모두)
  const held = links?.map(s => `fg-${s}-`)
  const figma = (e: BoardElement) => {
    const c = e.customData as { fgGone?: unknown; fgAs?: { as?: unknown; el?: unknown } } | null | undefined
    const id = c?.fgAs && c.fgAs.el === e.id ? String(c.fgAs.as) : e.id
    return !c?.fgGone && (held ? held.some(p => id.startsWith(p)) : id.startsWith('fg-'))
  }
  const deadFrames = new Set(elements.filter(e => e.isDeleted && e.type === 'frame' && figma(e)).map(e => e.id))
  const alive = elements.filter(e => !e.isDeleted || typeof e.updated !== 'number' || now - (e.updated as number) < TOMBSTONE_MS || (figma(e) && !deadFrames.has(String(e.frameId ?? ''))))
  return { elements: alive, files: keep, ...(background ? { background } : {}) }
}

/** 지운 요소를 남겨 두는 시간 */
export const TOMBSTONE_MS = 24 * 3600 * 1000

/** 자동 저장 대기: 요소가 많을수록 덜 자주 (서버 쓰기 부하 · 2026-11-27 피그마 대량 불러오기 대비) */
export function saveDelay(count: number): number {
  return count < 800 ? 2000 : count < 2500 ? 5000 : 9000
}

/** 보관함 경로: <보드 id>/<파일 id>.<확장자> */
export function boardFilePath(boardId: string, fileId: string, mimeType: string): string {
  const ext = ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' } as Record<string, string>)[mimeType] ?? 'bin'
  return `${boardId}/${fileId.replace(/[^A-Za-z0-9_-]/g, '')}.${ext}`
}

/** 보드 제목 정리 (1~60자) */
export function boardTitle(t: string): string {
  return t.replace(/\s+/g, ' ').trim().slice(0, 60) || '새 보드'
}

/** 여러 개를 한 번에 n개씩 나란히 처리 (사진 받기 · 올리기 · 순서는 그대로 · 하나가 실패해도 나머지는 계속 → 실패는 null) */
export async function pool<T, R>(items: readonly T[], n: number, fn: (item: T) => Promise<R>): Promise<(R | null)[]> {
  const out: (R | null)[] = new Array(items.length).fill(null)
  let next = 0
  const run = async () => {
    while (next < items.length) {
      const i = next++
      try { out[i] = await fn(items[i]) } catch { out[i] = null }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, items.length)) }, run))
  return out
}

// ── 전체 보기 지도 (2026-11-27 대표 '페이지 전체가 보이는 네비게이션이 있으면 좋겠어') ─────────
export interface Box { x: number; y: number; w: number; h: number }
/** 요소 전체와 지금 보는 화면을 모두 담는 범위 → 지도(가로 mw · 세로 mh) 안에 맞춘 축척 · 여백. 요소가 없으면 화면 범위만 */
export function minimapFit(items: readonly Box[], view: Box, mw: number, mh: number, pad = 6): { scale: number; ox: number; oy: number; bounds: Box } {
  let x1 = view.x, y1 = view.y, x2 = view.x + view.w, y2 = view.y + view.h
  for (const b of items) { x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.w); y2 = Math.max(y2, b.y + b.h) }
  const w = Math.max(1, x2 - x1), h = Math.max(1, y2 - y1)
  const scale = Math.min((mw - pad * 2) / w, (mh - pad * 2) / h)
  return { scale, ox: (mw - w * scale) / 2 - x1 * scale, oy: (mh - h * scale) / 2 - y1 * scale, bounds: { x: x1, y: y1, w, h } }
}
/** 지도에서 누른 자리(지도 좌표) → 그 자리가 화면 가운데에 오게 하는 Excalidraw scrollX · scrollY */
export function minimapScroll(px: number, py: number, fit: { scale: number; ox: number; oy: number }, view: Box): { scrollX: number; scrollY: number } {
  const sx = (px - fit.ox) / fit.scale, sy = (py - fit.oy) / fit.scale
  return { scrollX: view.w / 2 - sx, scrollY: view.h / 2 - sy }
}

/** Address of a board that people (and AI connectors) can paste: `<origin>/board?id=<id>`. */
export const boardLink = (id: string, origin: string) => `${origin.replace(/\/+$/, '')}/board?id=${id}`

/** Board id from a pasted address or a bare id; null when there is none. */
export function boardIdFromLink(text: string): string | null {
  const m = String(text ?? '').match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)
  return m ? m[0].toLowerCase() : null
}

/** Copies text; false when the browser refuses (old browser, no permission). */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { /* fall through */ }
  try {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'
    document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok
  } catch { return false }
}

/** 드라이브에 저장할 PDF 이름: '<YYMMDD>_<보드 이름>_위클리 보드.pdf' (파일 이름에 못 쓰는 글자는 빈칸으로 · 날짜는 한국 시각) */
export function driveFileName(title: string, now: Date): string {
  const k = new Date(now.getTime() + 9 * 3600_000)
  const day = `${String(k.getUTCFullYear()).slice(2)}${String(k.getUTCMonth() + 1).padStart(2, '0')}${String(k.getUTCDate()).padStart(2, '0')}`
  const name = title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || '위클리 보드'
  return `${day}_${name}_위클리 보드.pdf`
}

// ── 목록 · 미리보기 (2026-12-19) ──
/** 목록 줄의 요소 수: 서버가 센 숫자(count)가 있으면 그것, 예전 방식으로 받았으면 그림의 요소(지운 것 제외)를 여기서 셈 */
export function withCount<T extends { count?: number | null; elements?: { isDeleted?: boolean }[] | null }>(rows: readonly T[]): (Omit<T, 'elements' | 'count'> & { count: number })[] {
  return rows.map(({ elements, count, ...b }) => ({ ...b, count: typeof count === 'number' ? count : Array.isArray(elements) ? elements.filter(e => !e?.isDeleted).length : 0 }))
}
/** 여러 방식으로 차례로 읽기: 앞의 것이 실패(error)하면 다음 것 — 마지막으로 해 본 결과를 돌려줌 */
export async function readWithFallback<R extends { error: unknown }>(tries: readonly (() => PromiseLike<R>)[]): Promise<R> {
  let r = await tries[0]()
  for (let i = 1; i < tries.length && r.error; i++) r = await tries[i]()
  return r
}
/** 미리보기를 새로 그릴 때인지 (2027-01-01): 보드를 연 뒤 처음이거나, 고친 뒤 20초 동안 조용할 때만 — 그리는 중에 화면이 멈칫하지 않게. quietSince 0 = 이 판은 이미 해 봄 */
export function previewDue(p: { version: number; previewVersion: number | null }, drawnOnce: boolean, quietSince: number, now: number): boolean {
  return (p.previewVersion ?? -1) < p.version && (!drawnOnce || (quietSince > 0 && now - quietSince >= 20_000))
}
/** 미리보기 파일 이름 preview-<올린 시각 36진>.jpg → 시각 (그 꼴이 아니면 null) */
export function previewTime(name: string): number | null {
  const m = /^preview-([0-9a-z]+)\.jpg$/.exec(name)
  const t = m ? parseInt(m[1], 36) : NaN
  return Number.isFinite(t) ? t : null
}
/** 지울 지난 미리보기: 방금 올린 것 · 보드가 지금 가리키는 것 · 1분 안에 올라온 것(다른 화면이 막 올린 것)은 둠 · 미리보기 꼴이 아닌 파일(붙인 사진)은 절대 넣지 않음 */
export function stalePreviews(names: readonly string[], mine: string, current: string | null | undefined, now = Date.now()): string[] {
  return names.filter(n => { const t = previewTime(n); return t !== null && n !== mine && n !== current && t < now - 60_000 })
}


/** 그림으로 만들 때의 배율 — Excalidraw 는 exportScale 을 이 자리에서 안 봄(늘 1배로 나갔음). 아주 큰 보드는 브라우저 한도 때문에 덜 키움 */
export const atScale = (k: number) => (w: number, h: number) => { const scale = k <= 1 ? k : Math.min(k, Math.max(1, 8000 / Math.max(w, h))); return { width: w * scale, height: h * scale, scale } }
