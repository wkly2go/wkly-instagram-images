import test from 'node:test'
import assert from 'node:assert/strict'
import { careOf, fallback, found, judgeRequest, lookAgain, lookVerdict, openHour, planFacts, popupFacts, postKey, readInstagram, readYoutube, replyProblem, settle, skipReason, verdicts } from '../supabase/functions/comment-reply/rules.ts'

const NOW = Date.parse('2026-12-25T05:00:00Z'), at = (h: number) => new Date(NOW - h * 3600_000).toISOString()

test('문의 · 불만 · 연락처 · 권리는 답글을 달아도 사람이 챙길 것으로 남김', () => {
  const kind = (body: string) => careOf(body)?.kind
  assert.deepEqual(['대관 비용이 궁금해요', '날짜 틀렸어요', '제 얼굴 나왔는데 내려주세요', '010-1234-5678로 연락 주세요', '실망이에요', '제휴 제안드립니다. 감사합니다'].map(kind), ['inquiry', 'complaint', 'rights', 'contact', 'complaint', 'inquiry'])
  // 문의 낱말이 든 칭찬은 챙길 것이 아니다
  for (const body of ['대형 팝업 연출하기에 정말 좋겠네요! 대관 문의 많이 몰릴 것 같아요. 정리 감사합니다', '너무 예뻐요', '언제까지 해요?', '🎄🎄']) assert.equal(kind(body), undefined, body)
})
test('정해 둔 글은 어떤 갈래든 규칙을 지키고, 외국어에는 영어로', () => {
  for (const k of ['contact', 'inquiry', 'complaint', 'rights', 'serious', 'unknown', 'plain'] as const) for (const body of ['가', '나', '다라', 'hello there', '🎄']) assert.equal(replyProblem(fallback(body, k), ''), null, `${k} ${body}`)
  assert.match(fallback('Is it open today?', 'unknown'), /official account/); assert.match(fallback('🎄', 'plain'), /[가-힣]/)
  assert.match(fallback('죽고 싶다', 'serious'), /109/); assert.equal(replyProblem(fallback('죽고 싶다', 'serious'), ''), null)
})
test('링크가 든 글에는 답하지 않고 친구를 부른 글에는 답함', () => {
  assert.ok(skipReason('수익 보장 abc.com')); assert.equal(skipReason('@friend_1 @친구'), null)
  assert.equal(skipReason('@friend_1 여기 가자'), null)
})
test('게시물에 없는 숫자 · 약속 · 링크 · 긴 답글은 저절로 나가지 않음', () => {
  const post = '12월 31일까지 성수에서 열려요'
  assert.equal(replyProblem('12월 31일까지 열려요.', post), null)
  assert.equal(replyProblem('무료로 볼 수 있어요.', '입장 무료'), null)
  for (const bad of ['1월 3일까지 열려요.', '자세한 내용은 연락 드릴게요', '무료로 들어갈 수 있어요', 'https://a.com', '@a 반가워요', '가'.repeat(201), ' ']) assert.ok(replyProblem(bad, post), bad)
})
test('모든 댓글에 답글이 준비되고, 규칙을 어긴 답은 정해 둔 글로 바뀌며 다시 쓸 까닭이 남음', () => {
  const list = ['언제까지 해요?', '몇 시에 열어요?', '맞팔해요', '대관 문의드려요', '예뻐요'].map((body, i) => ({ body, post_text: i ? '' : '12월 31일까지' }))
  const v = verdicts('답: {"answers":[{"n":1,"act":"reply","reply":"31일까지 열려요.","care":"","reason":"있음"},{"n":2,"act":"reply","reply":"10시에 열어요","reason":""},{"n":3,"act":"skip","reason":"맞팔"},{"n":4,"act":"reply","reply":"더위클리 홈페이지의 문의에 남겨 주세요.","care":"","reason":""}]}', list)
  assert.deepEqual(v.map(x => x.status), ['답글 준비', '답글 준비', '넘어감', '답글 준비', '사람 확인'])
  assert.equal(v[0].redo, undefined); assert.ok(v[1].redo); assert.doesNotMatch(v[1].reply, /10/); assert.ok(v[4].redo)
  assert.deepEqual([v[0].care, v[3].care], ['', '대관이나 제휴 같은 문의입니다.'])
  // 담당자에게 전달했다고 쓰면 반드시 사람에게도 남는다
  assert.ok(verdicts('{"answers":[{"n":1,"act":"reply","reply":"담당자에게 전달했어요.","care":""}]}', [{ body: '음', post_text: '' }])[0].care)
  assert.deepEqual(verdicts('모르겠어요', list).map(x => x.status), Array(5).fill('사람 확인'))
})
test('인스타그램에서 우리 글은 이름 없이 user 로 와도 우리 글로 보고, 누군지 모르는 답글은 앞뒤 말과 함께 넘김', () => {
  const at = new Date(NOW - 3_600_000).toISOString(), later = new Date(NOW - 60_000).toISOString()
  const read = (reply: object) => readInstagram([{ id: 'm', comments_count: 2, comments: { data: [{ id: 'a', from: { username: 'guest' }, text: '좋아요', timestamp: at, replies: { data: [{ id: 'b', text: '답', timestamp: later, ...reply }] } }] } }], 'us', NOW)
  assert.deepEqual([read({ user: { id: '1' } }).list, read({ user: { id: '1' } }).answered], [[], ['a']])
  assert.deepEqual(read({ from: { username: 'us' } }).answered, ['a'])
  const unknown = read({}).list
  assert.deepEqual(unknown.map(x => [x.comment_id, x.author, x.followup, x.talk]), [['a', 'guest', false, '이 댓글: 좋아요\n누구인지 모름: 답']])
  assert.equal(read({ from: { username: 'friend' } }).list[0].followup, false)
})
test('이름이 비어 와도 우리가 단 답글이면 이미 답한 것', () => {
  const m = [{ id: 'm', comments_count: 2, comments: { data: [{ id: 'a', text: '좋아요', timestamp: at(2), replies: { data: [{ id: 'b', text: '답', timestamp: at(1) }] } }] } }]
  assert.deepEqual(readInstagram(m, 'us', NOW, new Set(['b'])).answered, ['a']); assert.deepEqual(readInstagram(m, 'us', NOW).answered, [])
})
test('태그만 있는 글은 넘어가고 한마디라도 있으면 본다', () => {
  assert.ok(skipReason('@theweekly_magazine #서울브루어리 #성수팝업#팝업스토어'))
  assert.equal(skipReason('@friend 여기 가자 #성수팝업'), null)
})
test('숨기는 편이 나은 글은 저절로 숨기지 않고 권하기만', () => {
  assert.deepEqual(verdicts('{"answers":[{"n":1,"act":"hide","reply":"x","reason":"욕설"}]}', [{ post_text: '', body: '' }]), [{ status: '숨김 권함', reply: '', reason: '욕설', care: '' }])
})
test('저절로 다는 시각은 한국 시간 8시부터 22시 전', () => {
  assert.equal(openHour(new Date('2026-12-24T22:59:00Z')), false); assert.equal(openHour(new Date('2026-12-24T23:00:00Z')), true)
  assert.equal(openHour(new Date('2026-12-25T12:59:00Z')), true); assert.equal(openHour(new Date('2026-12-25T13:00:00Z')), false)
})
test('인스타그램: 우리 글 · 이미 답한 글 · 오래된 글을 빼고, 우리 답글 뒤의 글은 이어 단 글', () => {
  const c = (id: string, username: string, h: number, replies: unknown[] = []) => ({ id, username, text: `글 ${id}`, timestamp: at(h), replies: { data: replies } })
  const r = readInstagram([{ id: 'm', permalink: 'https://i/p/1', caption: '소개', comments_count: 6, comments: { data: [
    c('new', 'a', 1), c('ours', 'us', 1), c('old', 'a', 24 * 15), c('done', 'a', 5, [c('r1', 'us', 4)]), c('more', 'a', 5, [c('r2', 'us', 4), c('r3', 'a', 3)]), c('chat', 'a', 5, [c('r4', 'b', 4)]),
  ] as never } }], 'us', NOW)
  assert.deepEqual(r.list.map(x => [x.comment_id, x.thread_id, x.followup]), [['new', 'new', false], ['r3', 'more', true], ['chat', 'chat', false]])
  assert.deepEqual(r.answered, ['done', 'more'])
  assert.equal(r.blind, false)
  assert.equal(readInstagram([{ id: 'm', comments_count: 2 }], 'us', NOW).blind, true)
  assert.equal(readInstagram([{ id: 'm', comments_count: 0 }], 'us', NOW).blind, false)
})
test('유튜브: 영상 글과 함께 읽고 우리 채널 글은 뺌', () => {
  const s = (id: string, who: string, h: number) => ({ id, snippet: { textDisplay: '좋아요', authorDisplayName: who, authorChannelId: { value: who }, publishedAt: at(h) } })
  const r = readYoutube([{ id: 't', snippet: { videoId: 'v', topLevelComment: s('t', 'a', 2) } }, { id: 'u', snippet: { videoId: 'v', topLevelComment: s('u', 'US', 2) } }], new Map([['v', '제목\n설명']]), 'US', NOW)
  assert.equal(r.list.length, 1); assert.equal(r.list[0].post_text, '제목\n설명')
})
test('AI 에게는 같은 게시물 글을 한 번만, 쓴 사람 이름은 보내지 않음', () => {
  const x = { platform: 'instagram' as const, post_text: '글', body: '안녕', author: 'secret_name' }
  const q = judgeRequest([x, x], [], '2026-12-27')
  assert.equal(JSON.parse(q).posts.length, 1); assert.doesNotMatch(q, /secret_name/)
})

// ── 게시물 글에 없는 답 찾기 (2026-12-27 '위치알려주세요' · '투바투는??'이 직접 확인에 멈춰 있던 것)
test('같은 영상의 watch · shorts 주소와 인스타그램 게시물을 같은 것으로 봄', () => {
  assert.equal(postKey('https://www.youtube.com/watch?v=K8MdLEeZVPU'), 'K8MdLEeZVPU'); assert.equal(postKey('https://www.youtube.com/shorts/K8MdLEeZVPU'), 'K8MdLEeZVPU')
  assert.equal(postKey('https://www.instagram.com/theweekly_magazine/reel/Dh_x-1/'), 'Dh_x-1'); assert.equal(postKey('https://example.com/p/abc'), '')
})
test('영상 대본과 팝업 자료에 있는 사실로는 저절로 답함', () => {
  const plan = planFacts({ blocks: [{ say: '방탄소년단은 둥근 응원봉이에요.' }, { say: '예약해야 해요.', card: { kind: 'when', open: '2026-12-15', until: '2026-12-27', hours: '매일 12:00~20:00', book: '예약 필요' } }, {}] })
  assert.match(plan, /방탄소년단/); assert.match(plan, /기간 2026-12-15 ~ 2026-12-27, 운영 매일 12:00~20:00, 예약 필요/); assert.equal(planFacts(null), '')
  const rows = [{ starts: '2026-12-18', ends: '2027-01-03', doc: { title: '탑토이(TOP TOY) 팝업', region: '잠실', address: '서울 송파구 올림픽로 300' } }]
  const facts = popupFacts(rows, '잠실에 탑토이가 왔어요')
  assert.match(facts, /올림픽로 300/)
  // 이름만 같고 지역이 다르면 다른 팝업일 수 있다
  assert.equal(popupFacts(rows, '성수 탑토이 팝업'), '')
  const say = (f?: string) => verdicts('{"answers":[{"n":1,"act":"reply","reply":"송파구 올림픽로 300이에요.","reason":""}]}', [{ post_text: '잠실에 탑토이', body: '어디예요?', facts: f }])[0]
  assert.equal(say(facts).redo, undefined); assert.ok(say().redo); assert.doesNotMatch(say().reply, /300/)
})
test('기사에서 찾은 답은 근거 문장을 확인했을 때만, 한 곳뿐이면 출처를 밝힘', () => {
  const a = { url: 'https://a.co.kr/1', outlet: '가', date: '', quote: '투모로우바이투게더 등 14개 팀의 응원봉을 전시한다' }, b = { ...a, url: 'https://www.b.com/2', quote: '참여 팀은 방탄소년단, 투모로우바이투게더다' }
  const pages = { [a.url]: `앞 ${a.quote}. 뒤`, [b.url]: `앞 ${b.quote}. 뒤`, 'https://www.a.co.kr/9': a.quote }
  const go = (reply: string, proofs: typeof a[], read: Record<string, string> = pages) => lookVerdict(found({ answers: [{ n: 1, reply, reason: '', proofs }] }, 1)[0], read, '용산 팝업')
  assert.deepEqual(go('네, 투바투 응원봉도 있어요.', [a, b]), { status: '답글 준비', reply: '네, 투바투 응원봉도 있어요.', reason: '확인한 곳: a.co.kr, b.com', care: '' })
  for (const one of [go('있어요.', [a]), go('있어요.', [a, { ...a, url: 'https://www.a.co.kr/9' }]), go('있어요.', [b, a], { [a.url]: pages[a.url] })]) assert.deepEqual([one.status, one.reply], ['답글 준비', '가에 따르면 있어요.'])
  assert.equal(go('네, 투바투도 있어요.', [a]).reply, '가에 따르면 투바투도 있어요.')
  assert.equal(go('Yes, they are.', [a]).reply, 'According to 가: Yes, they are.')
  assert.equal(go('있어요.', [a, b], {}).status, '사람 확인')
  // 확인한 문장에 없는 숫자
  assert.equal(go('한강대로 42예요.', [a, b]).status, '사람 확인'); assert.equal(go('14개 팀이 있어요.', [a, b]).status, '답글 준비')
  assert.equal(go('', []).status, '사람 확인'); assert.equal(lookVerdict(null, {}, '').status, '사람 확인')
  assert.deepEqual(found('x', 2), [null, null])
  // 확인 못 한 근거는 까닭을 적어 한 번 더 찾게 한다
  const list = (proofs: typeof a[]) => found({ answers: [{ n: 1, reply: '있어요.', reason: '', proofs }] }, 1)
  assert.equal(lookAgain(list([a, b]), pages), '')
  assert.equal(lookAgain(list([a, b]), { [a.url]: pages[a.url] }), '')
  assert.equal(lookAgain(list([b]), {}), '1번: https://www.b.com/2 열리지 않음')
  assert.equal(lookAgain(list([b]), { ...pages, [b.url]: '다른 글' }), '1번: https://www.b.com/2 그 문장이 본문에 없음'); assert.equal(lookAgain(list([]), pages), '1번: 근거가 없음')
})
test('찾아볼 물음은 못 찾으면 준비해 둔 글로 답하고 사람에게도 남김', () => {
  const [v] = verdicts('{"answers":[{"n":1,"act":"look","reply":"참여 팀은 아직 확인된 안내를 찾지 못했어요.","reason":"참여 팀"}]}', [{ post_text: '', body: '투바투는??' }])
  const { look, ...first } = v
  assert.equal(look, true)
  assert.deepEqual(settle(first, { status: '답글 준비', reply: '네, 있어요.', reason: '확인한 곳: a, b', care: '' }), { status: '답글 준비', reply: '네, 있어요.', reason: '확인한 곳: a, b', care: '' })
  const miss = settle(first, null)
  assert.deepEqual([miss.status, miss.reply], ['답글 준비', '참여 팀은 아직 확인된 안내를 찾지 못했어요.']); assert.match(miss.care, /찾지 못했습니다/)
})
