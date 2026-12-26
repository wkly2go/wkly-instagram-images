import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sentences, summaryLines } from '../src/lib/summaryLines.ts'
import { adCompany, campaignLabel, reportCompany } from '../src/lib/adWorkspace.ts'

test('이름이 있는 줄은 이름과 내용으로 나눔', () => {
  assert.deepEqual(summaryLines('결과: 100클릭 · 문의 1\n- 조치: 소재 교체'), [{ label: '결과', text: '100클릭 · 문의 1' }, { label: '조치', text: '소재 교체' }])
})
test('한 덩어리로 쓴 예전 글은 문장마다 · 덧붙인 표시는 작은 제목으로, 글자는 잃지 않음', () => {
  const t = "예시 광고 1/1~7 10,000 · 100클릭 · 문의 1. 어떤 검색어가 '예시 낱말'에서 다른 뜻으로 이어져 보임이 줄었음(1/2~8. 확정 전). 소재는 승인 대기. [1/9 승인 후] 소재를 바꿈. [1/10 20시] 확인 못 함."
  const l = summaryLines(t)
  assert.deepEqual(l.filter(x => x.head).map(x => x.text), ['1/9 승인 후', '1/10 20시'])
  assert.equal(l.length, 7)
  assert.ok(l.every(x => x.text.length < 110))
  assert.equal(l.map(x => (x.head ? `[${x.text}]` : x.text)).join(' '), t)
})
test('날짜 · 번호 · 괄호 · 따옴표 · 굵게 안에서는 나누지 않음', () => {
  assert.deepEqual(sentences('2026. 12. 21. 점검함. 다음은 "좋다. 간다." 라고 함.'), ['2026. 12. 21. 점검함.', '다음은 "좋다. 간다." 라고 함.'])
  assert.deepEqual(sentences('1. 첫째. **가나다. 라마바.** 끝.'), ['1. 첫째.', '**가나다. 라마바.** 끝.'])
  assert.deepEqual(sentences('thewklyn.com 주소 v1.2 확인'), ['thewklyn.com 주소 v1.2 확인'])
})
test('회사 구분: 계정 이름표가 없는 아트리어 캠페인도 아트리어 · 함께 적은 보고서는 따로', () => {
  assert.equal(adCompany('ARTERIOR_검색_문의'), '아트리어')
  assert.equal(adCompany('WKLY_전환_검색_2612'), '더위클리')
  assert.equal(campaignLabel('[아트리어] ARTERIOR_검색_문의'), 'ARTERIOR_검색_문의')
  assert.deepEqual(['아트리어 광고 점검', '구글 광고 점검', '점검 (WKLY·아트리어)'].map(reportCompany), ['아트리어', '더위클리', null])
})
