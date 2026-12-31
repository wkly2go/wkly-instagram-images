import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { MONTHLY, offRule, PACE, RULES, ruleOf, tagsIn } from '../src/lib/studio/makeRules.ts'
import { WEEK } from '../src/lib/studio/weekPlan.ts'
import { classicDoc } from '../src/lib/studio/classicModel.ts'

test('한 주 편성의 모든 시리즈에 규칙이 있다', () => {
  for (const w of WEEK) assert.ok(ruleOf(w.line), w.line)
})
test('바로 만들기로 여는 장 수가 규칙 안이고, 디자인이 아는 장이다', () => {
  for (const r of [...RULES, { ...RULES[0], ...MONTHLY }]) {
    if (!r.kinds && r.pages) { const n = classicDoc(r.line as never, '2026-12-31').pages.length; assert.ok(n >= r.pages[0] && n <= r.pages[1], r.line); continue }
    if (!r.kinds || !r.pages) { assert.ok((r.seconds ?? 0) > 0, r.line); continue }
    assert.ok(r.kinds.length >= r.pages[0] && r.kinds.length <= r.pages[1], r.line)
    assert.deepEqual(classicDoc(r.line as never, '2026-12-31', r.kinds as never).pages.map(p => p[0]), r.kinds)
  }
})
test('규칙과 다른 점을 알리되, 월간 결산 열 장은 맞는 것으로 본다', () => {
  assert.deepEqual(offRule('trend', { pages: 9, caption: '글 #하나 #둘' }), [])
  assert.deepEqual(offRule('trend', { pages: 10, caption: '' }), [])
  assert.equal(offRule('trend', { pages: 7, caption: '#1 #2 #3 #4 #5 #6' }).length, 2)
  assert.equal(tagsIn('C#은 빼고 #성수팝업 #팝업'), 2)
})
test('릴스의 빠르기와 음악은 맥 처리기가 아는 값이고, 음악 파일이 있다', () => {
  const plan = readFileSync('tools/video-worker/reel-plan.mjs', 'utf8'), make = readFileSync('tools/video-worker/reel/make.py', 'utf8')
  assert.ok(plan.includes('speed')); assert.ok(plan.includes(`'${PACE.music}'`))
  assert.ok(make.includes('music-arpent.mp3'))
  assert.ok(readFileSync('tools/video-worker/reel/music-arpent.mp3').length > 500_000)
  assert.ok(readFileSync('tools/video-worker/install.sh', 'utf8').includes('music-arpent.mp3'))
})
