// 피그마와 보드의 겹침 순서(앞 · 뒤) 맞추기 (2027-01-02)
//  - 요소마다 마지막으로 맞춘 때의 차례(customData.fgz)를 적어 둠. 값 자체가 아니라 앞뒤 관계만 보므로, 사이에 하나가 들어와도 나머지의 표시는 바뀌지 않음(사이 값을 씀)
//  - 피그마에서 차례가 바뀐 것만 보드에서 옮기고, 보드에서 바꾼 것은 그대로 둠 (양방향이면 피그마로 보냄)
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
const zOf = (e: LEl): number | null => (typeof e.customData?.fgz === 'number' ? e.customData.fgz : null)

/** 보드에서 앞뒤를 바꾼 것 하나: 바로 아래와 바로 위에 있는 이 프레임의 것 (요소 id) */
export interface Restack { id: string; over: string | null; under: string | null }
export const restackKey = (r: Restack) => `${r.over ?? ''}|${r.under ?? ''}`
/** 한 프레임의 요소들(보드 차례 = 아래부터)에서 사람이 앞뒤를 바꾼 것 */
export function restacks(list: readonly LEl[]): Restack[] {
  const marked = list.filter(e => zOf(e) !== null), out = strays(marked.map(e => zOf(e)!))
  return [...out].sort((a, b) => a - b).map(i => {
    let j = i + 1
    while (j < marked.length && out.has(j)) j++
    return { id: marked[i].id, over: marked[i - 1]?.id ?? null, under: marked[j]?.id ?? null }
  })
}
/** 보드에서 앞뒤를 바꾼 것 모두 (이 연결의 프레임마다) */
export function allRestacks(els: readonly LEl[], prefix: string, ok: (e: LEl) => boolean = () => true): Map<string, Restack> {
  const by = new Map<string, LEl[]>()
  for (const e of els) if (!e.isDeleted && e.frameId && e.type !== 'frame' && zOf(e) !== null && linkId(e).startsWith(prefix) && ok(e)) { const l = by.get(e.frameId); if (l) l.push(e); else by.set(e.frameId, [e]) }
  const out = new Map<string, Restack>()
  for (const l of by.values()) for (const r of restacks(l)) out.set(r.id, r)
  return out
}

/** 받은 차례(incoming)를 보드(els)에 맞춤. added = 이번에 새로 들어온 것(요소 id) · accept = 보드에서 바꾼 차례를 피그마의 것으로 확정할 것 · only = 이것들만 손댐 */
export function orderLike<T extends LEl>(els: readonly T[], incoming: readonly LEl[], added: ReadonlySet<string>, accept: ReadonlySet<string>, only: ReadonlySet<string> | null, bump: (e: T, p: Partial<T>) => T): { elements: readonly T[]; moved: number } {
  const ranks = new Map<string, Map<string, number>>()
  for (const e of incoming) if (e.frameId) { let m = ranks.get(e.frameId); if (!m) ranks.set(e.frameId, m = new Map()); m.set(e.id, m.size + 1) }
  const mine = new Map<string, T[]>()
  for (const e of els) if (!e.isDeleted && e.type !== 'frame' && e.frameId && ranks.get(e.frameId)?.has(linkId(e))) { const l = mine.get(e.frameId); if (l) l.push(e); else mine.set(e.frameId, [e]) }
  const z = new Map<string, number>(), after = new Map<string, string | null>(), before = new Map<string, string | null>()
  for (const [frame, cur] of mine) {
    const rank = ranks.get(frame)!, at = (e: T) => rank.get(linkId(e))!
    const was = new Map<string, number>()
    for (const e of cur) { const v = zOf(e); if (v !== null && !added.has(e.id)) was.set(e.id, v) }
    const old = cur.filter(e => !added.has(e.id) && !accept.has(e.id))
    // 처음 적는 프레임: 피그마와 차례가 맞는 것에만 표시
    if (!was.size) { const off = strays(old.map(at)); old.forEach((e, i) => { if (!off.has(i)) was.set(e.id, at(e)) }) }
    const byFigma = [...cur].sort((a, b) => at(a) - at(b))
    const marked = cur.filter(e => was.has(e.id)), figma = byFigma.filter(e => was.has(e.id))
    const mineMoved = strays(marked.map(e => was.get(e.id)!)), theirs = strays(figma.map(e => was.get(e.id)!))
    const held = new Set([...mineMoved].map(i => marked[i].id).filter(id => !accept.has(id)))
    const shifted = new Set([...theirs].map(i => figma[i].id))
    const place = (e: T) => (added.has(e.id) || accept.has(e.id) || shifted.has(e.id)) && (!only || only.has(e.id) || added.has(e.id))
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
    return v === undefined && !shiftedHere ? e : bump(e, v === undefined ? {} as Partial<T> : { customData: { ...(e.customData ?? {}), fgz: v } } as unknown as Partial<T>)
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
