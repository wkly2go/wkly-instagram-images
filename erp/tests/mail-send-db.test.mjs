// 인트라넷에서 메일 보내기 (20261231233000_mail_send) — 이름 · 주소는 모두 지어낸 것 · 실제 메일은 보내지 않음 · 메일 연결 규칙과 알림 거르기는 실제 마이그레이션 그대로
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [BOSS, ME, MATE, BOT, GONE, P1, P2, C, DOC, HID] = Array.from({ length: 10 }, () => randomUUID())
const read = (f, dir = 'migrations') => readFile(new URL(`../supabase/${dir}/${f}`, import.meta.url), 'utf8')
/** 마이그레이션에서 함수 하나만 (운영과 같은 정의) */
const fn = async (f, name) => (await read(f)).match(new RegExp(`create or replace function (?:public|private)\\.${name}\\s*\\([\\s\\S]*?\\bas\\s+(\\$\\w*\\$)[\\s\\S]*?\\1;`))[0]
const all = async (sql, args) => (await db.query(sql, args)).rows
const one = async (sql, args) => (await all(sql, args))[0]
async function as(role, uid, sql, args = []) {
  await db.exec(`select set_config('test.uid','${uid ?? ''}',false);set role ${role}`)
  try { return await all(sql, args) } finally { await db.exec(`reset role;select set_config('test.uid','',false)`) }
}
const user = (uid, sql, args) => as('authenticated', uid, sql, args)
const no = (p, re, code) => assert.rejects(p, e => { assert.match(e.message, re); if (code) assert.equal(e.code, code); return true })
const OUT = 'haneul@solbit.example', OWN = 'info@thewklyn.com', AT = '2026-12-30T05:00:00.123Z'
const save = async (p = {}, { id = null, rev = null, by = ME } = {}) => (await user(by, 'select mail_draft_save($1,$2,$3) v', [id, rev, JSON.stringify(p)]))[0].v
const full = (more = {}) => ({ project_id: P1, company: 'TW', to_addrs: [OUT], subject: '자료 보내 드립니다', body: '안녕하세요.\n자료를 보내 드립니다.', sign: '가온 드림', ...more })
const take = async (d, { by = ME, seen = [], rev = d.rev } = {}) => (await as('service_role', null, 'select mail_send_take($1,$2,$3,$4) v', [by, d.id, rev, seen]))[0].v
/** attempt 를 주지 않으면 지금 시도의 번호로 */
const done = async (id, outcome, { gmail = null, thread = null, error = null, attempt } = {}) => (await as('service_role', null, 'select mail_send_done($1,$2,$3,$4,$5,$6) v', [id, outcome, gmail, thread, error, attempt === undefined ? (await row(id))?.attempt ?? null : attempt]))[0].v
const row = id => one('select * from mail_outbox where id=$1', [id])
const count = async (t, w = 'true') => (await one(`select count(*)::int n from ${t} where ${w}`)).n
const notes = () => all('select user_id u,kind,title,body,link,held_at is not null held from notifications order by id')
const file = (id, { name = '솔빛 안내.pdf', p = P1, at = AT, size = 1000, path = '01.협의자료', mime = 'application/pdf' } = {}) =>
  db.query('insert into drive_index(id,project_id,name,size,modified_at,path,mime_type,url) values($1,$2,$3,$4,$5,$6,$7,$8)', [id, p, name, size, at, path, mime, `https://drive.google.com/file/d/${id}/view`])
const doc = async (drive, kind = '견적서', status = '초안', latest = true) => {
  const id = (await one(`insert into project_documents(project_id,kind,title,version,url,drive_id,created_by) values($1,$2,$3,'1',$4,$5,$6) returning id`, [P1, kind, `${drive} ${kind}`, `https://drive.google.com/file/d/${drive}/view`, drive, ME])).id
  await db.exec(`select set_config('app.doc_confirm','on',false)`)
  await db.query(`update project_documents set status=$2,is_latest=$3,confirmed_mark=case when $2='확정' then (select modified_at from drive_index where id=$4) end where id=$1`, [id, status, latest, drive])
  await db.exec(`select set_config('app.doc_confirm','',false)`)
  return id
}
const look = async (files, { p = P1, by = ME } = {}) => user(by, 'select * from mail_files_check($1,$2)', [p, JSON.stringify(files)])
/** 화면처럼: 확인해서 받은 값을 그대로 붙임 */
const attach = async (...ids) => (await look(ids.map(id => ({ src: id.length === 36 ? 'company' : 'drive', id })))).map((f, i) => ({ src: ids[i].length === 36 ? 'company' : 'drive', id: f.id, name: f.name, size: f.size, mime: f.mime, modified_at: f.modified_at }))
const F = ['driveFile_000001', 'driveFile_000002', 'driveFile_000003', 'driveFile_000004']
const sent = async (more = {}, ids = { gmail: 'g1', thread: 't1' }, seen = []) => { const d = await save(full(more)); await take(d, { seen }); await done(d.id, 'sent', ids); return d.id }
const mail = (id, more = {}) => { const r = { id, thread_id: 't1', from_name: '하늘', from_addr: OUT, to_addr: OWN, subject: 'Re: 자료', sent_at: new Date(Date.now() + 60000).toISOString(), labels: ['INBOX'], ...more }; return db.query(`insert into mail_index(${Object.keys(r)}) values(${Object.keys(r).map((_, i) => `$${i + 1}`)})`, Object.values(r)) }

before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  create function auth.role() returns text language sql stable as $$select ''::text$$;
  grant usage on schema public,auth to anon,authenticated,service_role;
  alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
  alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
  create table profiles(id uuid primary key,name text,email text,active boolean default true,is_agent boolean default false,role text default 'member',title text);
  insert into profiles values('${BOSS}','다온','boss@home.example',true,false,'admin'),('${ME}','가온','gaon@home.example',true,false,'member'),('${MATE}','나래',null,true,false,'member'),('${BOT}','봇',null,true,true,'member'),('${GONE}','다솜',null,false,false,'member');
  create table app_settings(key text primary key,value jsonb,updated_at timestamptz);insert into app_settings values('google_drive_account','{"email":"${OWN}"}');
  create table clients(id uuid primary key,name text,email text,tax_email text);insert into clients values('${C}','솔빛상사','office@solbit.example','tax@solbit.example');
  create table contacts(id uuid primary key default gen_random_uuid(),client_id uuid references clients(id),name text,email text,created_at timestamptz default now());insert into contacts(client_id,name,email) values('${C}','하늘',' Haneul@Solbit.example ');
  create table projects(id uuid primary key,name text,code text,status text default '진행',client_id uuid);insert into projects values('${P1}','솔빛 팝업','AR2612-01','진행','${C}'),('${P2}','다른 일','TW2612-02','진행',null);
  create table private.personal_accounts(email text);insert into private.personal_accounts values('mine@home.example');
  create table approvals(id uuid primary key default gen_random_uuid(),kind text,target_id uuid,status text,decision_comment text,requested_by uuid,approver_id uuid);
  create table tasks(id uuid primary key,created_by uuid);create table content_review_roles(one boolean,quiet uuid[]);insert into content_review_roles values(true,array['${BOSS}'::uuid]);
  create table mail_files(id uuid default gen_random_uuid(),mail_id text,source text,project_ids uuid[]);
  create table private.mail_words(project_id uuid,word text,weight numeric,strong boolean,client boolean);create table private.mail_people(addr text,project_id uuid,src text);create table private.mail_forms(form text,project_id uuid);
  create table notifications(id bigint generated always as identity primary key,user_id uuid,kind text,title text,body text,link text,created_at timestamptz default now(),read_at timestamptz,read_by_system boolean default false,held_at timestamptz,bundled_at timestamptz,relayed_at timestamptz,relay_room_id uuid);
  create table company_docs(id uuid primary key,title text,file_path text,file_name text,file_size bigint,mime text,admin_only boolean default false,drive_url text,updated_at timestamptz default now());
  create table drive_index(id text primary key,project_id uuid,name text,mime_type text,path text,url text,size bigint,modified_at timestamptz);
  create table exchange_files(id uuid primary key default gen_random_uuid(),client_id uuid,contact_id uuid,project_id uuid,direction text check(direction in('받음','보냄')),name text not null check(char_length(name) between 1 and 200),url text check(url is null or url ~ '^https?://'),storage_path text,size bigint,mime text,file_date date,source text check(source in('직접','메일','채팅','AI')),created_by uuid references profiles(id),check(url is not null or storage_path is not null));
  alter table projects add description text;create table web_inquiries(email text,project_id uuid);create table project_contacts(project_id uuid,contact_id uuid);create table tax_invoices(partner_email text,project_id uuid);create table payments(project_id uuid,payee text);create table project_order_lines(project_id uuid,vendor_name text);
  create table sales_interviews(id uuid,brand text,owner_id uuid,stage text,emails text[]);create table popup_outreach(thread_id text,replied_at timestamptz,stopped boolean);create table private.sales_inquiry_threads(thread_id text);
  create function private.rule_day_off(date) returns boolean language sql stable as $$select false$$;create function private.rule_brief_sent(uuid,date) returns boolean language sql stable as $$select false$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text check(char_length(title)<=120),steps text,expect text check(char_length(expect)<=400),path text,since date,sort int);`)
  const AUTO = '20261230160000_mail_auto_project.sql', RULE = '20261220160000_mail_sender_rules.sql', CONFIRM = '20261231220000_doc_confirm.sql', STAFF = '20261230120000_staff_morning_notice.sql', DOCS = '20261231100000_project_documents_auto.sql'
  await db.exec(await fn('0001_init.sql', 'is_active_member')); await db.exec(await fn('0001_init.sql', 'is_admin')); await db.exec(await fn('0004_workspace_agents.sql', 'notify'))
  const index = await read('0071_mail_index.sql')
  await db.exec(index.match(/create table if not exists public\.mail_index \([\s\S]*?\n\);/)[0])
  await db.exec((await read('20261121010000_mail_project_manual.sql')).match(/create table if not exists public\.mail_project_overrides \([\s\S]*?\n\);/)[0])
  await db.exec(`alter table mail_index add files_done_at timestamptz,add link_how text,add link_why text,add link_maybe uuid[] not null default '{}',add link_at timestamptz;
  create table mail_sender_rules(addr text primary key,action text,project_id uuid);`)
  await db.exec(await read('20261202141900_project_documents_estimates_contracts.sql', 'migrations-prod-only'))
  await db.exec(`alter table project_documents drop constraint project_documents_kind_check;alter table project_documents add confirmed_by uuid,add confirmed_at timestamptz,add confirmed_mark timestamptz,add source text,add file_name text,add amount_read bigint;`)
  for (const [f, ...names] of [[RULE, 'mail_other', 'mail_is_trade'], ['20261121010000_mail_project_manual.sql', 'mail_apply_overrides'],
    [AUTO, 'mail_free_domain', 'mail_bare', 'mail_form', 'mail_own', 'mail_kind', 'mail_in_time', 'mail_one_open', 'mail_decide', 'mail_link', 'mail_files_follow', 'mail_project_set', 'mail_link_refresh'],
    ['20261230210000_rule_reports.sql', 'rule_title', 'rule_last_workday', 'rule_mail_watch'],
    [DOCS, 'project_doc_key'], [CONFIRM, 'doc_person', 'doc_pending', 'doc_same_time', 'doc_url_ok', 'project_document_confirm_guard', 'doc_confirm_drop'],
    ['20261119220000_cron_stagger_digest_merge.sql', 'notification_family'], ['20261219150000_notification_bundle.sql', 'notification_bundled'], [STAFF, 'notification_staff'], ['20261231150000_collab_chat_reads.sql', 'notification_must_see'],
    [STAFF, 'notification_hold', 'notifications_merge_repeat', 'notifications_bundle'], ['20261129030000_agent_menu_quiet_alerts.sql', 'notification_skip_unchanged'], ['20261229110000_studio_alert_mute.sql', 'notification_is_studio', 'notification_skip_studio']])
    for (const n of names) await db.exec(await fn(f, n))
  await db.exec(`create index mail_index_other on mail_index(private.mail_other(from_addr,to_addr));
  create trigger mail_index_link before insert or update of subject,snippet,attachments,from_addr,to_addr on mail_index for each row execute function private.mail_link();
  create trigger mail_files_follow after update on mail_index for each row when(old.project_ids is distinct from new.project_ids) execute function private.mail_files_follow();
  create trigger project_documents_zz_confirm before insert or update on project_documents for each row execute function private.project_document_confirm_guard();
  create trigger project_documents_void_request after update of status on project_documents for each row when(new.status='폐기' and old.status<>'폐기') execute function private.doc_confirm_drop();
  create trigger notifications_0_studio_mute before insert on notifications for each row execute function private.notification_skip_studio();
  create trigger notifications_0_skip_unchanged before insert on notifications for each row execute function private.notification_skip_unchanged();
  create trigger notifications_1_hold before insert on notifications for each row execute function private.notification_hold();
  create trigger notifications_merge_repeat before insert on notifications for each row when(new.held_at is null) execute function private.notifications_merge_repeat();
  create trigger notifications_n_bundle before insert on notifications for each row execute function private.notifications_bundle();
  insert into company_docs values('${DOC}','사업자등록증','team/a/file.pdf','사업자등록증.pdf',5000,'application/pdf',false,'https://drive.google.com/file/d/companyDoc_0001/view','${AT}'),('${HID}','비공개','admin/a/file.pdf','비공개 숫자.pdf',5000,'application/pdf',true,null,'${AT}');`)
  const sql = await read('20261231233000_mail_send.sql')
  // 고치는 함수의 바탕이 이 파일에 적은 것과 같은지
  for (const f of ['notification_must_see', 'mail_decide', 'mail_link_refresh', 'rule_mail_watch']) {
    const base = await one(`select md5(prosrc) m from pg_proc where proname=$1 and pronamespace='private'::regnamespace`, [f])
    assert.ok(sql.includes(`${f} ${base.m}`), `${f} ${base.m}`)
  }
  await db.exec(sql); await db.exec(sql) // 두 번 적용해도 같아야 함
})
after(() => db.close())
beforeEach(() => db.exec(`reset role;select set_config('app.doc_confirm','',false);delete from mail_outbox;delete from mail_signs;delete from mail_index;delete from exchange_files;delete from project_documents;delete from drive_index;delete from notifications;delete from approvals;delete from private.mail_forms;delete from app_settings where key='rule_mail_watch'`))

test('임시 저장: 주소를 다듬고 겹친 것을 앞 칸에만 · 회사는 프로젝트에서 · 빠진 칸은 그대로', async () => {
  const d = await save({ project_id: P1, to_addrs: [` ${OUT.toUpperCase()} `, OUT, ''], cc_addrs: [OUT, 'b@x.example'], bcc_addrs: ['b@x.example', 'c@x.example'], subject: ' 줄\n바꿈\r\nBcc: z@x.example ', body: '가\r\n나\u0007\t다' })
  assert.equal(d.rev, 1)
  const r = await row(d.id)
  assert.deepEqual([r.to_addrs, r.cc_addrs, r.bcc_addrs], [[OUT], ['b@x.example'], ['c@x.example']])
  assert.deepEqual([r.subject, r.body, r.company, r.author_id, r.status], ['줄 바꿈 Bcc: z@x.example', '가\n나\t다', 'AR', ME, '작성 중'])
  const n = await save({ subject: '새 제목' }, d)
  assert.equal(n.rev, 2)
  assert.deepEqual((({ to_addrs, body, project_id }) => [to_addrs, body, project_id])(await row(d.id)), [[OUT], '가\n나\t다', P1])
  assert.equal((await row((await save({})).id)).company, 'TW')
  // 받는 사람으로 옮기면 참조에서 빠짐
  await save({ to_addrs: [OUT, 'b@x.example'] }, n)
  assert.deepEqual((await row(d.id)).cc_addrs, [])
})

test('임시 저장: 다른 창 · 틀린 주소 · 스무 명 · 긴 글 · 주민등록번호 · 서른 통', async () => {
  const d = await save(full())
  await save({ subject: '먼저' }, d)
  await no(save({ subject: '나중' }, d), /^다른 창에서 고친 메일입니다\. 다시 열어 주세요\.$/)
  await no(save({ subject: '나중' }, { id: d.id }), /다른 창/)
  assert.equal((await row(d.id)).subject, '먼저')
  for (const bad of ['가온', 'a@b', 'a b@x.example', 'a@x.example,b@x.example', 'a@x.example\nbcc: z@x.example', '<a@x.example>', 'a@x..example', `${'a'.repeat(65)}@x.example`]) await no(save({ to_addrs: [bad] }), /메일 주소를 확인해 주세요/, '22023')
  await no(save({ to_addrs: Array.from({ length: 11 }, (_, i) => `a${i}@x.example`), cc_addrs: Array.from({ length: 10 }, (_, i) => `b${i}@x.example`) }), /20명까지/)
  await no(save({ subject: '가'.repeat(201) }), /200자/); await no(save({ body: '가'.repeat(30001) }), /30,000자/); await no(save({ sign: '가'.repeat(1001) }), /1,000자/)
  for (const x of ['번호는 900101-1234567 입니다', '9001011234567', '900101 - 2234567', '050315-3234567']) { await no(save({ body: x }), /주민등록번호/); await no(save({ sign: x }), /주민등록번호/) }
  for (const x of ['상호: 주식회사 가온 법인등록번호: 110111-1234567', '110111-7654321', '법인번호 131411-1234567']) await save({ body: x, sign: x })
  await no(save({ body: '110111-1234567 900101-1234567' }), /주민등록번호/)
  await save({ body: '계좌 110-123-456789 · 전화 010-1234-5678 · 바코드 8801234567890 · 카드 1234-5678-9012-3456' })
  await no(save({ company: 'XX' }), /회사를/); await no(save({ project_id: randomUUID() }), /프로젝트를 찾지/); await no(save({ reply_mail: 'nope' }), /답장할 메일/)
  await no(save({ files: [{ src: 'web', id: F[0] }] }), /첨부 파일을/); await no(save({ files: [{ src: 'drive', id: 'x/../y' }] }), /첨부 파일을/); await no(save({ files: [{ src: 'drive' }] }), /첨부 파일을/)
  await no(save({ files: Array.from({ length: 11 }, (_, i) => ({ src: 'drive', id: `driveFile_x${i}` })) }), /10개까지/)
  await db.query(`insert into mail_outbox(author_id) select $1 from generate_series(1,28)`, [ME])
  await no(save({}), /30통까지/)
  await save({ subject: '고치기는 됨' }, { id: d.id, rev: 2 }); await save({}, { by: MATE })
})

test('임시 저장: 저장은 됐는데 답이 끊긴 창은 이어 저장 · 새 메일도 한 통만 · 다른 창과 늦게 온 앞 저장은 덮지 못함', async () => {
  const id = randomUUID(), win = 'win-a', at = (seq, subject, w = win) => ({ subject, save_win: w, save_seq: seq })
  assert.deepEqual(await save(at(1, '하나'), { id, rev: 0 }), { id, rev: 1 })
  // 답을 못 받아 같은 번호로 다시 (새 메일 · 고친 메일)
  assert.deepEqual(await save(at(2, '둘'), { id, rev: 0 }), { id, rev: 2 }); assert.deepEqual(await save(at(3, '셋'), { id, rev: 1 }), { id, rev: 3 })
  assert.equal(await count('mail_outbox'), 1)
  await no(save(at(2, '늦게 온 둘'), { id, rev: 1 }), /다른 창/); await no(save(at(3, '같은 차례'), { id, rev: 1 }), /다른 창/); await no(save(at(9, '다른 창', 'win-b'), { id, rev: 1 }), /다른 창/); await no(save({ subject: '표시 없음' }, { id, rev: 1 }), /다른 창/)
  assert.equal((await row(id)).subject, '셋')
  // 다른 창이 저장한 뒤에는 앞 창도 못 덮음
  await save(at(1, '다른 창', 'win-b'), { id, rev: 3 }); await no(save(at(4, '넷'), { id, rev: 3 }), /다른 창/)
  // 남의 번호로는 새로 만들 수 없음 · 서른 통은 그대로 셈
  await no(save({}, { id, rev: 0, by: MATE }), /찾지 못했습니다/)
  await db.query(`insert into mail_outbox(author_id) select $1 from generate_series(1,29)`, [ME]); await no(save({}, { id: randomUUID(), rev: 0 }), /30통까지/)
  // 보내기 요청이 끊긴 뒤 번호를 올려 두면 늦게 온 보내기는 지나가지 못함 (mailApi.ts sendMail)
  const d = await save({}, { id, rev: 4 }); assert.equal(d.rev, 5); await no(take({ id, rev: 4 }), /다른 창/); assert.equal((await row(id)).subject, '다른 창')
})

test('권한: 손님 · 다른 팀원 · AI · 나간 사람 · 직접 쓰기 · 서버만 부르는 함수', async () => {
  const d = await save(full())
  await no(save({ subject: 'x' }, { ...d, by: MATE }), /찾지 못했습니다/); await no(user(MATE, 'select mail_draft_drop($1)', [d.id]), /찾지 못했습니다/)
  await no(save({ subject: 'x' }, { ...d, by: BOSS }), /찾지 못했습니다/)
  for (const by of [BOT, GONE, null]) {
    await no(save({}, { by }), /팀원만/, '42501'); await no(user(by, 'select mail_draft_drop($1)', [d.id]), /팀원만/); await no(look([], { by }), /팀원만/); await no(user(by, 'select mail_known($1)', [[OUT]]), /팀원만/)
  }
  for (const by of [ME, BOSS]) {
    await no(user(by, 'select mail_send_take($1,$2,1,null)', [ME, d.id]), /permission denied/); await no(user(by, `select mail_send_done($1,'sent','g','t',null)`, [d.id]), /permission denied/); await no(user(by, 'select mail_own_among($1)', [[OUT]]), /permission denied/)
    await no(user(by, `update mail_outbox set status='보냄'`), /permission denied/); await no(user(by, 'delete from mail_outbox'), /permission denied/); await no(user(by, 'insert into mail_outbox(author_id) values($1)', [by]), /permission denied/)
  }
  for (const q of ['select * from mail_outbox', 'select * from mail_signs', `select mail_draft_save(null,null,'{}')`, `select mail_draft_drop('${d.id}')`, `select mail_files_check(null,'[]')`, `select mail_known('{}')`, `select mail_send_take('${ME}','${d.id}',1,null)`, `select mail_send_done('${d.id}','sent',null,null,null)`]) await no(as('anon', null, q), /permission denied/)
  const sees = async by => (await user(by, 'select id from mail_outbox')).length
  assert.deepEqual([await sees(ME), await sees(MATE), await sees(BOSS), await sees(BOT)], [1, 0, 0, 0])
  // 보내기를 누른 뒤에는 관리자도 봄
  await take(d); assert.deepEqual([await sees(ME), await sees(MATE), await sees(BOSS)], [1, 0, 1])
  // 다른 사람 · AI · 나간 사람 이름으로는 못 보냄
  const e = await save(full({ subject: '둘째' }))
  for (const by of [MATE, BOSS]) await no(take(e, { by }), /찾지 못했습니다/)
  for (const by of [BOT, GONE, null]) await no(take(e, { by }), /팀원만/, '42501')
  assert.equal((await row(e.id)).status, '작성 중')
})

test('서명: 본인 것만', async () => {
  await user(ME, `insert into mail_signs(company,body) values('TW','가온 드림') on conflict(profile_id,company) do update set body=excluded.body`)
  await user(ME, `insert into mail_signs(company,body) values('TW','가온') on conflict(profile_id,company) do update set body=excluded.body`)
  assert.deepEqual((await user(ME, 'select body from mail_signs')).map(r => r.body), ['가온'])
  assert.equal((await user(MATE, 'select * from mail_signs')).length, 0); assert.equal((await user(BOSS, 'select * from mail_signs')).length, 0)
  await user(MATE, `update mail_signs set body='x'`); await user(MATE, 'delete from mail_signs'); assert.equal(await count('mail_signs', "body='가온'"), 1)
  await no(user(MATE, `insert into mail_signs(profile_id,company,body) values($1,'AR','x')`, [ME]), /row-level security/); await no(user(GONE, `insert into mail_signs(company,body) values('AR','x')`), /row-level security/)
  await no(user(ME, `insert into mail_signs(company,body) values('AR','900101-1234567')`), /mail_signs_body_check/)
})

test('첨부 확인: 이 프로젝트의 파일과 모두가 보는 회사 자료만 · 못 붙이는 것은 이름도 안 알려 줌', async () => {
  await file(F[0]); await file(F[1], { p: P2, name: '남의 비밀.pdf' }); await file(F[2], { mime: 'application/vnd.google-apps.folder' }); await file(F[3], { mime: 'application/vnd.google-apps.document', size: null })
  const r = await look([...F.map(id => ({ src: 'drive', id })), { src: 'company', id: DOC }, { src: 'company', id: HID, name: '내가 준 이름' }, { src: 'company', id: F[0] }, { src: 'drive', id: 'nope' }])
  assert.deepEqual(r.map(x => x.ok), [true, false, false, true, true, false, false, false])
  assert.deepEqual([r[0].name, r[1].name, r[4].name, r[5].name], ['솔빛 안내.pdf', '', '사업자등록증.pdf', '내가 준 이름'])
  assert.deepEqual([Number(r[0].size), r[1].size, r[5].size, r[0].modified_at.toISOString()], [1000, null, null, AT])
  assert.deepEqual((await look([{ src: 'drive', id: F[0] }], { p: null })).map(x => x.ok), [false])
  assert.deepEqual(await look('엉뚱한 값'), [])
})

test('첨부 주의: 대표 확인 전 · 지난 차수 · 내부용 · 업체 자료 — 풀어쓴 한글 이름도', async () => {
  const names = ['솔빛 견적.pdf', '실행 내역.xlsx', '솔빛 제안.pdf', '도면.pdf']
  for (const [i, id] of F.entries()) await file(id, { name: names[i].normalize('NFD'), path: i === 3 ? '05.견적서/업체수신'.normalize('NFD') : '05.견적서' })
  const q = await doc(F[0]), p = await doc(F[2], '제안서', '협의중', false)
  const warns = async () => Object.fromEntries((await look(F.map(id => ({ src: 'drive', id })))).map((r, i) => [i, r.warns.join(',')]))
  assert.deepEqual(await warns(), { 0: '대표 확인 전', 1: '내부용으로 보임', 2: '대표 확인 전,지난 차수', 3: '업체 자료로 보임' })
  assert.equal((await look([{ src: 'drive', id: F[1] }]))[0].name, '실행 내역.xlsx')
  await db.query('delete from project_documents where id=any($1)', [[q, p]])
  await doc(F[0], '견적서', '확정'); await doc(F[2], '계약서')
  assert.deepEqual([(await warns())[0], (await warns())[2]], ['', ''])
  // 확정한 뒤 파일이 바뀌었으면 대표가 본 파일이 아님
  await db.query(`update drive_index set modified_at=now() where id=$1`, [F[0]]); assert.equal((await warns())[0], '대표 확인 전')
  for (const [name, hit] of [['내부 검토용.pdf', true], ['원가표.xlsx', true], ['실행율.xlsx', true], ['정산서.pdf', true], ['실행 계획.pdf', true], ['최종 실행.xlsx', true], ['발주서.pdf', true], ['발주처 안내.pdf', false], ['현장 안내.pdf', false]]) { await db.query('update drive_index set name=$2 where id=$1', [F[1], name]); assert.equal((await warns())[1] !== '', hit, name) }
  // 폴더 이름만 내부용인 것 · 차수 목록에 아직 없는 견적서 · 업체가 낸 견적서
  const at = async (path, name) => { await db.query('update drive_index set name=$2,path=$3 where id=$1', [F[1], name.normalize('NFD'), path.normalize('NFD')]); return (await warns())[1] }
  assert.equal(await at('05.견적서/실행내역', '최종.xlsx'), '내부용으로 보임')
  assert.equal(await at('05.견적서', '솔빛 견적서_2차.pdf'), '대표 확인 전'); assert.equal(await at('01.협의자료/02.발신', '솔빛 제안서.pdf'), '대표 확인 전')
  assert.equal(await at('05.견적서/업체수신', '나래 견적서.pdf'), '업체 자료로 보임'); assert.equal(await at('01.협의자료', '견적 요청서.pdf'), '')
})

test('답장에서 뺄 우리 주소: 회사 도메인 · 팀원이 연결한 개인 계정', async () => {
  const v = (await as('service_role', null, 'select mail_own_among($1) v', [[OUT, OWN, 'gaon@home.example', 'gaon@home.example']]))[0].v
  assert.deepEqual([...v].sort(), ['gaon@home.example', OWN].sort())
  assert.deepEqual((await as('service_role', null, `select mail_own_among('{}') v`))[0].v, [])
})
test('주고받은 적이 있는 주소', async () => {
  await mail('m1', { from_addr: 'came@x.example' }); await mail('m2', { from_addr: OWN, to_addr: 'went@x.example', labels: ['SENT'] })
  await sent({ cc_addrs: ['together@x.example'], bcc_addrs: ['hidden@x.example'] })
  const r = await user(MATE, 'select mail_known($1) v', [['CAME@x.example', 'went@x.example', OUT, 'tax@solbit.example', 'office@solbit.example', 'together@x.example', 'hidden@x.example', 'new@x.example', 'gaon@home.example', '']])
  assert.deepEqual(r[0].v, ['came@x.example', 'gaon@home.example', OUT, 'office@solbit.example', 'tax@solbit.example', 'together@x.example', 'went@x.example'])
  assert.deepEqual((await user(ME, 'select mail_known(null) v'))[0].v, [])
  // 색인을 쓰는지 (메일 목록은 수만 줄)
  await db.exec(`set enable_seqscan=off`)
  assert.match((await all(`explain select 1 from mail_index m where private.mail_other(m.from_addr,m.to_addr)='a@x.example'`)).map(x => x['QUERY PLAN']).join(), /mail_index_other/)
  await db.exec('reset enable_seqscan')
})

test('보내기: 번호 · 빈 칸 · 두 번 누르기 · 보내는 중에는 고치지도 지우지도 못함', async () => {
  const d = await save(full())
  await no(take(d, { rev: 2 }), /다른 창에서/); await no(take(d, { rev: null }), /다른 창에서/)
  for (const [p, re] of [[{ to_addrs: [], cc_addrs: [OUT] }, /받는 사람을/], [{ subject: '  ' }, /제목을/], [{ body: ' \n\t ' }, /본문을/]]) await no(take(await save(full(p))), re)
  await mail('r1', { subject: '문의드립니다', thread_id: 'th9' })
  const e = await save({ reply_mail: 'r1' }, d), t = await take(e)
  assert.deepEqual([t.status, t.author_name, t.project.code, t.project.name, t.reply, t.files, t.to_addrs, t.error], ['보내는 중', '가온', 'AR2612-01', '솔빛 팝업', { id: 'r1', thread_id: 'th9', subject: '문의드립니다' }, [], [OUT], null])
  assert.ok(Math.abs(Date.parse(t.asked_at) - Date.now()) < 60000)
  await no(take(e), /이미 보냈거나/)
  await no(save({ subject: 'x' }, e), /이미 보냈거나/); await no(user(ME, 'select mail_draft_drop($1)', [d.id]), /지울 수 없습니다/)
  // 네이버에서 온 메일은 지메일 대화가 아님
  await mail('r2', { thread_id: 'naver-1' }); assert.equal((await take(await save(full({ subject: '다른', reply_mail: 'r2' })))).reply.thread_id, null)
  const [a, b] = await Promise.allSettled([take(await save(full({ subject: '동시' }))), 0]).then(async ([x]) => { const again = await one(`select id,rev from mail_outbox where subject='동시'`); return [x, await take(again).catch(z => z)] })
  assert.equal(a.status, 'fulfilled'); assert.match(b.message, /이미 보냈거나/)
})

test('보내기: 첨부가 본 뒤에 바뀌었거나 다른 프로젝트로 갔거나 관리자만으로 바뀌면 멈춤', async () => {
  await file(F[0], { name: '안내문.pdf'.normalize('NFD') })
  const d = await save(full({ files: await attach(F[0], DOC) }))
  const stop = () => no(take(d), /^첨부 파일이 바뀌었거나 이 프로젝트의 파일이 아닙니다/)
  for (const [bad, back] of [[`update drive_index set modified_at=modified_at+interval '1 second'`, `update drive_index set modified_at='${AT}'`], [`update drive_index set project_id='${P2}'`, `update drive_index set project_id='${P1}'`], [`update drive_index set name='다른 이름.pdf'`, `update drive_index set name='안내문.pdf'`],
    [`update company_docs set admin_only=true where id='${DOC}'`, `update company_docs set admin_only=false where id='${DOC}'`], [`update company_docs set updated_at=now() where id='${DOC}'`, `update company_docs set updated_at='${AT}' where id='${DOC}'`]]) { await db.exec(bad); await stop(); await db.exec(back) }
  await no(take(await save(full({ project_id: null, files: await attach(F[0]) }))), /이 프로젝트의 파일이 아닙니다/)
  await no(take(await save(full({ files: [{ src: 'drive', id: F[0], name: '안내문.pdf' }] }))), /바뀌었거나/, 'P0001')
  assert.equal((await row(d.id)).status, '작성 중')
  // 크기 · 이름은 화면이 준 값이 아니라 표의 값
  await db.exec(`update drive_index set size=777`)
  const t = await take(d)
  assert.deepEqual(t.files.map(f => [f.src, f.name, f.size, f.path]), [['drive', '안내문.pdf', 777, undefined], ['company', '사업자등록증.pdf', 5000, 'team/a/file.pdf']])
  assert.ok(!JSON.stringify((await row(d.id)).files).includes('team/')); assert.equal((await row(d.id)).files[0].size, 777)
})

test('보내기: 본 주의만 넘어감 · 우리끼리는 묻지 않음 · 18MB', async () => {
  await file(F[0], { name: '실행 내역.xlsx' }); await doc(F[0])
  const d = await save(full({ files: await attach(F[0]) })), w = ['대표 확인 전', '내부용으로 보임'].map(x => `${F[0]}|${x}`)
  for (const seen of [[], null, [w[0]], [w[1]], [`${F[1]}|내부용으로 보임`, w[0]]]) await no(take(d, { seen }), /^첨부 파일을 다시 확인해 주세요\.$/)
  // 숨은 참조 한 사람만 밖이어도 물음
  await no(take(await save(full({ to_addrs: ['mate@thewklyn.com'], bcc_addrs: [OUT], files: await attach(F[0]) }))), /다시 확인/)
  await take(await save(full({ to_addrs: ['mate@thewklyn.com', 'gaon@home.example', 'mine@home.example'], files: await attach(F[0]) })))
  await take(d, { seen: w })
  await file(F[1], { size: 18 * 1024 * 1024 - 4999 }); await no(take(await save(full({ subject: '큰 것', files: await attach(F[1], DOC) }))), /18MB/)
  await db.query('update drive_index set size=size-1 where id=$1', [F[1]]); await take(await save(full({ subject: '딱', files: await attach(F[1], DOC) })))
})

test('보내기: 방금 같은 메일 · 하루 50통 · 회사 200통', async () => {
  await take(await save(full({ cc_addrs: ['b@x.example'] })))
  await no(take(await save(full({ to_addrs: ['b@x.example'], cc_addrs: [OUT] }))), /^방금 같은 메일을 보냈습니다\.$/)
  await take(await save(full({ cc_addrs: [] }))); await take(await save(full({ cc_addrs: ['b@x.example'] }), { by: MATE }), { by: MATE })
  await db.exec(`update mail_outbox set asked_at=now()-interval '11 minutes'`)
  await take(await save(full({ cc_addrs: ['b@x.example'] })))
  // 못 보낸 것은 다시 보낼 수 있고 통수에도 들지 않음
  await db.exec(`delete from mail_outbox`)
  const d = await save(full()); await take(d); await done(d.id, 'rejected', { error: '주소가 없습니다' }); await take(d)
  const fill = (n, by, at = 'now()', s = '보냄') => db.query(`insert into mail_outbox(author_id,status,asked_at,subject) select $1,$2,${at},'채움' from generate_series(1,${n})`, [by, s])
  await db.exec('delete from mail_outbox'); await fill(60, ME, `now()-interval '25 hours'`); await fill(20, ME, 'now()', '보내지 못함'); await db.exec(`delete from mail_outbox where status='보내지 못함'`); await fill(49, ME)
  await take(await save(full())); await no(take(await save(full({ subject: '쉰한 번째' }))), /50통/)
  await fill(149, BOSS, 'now()', '확인 필요'); await take(await save(full(), { by: MATE }), { by: MATE }); await no(take(await save(full({ subject: '또' }), { by: MATE }), { by: MATE }), /200통/)
})

test('보냄: 메일 목록 · 프로젝트 · 주고받은 자료 · 차수 상태 · 두 번 알려도 한 번', async () => {
  await file(F[0], { name: '솔빛 견적.pdf' }); await file(F[1], { name: '제안.pdf' }); await file(F[2], { name: '초안문서', mime: 'application/vnd.google-apps.document' })
  const q = await doc(F[0]), p = await doc(F[1], '제안서', '협의중')
  await db.query(`insert into approvals(kind,target_id,status) values('제출 자료',$1,'대기')`, [q])
  const d = await save(full({ project_id: P1, files: await attach(F[0], F[1], F[2], DOC) }))
  await take(d, { seen: [F[0], F[1]].map(id => `${id}|대표 확인 전`) })
  assert.deepEqual(await done(d.id, 'sent', { gmail: 'g1', thread: 't1' }), { status: '보냄', again: false })
  const r = await row(d.id); assert.deepEqual([r.status, r.gmail_id, r.gmail_thread, r.error], ['보냄', 'g1', 't1', null]); assert.ok(r.sent_at)
  const m = await one('select * from mail_index')
  assert.deepEqual([m.id, m.thread_id, m.from_addr, m.from_name, m.to_addr, m.subject, m.snippet, m.labels, m.has_attachment, m.attachments, m.project_ids, m.link_how], ['g1', 't1', OWN, '더위클리 가온', OUT, '자료 보내 드립니다', '안녕하세요. 자료를 보내 드립니다.', ['SENT'], true, ['솔빛 견적.pdf', '제안.pdf', '초안문서.pdf', '사업자등록증.pdf'], [P1], 'person'])
  assert.ok(m.files_done_at)
  assert.deepEqual(await all('select mail_id,project_id,action,created_by from mail_project_overrides'), [{ mail_id: 'g1', project_id: P1, action: 'add', created_by: ME }])
  const x = await all('select * from exchange_files order by name')
  assert.deepEqual(x.map(f => f.name), ['사업자등록증.pdf', '솔빛 견적.pdf', '제안.pdf', '초안문서'])
  assert.ok(x.every(f => f.direction === '보냄' && f.source === '메일' && f.client_id === C && f.contact_id && f.project_id === P1 && f.created_by === ME && /^https:/.test(f.url)))
  const status = async id => (await one('select status from project_documents where id=$1', [id])).status
  assert.deepEqual([await status(q), await status(p)], ['제출', '협의중']); assert.equal((await one('select status from approvals')).status, '대기')
  for (const o of ['sent', 'rejected', 'unknown']) assert.deepEqual(await done(d.id, o, { gmail: 'g2', error: 'x' }), { status: '보냄', again: true })
  assert.deepEqual([(await row(d.id)).gmail_id, await count('exchange_files'), await count('mail_index'), await count('notifications')], ['g1', 4, 1, 0])
  await no(user(ME, 'select mail_draft_drop($1)', [d.id]), /지울 수 없습니다/)
})

test('확정한 견적서는 그대로 · 우리끼리 보낸 것은 자료 기록도 차수도 그대로 · 동기화가 먼저 넣은 메일도 이어짐', async () => {
  await file(F[0], { name: '솔빛 견적.pdf' }); await file(F[1], { name: '제안.pdf' })
  const q = await doc(F[0], '견적서', '확정'), p = await doc(F[1], '제안서')
  await sent({ files: await attach(F[0]) })
  assert.deepEqual((({ status, confirmed_mark }) => [status, confirmed_mark.toISOString()])(await one('select * from project_documents where id=$1', [q])), ['확정', AT])
  await db.exec('delete from exchange_files')
  await sent({ to_addrs: ['mate@thewklyn.com'], files: await attach(F[1]) }, { gmail: 'g2', thread: 't2' })
  assert.deepEqual([await count('exchange_files'), (await one('select status from project_documents where id=$1', [p])).status], [0, '초안'])
  await mail('g3', { from_addr: OWN, to_addr: OUT, thread_id: 't3', subject: '먼저 들어온 제목', labels: ['SENT'] })
  await sent({ project_id: P2, subject: '셋째' }, { gmail: 'g3', thread: 't3' })
  assert.deepEqual(await one(`select subject,project_ids from mail_index where id='g3'`), { subject: '먼저 들어온 제목', project_ids: [P2] })
  // 프로젝트 없이 보낸 것
  await sent({ project_id: null, client_id: C, subject: '넷째', files: await attach(DOC) }, { gmail: 'g4', thread: 't4' })
  assert.deepEqual([(await one('select client_id,project_id from exchange_files'))], [{ client_id: C, project_id: null }])
  assert.equal(await count('mail_project_overrides', `mail_id='g4'`), 0)
})

test("뒷정리가 모두 실패해도 '보냄'은 남음", async () => {
  await file(F[0]); await doc(F[0], '계약서')
  const d = await save(full({ files: await attach(F[0]) })); await take(d)
  await db.exec(`create function boom()returns trigger language plpgsql as $$begin raise exception '일부러';end$$;` + ['mail_index', 'exchange_files', 'project_documents'].map(t => `create trigger boom before insert or update on ${t} for each row execute function boom();`).join(''))
  try { assert.equal((await done(d.id, 'sent', { gmail: 'g1', thread: 't1' })).status, '보냄') } finally { await db.exec(['mail_index', 'exchange_files', 'project_documents'].map(t => `drop trigger boom on ${t};`).join('') + 'drop function boom()') }
  assert.deepEqual([(await row(d.id)).status, (await row(d.id)).gmail_id, await count('mail_index'), await count('exchange_files')], ['보냄', 'g1', 0, 0])
  // 하나만 실패하면 나머지는 됨
  await db.exec(`create function boom()returns trigger language plpgsql as $$begin raise exception '일부러';end$$;create trigger boom before insert on mail_project_overrides for each row execute function boom()`)
  try { await sent({ subject: '둘째', files: await attach(F[0]) }, { gmail: 'g2', thread: 't2' }) } finally { await db.exec('drop trigger boom on mail_project_overrides;drop function boom()') }
  assert.deepEqual([await count('mail_index'), await count('exchange_files'), (await one('select status from project_documents')).status], [1, 1, '제출'])
})

test('못 보냄은 고쳐서 다시 · 모르면 확인 필요로 멈추고 알림 한 통 · 나중에 확인되면 보낸 때는 누른 때', async () => {
  const d = await save(full())
  for (const o of ['sent', 'rejected', 'unknown']) await no(done(d.id, o), /보내는 중인 메일이 아닙니다/)
  await no(done(d.id, '아무거나'), /알 수 없는/); await no(done(randomUUID(), 'sent'), /찾지 못했습니다/)
  await take(d)
  assert.equal((await done(d.id, 'rejected', { error: '메일 주소가 없습니다.' })).status, '보내지 못함'); assert.equal((await done(d.id, 'rejected')).again, true)
  assert.deepEqual((({ status, error }) => [status, error])(await row(d.id)), ['보내지 못함', '메일 주소가 없습니다.'])
  await no(done(d.id, 'sent'), /보내는 중인 메일이 아닙니다/) // 지메일 번호가 없으면 나갔다고 하지 않음
  const e = await save({ body: '고친 글' }, d); assert.deepEqual((({ status, error }) => [status, error])(await row(d.id)), ['작성 중', null])
  await take(e)
  assert.equal((await done(d.id, 'unknown', { error: '응답 없음' })).status, '확인 필요'); assert.equal((await done(d.id, 'unknown')).again, true)
  await no(take(e), /이미 보냈거나/); await no(save({ body: 'x' }, e), /이미 보냈거나/)
  const n = await notes()
  assert.deepEqual(n.map(x => [x.u, x.kind, x.title, x.link, x.held]), [[ME, '알람', '메일 발송 확인 필요 · 솔빛 팝업 · 하늘', `/projects?id=${P1}&mail=${d.id}`, false]])
  assert.ok(!/고친 글|자료 보내|@/.test(n[0].title + n[0].body))
  await db.exec(`update mail_outbox set asked_at=now()-interval '1 hour'`)
  await done(d.id, 'sent', { gmail: 'g1', thread: 't1' })
  const r = await row(d.id); assert.equal(r.status, '보냄'); assert.equal(+r.sent_at, +r.asked_at)
  // 확인해 보니 안 간 것
  const f = await save(full({ subject: '다른', project_id: null })); await take(f); await done(f.id, 'unknown'); assert.equal((await done(f.id, 'rejected')).status, '보내지 못함')
  assert.deepEqual((await notes()).slice(1).map(x => [x.title, x.link]), [[`메일 발송 확인 필요 · ${OUT} · 하늘`, `/my?mail=${f.id}`]])
})

test('앞선 시도의 늦은 답은 지금 시도를 건드리지 못하고, 나간 것이 밝혀지면 어느 때든 보냄', async () => {
  const d = await save(full()), a = (await take(d)).attempt
  assert.ok(a); assert.equal((await row(d.id)).from_addr, OWN)
  await done(d.id, 'rejected'); const b = (await take(d)).attempt; assert.notEqual(a, b)
  for (const o of ['rejected', 'unknown']) for (const attempt of [a, null]) assert.deepEqual(await done(d.id, o, { attempt, error: '늦은 답' }), { status: '보내는 중', again: true })
  assert.deepEqual([(await row(d.id)).status, await count('notifications')], ['보내는 중', 0])
  await done(d.id, 'sent', { gmail: 'g1', thread: 't1', attempt: b }); assert.deepEqual(await done(d.id, 'rejected', { attempt: a }), { status: '보냄', again: true })
  // 못 보냄 · 다시 쓰는 중으로 적은 뒤에 앞선 시도가 나갔던 것으로 밝혀짐 → 다시 보낼 수 없음
  for (const [i, edit] of [false, true].entries()) {
    const e = await save(full({ subject: `또 ${i}` })), t = await take(e); await done(e.id, 'rejected'); const r = edit ? await save({ body: '고침' }, e) : e
    assert.equal((await done(e.id, 'sent', { gmail: `h${i}`, thread: `h${i}`, attempt: t.attempt })).status, '보냄'); await no(take(r), /이미 보냈거나/)
    assert.equal(+(await row(e.id)).sent_at, +(await row(e.id)).asked_at)
  }
})

test('답장이 오면 보낸 사람에게만 바로 알림 · 우리 메일 · 앞선 메일 · 다른 대화는 아님', async () => {
  await mail('old', { sent_at: new Date(Date.now() - 3600e3).toISOString() })
  await sent(); assert.equal(await count('notifications'), 0)
  await mail('late', { sent_at: new Date(Date.now() - 600e3).toISOString() }); await mail('own', { from_addr: OWN, labels: ['SENT'] }); await mail('home', { from_addr: 'mine@home.example' })
  await mail('other', { thread_id: 'tX' }); await mail('nodate', { sent_at: null }); await mail('nofrom', { from_addr: null })
  assert.equal(await count('notifications'), 0)
  await mail('a1', { from_name: '하늘\n과장' })
  assert.deepEqual(await notes(), [{ u: ME, kind: '알람', title: '메일 답장 도착 · 솔빛 팝업 · 하늘 과장', body: '하늘 과장님이 답장했습니다.', link: `/projects?id=${P1}`, held: false }])
  // 같은 대화에 뒤에 보낸 사람이 있으면 그 사람에게
  const d = await save(full({ subject: 'Re: 이어서' }), { by: BOSS }); await take(d, { by: BOSS }); await done(d.id, 'sent', { gmail: 'g9', thread: 't1' })
  await db.exec('delete from notifications'); await mail('a2', { from_name: null })
  assert.deepEqual((await notes()).map(x => [x.u, x.body, x.held]), [[BOSS, `${OUT}님이 답장했습니다.`, false]])
})

test('한 프로젝트의 두 사람이 답장하거나 두 통이 못 가면 알림도 두 통 (안 읽은 앞의 것을 덮지 않음)', async () => {
  await sent(); await sent({ subject: '둘째', to_addrs: ['bada@mulgyeol.example'] }, { gmail: 'g2', thread: 't2' })
  await mail('a1'); await mail('a2', { thread_id: 't2', from_name: '바다', from_addr: 'bada@mulgyeol.example' })
  assert.deepEqual((await notes()).map(n => n.title), ['메일 답장 도착 · 솔빛 팝업 · 하늘', '메일 답장 도착 · 솔빛 팝업 · 바다'])
  await db.exec('delete from notifications'); for (const t of ['t1', 't2']) await mail(`b-${t}`, { thread_id: t, from_addr: 'mailer-daemon@googlemail.com', subject: 'Failure' })
  assert.deepEqual((await notes()).map(n => n.title), ['메일이 전달되지 않았습니다 · 솔빛 팝업 · 하늘', '메일이 전달되지 않았습니다 · 솔빛 팝업 · bada@mulgyeol.example'])
  assert.ok((await notes()).every(n => !/둘째|자료 보내/.test(n.title + n.body)))
})

test("'확인 필요'인 동안 먼저 온 답장은 보냄으로 밝혀질 때 한 번 알림", async () => {
  const d = await save(full()); await take(d); await done(d.id, 'unknown'); await db.exec(`delete from notifications;update mail_outbox set asked_at=now()-interval '1 hour'`)
  await mail('before', { sent_at: new Date(Date.now() - 7200e3).toISOString() }); await mail('r1', { sent_at: new Date(Date.now() - 1200e3).toISOString() }); await mail('mine', { from_addr: OWN, labels: ['SENT'] }); assert.equal(await count('notifications'), 0)
  await done(d.id, 'sent', { gmail: 'g1', thread: 't1' }); assert.deepEqual((await notes()).map(n => n.title), ['메일 답장 도착 · 솔빛 팝업 · 하늘'])
  await done(d.id, 'sent', { gmail: 'g1', thread: 't1' }); assert.equal(await count('notifications'), 1)
  // 앞서 보낸 내 메일로 이미 알린 답장은 다시 알리지 않음
  await db.exec('delete from notifications'); const e = await save(full({ subject: '이어서' })); await take(e); await done(e.id, 'unknown'); await db.exec('delete from notifications'); await mail('r2'); assert.equal(await count('notifications'), 1)
  await done(e.id, 'sent', { gmail: 'g2', thread: 't1' }); assert.equal(await count('notifications'), 1)
})

test("관리자가 보낸 메일의 답장: '새 메일' 알림으로 한 번 더 알리지 않음 · 남이 보낸 것은 그대로", async () => {
  // 시각 규칙(평일 낮)만 시험에서 풀어 둠
  const watch = (await one(`select pg_get_functiondef('private.rule_mail_watch(boolean)'::regprocedure) d`)).d
  await db.exec(watch.replace('not between 9 and 18', 'is null'))
  try {
    const go = async by => {
      await db.exec(`delete from mail_outbox;delete from mail_index;delete from notifications;insert into app_settings(key,value) values('rule_mail_watch','{"ids":[]}') on conflict(key) do update set value=excluded.value`)
      const d = await save(full(), { by }); await take(d, { by }); await done(d.id, 'sent', { gmail: 'g1', thread: 't1' })
      await mail('a1', { subject: '회신드립니다' }); await db.exec(`update mail_index set project_ids=array['${P1}'::uuid],link_how='thread' where id='a1'`)
      await db.exec('select private.rule_mail_watch(false)')
      return (await notes()).map(n => [n.u, n.title])
    }
    assert.deepEqual(await go(BOSS), [[BOSS, '메일 답장 도착 · 솔빛 팝업 · 하늘']])
    assert.deepEqual(await go(ME), [[ME, '메일 답장 도착 · 솔빛 팝업 · 하늘'], [BOSS, '새 메일 · 솔빛 팝업']])
  } finally { await db.exec(watch) }
})

test('보내며 저절로 붙은 프로젝트는 배우지 않음: 같은 상대의 다른 메일 · 같은 양식 제목 (같은 대화의 답장은 그대로 붙음)', async () => {
  const pids = async id => (await one('select project_ids p from mail_index where id=$1', [id])).p, LONE = 'nabi@byeolbit.example'
  await sent({ project_id: P2, to_addrs: [LONE], subject: '공간 안내 자료를 보내드립니다' })
  await mail('n1', { from_addr: LONE, thread_id: 'x1', subject: '전혀 다른 이야기' }); assert.deepEqual(await pids('n1'), [])
  await mail('n2', { from_addr: LONE, subject: 'Re: 공간 안내 자료를 보내드립니다' }); assert.deepEqual(await pids('n2'), [P2])
  // 사람이 메일 화면에서 붙인 것은 앞으로도 배움
  await db.query(`insert into mail_project_overrides(mail_id,project_id,action,created_by) values('n1',$1,'add',$2)`, [P2, ME])
  await mail('n3', { from_addr: LONE, thread_id: 'x3', subject: '또 다른 이야기' }); assert.deepEqual(await pids('n3'), [P2])
  // 두 곳에 같은 글 틀로 보냄 → 그 제목이 이 프로젝트의 양식이 되지 않음
  await db.exec('delete from mail_outbox;delete from mail_index;delete from mail_project_overrides')
  for (const [i, to] of ['a@one.example', 'b@two.example'].entries()) await sent({ project_id: P2, to_addrs: [to], subject: '공간 디자인 견적서와 일정표를 보내드립니다' }, { gmail: `f${i}`, thread: `f${i}` })
  await db.exec('select private.mail_link_refresh()'); assert.equal(await count('private.mail_forms'), 0)
  await db.exec('delete from mail_outbox'); await db.exec('select private.mail_link_refresh()'); assert.equal(await count('private.mail_forms'), 1) // 견줌: 막음이 없으면 배움
})

test('반송은 다른 제목 · 늦어진다는 안내는 알리지 않음 · 알림이 실패해도 메일은 들어옴', async () => {
  await sent({ project_id: null, client_id: C })
  await mail('b0', { from_addr: 'mailer-daemon@googlemail.com', subject: 'Delivery Status Notification (Delay)' }); assert.equal(await count('notifications'), 0)
  await mail('b1', { from_addr: 'mailer-daemon@googlemail.com', from_name: 'Mail Delivery Subsystem', subject: 'Delivery Status Notification (Failure)' })
  assert.deepEqual((await notes()).map(x => [x.title, x.link, x.held]), [['메일이 전달되지 않았습니다 · 솔빛상사 · 하늘', `/clients?id=${C}`, false]])
  await db.exec(`create function boom()returns trigger language plpgsql as $$begin raise exception '일부러';end$$;create trigger a_boom before insert on notifications for each row execute function boom()`)
  try { await mail('b2') } finally { await db.exec('drop trigger a_boom on notifications;drop function boom()') }
  assert.equal(await count('mail_index', `id='b2'`), 1)
})

test('새 세 가지 알림만 바로 · 다른 알림의 판단은 그대로 · 확인 목록', async () => {
  const see = async (kind, title, who = ME) => (await one('select private.notification_must_see($1,$2,null,$3) v', [kind, title, who])).v
  for (const who of [ME, BOSS]) for (const t of ['메일 답장 도착 · 가', '메일이 전달되지 않았습니다 · 가', '메일 발송 확인 필요 · 가']) assert.equal(await see('알람', t, who), true, t)
  assert.deepEqual([await see('알람', '메일 답장'), await see('알람', '새 메일 3통'), await see('알람', '외부 협업방 · 가'), await see('멘션', '가'), await see('할 일', '새 할 일 배정 · 가')], [false, false, true, true, true])
  const rows = await all(`select key,steps from usage_checks order by sort`)
  assert.deepEqual(rows.map(r => r.key), ['mail-send-first', 'mail-reply-thread', 'mail-send-phone']); assert.ok(rows.every(r => r.steps.split('\n').length <= 4))
})

test('본문은 저절로 나가지 않음: 예약 · 트리거 · review_mails 를 쓰지 않는 파일', async () => {
  const sql = (await read('20261231233000_mail_send.sql')).replace(/--.*$/gm, '')
  assert.doesNotMatch(sql, /cron\.schedule|net\.http|review_mails/)
  assert.equal((sql.match(/create or replace trigger/g) ?? []).length, 1)
})
