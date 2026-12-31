// 외부 협업방 — 외부인 화면 규칙 (2026-12-31 · lib/collabGuestEnter.ts)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { addMessages, applyGone, inAppBrowser, namesLine, onlineNow, openOutside, pollGap, readUnder, retryGap } from '../src/lib/collabGuestEnter.ts'
import type { CollabMessage } from '../src/lib/types.ts'

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const AND = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0 Mobile Safari/537.36'
const msg = (id: number, guest: string | null, v: Partial<CollabMessage> = {}): CollabMessage => ({ id, room_id: 'r', user_id: guest ? null : 'u1', guest_id: guest, body: `글 ${id}`, files: [], created_at: '2026-12-31T00:00:00Z', deleted_at: null, ...v })

test('앱 안 브라우저를 알아봄 · 크롬 · 사파리는 그냥 들어감', () => {
  assert.deepEqual(inAppBrowser(`${IOS} KAKAOTALK 11.0.0`), { app: '카카오톡', os: 'ios' })
  assert.deepEqual(inAppBrowser(`${AND} NAVER(inapp; search; 2000; 12.5.1)`), { app: '네이버', os: 'android' })
  assert.deepEqual(inAppBrowser(`${AND} Instagram 330.0.0.0 Android`), { app: '인스타그램', os: 'android' })
  assert.equal(inAppBrowser(`${IOS} Version/18.0 Safari/604.1`), null)
  assert.equal(inAppBrowser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'), null)
})
test('바깥 브라우저로 여는 주소 · 길이 없으면 링크 복사만', () => {
  const url = 'https://room.test/c/abc'
  assert.equal(openOutside({ app: '카카오톡', os: 'ios' }, url), 'kakaotalk://web/openExternal?url=https%3A%2F%2Froom.test%2Fc%2Fabc')
  assert.match(openOutside({ app: '인스타그램', os: 'android' }, url)!, /^intent:\/\/room\.test\/c\/abc#Intent;scheme=https;/)
  assert.equal(openOutside({ app: '인스타그램', os: 'ios' }, url), null)
  assert.equal(openOutside({ app: '카카오톡', os: 'ios' }, 'javascript:alert(1)'), null)
})
test('지운 글은 내용까지 사라짐 · 바뀐 것이 없으면 같은 배열', () => {
  const list = [msg(1, 'g1'), msg(2, null, { files: [{ id: 'f', name: 'a.pdf', mime: null, size: 1 }] })]
  const out = applyGone(list, [2, 99])
  assert.equal(out[1].body, '')
  assert.deepEqual(out[1].files, [])
  assert.ok(out[1].deleted_at)
  assert.equal(out[0], list[0])
  assert.equal(applyGone(out, [2]), out)
  assert.equal(applyGone(list, []), list)
})
test('글은 번호로 한 번만 · 늦게 온 앞 번호도 제자리에', () => {
  const have = [msg(1, 'g1'), msg(3, 'g1')]
  assert.deepEqual(addMessages(have, [msg(3, 'g1'), msg(2, null), msg(4, null)]).map(m => m.id), [1, 2, 3, 4])
  assert.equal(addMessages(have, [msg(1, 'g1')]), have)
})
test('접속 중은 60초 안 · 나는 빼고 팀원 먼저', () => {
  const now = Date.parse('2026-12-31T00:10:00Z')
  const at = (s: number) => new Date(now - s * 1000).toISOString()
  const list = [
    { id: 'g1', name: '나', org: '', side: 'guest' as const, last_seen: at(1) },
    { id: 'g2', name: '이 팀장', org: '', side: 'guest' as const, last_seen: at(59) },
    { id: 'u1', name: '박 실장', org: '', side: 'team' as const, last_seen: at(30) },
    { id: 'u2', name: '최 과장', org: '', side: 'team' as const, last_seen: at(61) },
    { id: 'u3', name: '정 대리', org: '', side: 'team' as const, last_seen: null },
  ]
  assert.deepEqual(onlineNow(list, 'g1', now).map(m => m.name), ['박 실장', '이 팀장'])
  assert.equal(namesLine([{ name: '가' }, { name: '나' }, { name: '다' }]), '가 외 2명')
})
test('읽음은 팀원이 읽은 내 마지막 글 하나에만', () => {
  const list = [msg(1, 'g1'), msg(2, null), msg(3, 'g1'), msg(4, 'g1'), msg(5, 'g2')]
  const read = (upto: number, side: 'team' | 'guest' = 'team') => [{ id: 'x', name: 'x', side, upto }]
  assert.equal(readUnder(list, 'g1', read(3)), 3)
  assert.equal(readUnder(list, 'g1', read(9)), 4)
  assert.equal(readUnder(list, 'g1', read(9, 'guest')), 1) // 다른 외부인이 읽은 것은 담당자가 읽은 것이 아님 · 답이 온 앞의 글만
  assert.equal(readUnder(list, 'g1', undefined), 1)
})
test('확인 주기: 대화 3초 · 다른 칸 8초 · 조용하면 천천히 · 끊기면 30초까지', () => {
  assert.equal(pollGap(true, 0), 3000)
  assert.equal(pollGap(false, 0), 8000)
  assert.equal(pollGap(true, 4 * 60_000), 8000)
  assert.equal(pollGap(true, 20 * 60_000), 20_000)
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(retryGap), [3000, 6000, 12000, 24000, 30000, 30000])
})
test('기기 열쇠는 bad 일 때만 지움 · 노트 · 댓글 · 지난 모습은 외부인 화면에 없음', () => {
  const room = src('src/pages/GuestRoom.tsx')
  assert.equal(room.match(/forgetKey\(/g)?.length, 1)
  assert.match(room, /if \(e\.code === 'bad'\) return lostRef\.current\(e\)/)
  const view = src('src/components/GuestBoardsView.tsx')
  assert.doesNotMatch(view, /\b(notes|talk|history|meeting|figma|saveToDrive|linkNote)=/)
  assert.match(view, /\bguest\b/)
  // 편집기는 보드를 열 때만 (첫 화면 묶음에 넣지 않음)
  assert.match(room, /lazy\(\(\) => import\('\.\.\/components\/GuestBoardsView'\)\)/)
  assert.doesNotMatch(room, /project\.name|start_date/)
})
