// 피그마 → 위클리 보드: 객체마다 맞추기 · 차이 보기 · 덮기 · 되돌리기 (2027-01-02)
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyDiff, compareNote, diffLink, stillSame, undoDiff } from '../src/lib/figmaDiff.ts'
import { importGroups } from '../src/lib/figmaImport.ts'
import { figmaToSkeleton, type FlatEl } from '../src/lib/figmaToBoard.ts'
import { followMovedFrames, keptSigs, linkPrefix, planSync, stampIncoming, type FigmaLink, type LEl } from '../src/lib/figmaLink.ts'
import { rasterSigs, rastersToFetch } from '../supabase/functions/figma/parse.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
const S = 'Lobj', id = (raw: string) => linkPrefix(S) + raw.replace(/[^0-9a-z]/gi, '_')
const base: FlatEl[] = [
  { id: '1:1', kind: 'frame', x: 0, y: 0, w: 1000, h: 600, name: '표지' },
  { id: '1:2', kind: 'text', x: 40, y: 40, w: 300, h: 40, text: '팝업 소개', fontSize: 30, color: '#111111', frame: '1:1' },
  { id: '1:3', kind: 'rect', x: 40, y: 120, w: 200, h: 100, fill: '#ffcc00', frame: '1:1' },
  { id: '1:4', kind: 'ellipse', x: 300, y: 120, w: 100, h: 100, fill: '#00aa00', frame: '1:1' },
  { id: '1:5', kind: 'line', x: 40, y: 300, w: 200, h: 0, stroke: '#333333', points: [[0, 0], [200, 0]], frame: '1:1' },
  { id: '1:6', kind: 'raster', x: 500, y: 100, w: 300, h: 200, sig: 'a1', frame: '1:1' },
]
/** 피그마의 지금 내용 → 보드 요소 (편집기의 readLink 와 같은 차례) */
function inc(els: FlatEl[], cur: LEl[] = [], pic = 'AAAA', have = new Map<string, string>(), sigs: Record<string, string> = {}): LEl[] {
  const images = Object.fromEntries(els.filter(e => e.kind === 'raster' && !have.has(e.id.replace(':', '_'))).map(e => [e.id, { mime: 'image/png', data: pic }]))
  const x = Math.min(...els.map(e => e.x)), y = Math.min(...els.map(e => e.y))
  const k = (n: string) => n.replace(/[^0-9a-z]/gi, '_')
  const sk = figmaToSkeleton({ frames: [{ id: '1:1', els, truncated: false }], images, skipped: 0 }, { x, y }, S, { fileTag: d => d, keepFile: n => have.get(k(n)), keepSig: n => sigs[k(n)] }).skeleton as Record<string, any>[]
  const home = new Map<string, string>()
  for (const s of sk) if (s.type === 'frame') for (const c of s.children) home.set(c, s.id)
  return stampIncoming(followMovedFrames(cur, sk.map(s => ({ version: 1, versionNonce: 1, isDeleted: false, frameId: home.get(s.id) ?? null, textAlign: 'left', ...s, width: s.width ?? 100, height: s.height ?? 40, customData: s.customData ?? null }) as unknown as LEl)))
}
const sync = (cur: LEl[], els: FlatEl[], ...r: any[]) => planSync(cur, inc(els, cur, ...r), S)
const first = () => sync([], base).elements
const get = (els: LEl[], raw: string) => els.find(e => e.id === id(raw))!
const edit = (els: LEl[], raw: string, p: Partial<LEl>) => els.map(e => (e.id === id(raw) ? { ...e, ...p, version: e.version + 1 } : e))
const fig = (raw: string, p: Partial<FlatEl>) => base.map(e => (e.id === raw ? { ...e, ...p } : e))

test('그대로면 아무것도 바뀌지 않음', () => {
  const b = first(), r = sync(b, base)
  assert.deepEqual({ ...r.stats, same: 0 }, { added: 0, updated: 0, removed: 0, kept: 0, same: 0 })
  assert.ok(r.elements.every((e, i) => e === b[i]))
})
for (const [name, raw, p, look] of [
  ['글 내용', '1:2', { text: '팝업 안내' }, (e: LEl) => e.text === '팝업 안내'],
  ['글 크기', '1:2', { fontSize: 44 }, (e: LEl) => e.fontSize === 44],
  ['글자 색', '1:2', { color: '#cc0000' }, (e: LEl) => e.strokeColor === '#cc0000'],
  ['사각형 색', '1:3', { fill: '#0000ff' }, (e: LEl) => e.backgroundColor === '#0000ff'],
  ['사각형 자리', '1:3', { x: 90 }, (e: LEl) => e.x === 90],
  ['원 크기', '1:4', { w: 140, h: 140 }, (e: LEl) => e.width === 140],
  ['선 모양', '1:5', { w: 300, points: [[0, 0], [300, 0]] }, (e: LEl) => (e as any).points[1][0] === 300],
] as [string, string, Partial<FlatEl>, (e: LEl) => boolean][]) test(`피그마에서 고침 · ${name}: 그것만 바뀜`, () => {
  const r = sync(first(), fig(raw, p))
  assert.equal(r.stats.updated, 1); assert.ok(look(get(r.elements, raw)))
})
test('새로 생긴 것은 들어오고, 피그마에서 지운 것은 보드에서도 지워짐', () => {
  const r = sync(first(), [...base.filter(e => e.id !== '1:4'), { id: '1:9', kind: 'text', x: 40, y: 400, w: 200, h: 30, text: '새 글', fontSize: 20, frame: '1:1' }])
  assert.equal(r.stats.added, 1); assert.equal(r.stats.removed, 1)
  assert.equal(get(r.elements, '1:9').text, '새 글'); assert.equal(get(r.elements, '1:4').isDeleted, true)
})
test('이미지: 내용이 바뀐 것만 다시 받고, 그대로인 것은 가진 그림을 씀', () => {
  const b = first(), have = new Map([['1_6', get(b, '1:6').fileId!]]), sigs = keptSigs(b, S)
  assert.equal(sigs['1_6'], 'a1')
  const raster = base.filter(e => e.kind === 'raster')
  assert.equal(rastersToFetch(raster, ['1_6'], sigs).want.length, 0)
  const next = fig('1:6', { sig: 'b2' })
  assert.equal(rastersToFetch(next.filter(e => e.kind === 'raster'), ['1_6'], sigs).want.length, 1)
  assert.equal(sync(b, base, '', have, sigs).stats.updated, 0)
  const r = sync(b, next, 'BBBB')
  assert.equal(r.stats.updated, 1); assert.notEqual(get(r.elements, '1:6').fileId, get(b, '1:6').fileId); assert.equal(keptSigs(r.elements, S)['1_6'], 'b2')
})
test('이미지 표: 채움이 바뀌면 달라지고, 자리만 옮기면 그대로', () => {
  const root = (ref: string, x: number) => ({ id: '1:1', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 900, height: 600 }, children: [{ id: '1:6', type: 'RECTANGLE', absoluteBoundingBox: { x, y: 0, width: 300, height: 200 }, fills: [{ type: 'IMAGE', imageRef: ref }] }] }) as any
  const sig = (ref: string, x = 0) => rasterSigs(root(ref, x), new Set(['1:6'])).get('1:6')
  assert.ok(sig('p')); assert.equal(sig('p'), sig('p', 50)); assert.notEqual(sig('p'), sig('q'))
})
test('보드에서 고친 것 · 지운 것 · 새로 얹은 것은 저절로 맞출 때 그대로', () => {
  let b = edit(first(), '1:2', { text: '보드에서 고침' }); b = edit(b, '1:4', { isDeleted: true })
  const mine = { id: 'mine', type: 'rectangle', x: 5, y: 5, width: 9, height: 9, version: 1, frameId: id('1:1') } as LEl
  b = [...b, mine]
  const r = sync(b, fig('1:2', { text: '피그마에서도 고침' }))
  assert.equal(get(r.elements, '1:2').text, '보드에서 고침'); assert.equal(get(r.elements, '1:4').isDeleted, true)
  assert.ok(r.elements.includes(mine)); assert.equal(r.stats.kept >= 1, true)
})
test('보드에서 프레임을 지웠으면 그 안의 것도, 피그마에 새로 생긴 것도 되살아나지 않음', () => {
  let b = first(); for (const e of base) b = edit(b, e.id, { isDeleted: true })
  const r = sync(b, [...base, { id: '1:9', kind: 'rect', x: 9, y: 9, w: 9, h: 9, fill: '#ff0000', frame: '1:1' }])
  assert.equal(r.elements.filter(e => !e.isDeleted).length, 0)
})
test('차이 보기: 무엇이 어떻게 다른지 · 그대로인 것은 안 나옴', () => {
  let b = edit(first(), '1:2', { text: '보드 글' }); b = edit(b, '1:3', { backgroundColor: '#000000' }); b = edit(b, '1:4', { isDeleted: true }); b = edit(b, '1:5', { strokeColor: '#ff0000' })
  const d = diffLink(b, inc(base.filter(e => e.id !== '1:5'), b), S), by = (raw: string) => d.find(i => i.id === id(raw))!
  assert.equal(d.length, 4)
  assert.deepEqual(by('1:2').rows, [{ what: '글', board: '보드 글', figma: '팝업 소개' }])
  assert.deepEqual(by('1:3').rows, [{ what: '색', board: '#000000', figma: '#ffcc00' }])
  assert.equal(by('1:4').how, '지움'); assert.equal(by('1:5').how, '없어짐')
  assert.deepEqual(diffLink(first(), inc(base), S), [])
})
test('덮기: 고른 것만 바뀌고, 되돌리면 그대로 돌아옴', () => {
  let b = edit(first(), '1:2', { text: '보드 글' }); b = edit(b, '1:3', { backgroundColor: '#000000' }); b = edit(b, '1:4', { isDeleted: true })
  const f = inc(base, b), d = diffLink(b, f, S)
  const a = applyDiff(b, f, S, d, new Set([id('1:2'), id('1:4')]))
  assert.equal(a.done, 2)
  assert.equal(get(a.elements, '1:2').text, '팝업 소개'); assert.equal(get(a.elements, '1:4').isDeleted, false); assert.equal(get(a.elements, '1:3').backgroundColor, '#000000')
  const u = undoDiff(a.elements, a.undo)
  assert.equal(u.done, 2); assert.equal(get(u.elements, '1:2').text, '보드 글'); assert.equal(get(u.elements, '1:4').isDeleted, true)
  assert.ok(get(u.elements, '1:2').version > get(a.elements, '1:2').version, '다른 화면에도 되돌린 것이 남게 판을 올림')
  // 되돌린 것은 여전히 '보드에서 고친 것' — 다음에 저절로 맞출 때 또 덮이지 않음
  assert.equal(get(sync(u.elements, base).elements, '1:2').text, '보드 글')
})
test('덮기: 목록을 본 뒤 또 고친 것은 덮지 않고, 덮은 뒤 또 고친 것은 되돌리지 않음', () => {
  let b = edit(first(), '1:2', { text: '첫 고침' })
  const f = inc(base, b), d = diffLink(b, f, S), all = new Set(d.map(i => i.id))
  const later = edit(b, '1:2', { text: '둘째 고침' }), a = applyDiff(later, f, S, d, all)
  assert.deepEqual([a.done, a.skipped, get(a.elements, '1:2').text], [0, 1, '둘째 고침'])
  const ok = applyDiff(b, f, S, d, all); b = edit(ok.elements, '1:2', { text: '셋째 고침' })
  const u = undoDiff(b, ok.undo); assert.deepEqual([u.done, u.skipped, get(u.elements, '1:2').text], [0, 1, '셋째 고침'])
})
test('불러오기 창: 연결된 파일이 먼저 골라지고, 새로 가져올 파일과 나뉨', () => {
  const file = (i: string, key: string, p: string) => ({ id: i, project_id: p, file_key: key, title: i, url: '' })
  const files = [file('다른 파일', 'K1', 'P1'), file('연결 파일', 'K2', 'P1'), file('남의 파일', 'K3', 'P2')], l = (key: string) => ({ key, title: '보드에만', stamp: key, nodes: [] }) as unknown as FigmaLink
  const g = importGroups(files, [l('K2'), l('K9')], 'P1', () => '프로젝트')
  assert.equal(g.first, '연결 파일')
  assert.deepEqual(g.groups.map(v => v.options.map(o => o.id)), [['연결 파일', 'link:K9'], ['다른 파일'], ['남의 파일']])
  assert.equal(importGroups(files, [], 'P1', () => '').first, '다른 파일')
  assert.equal(importGroups(files, [], null, () => '').first, null, '공통 보드에서는 다른 프로젝트 파일을 저절로 고르지 않음')
})

test('오래 열어 둔 비교 창: 본 것과 그대로인 것만 바꾸고 · 달라진 것은 까닭과 함께 다시 고르게', () => {
  let b = edit(first(), '1:2', { text: '보드 글' }); b = edit(b, '1:3', { backgroundColor: '#000000' }); b = edit(b, '1:4', { isDeleted: true })
  const seen = diffLink(b, inc(base, b), S), picked = new Set(seen.map(i => i.id))
  // 고르는 사이: 피그마의 글이 또 바뀌고, 노랑은 피그마도 검정이 됨
  const later = base.map(e => (e.id === '1:2' ? { ...e, text: '피그마가 또 바꿈' } : e.id === '1:3' ? { ...e, fill: '#000000' } : e))
  const f = inc(later, b), now = diffLink(b, f, S), use = stillSame(seen, now, picked)
  assert.deepEqual([...use], [id('1:4')])
  const a = applyDiff(b, f, S, now, use); assert.equal(a.done, 1)
  assert.equal(get(a.elements, '1:4').isDeleted, false); assert.equal(get(a.elements, '1:2').text, '보드 글')
  const t = compareNote(picked, use, now, a.done)
  assert.deepEqual([...t.again], [id('1:2')]); assert.equal(t.gone, 1)
  assert.match(t.note, /다시 읽었습니다.*1개를 피그마 내용으로 바꿨습니다.*1개는 본 것과 달라져/)
  assert.equal(compareNote(picked, picked, seen, 3).note, '3개를 피그마 내용으로 바꿨습니다.')
})
test('모서리 표시가 없는 예전 요소: 고친 것으로 보지 않음 · 각진 것을 몰래 둥글게 바꾸지도 않음', () => {
  const round = base.map(e => (e.id === '1:3' ? { ...e, radius: 20 } : e)) as FlatEl[]
  const old = (roundness: unknown) => sync([], round).elements.map(e => { if (e.id !== id('1:3')) return e; const c = { ...(e.customData as Record<string, unknown>) }; delete c.fgr; return { ...e, roundness, customData: c } as LEl })
  const square = old(null), r = sync(square, round)
  assert.equal((get(r.elements, '1:3') as any).roundness, null); assert.deepEqual(diffLink(square, inc(round, square), S), [])
  // 표시가 있는 요소는 0 도 사람이 고친 값
  const zero = edit(sync([], round).elements, '1:3', { roundness: null } as never)
  assert.equal((get(sync(zero, round).elements, '1:3') as any).roundness, null); assert.equal(diffLink(zero, inc(round, zero), S).length, 1)
})
