// 먼저 확인할 10가지 · 운영 기록으로 저절로 '됨' (2026-12-30 · 20261230140000_usage_checks_first.sql)
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [CEO, A, B, AI] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
const sql = await readFile(new URL('../supabase/migrations/20261230140000_usage_checks_first.sql', import.meta.url), 'utf8')
const row = async key => (await db.query('select key,status,note,checked_by,priority,assignee_id,task_id from usage_checks where key=$1', [key])).rows[0]
const auto = async () => (await db.query('select private.usage_check_auto() n')).rows[0].n

before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema private;create schema cron;
  create table cron.job(name text primary key,at text,cmd text);
  create function cron.schedule(text,text,text) returns void language sql as $$insert into cron.job values($1,$2,$3) on conflict(name) do nothing$$;
  create table profiles(id uuid primary key,role text,title text,active boolean default true,is_agent boolean default false,created_at timestamptz default now());
  create table usage_checks(id uuid primary key default gen_random_uuid(),key text unique,device text default 'PC',who text default '누구나',since date default '2026-12-01',status text default '대기',note text,checked_by uuid,checked_at timestamptz,assignee_id uuid,task_id uuid);
  create table app_settings(key text primary key,value jsonb);
  create table access_log(user_id uuid,day date,source text);
  create table drive_index(id text primary key,project_id uuid,path text);
  create table field_uploads(id uuid primary key default gen_random_uuid(),shot_on date,project_id uuid,files jsonb,in_project boolean default true,created_at timestamptz default now());
  create table reel_posts(review_id uuid,service text,status text,url text,via text,created_at timestamptz,updated_at timestamptz);
  create table auto_slots(id uuid default gen_random_uuid(),day date,hm text,status text,review_id uuid,approved_by uuid);
  create table content_reviews(id uuid primary key,kind text,status text,posted_url text,reel_job_id uuid);
  create table video_edit_jobs(id uuid,status text,preview_path text,finished_at timestamptz);
  create table notifications(title text,created_at timestamptz);
  create table site_photo_drive(orig_file_id text,marked_file_id text,copied_at timestamptz);
  create table company_docs(admin_only boolean,drive_file_id text,drive_url text,created_at timestamptz);
  create table popup_photos(drive_file_id text,created_at timestamptz);
  create table popup_outreach(sent_at timestamptz,replied_at timestamptz,reply_from text default '',image text default '',interview text default '',visit text default '',approved_by uuid,approved_at timestamptz);
  create table comment_replies(platform text,status text,sent_by uuid,reply_id text,sent_at timestamptz);
  create table backlink_articles(checks jsonb,status text,body text,created_at timestamptz);
  create table ad_plans(decided_by uuid,decided_at timestamptz,status text,stopped_at timestamptz);
  create table company_sub_events(id int);create table ad_naver_campaigns(id text);
  create table ad_daily(date date,platform text,campaign text,updated_at timestamptz);`)
  await db.query(`insert into profiles(id,role,title,is_agent) values($1,'admin','대표',false),($2,'member','선임',false),($3,'member','주임',false),($4,'member','비서',true)`, [CEO, A, B, AI])
  await db.query(`insert into access_log values($1,(now() at time zone 'Asia/Seoul')::date,'mobile')`, [B])
  await db.exec(`insert into usage_checks(key,device,who) values('phone-push','휴대폰','누구나'),('cam-album','휴대폰','누구나'),('mail-sender-rule','PC','누구나'),('submit-upload','PC','누구나'),('ledger-close','PC','대표'),
    ('receipt-drop','PC','누구나'),('estimate-share-link','휴대폰','누구나'),('ast-leave','PC','누구나'),('team-dash','PC','대표'),('desk-install-win','PC 프로그램','누구나'),('cam-project-photo','휴대폰','누구나'),('auto-week','PC','대표'),('comment-reply-first','PC','관리자')`)
  await db.exec(sql)
})
after(() => db.close())

test('ten items are picked, the CEO keeps the CEO ones and members share the rest without tasks', async () => {
  const rows = (await db.query('select key,assignee_id,task_id,who from usage_checks where priority is not null')).rows
  assert.equal(rows.length, 10)
  assert.ok(rows.every(r => r.task_id === null && (r.who === '대표' ? r.assignee_id === CEO : [A, B].includes(r.assignee_id))))
  assert.equal((await row('phone-push')).assignee_id, B) // 휴대폰으로 연 사람부터
  assert.equal((await row('auto-week')).assignee_id, null)
  assert.equal((await db.query('select 1 from cron.job')).rows.length, 1)
})

test('running the migration again keeps a changed pick', async () => {
  await db.query(`update usage_checks set priority=null,assignee_id=null where key='ast-leave'`)
  await db.exec(sql)
  assert.equal((await row('ast-leave')).priority, null)
})

test('nothing is marked without records', async () => {
  assert.equal((await db.query(`select 1 from usage_checks where status<>'대기'`)).rows.length, 0)
})

test('phone photos count only for someone who opened the phone app that day, in the right folder', async () => {
  const project = randomUUID()
  await db.query(`insert into drive_index values('f1',$1,'03.현장일보/01.현장사진/261230_현장사진'),('f2',$1,'99.기타')`, [project])
  const up = (by, id, name = '261230_101112.jpg') => db.query(`insert into field_uploads(shot_on,project_id,files) values('2026-12-30',$1,$2)`, [project, JSON.stringify([{ id, by, name }])])
  await up(A, 'f1')
  await up(B, 'f2')
  await up(B, 'f1', 'KakaoTalk_1.jpg') // 휴대폰 촬영 칸으로 올린 것이 아님
  assert.equal(await auto(), 0)
  await up(B, 'f1')
  assert.equal(await auto(), 1)
  const r = await row('cam-project-photo')
  assert.equal(r.status, '됨')
  assert.equal(r.checked_by, null)
  assert.match(r.note, /^기록으로 확인: .*1장/)
})

test('a reopened check needs a record made after it was reopened', async () => {
  await db.query(`update usage_checks set status='대기',note=null where key='cam-project-photo'`)
  assert.equal(await auto(), 0)
  assert.equal((await row('cam-project-photo')).status, '대기')
})

test('an approved slot counts only when each channel got it once near its time; an open task is left to the person', async () => {
  const [late, twice, good] = [randomUUID(), randomUUID(), randomUUID()]
  const slot = id => db.query(`insert into auto_slots(day,hm,status,review_id,approved_by) values('2026-12-28','10:00','올림',$1,$2)`, [id, CEO])
  const post = (id, at) => db.query(`insert into reel_posts values($1,'instagram','올림','https://example.com/p','buffer',$2,$2)`, [id, at])
  for (const id of [late, twice, good]) await slot(id)
  await post(late, '2026-12-28 12:00+09'); await post(twice, '2026-12-28 10:05+09'); await post(twice, '2026-12-28 10:06+09')
  assert.equal(await auto(), 0)
  await post(good, '2026-12-28 10:05+09')
  await db.query(`update usage_checks set task_id=gen_random_uuid() where key='auto-week'`)
  assert.equal(await auto(), 0)
  await db.query(`update usage_checks set task_id=null where key='auto-week'`)
  assert.equal(await auto(), 1)
  assert.match((await row('auto-week')).note, /1편/)
})

test('a record older than the feature does not prove it', async () => {
  await db.query(`insert into comment_replies values('instagram','답함',null,'r1','2026-11-01 10:00+09')`)
  assert.equal(await auto(), 0)
  await db.query(`insert into comment_replies values('instagram','답함',null,'r2','2026-12-26 10:00+09')`)
  assert.equal(await auto(), 1)
})

test('outreach needs both halves: a mail sent after approval and a reply the server read, each newer than the reopening', async () => {
  await db.query(`insert into usage_checks(key,who,since) values('popup-outreach','대표','2026-12-27')`)
  await db.query(`insert into popup_outreach(sent_at,approved_by,approved_at) values('2026-12-28 10:30+09',$1,'2026-12-28 10:29+09')`, [CEO])
  await db.query(`insert into popup_outreach(sent_at,replied_at) values('2026-12-28 10:00+09','2026-12-29 09:00+09')`) // 빈 답
  await db.query(`insert into popup_outreach(sent_at,replied_at,image) values('2026-12-28 10:00+09','2026-12-29 09:00+09','허락')`) // 사람이 고른 답
  assert.equal(await auto(), 0)
  await db.query(`insert into popup_outreach(sent_at,replied_at,reply_from,interview) values('2026-12-28 10:00+09','2026-12-29 09:30+09','메일','허락')`)
  assert.equal(await auto(), 1)
  assert.match((await row('popup-outreach')).note, /1통.*1건/)
  await db.query(`update usage_checks set status='대기',note=null where key='popup-outreach'`)
  await db.query(`insert into popup_outreach(sent_at,approved_by,approved_at) values(now()+interval '1 minute',$1,now())`, [CEO])
  assert.equal(await auto(), 0) // 새로 보낸 메일만으로는 답 읽기가 고쳐졌다고 할 수 없음
})
