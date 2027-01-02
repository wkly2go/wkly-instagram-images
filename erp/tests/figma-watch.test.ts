// 피그마 실시간 살피기를 가짜 피그마로 몇 분씩 돌려 봄 (2027-01-02 '텍스트 자동 반영을 재현하고 원인을 조사해 안정화해줘')
// 가짜 피그마: 고치면 내용과 시각(초 단위)이 바로 바뀌고, 저장할 때 내용은 그대로인데 시각만 한 번 더 바뀜.
import assert from 'node:assert/strict'
import test from 'node:test'
import { autoDue, liveNext, needsSync, newLiveSeen, probeEvery, syncCost, holdUntil, type FigmaLink } from '../src/lib/figmaLink.ts'
import { FigmaWatch, PACE, SLOW_RETRY_MS, clock, linkState } from '../src/lib/figmaWatch.ts'

const T0 = Date.parse('2027-01-02T00:00:00Z'), iso = (t: number) => new Date(t).toISOString(), sec = (t: number) => Math.floor(t / 1000) * 1000
const link = (o: Partial<FigmaLink> = {}): FigmaLink => ({ stamp: 'Lx', url: 'https://www.figma.com/design/KEY123456789/x', key: 'KEY123456789', title: '', page: 'p', nodes: [{ id: '1:1', name: '' }], ox: 0, oy: 0, modified: iso(T0), synced_at: iso(T0), auto: true, ...o })

interface World { edits: number[]; saves?: number[]; fail?: [number, number]; until: number; /** 누르면 맞추기 */ press?: number }
interface Rules { /** 누르면 맞추기가 시각을 내용을 받은 뒤에 묻는지 */ late?: boolean; turn(l: FigmaLink, t: number): { since: string | null } | null; failed(t: number): void; due(l: FigmaLink, m: string, t: number): boolean; slow(): boolean; moved(t: number): void; synced(c: boolean, t: number): void; pressed(t: number): void; wants(l: FigmaLink, m: string): boolean }
/** 고침마다 보드에 들어가기까지 걸린 시간(초) · 끝까지 안 들어가면 Infinity. 읽기는 0.5초 뒤 내용, 1.5초 뒤 끝 */
function run(w: World, r: Rules) {
  let l = link(), shown = 0, calls: number[] = []
  const took = w.edits.map(() => Infinity)
  const at = (t: number, list = w.edits) => list.filter(e => T0 + e <= t).length
  const stampAt = (t: number, all: number[]) => iso(sec(Math.max(T0, ...all.filter(e => T0 + e <= t).map(e => T0 + e))))
  const sync = (t: number, modified: string, manual = false) => {
    const got = at(t + 500)
    calls.push(t)
    const changed = got !== shown
    if (changed) { for (let i = shown; i < got; i++) took[i] = (t + 1500 - T0 - w.edits[i]) / 1000; shown = got }
    l = { ...l, modified, synced_at: iso(t + 1500) }
    if (manual) r.pressed(t); else r.synced(changed, t + 1500)
  }
  for (let t = T0; t < T0 + w.until; t += 500) {
    if (w.press !== undefined && t === T0 + w.press) { sync(t, stampAt(t + (r.late ? 1_000 : 0), [...w.edits, ...(w.saves ?? [])]), true); continue }
    const turn = r.turn(l, t)
    let m: string | null = null
    if (turn) {
      calls.push(t)
      if (w.fail && t >= T0 + w.fail[0] && t < T0 + w.fail[1]) r.failed(t)
      else m = stampAt(t, [...w.edits, ...(w.saves ?? [])])
    } else if (r.slow() && t % 15_000 === 0) m = stampAt(t, w.saves ?? [])
    if (!m || !r.wants(l, m)) continue
    r.moved(t)
    if (r.due(l, m, t)) sync(t, m)
  }
  let most = 0
  for (const t of calls) most = Math.max(most, calls.filter(c => c > t - 60_000 && c <= t).length)
  return { took, most }
}
/** 고치기 전 편집기의 판단 그대로 (BoardEditorCore 2027-01-02 아침 판) */
function before(): Rules {
  const seen = newLiveSeen(); let still = 0, last = T0, fails = 0
  return {
    late: true,
    turn(l, t) { const n = liveNext([l], seen, t, { every: Math.min(60_000, probeEvery(t - last) * (1 + Math.min(3, still))) }); if (!n.link || n.wait > 0) return null; seen.asked.push(t); seen.last[l.key] = t; return { since: l.modified } },
    failed() { if (++fails >= 2) seen.slow.add('KEY123456789') }, slow: () => seen.slow.size > 0,
    wants: (l, m) => needsSync(l, m), due: (l, m, t) => autoDue(l, m, t), moved(t) { last = t }, synced(c) { still = c ? 0 : still + 1 }, pressed() { /* 아무것도 안 함 */ },
  }
}
function after(): Rules {
  const w = new FigmaWatch(T0); w.soon = false
  return {
    turn: (l, t) => { const n = w.turn([l], t); return n && { since: n.since } }, failed: t => w.failed('KEY123456789', t), slow: () => w.seen.slow.size > 0,
    wants: (l, m) => w.wants(l, m), due: (l, m, t) => w.due(l, m, t), moved: t => w.moved(t), synced: (c, t) => w.synced('Lx', c, t), pressed: t => w.pressed(t),
  }
}
const s = (...v: number[]) => v.map(x => x * 1000)

test('재현 ①: 저장이 시각만 몇 번 바꾼 뒤에 고친 글 — 전에는 30초를 넘김, 지금은 20초 안', () => {
  // 여러 때에 고쳐 보고 가장 늦은 것
  const worst = (r: () => Rules) => Math.max(...Array.from({ length: 60 }, (_, i) => run({ edits: s(5, 150 + i), saves: s(35, 65, 95, 125), until: 300_000 }, r()).took[1]))
  assert.ok(worst(before) > 30, `전: ${worst(before)}초`)
  assert.ok(worst(after) <= 20, `지금: ${worst(after)}초`)
})
test('재현 ②: 받아 오는 바로 그때 고친 글 — 전에는 다음에 또 고칠 때까지 안 들어감', () => {
  const lost = (r: () => Rules) => Array.from({ length: 160 }, (_, i) => run({ edits: [40_000 + i * 100, 41_200 + i * 100], until: 160_000 }, r()).took[1]).filter(x => x === Infinity).length
  assert.ok(lost(before) > 0, '고치기 전 규칙에서는 놓치는 때가 있음')
  assert.equal(lost(after), 0)
})
test('재현 ③: 피그마가 잠깐 두 번 답하지 않은 뒤 — 전에는 그 뒤로 늘 저장을 기다림', () => {
  const w = { edits: s(400), saves: s(460), fail: [20_000, 60_000] as [number, number], until: 600_000 }
  assert.ok(run(w, before()).took[0] >= 60)
  assert.ok(run(w, after()).took[0] <= 20)
  assert.equal(SLOW_RETRY_MS, 300_000)
})
test('재현 ④: 누르면 맞추기가 받는 사이에 고친 글 — 전에는 안 들어감', () => {
  const w = { edits: [5_000, 60_700], press: 60_000, until: 200_000 }
  assert.equal(run(w, before()).took[1], Infinity)
  assert.ok(run(w, after()).took[1] <= 24)
})
test('누르면 맞추기 뒤에도 바로 15초마다로 돌아옴', () => {
  const w = { edits: s(5, 133, 160), saves: s(35, 65, 95, 125), press: 135_000, until: 300_000 }
  assert.ok(run(w, after()).took[2] <= 22)
})
test('한 번 고친 글은 어느 때에 고쳐도 20초 안, 잇따라 고치면 마지막 것까지 모두 들어감', () => {
  for (let i = 0; i < 40; i++) assert.ok(run({ edits: [60_000 + i * 500], until: 120_000 }, after()).took[0] <= 20)
  const many = run({ edits: Array.from({ length: 120 }, (_, i) => 10_000 + i * 2_000), until: 400_000 }, after())
  assert.ok(many.took.every(x => x <= 25), `${Math.max(...many.took)}초`)
  // 살피기 1 + 내용 1 씩 셈 — 피그마 한도 분당 10번 안
  assert.ok(many.most <= 10 && syncCost(1) === 2, `분당 ${many.most}`)
})
test('다른 페이지만 계속 고치는 중이면 네 번 뒤부터 30초마다 · 창으로 돌아오면 다시 15초마다', () => {
  const w = new FigmaWatch(T0)
  for (let i = 0; i < 3; i++) w.synced('Lx', false, T0)
  assert.equal(w.every(T0), 15_000)
  w.synced('Lx', false, T0); assert.equal(w.every(T0), 30_000)
  w.back(T0); assert.equal(w.every(T0), 15_000)
  assert.equal(PACE, `${probeEvery(0) / 1000}초마다`, '화면 글과 실제 간격이 같음')
})
test('바뀐 것을 받은 뒤에는 시각이 같아도 한 번만 더 받아 확인', () => {
  const w = new FigmaWatch(T0), l = link({ synced_at: iso(T0 - 60_000) })
  w.synced('Lx', true, T0)
  assert.equal(w.turn([l], T0)?.since, null, '구조를 통째로 받음')
  assert.equal(w.due(l, l.modified, T0), true)
  assert.equal(w.due({ ...l, auto: false }, l.modified, T0), false)
  w.synced('Lx', false, T0)
  assert.equal(w.due(l, l.modified, T0), false)
})
test('보기 권한뿐인 파일은 5분이 지나도 직접 읽지 않음', () => {
  const w = new FigmaWatch(T0); w.read('KEY123456789', true)
  assert.equal(w.turn([link()], T0 + 3_600_000), null)
  assert.equal(w.slow('KEY123456789'), 'viewer')
})
test('상태 글: 멈춤 · 오류 · 꺼짐이 섞이지 않고 하나만, 까닭과 함께', () => {
  const now = T0, st = (l: Partial<FigmaLink>, x = {}, o = {}) => linkState(link(l), x, { now, ...o }).label
  assert.equal(st({}), '실시간')
  assert.equal(st({ auto: false }), '자동 꺼짐')
  assert.equal(st({ hold: holdUntil(300, now) }, { error: { at: now, text: 'x' } }), '잠시 멈춤')
  assert.equal(st({}, { error: { at: now, text: '못 받음' } }), '오류')
  assert.equal(st({}, {}, { online: false }), '잠시 멈춤')
  assert.equal(st({}, { slow: 'viewer' }), '느리게 확인')
  assert.equal(st({}, {}, { busy: true }), '맞추는 중')
  assert.match(linkState(link(), { every: 30_000 }, { now }).why, /30초마다/)
  assert.equal(clock(null), '아직 없음')
})
