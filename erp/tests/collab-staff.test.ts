// 외부 협업방 팀원 화면 규칙: 외부인 상태 글 · 접속 중 · 읽음 · 보낼 안내 글 · 새 링크 · 보드 공유 창이 여는 것 (2026-12-31)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mock, test } from 'node:test'
import { addDraftFiles, draftOf, editDraft, watchDrafts } from '../src/lib/collabDraft.ts'
import { countLabel, freshLink, guestOnline, guestState, inviteText, monthDay, NEW_ROOM_TITLE, onReturn, READ_BEAT, readMark, whileWatching, withNim } from '../src/lib/collabStaff.ts'
import type { CollabGuest, CollabLink, CollabMessage } from '../src/lib/types.ts'

const NOW = Date.parse('2026-12-31T03:00:00Z')
const iso = (days: number) => new Date(NOW + days * 86400e3).toISOString()
const g = (more: Partial<CollabGuest> = {}): CollabGuest => ({ id: 'g', room_id: 'r', name: '나예시 과장', org: '예시상점', role: '발주처', can_upload: true, expires_at: iso(30), revoked_at: null, last_seen_at: null, read_upto: 0, invited_by: null, created_at: iso(-20), ...more })
const l = (more: Partial<CollabLink> = {}): CollabLink => ({ id: 'l', guest_id: 'g', pending: true, invite_expires_at: iso(1), device: null, created_at: iso(-13), redeemed_at: null, last_seen_at: null, revoked_at: null, ...more })
const m = (id: number, more: Partial<CollabMessage> = {}): CollabMessage => ({ id, room_id: 'r', user_id: 'u', guest_id: null, body: 'x', files: [], created_at: iso(0), deleted_at: null, ...more })

test('외부인 상태: 아직 안 들어옴 · 링크 기간 지남 · 들어옴 · 해제 · 기간 끝', () => {
  assert.deepEqual(guestState(g(), [l()], NOW), { label: '아직 안 들어옴 · 01.01까지', tone: 'wait', needLink: false })
  assert.deepEqual(guestState(g(), [l({ invite_expires_at: iso(-1) })], NOW), { label: '링크 기간 지남', tone: 'wait', needLink: true })
  assert.equal(guestState(g(), [l({ invite_expires_at: iso(-1) }), l({ id: 'l2', invite_expires_at: iso(9) })], NOW).label, '아직 안 들어옴 · 01.09까지', '새 링크가 있으면 그 기간')
  assert.equal(guestState(g({ last_seen_at: iso(0) }), [l({ pending: false, redeemed_at: iso(-1) }), l({ id: 'l2', pending: false, redeemed_at: iso(0) })], NOW).label, '들어옴 12.30', '처음 들어온 날')
  assert.equal(guestState(g(), [l({ revoked_at: iso(-1), pending: false })], NOW).needLink, true)
  assert.equal(guestState(g({ revoked_at: iso(-1) }), [l()], NOW).label, '해제됨')
  assert.equal(guestState(g({ expires_at: iso(-1) }), null, NOW).needLink, true)
  assert.equal(guestState(g(), null, NOW).label, '아직 안 들어옴', '링크를 못 받았으면 기간을 말하지 않음')
  assert.equal(guestState(g(), [l({ guest_id: 'other', redeemed_at: iso(-1) })], NOW).label, '열 수 있는 링크 없음', '남의 링크는 보지 않음')
})

test('접속 중은 60초 안에 본 사람만 · 해제된 사람은 아님', () => {
  const sec = (s: number) => new Date(NOW - s * 1000).toISOString()
  assert.equal(guestOnline(g({ last_seen_at: sec(59) }), NOW), true)
  assert.equal(guestOnline(g({ last_seen_at: sec(61) }), NOW), false)
  assert.equal(guestOnline(g({ last_seen_at: sec(1), revoked_at: sec(0) }), NOW), false)
  assert.equal(guestOnline(g(), NOW), false)
})

test('읽음은 외부인이 읽은 가장 새 팀원 글 하나에만', () => {
  const list = [m(1), m(2, { user_id: null, guest_id: 'g' }), m(3), m(4)]
  assert.deepEqual(readMark(list, [g({ read_upto: 3 })]), { id: 3, names: ['나예시 과장'] })
  assert.equal(readMark(list, [g({ read_upto: 0 })]), null)
  assert.equal(readMark(list, [g({ read_upto: 9, revoked_at: iso(0) })]), null)
  assert.equal(readMark([m(1), m(2, { deleted_at: iso(0) })], [g({ read_upto: 2 })])?.id, 1, '지운 글에는 붙이지 않음')
})

test('보고 있음은 글이 없어도 12초마다 되풀이하고, 화면을 내리면 멈춤 · DB 의 20초보다 짧음', () => {
  mock.timers.enable({ apis: ['setInterval', 'Date'] })
  try {
    const doc = Object.assign(new EventTarget(), { hidden: false }), win = new EventTarget()
    let beats = 0, back = 0
    const stop = whileWatching(() => { beats++ }, READ_BEAT, doc as never), off = onReturn(() => { back++ }, doc as never, win as never)
    assert.equal(beats, 1)
    mock.timers.tick(READ_BEAT * 3); assert.equal(beats, 4)
    doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange'))
    mock.timers.tick(READ_BEAT * 3); assert.equal(beats, 4)
    doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange')); assert.equal(beats, 5)
    // 화면으로 돌아오면 놓친 글을 다시 읽음 (창 고르기와 겹쳐도 한 번)
    assert.equal(back, 1); win.dispatchEvent(new Event('focus')); assert.equal(back, 1)
    mock.timers.tick(2000); win.dispatchEvent(new Event('online')); assert.equal(back, 2)
    stop(); off(); mock.timers.tick(READ_BEAT * 3); win.dispatchEvent(new Event('focus')); assert.equal(back, 2); assert.equal(beats, 5)
  } finally { mock.timers.reset() }
  const sql = readFileSync(new URL('../supabase/migrations/20261231150000_collab_chat_reads.sql', import.meta.url), 'utf8')
  const window = Number(sql.match(/s\.at > now\(\) - interval '(\d+) seconds'/)?.[1]) * 1000
  assert.ok(window > READ_BEAT + 3000 && window <= READ_BEAT * 2, `${window}`)
  assert.match(readFileSync(new URL('../src/components/CollabChat.tsx', import.meta.url), 'utf8'), /markCollabRead[\s\S]{0,160}READ_BEAT/)
})

test('쓰던 글과 붙이던 파일은 방마다 남고, 닫힌 뒤에 끝난 올리기도 그 파일에 적힘', () => {
  let told = 0
  const stop = watchDrafts(() => { told++ })
  editDraft('me:r1', d => ({ ...d, text: '쓰던 글' }))
  const [a, b] = addDraftFiles('me:r1', [new File(['1'], 'a.pdf'), new File(['2'], 'b.pdf')])
  editDraft('me:r2', d => ({ ...d, text: '다른 방' }))
  editDraft('me:r1', d => ({ ...d, files: d.files.filter(f => f.file.name !== 'a.pdf') }))
  b.set({ ratio: 1, ref: { id: 'x', name: 'b.pdf', mime: null, size: 1 } }); a.set({ ratio: 1 })
  assert.equal(draftOf('me:r1').text, '쓰던 글')
  assert.deepEqual(draftOf('me:r1').files.map(f => [f.file.name, f.ref?.id]), [['b.pdf', 'x']])
  assert.equal(draftOf('me:r2').text, '다른 방')
  assert.equal(draftOf('other:r1').text, '')
  editDraft('me:r1', () => ({ text: '', files: [] })); assert.equal(draftOf('me:r1'), draftOf('none'))
  assert.equal(told, 7); stop()
})

test('새 방의 처음 이름에는 프로젝트(내부) 이름이 들어가지 않음', () => {
  assert.equal(NEW_ROOM_TITLE, '함께 보는 방')
  for (const f of ['BoardShare', 'CollabSection']) {
    const src = readFileSync(new URL(`../src/components/${f}.tsx`, import.meta.url), 'utf8')
    assert.match(src, /useState\([^)]*NEW_ROOM_TITLE/)
    assert.doesNotMatch(src, /project\.name\} 협업방/)
  }
})

test('새 글 수는 99 까지만', () => assert.deepEqual([1, 99, 100].map(countLabel), ['1', '99', '99+']))

test('한국 날짜로 적음', () => assert.equal(monthDay('2026-12-30T15:30:00Z'), '12.31'))

test('보낼 안내 글: 링크와 이름이 있고 님을 두 번 붙이지 않음', () => {
  const t = inviteText({ guest: '나예시 과장님', company: '예시회사', from: '홍길동', room: '예시방', board: '배치안', url: 'https://example.test/c/abc' })
  assert.match(t, /나예시 과장님, 아래 링크로 들어오시면 ‘배치안’ 위클리 보드/)
  assert.doesNotMatch(t, /님님/)
  assert.ok(t.split('\n').includes('https://example.test/c/abc'), '주소는 한 줄에 따로 (카카오톡이 링크로 알아봄)')
  assert.equal(withNim('나예시 '), '나예시님')
})

test('접속 기간이 끝난 사람의 새 링크는 기간을 먼저 늘림', async () => {
  const log: string[] = []
  const api = { relinkCollabGuest: async () => { log.push('link'); return 'T' }, updateCollabGuest: async (_: string, p: { expires_at?: string }) => { log.push(`until ${p.expires_at?.slice(0, 10)}`) } }
  assert.deepEqual(await freshLink(api, g({ expires_at: iso(-1) }), NOW), { token: 'T', extended: true })
  assert.deepEqual(log, ['until 2027-01-30', 'link'])
  log.length = 0
  assert.equal((await freshLink(api, g(), NOW)).extended, false)
  assert.deepEqual(log, ['link'])
})

test('공유 창 · 옆 대화는 노트 · 댓글 · 지난 모습 · 발송을 부르지 않고, 외부인 화면에는 붙지 않음', () => {
  const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8')
  const share = read('components/BoardShare.tsx') + read('components/CollabInvite.tsx') + read('components/CollabChat.tsx')
  assert.doesNotMatch(share, /api\.(listBoardComments|recentBoardNotes|listBoardVersions|send|gmail|createApproval)/)
  assert.match(read('components/BoardEditorCore.tsx'), /outside && board && initial && !guest \?/)
  assert.doesNotMatch(read('pages/GuestRoom.tsx') + read('components/GuestBoards.tsx') + read('components/GuestBoardsView.tsx'), /BoardShare|CollabChat'|CollabInvite/)
  assert.doesNotMatch(read('pages/Projects.tsx') + read('components/ProjectBoards.tsx') + read('pages/Boards.tsx'), /import \{ BoardShare/, '공유 창은 누를 때만 불러옴')
})
