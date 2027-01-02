// 피그마와 보드의 겹침 순서(앞 · 뒤) 맞추기 (2027-01-02)
//  - 요소마다 마지막으로 맞춘 때의 차례(customData.fgz)를 적어 둠. 값 자체가 아니라 앞뒤 관계만 보므로, 사이에 하나가 들어와도 나머지의 표시는 바뀌지 않음(사이 값을 씀)
//  - 피그마에서 차례가 바뀐 것만 보드에서 옮기고, 보드에서 바꾼 것은 그대로 둠 (양방향이면 피그마로 보냄)
//  - 차례는 슬라이드마다 따로 셈 → 어느 슬라이드의 차례인지(customData.fgzf)를 함께 적고, 슬라이드를 옮긴 것은 새로 들어온 것처럼 다룸
//  - 표시가 없는 것 = 모름: 이미 놓여 있던 것은 피그마와 차례가 달라도 누가 바꿨는지 몰라 건드리지 않음
// 순수 함수 (시험 tests/figma-order.test.ts)
import { linkId, type LEl } from './figmaLink.ts'

/** 가장 긴 '커지는 차례'에 들지 못한 자리들 = 옮겨진 것 */
export function strays(nums: readonly number[]): Set<number> {
  const tails: number[] = [], prev = new Array<number>(nums.length).fill(-1)
  nums.forEach((v, i) => {
    let lo = 0, hi = tails.length
    while (lo < hi) { const m = (lo + hi) >> 1; if (nums[tails[m]] < v) lo = m + 1; else hi = m }
    prev[i] = lo ? tails[lo - 1] : -1
    tails[lo] = i
  })
  const ok = new Set<number>()
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = prev[i]) ok.add(i)
  return new Set(nums.map((_, i) => i).filter(i => !ok.has(i)))
}
/** 마지막으로 맞춘 차례. 차례는 그때의 슬라이드(fgzf) 안에서만 뜻이 있음 → 다른 슬라이드로 간 것은 모름 */
const away = (e: LEl): boolean => typeof e.customData?.fgzf === 'string' && e.customData.fgzf !== e.frameId
const zOf = (e: LEl): number | null => (typeof e.customData?.fgz === 'number' && !away(e) ? e.customData.fgz : null)
/** 슬라이드의 바탕: 피그마에서는 프레임 자신의 색이라 늘 맨 아래 */
const isBg = (e: LEl) => linkId(e).endsWith('_bg')
interface Has { has(id: string): boolean }
const NO: Has = { has: () => false }

/** 보드에서 앞뒤를 바꾼 것 하나: 바로 아래와 바로 위에 있는 이 프레임의 것 (요소 id) · held = 보내지 않고 쥐고 있는 것 */
export interface Restack { id: string; over: string | null; under: string | null; held?: true }
export const restackKey = (r: Restack) => `${r.over ?? ''}|${r.under ?? ''}`
/** 한 프레임의 요소들(보드 차례 = 아래부터)에서 사람이 앞뒤를 바꾼 것.
 *  쥐고 있는 것(held)은 빼고 나머지끼리 견줌 — 함께 견주면 이웃이 지워지거나 끼어들 때 '옮긴 것'이 엉뚱한 것으로 바뀌어 보내짐 */
export function restacks(list: readonly LEl[], held: Has = NO): Restack[] {
  const marked = list.filter(e => zOf(e) !== null), floor = marked.findIndex(isBg), bg = floor < 0 ? null : marked[floor]
  const free = marked.filter(e => e !== bg && !held.has(e.id)), off = strays(free.map(e => zOf(e)!))
  const at = new Map(marked.map((e, i) => [e.id, i]))
  const moved = new Set(free.filter((e, i) => off.has(i) || at.get(e.id)! < floor).map(e => e.id))
  const still = free.filter(e => !moved.has(e.id)), out: Restack[] = []
  // 쥐고 있는 것: 나머지와 차례가 맞으면 옮긴 것이 아님
  const waits = new Set<string>()
  for (const h of marked) if (h !== bg && held.has(h.id)) {
    const i = at.get(h.id)!, z = zOf(h)!
    if (i > floor && still.every(s => (at.get(s.id)! < i) === (zOf(s)! < z))) still.push(h); else waits.add(h.id)
  }
  const fixed = new Set(still.map(e => e.id))
  const seq = marked.filter(e => e !== bg)
  for (let i = 0; i < seq.length; i++) {
    const id = seq[i].id, wait = waits.has(id)
    if (!wait && !moved.has(id)) continue
    let a = i - 1, b = i + 1
    while (a >= 0 && (wait ? !fixed.has(seq[a].id) : waits.has(seq[a].id))) a--
    while (b < seq.length && !fixed.has(seq[b].id)) b++
    out.push({ id, over: seq[a]?.id ?? bg?.id ?? null, under: seq[b]?.id ?? null, ...(wait ? { held: true as const } : {}) })
  }
  return out
}
/** 이 연결의 프레임마다, 차례를 아는 것들 (보드 차례) */
function stacks(els: readonly LEl[], prefix: string, ok: (e: LEl) => boolean): Map<string, LEl[]> {
  const by = new Map<string, LEl[]>()
  for (const e of els) if (!e.isDeleted && e.frameId && e.type !== 'frame' && zOf(e) !== null && linkId(e).startsWith(prefix) && ok(e)) { const l = by.get(e.frameId); if (l) l.push(e); else by.set(e.frameId, [e]) }
  return by
}
/** 보드에서 앞뒤를 바꾼 것 모두 (이 연결의 프레임마다) */
export function allRestacks(els: readonly LEl[], prefix: string, ok: (e: LEl) => boolean = () => true, held: Has = NO): Map<string, Restack> {
  const out = new Map<string, Restack>()
  for (const l of stacks(els, prefix, ok).values()) for (const r of restacks(l, held)) out.set(r.id, r)
  return out
}
// ── 쥐고 있는 앞뒤: 이웃이 아니라 그 요소로 기억하고, 사람이 그것을 또 옮겼을 때만 놓음 ──
export interface ZSpot { frame: string; order: readonly string[]; /** 편집기의 순서 값 (옮긴 것만 바뀜) */ index?: unknown }
const indexOf = (e: LEl) => (e as { index?: unknown }).index
/** 지금 자리를 기억함 · was = 앞서 기억한 것(지금 볼 수 없는 것은 그대로) */
export function holdSpots(els: readonly LEl[], prefix: string, ids: Iterable<string>, was?: ReadonlyMap<string, ZSpot>): Map<string, ZSpot> {
  const out = new Map<string, ZSpot>(), want = new Set(ids)
  if (!want.size) return out
  for (const [frame, l] of stacks(els, prefix, () => true)) { const order = l.map(e => e.id); for (const e of l) if (want.has(e.id)) out.set(e.id, { frame, order, index: indexOf(e) }) }
  for (const id of want) if (!out.has(id) && was?.has(id)) out.set(id, was.get(id)!)
  return out
}
/** 기억한 뒤 사람이 또 옮긴 것 — 그사이 지워지거나 끼어든 이웃, 이웃이 스스로 넘어간 것은 세지 않음 */
export function movedAgain(els: readonly LEl[], prefix: string, held: ReadonlyMap<string, ZSpot>): string[] {
  const out: string[] = []
  if (!held.size) return out
  for (const [frame, l] of stacks(els, prefix, () => true)) {
    const now = l.map(e => e.id)
    for (const e of l) {
      const s = held.get(e.id)
      if (!s || s.frame !== frame) continue
      const here = new Set(now), then = new Set(s.order), a = s.order.filter(id => here.has(id)), b = now.filter(id => then.has(id))
      const below = new Set(a.slice(0, a.indexOf(e.id)))
      if (a.indexOf(e.id) === b.indexOf(e.id) && b.slice(0, b.indexOf(e.id)).every(id => below.has(id))) continue
      const i = indexOf(e)
      if (typeof i === 'string' && typeof s.index === 'string' ? i !== s.index : a.filter(id => id !== e.id).join() === b.filter(id => id !== e.id).join()) out.push(e.id)
    }
  }
  return out
}

/** 받은 차례(incoming)를 보드(els)에 맞춤. added = 이번에 새로 들어온 것(요소 id) · accept = 보드에서 바꾼 차례를 피그마의 것으로 확정할 것 · only = 이것들만 손댐 · waits = 보내지 않고 쥐고 있는 것 (둘이 자리를 맞바꿨으면 이쪽이 옮긴 것) */
export function orderLike<T extends LEl>(els: readonly T[], incoming: readonly LEl[], added: ReadonlySet<string>, accept: ReadonlySet<string>, only: ReadonlySet<string> | null, bump: (e: T, p: Partial<T>) => T, waits: Has = NO): { elements: readonly T[]; moved: number } {
  const ranks = new Map<string, Map<string, number>>()
  for (const e of incoming) if (e.frameId) { let m = ranks.get(e.frameId); if (!m) ranks.set(e.frameId, m = new Map()); m.set(e.id, m.size + 1) }
  const mine = new Map<string, T[]>()
  for (const e of els) if (!e.isDeleted && e.type !== 'frame' && e.frameId && ranks.get(e.frameId)?.has(linkId(e))) { const l = mine.get(e.frameId); if (l) l.push(e); else mine.set(e.frameId, [e]) }
  const z = new Map<string, number>(), after = new Map<string, string | null>(), before = new Map<string, string | null>()
  for (const [frame, cur] of mine) {
    const rank = ranks.get(frame)!, at = (e: T) => rank.get(linkId(e))!
    const was = new Map<string, number>(), came = (e: T) => added.has(e.id) || (away(e) && (!only || only.has(e.id)))
    for (const e of cur) { const v = zOf(e); if (v !== null && !added.has(e.id)) was.set(e.id, v) }
    const old = cur.filter(e => !came(e) && !away(e) && !accept.has(e.id))
    // 처음 적는 프레임: 피그마와 차례가 맞는 것에만 표시
    if (!was.size) { const off = strays(old.map(at)); old.forEach((e, i) => { if (!off.has(i)) was.set(e.id, at(e)) }) }
    const byFigma = [...cur].sort((a, b) => at(a) - at(b))
    const marked = cur.filter(e => was.has(e.id) && !accept.has(e.id)), figma = byFigma.filter(e => was.has(e.id))
    const free = marked.filter(e => !waits.has(e.id)), off = strays(free.map(e => was.get(e.id)!)), still0 = free.filter((_, i) => !off.has(i)), spotOf = new Map(marked.map((e, i) => [e.id, i]))
    const held = new Set(free.filter((_, i) => off.has(i)).map(e => e.id))
    for (const h of marked) if (waits.has(h.id)) { if (still0.every(s => (spotOf.get(s.id)! < spotOf.get(h.id)!) === (was.get(s.id)! < was.get(h.id)!))) still0.push(h); else held.add(h.id) }
    const theirs = strays(figma.map(e => was.get(e.id)!))
    const shifted = new Set([...theirs].map(i => figma[i].id))
    const place = (e: T) => (came(e) || accept.has(e.id) || shifted.has(e.id)) && (!only || only.has(e.id) || added.has(e.id))
    // 새 표시: 제자리인 것들 사이의 값
    const seq = byFigma.filter(e => was.has(e.id) || place(e))
    for (let i = 0; i < seq.length;) {
      if (!place(seq[i])) { i++; continue }
      let j = i
      while (j < seq.length && place(seq[j])) j++
      const lo = i ? was.get(seq[i - 1].id)! : null, hi = j < seq.length ? was.get(seq[j].id)! : null, n = j - i
      for (let k = i; k < j; k++) was.set(seq[k].id, lo === null ? (hi === null ? k + 1 : hi - (j - k)) : hi === null ? lo + (k - i + 1) : lo + (hi - lo) * (k - i + 1) / (n + 1))
      i = j
    }
    // 사이가 너무 좁아졌으면 그 프레임만 처음부터 다시 매김
    if (seq.some((e, i) => i > 0 && was.get(e.id)! - was.get(seq[i - 1].id)! < 1e-9)) { if (!held.size && !only) seq.forEach((e, i) => was.set(e.id, i + 1)) }
    for (const e of cur) { const v = was.get(e.id); if (v !== undefined && v !== zOf(e)) z.set(e.id, v) }
    // 옮길 것: 피그마 차례에서 바로 앞의 것 위로
    const still = new Set(seq.filter(e => !place(e) && !held.has(e.id)).map(e => e.id))
    const done = new Set(still)
    for (let i = 0; i < seq.length; i++) {
      const e = seq[i]
      if (!place(e) || held.has(e.id)) continue
      let p = i - 1
      while (p >= 0 && !done.has(seq[p].id)) p--
      if (p >= 0) after.set(e.id, seq[p].id)
      else { const n = seq.slice(i + 1).find(s => still.has(s.id)); before.set(e.id, n?.id ?? null) }
      done.add(e.id)
    }
  }
  let list = els as T[], moved = 0
  if (after.size || before.size) {
    // 이미 그 차례면 배열을 건드리지 않음
    const next = list.slice()
    const spot = new Map(next.map((e, i) => [e.id, i]))
    const reindex = (from: number, to: number) => { for (let i = Math.min(from, to); i <= Math.max(from, to) && i < next.length; i++) spot.set(next[i].id, i) }
    const inFrame = (e: T) => e.frameId && ranks.get(e.frameId)?.has(linkId(e)) && !e.isDeleted
    const go = (id: string, to: number) => { const from = spot.get(id)!, [e] = next.splice(from, 1), t = to > from ? to - 1 : to; next.splice(t, 0, { ...e, index: null } as T); reindex(from, t); moved++ }
    const todo = [...[...before].reverse().map(([id, b]) => ({ id, b, a: null as string | null })), ...[...after].map(([id, a]) => ({ id, a, b: null as string | null }))]
    for (const { id, a, b } of todo) {
      const i = spot.get(id)!, frame = next[i].frameId
      if (a !== null) {
        const p = spot.get(a)!
        // 바로 앞의 것과 나 사이에 이 프레임의 다른 것이 없으면 그대로
        let ok = p < i
        for (let k = p + 1; ok && k < i; k++) if (next[k].frameId === frame && inFrame(next[k])) ok = false
        if (!ok) go(id, p + 1)
      } else if (b !== null) {
        const p = spot.get(b)!
        let ok = i < p
        for (let k = i + 1; ok && k < p; k++) if (next[k].frameId === frame && inFrame(next[k]) && !before.has(next[k].id)) ok = false
        if (!ok) go(id, p)
      }
    }
    if (moved) list = next
  }
  if (!z.size && !moved) return { elements: els, moved: 0 }
  const index = new Map(els.map(e => [e.id, e]))
  return { moved, elements: list.map(e => {
    const v = z.get(e.id), shiftedHere = index.get(e.id) !== e
    return v === undefined && !shiftedHere ? e : bump(e, v === undefined ? {} as Partial<T> : { customData: { ...(e.customData ?? {}), fgz: v, fgzf: e.frameId } } as unknown as Partial<T>)
  }) }
}
/** 되돌리기: 옮겼던 것을 그때의 차례(요소 id 들)에서 바로 아래에 있던 것 위로 */
export function putBack<T extends LEl>(els: readonly T[], order: readonly string[], ids: ReadonlySet<string>): T[] {
  const out = els.slice(), at = new Map(order.map((id, i) => [id, i]))
  for (const id of order) {
    if (!ids.has(id)) continue
    const from = out.findIndex(e => e.id === id)
    if (from < 0) continue
    const [e] = out.splice(from, 1)
    let p = at.get(id)! - 1, to = -1
    while (p >= 0 && (to = out.findIndex(v => v.id === order[p])) < 0) p--
    out.splice(to + 1, 0, to + 1 === from ? e : { ...e, index: null } as T)
  }
  return out
}
