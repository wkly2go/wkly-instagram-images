import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { factsOf, GUIDE, popupTitle, isGuide, MANUAL_HINT, manualAgain, manualCount, manualLines, manualPlan, manualProblem, manualScenes, sayRoom, type ManualSeries } from '../supabase/functions/video-worker/manual.ts'
import { dated, misshapen } from '../supabase/functions/video-worker/reel.ts'
import { cleanTwo, syllables, TWO_LIMIT } from '../tools/video-worker/reel-plan.mjs'
import { facesOpen } from '../src/lib/reelPublish.ts'
import { failHelp, lastMade, scriptOf, scriptProblem, videoInputProblem, videoMadeLine, type VideoEditJob, type VideoPlan } from '../src/lib/videoEdits.ts'
import { popupName, samePopup, type Popup } from '../src/lib/studio/autoMake.ts'
import { openPlan, planProblem, setBlock, setSay } from '../src/lib/studio/reelEdit.ts'
import { reelBody, withReel } from '../src/lib/studio/templates.ts'

const ALL: ManualSeries[] = ['curation', 'tips', 'spot'], SIZE = { curation: 7, tips: 5, spot: 5 }
const job = (series: string, instructions: string | null = null, target_seconds = 30, title = '성수 시험 팝업 둘러보기') => ({ title, instructions, target_seconds, look: { series, manual: true } })
const clipsOf = (ds: number[]) => ds.map((duration, i) => ({ name: `${i + 1}.mov`, duration }))
interface Block { role: string; say: string; read: string; card?: { steps: { label: string }[]; from?: number }; shots: { clip: number; start: number; seconds: number; people: boolean; clear?: unknown }[] }
interface Clean { title: string; place: string; note: string; voice: boolean; cover: { name: string; lines: string[] }; cover_photos: { people: boolean }[]; blocks: Block[] }
/** 맥의 처리기가 부르는 그대로 */
const clean = (series: string, ds: number[], instructions: string | null = null, title?: string, sec?: number) => {
  const made = manualPlan(job(series, instructions, sec, title), ds)
  assert.ok('plan' in made, JSON.stringify(made))
  const plan = cleanTwo(JSON.parse(JSON.stringify(made.plan)), clipsOf(ds), series) as Clean | null
  assert.ok(plan, `${series} ${ds.length}개`)
  return { raw: made.plan as never, plan }
}

test('시작 지시서: 촬영 영상이 몇 개든 장면 수와 차례가 맞고, 설치된 처리기의 검사를 그대로 지난다', () => {
  for (const s of ALL) for (const ds of [[20], [4, 4, 4], [1.2, 1.5, 30], ...[5, 7, 9, 14, 40].map(n => Array.from({ length: n }, (_, i) => 1.4 + (i * 7 % 11)))]) for (const sec of [20, 30, 45, 60]) {
    const { raw, plan } = clean(s, ds, null, undefined, sec)
    assert.equal(misshapen(raw, s), '', `${s} ${ds.length}`)
    assert.equal(plan.blocks.length, SIZE[s])
    // 자료가 없으면 사실이 들지 않은 닫는 말만 채워져 있다
    assert.ok(plan.blocks.every((b, i) => isGuide(b.say) === (i < plan.blocks.length - 1) && b.shots.length >= 1))
    assert.ok(plan.blocks.reduce((a, b) => a + syllables(b.say), 0) <= TWO_LIMIT)
    // 넣은 컷이 처리기에서 빠지지 않고, 촬영 영상 안에서만 고른다
    assert.deepEqual(plan.blocks.map(b => b.shots.length), (raw as { blocks: Block[] }).blocks.map(b => b.shots.length), `${s} ${ds}`)
    for (const x of plan.blocks.flatMap(b => b.shots)) assert.ok(x.start >= 0 && x.start + x.seconds <= ds[x.clip - 1] + 0.01, JSON.stringify(x))
    // 방문객 얼굴: 모든 컷과 커버에서 찾아 가리고, 가리지 않을 자리는 하나도 정하지 않는다
    assert.ok([...plan.blocks.flatMap(b => b.shots), ...plan.cover_photos].every(x => x.people === true && !('clear' in x && x.clear)))
    if (ds.length >= SIZE[s]) assert.equal(new Set(plan.blocks.map(b => b.shots[0].clip)).size, SIZE[s], '영상이 넉넉하면 장면마다 다른 영상')
    assert.match(plan.note, /직접 쓴 멘트입니다. 기간과 장소를/)
  }
})

test('촬영 영상이 모자라거나 시리즈가 맞지 않으면 까닭을 말한다', () => {
  assert.match((manualPlan(job('curation'), [0.6, 0.7]) as { reason: string }).reason, /촬영 영상이 모자랍니다/)
  assert.match((manualPlan(job('curation'), [3]) as { reason: string }).reason, /모자랍니다/)
  assert.match((manualPlan(job('route'), [9, 9]) as { reason: string }).reason, /걷는 순서를 읽지 못했습니다/)
})

test('제목은 두 줄과 커버로 나뉘고 낱말 중간에서 끊기지 않는다', () => {
  const { plan } = clean('curation', [9, 9, 9], null, '성수동에서 겨울 동안 열리는 아주 긴 이름의 시험 브랜드 팝업스토어')
  assert.ok(plan.title.length <= 18 && plan.place.length <= 18 && plan.cover.name.length <= 14)
  assert.ok('성수동에서 겨울 동안 열리는 아주 긴 이름의 시험 브랜드 팝업스토어 '.includes(`${plan.cover.name} `))
  assert.equal(clean('tips', [9, 9, 9], null, '팝업').plan.place, '바로 따라 하는 법')
  assert.ok(clean('spot', [9, 9, 9], null, '가'.repeat(120)).plan.title.length === 18)
})

test('장면 수와 같은 줄로 적으면 그 줄이 멘트가 된다', () => {
  const says = ['성수에서 딱 하나만 본다면 어디로 갈까요?', '1층 입구부터 노란 시험 브랜드 팝업이에요.', '벽 한 면이 전부 화면이에요.', '가운데 단상을 한 바퀴 도세요.', '3.5미터 높이의 조형물도 있어요.', '성수동, 12월 31일까지예요.', '여러분은 어디가 제일 궁금해요?']
  const typed = says.map((s, i) => `${i + 1}. ${s}`).join('\n\n')
  assert.deepEqual(manualLines(typed, 'curation'), says)
  assert.deepEqual(manualLines(says.join('\n'), 'curation'), says, '3.5 처럼 숫자로 시작하는 멘트는 그대로')
  assert.deepEqual(clean('curation', [9, 9, 9, 9], typed).plan.blocks.map(b => b.say), says)
  assert.equal(manualLines(says.slice(1).join('\n'), 'curation'), null)
  assert.ok(clean('curation', [9, 9, 9, 9], '12월 31일까지, 성수동').plan.blocks.slice(0, 6).every(b => isGuide(b.say)))
  // 너무 길면 잘라 읽지 않고 요청할 때 알린다
  assert.match(manualProblem([...says.slice(1), '가'.repeat(91)].join('\n'), 'curation')!, /7번째 줄이 90자/)
  assert.match(manualProblem(Array(7).fill('가'.repeat(60)).join('\n'), 'curation')!, /모두 420자/)
  const input = { title: '시험', source_folder: 'a', template: 'cuts' as const, instructions: Array(5).fill('가'.repeat(80)).join('\n'), target_seconds: 20, review_script: true }
  assert.match(videoInputProblem({ ...input, look: { series: 'tips', manual: true } })!, /340자/)
  assert.equal(videoInputProblem({ ...input, look: { series: 'tips' } }), null, 'AI 로 쓰는 요청의 지시는 그대로')
  assert.equal(manualCount('가나, 3.5!'), syllables('가나, 3.5!'))
  assert.ok(sayRoom(60, 5) <= 45 && sayRoom(20, 7) >= 10)
  assert.ok(ALL.every(s => manualScenes(s).length === SIZE[s]))
})

test('안내 글이 남으면 화면이 만들지 못하게 막고 몇 번 장면인지 말한다', () => {
  for (const s of ALL) {
    const { plan } = clean(s, [9, 9, 9, 9, 9, 9, 9])
    let p = openPlan({ ...plan, clips: ['1.mov'], cover: { ...plan.cover, tags: [] } } as unknown as VideoPlan)!
    for (let i = 0; i < p.blocks.length; i++) {
      if (i < p.blocks.length - 1) assert.deepEqual(planProblem(p), { block: i, text: `${i + 1}번 장면의 멘트를 적어 주세요.` })
      p = setSay(p, i, `${i + 1}번째로 적은 멘트예요.`)
    }
    if (s === 'tips') {
      assert.deepEqual(planProblem(p), { block: 1, text: '2번 장면: 단계마다 이름을 적어 주세요.' })
      p.blocks.forEach((b, i) => { if (b.card?.kind === 'steps') p = setBlock(p, i, { card: { ...b.card, steps: [{ label: '예약하기' }] } }) })
    }
    assert.equal(planProblem(p), null)
    assert.equal(planProblem(setSay(p, 2, `앞에 붙인 말 ${GUIDE} 남은 안내`))?.block, 2)
    assert.equal(planProblem(setBlock(p, 2, { read: `${GUIDE} 남은 안내` }))?.block, 2)
    const v = plan as unknown as VideoPlan
    assert.match(scriptProblem(v, scriptOf(v))!, /^1번 장면을 아직 적지 않았습니다/)
    const wrote = { ...scriptOf(v), says: plan.blocks.map(() => '적은 멘트예요.') }
    if (s === 'tips') assert.match(scriptProblem(v, wrote)!, /^2번 장면/)
    else assert.equal(scriptProblem(v, wrote), null)
  }
})

test('만들다 실패한 요청을 다시 요청하면 편집 화면에서 적은 멘트가 남는다', () => {
  const says = ['하나', '둘', '셋', '넷', '다섯'], plan = { blocks: says.map(say => ({ say })) }
  assert.equal(manualAgain(plan, '처음 글'), says.join('\n'))
  assert.deepEqual(manualLines(manualAgain(plan, null), 'tips'), says)
  assert.equal(manualAgain({ blocks: [...plan.blocks.slice(1), { say: `${GUIDE} 남은 안내` }] }, '처음 글'), '처음 글', '안내 글은 지시로 옮기지 않는다')
  assert.equal(manualAgain(null, null), '')
  assert.match(failHelp("이 멘트를 맞는 발음으로 녹음하지 못했습니다: '넷' 글을 조금 바꿔 다시 요청해 주세요.").todo, /글을 조금 바꿔/)
  assert.ok(clean('curation', [9, 9, 9, 9], null, '- - 가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허').plan.cover.lines.length, '기호로 시작하는 긴 제목도 커버가 빈다고 멈추지 않는다')
})

test('단계 카드는 TIPS 에만, 번호를 이어 간다', () => {
  assert.deepEqual(clean('tips', [9, 9, 9]).plan.blocks.map(b => b.card?.steps.length ? b.card.from ?? 1 : 0), [0, 1, 2, 3, 0])
  assert.ok(clean('curation', [9, 9, 9]).plan.blocks.every(b => !b.card))
})

// ── 자료로 채우기 (이름은 모두 지어낸 것)
const doc = (title: string, more = {}) => ({ doc: { title, region: '성수', venue: '시험빌딩 1층', address: '서울 성동구 연무장길 81, 1층', hours: '11:00 – 20:00', reserve: '네이버 예약', items: [{ cat: '포토스팟', heading: '노란 우산을 건 천장' }, { cat: 'VMD', heading: '계단 모양 진열대' }, { cat: '이벤트존', heading: '스탬프 찍는 책상' }], ...more }, starts: '2026-12-30', ends: '2027-01-10' })
const HERE = '촬영본/12월/20270102/노랑 가게/영상', TODAY = '2027-01-02'
const factsPlan = (series: string, f: ReturnType<typeof factsOf>, id = 'a') => {
  const ds = [9, 9, 9, 9, 9, 9, 9], made = manualPlan({ id, ...job(series, null, 30, `WHAT’S ${series.toUpperCase()} 노랑 가게`) }, ds, { facts: f, today: TODAY })
  assert.ok('plan' in made)
  assert.equal(dated(made.plan as never), '')
  return cleanTwo(JSON.parse(JSON.stringify(made.plan)), clipsOf(ds), series) as Clean & { cover: { tags: string[] }; blocks: (Block & { top?: string[]; card?: { kind: string; until?: string; book?: string; hours?: string } })[] }
}

test('팝업 스케줄에서 이름이 같은 팝업 하나만 자료로 쓰고, 공간 이름은 말할 이름에서 뺀다', () => {
  const f = factsOf(HERE, null, TODAY, [doc('노랑 가게(YELLOW) 성수 시험빌딩 팝업 - 겨울 @시험빌딩'), doc('파랑 가게 팝업')], [])!
  assert.deepEqual([f.name, f.area, f.road, f.until, f.hours, f.book, f.ended], ['노랑 가게 팝업', '성수', '연무장길 81', '2027-01-10', '11:00 – 20:00', true, false])
  assert.equal(factsOf(HERE, null, TODAY, [doc('노랑 가게 팝업'), doc('노랑 가게 두 번째 팝업')], []), null, '둘이 맞으면 고르지 않는다')
  const a = factsOf(HERE, null, TODAY, [], [{ title: '노랑 가게 팝업 @시험빌딩', region: '홍대', start_on: '2026-12-01', end_on: '2027-01-01' }])!
  assert.deepEqual([a.name, a.area, a.ended, a.book], ['노랑 가게 팝업', '홍대', true, false])
  // 자동으로 만든 요청 글에 적힌 날과 주소 (해는 가까운 쪽)
  const s = factsOf('촬영본/성수/모르는 가게/영상', '1월 9일까지 열립니다. 주소는 서울 성동구 연무장길 7입니다.', '2026-12-30', [], [])!
  assert.deepEqual([s.name, s.area, s.until, s.road], ['', '성수', '2027-01-09', '연무장길 7'])
  assert.equal(factsOf('촬영본/모르는 가게', null, TODAY, [doc('노랑 가게 팝업')], []), null)
  assert.equal(factsOf(HERE, null, TODAY, [doc('노랑 가게 팝업', { reserve: '예약 없음', hours: '시험빌딩 영업시간 기준' })], [])!.book, false)
  // 예약이 꼭 필요하다고 적힌 것만 '예약이 필요합니다'로 말한다. 입장권 값이나 채널 추가는 예약이 아니다
  const books = (reserve: string) => factsOf(HERE, null, TODAY, [doc('노랑 가게 팝업', { reserve })], [])!.book
  assert.deepEqual(['시험 예약', '시험 예약 | 일반 10,000원', '입장권 성인 10,000원', '시험 예약, 현장 구매', '채널 추가 후 입장', '예약 가능', ''].map(books), [true, true, false, false, false, false, false])
  // 공간 이름에 브랜드 이름이 든 곳: 이름 가운데 낱말을 빼면 다른 이름이 된다
  assert.deepEqual([popupTitle('노랑 가게 겨울 팝업 @노랑 가게 마을', '노랑 가게 마을', '성수'), popupTitle('노랑 팝업', '노랑 북촌 팝업스토어', '도심'), popupTitle('노랑(YELLOW) 겨울 마켓 잠실 시험월드', '시험월드 1층', '잠실'), popupTitle('노랑축제 in 용산 팝업', '', '용산')], ['노랑 가게 겨울 팝업', '노랑 팝업', '노랑 겨울 마켓', '노랑축제 팝업'])
  // 폴더 이름이 동네뿐이면 그 동네가 든 아무 팝업을 고르지 않는다
  assert.equal(factsOf('촬영본/20261224_용산/영상', null, TODAY, [doc('노랑축제 in 용산 팝업')], [])?.name ?? '', '')
  assert.deepEqual([['도심', '서울 종로구 북촌로 1'], ['여의도', '서울 영등포구 영중로 1'], ['여의도', '서울 영등포구 여의대로 1']].map(([region, address]) => factsOf(HERE, null, TODAY, [doc('노랑 가게 팝업', { region, address })], [])!.area), ['서울 도심', '영등포', '여의도'])
  // 자동 만들기가 같은 팝업으로 보는 것과 어긋나지 않는다
  assert.equal(popupName(samePopup(HERE, [{ title: '노랑 가게 팝업 @시험빌딩' } as Popup])!.title), a.name)
})

test('자료로 말할 수 있는 장면만 채우고, 볼 것은 사람이 적는다', () => {
  const f = factsOf(HERE, null, TODAY, [doc('노랑 가게 팝업')], [])
  const p = factsPlan('curation', f)
  assert.deepEqual(p.blocks.map(b => isGuide(b.say)), [false, false, true, true, true, false, false])
  assert.equal(p.title, '노랑 가게 팝업')
  assert.equal(p.blocks[5].say, '성수에서 1월 10일까지 열립니다. 예약이 필요합니다.')
  assert.deepEqual([p.blocks[5].card?.kind, p.blocks[5].card?.until, p.blocks[5].card?.book, p.blocks[5].card?.hours], ['when', '2027-01-10', '예약 필요', '11:00 – 20:00'])
  assert.deepEqual(p.cover.lines, ['노랑 가게 팝업', '성수', '1.10까지'])
  assert.match(p.blocks[2].say, /화면에 보이면 '/)
  assert.doesNotMatch(JSON.stringify(p), /시험빌딩|네이버/)
  assert.equal(new Set(p.blocks.slice(1).map(b => b.top?.join('/'))).size, 6, '위쪽 제목은 장면마다 다르다')
  assert.ok(new Set(['a', 'b', 'c', 'd', 'e'].map(id => factsPlan('curation', f, id).blocks[0].say)).size > 1, '요청마다 말이 달라진다')
  for (const s of ['tips', 'spot']) for (const b of factsPlan(s, f).blocks) assert.ok(isGuide(b.say) || /(요|다|까요)[.?]$/.test(b.say), b.say)
  assert.equal(factsPlan('tips', f).blocks[1].card?.steps[0].label, '예약하기')
  // 끝난 팝업은 열려 있다고 말하지 않는다
  const past = factsPlan('curation', { ...f!, ended: true, until: '2027-01-01' })
  assert.deepEqual(past.blocks.map(b => isGuide(b.say)), [true, true, true, true, true, true, false])
  assert.ok(past.blocks.every(b => !b.card) && /1월 1일에 끝난 팝업/.test(past.blocks[5].say) && past.cover.lines.length === 1)
  for (const s of ['tips', 'spot']) assert.ok(factsPlan(s, { ...f!, ended: true, until: '2027-01-01' }).blocks.every(b => isGuide(b.say)), '끝난 팝업에 가 보라고 하지 않는다')
  // 사람이 장면마다 적은 글에는 자료를 섞지 않는다
  const own = manualPlan(job('spot', ['하나요?', '둘이에요.', '셋이에요.', '넷이에요.', '다섯이에요.'].join('\n')), [9, 9, 9, 9, 9], { facts: f }) as { plan: { blocks: Block[] } }
  assert.deepEqual(own.plan.blocks.map(b => b.say)[1], '둘이에요.')
  const five = '하나\n둘\n셋\n넷\n다섯'
  assert.ok(isGuide((manualPlan(job('spot', five), [9, 9, 9, 9, 9], { directions: true }) as { plan: { blocks: Block[] } }).plan.blocks[1].say), 'AI 에게 준 지시는 멘트로 읽지 않는다')
})

test('ROUTE: 요청에 적힌 번호대로 이름 · 주소 · 날짜 · 맛집 글을 옮기고, 컷은 그 번호의 영상에서만 고른다', () => {
  const rows = ['1번 노랑 가게 팝업 | 주소 성동구 연무장길 16 | 12월 31일까지 (12.31)', '2번 파랑 가게 | 주소 성동구 연무장7길 5 | 2월 10일까지 (2.10)', '3번 맛집 시험 국수 | 먹은 음식 잔치국수 | 맛 국물이 맑고 면이 부드러워요.', '4번 초록 가게']
  const text = `성수에서 걷는 순서입니다. 번호는 클립 이름 앞의 번호와 같습니다.\n${rows.join('\n')}\n이번 편의 다른 지시는 읽지 않습니다.`
  const names = [1, 1, 2, 3, 3, 4, 4].map((n, i) => `${n}번 가게 · ${i}.mov`), ds = names.map(() => 8)
  const route = { title: 'WHAT’S ROUTE 성수', instructions: text, target_seconds: 45, look: { series: 'route', ad: true } }
  const made = manualPlan(route, ds, { names, today: '2026-12-30' })
  assert.ok('plan' in made, JSON.stringify(made))
  assert.equal(dated(made.plan as never), '')
  const p = cleanTwo(JSON.parse(JSON.stringify(made.plan)), names.map((name, i) => ({ name, duration: ds[i] })), 'route') as Clean & { cover: { tags: string[] }; blocks: (Block & { top?: string[] })[] }
  assert.ok(p.blocks.every(b => !isGuide(b.say)))
  assert.equal(p.blocks.length, 6)
  p.blocks.slice(1, 5).forEach((b, i) => { assert.equal(b.card?.from ?? 1, i + 1); assert.ok(b.shots.every(x => names[x.clip - 1].startsWith(`${i + 1}번 `))) })
  assert.match(p.blocks[1].say, /^첫 번째는 연무장길 16에 있는 노랑 가게 팝업입니다. 12월 31일까지 열립니다.$/)
  assert.equal(p.blocks[3].say, '중간에 들른 맛집은 시험 국수입니다. 잔치국수, 국물이 맑고 면이 부드러워요.')
  assert.equal(p.blocks[4].say, '마지막은 초록 가게입니다.')
  assert.deepEqual(p.cover.tags, ['노랑 가게 팝업', '파랑 가게', '맛집', '초록 가게'])
  assert.deepEqual(p.cover.lines, ['노랑 가게 팝업부터 초록 가게까지'], '마지막 날을 모르는 곳이 있으면 날짜를 약속하지 않는다')
  assert.match((manualPlan(route, [8, 8], { names: ['1번 a', '2번 b'] }) as { reason: string }).reason, /3번 장소\(시험 국수\)/)
  // 이미 끝난 곳은 들르라고 말하지 않고 사람이 고치게 한다 (마지막 날 당일은 아직 열린 것)
  const on = (today: string) => (manualPlan(route, ds, { names, today }) as { plan: { blocks: Block[] } }).plan.blocks.map(b => isGuide(b.say))
  assert.deepEqual([on('2027-01-02')[1], on('2026-12-31')[1], on('2027-02-11')[2]], [true, false, true])
})

test("AI 한도에 걸리면 '직접 쓰기'를 알려 주고, ROUTE 에는 알리지 않는다", () => {
  const e = `이번 달 AI 한도에 닿아 멘트를 쓰지 못했습니다. ${MANUAL_HINT} 멘트 없는 영상을 완성본으로 남기지 않고 멈췄습니다.`
  assert.equal(failHelp(e, true).why, '이번 달 AI 한도에 닿아 멘트를 쓰지 못했습니다.')
  assert.match(failHelp(e, true).todo, /'직접 쓰기'를 고르면 AI 없이/)
  assert.doesNotMatch(failHelp(e.replace(` ${MANUAL_HINT}`, '')).todo, /직접 쓰기/)
  assert.doesNotMatch(videoMadeLine({ by: 'claude', voice: true, segments: [] }, true), /AI/)
})

test('템플릿으로 저장해도 직접 쓰기가 남는다', () => {
  const f = { title: '시험', source_folder: 'a', template: 'cuts' as const, instructions: '', target_seconds: 30, review_script: true, look: { series: 'tips' as const, manual: true } }
  assert.equal(withReel(f, reelBody(f)).look?.manual, true)
})

test('서버: 직접 쓰는 요청은 AI 를 부르는 함수에 닿기 전에 답하고, 멘트를 먼저 보지 않는 요청은 거절한다', () => {
  const fn = readFileSync(new URL('../supabase/functions/video-worker/index.ts', import.meta.url), 'utf8')
  const gate = fn.indexOf('answer = await byHand(')
  assert.ok(gate > fn.indexOf("rpc('agent_video_job_check'"))
  for (const call of ['makePlan', 'makeResearch', 'makeRings', 'makeSpans', 'makePoints']) assert.ok(gate < fn.indexOf(`return await ${call}(`), call)
  const hand = fn.slice(fn.indexOf('async function byHand('), fn.indexOf("const NAMES: Record"))
  assert.doesNotMatch(hand, /\bask\(|closed\(|messages\.create/)
  assert.match(hand, /if \(!job\.review_script\) return json\(\{ plan: null/)
})

test('서버: AI 를 못 쓰면 직접 쓰기로 바꾸고, 저절로 만든 요청은 사람이 부탁한 것으로 치지 않고, 기사 찾기는 켠 것만', () => {
  const fn = readFileSync(new URL('../supabase/functions/video-worker/index.ts', import.meta.url), 'utf8')
  assert.match(fn, /askedBy = \(job: Job\) => !!job\.created_by && job\.look\?\.manual === false/)
  assert.match(fn, /p_source: source, p_asked: asked \}\)/)
  const plan = fn.slice(fn.indexOf('async function makePlan('), fn.indexOf('/** 팝업 스케줄에서 이 촬영'))
  assert.match(plan, /if \(stop\) return await toHand\(/)
  assert.match(plan, /return await toHand\(admin, job, clips, await failed\(admin, e\)\)/)
  const hand = fn.slice(fn.indexOf('async function toHand('), fn.indexOf('async function byHand('))
  assert.doesNotMatch(hand, /\bask\(|closed\(|messages\.create/)
  // 바로 만드는 요청은 안내 글이 녹음되지 않게 멘트 먼저 보기로 바꿔 다시 줄에 세운다
  assert.match(hand, /review_script: true, status: '대기'/)
  const look = fn.slice(fn.indexOf('async function makeResearch('))
  assert.ok(look.indexOf('job.look?.research !== true') < look.indexOf("ask(admin, 'video-research'"))
  assert.doesNotMatch(fn, /'video-point'/)
})

test('배포 전 얼굴 확인: 직접 쓴 릴스와 맥이 다시 확인하지 못한 릴스에만, 화면 · DB · 맥이 같은 글귀를 본다', () => {
  const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
  const said = /방문객 얼굴이 남았는지 다시 확인하지 못했습니다/
  for (const f of ['tools/video-worker/worker.mjs', 'src/lib/reelPublish.ts', 'supabase/migrations/20261230220000_reels_without_ai.sql']) assert.match(read(f), said, f)
  const done = '2027-01-02T01:00:00Z', plan = { voice_note: '지나가는 방문객 얼굴이 남았는지 다시 확인하지 못했습니다. 완성본에서 한번 봐 주세요.' }
  assert.equal(facesOpen({ look: { manual: true }, plan: {}, finished_at: done }), true)
  assert.equal(facesOpen({ look: null, plan, finished_at: done }), true)
  assert.equal(facesOpen({ look: { manual: false }, plan: {}, finished_at: done }), false)
  assert.equal(facesOpen({ look: { manual: true }, plan, finished_at: done, faces_ok_at: '2027-01-02T02:00:00Z' }), false)
  assert.equal(facesOpen({ look: { manual: true }, plan, finished_at: done, faces_ok_at: '2027-01-02T00:00:00Z' }), true, '다시 만든 완성본은 다시 본다')
})

test('지난 글로 다시 만들기: 같은 폴더와 시리즈의 완성본이나, 멘트를 확인한 실패한 요청만', () => {
  const row = (id: string, status: string, more = {}) => ({ id, status, source_folder: 'a', look: { series: 'curation' }, plan: { blocks: [{ say: '말' }] }, ...more }) as unknown as VideoEditJob
  const list = [row('1', '실패'), row('2', '완료', { look: { series: 'tips' } }), row('3', '완료', { source_folder: 'b' }), row('4', '실패', { script_ok_at: 'x' }), row('5', '완료')]
  assert.equal(lastMade(list, 'a', 'curation')?.id, '4')
  assert.equal(lastMade(list, 'a', 'spot'), null)
  assert.equal(lastMade(list, '', 'curation'), null)
})

test('요청 화면: 직접 쓰기가 처음부터 골라져 있고, 웹에서 찾기는 꺼져 있다', () => {
  const ui = readFileSync(new URL('../src/components/VideoEdits.tsx', import.meta.url), 'utf8')
  assert.match(ui, /const EMPTY[^\n]*look: \{ series: 'curation', manual: true \}/)
  assert.ok(ui.indexOf('<b>직접 쓰기 (AI 안 씀)</b>') < ui.indexOf('<b>AI가 초안 쓰기</b>'))
  assert.match(ui, /checked=\{form\.look\?\.research === true\}/)
})
