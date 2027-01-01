import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apartHome, homeTodo, letterDue, letterNow, nextReady, readyCounts, readyPermits, readyLine, readySlots, type HomeHeads } from '../src/lib/studio/readyLine.ts'
import { emptyLetter } from '../src/lib/studio/letter.ts'

const today = '2027-01-08' // 금요일
const slot = (id: string, day: string, hm: string, over = {}) => ({ id, day, hm, line: 'TREND NOW', status: '확인 대기', review_id: null, ...over }) as never
const popup = (id: string, over = {}) => ({ id, title: `예시 ${id}`, region: '성수', ends: '2027-01-20', links: {}, home_review_id: null, item_review_id: null, items: [], ...over })
const heads = (over: Partial<HomeHeads> = {}): HomeHeads => ({ popups: [], trends: [], stories: [], drafts: [], ...over }) as HomeHeads
const read = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')

test('확인할 편은 올라가는 때 순서로 한 번씩, 지난 편과 수정 요청한 편은 뺌', () => {
  const a = slot('a', '2027-01-09', '10:00'), b = slot('b', today, '21:00', { review_id: 'r1' }), c = slot('c', today, '12:00', { review_id: 'r2' })
  const got = readySlots([[a, b, c], [a], [slot('old', '2027-01-07', '10:00'), slot('ok', today, '15:00', { status: '승인' })]], [{ id: 'r1', status: '수정 요청' }, { id: 'r2', status: '검수 대기' }], today)
  assert.deepEqual(got.map(s => s.id), ['c', 'a'])
})
test('홈페이지 글: 올린 것, 승인한 것, 끝난 팝업은 빼고 아이템은 줄을 읽은 뒤에만', () => {
  const h = heads({ popups: [popup('p1'), popup('p2', { links: { home: 'x' } }), popup('p3', { home_review_id: 'r' }), popup('p4', { ends: '2027-01-07' })] as never,
    stories: [{ id: 's1', title: '', series: 'SPOT', publish_on: null, home_review_id: null }] as never })
  const got = homeTodo(h, [{ id: 'r', status: '승인' }], null, today)
  assert.deepEqual(got.map(t => t.key), ['home-p1', 'story-s1'])
  assert.equal(got[1].title, '제목 없음')
})
test('시리즈 글은 SNS 가 먼저 나간 편의 것만 따로 세고, 함께 확인할 편의 트렌드 글은 두 번 세지 않음', () => {
  const d = (id: string, status: string, slotStatus: string) => ({ id, kind: 'post', status, title: id, doc: {}, line: 'howto', form: 'PLAY', home_review_id: null, day: today, slot: { status: slotStatus, day: today, hm: '12:00' } })
  const got = homeTodo(heads({ drafts: [d('a', '확인 대기', '올림'), d('b', '확인 대기', '확인 대기'), d('c', '고칠 것', '올림'), d('e', '게시함', '올림')] as never }), [], null, today)
  assert.equal(got.length, 1); assert.match(got[0].key, /a$/)
  const home = [{ key: 'trend-t1', target: { kind: 'trend', id: 't1' } }, { key: 'trend-t2', target: { kind: 'trend', id: 't2' } }] as never
  assert.deepEqual(apartHome(home, [{ studio_id: 's1' }] as never, [{ id: 't1', studio_id: 's1' }, { id: 't2', studio_id: 's2' }] as never).map(x => x.key), ['trend-t2'])
})
test('레터는 금요일부터 월요일 10시 전까지, 예약하지 않은 호만', () => {
  const at = (s: string) => Date.parse(`${s}+09:00`)
  assert.equal(letterDue('2027-01-07', at('2027-01-07T12:00'), null), null)
  assert.equal(letterDue(today, at('2027-01-08T12:00'), null), '2027-01-11')
  assert.equal(letterDue(today, at('2027-01-08T12:00'), { status: '예약' }), null)
  assert.equal(letterDue(today, at('2027-01-08T12:00'), { status: '취소' }), '2027-01-11')
  assert.equal(letterDue('2027-01-11', at('2027-01-11T10:30'), null), null)
})
test('레터는 빠진 곳이나 수정 요청이 있으면 막힘, 승인한 글은 보낸 사본 그대로', async () => {
  const doc = emptyLetter('2027-01-11'), sent = { ...doc, subject: '승인한 제목' }
  const api = (review_id: string | null) => ({ letter: async () => ({ id: '2027-01-11', doc, revision: 3, review_id, sent_doc: sent }), letterWeek: async () => ({ readers: 1, sources: [], posts: [], popups: [] }) }) as never
  const plain = await letterNow(api(null), '2027-01-11', [])
  assert.ok(plain.block.length > 0); assert.equal(plain.revision, 3)
  const asked = await letterNow(api('r'), '2027-01-11', [{ id: 'r', status: '수정 요청' }])
  assert.match(asked.block[0], /수정 요청/)
  assert.equal((await letterNow(api('r'), '2027-01-11', [{ id: 'r', status: '승인' }])).doc, sent)
})
test('한 줄로 잇는 차례와 다음 것, 종류별 수', () => {
  const list = readyLine([slot('a', today, '10:00')], [{ key: 'home-1' }] as never, '2027-01-11', 2)
  assert.deepEqual(list.map(x => x.kind), ['sns', 'home', 'letter', 'mail'])
  assert.equal(nextReady(list, 'a')?.key, 'home-1')
  assert.equal(nextReady(list, 'mail-2')?.key, 'a')
  assert.equal(nextReady(list.slice(0, 1), 'a'), null)
  assert.deepEqual(readyCounts(list).map(x => [x.kind, x.n]), [['sns', 1], ['home', 1], ['letter', 1], ['mail', 2]])
  assert.deepEqual(readyLine([], [], null, 0), [])
})
test('보지 않은 것까지 한꺼번에 승인하는 길이 없음', () => {
  const src = ['ReadyLine', 'ReadyWindow', 'AutoWeek'].map(f => read(`components/studio/${f}.tsx`)).join('\n')
  assert.ok(!/(모두|전체) (승인|배포)/.test(src))
  assert.ok(!/autoSlotApprove|outreachApprove|bookLetter/.test(read('components/studio/ReadyLine.tsx') + read('lib/studio/readyLine.ts')))
})

test('허락 메일은 검수자에게만, 받는 곳이 있는 것만, 먼저 끝나는 것부터', async () => {
  const p = (id: string, ends: string) => ({ id, title: id, permit: '요청 전', permit_note: '', links: { home: 'https://example.com/schedule?bmode=view&idx=1' }, starts: null, ends }) as never
  const docs: Record<string, string> = { a: 'a@example.com', b: '', c: '인스타그램 DM' }
  const api = (can: boolean) => ({ outreachDesk: async () => ({ can }), permitMails: async () => [{ popup_id: 'b', stage: '보낼 준비', email: 'b@example.com' }], popup: async (id: string) => ({ doc: { contact: docs[id] } }) }) as never
  const all = [p('a', '2027-01-20'), p('b', '2027-01-05'), p('c', '2027-01-06')]
  assert.deepEqual((await readyPermits(api(true), all, '2027-01-01')).map(x => x.id), ['b', 'a'])
  assert.deepEqual(await readyPermits(api(false), all, '2027-01-01'), [])
})
