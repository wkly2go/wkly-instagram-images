// 피그마 플러그인: 보드에서 고친 것을 피그마에 넣는 규칙과, 보드와 주고받는 한 바퀴 (가짜 피그마로)
import { readFrame } from '../figma-plugin/read.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyOps } from '../figma-plugin/write.ts'
import { FigmaSide } from '../figma-plugin/bridge.ts'
import { Fake, fakeFigma, samplePage } from './fake-figma.ts'
import { BridgeSession, type BridgeHost } from '../src/lib/figmaBridgeBoard.ts'
import { bridgeTopic, gatherer, newBridgeCode, noText, packets, pairText, PLUGIN_V, readPair, turnBridge } from '../src/lib/figmaBridge.ts'
import { figmaToSkeleton } from '../src/lib/figmaToBoard.ts'
import { linkPrefix, safeNode, type FigmaLink, type LEl } from '../src/lib/figmaLink.ts'
import { openBridgeRoom } from '../src/lib/figmaBridgeRoom.ts'
import { makePlugin } from '../scripts/build-figma-plugin.mjs'

/* eslint-disable @typescript-eslint/no-explicit-any */
const ALL = new Set(['1:2', '1:10'])
const wait = (ms = 0) => new Promise(r => setTimeout(r, ms))
const setup = () => { const page = samplePage(), f = fakeFigma(page); return { page, f, n: (id: string) => page.findOne(x => x.id === id)! } }

test('짝 번호: 만든 것만 읽고, 방 이름은 번호를 알아야 나옴', () => {
  const c = newBridgeCode()
  assert.deepEqual(readPair(` ${pairText('rtWIhgScUBgrE114JCTlVd', c)} `), { key: 'rtWIhgScUBgrE114JCTlVd', code: c })
  assert.equal(readPair('WKLY-abc-123'), null)
  assert.equal(bridgeTopic('짧은것'), null)
})
test('나눠 보내기: 긴 말도 섞이지 않고 모이고, 남에게 온 것은 버림', () => {
  const g = gatherer('나'), long = { t: 'snap', d: '가'.repeat(150_000) }
  const ps = packets('너', '나', long)
  assert.ok(ps.length >= 3)
  assert.equal(g(packets('너', '다른사람', { t: 'hi' })[0]), null)
  let got: any = null
  for (const p of [...ps].reverse()) got = g(p) ?? got
  assert.deepEqual(got.msg, long)
  assert.equal(g(ps[0]), null)
})
test('글 고치기: 달라진 글자만 바꿔 나머지의 크기와 굵기는 그대로', async () => {
  const { f, n } = setup(), t = n('1:4')
  t.setRangeFontSize(0, 2, 60)
  await applyOps(f, [{ t: 'set', el: 'a', id: '1:4', frame: '1:2', text: '팝업 안내서' }], ALL)
  assert.equal(t.characters, '팝업 안내서')
  assert.deepEqual(t.st.map((s: any) => s.fontSize), [60, 60, 40, 40, 40, 40])
  await applyOps(f, [{ t: 'set', el: 'a', id: '1:4', frame: '1:2', text: '😀팝업' }], ALL)
  await applyOps(f, [{ t: 'set', el: 'a', id: '1:4', frame: '1:2', text: '😁팝업!' }], ALL)
  assert.equal(t.characters, '😁팝업!')
})
test('목록 글: 보드에 보이던 번호는 글자로 들어가지 않음', async () => {
  const { f, n } = setup(), t = n('1:6')
  t.characters = '하나\n둘'; t.list = 'ORDERED'
  await applyOps(f, [{ t: 'set', el: 'a', id: '1:6', frame: '1:2', text: '1. 하나\n2. 둘째' }], ALL)
  assert.equal(t.characters, '하나\n둘째')
})
test('상자와 안의 것을 함께 옮겨도 안의 것이 두 번 옮겨지지 않음', async () => {
  const { f, n } = setup()
  const { ack } = await applyOps(f, [
    { t: 'set', el: 'r', id: '1:5', frame: '1:2', x: 190 }, { t: 'set', el: 't', id: '1:4', frame: '1:2', ax: 190, align: 'left' }, { t: 'set', el: 'c', id: '1:3', frame: '1:2', x: 150 }], ALL)
  assert.deepEqual(ack.no, [])
  assert.equal(n('1:3').x, 150); assert.equal(n('1:5').x, 40); assert.equal(n('1:4').x, 40)
})
test('지우기: 원본은 숨기기만, 상자는 색만 숨겨 안의 것은 남음, 되살리면 돌아옴', async () => {
  const { f, n } = setup()
  await applyOps(f, [{ t: 'hide', el: 'c', id: '1:3', frame: '1:2' }, { t: 'hide', el: 'x', id: '1:6', frame: '1:2' }], ALL)
  assert.equal(n('1:3').visible, true); assert.equal(n('1:3').fills[0].visible, false); assert.equal(n('1:4').visible, true)
  assert.equal(n('1:6').visible, false); assert.equal(n('1:6').removed, false)
  await applyOps(f, [{ t: 'show', el: 'c', id: '1:3', frame: '1:2', make: null, set: {} }, { t: 'show', el: 'x', id: '1:6', frame: '1:2', make: null, set: {} }], ALL)
  assert.notEqual(n('1:3').fills[0].visible, false); assert.equal(n('1:6').visible, true)
})
test('보드에서 새로 그린 것만 정말 지우고, 피그마에서 복사한 것은 숨김 · 같은 부탁을 두 번 받아도 하나만 만듦', async () => {
  const { f, n } = setup()
  const op = { t: 'new' as const, el: 'n1', frame: '1:2', make: { kind: 'rect' as const, x: 10, y: 20, w: 50, h: 60, fill: '#ff0000', stroke: null } }
  const one = (await applyOps(f, [op], ALL)).ack.map.n1, two = (await applyOps(f, [op], ALL)).ack.map.n1
  assert.equal(one, two)
  const copy = new Fake('RECTANGLE', { id: '7:7', width: 5, height: 5, fill: '#ff0000' }); copy.data = { ...n(one).data }; n('1:2').appendChild(copy)
  await applyOps(f, [{ t: 'hide', el: 'n1', id: one, frame: '1:2' }, { t: 'hide', el: 'c', id: '7:7', frame: '1:2' }], ALL)
  assert.equal(!n(one), true); assert.equal(copy.removed, false); assert.equal(copy.visible, false)
})
test('건드리지 않는 것: 잠금 · 자동 배치 · 컴포넌트 안 · 돌린 것 · 없는 글꼴 · 이어 두지 않은 프레임', async () => {
  const { f, n } = setup(), before = () => JSON.stringify([n('1:5').x, n('1:5').width, n('1:4').characters, n('1:11').characters])
  const was = before(), card = n('1:3')
  const why = async (op: any) => (await applyOps(f, [op], new Set(['1:2']))).ack.no[0]?.why
  const move = { t: 'set', el: 'e', id: '1:5', frame: '1:2', x: 400 }
  card.locked = true; assert.equal(await why(move), 'lock'); card.locked = false
  card.layoutMode = 'VERTICAL'; assert.equal(await why(move), 'auto'); assert.equal(await why({ ...move, x: undefined, w: 30 }), 'auto'); card.layoutMode = 'NONE'
  card.rotation = 10; assert.equal(await why(move), 'turn'); card.rotation = 0
  n('1:4').st = n('1:4').st.map((s: any) => ({ ...s, fontName: { family: '없는글꼴', style: 'Regular' } })); assert.equal(await why({ t: 'set', el: 'e', id: '1:4', frame: '1:2', text: '새 글' }), 'font')
  assert.equal(await why({ t: 'set', el: 'e', id: '1:11', frame: '1:10', text: '새 글' }), 'gone')
  // 다른 프레임의 것이라고 속여도 안 됨
  assert.equal(await why({ t: 'set', el: 'e', id: '1:11', frame: '1:2', text: '새 글' }), 'gone')
  // 프레임 자체는 색만
  assert.equal(await why({ t: 'hide', el: 'e', id: '1:2', frame: '1:2' }), 'kind')
  assert.equal(before(), was); assert.equal(n('1:2').visible, true)
  assert.match(noText([{ el: 'a', why: 'lock' }, { el: 'b', why: 'lock' }]), /잠가 둔 것 2개/)
})

// ── 한 바퀴: 보드(BridgeSession) ↔ 플러그인(FigmaSide) ──
const open = new Set<() => void>()
test.afterEach(() => { for (const f of open) f(); open.clear() })
function table(o: { first?: (els: LEl[]) => void; v?: number } = {}) {
  const { page, f, n } = setup()
  const link = { stamp: 'L1test00', key: f.fileKey!, title: '시험 파일', page: '연결 시험', nodes: [], ox: 0, oy: 0 } as unknown as FigmaLink
  const P = linkPrefix(link.stamp)
  let els: LEl[] = [], free = true
  const said: string[] = []
  let hearBoard: (from: string, m: any) => void = () => {}
  const side = new FigmaSide(f, m => queueMicrotask(() => hearBoard('plug', JSON.parse(JSON.stringify(m)))))
  const convert = (sk: Record<string, any>[]): LEl[] => {
    const home = new Map<string, string>()
    for (const s of sk) if (s.type === 'frame') for (const c of s.children) home.set(c, s.id)
    return sk.map(s => ({ version: 1, versionNonce: 1, isDeleted: false, frameId: home.get(s.id) ?? null, textAlign: 'left', ...s, width: s.width ?? String(s.text ?? '').length * (s.fontSize ?? 1) * 0.6, height: s.height ?? (s.fontSize ?? 1) * 1.2, customData: s.customData ?? null }) as LEl)
  }
  const hits = { n: 0 }, seen: boolean[] = []
  const host: BridgeHost = {
    me: 'board', link: () => link, elements: () => els, hasFile: () => true, addFiles() {}, convert, free: () => free, focus: () => true, changed() { seen.push(s?.status.live ?? false) },
    picture: async e => ({ mime: 'image/jpeg', data: btoa(`사진 ${e.fileId}`.replace(/[^\x20-\x7e]/g, '')) }), applied() { hits.n++ },
    apply(next) { els = [...next]; s.touched() }, frames(x) { link.nodes = x as any }, say: t => said.push(t),
  }
  const s = new BridgeSession(host, on => { hearBoard = on; return { send: (_to, m: any) => { if (m.t !== 'here' && m.t !== 'bye') queueMicrotask(() => void side.hear(JSON.parse(JSON.stringify(m)))) }, close() {} } })
  const id = (raw: string) => P + safeNode(raw), get = (raw: string) => els.find(e => e.id === id(raw))!
  const edit = (i: string, p: Partial<LEl>) => { els = els.map(e => (e.id === i ? { ...e, ...p, version: e.version + 1 } : e)); s.touched() }
  open.add(() => { s.close(); side.stop() })
  return { seen, say: (m: any) => hearBoard('plug', m), hits, page, f, n, side, s, said, id, get, edit, els: () => els, add: (e: LEl) => { els = [...els, e]; s.touched() }, setFree: (v: boolean) => { free = v },
    start: async () => { hearBoard('plug', { t: 'hi', name: '보아', lead: 'board', v: o.v ?? PLUGIN_V }); await wait(20); if (o.first) { o.first(els) } }, stop: () => { s.close(); side.stop() } }
}
test('한 바퀴: 처음에는 피그마 모습을 그대로 받고 피그마에는 아무것도 쓰지 않음', async () => {
  const b = table(); await b.start(); await wait(350)
  assert.equal(b.s.status.live && b.s.status.lead, true); assert.equal(b.s.status.who, '보아')
  assert.equal(b.get('1:4').text, '팝업 소개'); assert.equal(b.get('1:11').text, '둘째 글')
  assert.deepEqual(b.f.log, []); assert.equal(b.s.status.waiting, 0)
  b.stop()
})
test('한 바퀴: 피그마에서 고치면 보드가 바뀜 (1초 안)', async () => {
  const b = table(); await b.start()
  b.n('1:6').characters = '피그마에서 고침'; b.f.poke(b.n('1:6'), ['characters']); await wait(300)
  assert.equal(b.get('1:6').text, '피그마에서 고침')
  b.n('1:5').remove(); b.f.poke(b.page, [], 'DELETE'); await wait(300)
  assert.equal(b.get('1:5').isDeleted, true)
  b.stop()
})
test('한 바퀴: 보드에서 글 · 자리 · 색 · 지움이 피그마로, 되돌아온 것이 다시 나가지 않음', async () => {
  const b = table(); await b.start()
  b.edit(b.id('1:6'), { text: '보드에서 고침' }); b.edit(b.id('1:5'), { x: b.get('1:5').x + 33, backgroundColor: '#00aa00' }); await wait(700)
  assert.equal(b.n('1:6').characters, '보드에서 고침'); assert.equal(b.n('1:5').x, 73)
  assert.equal(Math.round(b.n('1:5').fills[0].color.g * 255), 170)
  assert.deepEqual(b.f.log, ['위클리 보드 양방향 연결 전'])
  const v = b.get('1:6').version; await wait(600); assert.equal(b.get('1:6').version, v)
  b.edit(b.id('1:6'), { isDeleted: true }); await wait(600)
  assert.equal(b.n('1:6').visible, false)
  // 보드에서 되돌리기를 누르면 피그마에서도 다시 보임
  b.edit(b.id('1:6'), { isDeleted: false }); await wait(600)
  assert.equal(b.n('1:6').visible, true); assert.equal(b.get('1:6').isDeleted, false)
  b.stop()
})
test("한 바퀴: 플러그인으로 주고받은 것도 '마지막 적용'으로 셈 — 이어지기만 했거나 못 옮긴 것은 세지 않음", async () => {
  const b = table(); await b.start(); await wait(350)
  const n0 = b.hits.n
  await wait(600); assert.equal(b.hits.n, n0)
  b.n('1:6').characters = '피그마에서 고침'; b.f.poke(b.n('1:6'), ['characters']); await wait(300)
  assert.equal(b.hits.n, n0 + 1)
  b.edit(b.id('1:6'), { text: '보드에서 고침' }); await wait(700)
  assert.equal(b.n('1:6').characters, '보드에서 고침')
  const n1 = b.hits.n
  assert.ok(n1 > n0 + 1)
  await wait(600); assert.equal(b.hits.n, n1)
  b.stop()
})
test('한 바퀴: 보드에 새로 그린 것이 피그마에 하나만 생기고 보드에서도 하나로 남음', async () => {
  const b = table(); await b.start()
  const f = b.get('1:2')
  b.add({ id: 'mine1', type: 'rectangle', x: f.x + 900, y: f.y + 700, width: 120, height: 90, version: 1, isDeleted: false, frameId: f.id, backgroundColor: '#3366ff', strokeColor: 'transparent', customData: null }); await wait(700)
  const made = b.n('1:2').children!.filter(c => c.type === 'RECTANGLE')
  assert.equal(made.length, 1); assert.deepEqual([made[0].x, made[0].y, made[0].width], [900, 700, 120])
  assert.equal(b.els().filter(e => !e.isDeleted && e.backgroundColor === '#3366ff').length, 1)
  await wait(600); assert.equal(b.n('1:2').children!.filter(c => c.type === 'RECTANGLE').length, 1)
  b.stop()
})
test('한 바퀴: 보드에서 그린 것을 되돌리면 피그마에서도 사라지고, 다시 하면 다시 생김 · 복사한 것은 따로 생김', async () => {
  const b = table(); await b.start()
  const f = b.get('1:2'), mine = () => b.els().find(e => e.id === 'mine1')!, rects = () => b.n('1:2').children!.filter(c => c.type === 'RECTANGLE').length
  b.add({ id: 'mine1', type: 'rectangle', x: f.x + 900, y: f.y + 700, width: 120, height: 90, version: 1, isDeleted: false, frameId: f.id, backgroundColor: '#3366ff', strokeColor: 'transparent', customData: null }); await wait(600)
  assert.equal(mine().isDeleted, false)
  b.add({ ...mine(), id: 'copy1', x: f.x + 1100 }); await wait(600); assert.equal(rects(), 2)
  b.edit('copy1', { isDeleted: true }); await wait(600); assert.equal(rects(), 1)
  b.edit('mine1', { isDeleted: true }); await wait(600); assert.equal(rects(), 0)
  b.edit('mine1', { isDeleted: false }); await wait(600); assert.equal(rects(), 1); assert.equal(mine().isDeleted, false)
  // 이어진 뒤 피그마에서 옮기면 같은 요소가 따라감
  const n = b.n('1:2').children!.find(c => c.type === 'RECTANGLE')!; n.x = 300; b.f.poke(n, ['x']); await wait(400)
  assert.equal(mine().x - b.get('1:2').x, 300); assert.equal(b.els().filter(e => !e.isDeleted && e.backgroundColor === '#3366ff').length, 1)
  b.stop()
})
test('한 바퀴: 한꺼번에 많이 지워지면 피그마에는 묻고 나서', async () => {
  const b = table(), card = b.n('1:2')
  for (let i = 0; i < 25; i++) card.appendChild(new Fake('RECTANGLE', { id: `5:${i}`, x: i * 20, y: 900, width: 10, height: 10, fill: '#123456' }))
  await b.start()
  for (let i = 0; i < 25; i++) b.edit(b.id(`5:${i}`), { isDeleted: true })
  await wait(600); assert.equal(b.n('5:3').visible, true); assert.equal(b.s.status.waiting, 25)
  b.s.push(); await wait(400); assert.equal(b.n('5:3').visible, false)
  b.stop()
})
test('한 바퀴: 못 옮긴 것은 피그마 내용으로 되돌리고 까닭을 알림', async () => {
  const b = table(); await b.start(); b.n('1:3').locked = true
  const x = b.get('1:5').x
  b.edit(b.id('1:5'), { x: x + 50 }); await wait(700)
  assert.equal(b.get('1:5').x, x); assert.match(b.said.join(), /잠가 둔 것 1개/)
  b.stop()
})
test('한 바퀴: 연결하기 전에 보드에서 고친 것은 저절로 나가지 않고, 눌러야 나감', async () => {
  const b = table(); await b.start()
  b.s.again(); b.setFree(false); b.edit(b.id('1:6'), { text: '미리 고침' })
  // 다시 이어짐: 플러그인이 꺼졌다 켜진 것과 같음
  ;(b.s as any).reset(); b.setFree(true); b.s.again(); await wait(700)
  assert.equal(b.n('1:6').characters, '아래 글'); assert.equal(b.s.status.waiting, 1)
  b.s.push(); await wait(400)
  assert.equal(b.n('1:6').characters, '미리 고침')
  b.stop()
})
test('한 바퀴: 다른 파일에서 켜면 아무것도 하지 않음', async () => {
  const b = table(); b.f.fileKey = 'otherFileKey000'; await b.start(); await wait(50)
  assert.equal(b.els().length, 0); assert.match(b.s.status.note, /이어 둔 파일이 아닙니다/)
  b.stop()
})
test('만들어 둔 플러그인 파일이 지금 코드와 같음 (다르면 node scripts/build-figma-plugin.mjs)', async () => {
  for (const [name, text] of Object.entries(await makePlugin())) assert.equal(readFileSync(new URL(`../public/figma-plugin/${name}`, import.meta.url), 'utf8') === text, true, name)
})

test('보드에서 그린 화살표: 화살촉은 한쪽 끝에만 · 다시 읽어도 비스듬한 화살표 그대로', async () => {
  const { f, n } = setup()
  const { ack } = await applyOps(f, [{ t: 'new', el: 'ar', frame: '1:2', make: { kind: 'arrow', x: 700, y: 800, w: 300, h: 100, sw: 4 } }], new Set(['1:2']))
  const v = n(ack.map.ar)
  assert.deepEqual(v.net.vertices.map((p: any) => p.strokeCap), ['NONE', 'ARROW_LINES'])
  const got = readFrame(n('1:2')).els.find(e => e.id === v.id)!
  assert.equal(got.kind, 'arrow'); assert.deepEqual(got.points, [[0, 0], [300, 100]])
})
// ── 충돌: 차이를 보고 고르기 · 되돌리기 (2027-01-02) ──
/** 이어지기 전에 보드에서 고쳐 둔 것이 있는 채로 이어짐 */
const held = async (edits: (b: ReturnType<typeof table>) => void) => {
  const b = table(); await b.start(); b.s.again(); b.setFree(false); edits(b)
  ;(b.s as any).reset(); b.setFree(true); b.s.again(); await wait(700)
  return b
}
test('한 바퀴: 차이를 보고 고른 것만 피그마 내용으로, 되돌려도 피그마로 저절로 가지 않음', async () => {
  const b = await held(t => { t.edit(t.id('1:6'), { text: '보드 글' }); t.edit(t.id('1:5'), { backgroundColor: '#00aa00' }) })
  assert.equal(b.s.status.waiting, 2); assert.deepEqual(b.f.log, [])
  const items = b.s.differences()!
  assert.deepEqual(items.map(i => i.rows.map(r => r.what)).flat().sort(), ['글', '색'])
  b.s.pull(items, new Set([b.id('1:6')])); await wait(300)
  assert.equal(b.get('1:6').text, '아래 글'); assert.equal(b.get('1:5').backgroundColor, '#00aa00'); assert.equal(b.s.status.waiting, 1)
  assert.equal(b.s.unpull(), 1); await wait(700)
  assert.equal(b.get('1:6').text, '보드 글'); assert.equal(b.n('1:6').characters, '아래 글'); assert.equal(b.s.status.waiting, 2); assert.deepEqual(b.f.log, [])
  assert.equal(b.s.unpull(), 0)
  // 되돌린 뒤 눌러 보내면 그때 나감
  b.s.push(); await wait(400); assert.equal(b.n('1:6').characters, '보드 글')
})
test('한 바퀴: 차이를 본 뒤 또 고친 것은 덮지 않음', async () => {
  const b = await held(t => t.edit(t.id('1:6'), { text: '보드 글' }))
  const items = b.s.differences()!; assert.equal(items.length, 1)
  b.setFree(false); b.edit(b.id('1:6'), { text: '또 고침' })
  b.s.pull(items, new Set(items.map(i => i.id))); await wait(100)
  assert.equal(b.get('1:6').text, '또 고침')
})

// ── 모서리 · 사진 · 창 닫힘 · 짝 번호 (2027-01-02) ──
const shape = (b: ReturnType<typeof table>, id: string, o: Record<string, unknown>) => ({ ...b.get('1:5'), id, x: b.get('1:5').x + 200, customData: null, groupIds: [], roundness: null, ...o }) as unknown as LEl
test('모서리: 둥글게 한 것도, 다시 0 으로 한 것도 피그마로 가고 · 피그마에서 바꾼 것도 보드로', async () => {
  const b = table(); await b.start()
  for (const [value, want] of [[24, 24], [0, 0]] as const) {
    b.edit(b.id('1:5'), { roundness: value ? { type: 3, value } : null } as never); await wait(700)
    assert.equal(b.n('1:5').cornerRadius, want)
  }
  b.n('1:5').cornerRadius = 16; b.f.poke(b.n('1:5'), ['cornerRadius']); await wait(300)
  assert.deepEqual((b.get('1:5') as any).roundness, { type: 3, value: 16 })
  const v = b.get('1:5').version; await wait(500); assert.equal(b.get('1:5').version, v, '되울리지 않음')
  b.stop()
})
test('사진: 보드에 새로 넣은 것이 피그마에 하나 생기고, 바꾸면 같은 자리의 사진만 바뀜', async () => {
  const b = table(); await b.start()
  b.add(shape(b, 'photo1', { type: 'image', fileId: 'one', width: 300, height: 200 })); await wait(900)
  const made = () => b.page.findOne(n => n.name === '보드 사진')!
  assert.equal(b.f.images.size, 1); assert.equal(made().fills[0].type, 'IMAGE'); assert.deepEqual([made().width, made().height], [300, 200])
  const first = made(), hash = first.fills[0].imageHash, count = b.page.children![0].children!.length
  const mine = b.els().filter(e => e.type === 'image' && !e.isDeleted); assert.equal(mine.length, 1)
  await wait(500); assert.equal(b.f.images.size, 1, '되울려 또 만들지 않음')
  b.edit(mine[0].id, { fileId: 'two' } as never); await wait(900)
  assert.equal(made(), first); assert.notEqual(made().fills[0].imageHash, hash); assert.equal(b.page.children![0].children!.length, count)
  b.stop()
})
test('예전 플러그인: 모서리와 사진은 보내지 않고 새로 받으라고 알림 · 글은 그대로 오감', async () => {
  const b = table({ v: 1 }); await b.start()
  assert.equal(b.s.status.old, true)
  b.edit(b.id('1:5'), { roundness: { type: 3, value: 24 } } as never); b.add(shape(b, 'photo1', { type: 'image', fileId: 'one' })); b.edit(b.id('1:6'), { text: '글은 감' }); await wait(900)
  assert.equal(b.n('1:6').characters, '글은 감'); assert.equal(b.f.images.size, 0); assert.ok(!b.n('1:5').cornerRadius)
  b.stop()
})
test('플러그인 창이 닫히면: 바로 이어져 있지 않은 것으로 보고 · 곧 돌아오면 그사이 고친 것이 이어서 나감', async () => {
  const b = table(); await b.start(); await wait(300)
  assert.equal(b.s.status.live, true); b.say({ t: 'gone' })
  assert.equal(b.s.status.live, false, '기다리지 않고 바로'); assert.equal(b.seen.at(-1), false)
  b.edit(b.id('1:6'), { text: '끊긴 사이 고침' }); await wait(700); assert.notEqual(b.n('1:6').characters, '끊긴 사이 고침')
  b.say({ t: 'hi', name: '보아', lead: 'board', v: PLUGIN_V }); await wait(900)
  assert.equal(b.s.status.live, true); assert.equal(b.n('1:6').characters, '끊긴 사이 고침')
  b.stop()
})
test('방: 나간 것을 바로 알려 주되 · 나 자신이나 아직 남아 있는 것은 아님', async () => {
  const on: Record<string, (p: any) => void> = {}, heard: [string, string][] = []
  const ch = { on(kind: string, o: { event: string }, f: (p: any) => void) { on[`${kind}:${o.event}`] = f; return ch }, subscribe() { return ch }, send: async () => 'ok' }
  const room = openBridgeRoom({ channel: () => ch, removeChannel: async () => 'ok' } as never, newBridgeCode(), 'me', (from, m) => heard.push([from, m.t]))
  on['presence:leave']({ key: 'me', currentPresences: [] }); on['presence:leave']({ key: 'plug', currentPresences: [{}] }); assert.deepEqual(heard, [])
  on['presence:leave']({ key: 'plug', currentPresences: [] }); assert.deepEqual(heard, [['plug', 'gone']])
  room.close()
})
test('양방향 끄고 켜기: 번호는 그대로 · 새 번호를 누를 때만 바뀜', () => {
  const l = turnBridge({} as Pick<FigmaLink, 'bridge'>, true), code = l.bridge!.code
  const off = turnBridge(l, false); assert.equal(off.bridge!.off, true)
  const again = turnBridge(off, true); assert.equal(again.bridge!.code, code); assert.ok(!again.bridge!.off)
  assert.notEqual(turnBridge(again, true, true).bridge!.code, code)
  assert.equal(turnBridge({} as Pick<FigmaLink, 'bridge'>, false).bridge, undefined)
})
