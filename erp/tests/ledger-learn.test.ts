// 입출금 장부: 사람이 고른 분류 기억 (2026-12-22)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classify, learnFrom, setLearned, learnedOf } from '../src/lib/ledgerImport.ts'

test('같은 거래처는 사람이 고른 분류로', () => {
  setLearned(learnFrom([
    { counterparty: '(주)한빛조명', direction: '출금', category: '재료 · 자재', needs_review: false },
    { counterparty: '한빛조명', direction: '출금', category: '재료 · 자재', needs_review: false },
  ]))
  const k = classify('한빛조명 · 이체', '출금', 330000, '2026-12-20', [])
  assert.equal(k.category, '재료 · 자재')
  assert.equal(k.needs_review, false)
  // 입금은 다른 기억
  assert.equal(learnedOf('한빛조명', '입금'), null)
})
test('분류가 갈리면 쓰지 않음 · 확인 필요 줄은 배우지 않음', () => {
  const m = learnFrom([
    { counterparty: '가나상사', direction: '출금', category: '재료 · 자재' },
    { counterparty: '가나상사', direction: '출금', category: '외주 · 협력사' },
    { counterparty: '다라', direction: '출금', category: '복리후생', needs_review: true },
  ])
  assert.equal(m.size, 0)
})
test('이체 분류면 합계 제외 표시', () => {
  setLearned(learnFrom([{ counterparty: '신한카드', direction: '출금', category: '카드대금' }]))
  assert.equal(learnedOf('신한카드', '출금')?.is_transfer, true)
  setLearned(new Map())
})
