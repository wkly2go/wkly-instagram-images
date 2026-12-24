// 릴스 편집 화면: 화면의 시간표 = 완성본의 시간표 · 고치기 규칙 (2026-12-23)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { addBlock, addShot, canDrop, canMove, dropBlock, dropShot, fresh, moveBlock, moveShot, newShot, openPlan, planProblem, resetSpot, setBlock, setSay, setSeconds, setShot, setSpot, spotOf, spreadSpot, timeline, toRecord, type ReelPlan } from '../src/lib/studio/reelEdit.ts'
import { reelBody, withReel } from '../src/lib/studio/templates.ts'

type Case = { plan: ReelPlan; total: number; sounds: [number, string][]; blocks: { start: number; end: number; voice: number; click: number | null; note: [number, number] | null; leave: number | null; card?: number[] | null; ask?: number | null; stop?: number; cuts: number[][]; says: [string, number, number][] }[] }
const cases = JSON.parse(readFileSync(new URL('./fixtures/reel-timeline.json', import.meta.url), 'utf8')) as Record<string, Case>
const base = () => structuredClone({ ...cases.voiced.plan, clips: ['a', 'b', 'c', 'd', 'e', 'f'], cover: { name: '시험', tags: [], lines: [], photo: { clip: 1, start: 0, people: true } } }) as ReelPlan

for (const [name, c] of Object.entries(cases)) test(`시간표가 완성본과 같다: ${name}`, () => {
  const t = timeline(c.plan)
  assert.equal(t.total, c.total)
  t.blocks.forEach((b, i) => {
    const w = c.blocks[i]
    assert.deepEqual([b.start, b.end, b.voice, b.click, b.note && [b.note.at, b.note.end], b.intro?.leave ?? null], [w.start, w.end, w.voice, w.click, w.note, w.leave], `${i + 1}번 장면`)
    if (w.stop != null) assert.deepEqual([b.card ? [b.card.at, b.card.end, b.card.first, b.card.second] : null, b.ask, b.stop], [w.card, w.ask, w.stop], `${i + 1}번 장면의 움직이는 그림`)
    assert.deepEqual(b.cuts.map(x => [x.at, x.frames, x.push]), w.cuts.map(x => [x[0], x[1], x[4]]))
    b.cuts.forEach((x, n) => { assert.ok(Math.abs(x.start - w.cuts[n][2]) < 0.01); assert.ok(Math.abs(x.speed - w.cuts[n][3]) < 0.01) })
    assert.deepEqual(b.says.map(s => [s.s, s.at, s.end]), w.says)
  })
  const order = (l: [number, string][]) => l.map(s => s.join(' ')).sort()
  assert.deepEqual(order(t.sounds), order(c.sounds))
})

test('녹음은 말이나 다시 녹음 횟수가 바뀌면 새로 한다', () => {
  const p = base()
  assert.equal(toRecord(p), 0)
  const q = setSay(p, 2, '다른 말이에요.')
  assert.equal(toRecord(q), 1)
  assert.equal(q.blocks[2].read, '')
  assert.equal(toRecord(setSay(q, 2, p.blocks[2].say)), 0, '되돌리면 앞 녹음을 다시 씀')
  assert.equal(fresh(setBlock(p, 1, { take: 1 }).blocks[1]), null)
})

test('컷 길이를 바꾸면 보이던 길이로 굳고 그 컷만 달라진다', () => {
  const p = base(), t = timeline(p).blocks[0], q = setSeconds(p, 0, 1, 3, t), after = timeline(q).blocks[0]
  assert.ok(q.blocks[0].hold)
  assert.equal(after.cuts[0].frames, t.cuts[0].frames)
  assert.equal(after.cuts[1].frames, 90)
  assert.ok(after.end - after.start >= t.voice - t.start + Math.round(t.seconds * 30), '말이 잘리지 않음')
})

test('컷을 옮기거나 빼도 포인터는 가리키던 컷을 따라간다', () => {
  const p = base(), point = p.blocks[3].point!
  assert.equal(moveShot(p, 3, 2, 0).blocks[3].point!.shot, 0)
  assert.equal(moveShot(p, 3, 0, 1).blocks[3].point!.shot, point.shot)
  assert.equal(dropShot(p, 3, 0).blocks[3].point!.shot, 1)
  assert.equal(dropShot(p, 3, 2).blocks[3].point, undefined)
  assert.equal(dropShot(setBlock(p, 3, { shots: [newShot(1)] }), 3, 0).blocks[3].shots.length, 1, '마지막 컷은 못 뺌')
  assert.equal(addShot(p, 3, 2).blocks[3].shots.at(-1)!.people, true, '새 컷은 얼굴 흐리게부터')
  assert.equal(setShot(p, 3, 0, { start: 1.5 }).blocks[3].shots[0].start, 1.5)
})

test('아이템 장면만 옮기고 빼고 더한다', () => {
  const p = base()
  assert.deepEqual([canMove(p, 2, -1), canMove(p, 2, 1), canMove(p, 0, 1), canDrop(p, 0), canDrop(p, 2)], [false, true, false, false, true])
  assert.equal(moveBlock(p, 2, 1).blocks[2].label, '육각 단상')
  const one = dropBlock(p, 2)
  assert.equal(canDrop(one, 2), false, '하나는 남긴다')
  const r = addBlock(p, 4)
  assert.equal(r.plan.blocks[r.at].role, 'space')
  assert.equal(r.plan.blocks.at(-1)!.role, 'close')
  assert.deepEqual(planProblem(r.plan), { block: 4, text: '5번 장면의 멘트를 적어 주세요.' })
  assert.ok(Number.isFinite(timeline(r.plan).total), '빈 멘트여도 화면이 멈추지 않음')
})

test('자리: 이 장면만 · 모든 장면 · 원래대로', () => {
  const p = setSpot(base(), 2, 'note', { x: 100.4, y: 700 })
  assert.deepEqual(spotOf(p, 2, 'note'), { x: 100, y: 700 })
  assert.deepEqual(spotOf(p, 3, 'note'), {})
  const all = spreadSpot(p, 2, 'note')
  assert.deepEqual(spotOf(all, 3, 'note'), { x: 100, y: 700 })
  assert.equal(all.blocks[2].put, undefined)
  assert.deepEqual(spotOf(resetSpot(all, 3, 'note'), 3, 'note'), {})
  assert.deepEqual(spotOf(setSpot(p, 1, 'note', { k: 1.2 }), 0, 'note'), { k: 1.2 }, '브랜드 소개의 제목은 시작 멘트의 것')
  assert.equal(setSpot(p, 1, 'point', { x: 540, y: 600 }).blocks[1].point!.hand, true)
})

test('열기: 예전 지시서는 열지 않고, 보이던 포인터는 그 자리로 굳힌다', () => {
  assert.equal(openPlan(null), null)
  assert.equal(openPlan({ by: 'claude', segments: [] } as never), null)
  assert.equal(openPlan(base())!.blocks[1].point!.hand, true)
})

test('릴스 템플릿이 글자 자리를 담고, 안 담은 템플릿으로 바꾸면 비운다', () => {
  const f = { title: '', source_folder: '', template: 'cuts' as const, instructions: '', target_seconds: 45, review_script: true }
  const body = reelBody({ ...f, look: { note: { y: 500 } } })
  assert.deepEqual(withReel(f, body).look, { note: { y: 500 } })
  assert.equal(withReel({ ...f, look: { note: {} } }, reelBody(f)).look, null)
  assert.ok(!('look' in reelBody(f)))
})
