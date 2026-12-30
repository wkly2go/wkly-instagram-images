// 팀원 알림: 급한 것만 바로 · 나머지는 평일 아침 한 통 · 비서 방에서 읽으면 알림도 읽음 (2026-12-30)
import { before, beforeEach, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [BOSS, ME, AI, HELPER, TASK_AI, TASK_ME, TASK_AUTO, ROOM] = Array.from({ length: 8 }, () => randomUUID())
const file = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
const rows = async (sql, args) => (await db.query(sql, args)).rows
const send = (user, kind, title, link = '/my', body = null) => db.query('insert into notifications(user_id,kind,title,body,link) values($1,$2,$3,$4,$5)', [user, kind, title, body, link])
const mine = (user = ME) => rows('select title,body,link,read_at is not null as read,read_by_system as sys,held_at is not null as held from notifications where user_id=$1 order by id', [user])
const urgent = async (kind, title, link = '/my', user = ME) => (await rows('select private.notification_must_see($1,$2,$3,$4) v', [kind, title, link, user]))[0].v
const morning = async () => (await rows('select private.notification_morning_tick() v'))[0].v

before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role;create schema private;create schema cron;create schema auth;
  create function auth.uid() returns uuid language sql as $$select null::uuid$$;
  create table cron.job(jobname text primary key,schedule text,command text);
  create function cron.schedule(a text,b text,c text) returns bigint language sql as $$insert into cron.job values(a,b,c) on conflict(jobname) do update set schedule=excluded.schedule;select 1::bigint$$;
  create table profiles(id uuid primary key,role text,active boolean default true,is_agent boolean default false);
  create table tasks(id uuid primary key,created_by uuid);
  create table attendance(user_id uuid,day date);
  create table work_logs(user_id uuid,log_date date);
  create table acct_holidays(day date primary key);
  create table ai_agents(profile_id uuid,owner_id uuid,private boolean,created_at timestamptz default now());
  create table chat_rooms(id uuid primary key default gen_random_uuid(),name text,description text,members uuid[],dm_key text unique,created_by uuid);
  create table chat_messages(id bigserial primary key,room_id uuid,user_id uuid,content text,created_at timestamptz default now());
  create table chat_reads(user_id uuid,room_id uuid,last_read_at timestamptz,primary key(user_id,room_id));
  create table notifications(id bigserial primary key,user_id uuid not null,kind text not null check(kind in ('할 일','알람','승인','일일 보고','멘션','시스템','결제')),title text not null,body text,link text,created_at timestamptz not null default now(),read_at timestamptz,read_by_system boolean not null default false,relayed_at timestamptz);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table pushed(title text);
  create function private.push_on_notification() returns trigger language plpgsql as $$begin insert into public.pushed values(new.title);return null;end$$;
  create function private.notification_family(p_kind text,p_title text) returns text language sql immutable as $$select case when p_title ~ '^(오늘 확인할 할 일|기한 초과)' then p_kind||'|'||regexp_replace(p_title,'[0-9]+','#','g') end$$;
  create function private.notification_bundled(p_kind text,p_title text) returns boolean language sql immutable as $$select p_title ~ '^(오늘 확인할 할 일|오늘 업무 일지가 없습니다)' or (p_kind='승인' and p_title ~ '신청 (승인|반려)')$$;
  create function private.notifications_bundle() returns trigger language plpgsql as $$begin return new;end$$;
  create function private.capability_measure() returns int language plpgsql as $$declare v3 int;begin
  select count(*) into v3
    from public.notifications n join public.profiles p on p.id = n.user_id where not p.is_agent and n.created_at > now() - interval '30 days';
  return v3;end$$;
  create trigger notifications_n_bundle before insert on notifications for each row execute function private.notifications_bundle();`)
  const sql = await file('20261230120000_staff_morning_notice.sql')
  assert.match(sql, /extract\(isodow from v_day\) > 5/)
  await db.exec(sql)
  await db.exec(sql) // 두 번 돌려도 같음
  // 시험하는 날이 주말이어도 돌게 요일 판단만 뺌
  const def = (await rows(`select pg_get_functiondef('private.notification_morning_tick(boolean)'::regprocedure) d`))[0].d
  await db.exec(def.replace('extract(isodow from v_day) > 5 or ', ''))
  await db.query(`insert into profiles(id,role,is_agent) values($1,'admin',false),($2,'member',false),($3,'member',true),($4,'member',true)`, [BOSS, ME, AI, HELPER])
  await db.query('insert into tasks values($1,$2),($3,$4),($5,null)', [TASK_AI, AI, TASK_ME, ME, TASK_AUTO])
  await db.query('insert into ai_agents(profile_id,owner_id,private) values($1,$2,true)', [HELPER, ME])
  await db.query('insert into chat_rooms(id,dm_key) values($1,$2)', [ROOM, [ME, HELPER].sort().join(':')])
})
beforeEach(() => db.exec('truncate notifications,pushed,chat_messages,chat_reads,attendance,acct_holidays,work_logs'))
after(() => db.close())

test('one classifier says what goes out at once', async () => {
  for (const [kind, title, link] of [
    ['승인', '촬영 소품 구매 · 승인됨', '/approvals?view=mine&id=1'], ['승인', '휴가 승인 · 연차', '/team'], ['승인', '외근 신청 반려 · 12-30', '/team'],
    ['승인', '검수 요청: 릴스', '/review'], ['승인', '수정 요청: 릴스', '/review'], ['멘션', '언급했어요', '/chat'],
    ['알람', '문의 답장 필요 — 가나', '/sales'], ['알람', '고객 답장 · 회신 필요 — 가나', '/sales'], ['알람', '[회사] 홈페이지 새 문의: 가나', null],
    ['알람', '출근 기록이 없습니다', '/'], ['할 일', '기한 초과 3건', '/my'], ['알람', '알람 · 전화', '/projects'],
    ['할 일', '새 할 일 배정 · 정리', `/projects?task=${TASK_AI}`],
    ['할 일', '새 할 일 배정 · 저절로 생긴 일', `/projects?task=${TASK_AUTO}`], ['할 일', '새 할 일 배정 · [실사용 확인] 정리', '/checks?id=1'],
    ['할 일', '3시입니다. 견적서를 보낼 시간입니다', '/my'], ['알람', '인터뷰 섭외 답장 — 가나', '/sales'], ['시스템', '릴스 멘트 확인', '/ads?tab=video'],
  ]) assert.equal(await urgent(kind, title, link), true, title)
  for (const [kind, title, link] of [
    ['승인', '승인됨: 릴스', '/review'], ['승인', '게시됨: 릴스', '/review'], ['승인', '외근 신청 승인 · 12-30', '/team'], ['승인', '현장 직출 신청 승인 · 12-30', '/team'],
    ['할 일', '오늘 마감 미완료 2건 · 가나', '/my'], ['할 일', '주간 보고 초안이 준비됐습니다', '/team'], ['승인', '휴대폰 출근 승인 · 12-30', '/team'],
    ['알람', '오늘 업무 일지가 없습니다', '/work'], ['시스템', '투표 · 이름', '/vote'], ['일일 보고', '[AI 보고] 조사', '/agents'],
    ['알람', '[회사] 홈페이지 새 리포트 신청: 가나', null], ['할 일', '새 할 일 배정 · 내가 만든 것', `/projects?task=${TASK_ME}`],
  ]) assert.equal(await urgent(kind, title, link), false, title)
  // 관리자 규칙은 예전 그대로
  assert.equal(await urgent('승인', '승인됨: 릴스', '/review', BOSS), true)
  assert.equal(await urgent('할 일', '새 할 일 배정 · 정리', `/projects?task=${TASK_AI}`, BOSS), false)
})

test('quiet items stay in the list and arrive once in the morning', async () => {
  await send(ME, '알람', '오늘 업무 일지가 없습니다', '/work')
  await db.query(`update notifications set held_at=now()-interval '1 day'`)
  await send(ME, '시스템', '투표 · 이름', '/vote')
  await send(ME, '할 일', '오늘 확인할 할 일 2건', '/projects?view=mine', '오늘 마감 1건 · 기한 지남 1건')
  await send(ME, '할 일', '오늘 확인할 할 일 3건', '/projects?view=mine', '오늘 마감 1건 · 기한 지남 2건')
  await send(ME, '멘션', '언급했어요', '/chat')
  await send(BOSS, '시스템', '투표 · 이름', '/vote')
  assert.deepEqual((await mine()).map(n => [n.title, n.read, n.sys]), [
    ['오늘 업무 일지가 없습니다', true, true], ['투표 · 이름', true, true], ['오늘 확인할 할 일 3건', true, true], ['언급했어요', false, false]])
  assert.deepEqual((await rows('select title from pushed')).map(x => x.title), ['언급했어요', '투표 · 이름'])
  assert.equal((await mine(BOSS))[0].read, false)

  assert.deepEqual(await morning(), { sent: 1, items: 3, dry: false })
  const list = await mine()
  assert.equal(list.length, 5)
  const b = list.at(-1)
  assert.match(b.title, /^아침 알림 · \d\d\.\d\d · 3건$/)
  assert.equal(b.read, false)
  const lines = b.body.split('\n')
  assert.equal(lines[0], '안내 2건 · 할 일 1건')
  assert.equal(lines[1], '· 오늘 확인할 할 일 3건 (오늘 마감 1건 · 기한 지남 2건)')
  assert.equal(lines[2], '· 투표 · 이름')
  assert.match(lines[3], /^· \d\d\.\d\d 업무 일지가 없습니다$/)
  // 같은 날 한 번만
  await send(ME, '시스템', '자료가 올라왔습니다', '/company')
  assert.equal((await morning()).sent, 0)
  // 하나뿐이면 그 화면으로 · 쉬는 날은 넘김
  await db.exec('truncate notifications')
  await send(ME, '시스템', '자료가 올라왔습니다', '/company')
  await db.exec(`insert into acct_holidays values((now() at time zone 'Asia/Seoul')::date)`)
  assert.equal((await morning()).sent, 0)
  await db.exec('truncate acct_holidays')
  assert.equal((await morning()).sent, 1)
  assert.equal((await mine()).at(-1).link, '/company')
})

test('a work log written later drops the missing-log line', async () => {
  await send(ME, '알람', '오늘 업무 일지가 없습니다', '/work')
  await db.query(`insert into work_logs values($1,(now() at time zone 'Asia/Seoul')::date)`, [ME])
  assert.equal((await morning()).sent, 0)
  await send(ME, '시스템', '투표 · 이름', '/vote')
  assert.deepEqual(await morning(), { sent: 1, items: 1, dry: false })
})

test('reading the assistant room reads the relayed notice', async () => {
  await send(ME, '알람', '문의 답장 필요 — 가나', '/sales')
  await send(ME, '승인', '검수 요청: 릴스', '/review')
  await send(ME, '알람', '출근 기록이 없습니다', '/')
  await db.query(`insert into attendance values($1,(now() at time zone 'Asia/Seoul')::date)`, [ME])
  await db.exec(`update notifications set created_at=now()-interval '30 minutes' where title not like '검수%'`)
  assert.equal((await rows('select private.notification_relay_tick() v'))[0].v.sent, 1)
  assert.equal((await rows('select content from chat_messages'))[0].content.split('\n')[0], '[알림] 문의 답장 필요 — 가나')
  await db.query(`insert into chat_reads values($1,$2,now()-interval '1 hour')`, [ME, ROOM])
  assert.equal((await mine())[0].read, false)
  await db.exec(`update chat_reads set last_read_at=now()+interval '1 second'`)
  assert.deepEqual((await mine()).map(n => [n.read, n.sys]), [[true, false], [false, false], [false, false]])
})

test('an unread notice from yesterday can be relayed again, and held items are not counted', async () => {
  await send(ME, '알람', '출근 기록이 없습니다', '/')
  await db.exec(`update notifications set created_at=now()-interval '24 hours',relayed_at=now()-interval '23 hours'`)
  await send(ME, '알람', '출근 기록이 없습니다', '/')
  assert.deepEqual(await rows('select relayed_at from notifications'), [{ relayed_at: null }])
  await send(ME, '시스템', '투표 · 이름', '/vote')
  assert.equal((await rows('select private.capability_measure() v'))[0].v, 1)
  assert.equal((await rows(`select schedule from cron.job where jobname='notification_morning'`))[0].schedule, '4 0 * * 1-5')
})
