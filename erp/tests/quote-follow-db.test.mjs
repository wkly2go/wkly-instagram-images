// 보낸 견적 챙기기 · 수주/실주 · 마감 줄 DB (20261231239000_quote_closeout.sql 전체를 그대로 적용) — 이름 · 주소는 모두 지어낸 것
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [BOSS, ME, MATE, BOT, GONE, P, NONE, BID, ADMINP] = Array.from({ length: 9 }, () => randomUUID())
const read = f => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
const cut = (sql, name) => sql.match(new RegExp(`create or replace function (?:public|private)\\.${name}\\s*\\([\\s\\S]*?\\bas\\s+(\\$\\w*\\$)[\\s\\S]*?\\1;`))[0]
const q = async (sql, args) => (await db.query(sql, args)).rows
const one = async (sql, args) => (await q(sql, args))[0]
async function user(uid, sql, args = [], role = 'authenticated') {
  await db.exec(`select set_config('test.uid','${uid ?? ''}',false);set role ${role}`)
  try { return await q(sql, args) } finally { await db.exec(`reset role;select set_config('test.uid','',false)`) }
}
const put = async (t, r) => (await one(`insert into ${t}(${Object.keys(r)}) values(${Object.keys(r).map((_, i) => `$${i + 1}`)}) returning *`, Object.values(r)))
const list = async (uid, k) => (await user(uid, 'select * from waiting_for_me()')).filter(r => r.k === k)
const quote = async (uid = ME, p = P) => (await user(uid, 'select project_quote_follow($1) r', [p]))[0].r
const deal = (uid, ...a) => user(uid, 'select project_deal_save($1,$2,$3,$4)', [a[0], a[1], a[2] ?? null, a[3] ?? null])
const pj = (id = P) => one('select status,deal_result,deal_reason,deal_note,deal_at,deal_by from projects where id=$1', [id])
const day = n => new Date(Date.now() - n * 86400_000).toISOString()
const kday = n => new Date(Date.now() + 9 * 3600_000 + n * 86400_000).toISOString().slice(0, 10)
const CLIENT = 'haneul@solbit.example', SHOP = 'wood@workshop.example', OWN = 'info@thewklyn.com'
/** 우리가 보낸 것 · 받은 것 (지메일이 만드는 모양) */
const out = (id, n, more = {}) => put('mail_index', { id, thread_id: 't1', from_addr: OWN, to_addr: `하늘 <${CLIENT}>`, subject: '견적서 보내드립니다', sent_at: day(n), labels: ['SENT'], attachments: [], project_ids: [P], ...more })
const got = (id, n, more = {}) => put('mail_index', { id, thread_id: 't1', from_addr: CLIENT, to_addr: OWN, subject: 'Re: 견적서', sent_at: day(n), labels: ['INBOX'], attachments: [], project_ids: [P], ...more })
const PDF = ['20261220_솔빛 견적서.pdf']
let sql

before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema private;create schema design;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  grant usage on schema public,auth to anon,authenticated,service_role;
  alter default privileges in schema public grant all on functions to anon,authenticated,service_role;alter default privileges in schema public grant all on tables to authenticated,service_role;
  create table profiles(id uuid primary key,name text,email text,active boolean default true,is_agent boolean default false,role text default 'member');
  insert into profiles values('${BOSS}','다온',null,true,false,'admin'),('${ME}','가온',null,true,false,'member'),('${MATE}','나래',null,true,false,'member'),('${BOT}','봇',null,true,true,'admin'),('${GONE}','다솜',null,false,false,'member');
  create table app_settings(key text primary key,value jsonb);create table private.personal_accounts(email text);
  create table projects(id uuid primary key,code text,name text,status text check(status in ('문의','제안 · 견적','견적 제출','진행','NIC','완료','보류')),owner_id uuid,client_id uuid,description text,category text,location text,start_date date,end_date date,contract_file_url text,closeout_at timestamptz,created_at timestamptz default now(),updated_at timestamptz);
  create table clients(id uuid primary key default gen_random_uuid(),name text,category text,email text);
  create table contacts(id uuid primary key default gen_random_uuid(),client_id uuid,name text,email text,created_at timestamptz default now());
  create table leave_records(id uuid,profile_id uuid,kind text,start_date date,end_date date,status text,created_at timestamptz);create table work_plans(id uuid,user_id uuid,day date,kind text,place text,status text,created_at timestamptz);
  create table ad_plans(id uuid,title text,status text,created_at timestamptz);create table ad_batches(id uuid,week_on date,status text,created_at timestamptz);
  create table payments(id uuid,direction text,status text,is_estimate boolean,due_date date,created_at timestamptz);
  create table web_inquiries(id uuid primary key,brand text,title text,kind text,category text,site_name text,status text,assignee uuid,is_test boolean,submitted_at timestamptz,received_at timestamptz);
  create table private.sales_inquiry_threads(inquiry_id uuid primary key,state text,last_in_at timestamptz,thread_id text);
  create table mail_index(id text primary key,thread_id text,from_name text,from_addr text,to_addr text,subject text,snippet text,sent_at timestamptz,labels text[],attachments text[],project_ids uuid[]);
  create table mail_outbox(id uuid primary key default gen_random_uuid(),author_id uuid,project_id uuid,subject text,status text,files jsonb default '[]',asked_at timestamptz,updated_at timestamptz default now(),gmail_id text,gmail_thread text,reply_mail text);
  create table tasks(id uuid,title text,assignee_id uuid,created_by uuid,project_id uuid,status text,due_date date,origin_ref text,created_at timestamptz);
  create table project_bids(project_id uuid primary key,due_at timestamptz,place text,owner_id uuid,created_at timestamptz default now());
  create table collab_rooms(id uuid primary key default gen_random_uuid(),project_id uuid,title text,created_by uuid,closed_at timestamptz,created_at timestamptz default now());create table collab_guests(id uuid,name text);
  create table collab_messages(id bigint,room_id uuid,user_id uuid,guest_id uuid,body text,created_at timestamptz,deleted_at timestamptz);
  create table project_documents(id uuid primary key default gen_random_uuid(),project_id uuid,kind text,title text,status text default '초안',drive_id text,amount_supply bigint,doc_date date,created_at timestamptz default now());
  create table project_docs(project_id uuid,kind text);create table portfolio_posts (idx bigint primary key, title text not null);
  create table drawing_pins(project_id uuid,status text);
  create table drive_index(id text primary key,project_id uuid,name text,mime_type text,parent_id text,path text);
  create table design.estimates(id uuid primary key,project_id uuid);create table estimate_shares(estimate_id uuid,responded_at timestamptz);
  create table notifications(id bigint generated always as identity primary key,title text,link text,read_at timestamptz,read_by_system boolean default false);
  create table usage_checks(key text primary key,area text not null check(char_length(area)<=40),device text not null,who text,title text not null check(char_length(title)<=120),steps text not null,expect text not null check(char_length(expect)<=400),path text,since date,sort int);`)
  const [init, other, auto, wait, guard] = await Promise.all(['0001_init.sql', '20261220160000_mail_sender_rules.sql', '20261230160000_mail_auto_project.sql', '20261231234000_waiting_for_me.sql', '0025_ops_rules.sql'].map(read))
  for (const f of [cut(init, 'is_active_member'), cut(init, 'is_admin'), cut(other, 'mail_other'), cut(auto, 'mail_bare'), cut(auto, 'mail_own'), cut(await read('20261231233000_mail_send.sql'), 'mail_reply_owner'), cut(guard, 'project_owner_guard'),
    wait.match(/create table if not exists private\.waiting_done[\s\S]*?\n\);/)[0], cut(wait, 'waiting_rows'), cut(wait, 'waiting_for_me')]) await db.exec(f)
  await db.exec('create trigger projects_owner_guard before insert or update of status, owner_id on projects for each row execute function private.project_owner_guard()')
  sql = await read('20261231239000_quote_closeout.sql')
  // 앞 함수의 글이 그대로 남아 있어야 함 (끝에만 더함)
  const old = cut(wait, 'waiting_rows').replace(/end \$\$;$/, '').trimEnd()
  assert.ok(sql.includes(old), 'waiting_rows 의 앞부분이 바뀜')
  await db.exec(sql); await db.exec(sql)
})
after(() => db.close())
beforeEach(async () => {
  await db.exec(`reset role;${['private.waiting_done', 'project_bids', 'mail_index', 'mail_outbox', 'project_documents', 'project_docs', 'drawing_pins', 'collab_rooms', 'drive_index', 'estimate_shares', 'design.estimates', 'contacts', 'clients', 'notifications', 'private.portfolio_sites_off', 'projects'].map(t => `delete from ${t}`).join(';')}`)
  for (const [id, code, name, status, owner] of [[P, 'TW2612-01', '솔빛 팝업', '제안 · 견적', ME], [NONE, 'AR2612-01', '담당 없는 일', '문의', null], [BID, 'TW2612-02', '입찰 건', '제안 · 견적', ME], [ADMINP, 'TW0000', '더위클리 관리', '제안 · 견적', ME]]) await put('projects', { id, code, name, status, owner_id: owner })
})

test('권한: 로그인하지 않으면 못 부르고 속 함수는 누구도 직접 못 씀 · 그만둔 사람은 아무것도 못 봄', async () => {
  await out('m1', 7, { attachments: PDF })
  for (const s of [`select project_quote_follow('${P}')`, `select project_deal_save('${P}','수주')`, `select project_closeout_facts('${P}')`, 'select portfolio_done_sites()', `select portfolio_site_skip('${P}')`, `select waiting_skip('quote','${P}')`]) await assert.rejects(user(null, s, [], 'anon'), /permission denied/, s)
  for (const s of ['select * from private.quote_rows()', `select * from private.waiting_rows('${BOSS}')`, 'select * from private.portfolio_sites_off']) await assert.rejects(user(ME, s), /permission denied/, s)
  assert.equal(await quote(GONE), null)
  await assert.rejects(deal(GONE, P, '수주'), /팀원만/); await assert.rejects(user(GONE, `select waiting_skip('quote','${P}')`), /팀원만/)
  for (const s of ['select portfolio_done_sites()', `select portfolio_site_skip('${P}')`]) await assert.rejects(user(ME, s), /관리자만/)
})

test('지메일에서 보낸 것: 첨부 이름으로 앎 · 요청서 · 업체 · 내부 자료 · 임시 저장 · 팀끼리는 아님', async () => {
  for (const [id, more] of [['a', { attachments: ['견적요청서.pdf'] }], ['b', { attachments: ['업체 견적서.pdf'] }], ['c', { attachments: ['실행 견적.xlsx', '도면.pdf'] }], ['d', { attachments: PDF, labels: ['DRAFT'] }], ['e', { attachments: PDF, to_addr: 'studio@arteriors.co.kr' }], ['f', {}]]) await out(id, 7, more)
  assert.equal(await quote(), null)
  // 맥에서 올린 이름(풀어쓴 한글)도
  await out('m1', 7, { attachments: PDF.map(x => x.normalize('NFD')) }); await put('contacts', { name: '하늘 과장', email: CLIENT })
  const x = await quote()
  assert.deepEqual([x.kind, x.mail_id, x.who, x.answered], ['견적서', 'm1', '하늘 과장', false])
  const [w] = await list(ME, 'quote')
  assert.deepEqual([w.ref, w.title, w.who, w.project, w.link, w.n], [P, '보낸 견적서', '하늘 과장', '솔빛 팝업', `/projects?id=${P}&re=m1`, 1])
  await db.exec(`update mail_index set attachments='{견적요청 회신.pdf,솔빛 제안서.pdf}' where id='m1'`); assert.equal((await quote()).kind, '제안서')
})

test('인트라넷에서 보낸 것: 확정한 차수도, 이름에 견적이 없어도 · 폐기한 차수는 아님 · 줄에 금액 없음', async () => {
  const d = await put('project_documents', { project_id: P, kind: '견적서', title: '솔빛 최종안', status: '확정', drive_id: 'drive-file-1', amount_supply: 45_000_000 })
  await out('m1', 7, { attachments: ['솔빛 최종안.pdf'] }); await put('mail_outbox', { author_id: MATE, project_id: P, status: '보냄', gmail_id: 'm1', files: JSON.stringify([{ src: 'drive', id: 'drive-file-1', name: '솔빛 최종안.pdf' }]) })
  assert.equal((await quote()).kind, '견적서')
  // 보낸 사람 → 프로젝트 담당 → 관리자 · 남에게는 안 보임
  const seen = async () => { const n = []; for (const u of [ME, MATE, BOSS, BOT]) n.push((await list(u, 'quote')).length); return n }
  assert.deepEqual(await seen(), [0, 1, 0, 0])
  assert.doesNotMatch(JSON.stringify([await list(MATE, 'quote'), await quote()]), /45,?000|금액|공급가/)
  await db.query('update mail_outbox set author_id=$1', [GONE]); assert.deepEqual(await seen(), [1, 0, 0, 0])
  await db.query('update projects set owner_id=null where id=$1', [P]); assert.deepEqual(await seen(), [0, 0, 1, 0])
  await db.query(`update project_documents set status='폐기' where id=$1`, [d.id]); assert.equal(await quote(), null)
})

test("손으로 낸 것: '제출'로 바꾼 때가 보낸 날 · '초안'으로 되돌리면 안 보낸 것 · 하루 안의 메일이 있으면 메일 쪽을 씀", async () => {
  const d = await put('project_documents', { project_id: P, kind: '제안서', title: '제안', drive_id: 'x' }), c = await put('project_documents', { project_id: P, kind: '계약서', title: '계약', status: '제출' })
  assert.deepEqual([d.submitted_at, c.submitted_at, await quote()], [null, null, null])
  await db.query(`update project_documents set status='제출' where id=$1`, [d.id])
  let x = await quote(); assert.deepEqual([x.kind, x.mail_id, x.who, x.answered], ['제안서', null, null, false])
  assert.deepEqual(await list(ME, 'quote'), []) // 아직 닷새 전
  // 협의중 · 확정이 되어도 낸 날은 그대로, 다시 '제출'하면 새로
  await db.query(`update project_documents set submitted_at=$2 where id=$1`, [d.id, day(6)]); await db.query(`update project_documents set status='협의중' where id=$1`, [d.id])
  assert.equal((await list(ME, 'quote'))[0].link, `/projects?id=${P}`)
  await out('call', 1, { subject: '확인 부탁드립니다' }); assert.deepEqual([(await quote()).answered, await list(ME, 'quote')], [false, []]) // 우리가 다시 쓰면 그때부터
  await got('r', 2, { thread_id: 'zz' }); assert.equal((await quote()).answered, true)
  await db.exec('delete from mail_index'); await db.query(`update project_documents set status='초안' where id=$1`, [d.id]); assert.equal(await quote(), null)
  await db.query(`update project_documents set status='제출' where id=$1`, [d.id]); await out('m1', 0.2, { attachments: PDF })
  x = await quote(); assert.deepEqual([x.mail_id, x.kind], ['m1', '견적서'])
})

test("메일로 보낸 차수를 나중에 '제출'로 바꿔도 받은 답이 그대로 · 새로 만든 차수를 손으로 낸 것은 새로 셈", async () => {
  await out('m1', 12, { attachments: PDF }); await got('r1', 10)
  const d = await put('project_documents', { project_id: P, kind: '견적서', title: '1차', drive_id: 'x', created_at: day(5), doc_date: kday(-13) })
  await db.query(`update project_documents set status='제출' where id=$1`, [d.id]); await db.query('update project_documents set submitted_at=$2 where id=$1', [d.id, day(7)])
  let x = await quote(); assert.deepEqual([x.mail_id, x.answered, await list(ME, 'quote')], ['m1', true, []])
  const e = await put('project_documents', { project_id: P, kind: '견적서', title: '2차', drive_id: 'y', created_at: day(8), doc_date: kday(-8) })
  await db.query(`update project_documents set status='제출' where id=$1`, [e.id]); await db.query('update project_documents set submitted_at=$2 where id=$1', [e.id, day(6)])
  x = await quote(); assert.deepEqual([x.mail_id, x.answered], [null, false])
})

test('협력사로 등록한 곳: 보낸 견적도 답도 아님 · 그 협력사가 이 프로젝트의 거래처면 고객', async () => {
  const shop = await put('clients', { name: '나무공방', category: '협력사' }); await put('contacts', { client_id: shop.id, name: '나무', email: SHOP })
  await out('m1', 9, { attachments: PDF }); await got('r1', 8)
  await out('v1', 7, { thread_id: 't9', to_addr: SHOP, attachments: ['목공 견적서_체크.pdf'] })
  let x = await quote(); assert.deepEqual([x.mail_id, x.answered, await list(ME, 'quote')], ['m1', true, []])
  await db.query('update projects set client_id=$2 where id=$1', [P, shop.id]); x = await quote(); assert.deepEqual([x.mail_id, x.who, x.answered], ['v1', '나무', false])
  await db.query('update projects set client_id=null where id=$1', [P]); await db.exec('delete from mail_index')
  const d = await put('project_documents', { project_id: P, kind: '제안서', title: '제안', drive_id: 'x' })
  await db.query(`update project_documents set status='제출' where id=$1`, [d.id]); await db.query('update project_documents set submitted_at=$2 where id=$1', [d.id, day(8)])
  await got('v2', 6, { thread_id: 't9', from_addr: SHOP }); assert.deepEqual([(await quote()).answered, (await list(ME, 'quote')).length], [false, 1])
})

test("이름에 '내부 인테리어'나 '발주처'가 든 견적서도 보낸 견적", async () => {
  for (const [i, name] of ['성수 매장 내부 인테리어 견적서.pdf', '발주처 제출용 견적서.pdf'].entries()) { await db.exec('delete from mail_index'); await out(`n${i}`, 7, { attachments: [name] }); assert.equal((await quote())?.kind, '견적서', name) }
  for (const name of ['내부 검토 견적서.pdf', '내부용 견적서.pdf', '발주 견적서.pdf']) { await db.exec('delete from mail_index'); await out('x', 7, { attachments: [name] }); assert.equal(await quote(), null, name) }
})

test('답: 같은 상대나 같은 대화 · 협력업체와 반송 메일은 답이 아님 · 고객 링크의 응답도 답', async () => {
  await out('m1', 8, { attachments: PDF })
  await got('shop', 3, { thread_id: 't9', from_addr: SHOP }); await got('bounce', 7.9, { from_addr: 'Mail Delivery <mailer-daemon@googlemail.com>' })
  assert.deepEqual([(await quote()).answered, (await list(ME, 'quote')).length], [false, 1])
  await got('new', 2, { thread_id: 't2' }); assert.deepEqual([(await quote()).answered, await list(ME, 'quote')], [true, []])
  await db.exec(`delete from mail_index where id='new'`); await got('cc', 2, { from_addr: `바다 <bada@solbit.example>` }); assert.equal((await quote()).answered, true)
  await db.exec(`delete from mail_index where id='cc'`); const e = await put('design.estimates', { id: randomUUID(), project_id: P })
  await put('estimate_shares', { estimate_id: e.id, responded_at: day(9) }); assert.equal((await quote()).answered, false)
  await put('estimate_shares', { estimate_id: e.id, responded_at: day(1) }); assert.deepEqual([(await quote()).answered, await list(ME, 'quote')], [true, []])
})

test('닷새 · 45일 · 다시 보내면 새로 셈 · 답한 뒤 우리가 마지막으로 쓰면 다시 기다림', async () => {
  await out('m1', 4.9, { attachments: PDF }); assert.deepEqual(await list(ME, 'quote'), [])
  await db.query(`update mail_index set sent_at=$1`, [day(5.1)]); assert.equal((await list(ME, 'quote')).length, 1)
  await db.query(`update mail_index set sent_at=$1`, [day(46)]); assert.deepEqual([await list(ME, 'quote'), (await quote()).mail_id], [[], 'm1']) // 화면에는 남음
  await db.query(`update mail_index set sent_at=$1`, [day(12)])
  await got('r1', 10); await out('again', 1, { subject: '확인 부탁드립니다', thread_id: 't2' })
  const x = await quote(); assert.deepEqual([x.mail_id, x.answered, new Date(x.last_at) - new Date(x.sent_at) > 10 * 86400_000], ['m1', false, true]); assert.deepEqual(await list(ME, 'quote'), [])
  await db.query(`update mail_index set sent_at=$1 where id='again'`, [day(6)]); assert.equal((await list(ME, 'quote')).length, 1)
  await out('m2', 0.1, { attachments: ['솔빛 견적서 2차.pdf'], thread_id: 't2' }); assert.deepEqual([(await quote()).mail_id, await list(ME, 'quote')], ['m2', []])
})

test('답을 기다리는 단계만: 진행 · NIC · 완료 · 보류 · 입찰 · 관리 폴더는 아님', async () => {
  await out('m1', 7, { attachments: PDF, project_ids: [P, BID, ADMINP] }); await put('project_bids', { project_id: BID })
  assert.deepEqual((await list(ME, 'quote')).map(r => r.ref), [P])
  assert.deepEqual([await quote(ME, BID), await quote(ME, ADMINP)], [null, null])
  for (const s of ['진행', 'NIC', '완료', '보류']) { await db.query('update projects set status=$2 where id=$1', [P, s]); assert.deepEqual([await quote(), await list(ME, 'quote')], [null, []], s) }
  for (const s of ['문의', '견적 제출']) { await db.query('update projects set status=$2 where id=$1', [P, s]); assert.equal((await list(ME, 'quote')).length, 1, s) }
})

test("'기다리기': 이레 뒤 다시 · 되돌리기 · 다시 미루기 · 남의 것은 못 넘김 · 메일은 그대로 영영", async () => {
  const skip = (u, on = true) => user(u, `select waiting_skip('quote',$1,$2)`, [P, on]), n = async () => (await list(ME, 'quote')).length
  await assert.rejects(skip(ME), /이미 처리했거나/)
  await out('m1', 20, { attachments: PDF })
  await assert.rejects(skip(MATE), /다른 담당자/); await assert.rejects(user(ME, `select waiting_skip('close','done')`), /넘길 수 없는/)
  await skip(ME); assert.equal(await n(), 0)
  await skip(MATE, false); assert.equal(await n(), 0)
  await skip(ME, false); assert.equal(await n(), 1)
  await skip(ME); await db.query(`update private.waiting_done set at=$1`, [day(7.1)]); assert.equal(await n(), 1)
  await skip(ME); assert.deepEqual([await n(), (await one('select count(*)::int c from private.waiting_done')).c], [0, 1])
  await got('in', 1); await user(ME, `select waiting_skip('mail','in')`); await db.query(`update private.waiting_done set at=$1`, [day(30)]); assert.deepEqual(await list(ME, 'mail'), [])
})

test('상태를 바꾸면 수주 · 실주가 저절로 · 다시 열면 비움 · 뒤집히면 따라 바뀜', async () => {
  const set = (s, u = ME) => user(u, 'update projects set status=$2 where id=$1', [P, s])
  await set('진행'); let r = await pj(); assert.deepEqual([r.deal_result, r.deal_reason, r.deal_by], ['수주', null, ME]); assert.ok(r.deal_at)
  await set('완료'); assert.equal((await pj()).deal_result, '수주')
  await set('제안 · 견적'); assert.deepEqual(await pj(), { status: '제안 · 견적', deal_result: null, deal_reason: null, deal_note: null, deal_at: null, deal_by: null })
  // 드라이브 폴더가 옮겨 가 서버가 바꾼 것 (사람 없음)
  await set('NIC', null); r = await pj(); assert.deepEqual([r.deal_result, r.deal_by], ['실주', null])
  await deal(ME, P, '실주', '가격'); await set('진행'); r = await pj(); assert.deepEqual([r.deal_result, r.deal_reason], ['수주', null])
  // 견적 없이 바로 바뀐 것은 비워 둠
  for (const s of ['NIC', '문의']) await db.query('update projects set status=$2 where id=$1', [NONE, s])
  assert.equal((await pj(NONE)).deal_result, null)
  await db.query(`update projects set status='보류' where id=$1`, [NONE]); await db.query(`update projects set status='NIC' where id=$1`, [NONE]); assert.equal((await pj(NONE)).deal_result, null)
})

test('이유 적기: 상태까지 · 이유 없이도 · 이유만 고치면 상태와 날짜 그대로 · 담당 없는 수주는 막힘', async () => {
  await out('m1', 7, { attachments: PDF })
  await deal(MATE, P, '실주', ' 가격 ', '  '); let r = await pj()
  assert.deepEqual([r.status, r.deal_result, r.deal_reason, r.deal_note, r.deal_by], ['NIC', '실주', '가격', null, MATE]); assert.deepEqual(await list(ME, 'quote'), [])
  const at = r.deal_at; await db.query(`update projects set status='보류' where id=$1`, [P])
  await deal(ME, P, '실주', '다른 업체', '다음 시즌에 다시'); r = await pj(); assert.deepEqual([r.status, r.deal_reason, r.deal_note, +r.deal_at], ['보류', '다른 업체', '다음 시즌에 다시', +at])
  // 되돌리기 = 앞 상태로 저장
  await db.query(`update projects set status='제안 · 견적' where id=$1`, [P]); assert.equal((await pj()).deal_result, null); assert.equal((await list(ME, 'quote')).length, 1)
  await deal(ME, P, '수주'); r = await pj(); assert.deepEqual([r.status, r.deal_result, r.deal_reason], ['진행', '수주', null])
  await db.query(`update projects set status='완료' where id=$1`, [P]); await deal(ME, P, '수주', '소개', '가'.repeat(600)); r = await pj(); assert.deepEqual([r.status, r.deal_reason, r.deal_note.length], ['완료', '소개', 500])
  await assert.rejects(deal(ME, NONE, '수주'), /담당자를 지정/); assert.deepEqual([(await pj(NONE)).status, (await pj(NONE)).deal_result], ['문의', null])
  for (const [a, m] of [[[P, '보류'], /수주나 실주/], [[P, null], /수주나 실주/], [[randomUUID(), '실주'], /없는 프로젝트/]]) await assert.rejects(deal(ME, ...a), m)
})

test('수정 창이 줄 전체를 옛 값으로 다시 보내도 결과를 못 덮음', async () => {
  await deal(ME, P, '실주', '가격', '다음에')
  await user(MATE, `update projects set name='솔빛 봄 팝업',status='NIC',deal_result=null,deal_reason=null,deal_note='바꿈',deal_at=null,deal_by=null where id=$1`, [P])
  const r = await pj(); assert.deepEqual([r.deal_result, r.deal_reason, r.deal_note, r.deal_by], ['실주', '가격', '다음에', ME])
  await user(MATE, `update projects set deal_result='수주' where id=$1`, [NONE]); assert.equal((await pj(NONE)).deal_result, null)
  // 저장 함수가 연 문은 그 저장에서만
  await db.exec('begin'); await db.query(`select set_config('test.uid',$1,true)`, [ME]); await db.query(`select project_deal_save($1,'실주','일정')`, [P]); await db.query(`update projects set deal_reason='덮기' where id=$1`, [P]); await db.exec('commit')
  assert.equal((await pj()).deal_reason, '일정')
})

test('마감: 완료는 한 줄로 묶음 · 종료일 지난 진행은 제 줄 · 담당 없으면 관리자 · 관리 폴더 제외 · 마감하면 사라짐', async () => {
  const close = async u => (await list(u, 'close')).map(r => [r.ref, r.title, r.project, r.link, r.n])
  await db.query(`update projects set status='완료',end_date=$2 where id=$1`, [P, kday(-3)]); await db.query(`update projects set status='완료' where id=$1`, [ADMINP])
  assert.deepEqual(await close(ME), [['done', '마감할 프로젝트', '솔빛 팝업', `/projects?id=${P}`, 1]]); assert.deepEqual(await close(BOSS), [])
  await db.query(`update projects set status='완료' where id=$1`, [BID]); assert.deepEqual(await close(ME), [['done', '마감할 프로젝트', null, '/projects?view=archive&open=1', 2]])
  await db.query(`update projects set status='진행',end_date=$2 where id=$1`, [BID, kday(-1)]); assert.deepEqual((await close(ME))[1], [BID, '종료일이 지났습니다', '입찰 건', `/projects?id=${BID}`, 1])
  await db.query('update projects set end_date=$2 where id=$1', [BID, kday(0)]); assert.equal((await close(ME)).length, 1)
  await db.query('update projects set owner_id=null where id=$1', [P]); assert.deepEqual([(await close(ME)).length, (await close(BOSS)).length, (await close(MATE)).length], [0, 1, 0])
  await put('notifications', { title: '마감 점검 · 솔빛 팝업', link: `/projects?id=${P}` }); await put('notifications', { title: '새 댓글', link: `/projects?id=${P}` })
  await db.query('update projects set closeout_at=now() where id=$1', [P]); assert.deepEqual(await close(BOSS), [])
  assert.deepEqual((await q('select title from notifications where read_at is null')).map(r => r.title), ['새 댓글'])
})

test('마감에 쓰는 사실 · 준공 사진이 있는 끝난 현장(관리자만 · 빼기와 되돌리기)', async () => {
  const f = (id, path, mime = 'image/jpeg', name = `${id}.jpg`) => put('drive_index', { id, project_id: P, name, mime_type: mime, parent_id: 'folder', path })
  for (const n of [1, 2, 3]) await f(`p${n}`, '05.준공사진'.normalize('NFD'))
  await f('ref', '05.준공사진/참고'); await f('site', '03.현장일보/01.현장사진', 'video/mp4'); await f('con', '01.협의자료/04.계약서', 'application/pdf', '솔빛 계약서.pdf')
  await put('drawing_pins', { project_id: P, status: '열림' }); await put('drawing_pins', { project_id: P, status: '해결' }); const room = await put('collab_rooms', { project_id: P, title: '발주처방' }); await put('collab_rooms', { project_id: P, title: '끝난 방', closed_at: day(1) })
  const facts = async () => (await user(ME, 'select project_closeout_facts($1) r', [P]))[0].r
  assert.deepEqual(await facts(), { photos: 3, site: 1, contract: true, pins: 1, rooms: [{ id: room.id, title: '발주처방' }] })
  await db.exec(`delete from drive_index where id='con'`); assert.equal((await facts()).contract, false)
  await put('project_docs', { project_id: P, kind: '계약서' }); assert.equal((await facts()).contract, true)
  const sites = async () => (await user(BOSS, 'select portfolio_done_sites() r'))[0].r
  assert.deepEqual(await sites(), [])
  await db.query(`update projects set status='완료',location='서울 성동구' where id=$1`, [P])
  assert.deepEqual((await sites()).map(s => [s.id, s.photos, s.folder, s.place]), [[P, 3, 'folder', '서울 성동구']])
  await user(BOSS, 'select portfolio_site_skip($1)', [P]); assert.deepEqual(await sites(), [])
  await user(BOSS, 'select portfolio_site_skip($1,false)', [P]); assert.equal((await sites()).length, 1)
})

test('사업계획서 열람 신청은 관리자에게만 기다리는 줄로 · 앞 함수의 글은 그대로 (20270102010000)', async () => {
  const next = (await read('20270102010000_plan_folder_lock.sql')).match(/create or replace function private\.waiting_rows[\s\S]*?\nend \$\$;/)[0], was = sql.match(/create or replace function private\.waiting_rows[\s\S]*?\nend \$\$;/)[0]
  assert.equal(next.replace(/    return query\n      select 'planask'[\s\S]*?'대기';\n/, ''), was)
  await db.exec('create table private.planbox_asks(id uuid primary key default gen_random_uuid(),user_id uuid,status text,at timestamptz default now())'); await db.exec(next)
  await db.exec(`insert into private.planbox_asks(user_id,status) values('${ME}','대기'),('${ME}','거절')`)
  const r = await list(BOSS, 'planask'); assert.ok(r.length === 1 && r[0].link === '/company?plan=asks' && r[0].who); assert.equal((await list(ME, 'planask')).length, 0)
})
