import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cleanReel, readAloud, readLines, rematch, ruleReel, spread, toRender } from '../tools/video-worker/reel-plan.mjs'

// 릴스 지시서 규칙 (2026-12-23 대표 '컨텐츠 제작소의 릴스 퀄리티가 너무 낮아')
const clips = Array.from({ length: 6 }, (_, i) => ({ file: `/d/${i}.MOV`, duration: 4 + i }))
const shot = (clip: number, start = 0.5, more = {}) => ({ clip, start, seconds: 1.5, people: false, ...more })
const good = () => ({ place: '용산 팝업', title: '응원봉 팝업', blocks: [
  { role: 'open', label: '무시', say: '가 봤어?', shots: [shot(1), shot(2)] },
  { role: 'brand', label: 'HYBE', say: '하이브가 연 팝업이야.', shots: [shot(6)] },
  { role: 'space', label: '비디오 월', say: 'BTS 화면이야.', read: '비티에스 화면이야.', shots: [shot(3)] },
  { role: 'close', label: '', say: '12월 27일까지야. 어떤 게 끌려?', facts: [['기간', '12.15 – 12.27'], ['', '빈 이름']], shots: [shot(4)] },
] })

test('클립이 많으면 앞에서만 고르지 않고 고르게 뽑는다', () => {
  assert.equal(spread([1, 2, 3], 5).length, 3)
  const got = spread(Array.from({ length: 100 }, (_, i) => i), 40)
  assert.equal(got.length, 40)
  assert.ok(got.at(-1)! > 95)
})

test('AI 지시서: 시작 · 마지막 멘트에는 이름표가 없고, 읽는 말이 없으면 대사를 읽는다', () => {
  const plan = cleanReel(good(), clips)!
  assert.deepEqual(plan.blocks.map(b => b.label), ['', 'HYBE', '비디오 월', ''])
  assert.equal(plan.blocks[2].read, '비티에스 화면이야.')
  assert.equal(plan.blocks[0].read, '가 봤어?')
  assert.equal(plan.voice, true)
  assert.equal(cleanReel({ ...good(), voice: false }, clips)!.voice, false)
})

test('AI 지시서: 없는 클립 · 넘치는 시각 · 같은 순간은 걸러 낸다', () => {
  const raw = good()
  raw.blocks[2].shots = [shot(99), shot(1), shot(2, 100), shot(5, -3)]
  const [a, b] = cleanReel(raw, clips)!.blocks[2].shots
  assert.deepEqual([a.clip, a.start], [2, 3.5])
  assert.deepEqual([b.clip, b.start], [5, 0])
  const people = good()
  people.blocks[2].shots = [{ clip: 3, start: 1, seconds: 1 } as never]
  assert.equal(cleanReel(people, clips)!.blocks[2].shots[0].people, true)
})

test('AI 지시서가 모자라면 쓰지 않는다', () => {
  assert.equal(cleanReel(null, clips), null)
  assert.equal(cleanReel({ ...good(), title: '' }, clips), null)
  assert.equal(cleanReel({ ...good(), blocks: good().blocks.slice(0, 2) }, clips), null)
})

test('AI 를 못 쓸 때도 클립을 고르게 쓰고 목소리는 넣지 않는다', () => {
  const plan = ruleReel(clips, 24, '성수 팝업')
  const shots = plan.blocks.flatMap(b => b.shots)
  assert.equal(new Set(shots.map(s => s.clip)).size, 6)
  assert.equal(plan.voice, false)
  for (const s of shots) assert.ok(s.start >= 0 && s.start + s.seconds <= clips[s.clip - 1].duration + 0.02)
  const total = shots.reduce((a, s) => a + s.seconds, 0)
  // 여닫는 화면 9초쯤을 더해 목표 길이가 된다
  assert.ok(total > 12 && total < 18, String(total))
})

test('편집기에 넘길 때 클립 번호는 0부터', () => {
  const r = toRender(cleanReel(good(), clips)!, clips, ['/v/0.wav', null, '/v/2.wav'])
  assert.equal(r.blocks[0].shots[0].clip, 0)
  assert.equal(r.intro!.shots[0].clip, 0)
  assert.equal(r.outro, true)
  assert.deepEqual(r.voice, ['/v/0.wav', null, '/v/2.wav', null])
})

test('맥 처리기: 온라인 전용 파일을 내려받고, 못 받은 것은 숨기지 않는다', () => {
  const worker = readFileSync(new URL('../tools/video-worker/worker.mjs', import.meta.url), 'utf8')
  const install = readFileSync(new URL('../tools/video-worker/install.sh', import.meta.url), 'utf8')
  assert.match(worker, /await download\(file, until\)/)
  assert.match(worker, /voice_note: note, unread/)
  assert.match(install, /MaterializeDatalessFiles/)
})

test('순서는 늘 시작 → 브랜드 → 공간 → 마지막, 하나라도 없으면 쓰지 않는다', () => {
  const mixed = good()
  mixed.blocks.reverse()
  assert.deepEqual(cleanReel(mixed, clips)!.blocks.map(b => b.role), ['open', 'brand', 'space', 'close'])
  for (const role of ['open', 'brand', 'space', 'close']) assert.equal(cleanReel({ ...good(), blocks: good().blocks.filter(b => b.role !== role) }, clips), null, role)
  assert.deepEqual(cleanReel(good(), clips)!.blocks[3].facts, [['기간', '12.15 – 12.27']])
  assert.deepEqual(cleanReel(good(), clips)!.intro.shots.map((s: { clip: number }) => s.clip), [1, 2])
})

test('고친 멘트의 숫자는 소리 나는 대로 읽는다', () => {
  assert.equal(readAloud('12월 27일까지, 1층에서 열려.'), '십이월 이십칠일까지, 일층에서 열려.')
  assert.equal(readAloud('6월 10일 · 10월'), '유월 십일 · 시월')
  assert.equal(readAloud('응원봉 24개, 20명, 저녁 8시'), '응원봉 스물네 개, 스무 명, 저녁 여덟 시')
  assert.equal(readAloud('45,000원 · 2026년'), '사만 오천원 · 이천이십육년')
})

test('확인한 지시서: 폴더 순서가 바뀌어도 파일 이름으로 다시 맞추고, 못 맞추면 만들지 않는다', () => {
  const name = (f: string) => f.split('/').pop()!
  const plan = { ...cleanReel(good(), clips)!, clips: clips.map(c => name(c.file)) }
  plan.blocks[0] = { ...plan.blocks[0], say: '3층 가 봤어?', read: '' }
  const next = rematch(plan, [...clips].reverse(), name)!
  assert.deepEqual(next.blocks[0].shots.map((s: { clip: number }) => s.clip), [6, 5])
  assert.equal(next.blocks[0].read, '삼층 가 봤어?')
  assert.equal(rematch(plan, clips.slice(0, 2), name), null)
})

test('여닫는 화면의 말을 함께 녹음하고, 편집기에 자리대로 넘긴다', () => {
  const plan = cleanReel(good(), clips)!
  const lines = readLines(plan)
  assert.deepEqual(lines.slice(4), ['오늘은, 응원봉 팝업!'])
  const r = toRender(plan, clips, lines.map((_: string, i: number) => `/v/${i}.wav`))
  assert.deepEqual(r.voice, ['/v/0.wav', '/v/1.wav', '/v/2.wav', '/v/3.wav'])
  assert.deepEqual(r.extra_voice, { name: '/v/4.wav' })
  assert.deepEqual(toRender(plan, clips, null).extra_voice, { name: null })
  // 설치할 때 그림 · 글꼴 · 녹음이 빠지면 맥에서 멈춘다
  const install = readFileSync(new URL('../tools/video-worker/install.sh', import.meta.url), 'utf8')
  for (const need of ['reel/lockup.png', 'Pretendard-Black.woff2', 'reel/voice/*.wav']) assert.ok(install.includes(need), need)
})

test('크게 나올 낱말은 대사에 있는 것만', () => {
  const raw = good()
  Object.assign(raw.blocks[2], { hits: ['화면', '없는 말', '!!'] })
  assert.deepEqual(cleanReel(raw, clips)!.blocks[2].hits, ['화면'])
})
