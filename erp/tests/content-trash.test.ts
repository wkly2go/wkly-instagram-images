import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canRemoveVideo, dropLabel, textKeepReason } from '../src/lib/studio/trash.ts'

const me = { id: 'a', role: 'member' }, admin = { id: 'z', role: 'admin' }
const now = Date.parse('2026-12-23T01:00:00Z')
const job = (status: string, claimed_at: string | null = null, created_by = 'a') => ({ status, claimed_at, created_by })

test('영상 요청 지우기 단추: 요청한 사람과 관리자 · 편집 중은 40분 뒤부터', () => {
  assert.ok(canRemoveVideo(me, job('실패'), now))
  assert.ok(!canRemoveVideo(me, job('실패', null, 'b'), now))
  assert.ok(canRemoveVideo(admin, job('완료', null, 'b'), now))
  assert.ok(!canRemoveVideo(admin, job('편집 중', '2026-12-23T00:30:00Z'), now))
  assert.ok(canRemoveVideo(me, job('편집 중', '2026-12-23T00:10:00Z'), now))
})

test('글: 발행 기록과 캠페인 연결은 이유를 알려 줌', () => {
  const g = (status = '작성 중', version = {}, campaign_id: string | null = null) => ({ status, campaign_id, document: { versions: [{ status: '초안', publication_url: '', external_id: '', ...version }] } })
  assert.equal(textKeepReason(g()), null)
  assert.match(textKeepReason(g('발행 기록'))!, /기록/)
  assert.match(textKeepReason(g('작성 중', { publication_url: 'https://example.com' }))!, /기록/)
  assert.match(textKeepReason(g('작성 중', {}, 'c'))!, /미연결/)
  assert.equal(textKeepReason({ status: '작성 중', campaign_id: null, document: {} }), null)
})

test('삭제 예정일은 한국 날짜로', () => {
  const at = Date.parse('2026-12-24T14:00:00Z') // 한국 23시
  assert.equal(dropLabel('2026-12-31T14:00:00Z', at), '12월 31일 삭제 (7일 남음)')
  assert.equal(dropLabel('2026-12-24T16:00:00Z', at), '12월 25일 삭제 (1일 남음)')
  assert.equal(dropLabel('2026-12-24T14:30:00Z', at), '12월 24일 삭제 (오늘)')
  assert.equal(dropLabel('2026-12-24T13:00:00Z', at), '곧 삭제')
})
