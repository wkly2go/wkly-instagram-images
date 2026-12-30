import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GUIDE, isGuide, MANUAL_HINT, manualAgain, manualCount, manualLines, manualPlan, manualProblem, manualScenes, sayRoom, type ManualSeries } from '../supabase/functions/video-worker/manual.ts'
import { misshapen } from '../supabase/functions/video-worker/reel.ts'
import { cleanTwo, syllables, TWO_LIMIT } from '../tools/video-worker/reel-plan.mjs'
import { failHelp, scriptOf, scriptProblem, videoInputProblem, videoMadeLine, type VideoPlan } from '../src/lib/videoEdits.ts'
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
    assert.ok(plan.blocks.every(b => isGuide(b.say) && b.shots.length >= 1))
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
  assert.match((manualPlan(job('route'), [9, 9]) as { reason: string }).reason, /CURATION, TIPS, SPOT/)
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
  assert.ok(clean('curation', [9, 9, 9, 9], '12월 31일까지, 성수동').plan.blocks.every(b => isGuide(b.say)))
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
      assert.deepEqual(planProblem(p), { block: i, text: `${i + 1}번 장면의 멘트를 적어 주세요.` })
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
  const gate = fn.indexOf('const answer = await byHand(')
  assert.ok(gate > fn.indexOf("rpc('agent_video_job_check'"))
  for (const call of ['makePlan', 'makeResearch', 'makeRings', 'makeSpans', 'makePoints']) assert.ok(gate < fn.indexOf(`return await ${call}(`), call)
  const hand = fn.slice(fn.indexOf('async function byHand('), fn.indexOf("const NAMES: Record"))
  assert.doesNotMatch(hand, /\bask\(|closed\(|messages\.create/)
  assert.match(hand, /if \(!job\.review_script\) return json\(\{ plan: null/)
})
