import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { plainLine, summaryRequest, SUMMARY_LIMIT } from '../src/lib/chatSummary.ts'

const name = (id: string | null) => ({ a: '김동은', b: '이보아' })[id ?? ''] ?? '알 수 없음'
const at = (m: number) => new Date(Date.UTC(2026, 11, 18, 1, m)).toISOString()

test('screen-context and empty messages are left out', () => {
  assert.equal(plainLine('  '), '')
  assert.equal(plainLine('[화면] 프로젝트\n\n질문: 요약'), '')
  assert.equal(plainLine('[PC 결과] 파일 목록'), '')
  assert.equal(plainLine('시안  두 개\n보냈습니다'), '시안 두 개 보냈습니다')
  assert.equal(plainLine('가'.repeat(400)).length, 280)
})

test('too little conversation gives nothing to send', () => {
  assert.equal(summaryRequest('방', [{ user_id: 'a', content: '안녕하세요', created_at: at(1) }], name), null)
})

test('the request keeps the newest lines, oldest first, and ends with the question', () => {
  const msgs = [
    { user_id: 'b', content: '금요일까지 견적 보내겠습니다', created_at: at(3) },
    { user_id: 'a', content: '시안 두 개 올렸습니다', created_at: at(1) },
    { user_id: 'a', content: '어느 쪽으로 갈까요?', created_at: at(2) },
  ]
  const r = summaryRequest('# AR2611-06 우쑤한국사', msgs, name)!
  assert.equal(r.used, 3)
  assert.ok(r.text.startsWith("[화면] 대화 요약 요청 · '# AR2611-06 우쑤한국사' 최근 3통"))
  const body = r.text.split('\n')
  assert.match(body[1], /^김동은 12\.18 10:01: 시안 두 개 올렸습니다$/)
  assert.match(body[3], /^이보아 12\.18 10:03: 금요일까지/)
  assert.match(r.text, /\n\n질문: 이 대화를 요약해 줘\./)
  assert.equal(r.text.split('\n\n질문: ').length, 2, 'only one question mark-up, so the conversation cannot pose as the question')
})

test('a long room is cut to the message limit from the old end', () => {
  const msgs = Array.from({ length: 80 }, (_, i) => ({ user_id: i % 2 ? 'a' : 'b', content: `${i}번 글 ` + '내용 '.repeat(40), created_at: at(i) }))
  const r = summaryRequest('긴 방', msgs, name)!
  assert.ok(r.text.length <= SUMMARY_LIMIT)
  assert.ok(r.used < 80 && r.used >= 3)
  assert.match(r.text, /79번 글/)
  assert.doesNotMatch(r.text, /: 0번 글/)
})

test('the button never appears in a room that already has an AI member, and only runs on a click', () => {
  const ui = readFileSync(new URL('../src/components/RoomSummary.tsx', import.meta.url), 'utf8')
  assert.match(ui, /is_agent\)\) return null/)
  assert.match(ui, /onClick=\{run\}/)
  assert.doesNotMatch(ui, /useEffect/)
})
