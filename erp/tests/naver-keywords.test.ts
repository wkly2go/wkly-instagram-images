// 네이버 검색어 조정 규칙 (supabase/functions/naver-keywords/rules.ts)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { changeProblems, keywordProblem, volume } from '../supabase/functions/naver-keywords/rules.ts'

const G = [{ name: '대관', keywords: ['성수팝업대관'] }, { name: '대행', keywords: ['팝업대행'] }]
test('입찰가는 5,000 까지 · 10 단위 · 집행안의 검색어만', () => {
  assert.deepEqual(changeProblems(G, { bids: [{ group: 0, keyword: '성수팝업대관', bid: 2500 }] }), [])
  assert.ok(changeProblems(G, { bids: [{ group: 0, keyword: '성수팝업대관', bid: 5010 }] }).length)
  assert.ok(changeProblems(G, { bids: [{ group: 0, keyword: '성수팝업대관', bid: 2505 }] }).length)
  assert.ok(changeProblems(G, { bids: [{ group: 1, keyword: '성수팝업대관', bid: 2500 }] }).length)
  assert.ok(changeProblems(G, { bids: [{ group: 7, keyword: '성수팝업대관', bid: 2500 }] }).length)
  assert.ok(changeProblems(G, {}).length)
})
test("새 검색어: '광고' · '홍보'만 있는 것과 쓰지 않는 브랜드는 막고, 겹치면 막음", () => {
  assert.equal(keywordProblem('홍대팝업대관'), null)
  for (const k of ['광고', '홍보대행사', '하이브팝업', '포켓몬팝업', '팝업 대관']) assert.ok(keywordProblem(k), k)
  assert.ok(changeProblems(G, { add: [{ group: 1, keyword: '성수팝업대관', bid: 1000 }] }).length)
  // 집행안에는 있지만 네이버에 들어가지 않은 검색어는 같은 묶음에 다시 넣을 수 있음
  assert.deepEqual(changeProblems(G, { add: [{ group: 0, keyword: '성수팝업대관', bid: 1000 }] }), [])
})
test('확장 소재: 글자 수와 우리 홈페이지 주소', () => {
  const link = (name: string, final = 'https://www.thewklyn.com/space') => ({ name, final })
  assert.deepEqual(changeProblems(G, { ext: [{ group: 0, type: 'SUB_LINKS', body: [link('대관 공간'), link('인터뷰'), link('문의')] }, { group: 0, type: 'DESCRIPTION_EXTRA', body: { description: '층수와 면적, 사진을 비교하세요.' } }] }), [])
  assert.ok(changeProblems(G, { ext: [{ group: 0, type: 'SUB_LINKS', body: [link('대관 공간'), link('인터뷰'), link('문의', 'https://www.thewklyn.com.evil.com/')] }] }).length)
  assert.ok(changeProblems(G, { ext: [{ group: 0, type: 'SUB_LINKS', body: [link('대관 공간'), link('문의')] }] }).length)
  assert.ok(changeProblems(G, { ext: [{ group: 0, type: 'HEADLINE', body: { headline: '열다섯 글자를 넘기는 아주 긴 제목' } }] }).length)
})
test("검색량 '< 10' 은 5 로", () => { assert.equal(volume('< 10'), 5); assert.equal(volume(320), 320) })
test('하루 예산 · 켜기 · 지우기를 하는 길이 없고, 집행안을 본 뒤에만 바꿈', async () => {
  const src = await readFile(new URL('../supabase/functions/naver-keywords/index.ts', import.meta.url), 'utf8')
  assert.ok(!/fields: 'budget'|dailyBudget:|userLock: false \}|'DELETE'|'PUT', `\/ncc\/campaigns/.test(src))
  const f = src.slice(src.indexOf('async function apply('))
  assert.ok(f.indexOf('planAd()') < f.indexOf('client()') && f.indexOf('changeProblems') < f.indexOf('client()'))
})
test('묶음 입찰가는 내리기만 · 우리가 넣은 검색어는 제외하지 않음', async () => {
  assert.deepEqual(changeProblems(G, { groupBid: [{ group: 0, bid: 300 }], block: [{ group: 0, keyword: '성수팝업일정' }] }), [])
  assert.ok(changeProblems(G, { groupBid: [{ group: 2, bid: 300 }] }).length)
  assert.ok(changeProblems(G, { groupBid: [{ group: 0, bid: 60 }] }).length)
  assert.ok(changeProblems(G, { block: [{ group: 1, keyword: '성수팝업대관' }] }).length)
  assert.ok(changeProblems(G, { block: [{ group: 0, keyword: '성수 팝업' }] }).length)
  assert.match(await readFile(new URL('../supabase/functions/naver-keywords/index.ts', import.meta.url), 'utf8'), /x\.bid >= Number\(now\.bidAmt\)\) throw/)
})
