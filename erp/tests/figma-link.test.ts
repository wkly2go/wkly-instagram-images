import assert from 'node:assert/strict'
import test from 'node:test'
import { autoDue, fingerprint, followMovedFrames, imageTag, laterOf, linkNodes, linkPrefix, linkStamp, needsSync, pagesOf, planSync, readLinks, stampIncoming, syncSummary, LINK_AUTO_GAP_MS, type FigmaLink, type LEl } from '../src/lib/figmaLink.ts'

const frames = [
  { id: '1:1', name: '표지', type: 'FRAME', page: '제안서', w: 1920, h: 1080 },
  { id: '1:2', name: '개요', type: 'FRAME', page: '제안서', w: 1920, h: 1080 },
  { id: '1:9', name: '묶음', type: 'SECTION', page: '제안서', w: 4000, h: 1200 },
  { id: '1:3', name: '아이콘', type: 'FRAME', page: '제안서', w: 40, h: 40 },
  { id: '2:1', name: '메모', type: 'FRAME', page: '자료', w: 800, h: 600 },
]
const link = (o: Partial<FigmaLink> = {}): FigmaLink => ({ stamp: 'Labc', url: 'https://www.figma.com/design/KEY123456789/x', key: 'KEY123456789', title: '제안서', page: '제안서', nodes: [], ox: 0, oy: 0, modified: null, synced_at: null, auto: true, ...o })
const el = (id: string, o: Partial<LEl> = {}): LEl => ({ id, type: 'rectangle', x: 0, y: 0, width: 100, height: 50, version: 1, backgroundColor: '#ffffff', strokeColor: '#000000', ...o })
const N = () => 7

test('페이지 목록: 프레임이 있는 페이지만 · 섹션과 작은 조각은 세지 않음', () => {
  assert.deepEqual(pagesOf(frames), [{ page: '제안서', count: 2 }, { page: '자료', count: 1 }])
})

test('맞출 프레임: 페이지 연결은 지금 그 페이지의 프레임 · 페이지를 못 찾으면 적어 둔 프레임', () => {
  assert.deepEqual(linkNodes(frames, link()).nodes.map(n => n.id), ['1:1', '1:2'])
  const lost = linkNodes(frames, link({ page: '없어진 페이지', nodes: [{ id: '2:1', name: '메모' }] }))
  assert.equal(lost.lostPage, true)
  assert.deepEqual(lost.nodes.map(n => n.id), ['2:1'])
  assert.deepEqual(linkNodes(frames, link({ page: null, nodes: [{ id: '1:2', name: '개요' }, { id: '9:9', name: '지워짐' }] })).nodes.map(n => n.id), ['1:2'])
  const many = Array.from({ length: 40 }, (_, i) => ({ id: `3:${i}`, name: `p${i}`, type: 'FRAME', page: 'P', w: 300, h: 300 }))
  const cut = linkNodes(many, link({ page: 'P' }))
  assert.equal(cut.nodes.length, 30)
  assert.equal(cut.more, 10)
})

test('연결 표는 같은 파일 · 페이지면 늘 같고, 요소 id 머리가 된다', () => {
  assert.equal(linkStamp('K', '제안서'), linkStamp('K', '제안서'))
  assert.notEqual(linkStamp('K', '제안서'), linkStamp('K', '자료'))
  assert.equal(linkStamp('K', null, ['b', 'a']), linkStamp('K', null, ['a', 'b']))
  assert.match(linkStamp('K', '제안서'), /^L[0-9a-z]+$/)
  assert.equal(linkPrefix('Labc'), 'fg-Labc-')
})

test('바뀌었는지 · 저절로 맞출 차례인지', () => {
  assert.equal(needsSync(link(), '2026-12-19T01:00:00Z'), true)
  assert.equal(needsSync(link({ modified: '2026-12-19T01:00:00Z' }), '2026-12-19T01:00:00.500Z'), false)
  assert.equal(needsSync(link({ modified: '2026-12-19T01:00:00Z' }), '2026-12-19T01:05:00Z'), true)
  assert.equal(needsSync(link(), null), false)
  const now = Date.parse('2026-12-19T02:00:00Z')
  const l = link({ modified: '2026-12-19T01:00:00Z', synced_at: new Date(now - 60_000).toISOString() })
  assert.equal(autoDue(l, '2026-12-19T01:59:00Z', now), false, '방금 맞췄으면 기다림')
  assert.equal(autoDue({ ...l, synced_at: new Date(now - LINK_AUTO_GAP_MS).toISOString() }, '2026-12-19T01:59:00Z', now), true)
  assert.equal(autoDue({ ...l, auto: false, synced_at: null }, '2026-12-19T01:59:00Z', now), false)
  assert.equal(laterOf('2026-12-19T01:00:00Z', '2026-12-19T03:00:00Z'), '2026-12-19T03:00:00Z')
  assert.equal(laterOf(null, null), null)
})

test('저장된 연결 읽기: 피그마 주소가 아니거나 모양이 어긋난 줄은 버림', () => {
  const got = readLinks([link(), { stamp: 'x', url: 'https://evil.example/figma.com/', key: 'k' }, { stamp: 'Lok1', url: 'https://figma.com/board/K/x', key: 'K', auto: false }, null, 'x'])
  assert.deepEqual(got.map(l => l.stamp), ['Labc', 'Lok1'])
  assert.equal(got[1].auto, false)
  assert.equal(got[1].page, null)
  assert.deepEqual(readLinks('nope'), [])
})

test('지문: 프레임째 옮긴 것은 그대로, 요소를 옮기거나 글을 고치면 달라짐 · 글은 폭과 가로 자리를 안 봄', () => {
  const f = { x: 100, y: 100 }
  const a = el('a', { x: 110, y: 120 })
  assert.equal(fingerprint(a, f), fingerprint({ ...a, x: 610, y: 620 }, { x: 600, y: 600 }))
  assert.notEqual(fingerprint(a, f), fingerprint({ ...a, x: 130 }, f))
  const t = el('t', { type: 'text', text: '제목', fontSize: 40, x: 10, width: 200 })
  assert.equal(fingerprint(t), fingerprint({ ...t, x: 14, width: 230 }))
  assert.notEqual(fingerprint(t), fingerprint({ ...t, text: '제목 고침' }))
})

test('맞추기: 그대로인 것은 손대지 않고, 바뀐 것만 같은 id 로 갈아 끼움 · 없어진 것은 지움 표시 · 새 것은 뒤에', () => {
  const first = stampIncoming([el('fg-Labc-f', { type: 'frame', width: 800, height: 600, name: '표지' }), el('fg-Labc-a', { frameId: 'fg-Labc-f', x: 10, y: 10 }), el('fg-Labc-b', { frameId: 'fg-Labc-f', x: 10, y: 80 })])
  const board = [el('mine', { x: 900 }), ...planSync<LEl>([], first, 'Labc', { nonce: N }).elements, el('note', { frameId: 'fg-Labc-f', x: 300, y: 300 })]
  assert.equal(board.length, 5)
  // 피그마에서 a 는 그대로 · b 는 색이 바뀜 · c 가 생김
  const second = stampIncoming([el('fg-Labc-f', { type: 'frame', width: 800, height: 600, name: '표지' }), el('fg-Labc-a', { frameId: 'fg-Labc-f', x: 10, y: 10 }), el('fg-Labc-b', { frameId: 'fg-Labc-f', x: 10, y: 80, backgroundColor: '#ff0000' }), el('fg-Labc-c', { frameId: 'fg-Labc-f', x: 10, y: 150 })])
  const r = planSync(board, second, 'Labc', { nonce: N, now: 5 })
  assert.deepEqual(r.stats, { added: 1, updated: 1, removed: 0, kept: 0, same: 2 })
  const by = new Map(r.elements.map(e => [e.id, e]))
  assert.equal(by.get('fg-Labc-a'), board.find(e => e.id === 'fg-Labc-a'), '그대로인 것은 같은 객체')
  assert.equal(by.get('fg-Labc-b')!.backgroundColor, '#ff0000')
  assert.equal(by.get('fg-Labc-b')!.version, 2)
  assert.equal(by.get('mine'), board[0])
  assert.equal(by.get('note'), board[4], '보드에 얹은 요소는 그대로')
  assert.equal(r.elements[r.elements.length - 1].id, 'fg-Labc-c')
  // 피그마에서 b 가 없어짐
  const third = stampIncoming(second.filter(e => e.id !== 'fg-Labc-b'))
  const r3 = planSync(r.elements, third, 'Labc', { nonce: N })
  assert.equal(r3.stats.removed, 1)
  assert.equal(r3.elements.find(e => e.id === 'fg-Labc-b')!.isDeleted, true)
  // 한 번 더 맞춰도 바뀌는 것이 없음
  assert.deepEqual(planSync(r3.elements, third, 'Labc', { nonce: N }).stats, { added: 0, updated: 0, removed: 0, kept: 0, same: 3 })
})

test('맞추기: 보드에서 고치거나 지운 요소는 그대로 두고, 덮어쓰기를 고르면 피그마 내용으로', () => {
  const first = stampIncoming([el('fg-Labc-a', { x: 10, y: 10 }), el('fg-Labc-t', { type: 'text', text: '원래 글', fontSize: 20 }), el('fg-Labc-d', { x: 500 })])
  const board = planSync<LEl>([], first, 'Labc', { nonce: N }).elements.map(e => (e.id === 'fg-Labc-t' ? { ...e, text: '보드에서 고친 글', version: 2 } : e.id === 'fg-Labc-d' ? { ...e, isDeleted: true, version: 2 } : e))
  const next = stampIncoming([el('fg-Labc-a', { x: 10, y: 10 }), el('fg-Labc-t', { type: 'text', text: '피그마에서 고친 글', fontSize: 20 }), el('fg-Labc-d', { x: 500 })])
  const keep = planSync(board, next, 'Labc', { nonce: N })
  assert.equal(keep.stats.kept, 2)
  assert.equal(keep.elements.find(e => e.id === 'fg-Labc-t')!.text, '보드에서 고친 글')
  assert.equal(keep.elements.find(e => e.id === 'fg-Labc-d')!.isDeleted, true)
  const over = planSync(board, next, 'Labc', { nonce: N, overwrite: true })
  assert.equal(over.stats.kept, 0)
  assert.equal(over.elements.find(e => e.id === 'fg-Labc-t')!.text, '피그마에서 고친 글')
  assert.equal(over.elements.find(e => e.id === 'fg-Labc-d')!.isDeleted, undefined)
  assert.equal(over.elements.find(e => e.id === 'fg-Labc-t')!.version, 3, '다른 화면과 합칠 때 새 것이 이기도록 버전을 올림')
})

test('피그마에서 지워졌다가 다시 생긴 요소는 사람이 지운 것으로 보지 않음', () => {
  const first = stampIncoming([el('fg-Labc-a'), el('fg-Labc-b', { x: 300 })])
  const b1 = planSync<LEl>([], first, 'Labc', { nonce: N }).elements
  const gone = planSync(b1, stampIncoming([el('fg-Labc-a')]), 'Labc', { nonce: N }).elements
  assert.equal(gone.find(e => e.id === 'fg-Labc-b')!.isDeleted, true)
  const back = planSync(gone, first, 'Labc', { nonce: N })
  assert.equal(back.stats.kept, 0)
  assert.equal(back.elements.find(e => e.id === 'fg-Labc-b')!.isDeleted, undefined)
})

test('보드에서 프레임을 옮겨 두었으면 다시 받은 프레임과 안의 것도 그 자리로', () => {
  const cur = [el('fg-Labc-f', { type: 'frame', x: 1000, y: 2000, width: 800, height: 600 })]
  const inc = [el('fg-Labc-f', { type: 'frame', x: 0, y: 0, width: 800, height: 600 }), el('fg-Labc-a', { frameId: 'fg-Labc-f', x: 10, y: 20 }), el('fg-Labc-x', { x: 5000, y: 5 })]
  const out = followMovedFrames(cur, inc)
  assert.deepEqual([out[0].x, out[0].y, out[1].x, out[1].y], [1000, 2000, 1010, 2020])
  assert.equal(out[2], inc[2])
  // 옮긴 프레임 안 요소는 지문이 같으므로 '그대로'
  const board = planSync<LEl>([], stampIncoming(inc), 'Labc', { nonce: N }).elements.map(e => (e.id === 'fg-Labc-f' ? { ...e, x: 1000, y: 2000 } : e.id === 'fg-Labc-a' ? { ...e, x: 1010, y: 2020 } : e))
  const r = planSync(board, stampIncoming(followMovedFrames(board, inc)), 'Labc', { nonce: N })
  assert.deepEqual([r.stats.updated, r.stats.kept, r.stats.same], [0, 0, 3])
})

test('그림 표: 내용이 같으면 같고 다르면 다름 · 요약 글', () => {
  assert.equal(imageTag('AAAA'.repeat(5000)), imageTag('AAAA'.repeat(5000)))
  assert.notEqual(imageTag('AAAA'.repeat(5000)), imageTag('AAAB'.repeat(5000)))
  assert.equal(syncSummary({ added: 0, updated: 0, removed: 0, kept: 0, same: 9 }), '바뀐 것이 없습니다')
  assert.equal(syncSummary({ added: 2, updated: 3, removed: 0, kept: 1, same: 0 }), '새로 2 · 바뀜 3 · 보드에서 고친 1개는 그대로')
})
