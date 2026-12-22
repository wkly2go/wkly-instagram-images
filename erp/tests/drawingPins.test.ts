import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanNote, clickToRatio, countOpen, isPinKind, keepPicked, movePins, numberPins, ratioToPercent, ratioToPx, visiblePins, type PinLike } from '../src/lib/drawingPins.ts'

const pin = (id: string, at: string, p: Partial<PinLike> = {}): PinLike => ({ id, page: 1, x: 0.5, y: 0.5, status: '열림', created_at: at, ...p })

test('누른 점 → 비율 좌표 (그림 칸 기준)', () => {
  const box = { left: 100, top: 50, width: 800, height: 400 }
  assert.deepEqual(clickToRatio(500, 250, box), { x: 0.5, y: 0.5 })
  assert.deepEqual(clickToRatio(100, 50, box), { x: 0, y: 0 })
  assert.deepEqual(clickToRatio(900, 450, box), { x: 1, y: 1 })
  assert.deepEqual(clickToRatio(300, 150, box), { x: 0.25, y: 0.25 })
})

test('그림 밖 · 크기 모름은 null', () => {
  const box = { left: 100, top: 50, width: 800, height: 400 }
  assert.equal(clickToRatio(99, 100, box), null)
  assert.equal(clickToRatio(500, 451, box), null)
  assert.equal(clickToRatio(10, 10, { left: 0, top: 0, width: 0, height: 0 }), null)
  assert.equal(clickToRatio(Number.NaN, 10, box), null)
})

test('화면 폭이 달라져도 같은 자리 (비율 → 픽셀 왕복)', () => {
  const wide = { left: 0, top: 0, width: 1200, height: 600 }
  const r = clickToRatio(300, 450, wide)!
  assert.deepEqual(ratioToPx(r.x, r.y, 1200, 600), { left: 300, top: 450 })
  assert.deepEqual(ratioToPx(r.x, r.y, 360, 180), { left: 90, top: 135 })
  assert.deepEqual(ratioToPercent(r.x, r.y), { left: '25%', top: '75%' })
})

test('범위를 벗어난 저장 값은 그림 안으로', () => {
  assert.deepEqual(ratioToPx(-0.2, 1.4, 100, 100), { left: 0, top: 100 })
  assert.deepEqual(ratioToPercent(2, -1), { left: '100%', top: '0%' })
})

test('번호는 만든 순서 · 해결돼도 그대로', () => {
  const pins = [pin('c', '2026-12-03T00:00:00Z'), pin('a', '2026-12-01T00:00:00Z', { status: '해결' }), pin('b', '2026-12-02T00:00:00Z')]
  const no = numberPins(pins)
  assert.equal(no.get('a'), 1)
  assert.equal(no.get('b'), 2)
  assert.equal(no.get('c'), 3)
  const same = numberPins([pin('z', '2026-12-01T00:00:00Z'), pin('y', '2026-12-01T00:00:00Z')])
  assert.equal(same.get('y'), 1)
  assert.equal(same.get('z'), 2)
})

test('열림만 거르기 · 쪽 거르기 · 번호 순', () => {
  const pins = [pin('c', '2026-12-03T00:00:00Z'), pin('a', '2026-12-01T00:00:00Z', { status: '해결' }), pin('b', '2026-12-02T00:00:00Z', { page: 2 })]
  assert.deepEqual(visiblePins(pins).map(p => p.id), ['a', 'b', 'c'])
  assert.deepEqual(visiblePins(pins, { openOnly: true }).map(p => p.id), ['b', 'c'])
  assert.deepEqual(visiblePins(pins, { page: 1 }).map(p => p.id), ['a', 'c'])
  assert.deepEqual(visiblePins(pins, { page: 1, openOnly: true }).map(p => p.id), ['c'])
  assert.equal(countOpen(pins), 2)
})

test('메모 다듬기', () => {
  assert.equal(cleanNote('  타일  들뜸\n확인 '), '타일 들뜸 확인')
  assert.equal(cleanNote('   '), null)
  assert.equal(cleanNote('가'.repeat(600))!.length, 500)
})

test('종류 확인', () => {
  assert.equal(isPinKind('하자'), true)
  assert.equal(isPinKind('메모'), false)
})

test("'열림만'에서 해결된 핀은 고르기가 풀림", () => {
  const pins = [pin('a', '2026-12-01T00:00:00Z'), pin('b', '2026-12-02T00:00:00Z')]
  assert.equal(keepPicked('a', visiblePins(pins, { openOnly: true })), 'a')
  const after = pins.map(p => (p.id === 'a' ? { ...p, status: '해결' as const } : p))
  assert.equal(keepPicked('a', visiblePins(after, { openOnly: true })), null)
  assert.equal(keepPicked('a', visiblePins(after)), 'a')
  assert.equal(keepPicked('없는핀', visiblePins(after)), null)
  assert.equal(keepPicked(null, visiblePins(after)), null)
})

test('도면을 옮기면 그 도면의 핀만 새 프로젝트로 · 핀이 없어도 그대로', () => {
  const rows = [
    { id: '1', project_id: 'p1', file_key: 'a.jpg' },
    { id: '2', project_id: 'p1', file_key: 'b.jpg' },
    { id: '3', project_id: 'p2', file_key: 'a.jpg' },
    { id: '4', project_id: 'p1', file_key: 'a.jpg' },
  ]
  const moved = movePins(rows, 'a.jpg', 'p1', 'p3')
  assert.deepEqual(moved.map(r => r.project_id), ['p3', 'p1', 'p2', 'p3'])
  assert.deepEqual(moved.filter(r => r.project_id === 'p3' && r.file_key === 'a.jpg').map(r => r.id), ['1', '4'])
  assert.equal(rows[0].project_id, 'p1')
  assert.deepEqual(movePins(rows, '없는도면.jpg', 'p1', 'p3'), rows)
  assert.deepEqual(movePins([], 'a.jpg', 'p1', 'p3'), [])
})
