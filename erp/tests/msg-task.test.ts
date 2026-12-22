// 채팅 메시지 → 할 일 미리 채우기
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dueHint, titleOf } from '../src/lib/msgTask.ts'

const today = '2026-12-22'
test('기한 힌트', () => {
  assert.equal(dueHint('내일까지 시안 부탁드려요', today), '2026-12-23')
  assert.equal(dueHint('모레 미팅 전에', today), '2026-12-24')
  assert.equal(dueHint('오늘까지 보내 주세요', today), today)
  assert.equal(dueHint('12월 28일 설치', today), '2026-12-28')
  assert.equal(dueHint('견적 1/5 까지', today), '2027-01-05')
  assert.equal(dueHint('30일까지 정산', today), '2026-12-30')
  assert.equal(dueHint('5일까지 정산', today), '2027-01-05')
  assert.equal(dueHint('2월 30일', today), null)
  assert.equal(dueHint('금액 1,234.5 원', today), null)
  assert.equal(dueHint('그냥 확인 부탁', today), null)
})
test('제목', () => {
  assert.equal(titleOf('안녕하세요, @김하늘 시안 2차 수정 부탁드립니다\n감사합니다'), '시안 2차 수정 부탁드립니다')
  assert.equal(titleOf('\n\n  철수 일정 확인'), '철수 일정 확인')
  assert.equal(titleOf('가'.repeat(80)).length, 60)
})
