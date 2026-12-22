import { test } from 'node:test'
import assert from 'node:assert/strict'
import { approvalIdOf, chatRefOf, clampIndex, filterInbox, inboxClass, inboxCounts, inboxReduce, keyIntent, taskPreset, type InboxItem } from '../src/lib/inboxTriage.ts'

const n = (id: number, kind: string, over: Partial<InboxItem> = {}): InboxItem => ({ id, kind, title: `알림 ${id}`, body: null, link: null, read_at: null, ...over })

test('종류 나누기', () => {
  assert.equal(inboxClass('멘션'), 'mention')
  assert.equal(inboxClass('승인'), 'approval')
  assert.equal(inboxClass('할 일'), 'task')
  assert.equal(inboxClass('알람'), 'task')
  assert.equal(inboxClass('시스템'), null)
  assert.equal(inboxClass('결제'), null)
})

test('거르기 · 안 읽은 수', () => {
  const list = [n(1, '멘션'), n(2, '승인', { read_at: '2026-12-22T00:00:00Z' }), n(3, '할 일'), n(4, '알람'), n(5, '시스템'), n(6, '승인')]
  assert.deepEqual(filterInbox(list, 'all').map(x => x.id), [1, 2, 3, 4, 6])
  assert.deepEqual(filterInbox(list, 'approval').map(x => x.id), [2, 6])
  assert.deepEqual(filterInbox(list, 'task').map(x => x.id), [3, 4])
  assert.deepEqual(inboxCounts(list), { all: 4, mention: 1, approval: 1, task: 2 })
})

test('주소에서 결재 번호 · 채팅 방', () => {
  assert.equal(approvalIdOf('/approvals?id=3f2a-11'), '3f2a-11')
  assert.equal(approvalIdOf('/approvals'), null)
  assert.equal(approvalIdOf('/chat?id=1'), null)
  assert.equal(approvalIdOf(null), null)
  assert.equal(approvalIdOf('/approvals?id=a b'), null)
  assert.deepEqual(chatRefOf('/chat?room=r1&thread=42'), { room: 'r1', thread: 42 })
  assert.deepEqual(chatRefOf('/chat?room=r1'), { room: 'r1', thread: null })
  assert.equal(chatRefOf('/chat'), null)
  assert.equal(chatRefOf('/my'), null)
})

test('할 일 미리 채우기 — 채팅', () => {
  const p = taskPreset(n(7, '멘션', { title: '김팀장님이 답글을 남겼어요', body: '@박기호 내일까지 견적서 보내 주세요', link: '/chat?room=r9&thread=120' }), '2026-12-22')
  assert.equal(p.title, '내일까지 견적서 보내 주세요')
  assert.equal(p.due, '2026-12-23')
  assert.equal(p.ref, 'chat:120')
  assert.equal(p.room, 'r9')
  assert.ok(p.memo.startsWith('채팅에서: '))
  const q = taskPreset(n(8, '멘션', { title: '이대리님이 언급했어요 · 로제코', body: '도면 확인 부탁드립니다', link: '/chat?room=r9' }), '2026-12-22')
  assert.equal(q.ref, 'notif:8')
  assert.equal(q.due, null)
})

test('할 일 미리 채우기 — 그 밖', () => {
  const p = taskPreset(n(9, '승인', { title: '승인 요청 · 로제코 자재 발주', body: '김팀장', link: '/approvals?id=ab' }), '2026-12-22')
  assert.equal(p.title, '로제코 자재 발주')
  assert.equal(p.ref, 'notif:9')
  assert.equal(p.room, null)
  assert.ok(p.memo.includes('승인 요청 · 로제코 자재 발주'))
  assert.equal(taskPreset(n(10, '알람', { title: '현장 미팅' }), '2026-12-22').title, '현장 미팅')
  assert.ok(taskPreset(n(11, '할 일', { title: 'ㄱ'.repeat(90) }), '2026-12-22').title.length <= 60)
})

test('키 뜻', () => {
  assert.deepEqual(keyIntent({ key: 'j' }), { kind: 'move', delta: 1 })
  assert.deepEqual(keyIntent({ key: 'ㅏ', code: 'KeyK' }), { kind: 'move', delta: -1 })
  assert.deepEqual(keyIntent({ key: 'ArrowDown' }), { kind: 'move', delta: 1 })
  assert.deepEqual(keyIntent({ key: 'ArrowUp' }), { kind: 'move', delta: -1 })
  assert.deepEqual(keyIntent({ key: 'Enter' }), { kind: 'act', action: 'open' })
  assert.deepEqual(keyIntent({ key: 'E', code: 'KeyE' }), { kind: 'act', action: 'read' })
  assert.deepEqual(keyIntent({ key: 't' }), { kind: 'act', action: 'task' })
  assert.equal(keyIntent({ key: 'j', typing: true }), null)
  assert.equal(keyIntent({ key: 'j', composing: true }), null)
  assert.equal(keyIntent({ key: 'k', ctrl: true }), null)
  assert.equal(keyIntent({ key: 'ArrowUp', alt: true }), null)
  assert.equal(keyIntent({ key: 'T', code: 'KeyT', shift: true }), null)
  assert.equal(keyIntent({ key: 'x' }), null)
})

test('줄 이동 · 실행', () => {
  assert.equal(clampIndex(5, 0), -1)
  assert.equal(clampIndex(-1, 3), 0)
  assert.equal(clampIndex(9, 3), 2)
  assert.deepEqual(inboxReduce(0, 3, { key: 'j' }), { index: 1, action: null })
  assert.deepEqual(inboxReduce(2, 3, { key: 'j' }), { index: 2, action: null })
  assert.deepEqual(inboxReduce(0, 3, { key: 'k' }), { index: 0, action: null })
  assert.deepEqual(inboxReduce(1, 3, { key: 'Enter' }), { index: 1, action: 'open' })
  assert.deepEqual(inboxReduce(7, 3, { key: 'e' }), { index: 2, action: 'read' })
  assert.deepEqual(inboxReduce(0, 0, { key: 't' }), { index: -1, action: null })
  assert.deepEqual(inboxReduce(1, 3, { key: 't', typing: true }), { index: 1, action: null })
})
