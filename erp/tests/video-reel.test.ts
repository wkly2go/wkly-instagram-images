import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cleanReel, ruleReel, spread, toRender } from '../tools/video-worker/reel-plan.mjs'

// 릴스 지시서 규칙 (2026-12-23 대표 '컨텐츠 제작소의 릴스 퀄리티가 너무 낮아')
const clips = Array.from({ length: 6 }, (_, i) => ({ file: `/d/${i}.MOV`, duration: 4 + i }))
const shot = (clip: number, start = 0.5, more = {}) => ({ clip, start, seconds: 1.5, people: false, ...more })
const good = () => ({ place: '용산 팝업', title: '응원봉 팝업', blocks: [
  { label: '무시', say: '가 봤어?', shots: [shot(1), shot(2)] },
  { label: '비디오 월', say: 'BTS 화면이야.', read: '비티에스 화면이야.', shots: [shot(3)] },
  { label: '', say: '어떤 게 끌려?', shots: [shot(4)] },
] })

test('클립이 많으면 앞에서만 고르지 않고 고르게 뽑는다', () => {
  assert.equal(spread([1, 2, 3], 5).length, 3)
  const got = spread(Array.from({ length: 100 }, (_, i) => i), 40)
  assert.equal(got.length, 40)
  assert.ok(got.at(-1)! > 95)
})

test('AI 지시서: 여는 말 · 닫는 말에는 이름표가 없고, 읽는 말이 없으면 대사를 읽는다', () => {
  const plan = cleanReel(good(), clips)!
  assert.deepEqual(plan.blocks.map(b => b.label), ['', '비디오 월', ''])
  assert.equal(plan.blocks[1].read, '비티에스 화면이야.')
  assert.equal(plan.blocks[0].read, '가 봤어?')
  assert.equal(plan.voice, true)
  assert.equal(cleanReel({ ...good(), voice: false }, clips)!.voice, false)
})

test('AI 지시서: 없는 클립 · 넘치는 시각 · 같은 순간은 걸러 낸다', () => {
  const raw = good()
  raw.blocks[1].shots = [shot(99), shot(1), shot(2, 100), shot(5, -3)]
  const [a, b] = cleanReel(raw, clips)!.blocks[1].shots
  assert.deepEqual([a.clip, a.start], [2, 3.5])
  assert.deepEqual([b.clip, b.start], [5, 0])
  const people = good()
  people.blocks[1].shots = [{ clip: 3, start: 1, seconds: 1 } as never]
  assert.equal(cleanReel(people, clips)!.blocks[1].shots[0].people, true)
})

test('AI 지시서가 모자라면 쓰지 않는다', () => {
  assert.equal(cleanReel(null, clips), null)
  assert.equal(cleanReel({ ...good(), title: '' }, clips), null)
  assert.equal(cleanReel({ ...good(), blocks: good().blocks.slice(0, 2) }, clips), null)
})

test('AI 를 못 쓸 때도 클립을 고르게 쓰고 목소리는 넣지 않는다', () => {
  const plan = ruleReel(clips, 20, '성수 팝업')
  const shots = plan.blocks.flatMap(b => b.shots)
  assert.equal(new Set(shots.map(s => s.clip)).size, 6)
  assert.equal(plan.voice, false)
  for (const s of shots) assert.ok(s.start >= 0 && s.start + s.seconds <= clips[s.clip - 1].duration + 0.02)
  const total = shots.reduce((a, s) => a + s.seconds, 0)
  assert.ok(total > 15 && total < 25)
})

test('편집기에 넘길 때 클립 번호는 0부터', () => {
  const r = toRender(cleanReel(good(), clips)!, clips, ['/v/0.wav', null, '/v/2.wav'])
  assert.equal(r.blocks[0].shots[0].clip, 0)
  assert.deepEqual(r.voice, ['/v/0.wav', null, '/v/2.wav'])
})

test('맥 처리기: 온라인 전용 파일을 내려받고, 못 받은 것은 숨기지 않는다', () => {
  const worker = readFileSync(new URL('../tools/video-worker/worker.mjs', import.meta.url), 'utf8')
  const install = readFileSync(new URL('../tools/video-worker/install.sh', import.meta.url), 'utf8')
  assert.match(worker, /await download\(file, until\)/)
  assert.match(worker, /voice_note: note, unread/)
  assert.match(install, /MaterializeDatalessFiles/)
})
