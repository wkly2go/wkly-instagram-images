// '나를 기다리는 것' DB 함수 (20261231234000_waiting_for_me) — 이름 · 주소는 모두 지어낸 것 · 남의 것이 보이지 않는지, 처리하면 사라지는지
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [BOSS, ME, MATE, BOT, GONE, P1, P2, PDONE] = Array.from({ length: 8 }, () => randomUUID())
const read = f => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
const fn = async (f, name) => (await read(f)).match(new RegExp(`create or replace function (?:public|private)\\.${name}\\s*\\([\\s\\S]*?\\bas\\s+(\\$\\w*\\$)[\\s\\S]*?\\1;`))[0]
const q = async (sql, args) => (await db.query(sql, args)).rows
const one = async (sql, args) => (await q(sql, args))[0]
async function user(uid, sql, args = [], role = 'authenticated') {
  await db.exec(`select set_config('test.uid','${uid ?? ''}',false);set role ${role}`)
  try { return await q(sql, args) } finally { await db.exec(`reset role;select set_config('test.uid','',false)`) }
}
const list = async uid => user(uid, 'select * from waiting_for_me()')
const refs = async (uid, k) => (await list(uid)).filter(r => !k || r.k === k).map(r => r.ref)
const ago = h => new Date(Date.now() - h * 3600_000).toISOString()
const kday = n => new Date(Date.now() + 9 * 3600_000 + n * 86400_000).toISOString().slice(0, 10)
const put = async (t, r) => (await one(`insert into ${t}(${Object.keys(r)}) values(${Object.keys(r).map((_, i) => `$${i + 1}`)}) returning *`, Object.values(r)))
const OUT = 'haneul@solbit.example', OWN = 'office@studio.example'
const mail = (id, more = {}) => put('mail_index', { id, thread_id: 't1', from_name: '하늘', from_addr: OUT, to_addr: OWN, subject: 'Re: 자료', snippet: '확인 부탁드립니다', sent_at: ago(5), labels: ['INBOX'], project_ids: [P1], ...more })
const inq = more => put('web_inquiries', { brand: '솔빛', kind: '문의', category: '팝업 대행', status: '신규', submitted_at: ago(4), received_at: ago(4), ...more })

before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  grant usage on schema public,auth to anon,authenticated,service_role;
  alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
  create table profiles(id uuid primary key,name text,email text,active boolean default true,is_agent boolean default false,role text default 'member');
  insert into profiles values('${BOSS}','다온',null,true,false,'admin'),('${ME}','가온',null,true,false,'member'),('${MATE}','나래',null,true,false,'member'),('${BOT}','봇',null,true,true,'admin'),('${GONE}','다솜',null,false,false,'member');
  create table app_settings(key text primary key,value jsonb);insert into app_settings values('google_drive_account','{"email":"${OWN}"}');create table private.personal_accounts(email text);
  create table projects(id uuid primary key,name text,status text,owner_id uuid,created_at timestamptz default now());insert into projects values('${P1}','솔빛 팝업','진행','${ME}'),('${P2}','담당 없는 일','제안 · 견적',null),('${PDONE}','끝난 일','완료','${ME}');
  create table leave_records(id uuid primary key default gen_random_uuid(),profile_id uuid,kind text,start_date date,end_date date,status text default '신청',created_at timestamptz default now());
  create table work_plans(id uuid primary key default gen_random_uuid(),user_id uuid,day date,kind text,place text,status text default '대기',created_at timestamptz default now());
  create table ad_plans(id uuid primary key default gen_random_uuid(),title text,status text,created_at timestamptz default now());create table ad_batches(id uuid primary key default gen_random_uuid(),week_on date,status text,created_at timestamptz default now());
  create table payments(id uuid primary key default gen_random_uuid(),direction text,status text,is_estimate boolean default false,due_date date,created_at timestamptz default now());
  create table web_inquiries(id uuid primary key default gen_random_uuid(),brand text,title text,kind text,category text,site_name text,status text,assignee uuid,is_test boolean default false,submitted_at timestamptz,received_at timestamptz);
  create table private.sales_inquiry_threads(inquiry_id uuid primary key,state text,last_in_at timestamptz,thread_id text);
  create table mail_index(id text primary key,thread_id text,from_name text,from_addr text,to_addr text,subject text,snippet text,sent_at timestamptz,labels text[],project_ids uuid[]);
  create table mail_outbox(id uuid primary key default gen_random_uuid(),author_id uuid,project_id uuid,subject text,status text,asked_at timestamptz,updated_at timestamptz default now(),gmail_thread text,reply_mail text);
  create table tasks(id uuid primary key default gen_random_uuid(),title text,assignee_id uuid,created_by uuid,project_id uuid,status text default '할 일',due_date date,origin_ref text,created_at timestamptz default now());
  create table project_bids(project_id uuid primary key,due_at timestamptz,place text,owner_id uuid,created_at timestamptz default now());
  create table collab_rooms(id uuid primary key default gen_random_uuid(),project_id uuid,title text,created_by uuid,closed_at timestamptz);create table collab_guests(id uuid primary key default gen_random_uuid(),name text);
  create table collab_messages(id bigint generated always as identity primary key,room_id uuid,user_id uuid,guest_id uuid,body text,created_at timestamptz default now(),deleted_at timestamptz);
  create table approvals(id uuid primary key default gen_random_uuid(),kind text,title text,status text default '대기',payload jsonb,requested_by uuid,approver_id uuid,decided_by uuid,decision_comment text);
  create table notifications(id bigint generated always as identity primary key,user_id uuid,kind text,title text,body text,link text,read_at timestamptz,read_by_system boolean default false,created_at timestamptz default now());
  create table usage_checks(key text primary key,area text,device text,who text,title text check(char_length(title)<=120),steps text,expect text check(char_length(expect)<=400),path text,since date,sort int);
  create function notify(uuid,text,text,text,text) returns void language sql as $$insert into public.notifications(user_id,kind,title,body,link) values($1,$2,$3,$4,$5)$$;`)
  await db.exec(await fn('0001_init.sql', 'is_active_member')); await db.exec(await fn('20261230160000_mail_auto_project.sql', 'mail_bare')); await db.exec(await fn('20261230160000_mail_auto_project.sql', 'mail_own'))
  await db.exec(await fn('20261231220000_doc_confirm.sql', 'doc_due_text')); await db.exec(await fn('20261231220000_doc_confirm.sql', 'approvals_notify')); await db.exec(await fn('20261231233000_mail_send.sql', 'mail_reply_owner'))
  await db.exec('create trigger approvals_notify after insert or update on approvals for each row execute function approvals_notify()')
  const sql = await read('20261231234000_waiting_for_me.sql')
  const base = await one(`select md5(prosrc) m from pg_proc where proname='approvals_notify'`)
  assert.ok(sql.includes(base.m), `approvals_notify ${base.m}`)
  await db.exec(sql); await db.exec(sql)
})
after(() => db.close())
beforeEach(() => db.exec(`reset role;${['leave_records', 'work_plans', 'ad_plans', 'ad_batches', 'payments', 'web_inquiries', 'private.sales_inquiry_threads', 'mail_index', 'mail_outbox', 'tasks', 'project_bids', 'collab_messages', 'collab_rooms', 'collab_guests', 'approvals', 'notifications', 'private.waiting_done'].map(t => `delete from ${t}`).join(';')};delete from app_settings where key='inquiry_owner'`))

test('권한: 로그인하지 않으면 못 부르고, 속 함수 · 표는 누구도 직접 못 씀 · AI 와 그만둔 사람은 빈 목록', async () => {
  await put('leave_records', { profile_id: ME, kind: '연차', start_date: kday(2), end_date: kday(2) })
  await assert.rejects(user(null, 'select * from waiting_for_me()', [], 'anon'), /permission denied/)
  await assert.rejects(user(ME, 'select * from private.waiting_rows($1)', [BOSS]), /permission denied/)
  await assert.rejects(user(ME, 'select * from private.waiting_done'), /permission denied/)
  for (const u of [BOT, GONE, null]) assert.deepEqual(await list(u), [])
  await assert.rejects(user(GONE, `select waiting_skip('mail','x')`), /팀원만/)
})

test('신청 · 광고 · 낼 돈은 관리자에게만 · 내가 올린 신청은 빼고 · 금액은 어디에도 없음', async () => {
  await put('leave_records', { profile_id: ME, kind: '연차', start_date: kday(2), end_date: kday(3) })
  await put('leave_records', { profile_id: BOSS, kind: '연차', start_date: kday(2), end_date: kday(2) })
  await put('leave_records', { profile_id: ME, kind: '연차', start_date: kday(5), end_date: kday(5), status: '승인' })
  await put('work_plans', { user_id: ME, day: kday(1), kind: '외근', place: '성수' })
  await put('ad_plans', { title: '1월 집행안', status: '승인 대기' }); await put('ad_plans', { title: '지난 안', status: '승인' })
  await put('ad_batches', { week_on: kday(4), status: '승인 대기' }); await put('ad_batches', { week_on: kday(-30), status: '승인 대기' })
  for (const [direction, status, due_date, is_estimate] of [['지급', '예정', kday(0), false], ['지급', '대기', kday(-3), false], ['지급', '완료', kday(-3), false], ['지급', '보류', kday(-3), false], ['지급', '예정', kday(3), false], ['지급', '예정', kday(-3), true], ['수금', '예정', kday(-3), false]]) await put('payments', { direction, status, due_date, is_estimate })
  const b = await list(BOSS)
  assert.deepEqual(b.map(r => r.k).sort(), ['ad', 'ad', 'leave', 'pay', 'plan'])
  assert.equal(b.find(r => r.k === 'pay').n, 2)
  assert.equal(b.find(r => r.k === 'leave').who, '가온')
  assert.equal(b.find(r => r.k === 'plan').project, '성수')
  assert.deepEqual(await list(ME), [])
})

test('문의: 웹 문의함의 바로 응대와 같은 규칙 · 담당에게, 담당이 없으면 관리자에게 · 오래된 것은 한 줄로', async () => {
  const mine = await inq({ assignee: ME }), none = await inq({}), gone = await inq({ assignee: GONE })
  await inq({ assignee: ME, status: '응대 완료' }); await inq({ assignee: ME, kind: '리포트 신청' }); await inq({ assignee: ME, is_test: true }); await inq({ assignee: ME, status: '제외' })
  const reply = await inq({ assignee: ME, status: '응대 완료', submitted_at: ago(24 * 60) }); await put('private.sales_inquiry_threads', { inquiry_id: reply.id, state: '우리 답 필요', last_in_at: ago(3) })
  const wait = await inq({ assignee: ME }); await put('private.sales_inquiry_threads', { inquiry_id: wait.id, state: '회신 대기' })
  await inq({ assignee: ME, submitted_at: ago(24 * 20) }); await inq({ assignee: ME, submitted_at: ago(24 * 40) })
  assert.deepEqual((await refs(ME, 'inquiry')).sort(), [mine.id, reply.id].sort())
  assert.equal((await list(ME)).find(r => r.k === 'inquiry_old').n, 2)
  assert.deepEqual((await refs(BOSS, 'inquiry')).sort(), [none.id, gone.id].sort())
  // 고객 상담 담당을 정해 두면 대표에게 올라오지 않음
  await db.query(`insert into app_settings values('inquiry_owner',to_jsonb($1::text))`, [MATE])
  assert.deepEqual([await refs(BOSS, 'inquiry'), (await refs(MATE, 'inquiry')).sort()], [[], [none.id, gone.id].sort()])
})

test('메일: 마지막 말이 상대인 대화만 · 보낸 사람 → 프로젝트 담당 → 관리자', async () => {
  await mail('m1', { sent_at: ago(30) }); await mail('m2')
  assert.deepEqual(await refs(ME, 'mail'), ['m2'])
  assert.deepEqual(await refs(BOSS, 'mail'), [])
  assert.deepEqual(await refs(MATE, 'mail'), [])
  // 임시 저장은 답이 아님 · 우리가 보내면 사라짐
  await mail('draft', { from_addr: OWN, labels: ['DRAFT'], sent_at: ago(1) }); assert.deepEqual(await refs(ME, 'mail'), ['m2'])
  await mail('our', { from_addr: OWN, labels: ['SENT'], sent_at: ago(1) }); assert.deepEqual(await refs(ME, 'mail'), [])
  // 인트라넷에서 보낸 사람이 있으면 그 사람 · 답장을 보내는 순간 사라짐
  await put('mail_outbox', { author_id: MATE, status: '보냄', asked_at: ago(1), gmail_thread: 't1' })
  await mail('m3', { sent_at: ago(0.5) }); assert.deepEqual([await refs(MATE, 'mail'), await refs(ME, 'mail')], [['m3'], []])
  await put('mail_outbox', { author_id: MATE, status: '보내는 중', asked_at: ago(0.1), reply_mail: 'm3' }); assert.deepEqual(await refs(MATE, 'mail'), [])
  // 담당 없는 프로젝트는 관리자
  await mail('b1', { thread_id: 't2', project_ids: [P2] }); assert.deepEqual([await refs(BOSS, 'mail'), await refs(ME, 'mail')], [['b1'], []])
})

test('메일: 자동 발신 · 반응 · 끝난 프로젝트 · 안 붙은 메일 · 한 달 지난 것 · 위에 있는 문의 대화는 빼고', async () => {
  await mail('a', { thread_id: 'a', from_addr: 'no-reply@shop.example' }); await mail('b', { thread_id: 'b', snippet: '하늘님이 Gmail을 통해 반응했습니다' })
  await mail('c', { thread_id: 'c', project_ids: [PDONE] }); await mail('d', { thread_id: 'd', project_ids: [] }); await mail('e', { thread_id: 'e', sent_at: ago(24 * 31) }); await mail('s', { thread_id: 's', labels: ['SPAM'] })
  await mail('f', { thread_id: 'f' }); await put('private.sales_inquiry_threads', { inquiry_id: randomUUID(), state: '회신 대기', thread_id: 'f' })
  assert.deepEqual(await list(ME), [])
  // 전화로 응대 완료한 문의 · 리포트 신청에서 이어진 메일은 문의 줄에 없으니 메일로
  for (const [t, more, seen] of [['g', { status: '응대 완료' }, true], ['h', { kind: '리포트 신청' }, true], ['j', {}, false]]) {
    const w = await inq({ assignee: MATE, ...more }); await mail(t, { thread_id: t }); await put('private.sales_inquiry_threads', { inquiry_id: w.id, state: '미응대', thread_id: t })
    assert.equal((await refs(ME, 'mail')).includes(t), seen, t)
  }
})

test("'답할 것 없음': 내 줄에만 · 되돌리기 · 새 메일이 오면 다시", async () => {
  await mail('m1')
  await assert.rejects(user(MATE, `select waiting_skip('mail','m1')`), /다른 담당자/)
  await assert.rejects(user(ME, `select waiting_skip('leave','m1')`), /넘길 수 없는/)
  await assert.rejects(user(ME, `select waiting_skip(null,'m1')`), /넘길 수 없는/)
  await user(ME, `select waiting_skip('mail','m1')`); assert.deepEqual(await refs(ME, 'mail'), [])
  await user(MATE, `select waiting_skip('mail','m1',false)`); assert.deepEqual(await refs(ME, 'mail'), [])
  await user(ME, `select waiting_skip('mail','m1',false)`); assert.deepEqual(await refs(ME, 'mail'), ['m1'])
  await user(ME, `select waiting_skip('mail','m1')`); await mail('m2', { sent_at: ago(1) }); assert.deepEqual(await refs(ME, 'mail'), ['m2'])
})

test('보낸 메일 · 고칠 문서 · 제출 마감은 본인 것만', async () => {
  const bad = await put('mail_outbox', { author_id: ME, project_id: P1, subject: '견적', status: '확인 필요', asked_at: ago(2) })
  await put('mail_outbox', { author_id: ME, status: '보내는 중', asked_at: ago(0.05) }); await put('mail_outbox', { author_id: ME, status: '작성 중' }); const again = await put('mail_outbox', { author_id: ME, status: '작성 중', asked_at: ago(24 * 40), updated_at: ago(1) })
  const fix = await put('tasks', { title: '[고칠 것] 견적서 2차', assignee_id: ME, created_by: BOSS, project_id: P1, due_date: kday(0), origin_ref: 'docfix:x' })
  await put('project_bids', { project_id: P1, due_at: ago(-20), place: '나라장터' }); const sub = await put('tasks', { title: '제출', assignee_id: ME, origin_ref: `bid:${P1}:submit` })
  const mine = await list(ME)
  assert.deepEqual(mine.map(r => [r.k, r.ref]).sort(), [['bid', P1], ['fix', fix.id], ['sent', bad.id], ['sent', again.id]].sort())
  assert.equal(mine.find(r => r.ref === again.id).who, '보내지 못함')
  assert.equal(mine.find(r => r.k === 'fix').title, '견적서 2차')
  assert.equal(mine.find(r => r.ref === bad.id).link, `/projects?id=${P1}&mail=${bad.id}`)
  assert.deepEqual([await list(MATE), await list(BOSS)], [[], []])
  await db.query(`update tasks set status='완료' where id=any($1)`, [[fix.id]]); await db.query('update tasks set assignee_id=null where id=$1', [sub.id])
  assert.deepEqual([(await list(ME)).map(r => r.k), await refs(BOSS)], [['sent', 'sent'], [P1]])
  await db.query('update project_bids set owner_id=$1', [MATE]); assert.deepEqual([await refs(BOSS), await refs(MATE)], [[], [P1]])
  await db.exec(`update tasks set status='완료'`); assert.deepEqual(await list(MATE), [])
})

test('협업방: 손님이 마지막에 말한 방만 · 마지막에 답한 팀원 → 만든 사람', async () => {
  const r = await put('collab_rooms', { project_id: P1, title: '발주처방', created_by: ME }), g = await put('collab_guests', { name: '손님' })
  const say = (who, body, more = {}) => put('collab_messages', { room_id: r.id, ...who, body, ...more })
  await say({ guest_id: g.id }, '도면 언제\n받을 수 있나요'); assert.equal((await list(ME))[0].title, '도면 언제 받을 수 있나요')
  await say({ user_id: MATE }, '내일요'); assert.deepEqual([await list(ME), await list(MATE)], [[], []])
  const last = await say({ guest_id: g.id }, '감사합니다'); assert.deepEqual([await refs(ME), await refs(MATE)], [[], [String(last.id)]])
  await user(MATE, `select waiting_skip('guest',$1)`, [String(last.id)]); assert.deepEqual(await list(MATE), [])
  await say({ guest_id: g.id }, '한 가지 더요'); assert.equal((await list(MATE)).length, 1)
  await db.query('update collab_rooms set closed_at=now()'); assert.deepEqual(await list(MATE), [])
})

test('처리하면 종에서도 읽음: 결재는 그 알림만 · 신청은 남은 것이 없을 때', async () => {
  const unread = async (u = BOSS) => (await q('select title from notifications where user_id=$1 and read_at is null order by id', [u])).map(r => r.title)
  const a = await put('approvals', { kind: '지출', title: '자재', requested_by: ME, approver_id: BOSS }); await put('approvals', { kind: '지출', title: '운반', requested_by: ME, approver_id: BOSS })
  assert.deepEqual(await unread(), ['자재 · 지출', '운반 · 지출'])
  await db.query(`update approvals set status='승인',decided_by=$2 where id=$1`, [a.id, BOSS])
  assert.deepEqual([await unread(), await unread(ME)], [['운반 · 지출'], ['자재 · 승인됨']])
  await db.exec('delete from notifications')
  // 묶음 알림은 한 건만 처리해서는 읽음이 되지 않음
  const b = await one(`select id from approvals where status='대기'`)
  for (const n of ['3', '1']) await put('notifications', { user_id: BOSS, kind: '승인', title: `3일 넘게 기다리는 결재 · 신청 ${n}건`, link: `/approvals?id=${b.id}` })
  await db.query(`update approvals set status='반려',decided_by=$2 where id=$1`, [b.id, BOSS]); assert.deepEqual(await unread(), ['3일 넘게 기다리는 결재 · 신청 3건']); await db.exec('delete from notifications')
  const [l1, l2] = [await put('leave_records', { profile_id: ME, kind: '연차', start_date: kday(2), end_date: kday(2) }), await put('leave_records', { profile_id: MATE, kind: '연차', start_date: kday(3), end_date: kday(3) })]
  await put('work_plans', { user_id: BOSS, day: kday(1), kind: '현장 직출' }) // 본인 신청은 세지 않음
  const w = await put('work_plans', { user_id: ME, day: kday(1), kind: '외근' })
  for (const [u, t] of [[BOSS, '휴가 신청 · 가온 연차'], [BOSS, '휴가 신청 · 나래 연차'], [BOSS, '근무 신청 · 가온 외근'], [ME, '휴가 신청 · 가온 연차']]) await put('notifications', { user_id: u, kind: '승인', title: t })
  await db.query(`update leave_records set status='승인' where id=$1`, [l1.id]); assert.equal((await unread()).length, 3)
  await db.query('delete from leave_records where id=$1', [l2.id]); assert.deepEqual([await unread(), await unread(ME)], [['근무 신청 · 가온 외근'], ['휴가 신청 · 가온 연차']])
  await db.query(`update work_plans set status='반려' where id=$1`, [w.id]); assert.deepEqual(await unread(), [])
})
