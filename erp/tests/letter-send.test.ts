// 확인한 레터를 월요일 10시에 보내기 (2026-12-31) — 보내는 곳은 모두 가짜. 이 시험에서 진짜 메일이 나갈 길은 없다.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyLetter } from '../src/lib/studio/letter.ts'
import { canBook, letterHash, letterMail } from '../src/lib/studio/letterSend.ts'
import { letterProblem, mailFor, onTime, sendLetter, UNSUB, type Deps, type Letter, type Person } from '../supabase/homepage/wkly-letter/send.ts'

const ISSUE = '2027-01-04', TEN = Date.parse('2027-01-04T10:00:00+09:00')
const doc = { ...emptyLetter(ISSUE), subject: '예시 제목', preview: '미리 보는 글', lead: '여는 글이다.' }
const m = letterMail(doc, ISSUE), letter: Letter = { issue: ISSUE, ...m }
const person = (id: number, notice = false): Person => ({ id, email: `p${id}@reader.example`, token: `00000000-0000-4000-8000-00000000000${id}`, consent_at: '2026-12-28T02:24:56Z', notice })
function fake(people: Person[], answer: (id: number) => number, now = TEN) {
  const posts: { key: string; body: ReturnType<typeof mailFor> }[] = [], marks: [number, string, string | null, boolean][] = []
  const d: Deps = {
    now: () => now, claim: async () => people, wait: async () => undefined, from: 'THE WEEKLY <x@example.com>', self: 'https://home.example/f',
    mark: async (_i, id, status, _r, error, notice) => { marks.push([id, status, error, notice]) },
    count: async () => ({ readers: people.length, notice: 0, sent: marks.filter(x => x[1] === '보냄').length, failed: marks.filter(x => x[1] === '실패').length, left: 0 }),
    post: async (h, body) => { posts.push({ key: h['Idempotency-Key'], body: body as ReturnType<typeof mailFor> }); const s = answer(posts.length); if (!s) throw new Error('timeout'); return { status: s, id: 'r' } },
  }
  return { d, posts, marks }
}

test('그 호의 월요일 10시대가 아니면 아무것도 나가지 않음', async () => {
  for (const at of ['2027-01-04T09:59:59+09:00', '2027-01-04T11:00:00+09:00', '2027-01-05T10:10:00+09:00', '2027-01-11T10:10:00+09:00']) {
    const f = fake([person(1)], () => 200, Date.parse(at))
    await assert.rejects(sendLetter(letter, f.d), /time/); assert.equal(f.posts.length, 0)
  }
  assert.equal(onTime('2027-01-05', Date.parse('2027-01-05T10:10:00+09:00')), false)
})
test('사람마다 자기 수신 거부 주소, 한 통에 한 사람, 같은 번호로만 다시', async () => {
  const f = fake([person(1, true), person(2)], () => 200)
  assert.equal((await sendLetter(letter, f.d)).sent, 2)
  assert.deepEqual(f.posts.map(p => p.key), [`letter-${ISSUE}-1`, `letter-${ISSUE}-2`])
  const [a, b] = f.posts.map(p => p.body)
  assert.deepEqual([a.to, b.to], [['p1@reader.example'], ['p2@reader.example']])
  for (const [x, id] of [[a, 1], [b, 2]] as const) {
    assert.ok(!x.html.includes(UNSUB) && !x.text.includes(UNSUB))
    assert.equal(x.html.split(`?unsub=${person(id).token}`).length - 1, 2)
    assert.ok(x.text.includes(`?unsub=${person(id).token}`)); assert.equal(x.headers['List-Unsubscribe'], `<https://home.example/f?u=${person(id).token}>`)
    assert.ok(x.subject.startsWith('(광고) '))
  }
  // 동의 결과는 아직 알리지 않은 사람에게만
  assert.ok(a.html.includes('2026년 12월 28일 이메일 광고 수신에 동의') && a.text.includes('광고 수신 동의 처리 결과')); assert.ok(!b.html.includes('동의 처리 결과'))
  assert.deepEqual(f.marks, [[1, '보냄', null, true], [2, '보냄', null, false]])
})
test('답을 못 받으면 보냄으로 적지 않고, 주소 문제만 끝난 실패로, 한도에 닿으면 멈춤', async () => {
  const f = fake([1, 2, 3, 4].map(i => person(i)), n => [0, 422, 429, 200][n - 1])
  await sendLetter(letter, f.d)
  assert.deepEqual(f.marks.map(x => x.slice(0, 3)), [[1, '대기', 'resend 0'], [2, '실패', 'resend 422'], [3, '대기', 'resend 429']])
})
test('광고 표시나 수신 거부 자리가 없는 글은 보내지 않음', () => {
  assert.equal(letterProblem(letter), false)
  assert.ok(letterProblem({ ...letter, subject: '예시' })); assert.ok(letterProblem({ ...letter, html: '<p>x</p>' })); assert.ok(letterProblem({ ...letter, text: 'x' })); assert.ok(letterProblem({ ...letter, subject: '(광고) a\nBcc: b' }))
})
test('확인은 월요일 호만 그날 10시 전까지, 글자 하나만 바뀌어도 다른 글', async () => {
  assert.deepEqual([canBook(ISSUE, TEN - 1), canBook(ISSUE, TEN), canBook('2027-01-05', 0)], [true, false, false])
  assert.equal(await letterHash(doc, ISSUE), await letterHash(structuredClone(doc), ISSUE)); assert.notEqual(await letterHash(doc, ISSUE), await letterHash({ ...doc, lead: '여는 글이다' }, ISSUE))
  assert.ok(m.text.startsWith('여는 글이다.') && m.text.includes('더위클리컴퍼니 주식회사'))
})
