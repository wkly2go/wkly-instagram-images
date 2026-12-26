import test from 'node:test'
import assert from 'node:assert/strict'
import { boardFilePath, boardTitle, mergeElements, minimapFit, minimapScroll, pool, readScene, safeElement, EMBED_OK, sceneForSave, sceneSignature, type BoardElement } from '../src/lib/board.ts'

const el = (id: string, version: number, extra: Partial<BoardElement> = {}): BoardElement => ({ id, version, versionNonce: 10, ...extra })

test('요소별 합치기: 더 새 판을 남기고 한쪽에만 있는 것도 남김', () => {
  const mine = [el('a', 3), el('b', 1), el('c', 1)]
  const theirs = [el('a', 2), el('b', 4), el('d', 1)]
  const m = mergeElements(mine, theirs)
  assert.deepEqual(m.map(e => `${e.id}${e.version}`), ['a3', 'b4', 'd1', 'c1'])
})

test('같은 판이면 versionNonce 가 작은 쪽', () => {
  const m = mergeElements([el('a', 2, { versionNonce: 5, x: 1 })], [el('a', 2, { versionNonce: 9, x: 2 })])
  assert.equal(m[0].x, 1)
})

test('지운 요소도 판이 새면 지운 상태가 남음 (다른 사람이 지운 것을 되살리지 않음)', () => {
  const m = mergeElements([el('a', 1)], [el('a', 2, { isDeleted: true })])
  assert.equal(m[0].isDeleted, true)
})

test('표시: 같은 요소면 같고 판이 바뀌면 다름', () => {
  assert.equal(sceneSignature([el('a', 1)]), sceneSignature([el('a', 1)]))
  assert.notEqual(sceneSignature([el('a', 1)]), sceneSignature([el('a', 2)]))
})

test('저장: 쓰는 사진만 남김', () => {
  const files = { f1: { id: 'f1', mimeType: 'image/png', path: 'b/f1.png', created: 1 }, f2: { id: 'f2', mimeType: 'image/png', path: 'b/f2.png', created: 1 } }
  const s = sceneForSave([el('i', 1, { type: 'image', fileId: 'f1' }), el('j', 1, { type: 'image', fileId: 'f2', isDeleted: true })], files)
  assert.deepEqual(Object.keys(s.files), ['f1'])
  assert.equal(s.elements.length, 2)
})

test('읽기: 모양이 틀린 줄은 버림', () => {
  const s = readScene({ elements: [el('a', 1), { id: 3 }, null], files: { x: { path: 'p', mimeType: 'image/png' }, y: { nope: 1 } } })
  assert.equal(s.elements.length, 1)
  assert.deepEqual(Object.keys(s.files), ['x'])
  assert.deepEqual(readScene(null), { elements: [], files: {}, background: undefined })
})

test('보관함 경로 · 제목', () => {
  assert.equal(boardFilePath('b1', 'abc/../x', 'image/jpeg'), 'b1/abcx.jpg')
  assert.equal(boardTitle('  회의   보드 '), '회의 보드')
  assert.equal(boardTitle('   '), '새 보드')
})

test('나란히 처리: 순서 그대로 · 실패는 null · 한 번에 n개까지만', async () => {
  let live = 0, peak = 0
  const out = await pool([1, 2, 3, 4, 5, 6, 7], 3, async n => {
    live++; peak = Math.max(peak, live)
    await new Promise(r => setTimeout(r, 5))
    live--
    if (n === 4) throw new Error('x')
    return n * 10
  })
  assert.deepEqual(out, [10, 20, 30, null, 50, 60, 70])
  assert.equal(peak, 3)
  assert.deepEqual(await pool([], 4, async () => 1), [])
})

test('합치기: 요소가 많아도 빠름 (8천 개 · 0.2초 안)', () => {
  const a = Array.from({ length: 8000 }, (_, i) => el(`a${i}`, 1))
  const b = Array.from({ length: 8000 }, (_, i) => el(i % 2 ? `a${i}` : `b${i}`, 2))
  const t = Date.now()
  const m = mergeElements(a, b)
  assert.ok(Date.now() - t < 200)
  assert.equal(m.length, 12000)
})

test('전체 보기 지도: 요소와 지금 화면이 모두 지도 안에 들어오고, 누른 자리가 화면 가운데로', () => {
  const view = { x: 0, y: 0, w: 1000, h: 600 }
  const f = minimapFit([{ x: -500, y: -200, w: 100, h: 100 }, { x: 3000, y: 1500, w: 400, h: 300 }], view, 208, 136)
  assert.deepEqual(f.bounds, { x: -500, y: -200, w: 3900, h: 2000 })
  for (const [x, y] of [[-500, -200], [3400, 1800]]) {
    const px = x * f.scale + f.ox, py = y * f.scale + f.oy
    assert.ok(px >= 5.9 && px <= 202.1 && py >= 5.9 && py <= 130.1)
  }
  // 두 번째 요소 가운데(3200, 1650)를 누르면 그 점이 화면 가운데(scroll = 화면 절반 - 점)
  const s = minimapScroll(3200 * f.scale + f.ox, 1650 * f.scale + f.oy, f, view)
  assert.ok(Math.abs(s.scrollX - (500 - 3200)) < 0.01 && Math.abs(s.scrollY - (300 - 1650)) < 0.01)
  // 요소가 없어도 화면 범위로 그림
  assert.deepEqual(minimapFit([], view, 208, 136).bounds, { x: 0, y: 0, w: 1000, h: 600 })
})

test('board link round trip', async () => {
  const { boardLink, boardIdFromLink } = await import('../src/lib/board.ts')
  const id = 'ccd6f519-1b38-4d4b-9acd-b5a316fa579c'
  assert.equal(boardLink(id, 'https://wkly-erp.pages.dev/'), `https://wkly-erp.pages.dev/board?id=${id}`)
  assert.equal(boardIdFromLink(boardLink(id, 'https://x.y')), id)
  assert.equal(boardIdFromLink('nothing'), null)
})

test('드라이브에 저장할 PDF 이름: 한국 날짜 · 못 쓰는 글자 정리', async () => {
  const { driveFileName } = await import('../src/lib/board.ts')
  // 12/13 16:30 UTC = 한국 12/14
  assert.equal(driveFileName('회의 / 기록: 1차', new Date('2026-12-13T16:30:00Z')), '261214_회의 기록 1차_위클리 보드.pdf')
  assert.equal(driveFileName('  ', new Date('2026-12-13T01:00:00Z')), '261213_위클리 보드_위클리 보드.pdf')
})

test('받은 그림에서 위험한 틀을 뺌: 만든 HTML 은 지우고 임베드 주소는 영상 · 피그마만', () => {
  const plain = el('a', 1, { type: 'rectangle', customData: { name: '상자' } })
  assert.equal(safeElement(plain), plain) // 바꿀 것이 없으면 받은 그대로
  const s = readScene({ elements: [
    plain,
    el('f', 2, { type: 'iframe', customData: { generationData: { status: 'done', html: '<script>1</script>' }, keep: 1 } }),
    el('y', 1, { type: 'embeddable', link: 'https://youtu.be/abc' }),
    el('g', 1, { type: 'embeddable', link: 'https://www.figma.com/design/x' }),
    el('s', 1, { type: 'embeddable', link: 'https://val.town/x' }),
    el('h', 1, { type: 'embeddable', link: 'http://youtube.com/x' }),
    el('t', 1, { type: 'text', link: 'https://val.town/x' }),
  ], files: {} })
  const by = Object.fromEntries(s.elements.map(e => [e.id, e]))
  assert.deepEqual(by.f.customData, { keep: 1 })
  assert.equal(by.f.version, 2)
  assert.equal(by.y.link, 'https://youtu.be/abc')
  assert.equal(by.g.link, 'https://www.figma.com/design/x')
  assert.equal(by.s.link, null)
  assert.equal(by.h.link, null)
  assert.equal(by.t.link, 'https://val.town/x') // 보통 링크는 그대로 (누르면 새 창)
  assert.ok(EMBED_OK.test('https://player.vimeo.com/video/1'))
  assert.ok(!EMBED_OK.test('https://youtube.com.evil.example/x'))
})
