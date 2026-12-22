import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { closeLabel, pollLine, ranked, togglePick, type Poll, type PollOption } from '../src/lib/polls.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
const o = (id: string, votes: number, over: Partial<PollOption> = {}): PollOption => ({ id, name: id, name_en: null, note: null, image: null, mine: false, hidden: false, votes, ...over })
const poll = (over: Partial<Poll> = {}): Poll => ({ id: 'p', title: '캐릭터 이름 정하기', description: null, image: null, status: '진행', closes_at: '2026-12-29T09:00:00Z', max_choices: 3, max_adds: 2, voters: 2, eligible: 6, my_votes: [], options: [], cast: [], ...over })

test('picking stops at the limit and a picked one can be taken back', () => {
  assert.deepEqual(togglePick(['a', 'b'], 'c', 3), ['a', 'b', 'c'])
  assert.deepEqual(togglePick(['a', 'b', 'c'], 'd', 3), ['a', 'b', 'c'])
  assert.deepEqual(togglePick(['a', 'b', 'c'], 'b', 3), ['a', 'c'])
})

test('results: most votes first, ties share a rank, hidden ones are left out', () => {
  const r = ranked([o('a', 1), o('b', 3), o('c', 3), o('d', 9, { hidden: true })])
  assert.deepEqual(r.map(x => [x.id, x.rank]), [['b', 1], ['c', 1], ['a', 3]])
})

test('the close time is shown in Korean time', () => assert.equal(closeLabel('2026-12-29T09:00:00Z'), '12월 29일 (화) 18:00'))

test('home line: asks to vote, then points to the result, and goes away a week after closing', () => {
  const now = Date.parse('2026-12-24T00:00:00Z')
  assert.equal(pollLine(null, now), null)
  assert.equal(pollLine(poll(), now)?.action, '투표하기')
  assert.equal(pollLine(poll({ my_votes: ['a'] }), now)?.action, '결과 보기')
  assert.equal(pollLine(poll({ status: '준비' }), now)?.action, '확인하고 열기')
  assert.equal(pollLine(poll({ status: '마감' }), Date.parse('2026-12-31T00:00:00Z'))?.action, '결과 보기')
  assert.equal(pollLine(poll({ status: '마감' }), Date.parse('2027-01-06T00:00:00Z')), null)
})

test('server: votes cannot be read directly, and every function is closed to anonymous callers', () => {
  const sql = read('../supabase/migrations/20261222120000_team_polls.sql')
  assert.match(sql, /revoke all on table public\.polls, public\.poll_options, public\.poll_votes from anon, authenticated/)
  assert.doesNotMatch(sql, /create policy/)
  assert.equal((sql.match(/security definer set search_path = ''/g) ?? []).length, 7)
  assert.match(sql, /from public, anon;\ngrant execute/)
  // 투표 전에는 표 수를 보내지 않음
  assert.match(sql, /'votes', case when v_show then/)
})

test('all six characters are shown, and only the one being named is marked — not by a candidate name', () => {
  const sql = read('../supabase/migrations/20261222150000_poll_cast.sql')
  const cast = JSON.parse(/cast_members = '(\[[\s\S]*?\])'::jsonb/.exec(sql)![1]) as { name: string; image: string; voting?: boolean }[]
  assert.equal(cast.length, 6)
  assert.deepEqual(cast.filter(c => c.voting).map(c => c.name), ['핑크 핀'])
  const names = [...read('../supabase/migrations/20261222120000_team_polls.sql').matchAll(/^ {2}\('([^']+)', '[A-Z]+'/gm)].map(m => m[1])
  assert.equal(names.length, 11)
  assert.ok(cast.every(c => !names.includes(c.name)))
  assert.ok(cast.every(c => readFileSync(new URL(`../public${c.image}`, import.meta.url)).length > 0))
  // 투표 전에는 표 수를 보내지 않는 것은 그대로
  assert.match(sql, /'votes', case when v_show then/)
  assert.match(sql, /security definer set search_path = ''/)
})
