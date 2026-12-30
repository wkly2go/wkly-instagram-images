// 검색 질문 순위를 AI 없이 재기 · 섭외 '새 팝업 찾기 (AI)' 단추 (2026-12-30 · 20261230240000)
import { before, beforeEach, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [BOSS, STAFF] = [randomUUID(), randomUUID()]
const DAY = '2027-01-08'
const rows = async (sql, args) => (await db.query(sql, args)).rows
const one = async (sql, args) => Object.values((await rows(sql, args))[0])[0]
const denied = e => e.code === '42501'
async function as(role, sql, user = '') {
  await db.query("select set_config('test.user', $1, false)", [user])
  await db.exec(`set role ${role}`)
  try { return await one(sql) } finally { await db.exec('reset role') }
}
/** 네이버 답: 검색어 → 링크들(없으면 관계없는 글 30개) · status */
const naver = (answers, status = 200) => db.query("insert into fake values(1, $1, $2) on conflict (id) do update set answers = excluded.answers, status = excluded.status", [JSON.stringify(answers), status])
const others = n => Array.from({ length: n }, (_, i) => `https://other${i}.example.com/`)
const run = () => one(`select private.seo_questions('${DAY}')`)
const got = async (item, day = DAY) => (await rows('select * from seo_checks where item = $1 and checked_on = $2', [item, day]))[0]
const metric = (day, source, name, position, impressions = 10) => db.query("insert into traffic_metrics values($1, $2, 'query', $3, $4)", [day, source, name, { position, impressions, clicks: 0 }])

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private; create schema extensions; create schema auth; create schema cron;
    grant usage on schema public, auth to anon, authenticated, service_role;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user', true), '')::uuid $$;
    create function public.is_admin() returns boolean language sql stable as $$ select auth.uid() = '${BOSS}' $$;
    create function private.review_is_reviewer(p uuid) returns boolean language sql stable as $$ select coalesce(p = '${BOSS}', false) $$;
    create table app_settings(key text primary key, value jsonb not null, updated_by uuid, updated_at timestamptz not null default now());
    create table calls(fn text, act text);
    create function private.auto_week_call(p_fn text, p_action text) returns bigint language sql as $$ insert into public.calls values(p_fn, p_action) returning 1::bigint $$;
    create function public.ai_budget_state(p_source text, p_asked boolean default false) returns jsonb language sql stable as $$ select jsonb_build_object('ok', p_asked and coalesce(current_setting('test.ai', true), '') <> 'off', 'say', 'AI 를 쓰지 않도록 정해 두었습니다.') $$;
    create table cron.job(jobname text primary key, schedule text, command text);
    create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job values(a, b, c) on conflict (jobname) do update set schedule = b, command = c returning 1::bigint $$;
    create function private.db_calm() returns boolean language sql as $$ select true $$;
    create table traffic_metrics(day date, source text, dim text, name text, metrics jsonb);
    create table seo_checks(checked_on date, kind text check (kind in ('SEO', 'AEO', 'GEO')), item text check (length(item) <= 120), score int check (score between 0 and 100), status text check (status in ('양호', '주의', '미흡', '미측정')),
      value text, target text, note text, source text, updated_at timestamptz default now(), primary key (checked_on, kind, item));
    create table research_requests(id bigserial primary key, kind text, agent text, query text, state text, result text, finished_at timestamptz);
    create function public.research_secret(p text) returns text language sql as $$ select nullif(current_setting('test.key', true), '') $$;
    create table fake(id int primary key, answers jsonb, status int);
    create type extensions.http_header as (field text, value text);
    create type extensions.http_request as (method text, uri text, headers extensions.http_header[], content_type text, content text);
    create type extensions.http_response as (status int, content text);
    create function extensions.http_header(a text, b text) returns extensions.http_header language sql as $$ select row(a, b)::extensions.http_header $$;
    create function extensions.http_set_curlopt(a text, b text) returns boolean language sql as $$ select true $$;
    create function extensions.urlencode(a text) returns text language sql as $$ select replace(a, ' ', '+') $$;
    create function extensions.http(r extensions.http_request) returns extensions.http_response language plpgsql as $$
      declare f record; l jsonb;
      begin
        select * into f from public.fake; if f.status = 0 then raise exception 'timeout'; end if;
        select value into l from jsonb_each(f.answers) where position('query=' || replace(key, ' ', '+') || '&' in r.uri || '&') > 0;
        return row(f.status, case when f.status = 200 then jsonb_build_object('items', (select coalesce(jsonb_agg(jsonb_build_object('title', '남의 글', 'link', x)), '[]') from jsonb_array_elements_text(coalesce(l, '["https://other.example.com/"]')) x))::text else '{"error":"no"}' end)::extensions.http_response;
      end $$;
  `)
  const file = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
  const auto = await file('20261205100000_seo_auto_check.sql'), at = auto.indexOf('create or replace function private.seo_put(')
  await db.exec(auto.slice(at, auto.indexOf('$$;', auto.indexOf('as $$', at)) + 3))
  const sql = await file('20261230240000_seo_questions.sql')
  await db.exec(sql); await db.exec(sql) // 두 번 적용해도 같음
})
beforeEach(async () => {
  await db.exec("truncate seo_checks, traffic_metrics, research_requests, app_settings, calls; select set_config('test.key', 'k', false), set_config('test.ai', '', false)")
  await db.query(`insert into seo_checks(checked_on, kind, item, status, value, target, note, source) values
    ('2027-01-06', 'AEO', 'Q01 성수 예시 일정', '미흡', '없음', 'thewklyn.com', E'개선: 일정 쪽 제목 바꾸기\n· 둘째 줄', '웹 검색'),
    ('2027-01-05', 'AEO', 'Q01 성수 예시 일정', '미흡', '없음', 'thewklyn.com', '개선: 예전 말', '웹 검색'),
    ('2027-01-06', 'GEO', 'Q11 체험 설계 방법', '미흡', '없음', 'thewklyn.com', null, '웹 검색'),
    ('2027-01-06', 'SEO', '더위클리 메타 제목', '양호', '정상', null, null, '자동 점검 (서버)')`)
  await naver({})
})
after(() => db.close())

test('네이버 자리와 구글 · 빙 평균 순위를 같은 항목 이름으로 적는다', async () => {
  await naver({ '성수 예시 일정': [...others(3), 'https://fakethewklyn.com/x', 'https://www.thewklyn.com/schedule?idx=1'], '체험 설계 방법': others(30) })
  await metric('2027-01-07', 'gsc', '성수 예시일정 1월', 4, 30); await metric('2027-01-05', 'gsc', '성수예시 일정', 8, 10)
  await metric('2027-01-07', 'gsc', '성수 일정', 1); await metric('2026-12-20', 'gsc', '성수 예시 일정', 1, 999); await metric('2027-01-07', 'gsc_art', '성수 예시 일정', 1, 999) // 낱말이 빠짐 · 오래됨 · 다른 회사
  assert.deepEqual(await run(), { questions: 2, measured: 2, naver: true })
  const a = await got('Q01 성수 예시 일정'), b = await got('Q11 체험 설계 방법')
  assert.equal(a.value, '네이버 5위 · 구글 5위 · 빙 확인 안 됨 · https://www.thewklyn.com/schedule?idx=1')
  assert.deepEqual([a.kind, a.status, a.score, a.target, a.note, a.source], ['AEO', '양호', null, 'thewklyn.com', null, '자동 점검 (서버)'])
  assert.equal(b.value, '네이버 30위 밖 · 구글 확인 안 됨 · 빙 확인 안 됨')
  assert.equal(b.kind, 'GEO'); assert.equal(b.status, '미흡'); assert.match(b.note, /^개선: [^\n]+$/)
  // 남의 글 목록은 남기지 않는다
  assert.equal(await one('select count(*)::int from research_requests where result is not null'), 0)
  assert.equal(await one('select count(*)::int from research_requests'), 2)
})
test('앞서 적은 개선안은 이어 쓰고, 같은 날 다시 재도 줄이 늘지 않는다', async () => {
  await run(); await run()
  assert.equal((await got('Q01 성수 예시 일정')).note, '개선: 일정 쪽 제목 바꾸기')
  assert.equal(await one('select count(*)::int from seo_checks where checked_on = $1', [DAY]), 2)
})
test('못 재면 0이 아니라 확인 안 됨 · 미측정이고, 잇달아 막히면 그날은 더 부르지 않는다', async () => {
  for (let i = 12; i < 17; i++) await db.query("insert into seo_checks(checked_on, kind, item, status) values('2027-01-06', 'GEO', $1, '미흡')", [`Q${i} 질문`])
  for (const status of [403, 0]) {
    await db.exec('truncate research_requests'); await naver({}, status)
    assert.deepEqual(await run(), { questions: 7, measured: 0, naver: false })
    const r = await got('Q01 성수 예시 일정')
    assert.equal(r.value, '네이버 확인 안 됨 · 구글 확인 안 됨 · 빙 확인 안 됨'); assert.equal(r.status, '미측정'); assert.equal(r.score, null); assert.equal(r.note, null)
    assert.ok(await one('select count(*)::int from research_requests') <= 2)
  }
  await db.exec("select set_config('test.key', '', false)"); assert.equal((await run()).naver, false)
  // 한 곳이 막혀도 나머지는 적는다
  await metric('2027-01-07', 'bing', '성수 예시 일정', 12.4); await run()
  const r = await got('Q01 성수 예시 일정'); assert.equal(r.value, '네이버 확인 안 됨 · 구글 확인 안 됨 · 빙 12.4위'); assert.equal(r.status, '미흡')
})
test('네이버 호출은 정해 둔 경로만, 서버만', async () => {
  assert.match((await one("select naver_api('search/v1/shop')")).error, /허용되지 않는/)
  for (const p of ['news', 'blog', 'local', 'webkr']) assert.equal((await one(`select naver_api('search/v1/${p}')`)).status, 200)
  await assert.rejects(as('authenticated', "select public.naver_api('search/v1/webkr')", BOSS), denied)
})
test('지금 재기는 관리자만 · 안쪽 함수는 아무도 못 부른다 · 예약은 하루 한 번', async () => {
  assert.equal((await as('authenticated', 'select seo_questions_now()', BOSS)).questions, 2)
  await assert.rejects(as('authenticated', 'select seo_questions_now()', STAFF), denied)
  await assert.rejects(as('anon', 'select seo_questions_now()'), denied)
  await assert.rejects(as('authenticated', 'select private.seo_questions()', BOSS), denied)
  assert.deepEqual(await rows('select jobname, schedule from cron.job'), [{ jobname: 'seo_questions', schedule: '20 21 * * *' }])
})
test('새 팝업 찾기: 검수자가 누를 때만, 10분에 한 번, AI를 쓸 수 있을 때만', async () => {
  await assert.rejects(as('authenticated', 'select outreach_find()', STAFF), denied)
  await assert.rejects(as('anon', 'select outreach_find()'), denied)
  await db.exec("select set_config('test.ai', 'off', false)")
  await assert.rejects(as('authenticated', 'select outreach_find()', BOSS), /쓰지 않도록/)
  await db.exec("select set_config('test.ai', '', false)")
  await as('authenticated', 'select outreach_find()', BOSS)
  await assert.rejects(as('authenticated', 'select outreach_find()', BOSS), /10분 뒤/)
  await db.exec("update app_settings set updated_at = now() - interval '11 minutes'")
  await as('authenticated', 'select outreach_find()', BOSS)
  assert.deepEqual(await rows('select * from calls'), [{ fn: 'outreach', act: 'find' }, { fn: 'outreach', act: 'find' }])
})
