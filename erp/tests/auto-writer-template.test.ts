// 홈페이지 글을 AI 없이 (auto-writer/template.ts): 자료에 있는 것만, 모자라면 짧은 채로 '고칠 것'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeVenue } from '../src/lib/studio/autoMake.ts'
import { makePack, postIssues, type PackFrom } from '../supabase/functions/auto-writer/rules.ts'
import { postByRule, postHelp } from '../supabase/functions/auto-writer/template.ts'

const pop = (slug: string, title: string) => ({ slug, title, region: '성수', start: '2027-01-02', end: '2027-01-20', hours: '11:00 – 20:00', address: '서울 성동구 예시로 1', venue: '예시관', image: 'https://cdn.imweb.me/p.jpg', instagram: null })
const base: PackFrom = { line: 'tour', form: '성수', used: [], ad: false, popups: [], spaces: [], items: [] }
const SAY = '건물 앞에 흰 벽을 세웠다. 입구 옆에 대기 줄 자리를 두었다. 낮은 탁자를 가운데에 놓고 양쪽으로 사람이 지나가게 했다. 벽을 따라 선반을 걸고 아래에 상자를 쌓았다. 이용료는 5,000원이다. 특별한 경험을 선사한다. 계단 아래에 거울을 두어 줄을 선 사람이 물건을 먼저 보게 했다. 바닥에는 서는 자리를 둥글게 표시해 줄을 선 사람과 지나가는 사람이 겹치지 않는다.'
const items = [1, 2, 3, 4].map(i => ({ idx: i, title: `가상${i} 팝업 @성수`, summary: `이름소제목 첫 문장이다. ${SAY} 사진: 더위클리 촬영.▪ Dates 2027`, cat: '이벤트존', images: [`https://cdn.imweb.me/${i}.jpg`] }))
const write = (x: Partial<PackFrom>) => { const p = makePack({ ...base, ...x }), d = postByRule(p); return { p, d, issues: postIssues(d, p) } }

test('HOW TO: 네 곳의 문장을 옮기고 금액과 상투적인 문장은 뺀다', () => {
  const { d, issues } = write({ line: 'howto', form: 'PLAY', used: ['1', '2', '3', '4'], items })
  assert.deepEqual(issues, []); assert.equal((d.body.match(/^## /gm) ?? []).length, 5)
  assert.match(d.title, /가상1/); assert.match(d.body, /거울을 두어/); assert.doesNotMatch(`${d.title}${d.lead}${d.body}`, /5,000|특별한|첫 문장|촬영|Dates/); assert.equal(d.photos.length, 4)
})
test('순례와 릴스: 기간 · 위치 · 시간은 홈페이지 그대로, 릴스는 촬영 폴더로 팝업을 찾는다', () => {
  const popups = [pop('a', '가나 팝업'), pop('b', '다라 팝업'), pop('c', '마바 팝업')]
  const { d, issues } = write({ used: ['a', 'b', 'c'], popups })
  assert.match(d.title, /^성수 팝업 세 곳: 가나/); assert.match(d.body, /- 기간: 2027\.01\.02 ~ 2027\.01\.20\n- 위치: 서울 성동구 예시로 1 예시관/); assert.ok(issues.every(t => /짧습니다/.test(t)))
  const reel = write({ line: 'curation', form: '', used: ['20270103_성수/가나 팝업'], popups, plan: { title: '가나', blocks: [{ say: '어디일까요?' }, { say: '흰 벽이 먼저 보여요.' }, { say: '거울이 있어요.' }, { say: '댓글로 남겨 주세요.' }] } })
  assert.match(reel.d.title, /가나 팝업: 기간과 위치/); assert.match(reel.d.body, /- 흰 벽이 먼저 보여요\.\n- 거울이 있어요\./); assert.doesNotMatch(reel.d.body, /댓글|어디일까요/)
  assert.ok(postHelp(reel.p, reel.issues).some(t => /현장에서 본 것/.test(t)))
})
test('제공받은 곳이 있으면 첫 문단 맨 앞에 밝힌다', () => {
  const { d, issues } = write({ line: 'route', used: ['a'], popups: [pop('a', '가나 팝업')], ad: true })
  assert.match(d.lead, /^음식이나 물건을 제공받은/); assert.ok(!issues.some(t => /제공받/.test(t)))
})
test('공간: 자료가 적으면 지어내지 않고 고칠 것으로. 홈페이지에 없는 공간은 만든 장의 사실로', () => {
  const space = { idx: 9, title: '가상관 팝업 대관', summary: '▪ 위치 : 서울 예시구 예시길 1▪ 대관층 / 총 층 : 1F▪ 공간 평수 : 약 30평▪ 공간 특이 사항 : 층고 3m · 주차 2대', images: ['https://cdn.imweb.me/a.jpg', 'https://cdn.imweb.me/b.jpg', 'https://cdn.imweb.me/c.jpg'], points: ['유리창이 길을 향한다'], apply: [] }
  const { d, p, issues } = write({ line: 'venue', form: '이번 달 신규', used: ['9'], spaces: [space] })
  assert.match(d.body, /- 위치: 서울 예시구 예시길 1\n/); assert.match(d.body, /- 층고 3m\n- 주차 2대\n- 유리창이/); assert.ok(issues.every(t => /짧습니다/.test(t)) && issues.length); assert.equal(postHelp(p, issues).length, 2)
  const own = write({ line: 'venue', form: '', used: ['99'], doc: makeVenue('2027-01-05', [space], []).doc })
  assert.match(own.d.title, /가상관/); assert.match(own.d.body, /- 층고 3m\n- 주차 2대/)
})
test('자료가 하나도 없어도 숫자를 만들지 않는다', () => { const { d, issues } = write({}); assert.ok(d.title); assert.ok(issues.length && issues.every(t => /짧습니다|소제목/.test(t)), issues.join()) })
