import assert from 'node:assert/strict'
import test from 'node:test'
import { autoDue, fingerprint, followMovedFrames, imageTag, laterOf, linkNodes, linkPrefix, linkStamp, needsSync, pagesOf, planSync, readLinks, stampIncoming, syncSummary, liveGap, probeEvery, syncCost, claimedByOther, onHold, holdUntil, holdLabel, limitOf, keptImages, liveCount, liveNext, nextCheck, LIVE_PER_MIN, newLiveSeen, CLAIM_MS, type FigmaLink, type LEl } from '../src/lib/figmaLink.ts'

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
  const fresh = { ...l, synced_at: new Date(now - 5_000).toISOString() }
  assert.equal(autoDue(fresh, '2026-12-19T01:59:00Z', now), false, '방금(5초 전) 맞췄으면 기다림')
  assert.equal(autoDue({ ...l, synced_at: new Date(now - liveGap(l.nodes.length)).toISOString() }, '2026-12-19T01:59:00Z', now), true, '프레임 수에 맞춘 간격이 지나면 바로')
  assert.equal(autoDue({ ...l, hold: new Date(now + 60_000).toISOString() }, '2026-12-19T01:59:00Z', now), false, '한도로 쉬는 중이면 안 맞춤')
  assert.equal(autoDue({ ...l, hold: new Date(now - 1).toISOString() }, '2026-12-19T01:59:00Z', now), true, '쉬는 시간이 지나면 다시')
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

test('실시간: 살피는 간격 · 맞추는 간격은 피그마 요청 한도 안에서', () => {
  assert.equal(probeEvery(0), 15_000)
  assert.equal(probeEvery(9 * 60_000), 15_000)
  assert.equal(probeEvery(11 * 60_000), 30_000)
  assert.equal(probeEvery(2 * 3_600_000), 60_000)
  assert.equal(syncCost(1), 2)
  assert.equal(syncCost(3), 2)
  assert.equal(syncCost(4), 3)
  assert.equal(syncCost(30), 11)
  assert.equal(liveGap(1), 20_000)
  assert.equal(liveGap(30), 88_000)
  // 분당 '내용 읽기' 10번(Pro · 편집 좌석) 안: 한 연결이 쉬지 않고 맞춰도 분당 요청 수 ≤ 8
  for (const n of [1, 3, 6, 12, 30]) assert.ok((60_000 / liveGap(n)) * syncCost(n) <= 8, `프레임 ${n}개`)
})

test('실시간: 여러 화면 중 한 화면만 · 한도에 걸리면 쉼', () => {
  const now = Date.parse('2026-12-19T02:00:00Z')
  assert.equal(claimedByOther({ claim: { by: 'b', at: new Date(now - 10_000).toISOString() } }, 'a', now), true)
  assert.equal(claimedByOther({ claim: { by: 'a', at: new Date(now - 10_000).toISOString() } }, 'a', now), false, '내 표시는 막지 않음')
  assert.equal(claimedByOther({ claim: { by: 'b', at: new Date(now - CLAIM_MS - 1).toISOString() } }, 'a', now), false, '오래된 표시는 무시 (그 화면이 닫혔을 수 있음)')
  assert.equal(claimedByOther({ claim: null }, 'a', now), false)
  assert.equal(onHold({ hold: holdUntil(300, now) }, now), true)
  assert.equal(onHold({ hold: holdUntil(300, now) }, now + 301_000), false)
  assert.equal(Date.parse(holdUntil(5, now)) - now, 60_000, '너무 짧은 값은 1분')
  assert.equal(Date.parse(holdUntil(null, now)) - now, 120_000)
  assert.equal(Date.parse(holdUntil(90 * 86_400, now)) - now, 31 * 86_400_000)
  assert.equal(holdLabel(holdUntil(300, now), now), '5분 뒤 다시')
  assert.equal(holdLabel(holdUntil(7200, now), now), '2시간 뒤 다시')
  assert.equal(holdLabel(holdUntil(20 * 86_400, now), now), '20일 뒤 다시')
  assert.equal(holdLabel(null, now), '')
  assert.deepEqual(limitOf(Object.assign(new Error('x'), { retry: 120, low: true })), { retry: 120, low: true })
  assert.equal(limitOf(new Error('x')), null)
  assert.equal(limitOf(null), null)
  const ls = readLinks([{ stamp: 'ab12', url: 'https://www.figma.com/design/KEY12345678/x', key: 'KEY12345678', nodes: [{ id: '1:1', name: 'a' }], hold: holdUntil(600, now), claim: { by: 'u1', at: new Date(now).toISOString() }, auto: true },
    { stamp: 'cd34', url: 'https://www.figma.com/design/KEY12345678/x', key: 'KEY12345678', nodes: [], hold: 'nonsense', claim: 'x' }])
  assert.equal(ls[0].claim?.by, 'u1')
  assert.equal(ls[1].hold, null)
  assert.equal(ls[1].claim, null)
  assert.equal(liveCount(ls, now), 1, '쉬는 연결은 실시간으로 세지 않음')
})

test('실시간: 보드에 이미 있는 그림은 다시 받지 않음', () => {
  const p = linkPrefix('ab12')
  const all = [
    { id: `${p}1_5`, type: 'image', x: 0, y: 0, width: 10, height: 10, fileId: 'f1' },
    { id: `${p}1_6`, type: 'image', x: 0, y: 0, width: 10, height: 10, fileId: 'gone' },
    { id: `${p}1_7`, type: 'rectangle', x: 0, y: 0, width: 10, height: 10 },
    { id: 'other-1_8', type: 'image', x: 0, y: 0, width: 10, height: 10, fileId: 'f1' },
  ] as LEl[]
  const kept = keptImages(all, 'ab12', f => f === 'f1')
  assert.deepEqual([...kept.entries()], [['1_5', 'f1']])
})

// 2027-01-01 '실시간 연동 가능하게': 가벼운 시각(meta)은 피그마가 30 ~ 60초마다 저장할 때만 바뀌어 늦음 → 파일을 직접 읽어 살핌
const T0 = Date.parse('2027-01-01T08:00:00Z')
const ago = (ms: number, now = T0) => new Date(now - ms).toISOString()
const live = (o: Partial<FigmaLink> = {}) => link({ nodes: [{ id: '1:1', name: 'a' }, { id: '1:2', name: 'b' }, { id: '1:3', name: 'c' }], modified: ago(600_000), synced_at: ago(600_000), ...o })

test('실시간 직접 살피기: 켜 둔 연결만 · 쉬는 중이거나 느린 파일은 빼고', () => {
  assert.equal(liveNext([live()], newLiveSeen(), T0, { every: 15_000 }).link?.stamp, 'Labc')
  assert.equal(liveNext([live()], newLiveSeen(), T0, { every: 15_000 }).wait, 0)
  assert.equal(liveNext([live({ auto: false })], newLiveSeen(), T0, { every: 15_000 }).link, null)
  assert.equal(liveNext([live({ hold: new Date(T0 + 60_000).toISOString() })], newLiveSeen(), T0, { every: 15_000 }).link, null)
  const slow = newLiveSeen(); slow.slow.add('KEY123456789')
  assert.equal(liveNext([live()], slow, T0, { every: 15_000 }).link, null, '보기 좌석 파일은 한 달 몇 번뿐이라 직접 읽지 않음')
})

test('실시간 직접 살피기: 방금 맞췄으면 남은 시간만큼만 기다림 (다음 바퀴까지 미루지 않음)', () => {
  const s = newLiveSeen(); s.asked.push(T0 - 15_000)
  const n = liveNext([live({ synced_at: ago(15_000) })], s, T0, { every: 15_000 })
  assert.equal(n.wait, 5_000)
  assert.equal(liveNext([live({ synced_at: ago(-3_600_000) })], newLiveSeen(), T0, { every: 15_000 }).wait, 20_000, '다른 PC 시계가 앞서 있어도 오래 멈추지 않음')
})

test('실시간 직접 살피기: 쉬지 않고 고쳐도 피그마 한도(분당 10번) 안', () => {
  for (const c of [{ n: 3, keys: 1, viewers: 1 }, { n: 1, keys: 3, viewers: 1 }, { n: 12, keys: 1, viewers: 1 }, { n: 3, keys: 1, viewers: 3 }]) {
    // 화면마다 따로 살핌 · 고치는 중이라 살필 때마다 바뀌어 있음
    const nodes = Array.from({ length: c.n }, (_, i) => ({ id: `1:${i}`, name: '' }))
    let links = Array.from({ length: c.keys }, (_, i) => live({ stamp: `L${i}`, key: `KEYKEYKEY${i}`, nodes }))
    const screens = Array.from({ length: c.viewers }, () => newLiveSeen())
    const calls: number[] = []
    for (let t = T0; t < T0 + 600_000; t += 1000) for (const s of screens) {
      const p = liveNext(links, s, t, { every: 15_000, viewers: c.viewers })
      if (!p.link || p.wait > 0) continue
      s.asked.push(t); s.last[p.link.key] = t; calls.push(t)
      for (let k = 0; k < syncCost(c.n) - 1; k++) calls.push(t)
      links = links.map(l => (l.stamp === p.link!.stamp ? { ...l, synced_at: new Date(t).toISOString() } : l))
    }
    let most = 0
    for (let t = T0 + 60_000; t < T0 + 600_000; t += 1000) most = Math.max(most, calls.filter(x => x > t - 60_000 && x <= t).length)
    assert.ok(most <= 10, `프레임 ${c.n} · 파일 ${c.keys} · 화면 ${c.viewers}: 분당 ${most}`)
    assert.ok(most >= 3, '그래도 살피기는 함')
  }
})

test('실시간 직접 살피기: 창으로 돌아오면 바로 · 그래도 분당 횟수는 넘지 않음', () => {
  const s = newLiveSeen(); s.asked.push(T0 - 6_000); s.last.KEY123456789 = T0 - 6_000
  assert.equal(liveNext([live()], s, T0, { every: 60_000 }).wait, 54_000)
  assert.equal(liveNext([live()], s, T0, { every: 60_000, soon: true }).wait, 0)
  const full = newLiveSeen(); for (let i = 0; i < LIVE_PER_MIN; i++) full.asked.push(T0 - 50_000 + i * 5_000)
  assert.equal(liveNext([live()], full, T0, { every: 15_000, soon: true }).wait, 10_000)
})

test('다음에 살필 때: 쉬는 연결은 쉬는 시간이 끝나면 · 저절로 맞추지 않는 연결만이면 5분', () => {
  assert.equal(nextCheck([live({ auto: false })], newLiveSeen(), T0, { every: 15_000 }), 300_000)
  assert.equal(nextCheck([live({ hold: new Date(T0 + 60_000).toISOString() })], newLiveSeen(), T0, { every: 15_000 }), 61_000)
  const slow = newLiveSeen(); slow.slow.add('KEY123456789')
  assert.equal(nextCheck([live()], slow, T0, { every: 15_000 }), 15_000)
})

// ── 보드에서 지운 것이 하루 뒤 피그마에서 다시 들어오던 것 (2027-01-02) ─────────────
import { sceneWithGone, goneMark, GONE_MAX } from '../src/lib/boardGone.ts'
import { sceneForSave, TOMBSTONE_MS, readScene, mergeElements, type BoardElement } from '../src/lib/board.ts'
import { goneKeeper } from '../src/lib/figmaLink.ts'
import { diffLink, applyDiff } from '../src/lib/figmaDiff.ts'

const DAY0 = Date.parse('2027-01-02T03:00:00Z')
const P = linkPrefix('Labc')
/** 피그마에서 받은 한 프레임(글 · 사각형 · 그림 · 선)을 보드 요소로 */
const fromFigma = (text = '첫 화면 제목입니다 '.repeat(20)): LEl[] => stampIncoming([
  el(`${P}1_1`, { type: 'frame', width: 1920, height: 1080, name: '표지' }),
  el(`${P}1_2`, { type: 'text', frameId: `${P}1_1`, x: 40, y: 40, text, fontSize: 40 }),
  el(`${P}1_3`, { frameId: `${P}1_1`, x: 40, y: 200 }),
  el(`${P}1_4`, { type: 'image', frameId: `${P}1_1`, x: 40, y: 400, fileId: 'figma-Labc-1_4' }),
  el(`${P}1_5`, { type: 'line', frameId: `${P}1_1`, x: 40, y: 600, points: [[0, 0], [300, 0], [300, 200]] }),
])
const kill = (e: LEl, at: number): LEl => ({ ...e, isDeleted: true, version: e.version + 1, versionNonce: 3, updated: at })
const save = (els: readonly LEl[], now: number, links: Pick<FigmaLink, 'stamp'>[] | null = [link()]) =>
  sceneWithGone(els as never as BoardElement[], {}, goneKeeper(links) as never, now).elements as never as LEl[]
const liveIds = (els: readonly LEl[]) => els.filter(e => !e.isDeleted).map(e => e.id.slice(P.length)).sort()

test('지운 표시: 예전 저장 규칙이면 하루 뒤 피그마의 것이 다시 들어옴 (고치기 전 모습을 재현)', () => {
  const board = fromFigma().map(e => (e.id.endsWith('1_2') ? kill(e, DAY0) : e))
  const old = sceneForSave(board as never as BoardElement[], {}, undefined, DAY0 + TOMBSTONE_MS + 1).elements as never as LEl[]
  assert.equal(old.some(e => e.id.endsWith('1_2')), false, '하루 뒤 지운 표시가 없어짐')
  const back = planSync(old, fromFigma(), 'Labc', { nonce: N })
  assert.equal(back.stats.added, 1, '피그마의 그 글이 새것으로 다시 들어옴')
})

test('지운 표시: 연결이 살아 있으면 하루가 지나도 남아, 지운 것이 다시 들어오지 않음', () => {
  const board = fromFigma().map(e => (/1_[2345]$/.test(e.id) ? kill(e, DAY0) : e))
  for (const days of [2, 30, 400]) {
    const kept = save(board, DAY0 + days * TOMBSTONE_MS)
    assert.equal(kept.filter(e => e.isDeleted).length, 4)
    const plan = planSync(kept, fromFigma(), 'Labc', { nonce: N })
    assert.deepEqual(liveIds(plan.elements), ['1_1'], `${days}일 뒤에도 지운 넷은 그대로`)
    assert.deepEqual([plan.stats.added, plan.stats.kept], [0, 4])
    // 피그마에서 그것을 고쳐도(글 · 자리) 보드에서 지운 것은 저절로 살아나지 않음
    const edited = planSync(kept, fromFigma('피그마에서 고친 글'), 'Labc', { nonce: N })
    assert.deepEqual(liveIds(edited.elements), ['1_1'])
  }
})

test('지운 표시: 남기는 것은 합치기와 맞추기에 쓰는 칸뿐 — 글 · 지문 · 그림 번호 · 선 모양은 버림', () => {
  const secret = '외부에 나가면 안 되는 글'
  const board = fromFigma(secret).map(e => (e.type === 'frame' ? e : kill({ ...e, customData: { ...e.customData, src: { id: 'drive-file', name: '파일.pdf' } } }, DAY0)))
  const kept = save(board, DAY0 + 2 * TOMBSTONE_MS).filter(e => e.isDeleted)
  assert.equal(kept.length, 4)
  assert.equal(JSON.stringify(kept).includes(secret), false)
  assert.equal(JSON.stringify(kept).includes('drive-file'), false)
  for (const e of kept) {
    const was = board.find(b => b.id === e.id)!
    assert.deepEqual([e.version, e.versionNonce, e.updated, e.frameId], [was.version, was.versionNonce, was.updated, was.frameId], '판과 프레임은 그대로')
    assert.equal(e.customData, undefined)
  }
  assert.equal(kept.find(e => e.type === 'text')!.text, '')
  assert.equal(kept.find(e => e.type === 'image')!.fileId, null)
  assert.equal(kept.find(e => e.type === 'line')!.points!.length, 2)
  // 열어 둔 화면의 온전한 지운 요소와 같은 판이라 합쳐도 되살아나지 않고, 다시 읽어도 그대로
  const merged = mergeElements(board as never, readScene({ elements: kept }).elements)
  assert.equal(merged.filter(e => !e.isDeleted).length, 1)
  assert.deepEqual(save(kept, DAY0 + 9 * TOMBSTONE_MS), kept, '다시 저장해도 같은 모습')
})

test('지운 표시: 하루 안의 것은 온전히 · 피그마에서 없어진 것과 끊은 연결 · 보드에서 그린 것은 예전처럼 하루 뒤 버림', () => {
  const f = fromFigma()
  const board: LEl[] = [
    f[0],
    kill(f[1], DAY0 + TOMBSTONE_MS),                                                    // 방금 지움
    { ...kill(f[2], DAY0), customData: { ...f[2].customData, fgGone: true } },          // 피그마에서 없어진 것
    kill(el('fg-Lother-9_9', { customData: { fg: 'x' } }), DAY0),                        // 끊은 연결의 것
    kill(el('board-only'), DAY0),                                                       // 보드에서 그린 것
    kill(el('drawn', { customData: { fgAs: { as: `${P}7_7`, el: 'drawn' } } }), DAY0),   // 보드에서 그려 피그마에 만든 것
    kill(el('copied', { customData: { fgAs: { as: `${P}7_7`, el: 'drawn' } } }), DAY0),  // 그것을 복사한 것(번호가 제 것이 아님)
  ]
  const kept = save(board, DAY0 + TOMBSTONE_MS + 60_000)
  assert.deepEqual(kept.map(e => e.id), [f[0].id, f[1].id, 'drawn'])
  assert.equal(kept[1].text, f[1].text, '하루 안의 지운 요소는 그대로(함께 보는 사람의 되돌리기)')
  assert.deepEqual(kept[2].customData, { fgAs: { as: `${P}7_7`, el: 'drawn' } })
  // 연결을 끊으면 그 연결의 지운 표시도 하루 규칙으로
  assert.deepEqual(save(board, DAY0 + TOMBSTONE_MS + 60_000, []).map(e => e.id), [f[0].id, f[1].id])
  // 피그마에서 없어졌다가 다시 생긴 것은 들어와야 함
  const again = planSync(save(board, DAY0 + TOMBSTONE_MS + 60_000), fromFigma(), 'Labc', { nonce: N })
  assert.ok(liveIds(again.elements).includes('1_3'))
})

test('지운 표시: 프레임째 지우면 프레임 표시 하나만 남기고도 안의 것이 들어오지 않음 · 차이 목록에서 골라 되살릴 수 있음', () => {
  const board = fromFigma().map(e => kill(e, DAY0))
  const kept = save(board, DAY0 + 3 * TOMBSTONE_MS)
  assert.deepEqual(kept.map(e => e.id.slice(P.length)), ['1_1'])
  const plan = planSync(kept, fromFigma(), 'Labc', { nonce: N })
  assert.deepEqual(liveIds(plan.elements), [])
  assert.equal(plan.stats.added, 0)
  // 양방향(플러그인)에서도 지운 프레임은 되살리지 않음
  assert.deepEqual(liveIds(planSync(kept, fromFigma(), 'Labc', { nonce: N, keepDead: true }).elements), [])
  // 사람이 차이 목록에서 그 프레임을 고르면 되살아나고, 다음 맞추기에 안의 것도 들어옴
  const inc = fromFigma(), items = diffLink(kept, inc, 'Labc')
  assert.deepEqual(items.map(i => [i.how, i.kind, i.name]), [['지움', '프레임', '표지']])
  const done = applyDiff(kept, inc, 'Labc', items, new Set(items.map(i => i.id)))
  assert.deepEqual(liveIds(planSync(done.elements as LEl[], inc, 'Labc', { nonce: N }).elements), ['1_1', '1_2', '1_3', '1_4', '1_5'])
})

test('지운 표시: 살아 있는 프레임 안에서 하나만 지운 것도 차이 목록에서 골라 되살림', () => {
  const kept = save(fromFigma('되살릴 글').map(e => (e.id.endsWith('1_2') ? kill(e, DAY0) : e)), DAY0 + 5 * TOMBSTONE_MS)
  const inc = fromFigma('되살릴 글'), items = diffLink(kept, inc, 'Labc')
  assert.deepEqual(items.map(i => [i.how, i.kind, i.name]), [['지움', '글', '되살릴 글']])
  const done = applyDiff(kept, inc, 'Labc', items, new Set([items[0].id]))
  const back = done.elements.find(e => e.id.endsWith('1_2'))!
  assert.deepEqual([back.isDeleted ?? false, back.text], [false, '되살릴 글'])
})

test('지운 표시: 외부 협업방 손님 화면(연결을 모름)은 피그마에서 온 것의 표시를 모두 남김', () => {
  const f = fromFigma()
  // 손님이 받는 지운 요소는 덧붙인 자료 없이 오므로 id 로만 알아봄
  const guest = [f[0], { ...kill(f[1], DAY0), customData: undefined }, kill(el('board-only'), DAY0)]
  assert.deepEqual(save(guest, DAY0 + 2 * TOMBSTONE_MS, null).map(e => e.id), [f[0].id, f[1].id])
})

test('지운 표시: 저장 크기 — 하나에 0.6KB 안쪽 · 위 끝(GONE_MAX)을 넘으면 오래된 것부터 버리고 프레임 표시는 남김', () => {
  const long = '피그마에서 온 긴 글입니다. '.repeat(40)
  const frame = stampIncoming([el(`${P}1_1`, { type: 'frame', width: 1920, height: 1080, name: '표지' })])[0]
  const many = (n: number): LEl[] => stampIncoming(Array.from({ length: n }, (_, i) => ({
    ...el(`${P}9_${i}`, { type: 'text', frameId: frame.id, x: 10, y: i, text: long, fontSize: 24 }),
    // 실제 편집기 요소에 있는 칸들
    ...({ index: `a${i.toString(36)}`, seed: 123456789 + i, angle: 0, fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid', roughness: 0, opacity: 100, roundness: null, locked: false, fontFamily: 5, verticalAlign: 'top', lineHeight: 1.25, originalText: long, boundElements: null, link: null, groupIds: [] } as object),
  })))
  const size = (els: readonly LEl[]) => new TextEncoder().encode(JSON.stringify(els)).length
  const dead = many(1000).map((e, i) => kill(e, DAY0 + i))
  const full = size(dead), kept = save([frame, ...dead], DAY0 + 2 * TOMBSTONE_MS).filter(e => e.isDeleted)
  assert.equal(kept.length, 1000)
  assert.ok(size(kept) / 1000 < 600, `지운 표시 하나 ${Math.round(size(kept) / 1000)}바이트`)
  assert.ok(size(kept) < full / 8, `온전히 남길 때의 ${Math.round(size(kept) / full * 100)}%`)
  // 위 끝
  const over = many(GONE_MAX + 200).map((e, i) => kill(e, DAY0 + i))
  const deadFrame = kill(stampIncoming([el(`${P}2_1`, { type: 'frame', width: 800, height: 600, name: '둘째' })])[0], DAY0 - 1000)
  const cut = save([frame, deadFrame, ...over], DAY0 + 2 * TOMBSTONE_MS).filter(e => e.isDeleted)
  assert.equal(cut.length, GONE_MAX)
  assert.ok(cut.some(e => e.id === deadFrame.id), '가장 오래됐어도 프레임 표시는 남김')
  assert.equal(cut.some(e => e.id === `${P}9_0`), false, '가장 오래전에 지운 것부터 버림')
  assert.ok(cut.some(e => e.id === `${P}9_${GONE_MAX + 199}`))
  assert.ok(size(cut) < 1_000_000, `다 찼을 때 ${Math.round(size(cut) / 1024)}KB`)
})
