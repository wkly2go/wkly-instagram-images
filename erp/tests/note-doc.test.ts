import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inlineText, mergeNotes, noteTemplate, noteText, stickyLines, wrapWords, type NoteBlock } from '../src/lib/noteDoc.ts'
import { parseMeetingTodos } from '../src/lib/meetingTodos.ts'

const p = (id: string, text: string, type = 'paragraph', props = {}): NoteBlock => ({ id, type, props, content: [{ type: 'text', text, styles: {} }], children: [] })
const texts = (l: NoteBlock[]) => l.map(x => inlineText(x.content))

test('회의록 노트 → 회의록 글 → 할 일: 담당과 기한이 채워짐 · 받아쓴 글은 할 일로 읽지 않음', () => {
  const doc = noteTemplate('회의록', { when: '2026-12-26 15:00', who: '홍길동', agenda: '동선', decisions: '입구를 넓힘', transcript: '녹음한 말 하나' })
  const i = doc.findIndex(x => x.type === 'checkListItem')
  doc.splice(i, 1, p('t1', '견적서 보내기 @홍길동 @12/28', 'checkListItem', { checked: false }), p('t2', '이미 한 일', 'checkListItem', { checked: true }))
  const text = noteText('주간 회의', doc)
  assert.match(text, /^회의록 · 주간 회의\n일시: 2026-12-26 15:00/)
  assert.match(text, /결정 사항:\n· 입구를 넓힘/)
  const todos = parseMeetingTodos(text, [{ id: 'u1', name: '홍길동' }], '2026-12-26')
  assert.deepEqual(todos.map(t => [t.title, t.assignee_id, t.due_date]), [['견적서 보내기', 'u1', '2026-12-28']])
})
test('아이디어 노트의 다음에 할 것도 할 일이 되고 빈 제목은 빠짐', () => {
  const doc = noteTemplate('아이디어', { when: '' })
  doc.push(p('a', '시안 그리기', 'bulletListItem'))
  const text = noteText('생각', doc)
  assert.equal(text, '회의록 · 생각\n\n할 일 (담당 · 기한):\n· 시안 그리기')
})
test('메모지는 목록 항목만', () => {
  assert.deepEqual(stickyLines([p('1', '설명'), p('2', '가', 'bulletListItem'), { ...p('3', '나', 'checkListItem'), children: [p('4', '다', 'bulletListItem')] }]), ['가', '나', '다'])
})
test('두 사람이 함께 써도 글을 잃지 않음', () => {
  const base = [p('1', '하나'), p('2', '둘'), p('3', '셋')]
  assert.deepEqual(texts(mergeNotes(base, [p('1', '하나 내'), p('2', '둘'), p('n', '새 줄'), p('3', '셋')], [p('1', '하나'), p('2', '둘 남'), p('3', '셋'), p('m', '끝')])), ['하나 내', '둘 남', '새 줄', '셋', '끝'])
  assert.deepEqual(texts(mergeNotes(base, [p('1', '나'), p('2', '둘'), p('3', '셋')], [p('1', '남'), p('2', '둘'), p('3', '셋')])), ['남', '나', '둘', '셋'])
  assert.deepEqual(texts(mergeNotes(base, [p('1', '하나'), p('3', '셋')], base)), ['하나', '셋'])
  assert.deepEqual(texts(mergeNotes(base, [p('1', '하나'), p('3', '셋')], [p('1', '하나'), p('2', '둘 고침'), p('3', '셋')])), ['하나', '둘 고침', '셋'])
  assert.deepEqual(texts(mergeNotes(base, [p('1', '하나'), p('2', '둘 고침'), p('3', '셋')], [p('1', '하나'), p('3', '셋')])), ['하나', '둘 고침', '셋'])
})
test('메모지 줄 바꿈은 낱말 사이에서만', () => {
  assert.equal(wrapWords('입구 동선을 왼쪽으로 옮길지 정하기'), '입구 동선을\n왼쪽으로 옮길지\n정하기')
  assert.equal(wrapWords('집기 수량 확인'), '집기 수량 확인')
})
