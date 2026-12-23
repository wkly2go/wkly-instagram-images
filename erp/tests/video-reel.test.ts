import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BYE, bookend, brief, cleanReel, readAloud, readLines, rematch, setPoints, spread, toCover, toRender } from '../tools/video-worker/reel-plan.mjs'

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
  assert.equal(plan.blocks[0].read, '더위클리 왓츠 아이템! 가 봤어?')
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

test('편집기에 넘길 때 클립 번호는 0부터', () => {
  const r = toRender(cleanReel(good(), clips)!, clips, ['/v/0.wav', null, '/v/2.wav'])
  assert.equal(r.blocks[0].shots[0].clip, 0)
  assert.equal(r.outro, true)
  assert.deepEqual(r.voice, ['/v/0.wav', null, '/v/2.wav', null])
})

test('맥 처리기: 온라인 전용 파일을 내려받고, 못 받은 것은 숨기지 않는다', () => {
  const worker = readFileSync(new URL('../tools/video-worker/worker.mjs', import.meta.url), 'utf8')
  const install = readFileSync(new URL('../tools/video-worker/install.sh', import.meta.url), 'utf8')
  assert.match(worker, /await download\(file, until\)/)
  assert.match(worker, /voice_note: .*, unread/)
  assert.match(install, /MaterializeDatalessFiles/)
})

test('순서는 늘 시작 → 브랜드 → 공간 → 마지막, 하나라도 없으면 쓰지 않는다', () => {
  const mixed = good()
  mixed.blocks.reverse()
  assert.deepEqual(cleanReel(mixed, clips)!.blocks.map(b => b.role), ['open', 'brand', 'space', 'close'])
  for (const role of ['open', 'brand', 'space', 'close']) assert.equal(cleanReel({ ...good(), blocks: good().blocks.filter(b => b.role !== role) }, clips), null, role)
  assert.deepEqual(cleanReel(good(), clips)!.blocks[3].facts, [['기간', '12.15 – 12.27']])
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

test('왓츠 아이템 표지: 사진을 안 고르면 첫 컷, 고르면 그 장면 · 폴더가 바뀌면 다시 맞춘다', () => {
  const plain = cleanReel(good(), clips)!
  assert.deepEqual([plain.cover.name, plain.cover.photo], ['응원봉 팝업', { clip: 1, start: 0.5, people: false }])
  const raw = { ...good(), cover: { name: 'HYBE 응원봉', tags: ['비디오 월', '', '모니터 타워'], lines: ['공식 전시', '12월 27일까지', '#용산팝업', '넘침'], photo: { clip: 4, start: 1 } } }
  const plan = cleanReel(raw, clips)!
  assert.deepEqual([plan.cover.tags, plan.cover.lines.length], [['비디오 월', '모니터 타워'], 3])
  // 얼굴이 있는지 안 적혀 있으면 흐리게 한다
  assert.deepEqual(toCover(plan, clips), { name: 'HYBE 응원봉', tags: ['비디오 월', '모니터 타워'], lines: ['공식 전시', '12월 27일까지', '#용산팝업'], people: true, photo: { clip: '/d/3.MOV', at: 1 } })
  const name = (f: string) => f.split('/').pop()!
  assert.equal(rematch({ ...plan, clips: clips.map(c => name(c.file)) }, [...clips].reverse(), name)!.cover.photo.clip, 3)
})

test('멘트 순서대로 녹음해 자리대로 넘기고, 설치할 때 그림 · 글꼴이 빠지지 않는다', () => {
  const plan = cleanReel(good(), clips)!
  assert.equal(readLines(plan).length, 4)
  assert.deepEqual(toRender(plan, clips, null).voice, [null, null, null, null])
  const install = readFileSync(new URL('../tools/video-worker/install.sh', import.meta.url), 'utf8')
  for (const need of ['reel/lockup.png', 'reel/cover.png', 'Pretendard-Bold.woff2', 'Pretendard-Regular.woff2']) assert.ok(install.includes(need), need)
})

test('시작 멘트와 마지막 멘트의 정해진 말은 늘 한 번만 들어간다', () => {
  for (const say of ['오늘은 팝업이야.', '왓츠 아이템! 오늘은 팝업이야.', '더위클리 왓츠 아이템! 오늘은 팝업이야.']) assert.equal(bookend('open', say, 90), '더위클리 왓츠 아이템! 오늘은 팝업이야.')
  for (const say of ['1층에서 해.', `1층에서 해. ${BYE}`, '1층에서 해. 팔로우하고 다음 팝업도 같이 보자. 더위클리 왓츠 아이템, 다음에는 어디를 갈까?', '1층에서 해. 더위클리 왓츠 아이템, 다음에는 어디로?']) assert.equal(bookend('close', say, 90), `1층에서 해. ${BYE}`)
  assert.ok(bookend('close', '가'.repeat(90), 90).length <= 90)
  assert.ok(cleanReel(good(), clips)!.blocks[3].read.endsWith(BYE))
})

test('화면에 보이는 글은 길어도 낱말 중간에서 자르지 않는다', () => {
  assert.equal(cleanReel({ ...good(), place: 'objet by kundal · 홀리데이 위시즈' }, clips)!.place, 'objet by kundal · 홀리데이 위시즈')
  assert.equal(brief('objet by kundal · 홀리데이 위시즈 성수 연무장길 팝업', 32), 'objet by kundal')
  assert.equal(brief('크리스마스 한정 굿즈 매대', 10), '크리스마스 한정')
  assert.equal(brief('오브제바이쿤달홀리데이위시즈팝업', 14), '오브제바이쿤달홀리데이위시즈팝업')
  assert.equal(brief('소원 트리', 14), '소원 트리')
})

test('포인터: 물어본 화면에 있는 자리만 붙이고, 다시 만들 때 옛 자리는 버린다', () => {
  const plan = cleanReel(good(), clips)!, snaps = [{ block: 1, shot: 0 }, { block: 2, shot: 0 }]
  assert.equal(setPoints(plan, [{ block: 1, shot: 0, x: 0.41239, y: 0.5 }, { block: 2, shot: 3, x: 0.5, y: 0.5 }, { block: 3, shot: 0, x: 0.5, y: 0.5 }], snaps), 1)
  assert.deepEqual(plan.blocks.map((b: { point?: unknown }) => b.point), [undefined, { shot: 0, x: 0.412, y: 0.5 }, undefined, undefined])
  assert.deepEqual(toRender(plan, clips, null).blocks[1].point, { shot: 0, x: 0.412, y: 0.5 })
  assert.equal(setPoints(plan, null, snaps), 0)
  assert.equal('point' in plan.blocks[1], false)
})

test('편집 화면에서 고친 지시서: 넘치는 값만 다듬고 고친 것은 그대로 둔다', async () => {
  const { proxySeconds, setPoints, tidy, tidyLook, voiceKey, wantsPoint } = await import('../tools/video-worker/reel-plan.mjs')
  const clips = [{ file: 'a.mov', duration: 6 }, { file: 'b.mov', duration: 2 }], shots = [{ clip: 1, start: 1, seconds: 2, people: false }]
  const plan = { title: '시험', place: '시험 건물', look: { note: { x: 5000, k: 9 }, mute: ['click', '모름'] }, blocks: [
    { role: 'open', say: '안녕하세요.', shots }, { role: 'brand', label: '시험', say: '소개예요.', shots, take: 2, read: '소개예요오' },
    { role: 'space', label: '벽', say: '벽이에요.', shots: [{ clip: 2, start: 9, seconds: 5, people: true, sound: '모름' }, ...shots], point: { shot: 1, x: 0.2, y: 0.3, hand: true }, put: { note: { x: 80, y: 500 } }, texts: [{ s: '글', x: 10, y: 5 }, { s: ' ' }], hold: true },
    { role: 'close', say: '또 만나요.', facts: [['기간', '12.27까지']], shots }] }
  const t = tidy(structuredClone(plan), clips)!
  assert.deepEqual(t.look, { note: { x: 1040, k: 2 }, mute: ['click'] })
  assert.deepEqual(tidyLook(null), {})
  const b = t.blocks[2]
  assert.deepEqual(b.shots[0], { clip: 2, start: 0, seconds: 2, people: true }, '촬영본보다 길게 쓰지 않는다')
  assert.deepEqual([b.put.note.x, b.texts.length, b.hold, b.point.hand], [80, 1, true, true])
  assert.equal(t.blocks[0].shots[0].people, false)
  assert.equal(voiceKey(t.blocks[1]), '소개예요오|2')
  assert.equal(tidy({ ...plan, blocks: plan.blocks.slice(1) }, clips), null)
  // 사람이 찍은 포인터는 AI 답이 바꾸지 못하고, 다 정해졌으면 묻지 않는다
  assert.equal(wantsPoint(t), true)
  setPoints(t, [{ block: 2, shot: 0, x: 0.9, y: 0.9 }], [{ block: 2, shot: 0 }])
  assert.deepEqual(t.blocks[2].point, { shot: 1, x: 0.2, y: 0.3, hand: true })
  t.blocks[1].nopoint = true
  assert.equal(wantsPoint(t), false)
  assert.deepEqual(proxySeconds(clips, t.blocks), [6, 2])
  assert.ok(proxySeconds([{ duration: 600 }, { duration: 20 }], [{ shots: [{ clip: 1, start: 0, seconds: 2 }] }]).reduce((a: number, x: number) => a + x, 0) <= 481)
})
