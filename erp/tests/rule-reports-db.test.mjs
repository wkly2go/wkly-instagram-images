// 규칙으로 쓰는 아침 정리 · 메일 확인 · 저녁 정리 · 보고 셋 (2026-12-30 · 20261230210000). 이름과 숫자는 모두 지어낸 것
import { before, beforeEach, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [BOSS, ME, OFF, AI_B, AI_M, AI_O, P1, P2, P3] = Array.from({ length: 9 }, () => randomUUID())
const file = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
const clocked = sql => sql.replace(/\bnow\(\)/g, 'public.fake_now()')
const rows = async (sql, args) => (await db.query(sql, args)).rows
const one = async (sql, args) => Object.values((await rows(sql, args))[0])[0]
/** 한국 시각으로 시계를 맞춤 */
const at = kst => db.query("select set_config('test.now', $1, false)", [`${kst}+09:00`])
const brief = (dry = false) => one('select private.rule_morning_brief($1)', [dry])
const watch = () => one('select private.rule_mail_watch()')
const said = (ai, head = '[아침 정리]') => rows('select content from chat_messages where user_id = $1 and content like $2 order by id', [ai, `${head}%`]).then(r => r.map(x => x.content))
const notes = () => rows('select user_id, kind, title, body, link from notifications order by id')
const reports = () => rows('select job_name, title, verdict, summary, body from agent_reports order by title')
const task = (o) => db.query("insert into tasks(id, title, assignee_id, created_by, status, due_date, start_date, created_at) values(gen_random_uuid(), $1, $2, $3, $4, $5, $6, '2027-01-01')", [o.title, o.to ?? null, o.by ?? BOSS, o.status ?? '할 일', o.due ?? null, o.start ?? null])
const mail = (id, o = {}) => db.query('insert into mail_index(id, thread_id, subject, from_name, from_addr, labels, project_ids, link_how, sent_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9)',
  [id, o.thread ?? `t-${id}`, '비밀 제목', o.name ?? '홍길동', o.from ?? 'a@example.com', o.labels ?? ['INBOX'], o.projects ?? [], o.how ?? 'code', `${o.at}+09:00`])
const ad = (platform, campaign, day, cost, conv = 0, clicks = 10) => db.query('insert into ad_daily(platform, campaign, date, impressions, clicks, cost, conversions) values($1,$2,$3,1000,$4,$5,$6)', [platform, campaign, day, clicks, cost, conv])
let sql = ''

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role; create schema private; create schema cron;
    create function public.fake_now() returns timestamptz language sql stable as $$ select current_setting('test.now')::timestamptz $$;
    create table cron.job(jobname text primary key, schedule text, command text);
    create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job values(a, b, c) on conflict(jobname) do update set schedule = excluded.schedule; select 1::bigint $$;
    create table profiles(id uuid primary key, name text, role text, active boolean default true, is_agent boolean default false);
    create table ai_agents(profile_id uuid, owner_id uuid, private boolean, created_at timestamptz default now());
    create table api_agents(code text primary key, enabled boolean);
    create table acct_holidays(day date primary key);
    create table leave_records(id uuid default gen_random_uuid(), profile_id uuid, kind text, start_date date, end_date date, status text, created_at timestamptz default now());
    create table work_plans(id uuid default gen_random_uuid(), user_id uuid, day date, kind text, place text, status text, created_at timestamptz default now());
    create table work_logs(user_id uuid, log_date date);
    create table tasks(id uuid primary key, title text, assignee_id uuid, created_by uuid, status text, due_date date, start_date date, completed_at timestamptz, created_at timestamptz);
    create table approvals(id uuid default gen_random_uuid(), title text, status text, approver_id uuid, created_at timestamptz default now());
    create table projects(id uuid primary key, name text, status text, owner_id uuid);
    create table mail_index(id text primary key, thread_id text, subject text, from_name text, from_addr text, labels text[], project_ids uuid[], link_how text, sent_at timestamptz);
    create table sales_interviews(id uuid primary key default gen_random_uuid(), brand text, stage text, emails text[] default '{}', owner_id uuid, form_sent_at timestamptz, material_due date, upload_on date);
    create table sales_interview_forms(interview_id uuid, status text, first_seen_at timestamptz, submitted_at timestamptz);
    create table private.sales_inquiry_threads(thread_id text);
    create table popup_outreach(popup_id uuid, thread_id text, replied_at timestamptz, stopped boolean default false);
    create table web_inquiries(id uuid default gen_random_uuid(), site text, kind text, status text, submitted_at timestamptz, is_test boolean default false);
    create table ad_daily(platform text, campaign text, date date, impressions int, clicks int, cost int, conversions numeric);
    create table ad_autopilot_settings(mode text, kill_switch boolean);
    create table payments(direction text, is_estimate boolean default false, status text, due_date date, amount bigint);
    create table app_settings(key text primary key, value jsonb not null);
    create table chat_rooms(id uuid primary key default gen_random_uuid(), name text, description text, members uuid[], dm_key text unique, created_by uuid);
    create table chat_messages(id bigserial primary key, room_id uuid, user_id uuid, content text, created_at timestamptz default public.fake_now());
    create table notifications(id bigserial primary key, user_id uuid not null, kind text not null check(kind in ('할 일','알람','승인','일일 보고','멘션','시스템','결제')), title text not null, body text, link text, read_at timestamptz, created_at timestamptz default public.fake_now());
    create function public.notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text) returns bigint language sql as $$ insert into public.notifications(user_id, kind, title, body, link) values(p_user, p_kind, p_title, p_body, p_link) returning id $$;
    create table agent_reports(id uuid default gen_random_uuid(), job_name text, report_date date, run_at timestamptz, verdict text check(verdict in ('완료','변동 없음','일부 실패','실패','미실행','진행 중')), title text, summary text, body text, unique(job_name, report_date, title));
    create table usage_checks(key text primary key, area text, device text, who text, title text, steps text, expect text, path text, since date, sort int);
    insert into api_agents values ('IV', true), ('HQ', true), ('AD', true), ('SNS', true), ('INT-RES', true), ('CLIENT', true), ('TREND', false), ('SEO', true);
  `)
  await db.query(`insert into profiles(id, name, role, is_agent) values ($1,'가대표','admin',false), ($2,'나팀원','member',false), ($3,'다휴가','member',false), ($4,'비서1','member',true), ($5,'비서2','member',true), ($6,'비서3','member',true)`, [BOSS, ME, OFF, AI_B, AI_M, AI_O])
  await db.query('insert into ai_agents(profile_id, owner_id, private) values ($1,$2,true), ($3,$4,true), ($5,$6,true)', [AI_B, BOSS, AI_M, ME, AI_O, OFF])
  sql = clocked(await file('20261230210000_rule_reports.sql'))
  await at('2027-01-13T08:30:00')
  await db.exec(sql)
  await db.exec(sql) // 두 번 돌려도 같음
})
after(() => db.close())
beforeEach(async () => {
  await db.exec("truncate tasks, approvals, projects, mail_index, sales_interviews, sales_interview_forms, private.sales_inquiry_threads, popup_outreach, web_inquiries, ad_daily, ad_autopilot_settings, payments, chat_messages, chat_rooms, notifications, agent_reports, acct_holidays, leave_records, work_plans, work_logs; delete from app_settings where key = 'rule_mail_watch'")
  await db.query("insert into projects values ($1,'[시험] 가 팝업','진행',$4), ($2,'[시험] 나 전시','문의',null), ($3,'[시험] 다 매장','완료',$4)", [P1, P2, P3, ME])
  await at('2027-01-13T08:30:00') // 수요일
})
const lines = text => text.split('\n').slice(1)
const tidy = (list, name) => { assert.ok(list.length <= 6, `${name} ${list.length}줄`); for (const l of list) assert.ok(l.length <= 90 && /^[가-힣 ]{2,8}: \S/.test(l), `${name}: ${l}`) }

test('아침 정리: 볼 것이 있는 사람에게만 여섯 줄 안으로 한 통, 다시 돌려도 한 통', async () => {
  for (let i = 0; i < 5; i++) await task({ title: `아주 긴 이름의 할 일을 적어 둔 것 번호 ${i} 그리고 더 긴 설명`, to: ME, due: '2027-01-13' })
  await task({ title: '잔금 45,000,000원\n받기', to: ME, due: '2027-01-04' })
  await task({ title: '도면 시작', to: ME, due: '2027-01-20', start: '2027-01-13' })
  await db.query("insert into work_plans(user_id, day, kind, place, status) values($1,'2027-01-13','현장 직출','성수','승인'), ($1,'2027-01-14','외근','합정','대기')", [ME])
  await db.query("insert into approvals(title, status, approver_id) values('소품 구매 1,200,000', '대기', $1), ('담당 없는 결재', '대기', null), ('끝난 결재', '승인', $1)", [BOSS])
  await mail('m1', { projects: [P1], at: '2027-01-12T20:00:00' }); await mail('m2', { projects: [P2], at: '2027-01-12T21:00:00' })
  await mail('m3', { projects: [P1], at: '2027-01-12T10:00:00' }); await mail('m4', { projects: [P3], at: '2027-01-12T20:00:00' })
  await mail('m5', { projects: [P1], at: '2027-01-12T20:00:00', labels: ['SENT'] })
  await db.exec("insert into web_inquiries(site, kind, status, submitted_at) values('TW','문의','신규','2027-01-12'), ('AR','문의','신규','2027-01-12'), ('TW','구독','신규','2027-01-12')")
  assert.equal((await brief(true)).sent, 2)
  assert.deepEqual(await said(AI_M), [], '미리 보기는 보내지 않음')
  assert.equal((await brief()).sent, 2)
  await brief()
  const [mine, ...more] = await said(AI_M), [boss] = await said(AI_B)
  assert.equal(more.length, 0, '같은 날 두 번 없음')
  tidy(lines(mine), '팀원'); tidy(lines(boss), '관리자')
  assert.deepEqual(lines(mine).map(l => l.split(':')[0]), ['오늘 일정', '마감', '지연', '새 메일'])
  assert.match(mine, /오늘 일정: 2건 · 현장 직출 성수, 도면 시작 \(시작\)/)
  assert.match(mine, /마감: 오늘 5건/)
  assert.match(mine, /지연: 1건 \(가장 오래된 기한 01\.04\) · 잔금 ○원 받기/)
  assert.match(mine, /새 메일: \[시험\] 가 팝업 2통$/, '내가 담당인 진행 중 프로젝트만')
  assert.match(boss, /결재: 기다리는 것 3건/)
  assert.match(boss, /새 메일: \[시험\] 가 팝업 1통, \[시험\] 나 전시 1통/)
  assert.match(boss, /맡긴 일 가운데 늦은 것 1건 · 더위클리 새 문의 1건 · 아트리어 새 문의 1건/)
  assert.ok(![mine, boss].some(t => /[0-9],[0-9]{3}|비밀 제목/.test(t)), '금액과 메일 제목은 옮기지 않음')
  assert.deepEqual(await said(AI_O), [], '볼 것이 없으면 보내지 않음')
})

test('아침 정리: 쉬는 날 · 휴가에는 없고, 월요일에는 금요일 저녁부터의 메일을 센다', async () => {
  await task({ title: '할 일', to: OFF, due: '2027-01-13' })
  await db.query("insert into leave_records(profile_id, kind, start_date, end_date, status) values($1,'연차','2027-01-12','2027-01-14','승인')", [OFF])
  assert.deepEqual(await brief().then(r => [r.sent, r.skipped]), [0, 3])
  await db.exec("insert into acct_holidays values('2027-01-13')")
  assert.equal((await brief()).skip, '쉬는 날')
  await at('2027-01-16T08:30:00')
  assert.equal((await brief()).skip, '쉬는 날')
  await at('2027-01-18T08:30:00')
  await mail('m1', { projects: [P2], at: '2027-01-15T19:00:00' }); await mail('m2', { projects: [P2], at: '2027-01-15T12:00:00' })
  await brief()
  assert.match((await said(AI_B))[0], /새 메일: \[시험\] 나 전시 1통/)
})

test('아침 정리를 받은 사람에게는 같은 할 일 알림을 또 보내지 않는다', async () => {
  await task({ title: '가', to: ME, due: '2027-01-13' }); await task({ title: '나', to: OFF, due: '2027-01-13' })
  await db.query("insert into leave_records(profile_id, kind, start_date, end_date, status) values($1,'연차','2027-01-12','2027-01-14','승인')", [OFF])
  await db.exec("insert into payments(direction, status, due_date, amount) values('지급','예정','2027-01-13',5)")
  await brief()
  await at('2027-01-13T09:00:00')
  await db.query('select daily_digest()')
  assert.deepEqual((await notes()).map(n => [n.user_id, n.title]), [[OFF, '오늘 확인할 할 일 1건'], [BOSS, '지급 예정 1건']])
  await at('2027-01-14T09:00:00') // 아침 정리가 멈춘 날에는 예전 알림이 그대로
  await db.exec('truncate notifications')
  await db.query('select daily_digest()')
  assert.equal((await notes()).filter(n => n.user_id === ME).length, 1)
})

test('메일 확인: 처음에는 기준만 적고, 새로 온 것이 있을 때만 한 번 알린다', async () => {
  await mail('old', { projects: [P1], at: '2027-01-12T20:00:00' })
  await at('2027-01-13T09:26:00')
  assert.equal((await watch()).sent, 0)
  await mail('n1', { projects: [P1], at: '2027-01-13T09:40:00' }); await mail('n2', { projects: [P2], at: '2027-01-13T09:50:00', name: '김손님' })
  await mail('n3', { at: '2027-01-13T09:50:00' }) // 붙은 곳 없음
  await mail('n4', { projects: [P3], at: '2027-01-13T09:50:00' }) // 끝난 프로젝트
  await mail('n5', { projects: [P1], at: '2027-01-13T09:50:00', from: 'x@thewklyn.com' }); await mail('n6', { projects: [P1], at: '2027-01-13T09:50:00', from: 'no-reply@example.com' })
  await mail('n7', { projects: [P1], at: '2027-01-13T09:50:00', how: 'person' })
  await db.exec("insert into private.sales_inquiry_threads values('t-n8')")
  await mail('n8', { projects: [P1], at: '2027-01-13T09:50:00' }) // 문의 답장 알림이 따로 있음
  await at('2027-01-13T10:26:00')
  assert.deepEqual(await watch(), { sent: 1, new: 2, dry: false })
  const [n] = await notes()
  assert.deepEqual([n.user_id, n.kind, n.title, n.link], [BOSS, '알람', '새 메일 · [시험] 나 전시 외 1곳', '/projects'])
  assert.equal(n.body, '· [시험] 나 전시 — 김손님\n· [시험] 가 팝업 — 홍길동')
  await at('2027-01-13T11:26:00')
  assert.equal((await watch()).sent, 0, '같은 메일은 한 번만')
  // 늦게 프로젝트에 붙은 메일도 잡는다
  await db.query("update mail_index set project_ids = array[$1]::uuid[] where id = 'n3'", [P1])
  await at('2027-01-13T12:26:00')
  assert.equal((await watch()).sent, 1)
  assert.equal((await notes())[1].link, `/projects?id=${P1}`)
  await mail('n9', { projects: [P1], at: '2027-01-13T20:00:00' })
  await at('2027-01-13T20:26:00')
  assert.equal((await watch()).skip, '쉬는 때')
})

test('메일 확인: 아침 정리에서 말한 밤사이 메일은 빼고, 담당 없는 인터뷰와 섭외 답은 따로', async () => {
  await db.exec("insert into sales_interviews(brand, stage, emails, owner_id) values('[시험] 라 브랜드','발송','{b@example.com}',null), ('[시험] 마 브랜드','발송','{c@example.com}','" + ME + "'); insert into popup_outreach(thread_id) values('t-o1')")
  await at('2027-01-12T18:26:00'); await watch()
  await mail('n1', { projects: [P1], at: '2027-01-12T22:00:00' })
  await mail('i1', { from: 'b@example.com', at: '2027-01-12T22:00:00' }); await mail('i2', { from: 'c@example.com', at: '2027-01-12T22:00:00' }); await mail('o1', { at: '2027-01-12T22:00:00', from: 'd@example.com' })
  await at('2027-01-13T08:30:00'); await brief()
  await at('2027-01-13T09:26:00'); await watch()
  assert.deepEqual((await notes()).map(n => n.title).sort(), ['새 메일 · [시험] 라 브랜드', '새 메일 · 섭외 답'])
})

test('메일 확인: 아침 정리가 말하지 못한 메일은 빠뜨리지 않는다', async () => {
  await db.query("insert into tasks(id, title, assignee_id, created_by, status, due_date) values(gen_random_uuid(), '할 일', $1, $1, '할 일', '2027-01-13')", [BOSS])
  await at('2027-01-12T18:26:00'); await watch()
  await mail('late', { projects: [P1], at: '2027-01-12T18:20:00' }) // 저녁 확인 뒤에 들어온 것
  await mail('night', { projects: [P2], at: '2027-01-12T22:00:00' })
  await at('2027-01-13T08:30:00'); await brief()
  assert.match((await said(AI_B))[0], /새 메일: \[시험\] 나 전시 1통$/m)
  await mail('dawn', { projects: [P1], at: '2027-01-13T08:28:00' }) // 아침 정리 뒤에 들어온 것
  await at('2027-01-13T09:26:00'); await watch()
  assert.deepEqual((await notes()).map(n => n.body), ['· [시험] 가 팝업 — 홍길동 2통'])
})

test('저녁 정리: 관리자의 글에만 팀원의 남은 일과 기다리는 결재가 한 줄씩', async () => {
  await task({ title: '가', to: ME, due: '2027-01-13' })
  await db.exec("insert into approvals(title, status) values('나', '대기')")
  await db.query("insert into work_logs values($1,'2027-01-13'), ($2,'2027-01-13')", [BOSS, OFF])
  await at('2027-01-13T18:23:00')
  await db.query('select private.assistant_evening_digest()')
  const [boss] = await said(AI_B, '[오늘 정리]')
  assert.match(boss, /팀원의 오늘 마감 가운데 남은 일 1건 \(나팀원 1건\)/)
  assert.match(boss, /기다리는 결재 1건/)
  assert.ok(!(await said(AI_M, '[오늘 정리]')).some(t => /팀원의|기다리는/.test(t)))
  assert.deepEqual(await said(AI_O, '[오늘 정리]'), [], '일지도 적었고 볼 것도 없으면 예전처럼 보내지 않음')
})

test('인터뷰 · 경영 보고: 예전과 같은 이름으로 여섯 줄 안, 바뀐 것이 없으면 새로 쓰지 않는다', async () => {
  await db.exec(`insert into sales_interviews(brand, stage, form_sent_at, material_due, upload_on, owner_id) values
    ('[시험] 라','인터뷰지 발송','2027-01-02','2027-01-10',null,null), ('[시험] 마','제작',null,null,'2027-01-08',null), ('[시험] 바','답변',null,null,'2027-01-15',null), ('[시험] 사','업로드 완료',null,null,'2027-01-02',null)`)
  await task({ title: '늦은 일', to: ME, due: '2027-01-05' })
  await db.exec("insert into web_inquiries(site, kind, status, submitted_at) values('TW','문의','신규','2027-01-10'), ('AR','문의','확인','2027-01-02')")
  await at('2027-01-13T08:43:00')
  assert.deepEqual(await one('select private.rule_reports()'), { iv: 'saved', hq: 'saved', ad: 'none' })
  const r = await reports()
  assert.deepEqual(r.map(x => [x.job_name, x.title]), [['경영 브리핑 AI', '경영 브리핑 · 2027-01-13'], ['IV 인터뷰 진행 점검', '인터뷰 진행 점검 · 2027-01-13']])
  for (const x of r) { tidy(x.summary.split('\n'), x.title); assert.equal(x.verdict, '완료') }
  assert.match(r[1].body, /7일이 넘었는데 답이 없는 곳 1곳\n- \[시험\] 라 \(01\.02 보냄\)/)
  assert.match(r[1].body, /올릴 날이 지났는데 끝나지 않은 곳 1곳\n- \[시험\] 마/)
  assert.match(r[0].body, /나팀원: 늦은 일 1건/)
  assert.match(r[0].body, /담당이 없는 프로젝트\n- \[시험\] 나 전시 \(문의\)/)
  assert.match(r[0].body, /더위클리: 지난 7일 1건 .*\n- 아트리어: 지난 7일 0건/)
  assert.deepEqual(await notes(), [], '보고는 알림을 보내지 않음')
  await one('select private.rule_reports()')
  assert.equal((await reports()).length, 2, '같은 날 다시 돌려도 한 편')
  await at('2027-01-14T08:43:00')
  assert.equal((await one('select private.rule_reports()')).iv, 'same')
  await at('2027-01-16T08:43:00')
  assert.deepEqual(Object.keys(await one('select private.rule_reports()')), ['ad'], '주말에는 광고만')
})

test('광고 일지: 두 회사가 따로이고, 받지 못한 매체는 확인 안 됨', async () => {
  for (let d = 1; d <= 12; d++) {
    const day = `2027-01-${String(d).padStart(2, '0')}`
    await ad('Naver', '파워링크', day, d >= 6 ? 12000 : 10000)
    await ad('Google', '[아트리어] 검색', day, 5000, d === 12 ? 1.4 : 1)
    await ad('Google', 'ARTERIOR_지도', day, 1000)
    if (d <= 3) await ad('Meta', 'WKLY_대관', day, 3000, 1)
  }
  await db.exec("insert into ad_daily values('Naver', '파워링크', '2026-12-31', 1000, 10, 10000, 0), ('Naver', '파워링크', '2026-12-30', 1000, 10, 10000, 0), ('Naver', '값 없음', '2027-01-12', null, null, null, null); insert into ad_autopilot_settings values('off', false)")
  await at('2027-01-13T08:43:00')
  assert.equal((await one('select private.rule_reports()')).ad, '더위클리 saved, 아트리어 saved')
  const [tw, ar] = (await reports()).filter(x => x.job_name === 'AD 광고 자동화')
  assert.deepEqual([tw.title, ar.title], ['광고 운영 일지 · 더위클리 · 2027-01-13', '광고 운영 일지 · 아트리어 · 2027-01-13'])
  for (const x of [tw, ar]) { tidy(x.summary.split('\n'), x.title); assert.ok(!/[0-9],[0-9]{3}/.test(x.summary), '요약에 금액 없음') }
  assert.match(tw.body, /■ 메타\n- 지난 7일 숫자: 확인 안 됨 \(마지막으로 받은 날 01\.03\)/)
  assert.match(tw.summary, /문제: 메타 숫자를 받지 못했습니다/)
  assert.match(tw.body, /■ 네이버 \(지난 7일 가운데 7일치\)\n- 비용 확인 안 됨/, '하나라도 비면 더한 값을 적지 않음')
  assert.match(tw.body, /파워링크: 비용 84,000 · 클릭 70 · 문의 0/)
  assert.match(tw.body, /값 없음: 비용 확인 안 됨 · 클릭 확인 안 됨 · 문의 확인 안 됨/)
  assert.match(tw.body, /지금 상태: 꺼짐/)
  assert.ok(!/아트리어|ARTERIOR|구글/.test(tw.body) && !/네이버|메타|자동 운영/.test(ar.body))
  assert.match(ar.body, /■ 구글 \(지난 7일 가운데 7일치\)\n- 비용 42,000 \(그 앞 7일과 견줄 자료가 모자람\)/)
  assert.match(ar.body, /- 검색: 비용 35,000 · 클릭 70 · 전환 7.4\n- ARTERIOR_지도: 비용 7,000 · 클릭 70 · 전환 0/)
  assert.match(ar.summary, /돈을 썼는데 7일 동안 문의나 전환이 없는 캠페인 1개/)
  await db.exec("delete from ad_daily where campaign = '값 없음'")
  await one('select private.rule_reports()')
  assert.match((await reports()).find(x => x.title.includes('더위클리')).body, /- 비용 84,000 \(그 앞 7일보다 20% 많음\)/)
})

test('보고 하나가 틀리면 그것만 실패로 남고 나머지는 된다', async () => {
  await db.exec("insert into sales_interviews(brand, stage) values('[시험] 라','답변'); alter table approvals rename column status to status_x")
  try {
    const r = await one('select private.rule_reports()')
    assert.equal(r.iv, 'saved'); assert.match(r.hq, /^fail/)
    assert.equal((await reports()).find(x => x.verdict === '실패').title, '경영 브리핑 · 만들지 못함 · 2027-01-13')
  } finally { await db.exec('alter table approvals rename column status_x to status') }
})

test('끈 에이전트는 검색 노출만 빼고 일곱이고, 되돌릴 수 있고, 권한은 서버만', async () => {
  const on = () => rows('select code from api_agents where enabled order by code').then(r => r.map(x => x.code))
  assert.deepEqual(await on(), ['SEO'])
  await db.exec(sql.match(/-- 되돌리기\(끈 에이전트\): (update .*;)/)[1])
  assert.deepEqual(await on(), ['AD', 'CLIENT', 'HQ', 'INT-RES', 'IV', 'SEO', 'SNS'], '원래 꺼져 있던 것은 꺼진 채로')
  assert.deepEqual((await rows('select jobname from cron.job order by 1')).map(x => x.jobname), ['rule_mail_watch', 'rule_morning_brief', 'rule_reports'])
  assert.equal(Number(await one(`select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace, (values ('anon'), ('authenticated')) r(r)
    where (n.nspname = 'private' or p.proname = 'daily_digest') and p.proname ~ '^(rule_|assistant_evening|daily_digest)' and has_function_privilege(r.r, p.oid, 'execute')`)), 0)
  assert.doesNotMatch(sql.replace(/--.*/g, ''), /net\.http|functions\/v1/, 'AI 나 바깥을 부르지 않음')
})
