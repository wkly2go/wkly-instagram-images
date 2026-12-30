// AI 한 달 사용량: 절약 · 가벼운 답 · 멈춤 · Console 이 멈춤 · 콘텐츠 몫 지키기 · 미리 알림 (2026-12-30 · 20261230170000) 과 알림 종류 고침(20261230180000)
import { before, beforeEach, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [BOSS, STAFF, AI] = Array.from({ length: 3 }, () => randomUUID())
const file = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
/** 날짜를 바꿔 가며 보려고 now() 를 시험용 시계로 */
const clocked = sql => sql.replace(/\bnow\(\)/g, 'public.fake_now()')
const rows = async (sql, args) => (await db.query(sql, args)).rows
const one = async (sql, args) => Object.values((await rows(sql, args))[0])[0]
const at = iso => db.query("select set_config('test.now', $1, false)", [iso])
const spend = (source, usd, when) => db.query('insert into ai_usage_log(source, model, usd, created_at) values($1, $2, $3, $4)', [source, 'm', usd, when])
const budget = () => one('select private.ai_budget_now() b')
const state = source => one('select ai_budget_state($1) s', [source])
const modes = async () => Object.fromEntries((await budget()).groups.map(g => [g.key, g.mode]))
const notices = () => rows('select title, body, kind, user_id from notifications order by id')
const notice = () => db.query('select private.ai_budget_notice()')
async function as(role, sql, user = '') {
  await db.query("select set_config('test.user', $1, false)", [user])
  await db.exec(`set role ${role}`)
  try { return await one(sql) } finally { await db.exec('reset role') }
}
const denied = e => e.code === '42501'
let modesSql = ''

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private; grant usage on schema public to anon, authenticated, service_role;
    create function public.fake_now() returns timestamptz language sql stable as $$ select current_setting('test.now')::timestamptz $$;
    create table profiles(id uuid primary key, role text not null default 'member', active boolean not null default true, is_agent boolean not null default false);
    create function public.is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id::text = current_setting('test.user', true) and role = 'admin') $$;
    create table app_settings(key text primary key, value jsonb not null, updated_by uuid, updated_at timestamptz not null default now());
    create table ai_model_rates(model text primary key, input_usd numeric not null, output_usd numeric not null, cache_read_usd numeric not null, cache_write_usd numeric not null, note text);
    create table ai_usage_log(id bigserial primary key, created_at timestamptz not null default public.fake_now(), source text not null, agent_id uuid, model text not null, input_tokens int not null default 0, output_tokens int not null default 0,
      cache_read_tokens int not null default 0, cache_write_tokens int not null default 0, web_searches int not null default 0, usd numeric not null);
    create table api_agent_runs(id uuid primary key default gen_random_uuid(), started_at timestamptz not null, usd numeric not null);
    create table growth_ai_usage(id uuid primary key default gen_random_uuid(), created_at timestamptz not null, reserved_usd numeric not null, actual_usd numeric);
    create table api_agents(code text primary key, times text[], weekdays int[], web_max int, instructions text);
    create table notifications(id bigserial primary key, user_id uuid not null, kind text not null check (kind in ('할 일', '알람', '승인', '일일 보고', '멘션', '시스템', '결제')), title text not null, body text, link text, created_at timestamptz not null default now());
    create function public.notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text) returns bigint language sql security definer as $$
      insert into public.notifications(user_id, kind, title, body, link) values(p_user, p_kind, p_title, p_body, p_link) returning id $$;
    create table usage_checks(key text primary key, area text, device text, who text, title text, steps text, expect text, path text, since date, sort int, status text not null default '대기');
    insert into ai_model_rates values ('claude-sonnet-5-5', 2, 10, 0.2, 2.5, ''), ('claude-opus-5-5', 4, 20, 0.2, 5, '');
    insert into api_agents values ('SNS', '{08:27,17:27}', null, 12, ''), ('CLIENT', '{05:33}', null, 8, ''),
      ('SEO', '{06:17}', null, 20, E'1. read\\n2. Measure ALL question items Q01–Q20 every day with web search (Korean user wording).');
  `)
  await db.query("insert into profiles(id, role, is_agent) values($1, 'admin', false), ($2, 'member', false), ($3, 'admin', true)", [BOSS, STAFF, AI])
  await at('2027-01-10T00:00:00Z')
  await db.exec(clocked(await file('20261227150000_ai_month_budget.sql')))
  modesSql = clocked(await file('20261230170000_ai_budget_modes.sql'))
  await db.exec(modesSql)
})
after(() => db.close())
beforeEach(async () => {
  await db.exec("truncate ai_usage_log, api_agent_runs, growth_ai_usage, notifications; delete from app_settings where key <> 'ai_budget'; update app_settings set value = value || '{\"limit_usd\": 190}'::jsonb")
  await at('2027-01-10T00:00:00Z')
})
// 한도 190 · 쓰는 한도 180.5 · 몫: 비서 63.18 릴스 43.32 예약 39.71 원고 23.47 댓글 7.22 그 밖 3.61 · 99% = 188.1

test('달이 바뀐 바로 그 순간에도 나누기 오류 없이 모두 여유이고, 지난달에 쓴 것은 세지 않는다', async () => {
  await spend('agent-chat', 170, '2026-12-31T23:59:59Z')
  await at('2027-01-01T00:00:00Z')
  const b = await budget()
  assert.equal(Number(b.spent), 0)
  assert.equal(Number(b.pace), 0)
  assert.equal(Number(b.forecast), 0)
  assert.equal(b.runs_out, null)
  assert.ok(b.groups.every(g => g.ok && g.mode === 'normal'))
  await spend('agent-chat', 1, '2027-01-01T00:00:00Z')
  assert.equal(Number((await budget()).day_usd), 1)
  assert.equal((await state('agent-chat')).mode, 'normal')
})

test('여유 → 절약 → 가벼운 답 → 멈춤', async () => {
  await spend('agent-chat', 40, '2027-01-05T00:00:00Z')
  assert.equal((await modes()).chat, 'normal', '70% 아래는 날짜보다 빨라도 그대로')
  await spend('agent-chat', 5, '2027-01-05T00:00:00Z')
  let s = await state('agent-chat')
  assert.deepEqual([s.ok, s.mode, s.why, s.say], [true, 'saver', '', ''])
  await at('2027-01-28T00:00:00Z')
  assert.equal((await modes()).chat, 'normal', '날짜에 맞으면 70%를 넘어도 그대로')
  await at('2027-01-10T00:00:00Z')
  await spend('agent-chat', 20, '2027-01-05T00:00:00Z')
  s = await state('agent-chat')
  assert.deepEqual([s.ok, s.mode, s.why], [false, 'light', 'share'])
  await spend('video-plan', 43.32, '2027-01-05T00:00:00Z')
  assert.equal((await state('video-plan')).mode, 'stop', '가벼운 답은 비서 채팅만')
  await spend('video-plan', 75, '2027-01-05T00:00:00Z') // 모두 183.32 — 한도(180.5)와 99%(188.1) 사이
  s = await state('agent-chat')
  assert.deepEqual([s.ok, s.mode, s.why], [false, 'light', 'total'])
  assert.deepEqual(new Set(Object.values(await modes())), new Set(['light', 'stop']))
  await spend('agent-chat', 4.78, '2027-01-05T00:00:00Z') // 188.1
  assert.equal((await state('agent-chat')).mode, 'stop')
})

test('콘텐츠가 아직 안 쓴 몫은 다른 일이 앞당겨 쓰지 못하고, 콘텐츠는 남은 것을 쓸 수 있다', async () => {
  await at('2027-01-30T00:00:00Z') // 날짜 몫 168.85
  await spend('agent-chat', 105, '2027-01-05T00:00:00Z')
  assert.equal((await modes()).chat, 'saver', '105 + 콘텐츠 몫 74.01 < 180.5')
  await spend('agent-chat', 2, '2027-01-05T00:00:00Z')
  assert.equal((await modes()).chat, 'light', '콘텐츠 몫에 닿으면 가벼운 답으로')
  await spend('video-plan', 50, '2027-01-05T00:00:00Z')
  const m = await modes()
  assert.equal(m.reels, 'saver', '제 몫(43.32)을 넘었지만 전체가 날짜보다 덜 써 계속')
  assert.equal(m.write, 'normal')
})

test('Console 이 멈추면 여섯 시간 모두 쉬고, 지나거나 한도를 다시 적으면 풀린다', async () => {
  await db.query('select ai_console_blocked()')
  let s = await state('agent-chat')
  assert.deepEqual([s.ok, s.mode, s.why], [false, 'stop', 'console'])
  assert.match(s.say, /1일 오전 9시/)
  assert.ok(Object.values(await modes()).every(x => x === 'stop'))
  const a = await one('select api_agent_budget()')
  assert.ok(a.month_usd >= a.cap_usd, '예약 AI 도 시작하지 않는다')
  await at('2027-01-10T05:59:00Z')
  assert.equal((await state('auto-writer')).ok, false)
  await at('2027-01-10T06:00:00Z')
  assert.equal((await state('auto-writer')).ok, true)
  assert.equal((await budget()).blocked_until, null)
  await db.query('select ai_console_blocked()')
  await as('authenticated', 'select ai_budget_set_limit(190)', BOSS)
  assert.equal((await state('agent-chat')).ok, true)
  await at('2027-01-31T22:00:00Z')
  await db.query('select ai_console_blocked()')
  assert.equal(new Date((await budget()).blocked_until).toISOString(), '2027-02-01T00:00:00.000Z', '다음 달로 넘어가지 않는다')
  await at('2027-02-01T00:00:00Z')
  assert.equal((await state('agent-chat')).ok, true)
})

test('Console 이 멈춘 알림이 실패해도 멈춤은 남는다', async () => {
  await db.exec("alter table notifications add constraint broken check (title <> '이번 달 AI 사용량이 한도에 닿았습니다')")
  try { await db.query('select ai_console_blocked()') } finally { await db.exec('alter table notifications drop constraint broken') }
  assert.equal((await state('agent-chat')).ok, false)
})

test('이 속도면 언제 닿는지: 사흘은 지나야 말하고, 닿은 뒤에는 말하지 않는다', async () => {
  for (let d = 1; d <= 9; d++) await spend('agent-chat', 10, `2027-01-0${d}T12:00:00Z`)
  const b = await budget()
  assert.equal(Number(b.day_usd), 10)
  assert.equal(Number(b.forecast), 310)
  assert.ok(Math.abs(new Date(b.runs_out) - new Date('2027-01-19T01:12:00Z')) < 60_000)
  await at('2027-01-04T00:00:00Z')
  await db.exec("delete from ai_usage_log where created_at > '2027-01-04'")
  assert.notEqual((await budget()).runs_out, null)
  await at('2027-01-03T23:00:00Z')
  assert.equal((await budget()).runs_out, null)
  await spend('agent-chat', 181, '2027-01-02T00:00:00Z')
  await at('2027-01-10T00:00:00Z')
  assert.equal((await budget()).runs_out, null)
})

test('알림은 관리자에게 종류마다 한 달에 한 번, 금액 없이', async () => {
  for (let d = 1; d <= 9; d++) await spend('video-plan', 7, `2027-01-0${d}T12:00:00Z`)
  await notice(); await notice()
  let n = await notices()
  assert.deepEqual(n.map(x => x.title), ['이 속도면 1월 27일쯤 이번 달 AI 한도에 닿습니다', '이번 달 몫을 다 쓴 AI: 릴스'])
  await spend('agent-chat', 85, '2027-01-09T12:00:00Z')
  await notice(); await notice()
  n = await notices()
  assert.deepEqual(n.slice(2).map(x => x.title), ['이번 달 AI 사용량이 한도의 80%를 넘었습니다', '이번 달 몫을 다 쓴 AI: 비서 채팅 (가벼운 모델로 계속 답함)'])
  await spend('agent-chat', 40, '2027-01-09T12:00:00Z')
  await notice(); await notice()
  n = await notices()
  assert.deepEqual(n.slice(4).map(x => x.title), ['이번 달 AI 사용량이 한도에 닿았습니다'])
  assert.ok(n.every(x => x.user_id === BOSS && x.kind === '시스템' && !/달러|\$|\d{2,}(\.\d+)?원|190|180/.test(x.title + x.body)))
  // 한도를 올리면 새 한도에 다시 닿을 때 또 알린다. 같은 값을 다시 적는 것은 아니다
  await as('authenticated', 'select ai_budget_set_limit(190)', BOSS)
  await notice()
  assert.equal((await notices()).length, 5)
  await as('authenticated', 'select ai_budget_set_limit(200)', BOSS)
  await db.exec('truncate notifications')
  await spend('agent-chat', 5, '2027-01-09T12:00:00Z')
  await notice()
  assert.equal((await notices())[0].title, '이번 달 AI 사용량이 한도에 닿았습니다')
  await at('2027-02-10T00:00:00Z')
  await db.exec('truncate notifications')
  await notice()
  assert.equal((await notices()).length, 0, '새 달은 처음부터')
})

test('Console 이 먼저 멈춘 달에는 닿았다는 알림 하나뿐이고, 풀린 뒤에도 80%와 곧 닿는다는 말을 덧붙이지 않는다', async () => {
  for (let d = 1; d <= 9; d++) { await spend('agent-chat', 6, `2027-01-0${d}T12:00:00Z`); await spend('video-plan', 4, `2027-01-0${d}T12:00:00Z`); await spend('auto-writer', 7, `2027-01-0${d}T12:00:00Z`) }
  await db.query('select ai_console_blocked()'); await db.query('select ai_console_blocked()')
  assert.deepEqual((await notices()).map(x => x.title), ['이번 달 AI 사용량이 한도에 닿았습니다'])
  await at('2027-01-10T07:00:00Z')
  await notice()
  assert.ok((await notices()).every(x => !/80%|속도면/.test(x.title)))
})

test('ok 와 say 만 읽는 예전 함수, 예약 AI 한도, 사용량 기록이 그대로 된다', async () => {
  for (const s of ['agent-chat', 'video-plan', 'api-agents', 'auto-writer', 'comment-reply', 'plan-writer', '모르는 이름']) {
    const v = await state(s)
    assert.equal(v.ok, true); assert.equal(v.say, '')
  }
  let a = await one('select api_agent_budget()')
  assert.deepEqual([Number(a.month_usd), Number(a.cap_usd)], [0, 39.71])
  await db.exec("insert into api_agent_runs(started_at, usd) values('2027-01-05', 40); insert into growth_ai_usage(created_at, reserved_usd, actual_usd) values('2027-01-05', 9, 1), ('2027-01-05', 2, null)")
  a = await one('select api_agent_budget()')
  assert.deepEqual([Number(a.month_usd), Number(a.cap_usd)], [40, 41], '덜 쓴 몫이 있으면 조금씩 더')
  assert.equal(Number((await budget()).groups.find(g => g.key === 'etc').spent), 3)
  await spend('agent-chat', 60, '2027-01-05')
  a = await one('select api_agent_budget()')
  assert.ok(a.month_usd >= a.cap_usd)
  for (const v of [await state('api-agents')]) { assert.equal(v.ok, false); assert.notEqual(v.say, '') }
  const r = await one("select ai_usage_record('agent-chat', null, 'claude-sonnet-5-5', 0, 0, 1000000, 0, 0)")
  assert.equal(r.ok, true)
  assert.equal(Number(await one("select usd from ai_usage_log order by id desc limit 1")), 0.1, '캐시 읽기 값')
})

test('권한: 서버 함수용은 서버만, 한도 바꾸기는 관리자만', async () => {
  for (const role of ['anon', 'authenticated']) {
    for (const q of ["ai_budget_state('agent-chat')", 'ai_console_blocked()', 'private.ai_budget_now()', 'private.ai_budget_notice()']) await assert.rejects(as(role, `select ${q}`, BOSS), denied, `${role} ${q}`)
  }
  await assert.rejects(as('anon', 'select ai_budget_set_limit(200)', BOSS), denied)
  await assert.rejects(as('authenticated', 'select ai_budget_set_limit(200)', STAFF), denied)
  assert.equal((await as('service_role', "select ai_budget_state('agent-chat')")).ok, true)
  await as('service_role', 'select ai_console_blocked()')
  assert.equal((await as('authenticated', 'select ai_budget_overview()', BOSS)).groups[0].mode, 'stop')
})

test('다시 돌려도 같고, 한도 숫자는 건드리지 않는다', async () => {
  const look = () => rows("select (select jsonb_agg(a order by code) from api_agents a) a, (select jsonb_agg(m order by model) from ai_model_rates m) m, (select value from app_settings where key = 'ai_budget') b, (select count(*) from usage_checks) c")
  const was = await look()
  await db.exec(modesSql)
  assert.deepEqual(await look(), was)
  assert.equal(was[0].b.limit_usd, 190)
  const by = Object.fromEntries(was[0].a.map(x => [x.code, x]))
  assert.deepEqual([by.SNS.times, by.SNS.weekdays, by.CLIENT.weekdays, by.SEO.web_max], [['08:27'], [1, 3, 5], [1, 2, 3, 4, 5], 11])
  assert.match(by.SEO.instructions, /do not save it again\. Use web search \(Korean user wording\)\.$/)
})

test('알림 종류 고침: 표가 거절하던 세 함수가 알림을 넣고, 아침 알림에서 미수금만 빠진다', async () => {
  const fn = async (name, head) => {
    const sql = await file(name), from = sql.indexOf(head)
    assert.ok(from >= 0, name)
    const body = sql.slice(from), q = /as (\$\w*\$)/i.exec(body)
    return body.slice(0, body.indexOf(q[1], q.index + q[0].length) + q[1].length) + ';'
  }
  await db.exec(`
    create table tasks(assignee_id uuid, created_by uuid, status text, due_date date);
    create table payments(direction text, is_estimate boolean default false, status text, due_date date, amount bigint);
    create table private.sales_ops_steps(step text primary key, label text, grace_min int not null, enabled boolean default true, consecutive_fails int default 0, last_error text, alerted_at timestamptz);
    create table private.sales_ops_daily(day date, step text); create table private.sales_ops_days(day date primary key, healthy boolean, final boolean, detail jsonb, checked_at timestamptz);
    create function private.sales_ops_judge(date) returns jsonb language sql as $$ select '{"healthy": true}'::jsonb $$;
    create table private.sales_dm_inbound(mid text primary key, ig_user text, username text, body text, received_at timestamptz, opt_out boolean);
    create table sales_prospects(source text, source_key text, name text, entity_kind text, contact text, evidence text, event_data jsonb, source_updated_at timestamptz, blocked boolean, next_action text, unique(source, source_key));
    insert into private.sales_ops_steps(step, label, grace_min, consecutive_fails) values ('execution_material', '실행 묶음 준비', 2, 0), ('dispatch', '발송', 1, 3);
  `)
  await db.exec(await fn('0033_weekday_alerts.sql', 'create or replace function public.daily_digest()'))
  await db.exec(await fn('20261116120000_sales_ops_pulse.sql', 'create or replace function private.sales_ops_check()'))
  await db.exec(await fn('20261117100500_sales_dm_erase_request.sql', 'create or replace function public.sales_dm_receive('))
  await db.exec(await fn('20261120190000_instagram_token_refresh.sql', 'create or replace function private.instagram_token_refresh()'))
  await db.exec('revoke all on function sales_dm_receive(jsonb) from public, anon, authenticated')
  const dm = () => db.query('select sales_dm_receive($1::jsonb)', [JSON.stringify([{ ig_user: '1234567', mid: randomUUID(), text: '제 정보 삭제 요청합니다', timestamp: 1798761600000 }])])
  await assert.rejects(dm(), e => e.code === '23514')

  const fix = await file('20261230180000_notice_kind_fix.sql')
  await db.exec(fix); await db.exec(fix)
  await dm(); await db.query('select private.sales_ops_check()')
  const n = await notices()
  assert.ok(n.some(x => x.title.startsWith('Instagram 개인정보 삭제 요청')) && n.some(x => x.title.startsWith('영업 자동화 점검 필요')) && n.every(x => x.kind === '시스템'))
  assert.match(await one("select prosrc from pg_proc where proname = 'instagram_token_refresh'"), /p\.id, '시스템'/)
  await assert.rejects(as('authenticated', "select sales_dm_receive('[]')"), denied)
  assert.equal(await one("select grace_min from private.sales_ops_steps where step = 'execution_material'"), 5)
  assert.equal(await one("select grace_min from private.sales_ops_steps where step = 'dispatch'"), 1)

  await db.exec("truncate notifications; insert into payments(direction, status, due_date, amount) values('지급', '예정', '2020-01-01', 5), ('수금', '예정', '2020-01-01', 7)")
  await db.query("insert into tasks values($1, null, '예정', '2020-01-01')", [STAFF])
  // 평일에만 보내므로 요일 확인만 빼고 돌려 본다
  const digest = await one("select pg_get_functiondef('daily_digest()'::regprocedure)")
  assert.doesNotMatch(digest, /미수금/)
  await db.exec(digest.replace('extract(isodow from v_today) > 5', 'false'))
  await db.query('select daily_digest()')
  assert.deepEqual((await notices()).map(x => x.title).sort(), ['오늘 확인할 할 일 1건', '지급 예정 1건'])
})
