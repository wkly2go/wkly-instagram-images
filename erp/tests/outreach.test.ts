// 섭외 자동화 규칙: 메일 주소 · 찾은 팝업 확인 · 요청 메일 · 답 읽기 (outreach/rules.ts). 이름과 주소는 모두 지어낸 것
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { askDm, askMail, decide, foundIssue, fresh, handleOf, homeNew, mailOk, mailOn, mailText, mentions, readRequest, sameSender, samePopup, toRead, visitDay, type FoundPopup } from '../supabase/functions/outreach/rules.ts'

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
test('요청 메일: 이미지 · 인터뷰 · 현장 취재를 한 통에, 갈 금요일이 없으면 현장 취재를 묻지 않는다', () => {
  const visit = visitDay('2026-12-29', doc.start, doc.end, ['2027-01-01'])
  assert.equal(visit, '2027-01-08')
  assert.equal(visitDay('2026-12-29', '2026-12-20', '2027-01-07', ['2027-01-01']), null)
  const a = askMail({ doc, visit }), b = askMail({ doc, visit: null, home: 'https://www.thewklyn.com/schedule/?idx=1' })
  assert.match(a.subject, /서면 인터뷰, 이미지 사용 허가, 현장 방문 촬영 문의 - 가나다상점 겨울 팝업$/)
  assert.match(a.body, /1월 8일\(금\)/); assert.match(a.body, /1월 5일\(화\)까지/)
  assert.match(a.body, /더 받지 않으시려면/); assert.doesNotMatch(a.body, /@성수/)
  assert.doesNotMatch(b.body, /현장 방문/); assert.match(b.body, /idx=1/)
})
test('팝업순례에 올린 곳: 올린 주소와 내릴 수 있다는 말을 먼저 적고, 거절하면 내리라고 알린다', () => {
  const tour = 'https://www.instagram.com/p/tour/', m = askMail({ doc, visit: null, tour })
  assert.match(m.subject, /팝업순례 소개와 이미지 사용 허가, 서면 인터뷰 문의/)
  assert.ok(m.body.indexOf(tour) < m.body.indexOf('2. 서면 인터뷰 요청')); assert.match(m.body, /바로 내리거나 고치겠습니다/); assert.doesNotMatch(m.body, /소개하려고 합니다/)
  assert.ok(askDm(doc, tour).includes(tour)); assert.ok(askDm(doc, tour).length < 1000)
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

test('DM 글: 1,000자를 넘지 않고 세 가지를 모두 묻는다', () => {
  const t = askDm(doc)
  assert.ok(t.length < 1000); for (const w of ['이미지', '인터뷰', '사진과 영상', '가나다상점 겨울 팝업']) assert.ok(t.includes(w), w)
})
