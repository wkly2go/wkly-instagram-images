import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ownerLeft, ownerTasks, type OwnerChecklistState } from '../src/lib/ownerChecklist.ts'

const base: OwnerChecklistState = { kma: false, holiday: false, calendar: false, drive_connected_at: null, anthropic_admin: false, naver_mail: false, figma_boards: 0, photos_no_project: 0 }

test('대표 확인 목록: 서버 상태로 끝남을 정하고, 모든 줄에 링크 · 단계가 있음', () => {
  const all = ownerTasks(base)
  assert.equal(all.length, 6)
  assert.equal(ownerLeft(base), 6)
  for (const t of all) {
    assert.ok(t.links.length > 0, t.id)
    for (const l of t.links) assert.match(l.href, /^https:\/\//)
    assert.ok(t.steps.length >= 3, t.id)
  }
  assert.equal(ownerLeft({ ...base, kma: true, naver_mail: true, figma_boards: 2 }), 3)
  assert.equal(ownerLeft({ ...base, kma: true, holiday: true, calendar: true, anthropic_admin: true, naver_mail: true, figma_boards: 1 }), 0)
})

test('비밀 값을 대화로 달라고 하지 않음 — 열쇠는 인트라넷 칸에 넣게 안내', () => {
  const t = ownerTasks(base).find(x => x.id === 'anthropic')!
  assert.ok(t.inApp?.to.startsWith('/agents'))
  assert.match(t.steps.join(' '), /대화창이나 메일에는 붙여 넣지/)
})
