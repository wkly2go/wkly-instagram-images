import test from 'node:test'
import assert from 'node:assert/strict'
import { sceneForSave, TOMBSTONE_MS, type BoardElement } from '../src/lib/board.ts'
import { planSync, stampIncoming, type LEl } from '../src/lib/figmaLink.ts'

const now = 100 * TOMBSTONE_MS, old = now - 3 * TOMBSTONE_MS
const frame = (id: string): LEl => ({ id, type: 'frame', x: 0, y: 0, width: 800, height: 600, version: 1, name: '가' })
const box = (id: string, f: string): LEl => ({ id, type: 'rectangle', x: 10, y: 10, width: 50, height: 50, version: 1, frameId: f })
const incoming = () => stampIncoming([frame('fg-La-1'), box('fg-La-2', 'fg-La-1'), box('fg-La-3', 'fg-La-1')])
const dead = (e: LEl): LEl => ({ ...e, isDeleted: true, version: 2, updated: old })
const save = (els: LEl[], links?: string[]) => sceneForSave(els as never as BoardElement[], {}, undefined, now, links).elements as never as LEl[]
const alive = (els: readonly LEl[]) => els.filter(e => !e.isDeleted).map(e => e.id)

test('보드에서 지운 것은 며칠 뒤에도 피그마에서 다시 들어오지 않음', () => {
  const [f, a, b] = incoming()
  const kept = save([f, dead(a), b], ['La'])
  assert.deepEqual(alive(planSync(kept, incoming(), 'La').elements), ['fg-La-1', 'fg-La-3'])
})
test('프레임째 지운 것도 다시 들어오지 않고, 안의 것의 흔적은 쌓아 두지 않음', () => {
  const [f, a, b] = incoming()
  const kept = save([dead(f), dead(a), dead(b)], ['La'])
  assert.deepEqual(kept.map(e => e.id), ['fg-La-1'])
  assert.deepEqual(alive(planSync(kept, incoming(), 'La').elements), [])
})
test('보드에서 그려 피그마에 만든 것을 지운 흔적도 남김', () => {
  const [f] = incoming()
  const mine = dead({ ...box('zz', 'fg-La-1'), customData: { fg: 'x', fgAs: { as: 'fg-La-9', el: 'zz' } } })
  assert.deepEqual(save([f, mine], ['La']).map(e => e.id), ['fg-La-1', 'zz'])
})
test('피그마에서 먼저 없어진 것 · 끊은 연결 · 그냥 지운 것의 흔적은 하루 뒤 버림', () => {
  const [f, a] = incoming()
  const gone = { ...dead(a), customData: { fgGone: true } }
  assert.deepEqual(save([f, gone, dead(box('plain', 'fg-La-1')), dead(box('fg-Lb-2', 'fg-Lb-1'))], ['La']).map(e => e.id), ['fg-La-1'])
})
test('연결 목록을 모르는 화면(외부인)에서는 피그마에서 온 흔적을 버리지 않음', () => {
  const [f, a] = incoming()
  assert.equal(save([f, dead(a), dead(box('plain', 'x'))]).length, 2)
})
