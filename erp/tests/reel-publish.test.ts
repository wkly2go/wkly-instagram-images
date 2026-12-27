import test from 'node:test'
import assert from 'node:assert/strict'
import { bodyFor, busyPost, draftPost, laterSlots, lastPosts, publishProblem, publishTo, slotText, type ReelPost } from '../src/lib/reelPublish.ts'

test('채널마다 해시태그 수를 맞추고 글은 그대로 둔다', () => {
  const caption = '첫 줄\n둘째 줄 #하나\n\n#둘 #셋 #넷 #둘 #다섯 #여섯'
  assert.equal(bodyFor('youtube', caption), '첫 줄\n둘째 줄\n\n#하나 #둘 #셋')
  assert.equal(bodyFor('tiktok', caption), '첫 줄\n둘째 줄\n\n#하나 #둘 #셋 #넷 #다섯')
})
test('빠진 것이 있으면 올리기 전에 알려 준다', () => {
  assert.match(publishProblem('글', '제목', [])!, /채널/)
  assert.match(publishProblem('#태그만', '제목', ['instagram'])!, /게시 글/)
  assert.match(publishProblem('글', ' ', ['youtube'])!, /유튜브 제목/)
  assert.match(publishProblem('가'.repeat(2201), '', ['tiktok'])!, /2,200자/)
  assert.equal(publishProblem('글', '', ['instagram', 'tiktok']), null)
})
test('오늘 자리가 없으면 다음 날부터 한국 시간 낮 12시', () => {
  // 한국 시간 12월 25일 00:30 = 세계 표준시 24일 15:30
  const s = laterSlots(new Date('2026-12-24T15:30:00Z'))
  assert.equal(s.length, 7)
  assert.equal(s[0], '2026-12-26T03:00:00.000Z')
  assert.equal(slotText(s[0]), '12월 26일 12:00')
  assert.equal(slotText(s[6]), '1월 1일 12:00')
})
test('예약은 그 시각이 지나야 결과를 받아 온다', () => {
  const p = (x: Partial<ReelPost>): ReelPost => ({ id: '1', review_id: 'r', version: 1, service: 'youtube', account: '', status: '예약', url: null, error: null, due_at: '2026-12-25T03:00:00Z', created_at: '1', ...x })
  assert.equal(busyPost(p({}), Date.parse('2026-12-25T02:00:00Z')), false)
  assert.equal(busyPost(p({}), Date.parse('2026-12-25T03:01:00Z')), true)
  assert.equal(busyPost(p({ status: '실패' })), false)
  assert.deepEqual(lastPosts([p({ status: '실패' }), p({ id: '2', created_at: '2' })]).map(x => x.id), ['2'])
})
test('게시 글은 확인한 멘트와 이름만으로 만든다', () => {
  const d = draftPost({ title: '이게 전부 조명?', blocks: [{ role: 'open', say: '이게 전부 조명이라고요?' }, { role: 'brand', label: '시험 팝업', about: '조명 전시', card: { kind: 'when', open: '2026-12-15', until: '2026-12-27' } }, { role: 'space', label: '비디오 월' }, { role: 'close', say: '어느 쪽이 궁금하세요?' }] }, '시험 팝업')
  assert.match(d.caption, /기간: 12월 15일부터 12월 27일까지/)
  assert.match(d.caption, /볼거리: 비디오 월/)
  assert.equal(d.title, '이게 전부 조명? | 시험 팝업')
  assert.equal(draftPost(null, '이름').title, '이름')
})
test('영상 하나짜리 릴스는 세 채널, 사진 피드는 인스타그램에만', () => {
  const v = { mime: 'video/mp4' }, j = { mime: 'image/jpeg' }, p = { mime: 'image/png' }
  assert.deepEqual(publishTo('릴스', [v]), ['instagram', 'youtube', 'tiktok'])
  assert.deepEqual(publishTo('릴스', [v, v]), [])
  assert.deepEqual(publishTo('피드', [j, p]), ['instagram'])
  assert.deepEqual(publishTo('피드', [j, v, p]), ['instagram'])
  for (const files of [[], [v], [j, v, v], [{ mime: 'image/webp' }], Array(21).fill(j)]) assert.deepEqual(publishTo('피드', files), [])
  assert.deepEqual(publishTo('스토리', [j]), [])
  assert.deepEqual(publishTo('홈페이지', [j]), [])
})
