// 슬라이드를 끌 때 다른 슬라이드에 맞춰 붙는 규칙 (lib/slideSnap.ts · 2027-01-02)
import test from 'node:test'
import assert from 'node:assert/strict'
import { carried, slideDrag, snapLinesOf, snapReach, snapSlides, wirePatches, SNAP_PX, type WEl } from '../src/lib/slideSnap.ts'
import { PAGE_GAP, type PageBox } from '../src/lib/boardPages.ts'

const W = 1920, H = 1080
const page = (id: string, x: number, y: number, o: Partial<PageBox> = {}): PageBox => ({ id, type: 'frame', x, y, width: W, height: H, ...o })
const A = page('a', 0, 0), B = page('b', W + PAGE_GAP, 0)

test('고른 것이 슬라이드뿐일 때만 맞춤 — 슬라이드 안의 것 · 섹션 · 지운 것이 섞이면 편집기가 하던 대로', () => {
  const els: PageBox[] = [A, B, { id: 't', type: 'text', x: 10, y: 10, width: 50, height: 20, frameId: 'a' }, page('sec', 0, 3000, { customData: { section: true } }), page('dead', 0, 5000, { isDeleted: true })]
  assert.deepEqual(slideDrag(els, ['b'])?.moving.map(p => p.id), ['b'])
  assert.deepEqual(slideDrag(els, ['b'])?.others.map(p => p.id), ['a'], '섹션 · 지운 슬라이드 · 안의 글은 기준이 아님')
  assert.equal(slideDrag(els, ['b', 't']), null)
  assert.equal(slideDrag(els, ['sec']), null)
  assert.equal(slideDrag(els, ['t']), null)
  assert.equal(slideDrag(els, []), null)
  assert.deepEqual(slideDrag(els, ['a', 'b'])?.others, [])
})

test('닿는 거리: 화면의 8px — 작게 볼수록 보드에서는 멀리서 붙음', () => {
  assert.equal(snapReach(1), SNAP_PX)
  assert.equal(snapReach(0.2), 40)
  assert.equal(snapReach(0), SNAP_PX, '배율을 모르면 100%로')
  assert.equal(snapReach(0.001), SNAP_PX / 0.01)
})

test('같은 끝: 위 · 왼쪽이 조금 어긋난 슬라이드는 옆 슬라이드와 같은 줄로', () => {
  // 옆 슬라이드(B 자리)에서 위로 12, 오른쪽으로 400 벗어난 자리 → 위 끝만 맞음
  const r = snapSlides([page('m', 4500, -12)], [A], 20)
  assert.deepEqual([r.dx, r.dy], [0, 12])
  // 위 · 가운데 · 아래가 함께 맞으므로(같은 크기) 줄 셋, 두 슬라이드를 잇는 길이
  const ys = r.guides.filter(g => g.axis === 'y')
  assert.deepEqual(ys.map(g => g.at).sort((m, n) => m - n), [0, H / 2, H])
  assert.ok(ys.every(g => g.kind === 'line' && g.from === 0 && g.to === 4500 + W))
  // 아래에 놓을 때 왼쪽 끝
  assert.deepEqual(snapSlides([page('m', 15, 2000)], [A], 20).dx, -15)
})

test('간격: 옆 슬라이드와 120 떨어진 자리에 붙음 (오른쪽 · 왼쪽 · 아래 · 위)', () => {
  const right = snapSlides([page('m', W + PAGE_GAP + 9, 7)], [A], 20)
  assert.deepEqual([right.dx, right.dy], [-9, -7])
  const gap = right.guides.find(g => g.kind === 'gap')!
  assert.deepEqual([gap.axis, gap.from, gap.to, gap.at], ['x', W, W + PAGE_GAP, H / 2])
  assert.deepEqual(snapSlides([page('m', -W - PAGE_GAP - 6, 0)], [A], 20).dx, 6)
  const under = snapSlides([page('m', 3, H + PAGE_GAP - 11)], [A], 20)
  assert.deepEqual([under.dx, under.dy], [-3, 11])
  assert.ok(under.guides.some(g => g.kind === 'gap' && g.axis === 'y' && g.from === H && g.to === H + PAGE_GAP))
  assert.deepEqual(snapSlides([page('m', 0, -H - PAGE_GAP + 5)], [A], 20).dy, -5)
})

test('간격은 옆에 나란한 슬라이드와만 — 멀리 위아래로 떨어진 슬라이드와는 끝 · 가운데만 맞음', () => {
  // 세로로 한참 아래: 가로 간격(120)은 보지 않고, 오른쪽 끝이 왼쪽 끝 + 120 인 자리에서도 안 붙음
  const r = snapSlides([page('m', W + PAGE_GAP + 9, 5000)], [A], 20)
  assert.deepEqual([r.dx, r.dy], [0, 0])
  assert.deepEqual(r.guides, [])
})

test('닿는 거리 밖이면 그대로 · 기준 슬라이드가 없으면 그대로', () => {
  assert.deepEqual(snapSlides([page('m', 777, 333)], [A], 20), { dx: 0, dy: 0, guides: [] })
  assert.deepEqual(snapSlides([page('m', 3, 3)], [], 20), { dx: 0, dy: 0, guides: [] })
  assert.deepEqual(snapSlides([page('m', 21, H + PAGE_GAP + 21)], [A], 20), { dx: 0, dy: 0, guides: [] })
})

test('가장 가까운 자리에 붙음 · 같은 거리면 간격이 먼저', () => {
  // 왼쪽 끝이 0 에서 6, 다른 슬라이드의 왼쪽 끝(10)에서 4 → 10 으로
  assert.equal(snapSlides([page('m', 6, 3000)], [A, page('c', 10, 6000)], 20).dx, 4)
  // 크기가 다른 슬라이드: 가운데 맞춤
  const small = page('m', 465, 2000, { width: 1000, height: 600 })
  assert.equal(snapSlides([small], [A], 20).dx, -5, '가운데(960)에 맞음')
})

test('크기가 다른 슬라이드와도 끝 · 가운데가 맞고, 맞춤선은 맞은 자리에', () => {
  const a4 = page('m', W + PAGE_GAP + 4, H - 794 - 6, { width: 1123, height: 794 })
  const r = snapSlides([a4], [A], 20)
  assert.deepEqual([r.dx, r.dy], [-4, 6], '옆 간격 120 · 아래 끝 맞춤')
  assert.deepEqual(r.guides.filter(g => g.axis === 'y').map(g => [g.kind, g.at]), [['line', H]])
})

test('세로로 줄 선 슬라이드 여럿과 왼쪽 끝이 같으면 맞춤선은 하나로 길게', () => {
  const col = [A, page('c', 0, H + PAGE_GAP), page('d', 0, 2 * (H + PAGE_GAP))]
  const r = snapSlides([page('m', 5, 3 * (H + PAGE_GAP) + 4)], col, 20)
  assert.deepEqual([r.dx, r.dy], [-5, -4])
  const xs = r.guides.filter(g => g.axis === 'x' && g.kind === 'line')
  assert.equal(xs.length, 3, '왼쪽 · 가운데 · 오른쪽 하나씩')
  assert.ok(xs.every(g => g.from === 0 && g.to === 4 * H + 3 * PAGE_GAP))
})

test('여러 슬라이드를 함께 끌면 묶음의 바깥 끝으로 맞추고 모두 같은 거리만큼', () => {
  const r = snapSlides([page('m1', 2 * (W + PAGE_GAP) + 7, 4), page('m2', 3 * (W + PAGE_GAP) + 7, 4)], [A, B], 20)
  assert.deepEqual([r.dx, r.dy], [-7, -4])
})

test('끈 거리에서 다시 셈해도 같은 답 — 붙은 자리에서 또 붙이면 더 옮기지 않음', () => {
  const raw = page('m', W + PAGE_GAP + 9, 7), r = snapSlides([raw], [A], 20)
  const again = snapSlides([{ ...raw, x: raw.x + r.dx, y: raw.y + r.dy }], [A], 20)
  assert.deepEqual([again.dx, again.dy], [0, 0])
  assert.ok(again.guides.length > 0, '맞은 자리에서는 맞춤선이 그대로 보임')
})

test('편집기 맞춤선 꼴: 줄은 두 점 · 간격은 방향과 두 끝', () => {
  assert.deepEqual(snapLinesOf([{ kind: 'line', axis: 'x', at: 10, from: 0, to: 50 }, { kind: 'line', axis: 'y', at: 7, from: 1, to: 9 }, { kind: 'gap', axis: 'x', at: 540, from: 1920, to: 2040 }, { kind: 'gap', axis: 'y', at: 960, from: 1080, to: 1200 }]), [
    { type: 'points', points: [[10, 0], [10, 50]] },
    { type: 'points', points: [[1, 7], [9, 7]] },
    { type: 'gap', direction: 'horizontal', points: [[1920, 540], [2040, 540]] },
    { type: 'gap', direction: 'vertical', points: [[960, 1080], [960, 1200]] },
  ])
})

test('함께 옮길 것: 그 슬라이드와 안에 든 것만', () => {
  const els: WEl[] = [{ id: 'a', type: 'frame', x: 0, y: 0, width: W, height: H }, { id: 't', type: 'text', x: 1, y: 1, width: 5, height: 5, frameId: 'a' }, { id: 'gone', type: 'text', x: 1, y: 1, width: 5, height: 5, frameId: 'a', isDeleted: true }, { id: 'u', type: 'text', x: 1, y: 1, width: 5, height: 5, frameId: 'b' }, { id: 'free', type: 'rectangle', x: 1, y: 1, width: 5, height: 5 }]
  assert.deepEqual(carried(els, new Set(['a'])).map(e => e.id), ['a', 't'])
})

test('이어진 화살표: 옮긴 쪽 끝만 같은 거리로 따라가고 반대쪽 끝은 제자리', () => {
  const arrow = (o: Partial<WEl>): WEl => ({ id: 'w', type: 'arrow', x: 100, y: 100, width: 200, height: 0, points: [[0, 0], [100, 0], [200, 0]], ...o })
  const moved = new Set(['a', 'in'])
  // 끝이 옮긴 슬라이드에: 시작은 그대로, 끝은 (6, -4) 만큼
  const [end] = wirePatches([arrow({ endBinding: { elementId: 'a' } })], moved, 6, -4)
  assert.deepEqual([end.x, end.y, end.points], [100, 100, [[0, 0], [103, -2], [206, -4]]])
  assert.deepEqual([end.width, end.height], [206, 4])
  // 시작이 옮긴 슬라이드 안의 도형에: 시작점이 따라가고 끝점은 보드에서 같은 자리(300, 100)
  const [start] = wirePatches([arrow({ startBinding: { elementId: 'in' } })], moved, 6, -4)
  assert.deepEqual([start.x, start.y], [106, 96])
  assert.deepEqual([start.x + start.points![2][0], start.y + start.points![2][1]], [300, 100])
  // 두 끝이 다 옮겨지면 통째로
  assert.deepEqual(wirePatches([arrow({ startBinding: { elementId: 'a' }, endBinding: { elementId: 'in' } })], moved, 6, -4), [{ id: 'w', x: 106, y: 96 }])
  // 상관없는 화살표 · 함께 옮겨진 화살표 · 지운 것 · 한쪽만 옮겨지는 꺾은선은 그대로
  assert.deepEqual(wirePatches([arrow({ endBinding: { elementId: 'other' } }), arrow({ id: 'in', endBinding: { elementId: 'a' } }), arrow({ isDeleted: true, endBinding: { elementId: 'a' } }), arrow({ elbowed: true, endBinding: { elementId: 'a' } })], moved, 6, -4), [])
  assert.deepEqual(wirePatches([arrow({ endBinding: { elementId: 'a' } })], moved, 0, 0), [])
})
