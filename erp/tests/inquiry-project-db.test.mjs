// 문의 → 답장 → 프로젝트 → 거래처 (20261231240000_inquiry_reply) — 이름 · 주소는 모두 지어낸 것 · 메일 보내기와 메일 추적은 실제 마이그레이션 그대로
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [ME, DESK, OFF] = Array.from({ length: 3 }, () => randomUUID())
const read = f => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
const fn = async (f, name) => (await read(f)).match(new RegExp(`create or replace function (?:public|private)\\.${name}\\s*\\([\\s\\S]*?\\bas\\s+(\\$\\w*\\$)[\\s\\S]*?\\1;`))[0]
const table = async (f, name) => (await read(f)).match(new RegExp(`create table if not exists ${name} \\([\\s\\S]*?\\n\\);`))[0]
const all = async (sql, args) => (await db.query(sql, args)).rows
const one = async (sql, args) => (await all(sql, args))[0]
async function as(uid, sql, args = [], role = 'authenticated') {
  await db.exec(`select set_config('test.uid','${uid ?? ''}',false);set role ${role}`)
  try { return await all(sql, args) } finally { await db.exec(`reset role;select set_config('test.uid','',false)`) }
}
const no = (p, re, code) => assert.rejects(p, e => { assert.match(e.message, re); if (code) assert.equal(e.code, code); return true })
const ago = h => new Date(Date.now() - h * 3600_000).toISOString()
const put = async (t, r) => one(`insert into ${t}(${Object.keys(r)}) values(${Object.keys(r).map((_, i) => `$${i + 1}`)}) returning *`, Object.values(r))
const OUT = 'haneul@solbit.example'
const inq = (more = {}) => put('web_inquiries', { site: 'TW', site_name: '더위클리', kind: '문의', status: '신규', title: '인터뷰 광고 문의', brand: '솔빛상사', email: OUT, phone: '010-0000-0000', submitted_at: ago(4), received_at: ago(4), ...more })
const row = id => one('select * from web_inquiries where id=$1', [id])
const make = async (id, by = ME) => (await as(by, 'select inquiry_project($1) v', [id]))[0].v
const brief = async (id, by = ME) => (await as(by, 'select inquiry_brief($1) v', [id]))[0].v
const tick = async (dry = false) => (await one('select private.sales_inquiry_projects($1) v', [dry])).v
/** 그 프로젝트에 이어진 거래처와 담당자 */
const linked = async pid => one(`select c.name client,(select jsonb_agg(jsonb_build_array(k.name,k.email,k.phone,k.client_id=p.client_id)) from project_contacts x join contacts k on k.id=x.contact_id where x.project_id=p.id) people from projects p left join clients c on c.id=p.client_id where p.id=$1`, [pid])
const count = async t => (await one(`select count(*)::int n from ${t}`)).n
let n = 0
/** 메일 쓰기 창에서 보낸 것과 같은 길: 보내는 중 → mail_send_done */
async function send(more = {}) {
  const o = await put('mail_outbox', { author_id: ME, to_addrs: [OUT], subject: '문의에 답변드립니다', body: '안녕하세요.', status: '보내는 중', asked_at: new Date().toISOString(), attempt: randomUUID(), ...more })
  const id = `g${++n}`
  await as(null, 'select mail_send_done($1,$2,$3,$4,null,$5)', [o.id, 'sent', id, more.thread ?? `t-${id}`, o.attempt], 'service_role')
  return { ...(await one('select * from mail_outbox where id=$1', [o.id])), thread: `t-${id}` }
}

before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;create function auth.role() returns text language sql stable as $$select ''::text$$;
  grant usage on schema public,auth to anon,authenticated,service_role;alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
  create table profiles(id uuid primary key,name text,email text,active boolean default true,is_agent boolean default false,role text default 'member');
  insert into profiles values('${ME}','가온',null,true,false,'admin'),('${DESK}','나래',null,true,false,'member'),('${OFF}','다솜',null,false,false,'member');
  create table app_settings(key text primary key,value jsonb,updated_at timestamptz);create table private.personal_accounts(email text);
  create table notifications(id bigint generated always as identity primary key,user_id uuid,title text);create function notify(uuid,text,text,text,text) returns void language sql as $$insert into public.notifications(user_id,title) values($1,$3)$$;
  create table clients(id uuid primary key default gen_random_uuid(),name text not null,category text not null default '클라이언트',email text,companies text[],memo text,created_by uuid default auth.uid());
  create table contacts(id uuid primary key default gen_random_uuid(),client_id uuid not null references clients(id),name text not null,phone text,email text,memo text,created_at timestamptz default now());
  create table projects(id uuid primary key default gen_random_uuid(),name text not null,code text default 'TW2612-01',division text,category text,status text,owner_id uuid,client_id uuid references clients(id),created_by uuid,description text,created_at timestamptz default now());
  create table project_contacts(project_id uuid references projects(id) on delete cascade,contact_id uuid references contacts(id),created_by uuid default auth.uid(),primary key(project_id,contact_id));create table project_contact_skips(project_id uuid,email text);
  create table tasks(id uuid primary key default gen_random_uuid(),project_id uuid,title text,assignee_id uuid,due_date date,status text,memo text,created_by uuid,origin_ref text,phase text);
  create table web_inquiries(id uuid primary key default gen_random_uuid(),source_table text,source_id text,site text,site_name text,kind text,status text default '신규',is_test boolean default false,is_ad boolean,title text,category text,org_type text,brand text,email text,phone text,detail text,newsletter boolean,utm_source text,utm_campaign text,raw jsonb,memo text,assignee uuid,project_id uuid references projects(id) on delete set null,submitted_at timestamptz,received_at timestamptz,updated_at timestamptz,unique(source_table,source_id));
  create table sales_prospects(id uuid primary key default gen_random_uuid(),source text,source_key text,name text,entity_kind text,organization text,contact text,evidence text,event_data jsonb,source_updated_at timestamptz,assessment text,score int,reasons text,next_action text,blocked boolean,unique(source,source_key));
  create table mail_index(id text primary key,thread_id text,from_name text,from_addr text,to_addr text,subject text,snippet text,sent_at timestamptz,labels text[],has_attachment boolean,attachments text[],synced_at timestamptz,files_done_at timestamptz,project_ids uuid[] default '{}',link_maybe uuid[] default '{}',link_how text,link_why text);
  create table mail_project_overrides(mail_id text,project_id uuid,action text,created_by uuid,primary key(mail_id,project_id));
  create table usage_checks(key text primary key,area text,device text,who text,title text check(char_length(title)<=120),steps text,expect text check(char_length(expect)<=400),path text,since date,sort int);`)
  const SEND = '20261231233000_mail_send.sql', AUTO = '20261230160000_mail_auto_project.sql'
  await db.exec(await fn('0001_init.sql', 'is_active_member')); await db.exec(await fn(AUTO, 'mail_own')); await db.exec(await fn('20261121010000_mail_project_manual.sql', 'mail_apply_overrides'))
  await db.exec(await fn(SEND, 'mail_has_rrn')); await db.exec(await table(SEND, 'public.mail_outbox'))
  for (const f of ['mail_outside', 'mail_about', 'mail_note_title', 'mail_link_to', 'mail_reply_owner', 'mail_reply_tell', 'mail_send_done']) await db.exec(await fn(SEND, f))
  await db.exec(await table('20261118141500_sales_inquiry_threads.sql', 'private.sales_inquiry_threads'))
  await db.exec(await fn('20261117120000_sales_inquiry_prospects.sql', 'sales_inquiry_prospects'))
  for (const [f, name] of [['20261118200100_inquiry_owner.sql', 'sales_inquiry_thread_tick'], ['20261118200100_inquiry_owner.sql', 'web_inquiry_default_owner'], ['20261220100000_notification_reach.sql', 'inquiry_done_closes_task']]) await db.exec(await fn(f, name))
  await db.exec(`create trigger web_inquiries_default_owner before insert on web_inquiries for each row execute function private.web_inquiry_default_owner();
  create trigger web_inquiries_close_task after update of status on web_inquiries for each row execute function private.inquiry_done_closes_task();`)
  const sql = await read('20261231240000_inquiry_reply.sql')
  // 바탕이 다르면 아무것도 바꾸지 않고 멈춤
  const base = await fn('20261119023000_inquiry_auto_project.sql', 'sales_inquiry_projects')
  await db.exec(base)
  await no(db.exec(sql), /본문이 알던 것과 다릅니다/)
  // 운영 본문 = 파일에서 설명 줄을 빼고 상태 이름을 더한 것
  await db.exec(base.replace("    -- 같은 주소의 열린 프로젝트 (60일 안)\n", '').replace("('상담협의', '문의', '진행', 'NIC')", "('상담협의', '문의', '제안 · 견적', '견적 제출', '진행', 'NIC')"))
  assert.equal((await one(`select md5(prosrc) m from pg_proc where proname='sales_inquiry_projects'`)).m, 'e14e71fd11e079bade755de4bbb70e41')
  await put('web_inquiries', { brand: '비어 있던 것', raw: { fields: { '문의 카테고리': ' 공간 대관 문의 ' } } }); await put('web_inquiries', { brand: '있던 것', category: '쇼룸', raw: { fields: { '문의 카테고리': '기타' } } })
  await db.exec(sql); await db.exec(sql) // 두 번 적용해도 같아야 함
  assert.deepEqual((await all('select category c from web_inquiries order by brand')).map(r => r.c), ['공간 대관 문의', '쇼룸'])
})
after(() => db.close())
beforeEach(async () => {
  await db.exec(`reset role;delete from private.sales_inquiry_threads;delete from mail_outbox;delete from mail_index;delete from mail_project_overrides;delete from web_inquiries;delete from tasks;delete from project_contacts;delete from project_contact_skips;delete from projects;delete from contacts;delete from clients;delete from sales_prospects;delete from notifications;delete from app_settings`)
  await db.query(`insert into app_settings values('inquiry_owner',to_jsonb($1::text))`, [DESK])
})

test('문의 종류: 비어 있으면 양식의 문의 카테고리로 채움 (고른 것은 그대로 · 양식이 없어도 들어옴)', async () => {
  const raw = { fields: { '문의 카테고리': '팝업스토어 대행 문의' } }
  assert.equal((await inq({ raw })).category, '팝업스토어 대행 문의')
  assert.equal((await inq({ raw, category: '전시' })).category, '전시')
  assert.equal((await inq()).category, null)
})

test('프로젝트로: 새 거래처와 담당자까지 이어지고, 두 번 눌러도 하나', async () => {
  const q = await inq({ category: '팝업스토어 대행 문의', detail: '이름: 한하늘\n목적: 신제품 팝업' })
  const p = await make(q.id)
  assert.equal(await make(q.id), p)
  assert.deepEqual(await one('select name,division,category,status,owner_id from projects where id=$1', [p]), { name: '솔빛상사 · 팝업스토어 대행 문의', division: 'TW', category: '팝업', status: '상담협의', owner_id: DESK })
  assert.deepEqual(await linked(p), { client: '솔빛상사', people: [['한하늘', OUT, '010-0000-0000', true]] })
  assert.deepEqual([await count('projects'), await count('clients'), await count('contacts'), await count('tasks')], [1, 1, 1, 1])
  const c = await one('select category,companies,memo,created_by from clients')
  assert.deepEqual(c, { category: '클라이언트', companies: ['TW'], memo: '홈페이지 문의로 등록', created_by: ME })
  // 양식의 담당자명이 먼저 · 아무 이름도 없으면 '○○ 담당자'
  assert.equal((await linked(await make((await inq({ brand: '나루', email: 'a@naru.example', detail: '이름: 둘째', raw: { fields: { 담당자명: '첫째' } } })).id))).people[0][0], '첫째')
  assert.equal((await linked(await make((await inq({ brand: '다래', email: 'a@darae.example' })).id))).people[0][0], '다래 담당자')
})

test('거래처: 같은 메일의 담당자 → 이름이 같은 한 곳 · 둘 이상이거나 브랜드가 비면 만들지 않음', async () => {
  const c = await put('clients', { name: '(주) 솔빛 상사' })
  assert.deepEqual(await linked(await make((await inq()).id)), { client: '(주) 솔빛 상사', people: [['솔빛상사 담당자', OUT, '010-0000-0000', true]] })
  // 이름이 달라도 이미 아는 사람이면 그 거래처
  await put('contacts', { client_id: c.id, name: '나래', email: ' Narae@Solbit.example ' })
  assert.deepEqual(await linked(await make((await inq({ brand: '다른 표기', email: 'narae@solbit.example' })).id)), { client: '(주) 솔빛 상사', people: [['나래', ' Narae@Solbit.example ', null, true]] })
  assert.equal(await count('clients'), 1)
  // 이름이 둘 이상 맞음
  await put('clients', { name: '㈜솔빛상사' })
  assert.deepEqual(await linked(await make((await inq({ email: 'new@solbit.example' })).id)), { client: null, people: null })
  // 비어 있거나 이름이 아닌 것 · 우리 주소
  for (const [brand, email] of [[null, 'x1@else.example'], ['  ', 'x2@else.example'], ['-', 'x3@else.example'], ['없음', 'x4@else.example'], ['우리', 'office@thewklyn.com']])
    assert.deepEqual(await linked(await make((await inq({ brand, email })).id)), { client: null, people: null }, String(brand))
  assert.equal(await count('clients'), 2)
})

test('이미 있는 프로젝트의 거래처는 바꾸지 않고, 사람이 아님으로 둔 주소는 잇지 않음', async () => {
  const c = await put('clients', { name: '가람' }), p = await put('projects', { name: '가람 일', status: '진행', client_id: c.id })
  const a = await inq({ project_id: p.id })
  await make(a.id)
  assert.deepEqual(await linked(p.id), { client: '가람', people: [['솔빛상사 담당자', OUT, '010-0000-0000', true]] })
  await db.exec('delete from project_contacts'); await put('project_contact_skips', { project_id: p.id, email: OUT })
  await make(a.id)
  assert.equal((await linked(p.id)).people, null)
})

test('5분마다 도는 것: 앞과 같은 조건과 모양 · 같은 주소는 기존 프로젝트에 · 미리 보기는 아무것도 바꾸지 않음', async () => {
  const a = await inq({ category: '공간 대관 문의' }), b = await inq({ submitted_at: ago(2), received_at: ago(2) })
  await inq({ status: '확인' }); await inq({ is_test: true }); await inq({ kind: '구독' }); await inq({ received_at: ago(24 * 4) })
  const dry = await tick(true)
  assert.deepEqual([dry.made, dry.linked, dry.dry, dry.items[0].name, dry.items[0].category, dry.items[0].client, dry.items[0].owner], [2, 0, true, '솔빛상사 · 공간 대관 문의', '기타', null, DESK])
  assert.deepEqual([await count('projects'), await count('clients')], [0, 0])
  const r = await tick()
  assert.deepEqual([r.made, r.linked, r.items[0].code, r.items[1].how], [1, 1, 'TW2612-01', '기존 프로젝트에 붙임'])
  assert.equal((await row(a.id)).project_id, (await row(b.id)).project_id)
  assert.deepEqual([await count('projects'), await count('clients'), await count('contacts')], [1, 1, 1])
  assert.deepEqual((await all('select title,assignee_id,status from tasks')), [{ title: '[문의 답장] 솔빛상사 — 24시간 안', assignee_id: DESK, status: '할 일' }])
  assert.deepEqual(await tick(), { made: 0, linked: 0, dry: false, items: [] })
})

test('응대 완료 뒤에도 단추로 만들 수 있고 답장 할 일은 생기지 않음', async () => {
  const q = await inq({ status: '응대 완료', submitted_at: ago(24 * 30), received_at: ago(24 * 30) })
  assert.equal((await tick()).made, 0)
  assert.ok(await make(q.id))
  assert.equal(await count('tasks'), 0)
  // 오래된 '확인' 문의의 할 일은 만들자마자 지난 것이 되지 않게
  await make((await inq({ status: '확인', email: 'z@z.example', submitted_at: ago(24 * 30), received_at: ago(24 * 30) })).id)
  assert.equal((await one(`select due_date >= (now() at time zone 'Asia/Seoul')::date ok from tasks`)).ok, true)
})

test('보냄: 바로 응대 완료 · 회신 대기 · 할 일 완료 · 프로젝트와 거래처 · 새 알림 없음, 추적이 뒤에 돌아도 같음', async () => {
  const a = await inq(); await tick()
  assert.equal((await one('select status from tasks')).status, '할 일')
  const o = await send()
  assert.equal(o.status, '보냄')
  const w = await row(a.id)
  assert.equal(w.status, '응대 완료'); assert.match(w.memo, /^\[자동\] \d\d-\d\d \d\d:\d\d 메일 답장 확인$/)
  assert.equal((await one('select status from tasks')).status, '완료')
  const t = () => one('select state,thread_id,out_count,last_out_at,alert_key from private.sales_inquiry_threads where inquiry_id=$1', [a.id])
  const first = await t()
  assert.deepEqual([first.state, first.thread_id, first.out_count, first.alert_key], ['회신 대기', o.thread, 1, null])
  await db.query('select private.sales_inquiry_thread_tick()')
  assert.deepEqual(await t(), first)
  assert.equal((await row(a.id)).memo, w.memo)
  assert.equal(await count('notifications'), 0)
  assert.equal(await count('sales_prospects'), 1, '영업 대상에도 올라감')
  // 고객이 다시 물은 것에 답함: 알림 단계는 그대로
  await db.query(`update private.sales_inquiry_threads set state='우리 답 필요',alert_key='in:1:1' where inquiry_id=$1`, [a.id])
  await send()
  assert.deepEqual([(await t()).state, (await t()).out_count, (await t()).alert_key], ['회신 대기', 2, 'in:1:1'])
})

test('보냄: 프로젝트가 없으면 만들고, 메일에 고른 프로젝트가 있으면 거기에 이음 · 답장 할 일은 만들지 않음', async () => {
  const a = await inq(); await send()
  assert.equal((await linked((await row(a.id)).project_id)).client, '솔빛상사')
  assert.equal(await count('tasks'), 0)
  const p = await put('projects', { name: '고른 일', status: '진행' }), b = await inq({ email: 'b@b.example', brand: '비읍' })
  await send({ to_addrs: ['b@b.example'], project_id: p.id })
  assert.equal((await row(b.id)).project_id, p.id)
  assert.equal((await linked(p.id)).client, '비읍')
})

test('보냄: 답이 끝난 옛 문의의 주소로 다른 일을 쓰면 프로젝트를 만들지 않음 · 골라 준 프로젝트에는 이음', async () => {
  const a = await inq({ status: '응대 완료', submitted_at: ago(24 * 95), received_at: ago(24 * 95) })
  await send(); assert.deepEqual([await count('projects'), (await row(a.id)).project_id], [0, null])
  const p = await put('projects', { name: '하던 일', status: '진행' })
  await send({ project_id: p.id }); assert.deepEqual([await count('projects'), (await row(a.id)).project_id, (await linked(p.id)).client], [1, p.id, '솔빛상사'])
})

test('보냄: 그 주소의 문의만 · 나중에 온 것 · 제외 · 시험 · 참조로 받은 것은 그대로 · 같은 주소의 옛 문의는 상태만', async () => {
  const old = await inq({ submitted_at: ago(24 * 90), received_at: ago(24 * 90), brand: '옛 이름' }), now = await inq()
  const keep = [await inq({ email: 'other@else.example' }), await inq({ submitted_at: new Date(Date.now() + 3600_000).toISOString() }), await inq({ status: '제외' }), await inq({ is_test: true }), await inq({ email: 'cc@else.example' })]
  await send({ cc_addrs: ['cc@else.example'] })
  assert.deepEqual([(await row(old.id)).status, (await row(old.id)).project_id, (await row(now.id)).status], ['응대 완료', null, '응대 완료'])
  for (const k of keep) assert.deepEqual(await row(k.id), k)
  assert.equal(await count('projects'), 1)
})

test('문의 쪽에서 무엇이 잘못돼도 보낸 기록은 남음', async () => {
  const a = await inq()
  await db.exec(`create function private.boom() returns trigger language plpgsql as $$begin raise exception 'boom';end$$;create trigger boom before insert on projects for each row execute function private.boom()`)
  assert.equal((await send()).status, '보냄')
  assert.deepEqual([(await row(a.id)).status, (await row(a.id)).project_id], ['응대 완료', null], '프로젝트만 못 만듦')
  await db.exec(`drop trigger boom on projects;create trigger boom before update on web_inquiries for each row execute function private.boom()`)
  const b = await inq({ email: 'b@b.example' })
  assert.equal((await send({ to_addrs: ['b@b.example'] })).status, '보냄')
  assert.equal((await row(b.id)).status, '신규')
  assert.equal((await one(`select count(*)::int n from mail_index where 'SENT'=any(labels)`)).n, 2, '메일 목록에도 남음')
  await db.exec('drop trigger boom on web_inquiries;drop function private.boom()')
})

test('답장에 쓰는 내용: 화면의 형과 같은 칸 · 양식은 정한 칸만 · 이어 답할 메일', async () => {
  const q = await inq({ category: '공간 대관 문의', email: ' Haneul@Solbit.example ', detail: '이름: 한하늘\n목적: 대관', raw: { fields: { '희망 시기': '3월', '장소(주소)': '성수', '공간 유형': ' ', 연락처: '010-0000-0000', '마케팅 수신 동의': '예' } } })
  const src = await readFile(new URL('../src/lib/followApi.ts', import.meta.url), 'utf8')
  const keys = src.match(/interface InquiryBrief \{([\s\S]*?)\n\}/)[1].replace(/\/\*[\s\S]*?\*\/|Record<[^>]*>/g, '').match(/\w+(?=\??:)/g)
  const b = await brief(q.id)
  assert.deepEqual(Object.keys(b).sort(), keys.sort())
  assert.deepEqual([b.email, b.person, b.fields, b.state, b.reply_mail, b.project_name], [OUT, '한하늘', { '희망 시기': '3월', 장소: '성수' }, null, null, null])
  await make(q.id)
  const m = (id, more) => put('mail_index', { id, thread_id: 't', from_addr: OUT, labels: ['INBOX'], sent_at: ago(3), ...more })
  await m('in1'); await m('in2', { sent_at: ago(2) }); await m('out', { from_addr: 'info@thewklyn.com', labels: ['SENT'], sent_at: ago(1) }); await m('draft', { labels: ['DRAFT'], sent_at: ago(0) })
  await put('private.sales_inquiry_threads', { inquiry_id: q.id, email: OUT, state: '회신 대기', thread_id: 't', last_out_at: ago(90), dismissed_in_at: ago(2) })
  const b2 = await brief(q.id)
  assert.deepEqual([b2.reply_mail, b2.state, b2.project_name], ['in2', '회신 대기', '솔빛상사 · 공간 대관 문의'])
  assert.ok(Date.now() - Date.parse(b2.last_out_at) < 3 * 3600_000, '답장 필요 없음으로 넘긴 때부터')
  await db.exec(`delete from mail_index where id like 'in%'`)
  assert.equal((await brief(q.id)).reply_mail, 'out', '받은 것이 없으면 보낸 메일에 이어서')
  await db.exec(`update private.sales_inquiry_threads set thread_id='naver-1';update mail_index set thread_id='naver-1'`)
  assert.equal((await brief(q.id)).reply_mail, null)
})

test('팀원만 · 문의만 · 안쪽 함수는 화면에서 부를 수 없음', async () => {
  const q = await inq()
  for (const f of ['inquiry_project', 'inquiry_brief']) {
    await no(as(OFF, `select ${f}($1)`, [q.id]), /팀원만/, '42501')
    await no(as(null, `select ${f}($1)`, [q.id], 'anon'), /permission denied/, '42501')
    await no(as(ME, `select ${f}($1)`, [randomUUID()]), /없는 문의|만들 수 없는/, 'P0002')
  }
  await no(make((await inq({ kind: '구독' })).id), /만들 수 없는/); await no(make((await inq({ is_test: true })).id), /만들 수 없는/)
  await db.exec('grant usage on schema private to authenticated')
  for (const s of [`private.inquiry_to_project('${q.id}')`, `private.inquiry_people_link('${q.id}')`, `private.inquiry_clients('a','b')`, `private.inquiry_person(null,null)`, `private.inquiry_firm('a')`, 'private.sales_inquiry_projects()']) await no(as(ME, `select ${s}`), /permission denied/, '42501')
  await db.exec('revoke usage on schema private from authenticated')
})
