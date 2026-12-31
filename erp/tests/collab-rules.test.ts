// 외부 협업방 서버 규칙: 이름 · 요청 수 · 받기 표 · 접속 상태 · 함께 보는 사람 · 지운 요소 비우기 (2026-12-31)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanName, ipOf, memoryLimit, parseTicket, roomPeople, shutReason, ticketBase } from '../supabase/functions/collab/rules.ts'
import { cleanGuestScene, guestScene, keepTombs, scenePaths, wouldWipe } from '../supabase/functions/collab-board/board.ts'
import { mergeElements, sceneSignature, type BoardElement } from '../src/lib/board.ts'

const B = '11111111-1111-4111-8111-111111111111', ROOM = '22222222-2222-4222-8222-222222222222', LINK = '33333333-3333-4333-8333-333333333333'

test('guest names lose line breaks and hidden characters and stop at 40 letters', () => {
  assert.equal(cleanName('  시험\n손님\u200b \u202e님 '), '시험 손님 님')
  assert.equal([...cleanName('가'.repeat(60))!].length, 40)
  for (const bad of ['', ' \n\u200b', 3, null, undefined]) assert.equal(cleanName(bad), null)
})

test('memory limit counts per key and opens after the window', () => {
  let t = 0
  const ok = memoryLimit(2, 1000, () => t)
  assert.deepEqual([ok('a'), ok('a'), ok('a'), ok('b')], [true, true, false, true])
  t = 1000
  assert.equal(ok('a'), true)
})

test('the address comes from the value our front adds first', () => {
  assert.equal(ipOf(new Headers({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2' })), '1.1.1.1')
  assert.equal(ipOf(new Headers({ 'cf-connecting-ip': '3.3.3.3', 'x-forwarded-for': '1.1.1.1' })), '3.3.3.3')
  assert.equal(ipOf(new Headers()), 'none')
})

test('download ticket carries the device and is refused when late or bent', () => {
  const sig = 's'.repeat(43)
  const t = { fileId: 'abcdefghijkl', roomId: ROOM, inline: true, link: LINK }
  const s = `${ticketBase(t, 2_000_000_000)}.${sig}`
  assert.deepEqual(parseTicket(s, 1_999_999_999), { ticket: t, base: ticketBase(t, 2_000_000_000), sig })
  assert.equal(parseTicket(s, 2_000_000_001), null)
  assert.deepEqual(parseTicket(`${ticketBase({ ...t, link: null }, 2_000_000_000)}.${sig}`, 1)?.ticket.link, null)
  assert.equal(parseTicket(`abcdefghijkl.${ROOM}.2000000000.v.${sig}`, 1), null)
  assert.equal(parseTicket('', 1), null)
})

test('a closed door always says why and never says the key is bad', () => {
  const g = { revoked_at: null, expires_at: '2027-02-01T00:00:00Z' }, now = Date.parse('2027-01-01T00:00:00Z')
  assert.equal(shutReason({ revoked_at: null }, g, { closed_at: null }, now), null)
  assert.equal(shutReason({ revoked_at: 'x' }, g, { closed_at: null }, now)?.code, 'revoked')
  assert.equal(shutReason({ revoked_at: null }, { ...g, revoked_at: 'x' }, { closed_at: null }, now)?.code, 'revoked')
  assert.equal(shutReason({ revoked_at: null }, { ...g, expires_at: '2026-12-31T00:00:00Z' }, { closed_at: null }, now)?.code, 'expired')
  assert.equal(shutReason({ revoked_at: null }, g, { closed_at: 'x' }, now)?.code, 'closed')
})

test('people list shows only names, company and marks of this room', () => {
  const r = roomPeople(
    [{ id: 'g1', name: '시험 손님', org: '시험 회사', last_seen_at: 'T1', read_upto: '7' }, { id: 'g2', name: '해제', org: null, last_seen_at: null, read_upto: 1, revoked_at: 'x' }],
    [{ user_id: 'u1', upto: 9, at: 'T2' }, { user_id: 'gone', upto: 3, at: 'T3' }], new Map([['u1', '시험 팀원']]), '우리 회사')
  assert.deepEqual(r.members, [{ id: 'u1', name: '시험 팀원', org: '우리 회사', side: 'team', last_seen: 'T2' }, { id: 'g1', name: '시험 손님', org: '시험 회사', side: 'guest', last_seen: 'T1' }])
  assert.deepEqual(r.reads, [{ id: 'u1', name: '시험 팀원', side: 'team', upto: 9 }, { id: 'g1', name: '시험 손님', side: 'guest', upto: 7 }])
})

const el = (o: Record<string, unknown>) => ({ version: 3, versionNonce: 11, updated: 5, isDeleted: false, x: 1, y: 2, width: 30, height: 40, ...o })
const scene = {
  elements: [
    el({ id: 'live', type: 'text', text: '보이는 글' }),
    el({ id: 'pic', type: 'image', fileId: 'f1', customData: { photo: { src: 'f0' } } }),
    el({ id: 'dt', type: 'text', isDeleted: true, text: '지운 비밀', originalText: '지운 비밀', rawText: '지운 비밀', link: 'https://example.com/x' }),
    el({ id: 'dp', type: 'image', isDeleted: true, fileId: 'f2', customData: { note: '지운 메모' } }),
    el({ id: 'dd', type: 'freedraw', isDeleted: true, points: [[0, 0], [3, 9], [7, 1]], pressures: [1, 2, 3] }),
    el({ id: 'dn', type: 'frame', isDeleted: true, name: '지운 이름' }),
  ],
  files: Object.fromEntries(['f0', 'f1', 'f2'].map(k => [k, { id: k, mimeType: 'image/png', path: `${B}/${k}.png`, created: 1 }])),
}

test('deleted items reach guests without words, links, pictures or drawings', () => {
  const g = guestScene(scene), txt = JSON.stringify(g)
  for (const bad of ['지운', 'example.com', 'f2', '[3,9]']) assert.ok(!txt.includes(bad), bad)
  assert.deepEqual(g.elements.slice(0, 2), scene.elements.slice(0, 2))
  assert.deepEqual([...scenePaths(g)].sort(), [`${B}/f0.png`, `${B}/f1.png`])
  assert.deepEqual(guestScene(null), { elements: [], files: {} })
})

test('blanked deletions still merge: same marks, and an older live copy stays deleted', () => {
  const g = guestScene(scene).elements as unknown as BoardElement[]
  assert.equal(sceneSignature(g), sceneSignature(scene.elements as unknown as BoardElement[]))
  const mine = [el({ id: 'dt', type: 'text', text: '아직 보이던 글', version: 2 })] as unknown as BoardElement[]
  assert.equal(mergeElements(mine, g).find(e => e.id === 'dt')?.isDeleted, true)
})

test('a guest save puts the original deletions back, keeps what the guest really changed', () => {
  const sent = guestScene(scene)
  sent.elements[0] = { ...sent.elements[0], version: 4, text: '손님이 고침' }
  const back = keepTombs(scene, cleanGuestScene(structuredClone(sent), B, scenePaths(scene)))
  const by = (id: string) => back.elements.find(e => e.id === id)!
  assert.equal(by('live').text, '손님이 고침')
  assert.equal(by('dt').text, '지운 비밀')
  assert.deepEqual(by('dd').points, [[0, 0], [3, 9], [7, 1]])
  assert.equal(back.files.f2.path, `${B}/f2.png`)
  // 손님이 다시 살린 것 · 새로 지운 것은 손님 것 그대로
  const more = cleanGuestScene({ elements: [el({ id: 'dt', type: 'text', version: 9, text: '되살림' }), el({ id: 'live', type: 'text', isDeleted: true, version: 9, text: '보이는 글' })], files: {} }, B, new Set())
  const b2 = keepTombs(scene, more)
  assert.equal(b2.elements[0].text, '되살림')
  assert.equal(b2.elements[1].isDeleted, true)
  assert.equal(wouldWipe(scene, keepTombs(scene, { elements: [], files: {} })), true)
})
