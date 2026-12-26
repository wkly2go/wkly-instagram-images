// 화이트보드 레이어 목록 (2026-12-19 대표 '피그마와 동일한 사용성' — 피그마 왼쪽의 레이어 칸)
//  - 페이지(프레임 · 섹션)마다 안의 요소를 위에 놓인 것부터 · 프레임 밖 요소는 맨 아래 묶음
//  - 이름: 사람이 붙인 이름 → 글 첫 줄 → 종류 이름. 도형 안의 글 · 프레임 바탕은 줄로 세지 않음
//  - 순서 바꾸기는 같은 프레임 안에서 한 칸씩 · 잠금 · 이름 붙이기. 순수 규칙 (시험 tests/board-layers.test.ts)
export interface YEl {
  id: string; type?: string; x: number; y: number; width: number; height: number
  version: number; versionNonce?: number; isDeleted?: boolean; frameId?: string | null; containerId?: string | null
  text?: string; originalText?: string; opacity?: number; name?: string | null; locked?: boolean; customData?: Record<string, unknown> | null; updated?: number
}
export interface LayerRow { id: string; label: string; kind: string; locked: boolean; hidden: boolean }
export interface LayerGroup { id: string | null; label: string; section: boolean; rows: LayerRow[]; more: number }

const KIND: Record<string, string> = { rectangle: '사각형', ellipse: '원', diamond: '마름모', text: '글', line: '선', arrow: '화살표', image: '그림', freedraw: '손그림', embeddable: '끼워 넣기', iframe: '끼워 넣기' }
const isFrame = (e: YEl) => e.type === 'frame' || e.type === 'magicframe'
export const isHidden = (e: { customData?: Record<string, unknown> | null }) => Array.isArray(e.customData?.hidden)
const isBg = (e: YEl) => !!e.customData?.frameBg
const one = (s: string, n = 28) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t }
const bumped = <T extends YEl>(e: T, patch: Partial<YEl>, now: number): T => ({ ...e, ...patch, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2_000_000_000) + 1, updated: now })

export function layerLabel(e: YEl, bound?: YEl): string {
  const named = typeof e.customData?.name === 'string' ? one(e.customData.name as string) : ''
  if (named) return named
  if (isFrame(e)) return one(e.name ?? '') || '프레임'
  const text = e.type === 'text' ? e.text : bound?.text
  return (text && one(text.split('\n')[0])) || KIND[e.type ?? ''] || '요소'
}

/** 레이어 묶음: 페이지 순서(위 → 아래 · 왼쪽 → 오른쪽)대로, 안의 줄은 위에 놓인 것부터. max = 묶음마다 보여 줄 줄 수 */
export function layerGroups(els: readonly YEl[], max = 200): LayerGroup[] {
  const alive = els.filter(e => !e.isDeleted)
  const boundOf = new Map<string, YEl>()
  for (const e of alive) if (e.type === 'text' && e.containerId) boundOf.set(e.containerId, e)
  const frames = alive.filter(isFrame).sort((a, b) => (Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x))
  const frameIds = new Set(frames.map(f => f.id))
  const rowsOf = (fid: string | null) => {
    const list = alive.filter(e => !isFrame(e) && !isBg(e) && !(e.type === 'text' && e.containerId) && (fid ? e.frameId === fid : !e.frameId || !frameIds.has(e.frameId)))
    const top = list.reverse()
    return { rows: top.slice(0, max).map(e => ({ id: e.id, label: layerLabel(e, boundOf.get(e.id)), kind: KIND[e.type ?? ''] ?? '요소', locked: !!e.locked, hidden: isHidden(e) })), more: Math.max(0, top.length - max) }
  }
  const groups: LayerGroup[] = frames.map(f => ({ id: f.id, label: layerLabel(f), section: !!f.customData?.section, ...rowsOf(f.id) }))
  const loose = rowsOf(null)
  if (loose.rows.length) groups.push({ id: null, label: '프레임 밖', section: false, ...loose })
  return groups
}

/** 같은 프레임 안에서 한 칸 위(앞)로 · 아래(뒤)로 — 도형 안의 글은 함께 움직임. 더 갈 곳이 없으면 그대로 */
export function moveLayer<T extends YEl>(els: readonly T[], id: string, dir: 'up' | 'down', now = Date.now()): readonly T[] {
  const me = els.find(e => e.id === id && !e.isDeleted)
  if (!me || isFrame(me)) return els
  const fid = me.frameId ?? null
  const sib = els.filter(e => !e.isDeleted && !isFrame(e) && !isBg(e) && !(e.type === 'text' && e.containerId) && (e.frameId ?? null) === fid)
  const i = sib.findIndex(e => e.id === id)
  const other = sib[dir === 'up' ? i + 1 : i - 1]
  if (i < 0 || !other) return els
  const pack = (root: T) => [root, ...els.filter(e => e.type === 'text' && e.containerId === root.id)]
  const mine = new Set(pack(me).map(e => e.id))
  const rest = els.filter(e => !mine.has(e.id))
  const otherPack = pack(other)
  const anchor = dir === 'up' ? rest.indexOf(otherPack[otherPack.length - 1]) + 1 : rest.indexOf(other)
  // 순서를 바꾼 요소는 버전을 올리고 순서 표(index)를 비워 편집기가 다시 매기게 함
  const moved = pack(me).map(e => bumped(e, { index: null } as Partial<YEl>, now))
  return [...rest.slice(0, anchor), ...moved, ...rest.slice(anchor)]
}

/** 끌어서 옮기기: 같은 프레임 안에서 target 바로 위(앞)로. target 이 null 이면 맨 아래 */
export function moveLayerTo<T extends YEl>(els: readonly T[], id: string, target: string | null, now = Date.now()): readonly T[] {
  const me = els.find(e => e.id === id && !e.isDeleted), to = target ? els.find(e => e.id === target && !e.isDeleted) : null
  if (!me || isFrame(me) || id === target || (target && (!to || isFrame(to) || (to.frameId ?? null) !== (me.frameId ?? null)))) return els
  const pack = (root: T) => [root, ...els.filter(e => e.type === 'text' && e.containerId === root.id)]
  const mine = new Set(pack(me).map(e => e.id)), rest = els.filter(e => !mine.has(e.id))
  const low = rest.findIndex(e => !e.isDeleted && !isFrame(e) && !isBg(e) && (e.frameId ?? null) === (me.frameId ?? null))
  const at = to ? Math.max(...pack(to).map(e => rest.indexOf(e))) + 1 : low < 0 ? rest.length : low
  return [...rest.slice(0, at), ...pack(me).map(e => bumped(e, { index: null } as Partial<YEl>, now)), ...rest.slice(at)]
}

/** 숨기기: 보이지 않고 잡히지도 않게(그림 · PDF 에서도 빠짐). 원래 진하기 · 잠금을 적어 두었다 되돌림 */
export function setHidden<T extends YEl>(els: readonly T[], id: string, on: boolean, now = Date.now()): readonly T[] {
  let changed = false
  const next = els.map(e => {
    if ((e.id !== id && e.containerId !== id) || e.isDeleted || isHidden(e) === on) return e
    changed = true
    const cd = { ...(e.customData ?? {}) }
    if (on) { cd.hidden = [e.opacity ?? 100, !!e.locked]; return bumped(e, { opacity: 0, locked: true, customData: cd }, now) }
    const [opacity, locked] = cd.hidden as [number, boolean]
    delete cd.hidden
    return bumped(e, { opacity, locked, customData: cd }, now)
  })
  return changed ? next : els
}

const reOf = (q: string) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
/** 보드의 글에서 찾기 (줄 바꿈으로 접힌 글은 원래 글에서) */
export function textHits(els: readonly YEl[], q: string): { id: string; root: string; frame: string | null; n: number }[] {
  if (!q.trim()) return []
  return els.filter(e => e.type === 'text' && !e.isDeleted).map(e => ({ id: e.id, root: e.containerId || e.id, frame: e.frameId ?? null, n: ((e.originalText ?? e.text ?? '').match(reOf(q)) ?? []).length })).filter(h => h.n)
}
/** 바꾼 글 (크기 다시 재기는 편집기가) · 잠근 글은 그대로 */
export function replacedTexts<T extends YEl>(els: readonly T[], q: string, to: string): Map<string, string> {
  const ids = new Set(textHits(els, q).map(h => h.id))
  return new Map(els.filter(e => ids.has(e.id) && !e.locked).map(e => [e.id, (e.originalText ?? e.text ?? '').replace(reOf(q), () => to)]))
}

export function setLocked<T extends YEl>(els: readonly T[], id: string, locked: boolean, now = Date.now()): readonly T[] {
  let changed = false
  const next = els.map(e => { if ((e.id !== id && e.containerId !== id) || e.isDeleted || !!e.locked === locked) return e; changed = true; return bumped(e, { locked }, now) })
  return changed ? next : els
}

/** 이름 붙이기: 프레임은 프레임 이름, 그 밖은 레이어 이름(customData.name). 빈 이름이면 붙인 이름을 지움 */
export function renameLayer<T extends YEl>(els: readonly T[], id: string, name: string, now = Date.now()): readonly T[] {
  const v = name.replace(/\s+/g, ' ').trim().slice(0, 60)
  let changed = false
  const next = els.map(e => {
    if (e.id !== id || e.isDeleted) return e
    if (isFrame(e)) { if ((e.name ?? '') === v) return e; changed = true; return bumped(e, { name: v || null }, now) }
    const cur = typeof e.customData?.name === 'string' ? (e.customData.name as string) : ''
    if (cur === v) return e
    changed = true
    const cd = { ...(e.customData ?? {}) }
    if (v) cd.name = v; else delete cd.name
    return bumped(e, { customData: cd }, now)
  })
  return changed ? next : els
}
