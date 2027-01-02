// 디자인 가이드의 값이 실제로 그리는 코드와 같은지, 예전 디자인을 옮길 때 글과 사진이 그대로인지
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { classicDoc, STARTERS, starterDoc } from '../src/lib/studio/classicModel.ts'
import { COLORS, GRID, PARTS, SHOW } from '../src/lib/studio/design.ts'
import { designOf, restyle } from '../src/lib/studio/restyle.ts'

const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8')
const series = read('lib/studio/series.ts'), brush = read('lib/studio/brush.ts')
test('색과 여백이 그리는 코드와 같다', () => {
  for (const c of COLORS) assert.ok((series + brush).includes(`'${c.value}'`), c.name)
  assert.ok(series.includes(`W = ${GRID.w}, H = ${GRID.h}, L = ${GRID.side}, R = ${GRID.w - GRID.side}`) && series.includes(`END = ${GRID.end}`))
  assert.ok(series.includes(`logo(445, ${GRID.logo}, 190`) && series.includes(`edge ? ${GRID.edge} : 0`) && series.includes(`W - 2 * o, ${GRID.check}, c, null`))
})
test('기본 템플릿은 모두 확정 디자인이고 가이드가 그 장을 보여 준다', () => {
  for (const s of STARTERS) assert.equal(designOf(s.series, starterDoc(s, '2027-01-02')), s.series === 'free' ? 'hand' : 'now', s.id)
  for (const [k, list] of Object.entries(SHOW)) { const d = starterDoc(STARTERS.find(s => s.id === k)!, '2027-01-02'); assert.equal(list.at(-1), d.pages.length - 1, k); const p = PARTS.find(x => x.key === k)!; assert.ok(p.pair && d.pages[p.pair.page], k) }
})
test('예전 인터뷰의 글과 사진을 그대로 옮긴다', () => {
  const d = classicDoc('interview', '2026-12-24', ['cover', 'photo', 'qa', 'end'])
  d.pages[0] = ['cover', 'c1', '브랜드', '담당', '제목', '작은 글', '하나\n둘\n셋']; d.pages[1] = ['photo', 'c2', '첫', '둘째', '말', '위']; d.pages[2] = ['qa', '', '질문', '답 그대로']
  d.photos = { c1: 'a', c2: 'b' }; d.adjust = { c2: [1.2, .4, .5] }; d.info = ['주소', '기간', '제공']
  const n = restyle('interview', d)!
  assert.equal(designOf('interview', n), 'now')
  assert.deepEqual(n.pages.map(p => p[0]), ['cover2', 'photo2', 'qa2', 'end2'])
  assert.deepEqual(n.pages[0].slice(3), ['담당', '브랜드', '제목 작은 글', '하나\n둘']); assert.deepEqual(n.pages[2].slice(2, 4), ['질문', '답 그대로'])
  assert.deepEqual([n.photos, n.adjust, n.info!.slice(0, 3)], [d.photos, d.adjust, d.info])
})
test('12월 30일에 하루 쓴 인터뷰의 장소와 기간이 제자리로 간다', () => {
  const d = classicDoc('interview', '2026-12-30', ['cover3', 'qa3', 'end3'])
  d.info = ['주소', '기간', '제공', '장소 글', '기간 글']; d.pages[0] = ['cover3', 'c1', '브랜드', '', '두 줄\n제목', '담당자가 말하는 어조로 길게 적은 소개 글을 한 줄에 모두 이어서 적은 것']
  const n = restyle('interview', d)!
  assert.deepEqual([n.info!.slice(0, 3), n.info!.slice(4)], [['주소', '기간', '제공'], ['장소 글', '기간 글']])
  assert.equal(n.pages[0][5], '두 줄 제목'); assert.equal(n.pages[0][6].split('\n').length, 2)
})
test('예전 HOW TO 를 주간 결산 모양으로 옮긴다', () => {
  const d = classicDoc('howto', '2026-12-29', ['cover', 'corner', 'corner', 'end'])
  d.pages[0] = ['cover', 'c1', '2가지', '아래 줄', '제목', '가\n나']; d.pages[1] = ['corner', 'c2', '첫\n코너', '하나\n둘', '어느 팝업 · 사진 더위클리']; d.pages[2] = ['corner', 'c3', '둘째', '셋', '다른 팝업']
  d.photos = { c1: 'a', c2: 'b', c3: 'c' }
  const n = restyle('howto', d)!
  assert.equal(designOf('howto', n), 'now')
  assert.deepEqual(n.pages.map(p => p[0]), ['week', 'list', 'item', 'item', 'end'])
  assert.equal(n.pages[0][2], '12월 5째주 팝업하우투'); assert.equal(n.pages[1][3], '첫 코너\n둘째'); assert.equal(n.pages[2][4], '어느 팝업\n사진 더위클리')
  assert.deepEqual(n.photos, { ...d.photos, c4: 'a' }); assert.equal(n.info![0], '26. 12. 29')
})
test('옮길 자리가 없거나 확정 디자인이면 그대로 둔다', () => {
  assert.equal(restyle('venue', classicDoc('venue', '2026-12-24', ['cover', 'two', 'end'])), null)
  assert.equal(restyle('trend', classicDoc('trend', '2027-01-02')), null)
  const blank = { pages: [['커버', 's0', '']], lead: '', caption: null, photos: {}, adjust: {} }
  assert.equal(designOf('trend', restyle('trend', blank)!), 'now'); for (const k of ['brand', 'items'] as const) assert.equal(restyle(k, blank), null)
  assert.equal(restyle('interview', { ...blank, photos: { s0: 'x' } }), null)
})
