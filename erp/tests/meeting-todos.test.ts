import assert from 'node:assert/strict'
import test from 'node:test'
import { assigneeIn, dueIn, meetingRef, parseMeetingTodos } from '../src/lib/meetingTodos.ts'

const people = [{ id: 'u1', name: '김동은' }, { id: 'u2', name: '백선미' }, { id: 'u3', name: '이채원' }, { id: 'u4', name: '이보아' }]
const today = '2026-12-19' // 토요일

test('기한 읽기', () => {
  assert.equal(dueIn('견적 보내기 12/24', today)?.date, '2026-12-24')
  assert.equal(dueIn('견적 보내기 ~12.24', today)?.date, '2026-12-24')
  assert.equal(dueIn('12월 24일까지 시안', today)?.date, '2026-12-24')
  assert.equal(dueIn('1/10 현장 실측', today)?.date, '2027-01-10', '두 달 넘게 지난 날짜는 내년')
  assert.equal(dueIn('2027-01-05 납품', today)?.date, '2027-01-05')
  assert.equal(dueIn('내일까지 회신', today)?.date, '2026-12-20')
  assert.equal(dueIn('다음 주 화요일 미팅 자료', today)?.date, '2026-12-22')
  assert.equal(dueIn('월요일 회의자료 제작', today)?.date, '2026-12-21', '지난 요일이면 다음 주')
  assert.equal(dueIn('이번 주까지 정리', today)?.date, '2026-12-18')
  assert.equal(dueIn('다음 주 중 발주', today)?.date, '2026-12-25')
  assert.equal(dueIn('버전 1.2 확인', today), null, '소수는 날짜가 아님')
  assert.equal(dueIn('1.5까지 회신', today)?.date, '2027-01-05')
  assert.equal(dueIn('~1.5 회신', today)?.date, '2027-01-05')
  assert.equal(dueIn('13/45 엉뚱한 숫자', today), null)
  assert.equal(dueIn('레퍼런스 찾기', today), null)
})

test('담당 읽기', () => {
  assert.equal(assigneeIn('견적서 정리 — 김동은', people)?.id, 'u1')
  assert.equal(assigneeIn('선미님 광고 소재 확인', people)?.id, 'u2')
  assert.equal(assigneeIn('동은이 실측', people)?.id, 'u1')
  assert.equal(assigneeIn('레퍼런스 찾기', people), null)
  assert.equal(assigneeIn('채원 · 보아 같이', people), null, '성 없이 둘이 나오면 정하지 않음 (사람이 고름)')
  assert.equal(assigneeIn('이채원 · 이보아 같이', people)?.id, 'u3', '이름 전체가 둘이면 먼저 나온 사람')
  assert.equal(assigneeIn('보아뱀 그림', people), null, '낱말 속 글자는 이름이 아님')
})

test('회의록에서 할 일 줄만', () => {
  const text = `일시: 2026-12-19
장소: 아트리어 사무실
참석: 백선미 선임, 이채원 주임
안건: 하이브 연말파티

논의 내용:
- 히스토리월, 포토월 : 알루미늄 트러스
- 월요일 회의자료 제작

결정 사항:
- 부스는 가벼운 형태로

할 일 (담당 · 기한):
- 광고기획사 리서치 — 이채원 · 12/22
- 행사 공간 리서치 (선미님, 내일까지)
    - 구조체 세워서 볼륨감 있게
1. 견적서 다시 보내기
- 견적서 다시 보내기
-

──── 받아쓰기 원문 (AI) ────
할 일:
- 이건 원문이라 읽지 않음`
  const r = parseMeetingTodos(text, people, today)
  assert.deepEqual(r.map(x => [x.title, x.assignee_id, x.due_date]), [
    ['광고기획사 리서치', 'u3', '2026-12-22'],
    ['행사 공간 리서치', 'u2', '2026-12-20'],
    ['견적서 다시 보내기', null, null],
  ])
  assert.equal(new Set(r.map(x => x.key)).size, 3)
  assert.equal(parseMeetingTodos(text, people, today)[0].key, r[0].key, '같은 줄은 늘 같은 표')
  assert.match(meetingRef('abc', r[0].key), /^meeting:abc:[0-9a-z]+$/)
})

test('다른 머리말 · 묶음이 끝나는 곳', () => {
  const r = parseMeetingTodos('## 결정\n- A\n\n## Action Items\n- 시안 보내기\n- 발주\n\n## 다음 회의\n- 12/30', people, today)
  assert.deepEqual(r.map(x => x.title), ['시안 보내기', '발주'])
  assert.deepEqual(parseMeetingTodos('할 일 (담당 · 기한):\n', people, today), [])
  assert.deepEqual(parseMeetingTodos('회의 내용만 있고 할 일 묶음이 없음', people, today), [])
  assert.deepEqual(parseMeetingTodos(null, people, today), [])
  assert.deepEqual(parseMeetingTodos('■ 후속 조치\n· 계약서 초안 김동은\n결정 사항: 없음\n· 이건 아님', people, today).map(x => [x.title, x.assignee_id]), [['계약서 초안', 'u1']])
})
