// 위클리 보드 — 자동 정렬 상자 (2026-12-26 '남은 기능 이어서 만들기' · 피그마의 자동 레이아웃)
//  - 바탕 사각형(customData.auto) + 안의 것들을 한 묶음(groupIds)으로. 한 번 묶으면 간격 · 여백 · 맞춤을 늘 지킴
//  - 글이 길어지거나, 지우거나, 끌어서 넣고 빼면 저절로 다시 줄을 세우고 상자 크기도 따라감
//  - 복사하면 묶음 이름이 새로 붙으므로 상자마다 따로 움직임. 순수 규칙 (시험 tests/board-flow.test.ts)
import type { PEl } from './boardProps'

/** o = 줄 선 차례(요소 · 안쪽 묶음 이름). 자리로 차례를 다시 짐작하면 되돌리기 뒤에 뒤섞임 */
export interface AutoBox { d: 'v' | 'h'; g: number; p: number; a: 'start' | 'center' | 'end'; o?: string[] }
type Rect = { x: number; y: number; width: number; height: number }
interface Unit { key: string; ids: Set<string>; box: Rect }

const gids = (e: PEl) => (Array.isArray(e.groupIds) ? e.groupIds as string[] : [])
const bump = <T extends PEl>(e: T, patch: Partial<PEl>, now: number): T => ({ ...e, ...patch, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2_000_000_000) + 1, updated: now })
const num = (v: unknown, lo: number, hi: number, or: number) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : or)
export function autoOf(e: PEl): AutoBox | null {
  const a = e.customData?.auto as Partial<AutoBox> | undefined
  return !e.isDeleted && e.type === 'rectangle' && a && typeof a === 'object' && gids(e).length ? { d: a.d === 'h' ? 'h' : 'v', g: num(a.g, 0, 2000, 16), p: num(a.p, 0, 1000, 24), a: a.a === 'center' || a.a === 'end' ? a.a : 'start', o: Array.isArray(a.o) ? a.o : [] } : null
}
/** 보이는 네모 (선은 점까지 · 돌린 것은 돌린 만큼) */
export function rectOf(e: PEl): Rect {
  let { x, y, width, height } = e
  if (Array.isArray(e.points) && e.points.length) {
    const xs = e.points.map(p => p[0]), ys = e.points.map(p => p[1])
    x += Math.min(...xs); y += Math.min(...ys); width = Math.max(...xs) - Math.min(...xs); height = Math.max(...ys) - Math.min(...ys)
  }
  const t = Number(e.angle) || 0
  if (!t) return { x, y, width, height }
  const w = Math.abs(width * Math.cos(t)) + Math.abs(height * Math.sin(t)), h = Math.abs(width * Math.sin(t)) + Math.abs(height * Math.cos(t))
  return { x: x + (width - w) / 2, y: y + (height - h) / 2, width: w, height: h }
}
const around = (r: readonly Rect[]): Rect => {
  const x = Math.min(...r.map(v => v.x)), y = Math.min(...r.map(v => v.y))
  return { x, y, width: Math.max(...r.map(v => v.x + v.width)) - x, height: Math.max(...r.map(v => v.y + v.height)) - y }
}
const mid = (r: Rect) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
/** 도형 사이를 잇는 화살표는 줄 세우지 않음 (도형을 따라다니는 것) */
const isWire = (e: PEl) => e.type === 'arrow' && !!(e.startBinding || e.endBinding)
const skip = (e: PEl) => !!e.isDeleted || Array.isArray(e.customData?.hidden) || !!e.customData?.frameBg || isWire(e) || e.type === 'frame' || e.type === 'magicframe'

/** 상자 안에 줄 세울 것: 안쪽 묶음은 하나로 셈 · 도형 안의 글은 도형과 함께 */
function unitsOf(els: readonly PEl[], box: PEl): Unit[] {
  const gid = gids(box)[0], m = new Map<string, PEl[]>()
  for (const e of els) {
    if (e.id === box.id || skip(e) || (e.type === 'text' && e.containerId)) continue
    const i = gids(e).indexOf(gid)
    if (i < 0 || (e.frameId ?? null) !== (box.frameId ?? null)) continue
    const key = i > 0 ? gids(e)[i - 1] : e.id
    m.set(key, [...(m.get(key) ?? []), e])
  }
  const words = new Map<string, string[]>()
  for (const e of els) if (!e.isDeleted && e.type === 'text' && e.containerId) words.set(e.containerId, [...(words.get(e.containerId) ?? []), e.id])
  return [...m].map(([key, list]) => ({ key, ids: new Set(list.flatMap(e => [e.id, ...(words.get(e.id) ?? [])])), box: around(list.map(rectOf)) }))
}

const plainBox = (e: PEl) => { const cd = { ...(e.customData ?? {}) }; delete cd.auto; if (cd.name === '자동 정렬') delete cd.name; return cd }
/** 한 묶음에 상자는 하나: 묶음만 풀었다 다시 묶거나 바탕을 복사하면 상자가 둘이 되어 서로를 안에 넣으려고 끝없이 커짐 → 뒤엣것은 보통 사각형으로 */
function oneBox<T extends PEl>(els: readonly T[], now: number): readonly T[] {
  const seen = new Set<string>()
  let hit = false
  const next = els.map(e => {
    if (!autoOf(e)) return e
    const g = gids(e)[0]
    if (!seen.has(g)) { seen.add(g); return e }
    hit = true
    return bump(e, { customData: plainBox(e) }, now)
  })
  return hit ? next : els
}

/** 끌어 놓은 것을 상자에 넣거나 뺌 */
function joinLeave<T extends PEl>(els: readonly T[], moved: ReadonlySet<string>, now: number): readonly T[] {
  const boxes = els.filter(e => autoOf(e))
  const change = new Map<string, Partial<PEl>>()
  for (const box of boxes) {
    if (moved.has(box.id)) continue
    const depth = gids(box)
    for (const u of unitsOf(els, box)) {
      // 안쪽 묶음은 통째로 끌었을 때만 (하나만 끌어낸 것은 그 안쪽 상자가 처리) · 도형 안의 글은 따라다니므로 안 봄
      if (![...u.ids].every(id => moved.has(id) || !!els.find(e => e.id === id)?.containerId)) continue
      const c = mid(u.box)
      if (c.x >= box.x && c.x <= box.x + box.width && c.y >= box.y && c.y <= box.y + box.height) continue
      for (const id of u.ids) { const e = els.find(v => v.id === id)!; change.set(id, { groupIds: gids(e).filter(g => !depth.includes(g)) }) }
    }
  }
  const next = els.map(e => (change.has(e.id) ? { ...e, ...change.get(e.id) } : e))
  // 넣기: 어느 상자에도 들지 않은 것을 통째로 (상자보다 큰 것은 넣지 않음)
  const loose = new Map<string, PEl[]>(), joined = new Map<string, string>()
  for (const e of next) if (moved.has(e.id) && !skip(e) && !(e.type === 'text' && e.containerId)) { const k = gids(e)[gids(e).length - 1] ?? e.id; loose.set(k, [...(loose.get(k) ?? []), e]) }
  for (const [k, list] of loose) {
    const r = around(list.map(rectOf)), c = mid(r)
    const into = boxes.filter(b => !moved.has(b.id) && !gids(b).includes(k) && c.x >= b.x && c.x <= b.x + b.width && c.y >= b.y && c.y <= b.y + b.height && r.width * r.height < b.width * b.height)
      .sort((a, b) => a.width * a.height - b.width * b.height)[0]
    if (!into) continue
    const all = new Set(list.map(e => e.id))
    for (const e of next) if (all.has(e.id) || (e.containerId && all.has(e.containerId))) { change.set(e.id, { groupIds: [...gids(e), ...gids(into)], frameId: into.frameId ?? null, ...(e.customData?.auto && !gids(e).length ? { customData: plainBox(e) } : {}) }); joined.set(e.id, gids(into)[0]) }
  }
  if (!change.size) return els
  let done: T[] = els.map(e => (change.has(e.id) ? bump(e, change.get(e.id)!, now) : e))
  // 들어온 것은 상자 위로 (먼저 그린 것이면 칠한 바탕에 가려짐)
  for (const g of new Set(joined.values())) {
    const mine = done.filter(e => joined.get(e.id) === g), rest = done.filter(e => joined.get(e.id) !== g)
    const top = rest.reduce((n, e, i) => (gids(e).includes(g) ? i : n), -1)
    if (mine.some(e => done.indexOf(e) < done.indexOf(rest[top]))) done = [...rest.slice(0, top + 1), ...mine, ...rest.slice(top + 1)]
  }
  return done
}

/** 다시 줄 세우기. moved = 방금 끌어 놓은 것(가운데 자리로 순서를 정함) · 바뀔 것이 없으면 받은 배열 그대로 */
export function reflow<T extends PEl>(els: readonly T[], moved: ReadonlySet<string> = new Set(), now = Date.now()): readonly T[] {
  if (!els.some(e => e.customData?.auto)) return els
  let out = oneBox(els, now)
  if (moved.size) out = oneBox(joinLeave(out, moved, now), now)
  // 안쪽 상자부터 (안쪽 크기가 정해져야 바깥을 셈)
  const boxes = out.filter(e => autoOf(e)).sort((a, b) => gids(b).length - gids(a).length).map(e => e.id)
  for (const id of boxes) {
    const box = out.find(e => e.id === id)!, a = autoOf(box)!
    const units = unitsOf(out, box)
    if (!units.length) continue
    const h = a.d === 'h', at = (r: Rect) => (h ? r.x : r.y), len = (r: Rect) => (h ? r.width : r.height), wide = (r: Rect) => (h ? r.height : r.width)
    const rank = new Map(a.o!.map((k, i) => [k, i]))
    const drag = units.filter(u => moved.size > 0 && [...u.ids].some(v => moved.has(v)))
    // 상자까지 통째로 옮긴 것은 순서가 그대로
    const whole = moved.has(box.id)
    // 적어 둔 차례대로 · 처음 보는 것과 끈 것은 놓인 자리에 끼움
    const kept = units.filter(u => rank.has(u.key) && (whole || !drag.includes(u))).sort((p, q) => rank.get(p.key)! - rank.get(q.key)!)
    const line = kept.length ? kept : units.filter(u => !drag.includes(u)).sort((p, q) => at(p.box) - at(q.box))
    for (const u of units.filter(u => !line.includes(u)).sort((p, q) => at(p.box) - at(q.box))) {
      const c = at(u.box) + len(u.box) / 2
      const i = line.findIndex(v => at(v.box) + len(v.box) / 2 > c)
      line.splice(i < 0 ? line.length : i, 0, u)
    }
    const cross = Math.max(...line.map(u => wide(u.box))), move = new Map<string, { dx: number; dy: number }>()
    let pos = (h ? box.x : box.y) + a.p
    for (const u of line) {
      const side = (h ? box.y : box.x) + a.p + (a.a === 'center' ? (cross - wide(u.box)) / 2 : a.a === 'end' ? cross - wide(u.box) : 0)
      const dx = (h ? pos : side) - u.box.x, dy = (h ? side : pos) - u.box.y
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) for (const v of u.ids) move.set(v, { dx, dy })
      pos += len(u.box) + a.g
    }
    const long = line.reduce((n, u) => n + len(u.box), 0) + a.g * (line.length - 1) + a.p * 2, side = cross + a.p * 2
    const width = h ? long : side, height = h ? side : long
    const o = line.map(u => u.key), turned = o.length !== a.o!.length || o.some((k, i) => k !== a.o![i])
    const grown = Math.abs(box.width - width) > 0.5 || Math.abs(box.height - height) > 0.5 || !!Number(box.angle)
    if (!move.size && !grown && !turned) continue
    out = out.map(e => {
      if (e.id === id) return grown || turned ? bump(e, { width, height, angle: 0, customData: { ...e.customData, auto: { ...a, o } } }, now) : e
      const m = move.get(e.id)
      return m ? bump(e, { x: e.x + m.dx, y: e.y + m.dy }, now) : e
    })
  }
  return wires(els, out, now)
}

/** 잇는 화살표가 옮긴 도형을 따라가게 (편집기는 손으로 끌 때만 따라 옮겨 줌) */
export function wires<T extends PEl>(was: readonly T[], next: readonly T[], now: number): readonly T[] {
  if (next === was) return next
  const old = new Map(was.map(e => [e.id, e])), d = new Map<string, { x: number; y: number }>()
  for (const e of next) { const o = old.get(e.id); if (o && !isWire(e) && !e.containerId && (o.x !== e.x || o.y !== e.y)) d.set(e.id, { x: e.x - o.x, y: e.y - o.y }) }
  const said = new Map<string, { x: number; y: number }>(), still = { x: 0, y: 0 }
  const end = (b: unknown) => d.get(String((b as { elementId?: unknown } | null)?.elementId ?? '')) ?? null
  const out = next.map(e => {
    if (e.isDeleted || !isWire(e) || !Array.isArray(e.points) || e.points.length < 2) return e
    const s = end(e.startBinding), t = end(e.endBinding)
    if (!s && !t) return e
    const a = s ?? still, b = t ?? still, n = e.points.length - 1, dx = b.x - a.x, dy = b.y - a.y
    said.set(e.id, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
    if (!dx && !dy) return bump(e, { x: e.x + a.x, y: e.y + a.y }, now)
    const last = [e.points[n][0] + dx, e.points[n][1] + dy] as const
    // 꺾은선은 직각을 지켜 다시 그음
    const points = e.elbowed ? [[0, 0], [last[0] / 2, 0], [last[0] / 2, last[1]], last] as [number, number][] : e.points.map((q, i) => [q[0] + dx * i / n, q[1] + dy * i / n] as [number, number])
    const xs = points.map(q => q[0]), ys = points.map(q => q[1])
    return bump(e, { x: e.x + a.x, y: e.y + a.y, points, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys), ...(e.elbowed ? { fixedSegments: null } : {}) }, now)
  })
  return said.size ? out.map(e => { const m = e.type === 'text' && e.containerId ? said.get(e.containerId) : null; return m ? bump(e, { x: e.x + m.x, y: e.y + m.y }, now) : e }) : out
}

/** 고른 것이 모두 들어 있는 가장 안쪽 상자 */
export function autoBoxOf<T extends PEl>(els: readonly T[], ids: readonly string[]): T | null {
  const s = new Set(ids), picked = els.filter(e => s.has(e.id) && !e.isDeleted)
  if (!picked.length) return null
  const hit = els.filter(b => { const g = autoOf(b) ? gids(b)[0] : null; return !!g && picked.every(e => gids(e).includes(g)) })
  return hit.sort((a, b) => gids(b).length - gids(a).length)[0] ?? null
}
/** 묶을 수 있는지: 두 개 이상 · 같은 페이지 · 이미 한 상자의 일부만 고른 것이 아닐 것 */
export function canWrap(els: readonly PEl[], ids: readonly string[]): boolean {
  const s = new Set(ids), roots = new Set<string>()
  const list = els.filter(e => s.has(e.id) && !e.isDeleted && !skip(e) && !(e.type === 'text' && e.containerId))
  for (const e of list) roots.add(gids(e)[gids(e).length - 1] ?? e.id)
  return roots.size > 1 && new Set(list.map(e => e.frameId ?? null)).size === 1
}
/** 자동 정렬 상자로 묶기 — box 는 편집기가 만든 빈 사각형 */
export function wrapAuto<T extends PEl>(els: readonly T[], ids: readonly string[], box: T, gid: string, now = Date.now()): readonly T[] {
  if (!canWrap(els, ids)) return els
  const s = new Set(ids), list = els.filter(e => s.has(e.id) && !skip(e) && !(e.type === 'text' && e.containerId))
  const r = around(list.map(rectOf)), rects = list.map(rectOf), p = 24
  // 옆으로 놓였으면 가로 · 아니면 세로, 간격은 지금 틈의 가운데 값
  const over = (k: 'x' | 'y', l: 'width' | 'height') => rects.reduce((n, v) => n + v[l], 0) <= r[l] + 1 && [...rects].sort((a, b) => a[k] - b[k]).every((v, i, o) => !i || v[k] >= o[i - 1][k] + o[i - 1][l] - 1)
  const d: AutoBox['d'] = over('y', 'height') ? 'v' : over('x', 'width') ? 'h' : r.width > r.height ? 'h' : 'v'
  const k = d === 'h' ? 'x' : 'y', l = d === 'h' ? 'width' : 'height'
  const row = [...rects].sort((a, b) => a[k] - b[k]), gaps = row.slice(1).map((v, i) => v[k] - row[i][k] - row[i][l]).sort((a, b) => a - b)
  const g = Math.min(400, Math.max(0, Math.round(gaps[Math.floor(gaps.length / 2)] ?? 16)))
  const made = { ...box, x: r.x - p, y: r.y - p, width: r.width + p * 2, height: r.height + p * 2, frameId: list[0].frameId ?? null, groupIds: [gid], customData: { ...(box.customData ?? {}), name: '자동 정렬', auto: { d, g: gaps.some(v => v >= 0) ? g : 16, p, a: 'start' } } } as T
  const mine = new Set(list.map(e => e.id)), first = els.findIndex(e => mine.has(e.id))
  const next = els.map(e => (mine.has(e.id) || (e.containerId && mine.has(e.containerId)) ? bump(e, { groupIds: [...gids(e), gid] }, now) : e))
  return reflow([...next.slice(0, first), made, ...next.slice(first)], new Set(), now)
}
/** 간격 · 여백 · 방향 · 맞춤 바꾸기 */
export function setAuto<T extends PEl>(els: readonly T[], boxId: string, patch: Partial<AutoBox>, now = Date.now()): readonly T[] {
  const box = els.find(e => e.id === boxId), a = box && autoOf(box)
  if (!box || !a) return els
  return reflow(els.map(e => (e.id === boxId ? bump(e, { customData: { ...(e.customData ?? {}), auto: { ...a, ...patch } } }, now) : e)), new Set(), now)
}
/** 풀기: 자리는 그대로 · 묶음과 바탕만 없앰 (칠해 둔 바탕은 보통 사각형으로 남김) */
export function unwrapAuto<T extends PEl>(els: readonly T[], boxId: string, now = Date.now()): readonly T[] {
  const box = els.find(e => e.id === boxId)
  if (!box || !autoOf(box)) return els
  const gid = gids(box)[0], plain = (box.backgroundColor ?? 'transparent') === 'transparent' && (box.strokeColor ?? 'transparent') === 'transparent'
  return els.map(e => {
    if (e.id === boxId) { return bump(e, plain ? { isDeleted: true } : { customData: plainBox(e), groupIds: gids(e).filter(g => g !== gid) }, now) }
    return gids(e).includes(gid) ? bump(e, { groupIds: gids(e).filter(g => g !== gid) }, now) : e
  })
}
