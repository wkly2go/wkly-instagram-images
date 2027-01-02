// 피그마 내용으로 덮기 전에 무엇이 달라지는지 · 덮은 뒤 되돌리기 (2027-01-02 '덮어쓰기·양방향 충돌 시 차이 확인, 선택과 복구 안전성을 점검하고')
//  - 저절로 맞추기는 보드에서 고친 것 · 지운 것을 건드리지 않음(planSync). 덮는 것은 사람이 이 목록에서 고른 것만.
//  - 목록을 본 뒤 보드에서 또 고친 것은 덮지 않음(version 비교) · 덮은 것은 '되돌리기'로 그대로 돌아옴.
// 순수 함수 (시험 tests/figma-objects.test.ts)
import { handled, linkId, linkPrefix, planSync, radiusOf, settled, textAnchor, type LEl } from './figmaLink.ts'
import { lookAt, lookMoves, valueOf, type LookKey } from './figmaLook.ts'
import { allRestacks, putBack } from './figmaOrder.ts'

export interface DiffRow { what: string; board: string; figma: string }
export interface DiffItem {
  /** 보드 요소 id 와 그때의 판 */
  id: string
  version: number
  kind: string
  name: string
  /** 고침 = 양쪽에 있고 다름 · 지움 = 보드에서 지움 · 없어짐 = 보드에서 고쳤는데 피그마에서 없어짐 */
  how: '고침' | '지움' | '없어짐'
  rows: DiffRow[]
}
const KIND: Record<string, string> = { text: '글', rectangle: '사각형', ellipse: '원', diamond: '마름모', image: '그림', line: '선', arrow: '화살표', freedraw: '손그림', frame: '프레임' }
const cut = (s: string, n = 60) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t }
const color = (c: string | undefined) => (!c || c === 'transparent' ? '없음' : c)
const n0 = (v: number | undefined) => Math.round(Number(v) || 0)

const FONTS: Record<number, string> = { 2: '보통', 9: '굵게', 7: 'G마켓 산스', 1: '손글씨', 5: '손글씨', 6: 'Nunito', 3: '코드', 8: '코드' }
const n1 = (v: number | undefined) => Math.round((Number(v) || 0) * 10) / 10
const LOOKS: [string, LookKey, (v: number | string) => string][] = [
  ['투명도', 'o', v => `${v}%`], ['각도', 'a', v => `${Math.round(Number(v) * 10) / 10}도`], ['선 굵기', 'sw', v => `${v}`], ['선 모양', 'ds', v => ['실선', '점선', '점'][Number(v)] ?? ''],
  ['글꼴', 'ff', v => FONTS[Number(v)] ?? '다른 글꼴'], ['줄 간격', 'lh', v => `${Math.round(Number(v) * 100)}%`],
]
function rowsOf(e: LEl, home: LEl | null, f: LEl, fhome: LEl | null): DiffRow[] {
  const out: DiffRow[] = []
  const add = (what: string, a: string, b: string) => { if (a !== b) out.push({ what, board: a, figma: b }) }
  const at = (v: LEl, h: LEl | null) => [v.type === 'text' ? Math.round(textAnchor(v, h)) : n0(v.x - (h?.x ?? 0)), n0(v.y - (h?.y ?? 0))]
  if (e.type === 'text') { add('글', cut(e.text ?? ''), cut(f.text ?? '')); if (!out.length && e.text !== f.text) out.push({ what: '글', board: '뒤쪽 글이 다름', figma: '뒤쪽 글이 다름' }); add('글자 크기', `${n1(e.fontSize)}`, `${n1(f.fontSize)}`); add('글자 색', color(e.strokeColor), color(f.strokeColor)) }
  else if (e.type === 'image') { if (e.fileId !== f.fileId) out.push({ what: '그림', board: '보드의 그림', figma: '피그마의 그림' }) }
  else { add('색', color(e.backgroundColor), color(f.backgroundColor)); add('선 색', color(e.strokeColor), color(f.strokeColor)); if (typeof e.customData?.fgr === 'number') add('모서리', `${radiusOf(e)}`, `${radiusOf(f)}`) }
  for (const [what, k, show] of LOOKS) {
    const was = lookAt(e)?.[k] ?? (k === 'sw' ? lookAt(e)?.swc : undefined)
    if (was !== undefined && lookAt(f)?.[k === 'sw' && lookAt(f)?.sw === undefined ? 'swc' : k] !== undefined) add(what, show(valueOf(e, k)), show(valueOf(f, k)))
    // 피그마의 줄 간격이 '자동'이면 값이 오지 않음
    else if (k === 'lh' && lookMoves(e).includes('lh')) add(what, show(valueOf(e, k)), '자동')
  }
  const [ax, ay] = at(e, home), [bx, by] = at(f, fhome)
  // 글은 가로 기준 자리가 글 폭을 재며 1 ~ 2 흔들림
  if (Math.abs(ax - bx) > (e.type === 'text' ? 1 : 0) || ay !== by) out.push({ what: '자리', board: `${ax}, ${ay}`, figma: `${bx}, ${by}` })
  if (e.type !== 'text') add('크기', `${n0(e.width)} × ${n0(e.height)}`, `${n0(f.width)} × ${n0(f.height)}`)
  if ((e.type === 'line' || e.type === 'arrow') && !out.length) out.push({ what: '모양', board: '보드의 선', figma: '피그마의 선' })
  return out
}
/** 보드에서 고쳤거나 지워서 저절로 맞추기가 남겨 둔 것들 (incoming = 피그마의 지금 · stampIncoming 을 거친 것) */
export function diffLink(current: readonly LEl[], incoming: readonly LEl[], stamp: string, only?: (e: LEl) => boolean, held?: { has(id: string): boolean }): DiffItem[] {
  const prefix = linkPrefix(stamp), inc = new Map(incoming.map(e => [e.id, e])), byId = new Map(current.map(e => [e.id, e]))
  const stacks = allRestacks(current, prefix, undefined, held), nameOf = (id: string | null) => { const e = id ? byId.get(id) : null; return e ? `${KIND[e.type ?? ''] ?? '도형'}${e.type === 'text' ? ` ‘${cut(e.text ?? '', 14)}’` : ''}` : null }
  const out: DiffItem[] = []
  for (const e of current) {
    const lid = linkId(e)
    if (!lid.startsWith(prefix) || (only && !only(e))) continue
    const home = e.frameId ? byId.get(e.frameId) ?? null : null, got = inc.get(lid), z = got ? stacks.get(e.id) : undefined
    const f = got && settled(e, got, home, got.frameId ? inc.get(got.frameId) ?? null : null)
    if (!handled(e, home, !!f) && !z) continue
    const look = f ?? e, frame = (f?.frameId ? inc.get(f.frameId)?.name : home?.name) ?? ''
    const base = { id: e.id, version: e.version, kind: KIND[look.type ?? ''] ?? '도형', name: look.type === 'text' ? cut((e.isDeleted ? f?.text : e.text) ?? '', 30) : look.type === 'frame' ? cut(look.name ?? '', 30) : cut(frame, 30) }
    if (!f) { out.push({ ...base, how: '없어짐', rows: [] }); continue }
    if (e.isDeleted) { out.push({ ...base, how: '지움', rows: [] }); continue }
    const rows = rowsOf(e, home, f, f.frameId ? inc.get(f.frameId) ?? null : null)
    if (z) rows.push({ what: '겹침 순서', board: z.over && !linkId(byId.get(z.over)!).endsWith('_bg') ? `${nameOf(z.over)} 바로 위` : '맨 아래', figma: '피그마의 순서' })
    if (rows.length) out.push({ ...base, how: '고침', rows })
  }
  return out
}
/** 고르는 동안 피그마를 다시 읽었을 때: 고른 것 가운데 그때 본 차이가 지금도 그대로인 것만 (나머지는 다시 보고 고르게) */
export function stillSame(seen: readonly DiffItem[], now: readonly DiffItem[], picked: ReadonlySet<string>): Set<string> {
  const look = (i: DiffItem) => JSON.stringify([i.how, i.version, i.rows]), at = new Map(now.map(i => [i.id, look(i)]))
  return new Set(seen.filter(i => picked.has(i.id) && at.get(i.id) === look(i)).map(i => i.id))
}
/** 고른 것을 넣은 뒤 창에 이어서 보일 것 · again = 고르는 사이 내용이 달라져 바꾸지 않은 것 */
export interface CompareNext { items: DiffItem[]; keep: ReadonlySet<string>; again: ReadonlySet<string>; note: string }
/** 무엇을 바꿨고 무엇을 왜 두었는지 한 글로 (picked = 고른 것 · use = 그중 지금도 본 그대로인 것 · now = 다시 읽은 차이 · done = 바꾼 수) */
export function compareNote(picked: ReadonlySet<string>, use: ReadonlySet<string>, now: readonly DiffItem[], done: number): { note: string; again: Set<string>; gone: number } {
  const left = new Set(now.map(i => i.id)), again = new Set([...picked].filter(id => !use.has(id) && left.has(id)))
  const gone = picked.size - use.size - again.size, skipped = use.size - done
  return { again, gone, note: [
    again.size || gone ? '고르시는 사이 내용이 바뀌어 피그마를 다시 읽었습니다.' : '',
    done ? `${done}개를 피그마 내용으로 바꿨습니다.` : '아직 바꾼 것은 없습니다.',
    again.size ? `${again.size}개는 본 것과 달라져 그대로 두었습니다. 다시 보고 골라 주세요.` : '',
    gone ? `${gone}개는 이제 피그마와 다르지 않습니다.` : '',
    skipped ? `그사이 보드에서 또 고친 ${skipped}개는 그대로 두었습니다.` : '',
  ].filter(Boolean).join(' ') }
}
export interface Applied { elements: LEl[]; done: number; /** 본 뒤에 보드에서 바뀌어 덮지 않은 것 */ skipped: number; undo: Undo }
export interface Undo { was: LEl[]; /** 덮은 직후의 판 */ now: Map<string, number>; /** 겹침 순서를 바꾼 것과 그때의 차례 */ z?: ReadonlySet<string>; order?: string[] }
/** 고른 것만 피그마 내용으로 */
export function applyDiff(current: readonly LEl[], incoming: readonly LEl[], stamp: string, items: readonly DiffItem[], picked: ReadonlySet<string>): Applied {
  const byId = new Map(current.map(e => [e.id, e]))
  const want = items.filter(i => picked.has(i.id)), ok = want.filter(i => byId.get(i.id)?.version === i.version)
  const ids = new Set(ok.map(i => i.id)), lids = new Set(ok.map(i => linkId(byId.get(i.id)!)))
  // 지운 프레임 안의 것을 고르면 프레임도 함께 살려야 보임
  for (const i of ok) { const f = byId.get(byId.get(i.id)!.frameId ?? ''); if (i.how === '지움' && f?.isDeleted && linkId(f).startsWith(linkPrefix(stamp))) { ids.add(f.id); lids.add(linkId(f)) } }
  const plan = planSync(current, incoming.filter(e => lids.has(e.id)), stamp, { accept: ids, scope: lid => lids.has(lid), whole: incoming })
  const now = new Map<string, number>()
  for (const e of plan.elements) if (ids.has(e.id)) now.set(e.id, e.version)
  return { elements: plan.elements, done: ok.length, skipped: want.length - ok.length, undo: { was: current.filter(e => ids.has(e.id)), now, z: new Set([...allRestacks(current, linkPrefix(stamp)).keys()].filter(id => ids.has(id))), order: current.map(e => e.id) } }
}
/** 한 창에서 두 번에 나눠 덮은 것: 나중 것부터 차례로 모두 되돌림 → 되돌린 수 */
export const chainUndo = (last: () => number, before: (() => number) | null): (() => number) => () => { const n = last(); return n + (before?.() ?? 0) }
/** 덮은 것을 되돌림 — 그 뒤 보드에서 또 고친 것은 두고, 판은 올려서 다른 화면에도 되돌린 모습이 남게 */
export function undoDiff(current: readonly LEl[], u: Undo): { elements: LEl[]; done: number; skipped: number } {
  const was = new Map(u.was.map(e => [e.id, e]))
  let done = 0, skipped = 0
  const elements = current.map(e => {
    const w = was.get(e.id)
    if (!w) return e
    if (u.now.get(e.id) !== e.version) { skipped++; return e }
    done++
    return { ...w, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2_000_000_000) + 1, updated: Date.now() }
  })
  return { elements: u.z?.size && u.order && done ? putBack(elements, u.order, u.z) : elements, done, skipped }
}
