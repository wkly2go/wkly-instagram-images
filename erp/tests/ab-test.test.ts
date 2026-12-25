import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { abProblem, abResult, abValue, abVerdict, lessonsOf, type AbDraft, type AbTest } from '../src/lib/abTest.ts'
import { adCopyRequest, adPlanRequest } from '../src/lib/adCopy.ts'
import type { PostPerf } from '../src/lib/contentPerf.ts'
import type { AdDaily } from '../src/lib/types.ts'

const day = (d: string, views: number | null, saves: number | null = null) => ({ d, at: `${d}T00:00:00Z`, views, ad_views: null, reach: null, likes: null, comments: null, saves, shares: null, watch: null })
const post = (ref: string, published_at: string, days: PostPerf['days']): PostPerf => ({ ref, media: 'instagram', url: '', title: ref, published_at, days })
const T: AbDraft = { title: '제목', what: '', kind: '게시물', metric: '조회', a: { label: '이름', refs: ['a1', 'a2', 'a3'] }, b: { label: '질문', refs: ['b1', 'b2', 'b3'] }, start_on: '2026-12-01', end_on: '2026-12-14' }

test('먼저 올린 글이 저절로 이기지 않게 같은 날수에서 견줌', () => {
  const old = (r: string, v: number) => post(r, '2026-12-01T00:00:00Z', [day('2026-12-03', v), day('2026-12-20', 9000)])
  const young = (r: string, v: number) => post(r, '2026-12-18T00:00:00Z', [day('2026-12-20', v)])
  const r = abResult(T, [old('a1', 100), old('a2', 120), old('a3', 80), young('b1', 200), young('b2', 210), young('b3', 190)], [])
  assert.deepEqual([r.a.value, r.b.value, r.lead, r.diff, r.enough], [100, 200, 'B', 100, true])
  assert.equal(abVerdict(r).winner, 'B')
})

test('견줄 기록이 없으면 0 이 아니라 확인 안 됨, 편수가 모자라면 결과로 말하지 않음', () => {
  const none = abResult(T, [post('a1', '2026-12-01T00:00:00Z', [day('2026-12-20', 500)]), post('b1', '2026-12-18T00:00:00Z', [day('2026-12-20', 50)])], [])
  assert.equal(none.a.value, null)
  assert.equal(abValue('조회', none.a.value), '확인 안 됨')
  const few = abResult({ ...T, metric: '저장률' }, [post('a1', '2026-12-18T00:00:00Z', [day('2026-12-20', 100, 5)]), post('b1', '2026-12-18T00:00:00Z', [day('2026-12-20', 100, 1)])], [])
  assert.deepEqual([few.a.value, few.lead, few.enough, abVerdict(few).winner], [5, 'A', false, null])
})

const ad = (platform: AdDaily['platform'], campaign: string, date: string, impressions: number, clicks: number, cost: number | null) => ({ platform, campaign, date, impressions, clicks, cost, conversions: null }) as AdDaily
const A: AbDraft = { ...T, kind: '광고', metric: '클릭률', a: { label: '1', refs: ['Google|가'] }, b: { label: '2', refs: ['Google|나'] } }
test('광고는 시험 기간만 더하고 클릭 80번(메타 300번)과 30% 차이가 있어야 결과', () => {
  const rows = [ad('Google', '가', '2026-12-02', 1000, 100, 50000), ad('Google', '나', '2026-12-02', 2000, 100, 90000), ad('Google', '나', '2026-12-30', 10, 10, 1)]
  const r = abResult(A, [], rows)
  assert.deepEqual([r.a.value, r.b.value, abVerdict(r).winner], [10, 5, 'A'])
  assert.equal(abVerdict(abResult({ ...A, metric: '클릭당 비용' }, [], rows)).winner, 'A') // 싼 쪽이 나음
  assert.equal(abResult({ ...A, metric: '클릭당 비용' }, [], [...rows, ad('Google', '가', '2026-12-03', 10, 1, null)]).a.value, null)
  const meta = { ...A, a: { label: '1', refs: ['Meta|가'] }, b: { label: '2', refs: ['Meta|나'] } }
  assert.equal(abResult(meta, [], rows.map(x => ({ ...x, platform: 'Meta' as const }))).enough, false)
  assert.equal(abVerdict(abResult(A, [], [rows[0], ad('Google', '나', '2026-12-02', 1000, 90, 1)])).winner, '차이 없음')
})

test('같은 것을 두 안에 넣을 수 없음', () => {
  assert.equal(abProblem(T), null)
  assert.match(abProblem({ ...T, b: { label: 'x', refs: ['a1'] } })!, /함께 넣을 수 없/)
  assert.match(abProblem({ ...T, end_on: '2026-11-01' })!, /끝나는 날/)
})

test('끝난 시험에서 배운 것만 기획과 문구 요청에 들어가고, 자료가 길어도 답 형식은 남음', () => {
  const t = (status: AbTest['status'], learned: string) => ({ ...T, id: learned, status, winner: null, learned, decided_at: null, decider: null }) as AbTest
  const l = lessonsOf([t('끝', '장소 이름을 먼저'), t('진행', '아직'), t('끝', ' ')])
  assert.deepEqual(l, ['장소 이름을 먼저'])
  for (const text of [adPlanRequest('자료'.repeat(4000), l), adCopyRequest({ platform: 'Google' as never }, '자료'.repeat(4000), l)]) { assert.match(text, /- 장소 이름을 먼저/); assert.ok(text.length <= 5901) }
  assert.match(adCopyRequest({ platform: 'Google' as never }, '자료'.repeat(4000), l), /행동: …$/)
  assert.doesNotMatch(adPlanRequest('자료'), /A\/B 테스트에서/)
})

test('저장은 함수로만 · 광고비를 바꾸는 코드가 없음', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261225150000_ab_tests.sql', import.meta.url), 'utf8')
  assert.match(sql, /revoke all on table public\.ab_tests from anon, authenticated/)
  assert.doesNotMatch(sql, /grant (insert|update|delete)|ad_plans|ad_autopilot|content_ads/)
})
