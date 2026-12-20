import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ownerLeft, ownerTasks, type OwnerChecklistState } from '../src/lib/ownerChecklist.ts'

const base: OwnerChecklistState = { kma: false, holiday: false, calendar: false, drive_connected_at: null, anthropic_admin: false, naver_mail: false, figma_boards: 0, photos_no_project: 0 }

test('대표 확인 목록: 서버 상태로 끝남을 정하고, 모든 줄에 링크 · 단계가 있음', () => {
  const TODAY = '2026-12-20'
  const fresh = { ledger_ar_last: '2026-12-10', ledger_tw_last: '2026-12-01' }
  const all = ownerTasks(base, TODAY)
  assert.equal(all.length, 9)
  assert.equal(ownerLeft(base, TODAY), 9)
  for (const t of all) {
    // 바깥 사이트 링크나 인트라넷 화면 단추 가운데 하나는 꼭 있어야 함
    assert.ok(t.links.length > 0 || !!t.inApp, t.id)
    for (const l of t.links) assert.match(l.href, /^https:\/\//)
    assert.ok(t.steps.length >= 3, t.id)
  }
  assert.equal(ownerLeft({ ...base, ...fresh, kma: true, naver_mail: true, figma_boards: 2 }, TODAY), 4)
  assert.equal(ownerLeft({ ...base, ...fresh, kma: true, holiday: true, calendar: true, anthropic_admin: true, naver_mail: true, figma_boards: 1, health_monitor: true }, TODAY), 0)
})

test('비밀 값을 대화로 달라고 하지 않음 — 열쇠는 인트라넷 칸에 넣게 안내', () => {
  const t = ownerTasks(base).find(x => x.id === 'anthropic')!
  assert.ok(t.inApp?.to.startsWith('/agents'))
  assert.match(t.steps.join(' '), /대화창이나 메일에는 붙여 넣지/)
})


test('통장 내역 올리기: 마지막 거래일이 35일 안이면 끝남, 넘거나 없으면 남음', () => {
  const at = (ar: string | null, tw: string | null) => ownerTasks({ ...base, ledger_ar_last: ar, ledger_tw_last: tw }, '2026-12-20')
  const [ar, tw] = at('2026-11-11', null)
  assert.equal(ar.id, 'ledger-ar'); assert.equal(ar.done, false)   // 39일 전
  assert.match(ar.why, /11\/11 에서 멈춰/)
  assert.equal(tw.done, false)
  assert.match(tw.why, /아직 비어/)
  assert.equal(at('2026-11-15', '2026-12-19')[0].done, true)         // 35일 전 = 아직 안 밀림
  assert.equal(at('2026-11-14', '2026-12-19')[0].done, false)        // 36일 전
  assert.equal(at('2026-11-14', '2026-12-19')[1].done, true)
  assert.equal(ar.inApp?.to, '/ledger?tab=folder')
})
