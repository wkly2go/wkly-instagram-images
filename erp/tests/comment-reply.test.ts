import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { answerByRule, answeredBy, answerLeft, careOf, fallback, found, isQuestion, judgeRequest, lookAgain, lookVerdict, MAP_DM, mapReply, openHour, planFacts, popupFacts, postKey, readInstagram, readYoutube, replyProblem, settle, skipReason, verdicts, wantsMap } from '../supabase/functions/comment-reply/rules.ts'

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

const TODAY = '2026-12-30'
const SHOW = { post_text: '가나다 개인전 바람\n2026.12.18 - 2027.2.28\n11:00-19:00 (입장 마감 18:30), 월요일 휴관\n서울 마포구 예시로 65, 3-5층\n무료 관람\n\n#예시', facts: '' }
const PAST = { post_text: '예시 과자 팝업, 성수', facts: '예시 과자\n주소 서울 성동구 예시길 12\n기간 2026-12-15 ~ 2026-12-27\n운영 매일 12:00~20:00\n예약 사전 예약 필수' }
const ruled = (body: string, more = {}) => answerByRule({ ...SHOW, body, ...more }, TODAY)
test('규칙으로 답하기: 날짜 · 장소 · 시간 · 예약 · 입장료는 우리 자료로, AI를 부르지 않는다', () => {
  for (const [body, want] of [
    ['언제까지 해요?', '2월 28일까지 열려요.'], ['위치 알려주세요', '서울 마포구 예시로 65, 3-5층에서 열려요.'], ['운영시간이 어떻게 되나요?', null], ['운영 시간 궁금해요', '운영 시간은 이렇게 안내돼 있어요. 11:00-19:00 (입장 마감 18:30), 월요일 휴관'],
    ['입장료 있나요?', '무료로 들어갈 수 있어요.'], ['어디서 언제까지 하나요?', '2월 28일까지 열려요. 서울 마포구 예시로 65, 3-5층에서 열려요.'],
  ] as const) if (want) { const v = ruled(body); assert.equal(v?.reply, want, body); assert.equal(answeredBy(v!), '자료로 답함'); assert.equal(v!.care, '') }
  const open = { ...PAST, facts: PAST.facts.replace('2026-12-27', '2027-01-10') }
  assert.match(answerByRule({ ...open, body: '예약해야 하나요?' }, TODAY)!.reply, /예약하고 가셔야/)
  assert.equal(answerByRule({ ...open, facts: open.facts.replace('사전 예약 필수', '없이 입장'), body: '예약 필수인가요?' }, TODAY)!.reply, '예약 없이 들어갈 수 있어요.')
  assert.equal(answerByRule({ ...PAST, body: '언제부터 하나요?' }, '2026-12-10')!.reply, '12월 15일부터 12월 27일까지 열려요.')
  // 자료에 없거나, 둘로 갈리거나, 다른 것을 묻는 말은 지어내지 않는다
  for (const body of ['예약해야 하나요?', '주차 되나요?', '홍대점은 언제까지 해요?', '굿즈는 어디서 사요?', '오늘도 하나요?', '크리스마스에도 여나요?']) assert.equal(ruled(body), null, body)
  assert.equal(answerByRule({ post_text: '성수 팝업 둘\n12월 4일 ~ 12월 31일\n12월 9일 ~ 1월 5일', body: '언제까지 해요?' }, TODAY), null)
  assert.equal(answerByRule({ post_text: '성수의 새 공간', body: '위치가 어디예요?' }, TODAY), null)
})
test('규칙으로 답하기: 끝난 팝업은 가 보라고 하지 않는다', () => {
  for (const body of ['언제까지 해요?', '위치 알려주세요', '예약해야 하나요?', '가보고 싶다', '@friend_a']) {
    const v = answerByRule({ ...PAST, body }, TODAY)
    assert.ok(v?.reply, body); assert.doesNotMatch(v!.reply, /열려요|들러|가 보셔|예약하고/, body)
  }
  assert.match(answerByRule({ ...PAST, body: '언제까지 해요?' }, TODAY)!.reply, /12월 27일에 끝났어요/)
})
test('규칙으로 답하기: 고맙다는 말 · 이모지 · 친구 · 칭찬은 짧게, 문의와 불만은 답하고 챙길 것에', () => {
  for (const body of ['감사합니다!', '❤️', '🫰', '@friend_a @friend_b', '너무 예쁘다', '성수 리스트 저장해둘게요!', 'Amazing work.. 🔥🔥🔥', '가보고 싶다 🎄']) { const v = ruled(body); assert.equal(v?.status, '답글 준비', body); assert.equal(v!.care, '', body); assert.equal(replyProblem(v!.reply, SHOW.post_text), null) }
  for (const [body, care] of [['사진이랑 달라서 실망했어요', /불만/], ['대관 문의드려요', /문의/], ['제 얼굴 나왔는데 내려주세요', /권리/]] as const) { const v = ruled(body); assert.ok(v?.reply, body); assert.match(v!.care, care) }
  assert.equal(ruled('욕설 씨발')!.status, '숨김 권함'); assert.equal(ruled('맞팔해요~')!.reply, ''); assert.equal(ruled('지하철 출구 시발역 근처인가요?')?.status ?? '', '')
  assert.equal(ruled('감사합니다', { followup: true })!.status, '넘어감') // 고맙다고 끝낸 대화
  assert.equal(ruled('사람 별로 없나요?'), null); assert.equal(ruled('완전 동의해요'), null)
})
test('규칙으로 답하기: 다른 것을 묻거나 뜻이 갈리면 자료에서 엉뚱한 답을 꺼내지 않는다', () => {
  for (const body of ['휴관 언제예요?', '입장 마감 언제예요?', '작가 인터뷰 언제 해요?', '작품 어디서 사요?', '어디 브랜드예요?', '예약 어디서 해요?', '도움 안돼요', '예쁘지 않네요', '👎', '😡', 'Love it but too crowded', '도서 대출 되나요?', '조명이 꺼져 있던데요', '출시발표 언제예요?']) assert.equal(ruled(body), null, body)
  assert.equal(ruled('언제 끝나요?')?.reply, '2월 28일까지 열려요.'); assert.equal(ruled('가보고 싶은데 언제까지 하나요?')?.reply, '2월 28일까지 열려요.')
  for (const body of ['고양이 새끼 귀여워요', '뒤져보니 좋네요', '언제나 좋네요', '눈물 나요 너무 예뻐요']) assert.equal(ruled(body)?.status, '답글 준비', body)
  assert.equal(ruled('이 새끼 뭐야')?.status, '숨김 권함')
  const of = (line: string, body: string) => answerByRule({ post_text: `가나다 팝업\n${line}\n#예시`, body }, TODAY), term = '기간 2026.12.18 - 2027.1.28\n'
  for (const [line, body] of [[`${term}사전예약 시 굿즈 증정`, '예약해야 하나요?'], [`${term}주말만 사전 예약 필수`, '예약해야 하나요?'], [`${term}36개월 미만 무료입장`, '무료예요?'], [`${term}도슨트 14:00-15:00`, '운영 시간 궁금해요'], ['사전 예약 기간 12.10 - 12.20', '언제까지 해요?'], ['할인 이벤트 12/25 ~ 1/3', '언제까지 해요?']]) assert.equal(of(line, body), null, line)
  assert.match(of('2027.1.18 - 2027.1.28', '가고 싶다')!.reply, /1월 18일부터 1월 28일까지/)
  assert.equal(isQuestion('겨우 찾았어요'), false); assert.equal(isQuestion('예뻐서 눈물 나요'), false); assert.equal(isQuestion('멋진 곳 어디예요'), true)
})
test('AI를 쓸 수 없으면 정해 둔 글로 답하고 사람에게 남긴다', () => {
  const q = answerLeft({ ...SHOW, body: '주차 되나요?' })
  assert.equal(q.status, '답글 준비'); assert.match(q.reply, /공식/); assert.match(q.care, /찾지 못했습니다/); assert.equal(answeredBy(q), '정해 둔 글로 답함')
  assert.equal(answeredBy({ reply: '네', reason: '확인한 곳: a.kr' }), 'AI가 찾아 답함'); assert.equal(answeredBy({ reply: '네', reason: '', sent_by: 'x' }), '팀원이 답함')
  for (const body of ['Que artista tan maravilloso', '비싸서 못 가겠다', '음']) { const v = answerLeft({ ...SHOW, body }); assert.ok(v.reply && v.care, body) }
  assert.match(answerLeft({ ...SHOW, body: '여기 구리다' }).reply, /담당자|의견/)
})
test('서버: 규칙이 AI보다 먼저이고, 자료에 없는 물음만 하루 몫 안에서 찾으며, 답글은 한 번만 단다', () => {
  const src = readFileSync(new URL('../supabase/functions/comment-reply/index.ts', import.meta.url), 'utf8'), j = src.slice(src.indexOf('async function judge'), src.indexOf('// ── 달기'))
  assert.ok(j.indexOf('answerByRule(') < j.indexOf('closed(asked)') && j.indexOf('closed(asked)') < j.indexOf('decide(rest'))
  assert.equal(j.match(/closed\(true\)/g)?.length, 1); assert.match(j, /isQuestion\(r\.body\)\) far\(/); assert.match(j, /LOOK_DAY - looks\.n/)
  assert.match(src, /'check'\) return json\(await run\(true\)\)/); assert.match(src, /return json\(await run\(\)\)/)
  assert.equal(src.match(/\/replies`/g)?.length, 1); assert.doesNotMatch(src, /method: 'DELETE'/)
})
test("'지도' 댓글: 그 말뿐일 때만 메시지를 보내고, 보낸 것이 확실할 때만 보냈다고 답한다", () => {
  for (const b of ['지도', ' 지도! ', '지도요', '지도 주세요🙏', '@theweekly_magazine 지도', '팝업지도 보내주세요', '지도 부탁드려요~']) assert.equal(wantsMap(b), true, b)
  for (const b of ['지도에서 어디예요?', '지도 어디서 봐요?', '지도가 예뻐요', '지도 교수님', '지도 필요없어요', '성수', '지도?']) assert.equal(wantsMap(b), false, b)
  assert.match(mapReply(true).reply, /메시지로 보냈어요/); assert.doesNotMatch(mapReply(false).reply, /메시지/)
  for (const on of [true, false]) assert.equal(answeredBy(mapReply(on)), '정해 둔 글로 답함')
  assert.ok(new TextEncoder().encode(MAP_DM).length < 1000)
})
