import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canRemoveVideo, textKeepReason } from '../src/lib/studio/trash.ts'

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
