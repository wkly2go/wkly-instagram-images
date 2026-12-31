// 외부 협업방 › 화이트보드 — 순수 규칙만 (시험: tests/collab-board.test.ts)
// 외부인이 보낸 그림은 그대로 믿지 않는다: 크기 · 요소 수 · 사진 경로를 검사하고, 아는 칸만 남긴다.

export const GUEST_BOARD_MAX_BYTES = 3_800_000
export const GUEST_BOARD_MAX_ELEMENTS = 12_000
export const GUEST_FILE_EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }

/** 보드에 넣을 수 있는 웹 임베드 주소: 영상 · 피그마만 (화면 src/lib/board.ts EMBED_OK 와 같아야 함 — 시험이 확인) */
export const EMBED_OK = /^https:\/\/([a-z0-9-]+\.)*(youtube\.com|youtu\.be|vimeo\.com|figma\.com)\//i

export interface FileRef { id: string; mimeType: string; path: string; created: number }
export interface Scene { elements: Record<string, unknown>[]; files: Record<string, FileRef>; background?: string }

/** 외부인이 올릴 수 있는 사진 경로인지: <보드 id>/<글자 · 숫자 · _ · ->.<png|jpg|webp|gif> (SVG 는 받지 않음) */
export function guestFilePathOk(boardId: string, path: string): boolean {
  if (typeof path !== 'string' || !path.startsWith(`${boardId}/`)) return false
  return /^[A-Za-z0-9_-]{1,80}\.(png|jpg|webp|gif)$/.test(path.slice(boardId.length + 1))
}

/** 서버에 있는 그림의 사진 목록 (경로 모음) */
export function scenePaths(scene: unknown): Set<string> {
  const out = new Set<string>()
  const files = (scene && typeof scene === 'object' ? (scene as { files?: unknown }).files : null) as Record<string, { path?: unknown }> | null
  if (files && typeof files === 'object') for (const f of Object.values(files)) if (f && typeof f.path === 'string') out.add(f.path)
  return out
}

/** 요소 버전의 끝 (이보다 크면 DB 의 되돌리기 · 다른 화면의 합치기가 어긋남) */
export const EL_VERSION_MAX = 1_000_000_000
/** 한 번 저장에 요소 버전이 서버 것보다 이만큼까지만 앞설 수 있음 — 큰 수를 적어 팀원이 고친 것을 계속 이기지 못하게 */
export const EL_VERSION_JUMP = 100_000
const elsOf = (scene: unknown): Record<string, unknown>[] => {
  const e = scene && typeof scene === 'object' ? (scene as { elements?: unknown }).elements : null
  return Array.isArray(e) ? e.filter(x => !!x && typeof x === 'object') : []
}
/** 서버 그림의 요소별 버전 */
export const elVersions = (scene: unknown): Map<string, number> => new Map(elsOf(scene).map(e => [String(e.id), Number(e.version) || 0]))

/** 외부인이 보낸 그림을 저장할 모양으로. 문제가 있으면 한국어 이유를 던짐
 *  - 사진 경로는 이미 서버 그림에 있던 것이거나, 이 보드 폴더에 외부인이 올릴 수 있는 꼴만
 *  - 요소는 id(글) · version(1 이상 정수)이 있는 것만 · 요소의 link 는 http(s) 만 남김
 *  - server = 서버 그림: 요소 버전은 서버 것보다 EL_VERSION_JUMP 까지만 앞서게 줄임 */
export function cleanGuestScene(raw: unknown, boardId: string, known: Set<string>, server?: unknown): Scene {
  if (!raw || typeof raw !== 'object') throw new Error('그림 자료가 올바르지 않습니다.')
  const o = raw as Record<string, unknown>
  if (!Array.isArray(o.elements)) throw new Error('그림 자료가 올바르지 않습니다.')
  if (o.elements.length > GUEST_BOARD_MAX_ELEMENTS) throw new Error('요소가 너무 많습니다. 일부를 지운 뒤 다시 저장해 주세요.')
  const elements: Record<string, unknown>[] = []
  const had = elVersions(server)
  for (const e of o.elements) {
    if (!e || typeof e !== 'object') continue
    const el = e as Record<string, unknown>
    if (typeof el.id !== 'string' || !el.id || el.id.length > 80 || !Number.isSafeInteger(el.version) || (el.version as number) < 1) continue
    el.version = Math.min(el.version as number, EL_VERSION_MAX, (had.get(el.id) ?? 0) + EL_VERSION_JUMP)
    if ('isDeleted' in el) el.isDeleted = !!el.isDeleted
    if (el.link != null && !(typeof el.link === 'string' && /^https?:\/\//i.test(el.link) && el.link.length <= 2000)) el.link = null
    // 웹 페이지 틀: 만든 HTML(generationData)은 편집기가 그 안의 스크립트를 돌리므로 받지 않고, 임베드 주소는 영상 · 피그마만 (2026-12-19)
    if (el.customData && typeof el.customData === 'object' && 'generationData' in (el.customData as object)) {
      const { generationData: _drop, ...rest } = el.customData as Record<string, unknown>
      el.customData = rest
    }
    if (el.type === 'embeddable' && !(typeof el.link === 'string' && EMBED_OK.test(el.link))) el.link = null
    elements.push(el)
  }
  const files: Record<string, FileRef> = {}
  if (o.files && typeof o.files === 'object') {
    for (const [k, v] of Object.entries(o.files as Record<string, unknown>)) {
      const f = v as Partial<FileRef> | null
      if (!f || typeof f.path !== 'string' || typeof f.mimeType !== 'string' || k.length > 120) continue
      if (!known.has(f.path) && !(guestFilePathOk(boardId, f.path) && GUEST_FILE_EXT[f.mimeType])) throw new Error('이 보드에 올린 사진만 넣을 수 있습니다.')
      files[k] = { id: k, mimeType: f.mimeType.slice(0, 40), path: f.path, created: Number(f.created) || 0 }
    }
  }
  const scene: Scene = { elements, files, ...(typeof o.background === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(o.background) ? { background: o.background } : {}) }
  if (new TextEncoder().encode(JSON.stringify(scene)).length > GUEST_BOARD_MAX_BYTES) throw new Error('보드가 너무 큽니다. 요소를 줄인 뒤 다시 저장해 주세요.')
  return scene
}

/** 내용이 있는 보드를 비우려는지: 요소가 하나도 없는 그림(화면이 닫히며 보낸 경우 · 2026-12-19 · DB board_save 와 같은 검사)이거나,
 *  살아 있는 요소가 둘 이상인 보드를 모두 '지움'으로 바꾼 그림 (2026-12-31) */
export function wouldWipe(current: unknown, next: Scene): boolean {
  const live = elsOf(current).filter(e => !e.isDeleted).length
  return next.elements.length ? live >= 2 && next.elements.every(e => e.isDeleted) : live >= 1
}

type El = Record<string, unknown>
/** 지운 요소에 남겨도 되는 칸: 합치기(id · 버전 · 순서)와 자리만. 글 · 주소 · 사진 · 덧붙인 자료는 외부인에게 보내지 않음 (2026-12-31) */
const TOMB = ['id', 'type', 'version', 'versionNonce', 'index', 'updated', 'isDeleted', 'x', 'y', 'width', 'height', 'angle', 'seed', 'strokeColor', 'backgroundColor', 'fillStyle', 'strokeWidth', 'strokeStyle', 'roughness', 'opacity', 'roundness', 'locked', 'fontSize', 'fontFamily', 'textAlign', 'verticalAlign', 'lineHeight'] as const
const isEl = (e: unknown): e is El => !!e && typeof e === 'object'
/** '원본 편집'이 쓰는 드라이브 원본 표시(customData.src = 파일 번호 · 파일 이름)는 팀원만의 자료 — 외부인에게 보내지 않음 */
function withoutSource(e: El): El {
  const cd = e.customData
  if (!cd || typeof cd !== 'object' || !('src' in cd)) return e
  const { src: _drop, ...rest } = cd as El
  return { ...e, customData: rest }
}
/** 외부인이 저장할 때: 빼고 보냈던 원본 표시를 서버 것으로 되돌림. 외부인이 적어 보낸 원본 표시는 버림 */
export function keepSources(current: unknown, next: Scene): Scene {
  const src = new Map(elsOf(current).map(e => [e.id as string, (e.customData as El | null | undefined)?.src]))
  return { ...next, elements: next.elements.map(raw => {
    const e = withoutSource(raw), had = src.get(e.id as string)
    return had ? { ...e, customData: { ...(e.customData as El | null | undefined), src: had } } : e
  }) }
}
export function guestScene(raw: unknown): { elements: El[]; files: Record<string, unknown>; background?: string } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as { elements?: unknown; files?: unknown; background?: unknown }
  const used = new Set<string>()
  const elements = (Array.isArray(o.elements) ? o.elements : []).filter(isEl).map(e => {
    if (!e.isDeleted) {
      if (typeof e.fileId === 'string') used.add(e.fileId)
      const src = (e.customData as { photo?: { src?: unknown } } | null | undefined)?.photo?.src
      if (typeof src === 'string') used.add(src)
      return withoutSource(e)
    }
    const t: El = { groupIds: [], frameId: null, boundElements: null, link: null }
    for (const k of TOMB) if (k in e) t[k] = e[k]
    // 손글씨 · 선의 모양도 내용이라 두 점만 남김
    if (Array.isArray(e.points)) t.points = [[0, 0], [Number(e.width) || 1, Number(e.height) || 1]]
    if (e.type === 'freedraw') { t.pressures = []; t.simulatePressure = true }
    if (e.type === 'text') { t.text = ''; t.originalText = ''; t.containerId = null }
    if (e.type === 'image') { t.fileId = null; t.status = 'pending'; t.scale = [1, 1] }
    if (e.type === 'frame' || e.type === 'magicframe') t.name = null
    return t
  })
  const files = Object.fromEntries(Object.entries(o.files && typeof o.files === 'object' ? (o.files as Record<string, unknown>) : {}).filter(([k]) => used.has(k)))
  return { elements, files, ...(typeof o.background === 'string' ? { background: o.background } : {}) }
}

/** 외부인이 저장할 때: 비워서 보낸 '지운 요소'가 서버의 원래 내용을 덮지 않게 되돌려 놓음 (팀원의 되살리기 · 되돌리기용)
 *  같은 요소를 외부인이 새로 고쳤으면(버전이 더 큼) 그대로 둠 */
export function keepTombs(current: unknown, next: Scene): Scene {
  const cur = (current && typeof current === 'object' ? current : {}) as { elements?: unknown; files?: unknown }
  const old = new Map((Array.isArray(cur.elements) ? cur.elements : []).filter(isEl).filter(e => e.isDeleted).map(e => [e.id as string, e]))
  if (!old.size) return next
  const files = { ...next.files }
  const had = (cur.files && typeof cur.files === 'object' ? cur.files : {}) as Record<string, FileRef>
  const elements = next.elements.map(e => {
    const o = e.isDeleted ? old.get(e.id as string) : undefined
    if (!o || Number(o.version) < Number(e.version)) return e
    if (typeof o.fileId === 'string' && had[o.fileId] && !files[o.fileId]) files[o.fileId] = had[o.fileId]
    return o
  })
  return { ...next, elements, files }
}
