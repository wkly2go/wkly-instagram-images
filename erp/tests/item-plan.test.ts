// 팝업 아이템 배포 일정: 금 · 토 10시부터, 하루 65건, 먼저 끝나는 팝업부터
import assert from 'node:assert/strict'
import test from 'node:test'
import { heldItems, itemAt, itemDays, planItems, stateCounts, type ItemPost } from '../src/lib/studio/itemPlan.ts'
import { emptyItem } from '../src/lib/studio/popup.ts'

const at = (s: string) => Date.parse(`${s}:00+09:00`)
const row = (id: string, n: number, ends: string, x = {}) => ({ id, title: id, ends, links: {}, item_hand: {}, items: Array.from({ length: n }, (_, i) => ({ ...emptyItem(`${id}${i}`), heading: `${i}` })), ...x })
const post = (source_id: string, key: string, x: Partial<ItemPost> = {}): ItemPost => ({ source_id, key, status: '승인', publish_at: '2027-01-01T01:00:00Z', approved_at: '2026-12-31T00:00:00Z', posted_at: null, url: null, error: null, ...x })
const look = (days: ReturnType<typeof planItems>) => days.map(d => [d.day, d.groups.map(g => `${g.popup}${g.hand ? '*' : ''}:${stateCounts(g.lines).map(([s, n]) => `${s}${n}`)}`)])

test('올리는 날은 금요일과 토요일, 밤 9시가 지나면 다음 날', () => {
  assert.deepEqual(itemDays(at('2026-12-31T20:00'), 3), ['2027-01-01', '2027-01-02', '2027-01-08'])
  assert.deepEqual(itemDays(at('2027-01-01T20:59'), 1), ['2027-01-01']); assert.deepEqual(itemDays(at('2027-01-02T21:00'), 1), ['2027-01-08'])
  assert.equal(itemAt(at('2026-12-31T20:00')), '2027-01-01T01:00:00.000Z'); assert.equal(itemAt(at('2027-01-01T09:00')), '2027-01-01T01:00:00.000Z'); assert.equal(itemAt(at('2027-01-01T12:00')), null)
})
test('확인한 것 먼저, 먼저 끝나는 팝업부터, 하루 65건을 넘으면 다음 날', () => {
  const rows = [row('b', 40, '2027-01-20'), row('a', 30, '2027-01-05'), row('c', 5, '2027-01-03')]
  assert.deepEqual(look(planItems(rows, rows[0].items.map(i => post('b', i.id)), at('2026-12-31T20:00'))), [['2027-01-01', ['b:대기40', 'c:확인 전5', 'a:확인 전20']], ['2027-01-02', ['a:확인 전10']]])
})
test('직접 올리는 것은 정한 날에, 주소가 오면 올림, 지났는데 없으면 확인 필요', () => {
  const hand = Object.fromEntries(Array.from({ length: 63 }, (_, i) => [`h${i}`, '2027-01-01'])), rows = [row('h', 63, '2027-01-03', { item_hand: hand, links: { h0: 'https://www.thewklyn.com/x?idx=1' } }), row('n', 4, '2027-01-09')]
  assert.deepEqual(look(planItems(rows, [], at('2027-01-01T11:00'))), [['2027-01-01', ['h*:대기62,올림1', 'n:확인 전2']], ['2027-01-02', ['n:확인 전2']]])
  assert.deepEqual(look(planItems([rows[0]], [], at('2027-01-02T11:00')))[0], ['2027-01-01', ['h*:확인 필요62,올림1']])
})
test('올린 날에 주소를 보이고, 예전에 올려 날을 모르는 것은 일정에 넣지 않는다', () => {
  const r = row('p', 3, '2027-01-09', { links: { p0: 'https://www.thewklyn.com/x?idx=1', p1: 'https://www.thewklyn.com/x?idx=2' } })
  const days = planItems([r], [post('p', 'p0', { status: '올림', posted_at: '2027-01-01T03:00:00Z' }), post('p', 'p2', { status: '실패', error: '로그인' })], at('2027-01-03T11:00'))
  assert.deepEqual(look(days), [['2027-01-01', ['p:실패1,올림1']], ['2027-01-08', []], ['2027-01-09', []]])
  assert.equal(days[0].groups[0].lines[0].url, 'https://www.thewklyn.com/x?idx=1'); assert.equal(days[0].groups[0].lines[1].why, '로그인')
})
test('올렸거나 줄에 섰거나 직접 올리는 것은 다시 보내지 않는다', () => {
  assert.deepEqual(Object.keys(heldItems({ id: 'p', links: { a: 'u' }, item_hand: { b: '2027-01-01' } }, [{ source_id: 'p', key: 'c' }, { source_id: 'q', key: 'd' }])).sort(), ['a', 'b', 'c'])
})
