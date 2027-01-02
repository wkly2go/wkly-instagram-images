import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { alike, checkResearch, fillPlan, headline, HOOK_SWAPS, hiddenNames, learnedText, misshapen, parseRings, parseSpans, readSpaces, REEL_SYSTEM, reelSystem, researchText, seriesText, stepless, syllableBudget, weakOpen, type Research } from '../supabase/functions/video-worker/reel.ts'
import { cleanCard, cleanTwo, clipTag, faceShots, fillShort, jobFolders, PAID, readAloud, rematch, setRings, setSpans, shotViews, spreadEach, syllables, tidy, toCover, toRender, TWO_LIMIT, wantsPoint } from '../tools/video-worker/reel-plan.mjs'
import { draftPost } from '../src/lib/reelPublish.ts'
import { shut, timelineTwo, topOf } from '../src/lib/studio/reelTwo.ts'
import { COVERS, coversOf, photosOf, pickCover } from '../src/lib/studio/reelCovers.ts'
import { LIMIT, planProblem, setTop, timeline, type ReelPlan } from '../src/lib/studio/reelEdit.ts'
import { roleLabel, scriptOf, scriptProblem } from '../src/lib/videoEdits.ts'

// 질문으로 여는 릴스 (2026-12-24 대표 '2안만 사용해' · '커버는 다양하게 만들어서 선택할 수 있게해')
const clips = Array.from({ length: 12 }, (_, i) => ({ file: `/a/${i + 1}.mov`, name: `${i + 1}.mov`, duration: 8 }))
const shot = (clip: number) => ({ clip, start: 1, seconds: 2, people: false })
const say = (n: number, end = '습니다.') => '가나다라마바사아자차'.repeat(9).slice(0, n - 3) + end
const cover = () => ({
  photos: [1, 2, 3, 4].map(c => ({ clip: c, start: 1, people: false })), foot: '시험 팝업 · 용산',
  ask: { lines: ['이게 전부', '응원봉?'], badge: ['1,200', '여 개'] }, number: { value: '17.5', unit: 'm', lines: ['화면 폭이', '이만큼?'] }, grid: { lines: ['이 중에', '내 것은?'] },
  lens: { photo: 1, lines: ['자세히 보면', '다르다?'] }, band: { photo: 2, lines: ['응원봉으로', '화면을 만들었다'] }, item: { name: '시험 팝업', tags: ['비디오 월'], lines: ['소개', '기간', '#태그'] },
})
const raw = (more: Record<string, unknown>[] = []) => ({ title: '응원봉 천 개가', place: '화면이 됐다고?', voice: true, cover: cover(), blocks: [
  { role: 'open', say: '이걸로 화면을 만들 수 있을까요?', shots: [shot(1), shot(2)] }, { role: 'brand', label: '시험 사옥 1층', about: '용산구 한강대로 42', say: '용산에 가면 볼 수 있는데요.', shots: [shot(3)] },
  { role: 'space', card: { kind: 'when', open: '2026-12-15', until: '2026-12-27' }, say: '12월 27일까지 열립니다.', shots: [shot(4)] },
  ...more, { role: 'space', label: '비디오 월', about: '벽 한 면', say: '벽 한 면이 전부 화면입니다.', shots: [shot(5)] }, { role: 'close', say: '어느 쪽이 궁금하신가요?', shots: [shot(6)] }] })

const spaces = readSpaces('# 목록\n\n## [시험 갤러리](https://x/1)\n원문: https://x/1\n발행처: 더위클리\n지역·게시: 성수\n서울 성동구 시험로 35에 있는 3층짜리 공간입니다.\n- Q. 주차?\n')
const found = [{ url: 'https://www.news.kr/a?id=1', title: '하이브, 응원봉 팝업 용산서 연다 - 시험일보' }]
const answer = (over: Record<string, unknown> = {}) => JSON.stringify({ popup: { name: '응원봉 팝업', brand: '하이브', open: '2026-12-15', until: '2026-12-27', hours: '매일 12:00~20:00', book: '위버스 예약', ref: 1 }, venue: { name: '시험 갤러리', address: '성동구 시험로 35', area: '성수동' }, partner: '시험 갤러리',
  articles: [{ id: 1, press: '시험일보', date: '2026-12-15', title: '하이브, 응원봉 팝업 용산서 연다', url: 'https://news.kr/a?id=1', facts: ['14팀 1,200여 개'] }, { id: 2, press: '없는신문', date: '', title: '지어낸 기사', url: 'https://fake.kr/1', facts: ['999개'] }], ...over })

test('자료: 검색에 실제로 나온 기사만, 협업 공간은 길 이름과 번호까지 같을 때만', () => {
  assert.deepEqual(spaces, [{ name: '시험 갤러리', about: '서울 성동구 시험로 35에 있는 3층짜리 공간입니다.' }])
  const r = checkResearch(answer(), found, spaces, '하이브 응원봉')!
  assert.deepEqual([r.articles.map(a => a.press), r.popup.until, r.partner?.name], [['시험일보'], '2026-12-27', '시험 갤러리'])
  assert.equal(checkResearch(answer({ venue: { name: '시험 갤러리', address: '성동구 시험로 99' } }), found, spaces, '')!.partner, null, '이름만 같은 곳')
  assert.equal(checkResearch(answer({ venue: { name: '시험 갤러리', address: '성동구 시험로 3' } }), found, spaces, '')!.partner, null, '번지 앞자리만 같은 곳')
  const none = checkResearch(answer(), [], spaces, '하이브 응원봉 12월 27일까지')!
  assert.deepEqual([none.articles, none.popup.open, none.popup.until, none.popup.hours, none.partner], [[], '', '2026-12-27', '', null], '기사가 없으면 요청 글에 적힌 것만')
  assert.ok(alike('응원봉 팝업 용산서 연다', found[0].title)); assert.ok(!alike('전혀 다른 제목', found[0].title))
  assert.equal(checkResearch('모르겠습니다', found, spaces, ''), null)
})

test('지시서 채우기: 확인 안 된 기사 · 숫자 · 공간 소개는 빼고, 카드는 자료의 글자 그대로', () => {
  const r = checkResearch(answer({ partner: '' }), found, spaces, '')
  const plan = { ...raw(), cover: { ...cover(), foot: '999개', ask: { lines: ['이게 전부', '1200개?'], badge: ['1,200'] } }, blocks: [
    { role: 'open', say: '질문일까요?', ref: 0 }, { role: 'brand', say: '1,200여 개가 있습니다.', ref: 1 }, { role: 'space', say: '기사입니다.', ref: 1, card: { kind: 'news', mark: '응원봉 팝업' } }, { role: 'space', say: '지어낸 기사.', ref: 2 },
    { role: 'space', say: '999개가 모였습니다.', ref: 0 }, { role: 'space', say: '공간은 넓습니다.', partner: true }, { role: 'space', say: '언제까지일까요.', card: { kind: 'when', until: '2030-01-01' } }, { role: 'close', say: '끝.' }] }
  const got = fillPlan(plan, r, ''), blocks = got.plan.blocks as Record<string, never>[]
  assert.equal(got.why, '')
  assert.deepEqual(blocks.map(b => b.say), ['질문일까요?', '1,200여 개가 있습니다.', '기사입니다.', '언제까지일까요.', '끝.'])
  assert.deepEqual(blocks[2].card, { kind: 'news', press: '시험일보', date: '2026.12.15', head: '하이브, 응원봉 팝업 용산서 연다', mark: '응원봉 팝업', url: 'https://www.news.kr/a?id=1' })
  assert.equal(blocks[1].source, '출처 : 시험일보')
  assert.deepEqual([(blocks[3].card as { until: string }).until, (got.plan.cover as { foot: string; number: null }).foot, (got.plan.cover as { number: null }).number], ['2026-12-27', '', null])
  assert.match(fillPlan({ ...plan, title: '무려 777개' }, r, '').why, /777/)
  assert.ok(syllableBudget(60) <= TWO_LIMIT)
})

test('공간 이름: 홈페이지에 공개된 협업 공간만 쓰고, 나머지는 멘트 · 이름표 · 커버에서 빠진다', () => {
  const at = { venue: { name: '스테이지99 성수', address: '성동구 연무장길 1', area: '성수동' }, partner: '' }, r = checkResearch(answer(at), found, spaces, '')!
  assert.deepEqual(hiddenNames(r), ['스테이지99'])
  assert.doesNotMatch(researchText(r), /스테이지99/)
  const plan = { ...raw(), blocks: [{ role: 'open', say: '질문일까요?' }, { role: 'brand', label: '스테이지99 성수', about: '1층', say: '성수동에 있습니다.' }, { role: 'space', say: '스테이지 99는 넓습니다.' }, { role: 'space', label: '꽃', say: '꽃입니다.' }, { role: 'close', say: '끝.' }], cover: { ...cover(), foot: '팝업 · 스테이지99', band: { photo: 0, lines: ['스테이지99', '가 봤다'] } } }
  const got = fillPlan(plan, r, '스테이지99에서 함'), text = JSON.stringify(got.plan)
  assert.equal(got.why, '')
  assert.doesNotMatch(text, /스테이지/)
  assert.deepEqual([(got.plan.blocks as { label: string }[])[1].label, (got.plan.cover as { foot: string }).foot], ['응원봉 팝업', '응원봉 팝업 · 성수동'])
  assert.match(fillPlan({ ...plan, blocks: [{ role: 'brand', say: '스테이지99에 있습니다.' }] }, r, '').why, /협업 공간이 아닌/)
  // 협업 공간이면 이름을 그대로 쓴다
  assert.deepEqual(hiddenNames(checkResearch(answer(), found, spaces, '')), [])
})

test('맥: 새 모양을 다듬고 59초를 넘을 것 같으면 뒤쪽 아이템부터 뺀다', () => {
  const plan = cleanTwo(raw(), clips)!
  assert.deepEqual([plan.form, plan.title, plan.place, plan.outro], ['two', '응원봉 천 개가', '화면이 됐다고?', true])
  assert.deepEqual(plan.blocks.map((b: { label: string; card?: { kind: string } }) => b.card?.kind ?? b.label), ['', '시험 사옥 1층', '비디오 월', 'when', ''], '날짜는 마지막 질문 앞으로')
  assert.equal(plan.blocks[1].about, '용산구 한강대로 42')
  assert.doesNotMatch(JSON.stringify(plan.blocks), /왓츠 아이템/)
  assert.equal(wantsPoint(plan), false)
  const long = cleanTwo(raw(Array.from({ length: 7 }, (_, i) => ({ role: 'space', label: `${i}번`, say: say(60), shots: [shot(7 + i % 5)] }))), clips)!
  assert.ok(long.blocks.reduce((a: number, b: { say: string }) => a + syllables(b.say), 0) <= TWO_LIMIT)
  assert.ok(long.blocks.some((b: { card?: unknown }) => b.card), '날짜 카드는 남는다')
  assert.equal(cleanTwo({ ...raw(), place: '' }, clips), null)
  assert.equal(cleanTwo({ ...raw(), blocks: raw().blocks.slice(1) }, clips), null)
  assert.equal(cleanCard({ kind: 'when', until: '12월' }), undefined)
  assert.equal(cleanCard({ kind: 'news', press: '시험일보', head: '제목', mark: '없는 말' })!.mark, undefined)
})

test('커버: 모양마다 문구가 다르고, 물건을 모르면 돋보기를 빼고, 고른 것만 바뀐다', () => {
  const plan = cleanTwo(raw(), clips)!
  assert.deepEqual(plan.covers.map((c: { style: string }) => c.style), ['item', 'ask', 'number', 'grid', 'lens', 'band'])
  assert.equal(new Set(plan.covers.map((c: { name: string }) => c.name)).size, 6)
  setRings(plan, plan.cover_photos, [{ photo: 0, x: 0.5, y: 0.6, w: 0.3, h: 0.2 }])
  assert.deepEqual([plan.cover.style, plan.covers[1].photo.ring, plan.covers.some((c: { style: string }) => c.style === 'lens')], ['item', { x: 0.5, y: 0.6, w: 0.3, h: 0.2 }, false])
  const edited = { ...plan, cover: { ...plan.cover, name: '고친 줄' } } as ReelPlan, grid = pickCover(edited, 'grid')
  assert.deepEqual([grid.cover.style, photosOf(grid.cover).length], ['grid', 4])
  assert.equal(pickCover(grid, 'item').cover.name, '고친 줄', '다른 것을 봤다 돌아와도 고친 문구가 남는다')
  assert.equal(coversOf({ cover: plan.cover }).length, 1)
  assert.equal(pickCover(edited, 'lens'), edited)
  assert.equal(COVERS.length, 10, '질문 릴스 여섯 + 시리즈 넷')
  // 사진 셋뿐이면 네 칸은 없다 · 숫자가 없으면 숫자 커버도 없다
  const few = cleanTwo({ ...raw(), cover: { ...cover(), photos: cover().photos.slice(0, 3), number: null } }, clips)!
  assert.deepEqual(few.covers.map((c: { style: string }) => c.style), ['item', 'ask', 'lens', 'band'])
  const spec = toCover(grid, clips)
  assert.deepEqual([spec.style, spec.photos.length, spec.photos[3].clip], ['grid', 4, '/a/4.mov'])
  assert.equal(toCover(pickCover(grid, 'item'), clips).photos, undefined, '왓츠 아이템은 예전 그리기 그대로')
  assert.deepEqual(parseRings('{"rings":[{"photo":0,"left":0,"top":0,"right":540,"bottom":960},{"photo":9,"left":0,"top":0,"right":100,"bottom":100},{"photo":1,"left":9,"top":9,"right":12,"bottom":12}]}', 2), [{ photo: 0, x: 0.5, y: 0.5, w: 1, h: 1 }])
})

test('고친 지시서: 새 칸이 남고, 촬영 파일 순서가 바뀌면 커버 사진도 따라간다', () => {
  const plan = { ...cleanTwo(raw(), clips)!, clips: clips.map(c => c.name) }, same = tidy(plan, clips)!
  assert.deepEqual([same.form, same.blocks[1].about, same.blocks[3].card.kind, same.covers.length], ['two', '용산구 한강대로 42', 'when', 6])
  const turned = rematch(plan, [...clips].reverse(), (f: string) => f.split('/').pop()!)!
  assert.deepEqual([turned.cover.photo.clip, turned.covers[3].more.map((p: { clip: number }) => p.clip)], [12, [11, 10, 9]])
  const spec = toRender(plan, clips, null, { cover_frame: '/c.png', keep: true })
  assert.deepEqual([spec.form, spec.cover_frame, spec.keep, spec.blocks[3].card.until], ['two', '/c.png', true, '2026-12-27'])
})

test('화면: 59초 확인 · 이름 · 커버까지 함께 보내기', () => {
  const plan = { ...cleanTwo(raw(), clips)!, clips: clips.map(c => c.name) } as unknown as ReelPlan
  assert.equal(planProblem(plan), null)
  assert.ok(timeline(plan).total <= LIMIT)
  assert.match(planProblem({ ...plan, blocks: [...plan.blocks.slice(0, 2), ...Array.from({ length: 9 }, () => ({ ...plan.blocks[2], say: say(80) })), plan.blocks[4]] })!.text, /59초/)
  assert.match(planProblem({ ...plan, blocks: plan.blocks.map((b, i) => (i === 2 ? { ...b, card: { kind: 'number' as const, value: '' } } : b)) })!.text, /숫자를/)
  assert.deepEqual(plan.blocks.map((_, i) => roleLabel(plan.blocks, i, true)), ['여는 질문', '시험 사옥 1층', '비디오 월', '기간', '마지막 질문'])
  assert.equal(scriptOf(plan).cover.style, 'item')
  assert.match(scriptProblem(plan, { ...scriptOf(plan), cover: { ...scriptOf(plan).cover, name: '' } })!, /커버/)
})

test('맥 처리기: 자료를 먼저 찾고, 커버를 영상 앞에 넣고, 말투는 새 모양의 것으로', () => {
  const read = (f: string) => readFileSync(new URL(`../tools/video-worker/${f}`, import.meta.url), 'utf8'), worker = read('worker.mjs')
  assert.match(worker, /action: 'research'/); assert.match(worker, /action: 'rings'/); assert.match(worker, /cover_frame/)
  assert.match(worker, /keep: !!given\?\.hand/, '멘트만 확인한 것은 59초에 맞추고, 장면까지 고친 것은 그대로')
  assert.match(read('reel/voice_bridge.py'), /STORY_STYLE/)
  assert.match(read('install.sh'), /BlackHanSans\.woff2/)
})

test('기사 제목 끝에 붙은 매체 이름은 화면에 나오지 않는다', () => {
  assert.equal(headline('BTS부터 코르티스까지…하이브, 응원봉 1200개로 미디어아트 전시 - ZDNet korea'), 'BTS부터 코르티스까지… 하이브, 응원봉 1200개로 미디어아트 전시')
  assert.equal(headline('응원봉 1200여개가 미디어 아트로…하이브, 용산 사옥에 팝업 개점 < 산업 < 기사본문 - 핀포인트뉴스'), '응원봉 1200여개가 미디어 아트로… 하이브, 용산 사옥에 팝업 개점')
  assert.equal(headline('팝업 - 성수'), '팝업 - 성수')
})

test('끝난 팝업은 지난 일로, 기사가 아닌 쪽은 발췌하지 않고, 왜가 없는 왜 카드는 뺀다', () => {
  const r = checkResearch(answer(), found, spaces, '')!
  const p = raw([{ role: 'space', ref: 1, card: { kind: 'news', mark: '응원봉' }, say: '첫 전시라고 합니다.', shots: [shot(4)] }, { role: 'space', card: { kind: 'why' }, say: '어떤 브랜드일까요?', shots: [shot(5)] }])
  const live = fillPlan(p, r, '', '2026-12-20'), kinds = (x: { plan: Record<string, unknown> }) => (x.plan.blocks as { card?: { kind: string } | null }[]).map(b => b.card?.kind).filter(Boolean)
  assert.deepEqual([live.why, live.plan.ended, kinds(live)], ['', null, ['when', 'news']])
  const over = fillPlan(p, r, '', '2026-12-28')
  assert.match(over.why, /끝난 팝업/)
  assert.deepEqual([over.plan.ended, kinds(over)], ['2026-12-27', ['news']])
  assert.match(researchText(r, '2026-12-28'), /이미 끝남/)
  assert.match(researchText(r, '2026-12-01'), /아직 안 열림/)
  assert.deepEqual(kinds(fillPlan(p, { ...r, articles: [{ ...r.articles[0], news: false }] }, '', '2026-12-20')), ['when'])
})

test('컷 다시 확인: 아이템은 보이는 때로, 배경은 방문객 얼굴이 없는 때로, 커버 사진은 가릴지 정한다', () => {
  const clips = Array.from({ length: 8 }, () => ({ duration: 12 })), item = (label: string, clip: number) => ({ role: 'space', label, about: '', say: `${label}입니다.`, shots: [shot(clip)] })
  const plan = cleanTwo(raw([item('장미 비니', 7), item('하트 모자', 8)]), clips)!, views = shotViews(plan, clips) as { block?: number; cover?: number; clip: number; item: boolean; name: string }[]
  assert.equal(views.filter(v => v.cover != null).length, 4)
  assert.deepEqual(views.filter(v => v.item).map(v => v.clip), [7, 8, 5])
  assert.ok(!views.some(v => v.block != null && v.clip === 4), '달력 카드 뒤는 보지 않는다')
  const n = (clip: number) => views.findIndex(v => v.block != null && v.clip === clip)
  const spans = parseSpans(JSON.stringify({ spans: [{ view: 0, from: 0, to: 1, people: true }, { view: n(7), from: 3, to: 4.2 }, { view: n(5), from: 0.4, to: 2, people: true }, { view: n(3), from: 5, to: 8 }, { view: n(6), from: 0, to: 8, people: true }, { view: 99, from: 1, to: 2 }] }), views.length)!
  plan.blocks[0].shots[0].people = true // 사람이 보인다고 한 컷: 옮기지 않으면 그대로 가린다
  spans.push({ view: n(1), from: 0, to: 6, people: false })
  assert.deepEqual(setSpans(plan, views, spans, clips), ['하트 모자'])
  const of = (clip: number) => { const s = plan.blocks.flatMap((b: { shots: { clip: number; start: number; seconds: number; people: boolean }[] }) => b.shots).find((s: { clip: number }) => s.clip === clip); return [s.start, s.seconds, s.people] }
  assert.deepEqual([of(7), of(5), of(3), of(6), of(1)], [[2.45, 2.4, false], [0.05, 2.4, true], [5, 2, false], [1, 2, true], [1, 2, true]])
  assert.deepEqual([plan.cover.photo.people, plan.cover_photos[1].people], [true, false])
})

test('이름표 글은 중간에서 끊지 않고, 기사 제목 뒤의 사이트 이름은 뺀다', () => {
  assert.equal(headline("'신인감독' 팝업 스토어 12월 오픈…22일부터 사전 예약 : 네이트 연예"), "'신인감독' 팝업 스토어 12월 오픈… 22일부터 사전 예약")
  const j = JSON.parse(answer()), make = (hours: string, book: string) => checkResearch(JSON.stringify({ ...j, popup: { ...j.popup, hours, book } }), found, spaces, '')!.popup
  assert.deepEqual([make('월~목 10:30~19:30, 금~일 10:30~20:00', '네이버 예약 (예약 없이 현장 입장 가능)').hours, make('매일 12:00~20:00 (입장 마감 19:30)', '네이버 예약 (예약 없이 현장 입장 가능)').hours, make('', '네이버 예약 (예약 없이 현장 입장 가능)').book], ['', '매일 12:00~20:00', '네이버 예약'])
})

test('같은 파일의 이웃 아이템: 짧게 보이는 물건은 옆 물건 앞까지만 넓힌다 · 소수점은 소리 나는 대로', () => {
  const clips = Array.from({ length: 8 }, () => ({ duration: 12 })), item = (label: string, start: number) => ({ role: 'space', label, about: '', say: `${label}입니다.`, asked: true, shots: [{ ...shot(7), start }] })
  const plan = cleanTwo(raw([item('세 번째', 5), item('네 번째', 7)]), clips)!, views = shotViews(plan, clips) as { name: string }[], at = (l: string) => views.findIndex(v => v.name.includes(l))
  setSpans(plan, views, [{ view: at('세 번째'), from: 5.6, to: 6.4 }, { view: at('네 번째'), from: 7.1, to: 7.9 }, { view: at('비디오 월'), from: 1, to: 6 }], clips)
  const w = (l: string) => { const s = plan.blocks.find((b: { label: string }) => b.label === l).shots[0]; return [s.start, Number((s.start + s.seconds).toFixed(2))] }
  assert.ok(w('세 번째')[1] <= 7 && w('네 번째')[0] >= w('세 번째')[1] + 0.39, JSON.stringify([w('세 번째'), w('네 번째')]))
  assert.ok(w('세 번째')[1] - w('세 번째')[0] >= 1.6)
  assert.equal(readAloud('높이 4m에 폭은 17.5m'), '높이 사 미터에 폭은 십칠 점 오 미터')
})

test('방문객 얼굴 다시 확인: 실제 사람이 있을 때만 가리고, 포스터 · 꽃처럼 사람이 아닌 자리는 가리지 않게 적는다', () => {
  const clips = Array.from({ length: 8 }, (_, i) => ({ file: `${i + 1}.mov`, duration: 12 })), plan = cleanTwo(raw([]), clips)!, person = [1, 100, 100, 200, 220], poster = [1, 700, 100, 800, 220], beside = [1, 230, 100, 330, 220]
  const list = faceShots(plan, clips) as { seconds: number; settle: (spots: number[][][], real: number[]) => boolean }[], cuts = list.filter(s => s.seconds > 1), photo = list.find(s => s.seconds <= 1)!, shot = plan.blocks[0].shots[0]
  shot.people = false
  assert.equal(cuts[0].settle([[poster]], []), false)
  assert.deepEqual([shot.people, shot.clear], [false, undefined])
  assert.equal(cuts[0].settle([[person], [poster], [beside]], [1]), true)
  assert.deepEqual([shot.people, shot.clear], [true, [poster]], '사람 바로 옆은 그대로 가린다')
  assert.equal(cuts[0].settle([[poster]], []), false)
  photo.settle([[person]], [1])
  assert.ok(plan.covers.filter((c: { photo: { clip: number; start: number } }) => c.photo.clip === plan.cover_photos[0].clip && c.photo.start === plan.cover_photos[0].start).every((c: { photo: { people: boolean } }) => c.photo.people))
  assert.deepEqual(tidy({ ...plan, clips: clips.map(c => c.file) }, clips).blocks[0].shots[0].clear, [poster])
  assert.deepEqual(parseSpans('{"spans":[{"view":0,"from":0,"to":0,"people":true,"real":[2,"3",11]}]}', 1)![0].real, [2, 3])
})

test('스치듯 보이는 아이템은 다른 아이템이 둘 넘게 남을 때만 빼고, 요청한 것은 둔다', () => {
  const clips = Array.from({ length: 8 }, () => ({ duration: 12 })), item = (label: string, clip: number, asked = false) => ({ role: 'space', label, about: '', say: `${label}입니다.`, asked, shots: [shot(clip)] })
  const gone = (asked: boolean) => { const plan = cleanTwo(raw([item('장미 비니', 7), item('하트 모자', 8, asked)]), clips)!, views = shotViews(plan, clips) as { item: boolean; clip: number }[]; return setSpans(plan, views, views.flatMap((v, i) => (v.item ? [{ view: i, from: 2, to: v.clip === 8 ? 2.8 : 5, people: false }] : [])), clips) }
  assert.deepEqual([gone(false), gone(true)], [['하트 모자'], []])
})

test('요청한 아이템은 남기고 왜 장면을 먼저 뺀다 · 예약 앱 이름은 카드에 쓰지 않는다 · 영어 기사 제목은 카드로 쓰지 않는다', () => {
  const clips = Array.from({ length: 10 }, () => ({ duration: 12 })), long = '가나다라마바사아자차카타파하'.repeat(6)
  const item = (label: string, clip: number) => ({ role: 'space', label, asked: true, say: `${label} ${long}`, shots: [shot(clip)] })
  const why = { role: 'space', card: { kind: 'why' }, say: `왜 ${long}`, shots: [shot(7)] }
  const plan = cleanTwo(raw([why, item('하나', 8), item('둘', 9), item('셋', 10)]), clips)!
  assert.ok(!plan.blocks.some((b: { card?: { kind: string } }) => b.card?.kind === 'why'))
  assert.ok(plan.blocks.filter((b: { asked?: boolean }) => b.asked).length >= 2)
  const j = JSON.parse(answer()), r = checkResearch(JSON.stringify({ ...j, popup: { ...j.popup, book: '위버스 스팟' } }), found, spaces, '')!
  const card = (fillPlan({ blocks: [{ role: 'space', say: '예약이 필요합니다', card: { kind: 'when' } }] }, r, '').plan.blocks as { card: { book: string } }[])[0].card
  assert.equal(card.book, '예약 필요')
  const en = 'HYBE light stick exhibition opens in Seoul', url = found[0].url
  assert.equal(checkResearch(JSON.stringify({ ...j, articles: [{ ...j.articles[0], title: en, url, news: true }] }), [{ ...found[0], title: en }], spaces, '')!.articles[0].news, false)
})

test('아이템 장면은 물건이 보이는 때를 벗어나지 않게 0.5배까지 늦추고, 배경 장면은 0.6배까지만 늦춘다', async () => {
  const { cutsOf } = await import('../src/lib/studio/reelEdit.ts')
  const plan = { form: 'two', proxy: { clips: [{ seconds: 12 }] } } as never, cut = (label: string) => cutsOf(plan, { role: 'space', label, say: '', shots: [{ clip: 1, start: 4, seconds: 3 }] } as never, [180], 0, 0)[0]
  const item = cut('클로버'), end = item.start + 180 / 30 * item.speed
  assert.equal(item.speed, 0.5)
  assert.ok(item.start >= 3.95 && end <= 7.05, `${item.start}~${end}`)
  assert.equal(cut('').speed, 1)
})

test('배경 장면에는 멘트를 함께 보여 말하는 것이 보이는 때를 고르게 한다', () => {
  const clips = Array.from({ length: 8 }, () => ({ duration: 12 })), plan = cleanTwo(raw([]), clips)!, views = shotViews(plan, clips) as { name: string }[], close = plan.blocks.at(-1)
  assert.ok(views.some(v => v.name === `배경: ${close.say}`.slice(0, 118)))
})

test('짧은 촬영본: 멘트를 못 채우는 장면에 배경 컷을 잇고, 뺀 아이템의 사진으로 만든 커버는 뺀다', () => {
  const lens = [8, 8, 2.2, 8, 8, 8, 8, 8], clips = lens.map(duration => ({ duration })), long = say(42)
  const plan = cleanTwo(raw([{ role: 'space', label: '하트 모자', about: '', say: say(38), asked: true, shots: [shot(7)] }]), clips)!
  plan.blocks[1].say = long
  const before = plan.blocks.map((b: { shots: unknown[] }) => b.shots.length)
  fillShort(plan, clips)
  const added = plan.blocks.map((b: { shots: unknown[] }, i: number) => b.shots.length - before[i])
  assert.deepEqual(added, [0, 1, 1, 0, 0, 0])
  const at = (i: number) => plan.blocks[i].shots.map((s: { clip: number }) => s.clip)
  assert.ok(at(1).every((c: number) => c === 3 || [1, 6].includes(c)) && new Set(at(1)).size === 2, '이미 확인한 배경 컷만')
  assert.equal(at(2)[1], 7, '물건은 특징을 말하는 뒤쪽에')

  const again = cleanTwo({ ...raw([{ role: 'space', label: '검은 가방', about: '', say: '검은 가방입니다.', shots: [shot(7)] }]), cover: { ...cover(), photos: [1, 7, 3, 4].map(c => ({ clip: c, start: 1, people: false })) } }, clips)!
  const views = shotViews(again, clips) as { item: boolean; clip: number }[]
  assert.ok(again.covers.some((c: { style: string }) => c.style === 'lens'))
  assert.deepEqual(setSpans(again, views, views.flatMap((v, i) => (v.item && v.clip === 5 ? [{ view: i, from: 0, to: 6, people: false }] : [])), clips), ['검은 가방'])
  assert.deepEqual(again.covers.map((c: { style: string }) => c.style), ['item', 'ask', 'number', 'grid', 'band'], '가방만 찍힌 돋보기만 빠진다')
})

test('원리 · 순서는 단계 그림으로: 모르는 그림은 숫자로, 빠지면 한 번 다시 쓰게 한다', () => {
  const say = '순서는 이렇습니다. 선물 카드를 받고, 향을 맡은 다음 편지를 쓰는 겁니다.'
  const steps = [{ label: '선물 카드', icon: 'card' }, { label: '향 맡기', icon: '없는것' }, { label: '편지 쓰기', icon: 'letter' }]
  assert.deepEqual(cleanCard({ kind: 'steps', steps }), { kind: 'steps', steps: [{ label: '선물 카드', icon: 'card' }, { label: '향 맡기' }, { label: '편지 쓰기', icon: 'letter' }] })
  assert.equal(cleanCard({ kind: 'steps', steps: steps.slice(0, 1) }), undefined)
  const block = (card: unknown) => fillPlan({ blocks: [{ role: 'space', say, card }] }, null, '').plan
  assert.match(stepless(block(null)), /단계 그림/)
  assert.equal(stepless(block({ kind: 'steps', steps })), '')
  assert.match(stepless(block({ kind: 'steps', steps: [{ label: '37도 물' }, { label: '향' }] })), /단계 그림/, '자료에 없는 숫자가 든 그림은 뺀다')
  const plan = { ...cleanTwo(raw(), clips)!, clips: clips.map(c => c.name) } as unknown as ReelPlan
  assert.match(planProblem({ ...plan, blocks: plan.blocks.map((b, i) => (i === 2 ? { ...b, card: { kind: 'steps' as const, steps: [{ label: '' }, { label: 'ㄱ' }] } } : b)) })!.text, /단계마다/)
})

test('방문객 얼굴은 모든 화면에서 찾고, 놓친 얼굴은 움직인 만큼 옮겨 가린다', () => {
  const shots = readFileSync(new URL('../tools/video-worker/reel/shots.py', import.meta.url), 'utf8')
  assert.match(shots, /faces\.film\(steady\(\)/)
  assert.doesNotMatch(shots, /i % 2 == 0/)
  assert.match(shots, /self\.follow\(self\.before, gray, b\)/)
})

test('왓츠 커버 문구: 확인된 숫자는 두고, 자료에 없는 숫자가 들면 문구만 비운다', () => {
  const lines = (l: string) => { const got = fillPlan({ blocks: [], cover: { item: { name: '하이브', lines: [l] } } }, null, '응원봉 1,200개 · 일반 입장 무료').plan.cover as { item: { name: string; lines: string[] } }; return [got.item.name, ...got.item.lines] }
  assert.deepEqual(lines('용산에 응원봉 1,200개'), ['하이브', '용산에 응원봉 1,200개'])
  assert.deepEqual(lines('용산에 응원봉 9,999개'), ['하이브'])
  const plan = cleanTwo({ ...raw(), cover: { ...cover(), item: { name: '시험 팝업', lines: [] } } }, clips)!
  assert.deepEqual([plan.covers[0].style, plan.covers[0].name, plan.covers[0].lines], ['item', '시험 팝업', []], '문구가 없어도 What\'s 커버는 남는다')
})

test('첫 3초 규칙: 켰을 때만 지시가 바뀌고, 그 지시서에만 표시가 붙는다', () => {
  for (const [a] of HOOK_SWAPS) assert.equal(REEL_SYSTEM.split(a).length, 2, a.slice(0, 40))
  assert.equal(reelSystem(false), REEL_SYSTEM)
  for (const [a, b] of HOOK_SWAPS) assert.ok(!reelSystem(true).includes(a) && reelSystem(true).includes(b))
  const off = cleanTwo(raw(), clips)!, on = cleanTwo({ ...raw(), hook: 1 }, clips)!
  assert.ok(!('hook' in off)); assert.equal(off.blocks[0].shots[0].seconds, 2)
  assert.equal(on.hook, 1); assert.equal(on.blocks[0].shots[0].seconds, 2.5)
  assert.equal(tidy(on, clips)!.hook, 1, '화면에서 고쳐도 표시가 남음')
  assert.equal(toRender(on, clips, []).hook, 1); assert.equal(toRender(off, clips, []).hook, undefined)
})

test('첫 3초 규칙: 답을 미루는 첫 멘트는 다시 쓰게 하고, 자료에 없는 무료 · 대기는 약속하지 않는다', () => {
  const open = (say: string) => weakOpen({ blocks: [{ role: 'open', say }] })
  assert.match(open('여의도 한복판에 뉴욕이 나타났습니다. 이 안에는 뭐가 있을까요?'), /답을 미루는/)
  assert.match(open('응원봉으로 화면을 만들 수 있을까요?'), /첫 답이 없/)
  assert.equal(open('여의도 크리스마스, 예약 못 하셨나요? 현장에서 QR 코드로 대기하면 됩니다.'), '')
  const p = raw(); p.blocks[0].say = '성수 팝업, 입장이 무료입니다. 그냥 들어가면 됩니다.'
  assert.match(fillPlan(p, null, '성수 팝업').why, /무료/)
  assert.equal(fillPlan(p, null, '성수 팝업 입장 무료').why, '')
})
test('성과를 보고 반영한 제작 규칙은 사실 규칙보다 뒤로, 없으면 아무 말도 덧붙이지 않음', () => {
  assert.equal(learnedText([]), '')
  const t = learnedText(['첫 화면에\n제품을 크게', 'x'.repeat(300)])
  assert.match(t, /어긋나지 않는 만큼/); assert.match(t, /- 첫 화면에 제품을 크게\n/); assert.ok(t.length < 400)
})

test("위쪽 제목은 장면마다 다르게 (2026-12-25 대표 '고정하지말고 카피문구를 다양하게'): 확인 안 된 말이 들면 그 장면만 첫 제목으로", () => {
  const p = raw(), set = (n: number, top: string[]) => Object.assign(p.blocks[n], { top })
  set(0, ['무시', '됨']); set(1, ['용산에 가면', '볼 수 있다']); set(2, ['지금 가면', '입장 무료']); set(3, ['벽 하나가', '9999개?'])
  const got = cleanTwo(fillPlan(p, null, '용산 응원봉 1,200여 개, 17.5m 화면, 12월 27일까지').plan, clips)!
  assert.deepEqual(got.blocks.filter((b: { top?: string[] }) => b.top).map((b: { top?: string[] }) => b.top), [['용산에 가면', '볼 수 있다']])
  assert.deepEqual(tidy(got, clips)!.blocks[1].top, ['용산에 가면', '볼 수 있다'])
  assert.equal(got.bar, 'light'); assert.equal(toRender(got, clips, []).bar, 'light')
  const plan = got as unknown as ReelPlan
  assert.deepEqual(topOf(plan, plan.blocks[2]), [plan.title, plan.place])
  const next = setTop(plan, 2, 1, '새 문구')
  assert.deepEqual([next.blocks[2].top, next.place], [[plan.title, '새 문구'], plan.place])
  assert.equal(setTop(setTop(next, 2, 0, ''), 2, 1, '').blocks[2].top, undefined)
  assert.equal(setTop(plan, 0, 0, '첫 제목').title, '첫 제목')
})

test("시리즈 릴스 (2026-12-26 대표 '전체 확정'): 단계는 한 장면에 하나씩, 서는 자리는 그 컷에만, 커버는 확정한 모양 하나", () => {
  const step = (from: number, label: string) => ({ kind: 'steps', from, steps: [{ label }] })
  const given = { title: '줄 서지 않고', place: '들어가는 법', cover: { photos: cover().photos, series: { name: '줄 서지 않기', lines: ['시험 팝업', '용산', '12.27까지'], tags: ['기계 찾기', '번호 넣기', '돌아오기'] } }, blocks: [
    { role: 'open', say: '줄 서지 않고 들어가는 방법입니다.', shots: [shot(1)] }, { role: 'brand', card: step(1, '기계 찾기'), say: '입구에서 기계를 찾습니다.', shots: [shot(2)] },
    { role: 'space', card: step(2, '번호 넣기'), say: '번호를 넣습니다.', shots: [shot(3)] }, { role: 'space', card: step(3, '돌아오기'), here: { x: 0.5, y: 0.6 }, say: '알림이 오면 돌아옵니다.', shots: [shot(4), shot(5)] }, { role: 'close', say: '이번 주말에 해 보세요.', shots: [shot(6)] }] }
  // 서버: 질문 릴스에서는 같은 그림을 한 번만, 시리즈에서는 단계마다
  const kinds = (series: 'tips' | null) => (fillPlan(structuredClone(given), null, '시험 12월 27일 12.27', '', series).plan.blocks as { card?: unknown }[]).filter(b => b.card).length
  assert.deepEqual([kinds(null), kinds('tips')], [1, 3])
  const bad = fillPlan({ ...structuredClone(given), cover: { series: { ...given.cover.series, lines: ['시험 팝업', '무료 입장', '98명'] } } }, null, '시험', '', 'tips').plan.cover as { series: { lines: string[] } }
  assert.deepEqual(bad.series.lines, ['시험 팝업'], '확인되지 않은 약속과 숫자는 커버에서도 뺀다')

  const tips = cleanTwo(given, clips, 'tips')!
  assert.deepEqual([tips.series, tips.blocks.map((b: { card?: { from?: number; steps: unknown[] } }) => b.card && [b.card.from ?? 1, b.card.steps.length])], ['tips', [undefined, [1, 1], [2, 1], [3, 1], undefined]])
  assert.deepEqual([tips.covers.length, tips.cover.style, tips.cover.tags, tips.cover.lines], [1, 'tips', given.cover.series.tags, given.cover.series.lines])
  assert.equal(tips.blocks[3].here, undefined, '서는 자리는 SPOT 에만')
  assert.equal(cleanTwo({ ...given, cover: cover() }, clips, 'tips'), null, '커버 문구가 없으면 다시 묻는다')
  assert.equal('series' in cleanTwo(raw(), clips, '없는 것')!, false)

  const spot = cleanTwo({ ...given, cover: { ...given.cover, series: { ...given.cover.series, here: { x: 0.25, y: 0.625 } } } }, clips, 'spot')!
  assert.deepEqual([spot.blocks[3].here, spot.blocks[3].shots.length, spot.cover.here, spot.cover.tags], [{ x: 540, y: 1152, k: 1 }, 1, { x: 270, y: 1200, k: 1 }, ['기계 찾기']])
  // 고친 뒤에도 남고, 그리는 프로그램까지 간다
  spot.blocks[2].here = { k: 1.2, frame: true }
  const back = tidy(spot, clips)!, sent = toRender(back, clips, null), art = toCover(back, clips)
  assert.deepEqual([sent.series, sent.blocks[2].here, sent.blocks[3].here], ['spot', { k: 1.2, frame: true }, { x: 540, y: 1152, k: 1 }])
  assert.deepEqual([art.style, art.photo, art.here], ['spot', { clip: '/a/1.mov', at: 1 }, { x: 270, y: 1200, k: 1 }])
  assert.equal(planProblem({ ...back, clips: [] } as unknown as ReelPlan), null)
  assert.equal(seriesText(null), '')
  for (const s of ['curation', 'route', 'tips', 'spot'] as const) assert.match(seriesText(s), new RegExp(s.toUpperCase()))
})

test("CURATION 은 모두 같은 구성 (2026-12-27 대표 '구성은 항상 동일하게 만들어야해'): 일곱 장면 · 기간 달력은 여섯째에 · 커버로 시작", () => {
  const space = (n: number, more = {}) => ({ role: 'space', say: `볼 것 ${'가나다라마바'[n]} 입니다.`, shots: [shot(3 + n)], ...more })
  const given = (n: number, more: Record<number, object> = {}) => ({ title: '시험 팝업', place: '성수', cover: { photos: cover().photos, series: { name: '시험', lines: ['고른 까닭', '성수'] } }, blocks: [
    { role: 'open', say: '성수에서 고른 팝업입니다.', shots: [shot(1)] }, { role: 'brand', say: '입구는 여기입니다.', shots: [shot(2)] }, ...Array.from({ length: n }, (_, i) => space(i, more[i])), { role: 'close', say: '무엇부터 보실래요?', shots: [shot(10)] }] })
  const roles = (p: { blocks: { role: string }[] }) => p.blocks.map(b => b.role), SEVEN = ['open', 'brand', 'space', 'space', 'space', 'space', 'close']
  // 넘치면 가는 정보(마지막)는 두고 볼 것을 줄이고, 모자라면 다시 묻는다
  const many = cleanTwo(given(6), clips, 'curation')!
  assert.deepEqual(roles(many), SEVEN)
  assert.deepEqual(many.blocks.slice(2, 6).map((b: { say: string }) => b.say[4]), ['가', '나', '다', '바'])
  assert.deepEqual(roles(cleanTwo(given(4), clips, 'curation')!), SEVEN)
  assert.equal(cleanTwo(given(3), clips, 'curation'), null)
  assert.equal(cleanTwo(given(3), clips, 'spot')!.blocks.length, 6, '다른 시리즈는 그대로')
  assert.deepEqual([misshapen(given(4), 'curation'), misshapen(given(6), 'curation'), misshapen(given(1), null)], ['', '', ''])
  assert.match(misshapen(given(3), 'curation'), /space 4개/); assert.match(misshapen(given(1), 'tips'), /space 2개/)
  // 확인된 기간은 AI 가 빠뜨려도 여섯째 장면에 달력으로. 다른 그림은 넣지 않는다
  const steps = { card: { kind: 'steps', steps: [{ label: '하나' }, { label: '둘' }] } }, r = { popup: { open: '2026-12-18', until: '2026-12-31', hours: '', book: '', brand: '', name: '' }, venue: { name: '', area: '', address: '' }, partner: null, articles: [] } as unknown as Research
  const cards = (res: Research | null, today: string, more = {}) => (cleanTwo(fillPlan(given(4, more), res, '시험 성수', today, 'curation').plan, clips, 'curation')!.blocks as { card?: { kind: string } }[]).map(b => b.card?.kind ?? '')
  assert.deepEqual(cards(r, '2026-12-27', { 1: steps }), ['', '', '', '', '', 'when', ''])
  assert.deepEqual(cards(r, '2026-12-27', { 3: { card: { kind: 'when' } } }), ['', '', '', '', '', 'when', ''])
  assert.deepEqual(cards(null, '2026-12-27', { 1: steps }), Array(7).fill(''))
  assert.deepEqual(cards(r, '2027-01-02', { 3: { card: { kind: 'when' } } }), Array(7).fill(''), '끝난 팝업은 달력만 빼고 장면은 둔다')
  // 장면과 질문, 인트로(로고 40프레임), 본문, 아웃트로(노란 화면 30프레임): 모든 시리즈가 질문 릴스와 같다 (2026-12-27 대표 '하이브와 같이 인트로와 아웃트로가 필요해 꼭 넣어')
  const whole = cleanTwo(fillPlan(given(4), r, '시험 성수', '2026-12-27', 'curation').plan, clips, 'curation')!, ends = (series?: string) => { const t = timelineTwo({ ...whole, series } as never), [open] = t.blocks, last = t.blocks[t.blocks.length - 1]; return [open.end - open.stop!, open.ask != null && open.ask < open.stop!, t.total - last.end, t.sounds.filter(([, k]) => k === 'chime' || k === 'finish').length] }
  // 2027-01-02 대표가 '로고를 장면 위에 작게'를 고름: 새 릴스는 로고만 나오는 화면이 없고, 그 표시(corner)가 없는 예전 릴스는 그대로
  for (const series of ['curation', 'route', 'tips', 'spot', undefined]) assert.deepEqual(ends(series), [0, true, 30, 1])
  assert.equal(toRender(whole as never, clips as never, []).corner, 1)
  delete (whole as { corner?: number }).corner
  for (const series of ['curation', 'route', 'tips', 'spot', undefined]) assert.deepEqual(ends(series), [40, true, 30, 2])
  // 달력은 쉬는 요일을 여는 날로 칠하지 않는다 (월=0)
  const rest = (s?: string) => [...shut(s)].sort()
  assert.deepEqual([rest('화~일 11:00~19:00'), rest('매일 10:30~22:00'), rest('평일 11:00~20:00'), rest(), rest('11:00~19:00, 월 휴관'), rest('금~월 12:00~18:00'), rest('월~목 10:30~19:30')], [[0], [], [], [], [0], [], []])
})

test("ROUTE 릴스 (2026-12-26 대표 '릴스 두 편'): 걷는 순서의 폴더를 고르게 읽고, 번호와 이름이 장면마다 나옴", () => {
  const roots = ['#W/팝업 아이템'], at = (n: string) => `#W/팝업 아이템/1월/20270108_성수/${n}/영상`, job = { source_folder: at('맛집 예시'), look: { series: 'route', folders: ['가', '나', '맛집 예시', '다'].map(at) } }
  assert.deepEqual(jobFolders(job, roots), job.look.folders)
  assert.deepEqual(jobFolders({ ...job, look: { series: 'curation', folders: job.look.folders } }, roots), [job.source_folder], '다른 시리즈는 폴더 하나')
  for (const bad of ['#다른곳/영상', '#W/팝업 아이템/../비밀']) assert.equal(jobFolders({ ...job, look: { ...job.look, folders: [bad] } }, roots), null)
  const picked = spreadEach([Array.from({ length: 30 }, (_, i) => `a${i}`), ['b0', 'b1'], Array.from({ length: 30 }, (_, i) => `c${i}`)])
  assert.ok(picked.length <= 40 && picked.includes('b1') && picked.filter((x: string) => x[0] === 'c').length === 13)
  assert.equal(clipTag(3, at('맛집 예시'), 'C01.MOV'), '3번 맛집 예시 · C01.MOV')

  const stops = ['길고 긴 예시 브랜드 팝업', '예시 향수', '맛집', '예시 문구'], block = (role: string, n: number) => ({ role, card: { kind: 'steps', from: n, steps: [{ label: stops[n - 1] }] }, say: `${n}번째로 간 곳입니다.`, shots: [shot(n)] })
  const plan = cleanTwo({ title: '성수 한 바퀴', place: '걷고 먹고', cover: { photos: cover().photos, series: { name: '성수 한 바퀴', lines: ['팝업 세 곳과 맛집 한 곳', '1.18까지', ''], tags: stops } }, blocks: [{ role: 'open', say: '성수를 걷고 왔어요.', shots: [shot(5)] }, block('brand', 1), block('space', 2), block('space', 3), block('space', 4), { role: 'close', say: '어디부터 가 볼까요?', shots: [shot(6)] }] }, clips, 'route')!
  assert.deepEqual([plan.cover.style, plan.cover.tags], ['route', ['길고 긴 예시 브랜드', '예시 향수', '맛집', '예시 문구']])
  assert.deepEqual(plan.blocks.filter((b: { card?: unknown }) => b.card).map((b: { card: { from?: number; steps: { label: string }[] } }) => [b.card.from ?? 1, b.card.steps[0].label]), stops.map((s, i) => [i + 1, s]))
  plan.blocks.forEach((b: { source?: string }) => { b.source = PAID })
  const back = tidy(plan, clips)!, post = draftPost(back as never, '')
  assert.ok(toRender(back, clips, null).blocks.every((b: { source?: string }) => b.source === PAID), '음식을 제공받았다는 표시가 고친 뒤에도 남음')
  assert.ok(post.caption.startsWith(PAID)); assert.match(post.caption, /3\. 맛집/)
  assert.equal(planProblem({ ...back, clips: [] } as unknown as ReelPlan), null)
})
