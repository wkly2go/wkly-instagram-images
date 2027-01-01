import assert from 'node:assert/strict'
import test from 'node:test'
import type { Review } from '../src/lib/contentReview.ts'
import type { AutoSlot } from '../src/lib/studio/autoWeekApi.ts'
import { homeOfRound, howOut, isRoundup, placeOf, ROUNDUP_FILTER, rounds, roundText } from '../src/lib/studio/roundup.ts'

const slot = (id: string, title: string, day: string, status: AutoSlot['status'], review_id: string | null = null, form = '') => ({ id, title, day, hm: '15:00', line: 'interview', form, status, review_id, wait: [], studio: null }) as unknown as AutoSlot
const review = (id: string, title: string, kind: Review['kind'], status: Review['status'], posted_at: string | null = null) => ({ id, title, kind, status, posted_at, updated_at: '2026-12-31T00:00:00Z', posts: [] }) as unknown as Review

test('결산: 이름으로 저절로 들어오고, 주간 하우투와 옛 트렌드 리포트는 들어오지 않음', () => {
  for (const t of ['트렌드 결산 2026년 12월', '상권 결산 12월 홈페이지 글', '팝업 기획자의 시크릿 노트 · 12월 브랜드 인터뷰', '월간 트렌드 12월호', '2026 하반기 팝업 리포트', '1월 팝업 결산 여덟 장면']) assert.ok(isRoundup({ title: t }), t)
  assert.ok(isRoundup({ title: '', form: '월말 결산' }))
  for (const t of ['트렌드 리포트 NO.15: 영크크', '12월 5째주 팝업하우투', '한 주 결산', '시크릿 쇼룸 팝업']) assert.ok(!isRoundup({ title: t }), t)
  assert.ok(ROUNDUP_FILTER.split(',').every(x => /^(title|form)\.ilike\.\*[^,()]+\*$/.test(x)))
})

test('결산: 인스타그램 것과 홈페이지 것, 이름과 내용', () => {
  assert.equal(placeOf({ title: '상권 결산 12월 홈페이지 글', kind: '기타' }), '홈페이지')
  assert.equal(placeOf({ title: '상권 결산 2026년 12월', kind: '피드' }), '인스타그램')
  assert.deepEqual(roundText('상권 결산 12월 홈페이지 글'), ['상권 결산', '12월'])
  assert.deepEqual(roundText('[디자인 고치는 중] 홈페이지 글 · 팝업 기획자의 시크릿 노트'), ['팝업 기획자의 시크릿 노트', ''])
  assert.deepEqual(roundText('팝업 기획자의 시크릿 노트 · 12월 브랜드 인터뷰'), ['팝업 기획자의 시크릿 노트', '12월 브랜드 인터뷰'])
})

test('결산: 바로 올라가는 것과 적힌 시각에 올라가는 것을 나눠 적음', () => {
  const r = review('r', '상권 결산 2026년 12월', '피드', '검수 대기')
  assert.match(howOut(null, r), /바로/)
  assert.match(howOut(null, { ...r, status: '승인' }), /바로/)
  assert.match(howOut({ status: '확인 대기' }, r), /^확인하면 적힌 시각/)
  assert.match(howOut({ status: '승인' }, r), /^적힌 시각/)
  assert.equal(howOut({ status: '쉼' }, r), '')
  assert.equal(howOut(null, { ...r, status: '게시함' }), '')
  assert.doesNotMatch(howOut(null, { ...r, kind: '홈페이지' }), /바로/)
  assert.equal(howOut(null, { ...r, title: '[디자인 고치는 중] 상권 결산' }), '디자인 고치는 중')
})

test('결산: 예정된 것, 날짜 없는 것, 올린 것 차례이고 같은 편은 한 번만', () => {
  const list = rounds([slot('b', '시크릿 노트', '2027-01-03', '쉼', 'r2'), slot('a', '트렌드 결산', '2027-01-01', '승인', 'r1'), slot('x', '브랜드 인터뷰', '2027-01-02', '승인')],
    [review('r1', '트렌드 결산', '피드', '승인'), review('r2', '시크릿 노트', '피드', '검수 대기'), review('r3', '상권 결산 11월', '피드', '게시함', '2026-12-31T10:41:00Z'), review('r4', '상권 결산 12월', '피드', '검수 대기'), review('r5', '성수 팝업', '피드', '검수 대기')])
  assert.deepEqual(list.map(x => x.key), ['a', 'b', 'r4', 'r3'])
  assert.equal(list[3].at, '2026-12-31T19:41')
})

test('결산의 홈페이지 글: 연도와 매체 표시만 다른 같은 결산을 찾고, 다른 달이나 인스타 건은 아님', () => {
  const all = [review('a', '상권 결산 2026년 12월', '피드', '검수 대기'), review('b', '상권 결산 11월 홈페이지 글', '기타', '검수 대기'), review('c', '상권 결산 12월 홈페이지 글', '기타', '검수 대기')]
  assert.equal(homeOfRound('상권 결산 2026년 12월', all)?.id, 'c')
  assert.equal(homeOfRound('트렌드 결산 2026년 12월', all), null)
  assert.equal(homeOfRound('상권 결산 2026년 12월', [{ ...all[2], status: '내림' }]), null)
})
