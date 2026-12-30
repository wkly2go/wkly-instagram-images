// 제작 › 만들 목록과 제작 탭 (2026-12-25)
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { cleanPlan, emptyPlan, isAdCreative, makeGroups, makeRows, PLAN_KINDS, PLAN_STATES, planPosted, planProblem } from '../src/lib/contentPlans.ts'
import { MAKE_NAMES, MAKE_NAV, makeKind, makePath, planMoved } from '../src/lib/studio/makeTabs.ts'

const db = new PGlite(), MEMBER = randomUUID(), GONE = randomUUID()
const sql = readFileSync(new URL('../supabase/migrations/20261225230000_content_plans.sql', import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,active boolean);insert into profiles values('${MEMBER}',true),('${GONE}',false);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  grant usage on schema auth,public to authenticated,anon,service_role;`)
  await db.exec(sql)
  await db.exec(sql) // 두 번 실행해도 같음
})
after(() => db.close())
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const add = (user, x = {}, role) => { const p = cleanPlan({ ...emptyPlan(), title: '기획', ...x }), k = Object.keys(p); return as(user, `insert into content_plans(${k}) values(${k.map((_, i) => '$' + (i + 1))}) returning *`, Object.values(p), role) }

test('팀원만 읽고 적고 고치며, 지우는 길은 없다', async () => {
  const [row] = await add(MEMBER, { due_on: '2026-12-26', due_time: '09:00', due_sure: true, link: 'https://example.com/a' })
  assert.equal(row.created_by, MEMBER)
  const [saved] = await as(MEMBER, "update content_plans set state='완료' where id=$1 returning state,updated_by", [row.id])
  assert.deepEqual(saved, { state: '완료', updated_by: MEMBER })
  assert.equal((await as(GONE, 'select * from content_plans')).length, 0)
  await assert.rejects(add(GONE), e => e.code === '42501')
  await assert.rejects(as(null, 'select * from content_plans', [], 'anon'), e => e.code === '42501')
  await assert.rejects(as(MEMBER, 'delete from content_plans'), e => e.code === '42501')
  await assert.rejects(as(MEMBER, 'update content_plans set created_by=null'), e => e.code === '42501')
})
test('화면이 받는 값은 DB 도 받고, 화면이 막는 값은 DB 도 막는다', async () => {
  for (const kind of PLAN_KINDS) await add(MEMBER, { kind })
  for (const state of PLAN_STATES) await add(MEMBER, { state })
  assert.equal(planProblem({ ...emptyPlan(), title: '가' }), null)
  for (const bad of [{ title: ' ' }, { title: '가'.repeat(81) }, { note: '가'.repeat(301) }, { link: 'javascript:alert(1)' }, { link: 'http://a.kr' }]) {
    assert.ok(planProblem({ ...emptyPlan(), title: '기획', ...bad }))
    await assert.rejects(add(MEMBER, bad), e => e.code === '23514')
  }
  assert.deepEqual(cleanPlan({ ...emptyPlan(), title: ' 가 ', due_time: '09:00', due_sure: true }), { ...emptyPlan(), title: '가' })
})
test('기획과 만드는 중인 것을 한 줄씩 모으고, 날짜가 확정된 것부터 보인다', () => {
  const plan = (id, x) => ({ ...emptyPlan(), id, title: id, ...x })
  const review = (id, x) => ({ id, title: id, kind: '릴스', status: '검수 대기', files: [], posts: [], links: [], ...x })
  const rows = makeRows({
    plans: [plan('늦은', { due_on: '2026-12-28', due_sure: true }), plan('이른', { due_on: '2026-12-26', due_sure: true }), plan('제안', { due_on: '2026-12-25' }), plan('끝', { state: '완료' })],
    videos: [{ id: 'v1', title: '편집', status: '멘트 확인' }, { id: 'v2', title: '끝난 것', status: '완료' }],
    interviews: [{ id: 'i1', brand: '브랜드', stage: '제작', upload_on: null }, { id: 'i2', brand: '연락 전', stage: '답변', upload_on: null }],
    drafts: [{ id: 's1', title: '캐러셀', updated_at: '' }],
    reviews: [review('광고 소재 묶음', { kind: '기타' }), review('올라간 것', { status: '게시함' })],
  })
  const groups = makeGroups(rows)
  assert.deepEqual(groups.map(g => [g.key, g.rows.map(r => r.title)]), [['date', ['이른', '늦은']], ['work', ['편집', '브랜드', '캐러셀', '광고 소재 묶음']], ['idea', ['제안']]])
  assert.equal(rows.find(r => r.title === '광고 소재 묶음').kind, '광고 소재')
  assert.equal(isAdCreative({ kind: '릴스', title: '광고 소재' }), false)
})
test('트렌드 나우: 검수로 가기 전에는 원고 한 줄, 간 뒤에는 검수 한 줄', () => {
  const trend = { id: 't1', title: '원고', publish_on: '2026-12-30', studio_id: 's1', home_review_id: null }, base = { plans: [], videos: [], interviews: [], drafts: [{ id: 's1', title: '이어진 캐러셀', updated_at: '' }], reviews: [] }
  assert.deepEqual(makeRows({ ...base, trends: [trend] }).map(r => [r.key, r.kind]), [['trend:t1', '홈페이지 글']])
  const r = { id: 'r1', title: '보낸 글', kind: '홈페이지', status: '검수 대기', files: [], posts: [], links: [] }
  assert.deepEqual(makeRows({ ...base, trends: [{ ...trend, home_review_id: 'r1' }], reviews: [r] }).map(x => x.key), ['studio:s1', 'review:r1'])
})
test('팝업: 스케줄 글과 올리지 않은 아이템을 따로 보이고, 검수에 갔거나 올린 것은 뺀다', () => {
  const p = { id: 'p1', title: '예시', intro: '도입', items: [{ id: 'a' }, { id: 'b' }], permit: '요청함', home_review_id: null, item_review_id: null, links: { a: 'https://www.thewklyn.com/1' } }, base = { plans: [], videos: [], interviews: [], drafts: [], reviews: [] }
  const keys = (x, reviews = []) => makeRows({ ...base, reviews, popups: [{ ...p, ...x }] }).map(r => r.key)
  assert.deepEqual(makeRows({ ...base, popups: [p] }).map(r => [r.key, r.note]), [['popup:p1', '이미지 허락: 요청함'], ['item:p1', '1건']])
  assert.deepEqual(keys({ intro: '', links: { a: 'x', b: 'x' } }), [])
  const r = { id: 'r1', title: '보낸 것', kind: '홈페이지', status: '검수 대기', files: [], posts: [], links: [] }
  assert.deepEqual(keys({ links: { ...p.links, home: 'x' }, item_review_id: 'r1' }, [r]), ['review:r1'])
  assert.deepEqual(keys({ links: { ...p.links, home: 'x' }, item_review_id: 'r1' }, [{ ...r, status: '게시함' }]), ['item:p1'])
})
test("제작 화면: 첫 화면은 자동 생성, 예전 주소는 계속 열리고, '광고 기획 · 소재'는 광고 단계에서 열린다", () => {
  const q = s => new URLSearchParams(s)
  assert.equal(makePath('auto'), '/review?s=make')
  assert.equal(makeKind(q('s=make'), false), 'auto')
  for (const k of Object.keys(MAKE_NAMES).filter(k => k !== 'six')) assert.equal(makeKind(q(makePath(k).split('?')[1]), false), k)
  assert.equal(makeKind(q('m=text'), false), 'text')
  for (const p of ['home', 'letter', 'backlink']) assert.equal(makeKind(q(`s=make&p=${p}`), false), p)
  const nav = MAKE_NAV.flatMap(g => g.items.map(i => i.key))
  assert.equal(new Set(nav).size, nav.length, '같은 화면으로 가는 칸이 둘이면 안 됨')
  assert.deepEqual(MAKE_NAV.map(g => g.items.length), [2, 3, 7], '칸 수를 바꾸면 AutoWeek.css .mk 도 빈칸이 없게 고칠 것')
  assert.equal(makeKind(q('m=six'), false), 'auto')
  assert.equal(makeKind(q('m=six'), true), 'six')
  assert.equal(makeKind(q('week=2026-12-21'), false), 'carousel')
  assert.equal(planMoved(q('m=plan&plan=c1&topic=a')), '/review?s=ads&tab=plan&plan=c1&topic=a')
})

test('날짜가 정해진 기획은 같은 이름으로 올라가면 목록에서 빠진다', () => {
  const p = { title: '베리 팝업', kind: '릴스', due_on: '2026-12-26' }, r = { title: '베리팝업 성수', kind: '릴스', status: '게시함', posted_at: '2026-12-26T03:01:57Z' }
  assert.equal(planPosted(p, [r]), true)
  for (const x of [{ status: '승인' }, { kind: '피드' }, { posted_at: '2026-12-20T03:00:00Z' }, { title: '성수 베리 팝업' }]) assert.equal(planPosted(p, [{ ...r, ...x }]), false)
  assert.equal(planPosted({ ...p, due_on: null }, [r]), false)
  assert.equal(planPosted({ ...p, title: '팝업' }, [{ ...r, title: '팝업 모음' }]), false)
})
