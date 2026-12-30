import { test } from 'node:test'
import assert from 'node:assert/strict'
import { putFirstComment } from '../supabase/functions/reel-publish/firstComment.ts'
import { sameTags } from '../src/lib/contentReview.ts'
import { bodyTags, commentTags } from '../src/lib/studio/tags.ts'
import { grow } from '../src/lib/studio/growth.ts'
import { captionOf } from '../src/lib/studio/model.ts'
import { makeInterview } from '../src/lib/studio/autoMake.ts'

const AT = '2026-12-30T06:00:00Z', NOW = Date.parse(AT) + 60_000, c = { review: 'r', body: '#하나 #둘', url: 'https://www.instagram.com/p/AbC1/', at: AT }
type Say = [number, unknown] | null
const net = (...says: Say[]) => { const calls: string[] = []; const f = (async (u: string, i?: RequestInit) => { calls.push(`${i?.method ?? 'GET'} ${new URL(u).pathname.split('/').pop()}`); const s = says.shift(); if (!s) throw new Error('끊김'); return new Response(JSON.stringify(s[1]), { status: s[0] }) }) as typeof fetch; return { f, calls } }
const mine: Say = [200, { data: [{ id: 'm9', permalink: 'https://www.instagram.com/p/zzz/' }, { id: 'm1', permalink: 'https://www.instagram.com/p/AbC1/' }] }]

test('우리 게시물을 찾아 한 번 달고, 보이는지까지 본다', async () => {
  const n = net(mine, [200, { id: 'x1' }], [200, { data: [{ id: 'x1', text: c.body }] }])
  assert.deepEqual(await putFirstComment(c, 'k', n.f, NOW), { status: '달림', id: 'x1' })
  assert.deepEqual(n.calls, ['GET media', 'POST comments', 'GET comments'])
})
test('목록에 없는 게시물에는 달지 않는다: 잠시 기다렸다가 실패', async () => {
  const none: Say = [200, { data: [] }], a = net(none), b = net(none)
  assert.equal((await putFirstComment(c, 'k', a.f, NOW)).status, '대기')
  assert.equal((await putFirstComment(c, 'k', b.f, NOW + 31 * 60_000)).status, '실패')
  assert.deepEqual([...a.calls, ...b.calls], ['GET media', 'GET media'])
})
test('답을 못 받거나 보이지 않으면 확인 필요, 다시 달지 않는다', async () => {
  const cut = net(mine, null, [200, { data: [] }]), hid = net(mine, [200, { id: 'x1' }], [200, { data: [] }])
  assert.equal((await putFirstComment(c, 'k', cut.f, NOW)).status, '확인 필요')
  assert.equal((await putFirstComment(c, 'k', hid.f, NOW)).status, '확인 필요')
  assert.equal([...cut.calls, ...hid.calls].filter(x => x.startsWith('POST')).length, 2)
})
test('막히면 까닭과 함께 실패, 연결이 없으면 부르지 않는다', async () => {
  assert.equal((await putFirstComment(c, 'k', net(mine, [400, { error: { code: 100 } }]).f, NOW)).status, '실패')
  const n = net()
  assert.equal((await putFirstComment(c, null, n.f, NOW)).status, '실패')
  assert.equal(n.calls.length, 0)
})
test('본문 태그는 다섯 개, 댓글 태그는 본문과 겹치지 않는다', () => {
  const a = { brand: '예시상회 (Yesi)', event: '예시 겨울 놀이터', place: '성수동 예시로 1' }, body = bodyTags(a), text = body.map(x => `#${x}`).join(' '), more = commentTags(a, text)
  assert.deepEqual(body, ['예시상회', '예시겨울놀이터', '예시상회팝업', '성수팝업', '팝업스토어'])
  assert.match(more, /#Yesi\b/)
  assert.deepEqual(sameTags(text, more), [])
  assert.deepEqual(sameTags('#Yesi', '#yesi #다름'), ['#yesi'])
})
test('인터뷰 게시 글은 기존 인터뷰 큐레이션 형식이고, 다른 줄을 더하지 않는다', () => {
  const long = '저희는 손님이 직접 골라 담는 경험을 가장 중요하게 생각했습니다. 그래서 입구부터 상자를 들고 걷게 했습니다.'
  const m = makeInterview('2027-01-07', [{ id: 't', brand: '예시상회 (Yesi)', event_name: '예시 겨울 놀이터', venue: '성수 예시관 (예시로 1) · 1/2~1/15', image_use: '가능', photos: [{ url: 'a', name: '1.jpg' }, { url: 'b', name: '2.jpg' }], answers: { Q1: long, Q4: long, Q6: long, Q9: long } } as never], [])
  const cap = captionOf('interview', m.doc), rows = cap.split('\n\n')
  assert.equal(rows[0], 'THE WEEKLY POP-UP NEWS | BRAND INTERVIEW')
  assert.equal(rows[1], '✨ 성수 예시관에 예시상회 팝업이 열렸다고?')
  assert.match(cap, /주목한 팝업은 바로 <예시 겨울 놀이터>!/)
  assert.match(cap, /브랜드 소개부터 공간에서 중점을 둔 요소, 참여와 구매를 이끄는 장치, 팝업 실무자를 위한 조언까지!/)
  assert.match(cap, /📅 2027\.01\.02 - 2027\.01\.15/)
  assert.equal(rows.at(-1)!.match(/#/g)!.length, 5)
  assert.equal(grow('interview', cap), cap)
  assert.ok(m.doc.comment)
  assert.deepEqual(sameTags(cap, m.doc.comment!), [])
})
