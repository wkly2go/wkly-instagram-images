// 포트폴리오 자동 업데이트 규칙 — 원본에 없는 숫자 · 금액 · 연락처는 넣지 못하고, 사진은 그 글의 본문 사진만
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isBuilding, isSite, issues, monthOf, noted, overLimit, photosOf, renamed, sameSite, smaller, sourceOf, toDraft, type Post } from '../supabase/functions/portfolio-update/rules.ts'

const IMG = (n: number) => `https://cdn.imweb.me/upload/S1/a${n}.jpg`, ALL = [1, 2, 3, 4].map(IMG)
const POST: Post = { idx: 1, title: '시험 매장', category: '공간브랜딩', url: 'https://www.thewklyn.com/x', thumb: null, at: null, client: null, period: '2026.07', place: '서울', scope: '시공', story: { overview: '1층과 2층으로 나눴다' } }
const P = '시험 매장은 1층과 2층을 한 동선으로 잇는다. '.repeat(5).trim()
const good = () => toDraft({ en: 'sample', ko: '시험 매장', cat: 5, meta: '시공 / 서울 / 2026', p: [P, P], why: '두 층을 한 동선으로 묶는다.', how: [{ name: '바닥', text: '트랙 그래픽' }, { name: '벽', text: '매립 진열' }, { name: '집기', text: '충전 진열대' }], photos: [1, 2, 9, 2, 3] }, ALL)!

test('맞는 글은 그대로 통과하고 사진 번호는 주소로 바뀐다', () => {
  const d = good()
  assert.deepEqual(issues(d, sourceOf(POST)), [])
  assert.deepEqual(d.photos, ALL.slice(0, 3))
  assert.equal(d.en, 'SAMPLE')
})
test('원본에 없는 숫자 · 금액 · 연락처 · 칸 나눔 글자를 막는다', () => {
  const src = sourceOf(POST), bad = (v: object) => issues({ ...good(), ...v }, src).join(' ')
  assert.match(bad({ why: '세 층 37평을 한 동선으로 묶는다.' }), /없는 숫자.*37/)
  assert.match(bad({ why: '공사비 2026만 원으로 층을 묶는다.' }), /금액/)
  assert.match(bad({ why: '문의는 a@b.co 로 받고 층을 묶는다.' }), /연락처/)
  assert.match(bad({ why: '두 층을 | 한 동선으로 묶는다.' }), /기호/)
  assert.match(bad({ photos: ALL.slice(0, 2) }), /사진을 3장/)
})
test('다른 글의 사진이나 바깥 주소는 고를 수 없다', () => {
  assert.deepEqual(toDraft({ ...good(), photos: ['https://evil.example/a.jpg', IMG(7), IMG(1)] }, ALL)!.photos, [IMG(1)])
  assert.equal(toDraft({ en: 'A' }, ALL), null)
})
test('본문 사진만 차례대로, 작은 사진과 댓글 아래는 뺀다', () => {
  const html = `<img src="${IMG(8)}"><div class='board_txt_area fr-view'><img src="${IMG(1)}"><img data-src='${IMG(2)}?w=1'><img src="${IMG(1)}"><img src="https://cdn.imweb.me/thumbnail/2026/x.jpg"><img src="${IMG(4).replace('cdn.', 'cdn-optimized.')}?w=1500"><img src="${IMG(2).replace('cdn.', 'cdn-optimized.')}?w=1500"></div><div class="comment_section"><img src="${IMG(3)}">`
  assert.deepEqual(photosOf(html), [IMG(1), IMG(2), IMG(4)])
  assert.deepEqual(photosOf('<img src="x">'), [])
  assert.equal(smaller(IMG(1)), 'https://cdn-optimized.imweb.me/upload/S1/a1.jpg?w=1500')
})
test('크루 소개와 개인 주택은 후보가 아니다', () => {
  assert.equal(isSite({ title: '현장 클리닝 크루', category: '팝업실행 크루', scope: null }), false)
  assert.equal(isSite({ title: 'Private Residential', category: '공간브랜딩', scope: null }), false)
  assert.equal(isSite(POST), true)
})
test('건축 관련 글은 후보가 아니고, 매장과 팝업은 남는다', () => {
  const at = (title: string, scope: string, category = '공간브랜딩') => isSite({ title, scope, category })
  for (const [t, s] of [['LH 김포 오피스텔', '현상설계 (유닛 개발)'], ['종로 루비온', '실시설계 · 현장감리'], ['화성시 동탄지원', '공간 브랜딩 · 상환경디자인'], ['성남의료원', '기본설계 · 실시설계'], ['St. Mary’s Eye & Surgery Center', '브랜딩 디자인'], ['퍼블릭 홍보관 — 건축 모형과 라운지', '디자인 기획·시공']]) assert.equal(at(t, s), false, t)
  for (const [t, s] of [['Garmin Flagship Store', '디자인 기획·시공'], ['Paris Baguette', '실시설계'], ['Cafe Auburndal', '설계 · 시공 감리']]) assert.equal(at(t, s), true, t)
  assert.equal(at('○○ 팝업 in 호텔', '시공', '팝업스토어'), true)
  assert.equal(isBuilding({ title: '시험', category: null, scope: null }), false)
})
test('같은 현장인지 이름으로 본다: 띄어쓰기 · 기호 · 풀어쓴 한글은 달라도 같고, 짧은 말로는 묶지 않는다', () => {
  assert.equal(sameSite('시험 매장, 성수 팝업', '시험매장 성수팝업'.normalize('NFD')), true)
  assert.equal(sameSite('Sample Flagship Store', '[시공] SAMPLE FLAGSHIP STORE 이태원'), true)
  assert.equal(sameSite('성수 팝업', '시험 매장 성수 팝업'), false)
  assert.equal(sameSite('시험 매장 성수 팝업', '시험 매장 홍대 팝업'), false)
  assert.equal(sameSite('', '시험 매장'), false)
})
test('이름과 연월', () => {
  assert.deepEqual(monthOf(Date.parse('2026-12-31T16:00:00Z')), { long: '2027년 1월', short: '2027.01' })
  assert.equal(renamed('포트폴리오 2026.12 (누끼).pdf', '2027.01'), '포트폴리오 2027.01 (누끼).pdf')
  assert.equal(noted('누끼 버전 · 총 150장', 152), '누끼 버전 · 총 152장')
})
test('AI 월 한도에 닿은 오류를 가려낸다', () => {
  assert.equal(overLimit(new Error('400 {"message":"You have reached your specified API usage limits."}')), true)
  assert.equal(overLimit(new Error('400 {"message":"image too large"}')), false)
  assert.equal(overLimit(null), false)
})
