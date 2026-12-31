// 외부 협업방 › 화이트보드: 외부인이 보낸 그림을 걸러 내는 규칙 (서버 함수 collab-board/board.ts)
import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanGuestScene, elVersions, guestFilePathOk, guestScene, keepSources, keepTombs, scenePaths, wouldWipe, EL_VERSION_JUMP, EL_VERSION_MAX, EMBED_OK, GUEST_BOARD_MAX_ELEMENTS } from '../supabase/functions/collab-board/board.ts'
import { EMBED_OK as CLIENT_EMBED_OK } from '../src/lib/board.ts'

const B = '11111111-2222-4333-8444-555555555555'
const el = (id: string, extra: Record<string, unknown> = {}) => ({ id, version: 1, versionNonce: 1, type: 'rectangle', ...extra })

test('사진 경로: 이 보드 폴더의 사진만 · SVG · 다른 폴더 · 경로 장난은 거절', () => {
  assert.ok(guestFilePathOk(B, `${B}/abc_DEF-12.png`))
  assert.ok(guestFilePathOk(B, `${B}/a.jpg`))
  assert.ok(!guestFilePathOk(B, `${B}/a.svg`))
  assert.ok(!guestFilePathOk(B, `other/a.png`))
  assert.ok(!guestFilePathOk(B, `${B}/../x/a.png`))
  assert.ok(!guestFilePathOk(B, `${B}/a/b.png`))
  assert.ok(!guestFilePathOk(B, `${B}/.png`))
})

test('그림 걸러 내기: 모양이 틀린 요소는 버리고 아는 칸만 남김', () => {
  const s = cleanGuestScene({ elements: [el('a'), { id: 3 }, null, { id: 'x' }, el('b', { link: 'javascript:alert(1)' }), el('c', { link: 'https://example.com' })], files: {}, background: '#ffffff', extra: 'x' }, B, new Set())
  assert.deepEqual(s.elements.map(e => e.id), ['a', 'b', 'c'])
  assert.equal(s.elements[1].link, null)
  assert.equal(s.elements[2].link, 'https://example.com')
  assert.equal(s.background, '#ffffff')
  assert.ok(!('extra' in s))
  assert.equal(cleanGuestScene({ elements: [], background: 'url(x)' }, B, new Set()).background, undefined)
})

test('사진: 서버 그림에 있던 경로(복사한 보드의 원본 폴더 포함)와 이 보드에 올린 것만', () => {
  const known = scenePaths({ files: { f1: { path: 'old-board/pic.png', mimeType: 'image/png' } } })
  assert.ok(known.has('old-board/pic.png'))
  const ok = cleanGuestScene({ elements: [el('a')], files: { f1: { path: 'old-board/pic.png', mimeType: 'image/png', created: 1 }, f2: { path: `${B}/new1.jpg`, mimeType: 'image/jpeg', created: 2 } } }, B, known)
  assert.deepEqual(Object.keys(ok.files), ['f1', 'f2'])
  assert.equal(ok.files.f2.id, 'f2')
  assert.throws(() => cleanGuestScene({ elements: [], files: { f: { path: 'secret/other.png', mimeType: 'image/png' } } }, B, known), /이 보드에 올린 사진만/)
  assert.throws(() => cleanGuestScene({ elements: [], files: { f: { path: `${B}/x.svg`, mimeType: 'image/svg+xml' } } }, B, known), /이 보드에 올린 사진만/)
})

test('한도: 요소 수 · 크기 · 모양', () => {
  assert.throws(() => cleanGuestScene(null, B, new Set()), /올바르지 않습니다/)
  assert.throws(() => cleanGuestScene({ elements: 'x' }, B, new Set()), /올바르지 않습니다/)
  assert.throws(() => cleanGuestScene({ elements: Array.from({ length: GUEST_BOARD_MAX_ELEMENTS + 1 }, (_, i) => el(`e${i}`)) }, B, new Set()), /너무 많습니다/)
  assert.throws(() => cleanGuestScene({ elements: [el('big', { text: 'x'.repeat(4_000_000) })] }, B, new Set()), /너무 큽니다/)
})

test('외부인 그림: 만든 웹 페이지 틀의 HTML 은 빼고, 임베드 주소는 영상 · 피그마만 남김', () => {
  const s = cleanGuestScene({ elements: [
    el('f1', { type: 'iframe', customData: { generationData: { status: 'done', html: '<script>alert(1)</script>' }, name: '틀' } }),
    el('e1', { type: 'embeddable', link: 'https://www.youtube.com/watch?v=abc' }),
    el('e2', { type: 'embeddable', link: 'https://stackblitz.com/edit/x' }),
    el('e3', { type: 'embeddable', link: 'https://evil.example/figma.com/' }),
    el('r1', { type: 'rectangle', link: 'https://example.com/a' }),
  ], files: {} }, B, new Set())
  const by = Object.fromEntries(s.elements.map(e => [e.id as string, e]))
  assert.deepEqual(by.f1.customData, { name: '틀' })
  assert.equal(by.e1.link, 'https://www.youtube.com/watch?v=abc')
  assert.equal(by.e2.link, null)
  assert.equal(by.e3.link, null)
  assert.equal(by.r1.link, 'https://example.com/a')
  assert.equal(s.elements.length, 5)
})

test('외부인 저장: 내용이 있는 보드를 빈 그림으로 덮어쓰지 않음', () => {
  const empty = cleanGuestScene({ elements: [], files: {} }, B, new Set())
  assert.equal(wouldWipe({ elements: [el('a')] }, empty), true)
  assert.equal(wouldWipe({ elements: [el('a', { isDeleted: true })] }, empty), false)
  assert.equal(wouldWipe({ elements: [] }, empty), false)
  assert.equal(wouldWipe(null, empty), false)
  assert.equal(wouldWipe({ elements: [el('a')] }, cleanGuestScene({ elements: [el('a', { isDeleted: true })], files: {} }, B, new Set())), false)
})

test('외부인 저장: 모두 지움 표시로 바꿔 보드를 비우지 못함 (하나는 지워도 됨)', () => {
  const dead = (...ids: string[]) => cleanGuestScene({ elements: ids.map(i => el(i, { isDeleted: true, version: 2 })), files: {} }, B, new Set())
  assert.equal(wouldWipe({ elements: [el('a'), el('b'), el('c')] }, dead('a', 'b', 'c')), true)
  assert.equal(wouldWipe({ elements: [el('a'), el('b')] }, cleanGuestScene({ elements: [el('a', { isDeleted: 1 }), el('b', { isDeleted: 'x' })], files: {} }, B, new Set())), true)
  assert.equal(wouldWipe({ elements: [el('a'), el('b')] }, cleanGuestScene({ elements: [el('a', { isDeleted: true }), el('b')], files: {} }, B, new Set())), false)
  assert.equal(wouldWipe({ elements: [el('a')] }, dead('a')), false)
  assert.equal(wouldWipe({ elements: [el('a', { isDeleted: true }), el('b', { isDeleted: true })] }, dead('a', 'b')), false)
})

test('외부인 저장: 요소 버전은 1 이상 정수만 · 서버 것보다 크게 앞서지 못함', () => {
  const server = { elements: [el('a', { version: 40 }), el('r', { version: 100_050 })] }
  const s = cleanGuestScene({ elements: [el('a', { version: 3e9 }), el('b', { version: 1.5 }), el('c', { version: 0 }), el('d', { version: Infinity }), el('n', { version: 9e15 }), el('r', { version: 100_051 }), el('ok', { version: 7 })], files: {} }, B, new Set(), server)
  assert.deepEqual([...elVersions(s)], [['a', 40 + EL_VERSION_JUMP], ['n', EL_VERSION_JUMP], ['r', 100_051], ['ok', 7]])
  assert.ok(s.elements.every(e => (e.version as number) <= EL_VERSION_MAX))
})

test('드라이브 원본 표시(파일 번호 · 이름)는 외부인에게 안 가고, 외부인이 저장해도 서버 것이 남음', () => {
  const src = { id: 'driveFile123', name: '내부 원본.pptx' }
  const server = { elements: [el('f', { customData: { src, name: '첫 장' } }), el('p', { customData: { photo: { src: 'file1' } } }), el('z', { isDeleted: true, customData: { src } })], files: { file1: { id: 'file1', path: `${B}/file1.png` } } }
  const seen = guestScene(server)
  assert.ok(!JSON.stringify(seen).includes('driveFile123') && !JSON.stringify(seen).includes('내부 원본'))
  assert.deepEqual(seen.elements[0].customData, { name: '첫 장' })
  assert.deepEqual(seen.elements[1].customData, { photo: { src: 'file1' } })
  // 외부인이 받은 그대로 고쳐 저장 + 남의 파일 번호를 적어 넣은 요소
  const back = [...seen.elements.map(e => ({ ...e, version: 2 })), el('fake', { customData: { src: { id: 'other', name: '속임' }, name: '새것' } })]
  const saved = keepTombs(server, keepSources(server, cleanGuestScene({ elements: back, files: {} }, B, scenePaths(server), server)))
  const by = Object.fromEntries(saved.elements.map(e => [e.id as string, e.customData]))
  assert.deepEqual(by.f, { name: '첫 장', src })
  assert.deepEqual(by.fake, { name: '새것' })
  assert.deepEqual((by.z as { src?: unknown }).src, src)
})

test('임베드 허용 주소는 화면과 서버가 같음', () => {
  assert.equal(EMBED_OK.source, CLIENT_EMBED_OK.source)
  assert.equal(EMBED_OK.flags, CLIENT_EMBED_OK.flags)
})
