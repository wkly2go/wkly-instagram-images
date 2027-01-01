// 섭외 자동화 규칙: 메일 주소 · 찾은 팝업 확인 · 요청 메일 · 답 읽기 (outreach/rules.ts). 이름과 주소는 모두 지어낸 것
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { hasExample } from '../src/lib/mailExample.ts'
import { askDm, askMail, contactPages, decide, each, foundIssue, fresh, handleOf, homeNew, mailIn, mailOk, mailOn, mailText, mentions, peek, pickTalks, readByRule, readReply, readRequest, sameSender, samePopup, searchWords, talkDays, toRead, type Ask, type FoundPopup } from '../supabase/functions/outreach/rules.ts'

const doc = { title: '가나다상점 겨울 팝업 @성수', venue: '성수 라마바홀', start: '2027-01-02', end: '2027-02-10' }
test('메일 주소: 쪽에 그대로 적힌 회사 창구만 쓴다', () => {
  assert.ok(mailOk('press@ganada.example.kr'))
  for (const v of ['noreply@ganada.co.kr', 'privacy@ganada.co.kr', 'recruit@ganada.co.kr', 'a b@c.kr', 'x@y']) assert.ok(!mailOk(v), v)
  assert.ok(mailOn('<a href="mailto:Press@ganada.co.kr">문의</a>', 'press@ganada.co.kr'))
  assert.ok(mailOn('press[at]ganada.co.kr', 'press@ganada.co.kr'))
  assert.ok(!mailOn('express@ganada.co.kr', 'press@ganada.co.kr')) // 다른 주소의 일부
  assert.ok(!mailOn('press@ganada.co.krx', 'press@ganada.co.kr'))
})
test('같은 팝업: 흔한 말만 겹치면 다른 팝업', () => {
  assert.ok(mentions(doc.title, 'Re: 가나다상점 겨울 팝업 이미지'))
  assert.ok(!mentions(doc.title, '성수 팝업 스토어 안내'))
  assert.ok(samePopup(doc, { title: '가나다상점 겨울', start: '2027-01-03' }))
  assert.ok(!samePopup(doc, { title: '바사아 팝업', start: '2027-01-02' }))
})
test('찾은 팝업: 이름과 기간이 근거 쪽 하나에 다 있어야 넣는다', () => {
  const url = 'https://ganada.co.kr/notice', quote = '가나다상점 겨울 팝업을 1월 2일부터 2월 10일까지 엽니다'
  const f: FoundPopup = { ...doc, address: '서울 성동구 연무장길 1', tag: '', hours: '', official: url, instagram: '', email: '', email_url: '', proofs: [{ url, quote }] }
  assert.equal(foundIssue(f, { [url]: `소식 ${quote}.` }, '2026-12-27'), '')
  assert.match(foundIssue(f, { [url]: '없는 쪽' }, '2026-12-27'), /근거 문장/)
  assert.match(foundIssue({ ...f, end: '2027-02-20' }, { [url]: quote }, '2026-12-27'), /기간/)
  assert.match(foundIssue({ ...f, proofs: [{ url: 'https://popga.co.kr/1', quote }] }, { 'https://popga.co.kr/1': quote }, '2026-12-27'), /근거 문장/)
  assert.match(foundIssue({ ...f, start: '2027-03-01', end: '2027-04-01' }, { [url]: quote }, '2026-12-27'), /멉니다/)
})
const days = { reply: '2027-01-25', post: '2027-02-03' }, tour = 'https://www.instagram.com/p/tour/'
test('요청 메일: 확인받은 차례 그대로, 현장 촬영과 인터뷰지 링크는 넣지 않는다', () => {
  const a = askMail({ doc: { ...doc, instagram: 'https://www.instagram.com/ganada/' }, tour, talk: true, days }), at = (w: string) => { const i = a.body.indexOf(w); assert.ok(i >= 0, w); return i }
  assert.equal(a.subject, '[더위클리] 가나다상점 겨울 팝업 큐레이션 콘텐츠 서면 인터뷰 및 이미지 사용 허가 요청')
  const order = ['[제작 콘텐츠 예시]', '[서면 인터뷰 진행 방식]', '[수령 및 발행 일정]', '[이미지 사용 허가 요청]', '[사진 자료 요청]', '[더위클리 채널]'].map(at)
  assert.deepEqual(order, [...order].sort((x, y) => x - y))
  assert.ok(hasExample(a.body)); at('(성수 라마바홀, 1/2~2/10)'); at('1월 25일(월)까지'); at('2월 3일(수)'); at('브랜드 측 일정에 맞춰 조정'); at('(@ganada)'); at(tour); at('먼저 소개')
  assert.doesNotMatch(a.body, /현장 (방문|촬영)|forms\.gle|docs\.google|@성수/)
})
test('이미지만 묻는 메일에는 인터뷰 이야기가 없다', () => {
  const m = askMail({ doc, tour, talk: false, days })
  assert.equal(m.subject, '[더위클리] 가나다상점 겨울 팝업 이미지 사용 허가 요청')
  assert.doesNotMatch(m.body, /인터뷰|발행 일정|예시 이미지/); assert.ok(m.body.includes(tour))
})
test('인터뷰 일정: 다섯 주 뒤 수 · 목 · 금에 한 편씩, 답은 앞주 월요일', () => {
  assert.deepEqual(talkDays('2026-12-30'), days)
  assert.deepEqual(talkDays('2026-12-30', 4), { reply: '2027-02-01', post: '2027-02-10' })
  assert.equal(talkDays('2026-12-30', 1, ['2027-02-03']).post, '2027-02-04')
  assert.equal(talkDays('2026-12-30', 1, ['2027-01-25']).reply, '2027-01-26')
})
test('인터뷰 대상: 같은 잣대의 검색량으로 위에서 열 곳, 못 잰 곳과 앞서 물은 곳은 이미지만', () => {
  assert.deepEqual(searchWords('가나다 홀리데이 팝업 - 겨울 이야기 @성수'), ['가나다팝업'])
  assert.deepEqual(searchWords('라마 바사 특별전'), ['라마전시', '바사전시', '라마바사전시'])
  const list = Array.from({ length: 14 }, (_, i) => ({ id: `p${i}`, title: `브랜드${'가나다라마바사아자차카타파하'[i]} 팝업`, had: i === 1 }))
  const vol = Object.fromEntries(list.slice(0, 13).map((p, i) => [searchWords(p.title)[0], 1000 - i])), got = pickTalks(list, vol)
  assert.deepEqual([got.p0.rank, got.p0.talk, got.p1.rank, got.p1.talk, got.p9.talk, got.p10.talk], [1, true, 2, false, true, false])
  assert.deepEqual([got.p13.volume, got.p13.rank, got.p13.talk, got.p13.of], [null, null, false, 14])
  assert.equal(Object.values(got).filter(p => p.talk).length, 9)
})
test('팝업순례에 올린 곳이 이미지를 거절하면 내리라고 알린다', () => {
  const no = { answer: '거절' as const, quote: '' }, r = { answers: { image: no, interview: { answer: '' as const, quote: '' }, visit: { answer: '' as const, quote: '' } }, credit: '', stop: false, auto: false, summary: '' }, none = { image: '' as const, interview: '' as const, visit: '' as const }
  assert.match(decide(none, r, true, true).needs, /내리거나/); assert.equal(decide(none, r, true).needs, '')
})
test('답 읽기: 인용된 우리 글을 허락으로 읽지 않는다', () => {
  assert.equal(fresh('확인해 보겠습니다.\n\n2026년 12월 29일 (화) 오전 10:03, 더위클리 <a@b.kr>님이 작성:\n> "사용 가능"이라고만 회신'), '확인해 보겠습니다.')
  assert.equal(fresh('네\n-----Original Message-----\nFrom: x\n사용 가능'), '네')
  assert.equal(mailText('<div>이미지<br>가능합니다</div><blockquote>"사용 가능"이라고만</blockquote>').trim(), '이미지\n가능합니다')
  const no = { answer: '말 없음', quote: '' }, v = { image: { answer: '허락', quote: '이미지 사용 가능합니다' }, interview: { answer: '허락', quote: '없는 문장' }, visit: { answer: '거절', quote: '촬영은 어렵습니다' }, credit: '', stop: false, auto: false, summary: '답' }
  const text = '이미지 사용 가능합니다. 촬영은 어렵습니다.', r = toRead(v, text, ['image', 'interview', 'visit'])!
  assert.deepEqual([r.answers.image.answer, r.answers.interview.answer, r.answers.visit.answer], ['허락', '조건', '거절']) // 근거가 없으면 사람이
  assert.equal(toRead(v, text, ['image'])!.answers.visit.answer, '') // 묻지 않은 것
  const before = { image: '', interview: '', visit: '' } as const
  assert.equal(decide(before, r, true).given.image, '허락')
  assert.match(decide(before, r, true).needs, /인터뷰/)
  assert.equal(decide(before, r, false).given.image, '조건') // 다른 주소에서 온 허락
  assert.match(decide(before, toRead({ ...v, image: no, interview: no, visit: no }, text, ['image'])!, true).needs, /찾지 못했습니다/)
  assert.match(decide({ ...before, image: '허락' }, toRead({ ...v, image: { answer: '거절', quote: '촬영은 어렵습니다' } }, text, ['image'])!, true).needs, /거절/)
  assert.match(readRequest('가', ['image'], 'x'), /이미지 사용/)
})
test('보낸 곳: 회사 메일은 같은 회사, 무료 메일은 같은 주소만', () => {
  assert.ok(sameSender('Kim@ganada.co.kr', 'press@ganada.co.kr'))
  assert.ok(!sameSender('other@gmail.com', 'press@gmail.com'))
  assert.ok(!sameSender('a@evil-ganada.co.kr', 'press@ganada.co.kr'))
  assert.equal(handleOf('https://www.instagram.com/Ganada.shop/?hl=ko'), 'ganada.shop')
})

test('홈페이지 팝업: 없는 것만 넣고, 앞서 물어본 브랜드 · 축제 · 곧 끝나는 것은 뺀다', () => {
  const p = (title: string, x = {}) => ({ title, region: '성수팝업', start: '2026-12-20', end: '2027-01-20', hours: null, address: '서울 성동구 예시로 1', venue: '예시홀', instagram: 'https://www.instagram.com/ganada/', ...x })
  const got = homeNew([p('가나다 팝업 @성수'), p('라마바 X 사아자 팝업'), p('CUBE 전시'), p('겨울 등불 축제', { region: '페스티벌' }), p('끝나는 팝업 하나', { end: '2026-12-29' }), p('차카타 팝업')], [{ title: '차카타 팝업 - 첫 문', start: '2026-12-20' }], ['라마바', 'CU'], '2026-12-27')
  assert.deepEqual(got.map(d => d.title), ['가나다 팝업 @성수', 'CUBE 전시'])
  assert.equal(got[0].contact, '')
  assert.equal(got[0].region, '성수')
})

test('DM 글: 1,000자를 넘지 않고 메일과 같은 것만 묻는다', () => {
  const a = askDm(doc, tour, true), b = askDm(doc, tour, false)
  assert.ok(a.length < 1000); assert.ok(a.includes(tour) && b.includes(tour)); assert.match(a, /서면 인터뷰/); assert.doesNotMatch(b, /인터뷰/); assert.doesNotMatch(a, /현장/)
  assert.equal(fresh(`네, 사용 가능합니다.\n${a}`).includes('어려우시면'), false)
})

const THREE: Ask[] = ['image', 'interview', 'visit']
const ruled = (text: string, asked = THREE) => { const r = readByRule(text, asked); return r && [r.answers.image.answer, r.answers.interview.answer, r.answers.visit.answer].join('/') }
test('규칙으로 답 읽기: 짧고 분명한 답만 읽고, 나머지는 사람이나 AI에게 넘긴다', () => {
  for (const [text, want] of [
    ['사용 가능', '허락//'], ['안녕하세요.\n사용 가능합니다.\n감사합니다.', '허락//'], ['네, 이미지 사용 가능합니다!', '허락//'], ['안녕하세요, 가나다상점 홍보팀입니다.\n이미지 사용하셔도 됩니다.\n감사합니다.\n홍길동 드림\nTel. 02-000-0000', '허락//'],
    ['모두 가능합니다.', '허락/허락/허락'], ['이미지 사용은 괜찮습니다. 인터뷰는 어렵습니다.', '허락/거절/'], ['1. 서면 인터뷰 진행 가능합니다\n2. 이미지 사용 가능합니다\n3. 현장 촬영은 불가합니다', '허락/허락/거절'],
    ['죄송하지만 이번 인터뷰는 어려울 것 같습니다.', '/거절/'], ['현장 방문 촬영은 허용하지 않습니다.', '//거절'], ['보내 주신 요청은 모두 거절합니다. 양해 부탁드립니다.', '거절/거절/거절'],
  ] as const) assert.equal(ruled(text), want, text)
  // 조건 · 물음 · 흐린 말은 하나도 허락이 되지 않는다
  for (const text of [
    '이미지 사용 가능합니다. 다만 출처를 적어 주세요.', '출처를 표기해 주시면 사용 가능합니다.', '이미지는 3장까지 사용 가능합니다.', '행사 기간 동안만 사용 가능합니다.', '게시 전 사전 확인이 필요합니다.', '사용 가능합니다. 올리기 전에 시안을 보내 주세요.',
    '사용 가능합니다. 비용은 어떻게 되나요?', '담당자에게 전달하겠습니다.', '내부 검토 후 회신드리겠습니다.', '네, 좋습니다.', '가능할 것 같습니다.', '홈페이지에만 사용 가능합니다.', '로고를 제외하고 사용 가능합니다.', '원본을 바꾸지 않는 경우 사용 가능합니다.',
    '이미지 사용 가능합니다. 이전에 드린 파일은 지워 주세요.', '저희 대표 상품은 이미지가 아닙니다.', '이미지 사용 가능합니다. 이미지 사용은 어렵습니다.', '사용 가능합니다.\n감사합니다.\n추신: 단, 한 장만요.', '가능합니다.', '홈페이지 사용 가능합니다.', '로고 사용은 불가합니다.', '플래시 촬영은 불가합니다.', '1월 8일 방문 가능합니다.', '원본 이미지는 사용이 어렵습니다.', '',
  ]) assert.equal(ruled(text), null, text)
  // 물은 것 말고 다른 말이 남거나 뜻이 엇갈리면 사람이 읽는다
  for (const text of ['첨부 이미지는 사용 가능합니다.', '공개된 이미지는 사용 가능합니다.', '포스터 말고 사진은 사용 가능합니다.', '이미지 사용은 가능하나 인터뷰는 어렵습니다.', '촬영은 사양하고 이미지 사용은 가능합니다.', '당일 방문은 어렵습니다.', '지금은 인터뷰가 어렵습니다.', '내부 논의 중입니다.\n\n본 회신은 자동 응답 메일입니다.']) assert.equal(readByRule(text, THREE), null, text)
  for (const text of ['내일 통화 가능합니다.', '저희 굿즈 협찬도 가능합니다.']) assert.equal(readByRule(text, ['image']), null, text)
  assert.equal(ruled('인터뷰와 이미지 사용 모두 가능합니다.'), '허락/허락/')
  for (const text of ['이미지 사용 가능합니다.\n수신거부를 원하시면 여기를 눌러 주세요', '먼저 연락하지 않아 죄송합니다. 사용 가능합니다.']) assert.notEqual(readByRule(text, THREE)?.stop, true, text)
  assert.equal(readByRule('앞으로 메일을 보내지 말아 주세요.', THREE)?.stop, true)
  assert.equal(readByRule('부재중입니다. 이 메일은 자동 회신입니다.', THREE)?.auto, true)
  assert.equal(readByRule('휴가로 자리를 비운 사람이 많아 답이 늦었습니다.', THREE), null) // 자동 회신으로 버리지 않음
  assert.equal(ruled('가능합니다.', ['image']), '허락//')
  assert.match(readByRule('이미지 사용 가능합니다.', THREE)!.answers.image.quote, /이미지 사용 가능합니다/)
  assert.equal(decide({ image: '', interview: '', visit: '' }, readByRule('사용 가능합니다.', THREE)!, false).given.image, '조건') // 다른 주소에서 온 답
})
test('AI가 막혀도 받은 답은 기록하고 다음 메일로 넘어간다', async () => {
  const kept: string[] = [], bad: string[] = []
  let asked = 0
  const ai = async () => { asked++; throw new Error('AI 한도') }
  await each(['내부에서 이야기해 보겠습니다', '사용 가능합니다', '깨진 메일', '모두 어렵습니다'], async text => {
    if (text === '깨진 메일') throw new Error('못 읽음')
    const r = await readReply(text, THREE, ai)
    kept.push(r ? r.summary : `사람이: ${text}`)
  }, e => { bad.push((e as Error).message) })
  assert.deepEqual(kept, ['사람이: 내부에서 이야기해 보겠습니다', '이미지 사용 허락', '이미지 사용 거절, 인터뷰 거절, 현장 취재 거절'])
  assert.deepEqual(bad, ['못 읽음']); assert.equal(asked, 1) // 규칙이 읽은 답은 AI에 묻지 않음
  assert.equal(await readReply('', THREE, ai), null); assert.equal(asked, 1)
  assert.equal(peek('문의 010-1234-5678 a.b@ganada.co.kr 로  주세요'), '문의 (전화) (메일) 로 주세요')
})
test('공식 쪽에서 주소 찾기: 그 사이트와 같은 주소의 회사 창구만', () => {
  const page = '<a href="mailto:hong.gildong@ganada.co.kr">홍</a> <a href="mailto:help@ganada.co.kr">도움</a> press[at]ganada.co.kr agency@other.kr marketing@other.kr'
  assert.equal(mailIn(page, 'www.ganada.co.kr'), 'press@ganada.co.kr')
  assert.equal(mailIn(page, 'shop.ganada.co.kr'), 'press@ganada.co.kr')
  assert.equal(mailIn(page, 'evil-ganada.co.kr'), '')
  assert.equal(mailIn('hong.gildong@ganada.co.kr', 'ganada.co.kr'), '') // 사람 이름으로 된 주소
  assert.equal(mailIn('contact@naver.com', 'brand.naver.com'), '') // 여러 회사가 같이 쓰는 곳
  assert.deepEqual(contactPages('<a href="/contact">문의</a><a href="/news">소식</a><a href="https://other.kr/contact">문의</a><a class="x" href="/b"><b>제휴 문의</b></a>', 'https://ganada.co.kr/'), ['https://ganada.co.kr/contact', 'https://ganada.co.kr/b'])
})
test('서버: 찾은 횟수는 실제로 물어본 뒤에만 올리고, 사람이 배포하지 않은 것은 보내지 않는다', () => {
  const src = readFileSync(new URL('../supabase/functions/outreach/index.ts', import.meta.url), 'utf8')
  const c = src.slice(src.indexOf('async function contacts'), src.indexOf('// ── 하루 한 번 새 팝업 찾기'))
  assert.ok(c.indexOf('lookup(') < c.indexOf('await closed()') && c.indexOf('await closed()') < c.indexOf('ask(MAIL_FIND') && c.indexOf('ask(MAIL_FIND') < c.indexOf('tries: r.tries + 1'))
  assert.equal(src.match(/transmitGmail\(/g)?.length, 1); assert.ok(src.indexOf("rpc<Row[]>('outreach_send_take')") < src.indexOf('transmitGmail({'))
  assert.match(src, /if \(!\(await closed\(\)\)\) await step\('found'/)
  // 예시 이미지를 못 받으면 보내지 않은 것으로 되돌아간다
  assert.ok(src.indexOf('await example()') < src.indexOf('before = false\n      const out'))
})

test("팝업 스케줄 '허락하기': 올린 글이 있고 아직 묻지 않은 곳만 누를 수 있다", async () => {
  const { permitStep, sendDay } = await import('../src/lib/studio/permitSend.ts')
  const row = { permit: '요청 전' as const, permit_note: '', links: { home: 'https://www.thewklyn.com/schedule/?bmode=view&idx=7' } as Record<string, string>, starts: '2027-01-01', ends: '2027-01-20' }
  const mail = { popup_id: 'a', stage: '보낼 준비' as const, email: '', stopped: false, after_on: null, send_at: null, sent_at: null, replied_at: null }, day = '2027-01-01'
  const kind = (p = {}, m?: object) => permitStep({ ...row, ...p }, m && { ...mail, ...m }, day).kind
  assert.deepEqual([kind(), kind({}, {}), kind({}, { stage: '보낼 차례' }), kind({}, { stage: '답 기다림', sent_at: day }), kind({}, { stage: '보류' })], ['ask', 'ask', 'wait', 'off', 'off'])
  assert.deepEqual([kind({ permit: '요청함' }), kind({ links: {} }), kind({ ends: '2026-12-31' }), kind({ links: { home: 'https://www.thewklyn.com/schedule' } }), kind({ permit_note: '1월 4일 10시에 따로 나갑니다' }), kind({ links: { ...row.links, tour: 'x' } })], ['none', 'none', 'none', 'off', 'off', 'off'])
  assert.equal(sendDay('2027-01-04T01:00:00Z', Date.parse('2027-01-01T03:00:00Z')).replace(/\u00a0/g, ' '), '1월 4일(월) 10시')
})
