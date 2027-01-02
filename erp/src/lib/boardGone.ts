/** 위클리 보드 저장: 피그마에서 온 것을 보드에서 지운 표시를 오래 남김 (2027-01-02)
 *  지운 요소는 하루가 지나면 저장에서 빠지는데(board.ts sceneForSave), 이 표시가 없어지면 피그마에 그대로 있는 것이
 *  다음 맞추기 때 '새로 생긴 것'으로 다시 들어옴(figmaLink planSync) — 그래서 연결이 살아 있는 동안은 표시만 가볍게 남김.
 *  보드 편집기에서만 씀: 첫 화면 묶음에 드는 board.ts 에 옮겨 넣지 말 것(한도 340KB) */
import { sceneForSave, TOMBSTONE_MS, type BoardElement, type BoardFileRef, type BoardScene } from './board.ts'

/** 저장할 그림 + 오래 남길 지운 표시.
 *  남길 때는 합치기와 맞추기에 쓰는 칸만(글 · 모양 · 지문은 버림) · 지운 프레임 안의 것은 프레임 표시 하나로 충분해 버림 · GONE_MAX 개까지 */
export function sceneWithGone(elements: readonly BoardElement[], files: Record<string, BoardFileRef>, keepGone: (e: BoardElement) => boolean, now = Date.now()): BoardScene {
  const old = (e: BoardElement) => !!e.isDeleted && typeof e.updated === 'number' && now - (e.updated as number) >= TOMBSTONE_MS
  const deadFrames = new Set(elements.filter(e => e.isDeleted && e.type === 'frame' && keepGone(e)).map(e => e.id))
  const stay = new Set<string>()
  for (const e of elements) if (old(e) && keepGone(e) && !deadFrames.has(e.frameId as string)) stay.add(e.id)
  if (stay.size > GONE_MAX) {
    // 넘치면 오래전에 지운 것부터 버림 (프레임 표시는 끝까지 남김 — 하나로 안의 것 모두를 막음)
    const byAge = elements.filter(e => stay.has(e.id)).sort((a, b) => Number(a.type === 'frame') - Number(b.type === 'frame') || (a.updated as number) - (b.updated as number))
    for (const e of byAge.slice(0, stay.size - GONE_MAX)) stay.delete(e.id)
  }
  const scene = sceneForSave(elements, files, undefined, now)
  if (!stay.size) return scene
  const all: BoardElement[] = []
  for (const e of elements) { if (!old(e)) all.push(e); else if (stay.has(e.id)) all.push(goneMark(e)) }
  return { ...scene, elements: all }
}

/** 오래 남기는 지운 표시 수의 위 끝 (하나에 0.6KB 안쪽 → 다 차도 1MB 아래) */
export const GONE_MAX = 1500
/** 지운 표시에 남기는 칸 (서버 collab-board/board.ts TOMB 와 같은 꼴 — 편집기가 이 모양을 그대로 읽음) */
const GONE_KEYS = ['id', 'type', 'version', 'versionNonce', 'index', 'updated', 'isDeleted', 'x', 'y', 'width', 'height', 'angle', 'seed', 'strokeColor', 'backgroundColor', 'fillStyle', 'strokeWidth', 'strokeStyle', 'roughness', 'opacity', 'roundness', 'locked', 'fontSize', 'fontFamily', 'textAlign', 'verticalAlign', 'lineHeight', 'frameId'] as const
/** 지운 요소를 표시만 남긴 꼴로 (판은 그대로 — 열어 둔 화면의 것과 같은 요소로 합쳐짐) */
export function goneMark(e: BoardElement): BoardElement {
  const t: BoardElement = { id: e.id, version: e.version, versionNonce: e.versionNonce, groupIds: [], frameId: null, boundElements: null, link: null }
  for (const k of GONE_KEYS as readonly string[]) if (k in e) t[k] = e[k]
  if (Array.isArray(e.points)) t.points = [[0, 0], [Number(e.width) || 1, Number(e.height) || 1]]
  if (e.type === 'freedraw') { t.pressures = []; t.simulatePressure = true }
  if (e.type === 'text') { t.text = ''; t.originalText = ''; t.containerId = null }
  if (e.type === 'image') { t.fileId = null; t.status = 'pending'; t.scale = [1, 1] }
  if (e.type === 'frame' || e.type === 'magicframe') t.name = null
  // 피그마 연결이 알아보는 표시만: 피그마에서 없어진 것(fgGone) · 보드에서 그려 피그마에 만든 것의 번호(fgAs)
  const cd = e.customData as { fgGone?: unknown; fgAs?: unknown } | null | undefined
  const mark = { ...(cd?.fgGone ? { fgGone: true } : {}), ...(cd?.fgAs ? { fgAs: cd.fgAs } : {}) }
  if (Object.keys(mark).length) t.customData = mark
  return t
}
