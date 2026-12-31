// 견적서 · 제안서 · 계약서 대표 확인 (20261231220000_doc_confirm) — 이름은 모두 지어낸 것 · 결재 표와 트리거는 실제 마이그레이션 그대로
import { before, after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [CEO, CFO, ME, MATE, SUB, BOT, OUT, P1, P2, C] = Array.from({ length: 10 }, () => randomUUID())
const CONFIRM = '20261231220000_doc_confirm.sql'
const read = (f, dir = 'migrations') => readFile(new URL(`../supabase/${dir}/${f}`, import.meta.url), 'utf8')
const all = async (sql, args) => (await db.query(sql, args)).rows
const one = async (sql, args) => (await all(sql, args))[0]
/** 마이그레이션에서 함수 하나만 */
const fn = async (f, name) => (await read(f)).match(new RegExp(`create or replace function (?:public|private)\\.${name}\\s*\\([\\s\\S]*?\\bas\\s+(\\$\\w*\\$)[\\s\\S]*?\\1;`))[0]
async function as(role, uid, sql, args = []) {
  await db.exec(`select set_config('test.uid','${uid ?? ''}',false),set_config('test.role','${role}',false);set role ${role}`)
  try { return await all(sql, args) } finally { await db.exec(`reset role;select set_config('test.uid','',false),set_config('test.role','',false)`) }
}
const user = (uid, sql, args) => as('authenticated', uid, sql, args)
const server = (sql, args) => as('service_role', null, sql, args)
const url = id => `https://drive.google.com/file/d/${id}/view`
const AT = '2026-12-30T05:00:00.123Z'
const file = (id, { name = '솔빛 견적서.pdf', size = 100, at = AT, p = P1 } = {}) => db.query('insert into drive_index(id,project_id,name,size,modified_at) values($1,$2,$3,$4,$5) on conflict(id) do update set project_id=excluded.project_id,name=excluded.name,size=excluded.size,modified_at=excluded.modified_at', [id, p, name, size, at])
/** 차수 한 줄 (화면에서 올린 것) */
const put = async (id, more = {}, idx = {}) => {
  if (idx) await file(id, idx)
  const r = { project_id: P1, kind: '견적서', title: '솔빛 견적서', version: '1', doc_date: '2026-12-20', url: url(id), drive_id: id, file_name: '솔빛 견적서.pdf', source: '올림', created_by: ME, ...more }
  return (await one(`insert into project_documents(${Object.keys(r)}) values(${Object.keys(r).map((_, i) => `$${i + 1}`)}) returning id`, Object.values(r))).id
}
const outside = r => put(r.drive_id, { source: null, created_by: null, ...r }, null)
const ask = async (doc, { by = ME, due = null, note = null, label = null } = {}) => (await user(by, 'select doc_confirm_request($1,$2,$3,$4) id', [doc, due, note, label]))[0].id
const look = async (id, by = CEO) => JSON.parse(JSON.stringify((await user(by, 'select doc_confirm_look($1) v', [id]))[0].v))
/** 금액을 안 주면 지금 금액 그대로 (화면이 본 금액) */
const nowAmount = async id => (await one('select coalesce(d.amount_supply,d.amount_read)::text n from approvals a join project_documents d on d.id=a.target_id where a.id=$1', [id]))?.n ?? null
const decide = async (id, ok, { by = CEO, say = null, drive, mark, amount } = {}) => user(by, 'select doc_confirm_decide($1,$2,$3,$4,$5,$6)', [id, ok, say, drive, mark, amount === undefined ? await nowAmount(id) : amount])
/** 화면처럼: 읽고, 읽은 그대로 돌려보냄 */
const approve = async (id, by = CEO) => { const v = await look(id, by); return decide(id, true, { by, drive: v.doc.drive_id, mark: v.mark }) }
const doc = id => one('select status,confirmed_by "by",confirmed_at is not null "at",confirmed_mark mark,drive_id drv,amount_supply::int amount,title from project_documents where id=$1', [id])
const ap = id => one('select status,title,decision_comment say,decided_by "by",approver_id who,payload p,amount from approvals where id=$1', [id])
const notes = () => all('select user_id u,title,body,link from notifications order by id')
const count = async (t, w = 'true') => (await one(`select count(*)::int n from ${t} where ${w}`)).n
const later = h => new Date(Math.floor(Date.now() / 60000) * 60000 + h * 3600e3).toISOString()
const kst = iso => { const d = new Date(Date.parse(iso) + 9 * 3600e3).toISOString(); return `${d.slice(5, 7)}.${d.slice(8, 10)} ${d.slice(11, 16)}` }
const no = (p, re, code) => assert.rejects(p, e => { assert.match(e.message, re); if (code) assert.equal(e.code, code); return true })

before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema private;create schema cron;
  create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb,raw_app_meta_data jsonb,created_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  create function auth.role() returns text language sql stable as $$select current_setting('test.role',true)$$;
  grant usage on schema public,auth to anon,authenticated,service_role;
  alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
  create table cron.job(name text primary key,at text,command text);
  create function cron.schedule(text,text,text) returns void language sql as $$insert into cron.job values($1,$2,$3) on conflict(name) do update set at=excluded.at,command=excluded.command$$;`)
  for (const f of ['0001_init.sql', '0002_minihompy.sql', '0003_finance_admin.sql', '0004_workspace_agents.sql']) await db.exec(await read(f))
  await db.exec(`alter table tasks add origin_ref text;alter table tasks add phase text;alter table tasks add if not exists start_date date;alter table tasks add origin text;alter table chat_rooms add members uuid[];alter table chat_rooms add if not exists is_archived boolean default false;alter table chat_messages add if not exists attachment jsonb;alter table projects add if not exists division text;alter table projects add if not exists code text;
  alter table notifications add if not exists read_by_system boolean not null default false;alter table notifications drop constraint notifications_kind_check;
  create table approval_activity(id bigint generated always as identity primary key,approval_id uuid not null references approvals(id) on delete cascade,user_id uuid,kind text,body text,ref_id uuid,created_at timestamptz default now());
  create table approval_followups(id uuid primary key default gen_random_uuid(),approval_id uuid unique references approvals(id) on delete cascade,target text,agent_code text,agent_profile uuid,source text,status text default '대기',note text,instruction_id uuid,started_at timestamptz);
  create table api_agents(code text primary key);insert into api_agents values('AD');create table agent_instructions(id uuid primary key default gen_random_uuid(),agent_id uuid,instruction text,created_by uuid);
  create function private.approval_followup_post(p_id uuid)returns void language sql as 'select null::void';
  create table work_plans(user_id uuid,day date,kind text,place text,reason text,task_id uuid,unique(user_id,day));
  create table drive_index(id text primary key,project_id uuid,name text not null,mime_type text,path text,url text,size bigint,modified_at timestamptz,synced_at timestamptz default now(),first_seen_at timestamptz default now());
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  for (const [f, ...names] of [['0040_approval_reject_after.sql', 'approvals_guard'], ['20261202090000_notification_exact_links.sql', 'approvals_notify'], ['0054_approval_kinds_split.sql', 'approval_kind_of', 'approvals_classify'],
    ['0056_approval_activity.sql', 'approval_log'], ['0059_project_rooms_cards_levels.sql', 'post_card', 'task_card', 'approval_card'], ['0086_approval_title_first.sql', 'approval_clean_title'], ['0075_task_double_submit_guard.sql', 'task_double_submit_guard'],
    ['0024_attendance_rules.sql', 'task_field_plans'], ['20261217100000_approval_followups.sql', 'approval_agent_code', 'approval_followup_note', 'approval_followup_dispatch']])
    for (const n of names) await db.exec(await fn(f, n))
  // 운영의 지금 트리거 (2026-12-31 확인)
  await db.exec(`create trigger approvals_0_classify before insert on approvals for each row execute function private.approvals_classify();
  create trigger approvals_clean_title before insert or update of title on approvals for each row execute function private.approval_clean_title();
  create trigger approvals_card after insert on approvals for each row execute function private.approval_card();
  create trigger approvals_log after insert or update on approvals for each row execute function private.approval_log();
  create trigger approvals_zz_followup after update of status on approvals for each row execute function private.approval_followup_dispatch();
  create trigger task_double_submit_guard before insert on tasks for each row execute function private.task_double_submit_guard();
  create trigger tasks_card after insert on tasks for each row when (new.project_id is not null and coalesce(new.origin_ref,'') not like 'studio:%') execute function private.task_card();
  create trigger tasks_field_plans after insert or update of start_date,due_date,assignee_id,title,phase,status on tasks for each row execute function private.task_field_plans();
  alter table approvals drop constraint approvals_kind_check;alter table approvals add constraint approvals_kind_check check(kind in('업무 보고','일일 보고','지출','기타','제안')) not valid;`)
  await db.exec(await read('20261202141900_project_documents_estimates_contracts.sql', 'migrations-prod-only'))
  await db.exec(await read('20261220130000_project_documents_guard.sql'))
  await db.exec(await read('20261231100000_project_documents_auto.sql'))
  await db.exec('grant all on project_documents,drive_index to authenticated,service_role;grant all on all tables in schema public to service_role')
  // 고치는 함수의 바탕이 운영에서 확인한 정의와 같은지 (마이그레이션 머리말의 md5)
  const sql = await read(CONFIRM)
  for (const [n, md5] of [...sql.slice(0, 2000).matchAll(/(\w+) ([0-9a-f]{32})/g)].map(m => [m[1], m[2]])) {
    const src = (await one('select prosrc s from pg_proc where proname=$1', [n])).s
    assert.equal(createHash('md5').update(n === 'approvals_guard' ? src.replace(/\n[ \t]*--[^\n]*/g, '') : src).digest('hex'), md5, n)
  }
  await db.exec(sql)
  await db.exec(sql) // 두 번 적용해도 같아야 함
  for (const [id, name, role, agent, active] of [[CEO, '가온', 'admin', false, true], [CFO, '다온', 'member', false, true], [ME, '나래', 'member', false, true], [MATE, '라온', 'member', false, true], [SUB, '마루', 'member', false, true], [BOT, '봇', 'admin', true, true], [OUT, '바다', 'member', false, false]]) {
    await db.query('insert into auth.users(id,email) values($1,$2)', [id, `${name}@example.com`])
    await db.query('insert into profiles(id,name,role,is_agent,active) values($1,$2,$3,$4,$5) on conflict(id) do update set name=excluded.name,role=excluded.role,is_agent=excluded.is_agent,active=excluded.active', [id, name, role, agent, active])
  }
  await db.exec(`insert into clients(id,name) values('${C}','솔빛상사');insert into projects(id,name,code,client_id,division) values('${P1}','솔빛 팝업','AR2612-91','${C}','아트리어'),('${P2}','다른 일','AR2612-92',null,'아트리어');
  delete from chat_rooms;insert into chat_rooms(name,project_id) values('솔빛 팝업','${P1}');`)
})
after(() => db.close())
beforeEach(() => db.exec('reset role;delete from approvals;delete from tasks;delete from project_documents;delete from drive_index;delete from notifications;delete from chat_messages;delete from work_plans;delete from approval_routes;delete from payments;delete from agent_instructions'))

test('올리기: 결재 한 건 · 알림 한 통(마감만, 금액 없음) · 같은 파일은 새로 만들지 않고 올린 사람과 관리자만 고침', async () => {
  const d = await put('drive-ask-01', { amount_read: 45000000, amount_supply: 40000000 }), due = later(72)
  const id = await ask(d, { due, note: ' 3쪽을 봐 주세요 ', label: '2차<b>' })
  const a = await ap(id)
  assert.deepEqual([a.status, a.title, a.amount, a.who], ['대기', '견적서 2차b · 솔빛 견적서', null, null])
  const { mark, ...p } = a.p
  assert.deepEqual(p, { document_id: d, project_id: P1, doc_kind: '견적서', title: '솔빛 견적서', nth_label: '2차b', version: '1', file_name: '솔빛 견적서.pdf', url: url('drive-ask-01'), drive_id: 'drive-ask-01', due: due.replace('.000Z', 'Z'), note: '3쪽을 봐 주세요', prev: null, reminded: [] })
  assert.equal(Date.parse(mark), Date.parse(AT))
  assert.deepEqual(await notes(), [{ u: CEO, title: '견적서 2차b · 솔빛 견적서 확인 요청', body: `나래 요청 · 마감 ${kst(due)}`, link: `/approvals?id=${id}` }])
  assert.deepEqual((await all("select content, attachment->'card'->>'kind' k from chat_messages")), [{ content: '결재를 올렸어요 · 제출 자료', k: 'approval' }])
  assert.ok(!JSON.stringify([await notes(), await all('select * from chat_messages'), a]).match(/45000000|40000000|45,000/))
  // 다시 누름
  assert.equal(await ask(d, { due: later(96), note: '바꿈' }), id)
  assert.equal(await ask(d, { by: MATE, due: later(5), note: '남이 바꿈' }), id)
  assert.deepEqual([(await ap(id)).p.note, Date.parse((await ap(id)).p.due)], ['바꿈', Date.parse(later(96))])
  assert.equal(await ask(d, { by: CEO, note: '대표가' }), id)
  assert.deepEqual([(await ap(id)).p.note, (await ap(id)).p.due], ['대표가', null])
  assert.deepEqual([await count('approvals'), await count('notifications')], [1, 1])
  await no(ask(d, { due: later(-1) }), /이미 지난 시각/)
})

test('올리는 사람: 팀원과 서버만 · AI · 나간 사람 · 로그인 없음은 거절 · 폐기와 확정은 못 올림', async () => {
  const d = await put('drive-who-01')
  await no(ask(d, { by: BOT }), /팀원만/, '42501'); await no(ask(d, { by: OUT }), /팀원만/, '42501'); await no(ask(d, { by: null }), /팀원만/, '42501')
  await no(as('anon', null, 'select doc_confirm_request($1)', [d]), /permission denied/)
  await no(as('anon', null, 'select doc_confirm_look($1)', [d]), /permission denied/)
  await no(as('anon', null, 'select doc_confirm_decide($1,true)', [d]), /permission denied/)
  const id = (await server('select doc_confirm_request($1) id', [d]))[0].id
  assert.equal((await ap(id)).status, '대기'); assert.equal((await notes())[0].body, '누군가 요청')
  await no(ask(randomUUID()), /자료를 찾지 못했습니다/)
  for (const s of ['폐기', '확정']) await no(ask(await put(`drive-st-${s === '폐기' ? 1 : 2}00`, { status: s, title: `${s} 견적서` })), s === '폐기' ? /폐기한 자료/ : /이미 확정/)
  await no(ask(await put('drive-url-01', { url: url('drive-other-1'), title: '다른 주소' })), /자료 주소가 파일과 맞지 않습니다/)
})

test('새 차수를 올리면 앞 차수의 대기 요청은 거둠 (다른 문서 · 다른 종류는 그대로) · 같은 줄의 파일이 바뀌어도 새 요청', async () => {
  const a = await put('drive-ver-01'), b = await put('drive-ver-02', { version: '2', doc_date: '2026-12-22' }), x = await put('drive-ver-03', { title: '솔빛 가구 견적서' }), y = await put('drive-ver-04', { kind: '제안서', title: '솔빛 제안서' })
  const [ia, ix, iy] = [await ask(a), await ask(x), await ask(y)]
  assert.equal((await look(ia)).newer, true)
  const ib = await ask(b, { by: MATE })
  assert.deepEqual([(await ap(ia)).status, (await ap(ia)).say, (await ap(ib)).status, (await ap(ix)).status, (await ap(iy)).status], ['취소', '새 차수로 다시 올림', '대기', '대기', '대기'])
  assert.equal(await count('notifications'), 4, '거둔 것은 알리지 않음')
  await file('drive-ver-05')
  await user(ME, 'update project_documents set drive_id=$1,url=$2 where id=$3', ['drive-ver-05', url('drive-ver-05'), b])
  assert.equal((await look(ib)).changed_since_request, true)
  const again = await ask(b)
  assert.notEqual(again, ib); assert.equal((await ap(ib)).status, '취소'); assert.equal((await look(again)).changed_since_request, false)
  // 이름을 고쳐 한 문서로 합쳐도 지금 묶음으로 봄
  await user(ME, 'select project_document_rename($1,$2)', [[x], '솔빛 견적서'])
  await ask(x)
  assert.deepEqual([(await ap(again)).status, (await ap(iy)).status], ['취소', '대기'])
})

test('확인: 본 그 파일일 때만 확정 · 알림 한 통 · 누가 언제 어느 파일인지 남음', async () => {
  const d = await put('drive-ok-01'), id = await ask(d)
  const v = await look(id)
  assert.equal(v.doc.id, d); assert.equal(v.approval.can_decide, true); assert.equal(v.project.code, 'AR2612-91'); assert.equal(Date.parse(v.mark), Date.parse(AT))
  await no(decide(id, true, {}), /파일이 바뀌었습니다/, 'P0001')
  await no(decide(id, true, { drive: 'drive-ok-02', mark: v.mark }), /파일이 바뀌었습니다/)
  await no(decide(id, true, { drive: 'drive-ok-01', mark: '2026-12-30T05:00:00.124Z' }), /파일이 바뀌었습니다/)
  await file('drive-ok-01', { at: '2026-12-30T06:00:00.000Z' })
  await no(decide(id, true, { drive: v.doc.drive_id, mark: v.mark }), /파일이 바뀌었습니다/)
  assert.equal((await look(id)).changed_since_request, true)
  assert.deepEqual([(await doc(d)).status, (await ap(id)).status], ['초안', '대기'])
  await db.exec('delete from notifications')
  await approve(id)
  const r = await doc(d), a = await ap(id)
  assert.deepEqual([r.status, r.by, r.at, +r.mark], ['확정', CEO, true, Date.parse('2026-12-30T06:00:00Z')])
  assert.deepEqual([a.status, a.by], ['승인', CEO])
  assert.deepEqual(await notes(), [{ u: ME, title: '견적서 · 솔빛 견적서 확인됨', body: '가온님이 확인했어요', link: `/approvals?view=mine&id=${id}` }])
  assert.deepEqual([await count('approval_followups'), await count('payments'), await count('tasks')], [0, 0, 0])
  await no(approve(id), /이미 처리된 요청/); await no(ask(d), /이미 확정/)
  assert.deepEqual((await all('select kind from approval_activity where approval_id=$1 order by id', [id])).map(x => x.kind), ['요청', '승인'])
})

test('고친 때는 화면을 오가며 백만분의 1초가 잘려도 같은 파일 · 드라이브 목록에 없는 파일은 비운 채로', async () => {
  const d = await put('drive-us-01', {}, { at: '2026-12-30 05:00:00.123456+00' }), id = await ask(d)
  const v = await look(id)
  assert.match(v.mark, /\.123456/, '글자 그대로 돌아옴')
  assert.equal(v.changed_since_request, false)
  await decide(id, true, { drive: 'drive-us-01', mark: new Date(v.mark).toISOString() })
  assert.equal((await doc(d)).status, '확정')
  const e = await put('drive-us-02', { title: '목록에 없음' }, null), ie = await ask(e), w = await look(ie)
  assert.deepEqual([w.mark, w.changed_since_request], [null, false])
  await no(decide(ie, true, { drive: 'drive-us-02', mark: AT }), /파일이 바뀌었습니다/)
  await decide(ie, true, { drive: 'drive-us-02', mark: null })
  assert.deepEqual([(await doc(e)).status, (await doc(e)).mark], ['확정', null])
})

test('확인하는 사람: 관리자와 정한 담당만 · 자기 것은 관리자만 · AI 관리자와 서버는 못 함', async () => {
  const d = await put('drive-au-01'), id = await ask(d)
  for (const by of [ME, MATE, BOT, OUT, null]) await no(decide(id, true, { by, drive: 'drive-au-01', mark: AT }), /관리자나 확인 담당만/, '42501')
  await no(server('select doc_confirm_decide($1,true,null,$2,$3)', [id, 'drive-au-01', AT]), /관리자나 확인 담당만|permission denied/)
  await user(CEO, "insert into approval_routes(kind,approver_id) values('제출 자료',$1)", [SUB])
  await db.exec('delete from notifications')
  const e = await put('drive-au-02', { title: '둘째 견적서' }), ie = await ask(e)
  assert.equal((await ap(ie)).who, SUB); assert.deepEqual((await notes()).map(n => n.u), [SUB])
  assert.equal((await look(ie, SUB)).approval.can_decide, true); assert.equal((await look(ie, MATE)).approval.can_decide, false)
  await approve(ie, SUB)
  assert.equal((await doc(e)).by, SUB)
  // 담당이 스스로 올리면 관리자에게 · 스스로는 못 함
  const f = await put('drive-au-03', { title: '셋째 견적서' }), mine = await ask(f, { by: SUB })
  assert.equal((await ap(mine)).who, null)
  await db.query("select set_config('app.doc_confirm','on',false)"); await db.query('update approvals set approver_id=$1 where id=$2', [SUB, mine]); await db.query("select set_config('app.doc_confirm','',false)")
  await no(approve(mine, SUB), /본인이 올린 요청/)
  await approve(mine)
  // 관리자가 스스로 올린 것 · 담당이 AI 이거나 나간 사람이면 관리자에게
  for (const who of [BOT, OUT]) {
    await db.query("update approval_routes set approver_id=$1 where kind='제출 자료'", [who])
    const x = await ask(await put(`drive-au-1${who === BOT ? 0 : 1}`, { title: `${who} 견적서` }), { by: CEO })
    assert.equal((await ap(x)).who, null); await approve(x)
  }
})

test('돌아가는 길 막음: 직접 넣기 · 직접 승인 · 내용 바꾸기 · 종류 바꾸기 — 팀원 · 담당 · 관리자 · 서버 모두', async () => {
  const d = await put('drive-by-01')
  await user(CEO, "insert into approval_routes(kind,approver_id) values('제출 자료',$1)", [SUB])
  const id = await ask(d)
  const ins = "insert into approvals(kind,title,target_id,requested_by) values('제출 자료','몰래',$1,$2)"
  for (const by of [ME, CEO, BOT]) await no(user(by, ins, [d, by]), /대표 확인 받기/, '42501')
  await no(server(ins, [d, ME]), /대표 확인 받기/)
  await no(server("insert into approvals(kind,title,target_id,requested_by,status,decided_by) values('제출 자료','몰래',$1,$2,'승인',$3)", [d, ME, CEO]), /대표 확인 받기/)
  for (const s of ['승인', '반려']) {
    for (const by of [SUB, CEO, BOT]) await no(user(by, 'update approvals set status=$1,decision_comment=$2 where id=$3', [s, '음', id]), /파일을 열어 보고 확인해 주세요/, '42501')
    await no(server('update approvals set status=$1,decided_by=$2 where id=$3', [s, CEO, id]), /파일을 열어 보고/)
  }
  for (const set of ["payload='{}'", `target_id='${randomUUID()}'`, `approver_id='${ME}'`, "title='바꿈'", 'amount=5', "content='x'"]) {
    await no(user(ME, `update approvals set ${set} where id=$1`, [id]), /바꿀 수 없습니다/); await no(server(`update approvals set ${set} where id=$1`, [id]), /바꿀 수 없습니다/)
  }
  await no(server('update approvals set requested_by=$1 where id=$2', [MATE, id]), /바꿀 수 없습니다/)
  await no(user(ME, "update approvals set kind='기타' where id=$1", [id]), /종류는 바꿀 수 없습니다/); await no(server("update approvals set kind='기타' where id=$1", [id]), /종류는/)
  const other = (await user(ME, "insert into approvals(kind,title,requested_by) values('업무 보고','보고',$1) returning id", [ME]))[0].id
  await no(user(ME, "update approvals set kind='제출 자료',target_id=$1 where id=$2", [d, other]), /종류는/); await no(server("update approvals set kind='제출 자료' where id=$1", [other]), /종류는/)
  assert.deepEqual([(await ap(id)).status, (await doc(d)).status, (await doc(d)).by], ['대기', '초안', null])
  // 취소는 올린 사람 그대로 · 되살리기는 안 됨
  await no(user(CEO, "update approvals set status='취소' where id=$1", [id]), /요청자만/)
  assert.equal((await user(MATE, "update approvals set status='취소' where id=$1 returning id", [id])).length, 0)
  await user(ME, "update approvals set status='취소' where id=$1", [id])
  await no(server("update approvals set status='대기' where id=$1", [id]), /파일을 열어 보고/)
  const next = await ask(d); assert.notEqual(next, id)
  // 도장만 찍힌 채 남은 표시가 없음
  assert.equal((await one("select concat(current_setting('app.doc_confirm',true),current_setting('app.doc_keep',true),current_setting('app.task_quiet',true)) v")).v, '')
})

test('고칠 것: 의견 필수 · 할 일 하나 · 알림 한 통 · 카드와 근무 계획 없음 · 다시 올리면 할 일이 끝나고 지난 의견이 보임', async () => {
  const d = await put('drive-no-01', { title: '솔빛 현장 설치 견적서' }), due = later(50), id = await ask(d, { due, label: '1차' })
  await no(decide(id, false), /고칠 것을 적어 주세요/); await no(decide(id, false, { say: ' ' }), /고칠 것을/); await no(decide(id, false, { say: '가'.repeat(1001) }), /1,000자/); await no(decide(id, null), /고칠 것을/)
  await db.exec('delete from notifications;delete from chat_messages')
  await decide(id, false, { say: '2쪽 합계가 다릅니다' })
  assert.deepEqual([(await ap(id)).status, (await ap(id)).say, (await doc(d)).status], ['반려', '2쪽 합계가 다릅니다', '초안'])
  assert.deepEqual(await notes(), [{ u: ME, title: '견적서 1차 · 솔빛 현장 설치 견적서 고칠 것 있음', body: '2쪽 합계가 다릅니다', link: `/approvals?view=mine&id=${id}` }])
  const day = new Date(Date.parse(due) + 9 * 3600e3).toISOString().slice(0, 10)
  assert.deepEqual(await all('select title,memo,assignee_id who,created_by "by",project_id p,due_date::text due,status,origin_ref ref from tasks'), [{ title: '[고칠 것] 견적서 1차 · 솔빛 현장 설치 견적서', memo: '2쪽 합계가 다릅니다', who: ME, by: CEO, p: P1, due: day, status: '할 일', ref: `docfix:${id}` }])
  assert.deepEqual([await count('chat_messages'), await count('work_plans')], [0, 0])
  await db.query("update tasks set due_date=due_date+1"); assert.equal(await count('work_plans'), 0)
  await no(decide(id, false, { say: '또' }), /이미 처리된/); await no(approve(id), /이미 처리된/)
  // 고친 차수
  const e = await put('drive-no-02', { title: '솔빛 현장 설치 견적서', version: '2', doc_date: '2026-12-24', amount_supply: 9 }), ie = await ask(e, { label: '2차' })
  assert.equal((await one('select status from tasks')).status, '완료')
  assert.deepEqual((await ap(ie)).p.prev, { document_id: d, comment: '2쪽 합계가 다릅니다' })
  const v = await look(ie)
  assert.equal(v.last_comment, '2쪽 합계가 다릅니다'); assert.equal(v.newer, false)
  assert.deepEqual(v.prev.map(p => [p.id, p.version, Object.keys(p).sort().join()]), [[d, '1', 'amount_read,amount_supply,doc_date,id,note,status,url,version']])
  // 다른 할 일의 배정 알림 · 카드 · 근무 계획은 그대로
  await db.exec('delete from notifications')
  await user(CEO, `insert into tasks(project_id,title,assignee_id,due_date) values('${P1}','현장 정리','${ME}',current_date+1),('${P1}','서류 정리','${ME}',null)`)
  assert.deepEqual((await notes()).map(n => n.title).sort(), ['새 할 일 배정 · 서류 정리', '새 할 일 배정 · 현장 정리'])
  assert.equal(await count('chat_messages', "attachment->'card'->>'kind'='task'"), 2)
  const wd = new Date(Date.now() + 864e5).getUTCDay()
  assert.equal(await count('work_plans'), wd === 0 || wd === 6 ? 0 : 1)
})

test('확정 풀기: 승인한 뒤 고칠 것 → 협의중 · 같은 파일로 다시 요청 · 뒤의 요청이 있으면 옛 승인은 못 건드림 · 같은 제목 30초 안도 의견은 저장', async () => {
  const d = await put('drive-un-01'), id = await ask(d)
  await approve(id)
  for (const by of [ME, MATE]) await no(decide(id, false, { by, say: '음' }), /관리자나 확인 담당만/)
  await decide(id, false, { say: '다시 봅시다' })
  assert.deepEqual(await doc(d).then(r => [r.status, r.by, r.at, r.mark]), ['협의중', null, false, null])
  assert.equal((await ap(id)).status, '반려')
  const two = await ask(d); await approve(two)
  const three = await one("select title from tasks where status='완료'"); assert.ok(three)
  await db.query("update project_documents set status='협의중' where id=$1", [d])
  const four = await ask(d)
  await no(decide(two, false, { say: '옛것' }), /뒤에 다시 올린 요청/)
  await decide(four, false, { say: '30초 안에 같은 제목' })
  assert.deepEqual([(await ap(four)).status, (await ap(two)).status], ['반려', '승인'])
})

test('차수 표 막음: 팀원 · AI · 서버는 확정으로 못 바꿈 · 확정된 줄의 파일 · 상태 · 금액은 관리자만 · 대기 중이면 관리자도 확인 화면으로', async () => {
  const d = await put('drive-gd-01'), set = (by, s, ...a) => user(by, `update project_documents set ${s} where id=$1`, [d, ...a])
  for (const by of [ME, BOT]) await no(set(by, "status='확정'"), /대표 확인을 받아야/, '42501')
  await no(server("update project_documents set status='확정' where id=$1", [d]), /대표 확인을 받아야/)
  await set(ME, `status='제출',confirmed_by='${CEO}',confirmed_at=now(),confirmed_mark=now()`)
  assert.deepEqual(await doc(d).then(r => [r.status, r.by, r.at, r.mark]), ['제출', null, false, null], '확정 표시를 직접 못 적음')
  const id = await ask(d)
  await no(set(CEO, "status='확정'"), /확인 요청이 올라와 있습니다/, 'P0001')
  await user(ME, "update approvals set status='취소' where id=$1", [id])
  await set(CEO, "status='확정'")
  assert.deepEqual(await doc(d).then(r => [r.status, r.by, r.at, +r.mark]), ['확정', CEO, true, Date.parse(AT)])
  for (const s of ["status='초안'", "status='폐기'", "drive_id='drive-gd-02'", `url='${url('drive-gd-02')}'`, "kind='계약서'"]) await no(set(ME, s), /확정된 자료는 관리자만/, '42501')
  await set(ME, "amount_supply=100,title='솔빛 큰 견적서',is_latest=true"); await no(set(ME, 'amount_supply=200'), /관리자만/); await no(set(ME, 'amount_supply=null'), /관리자만/)
  await set(ME, 'confirmed_by=null,confirmed_at=null'); assert.equal((await doc(d)).by, CEO)
  await set(CEO, 'amount_supply=200'); assert.deepEqual(await doc(d).then(r => [r.status, r.amount]), ['확정', 200])
  await set(CEO, 'drive_id=$2,url=$3', 'drive-gd-02', url('drive-gd-02'))
  assert.deepEqual(await doc(d).then(r => [r.status, r.by, r.at, r.mark]), ['초안', null, false, null], '파일이 달라지면 풀림')
  await set(CEO, "status='확정'"); await set(CEO, `url='${url('drive-gd-09')}'`); assert.equal((await doc(d)).status, '초안', '주소만 바꿔도')
  await no(set(CEO, "status='확정'"), /주소가 파일과 맞지 않습니다/); await set(CEO, `url='${url('drive-gd-02')}'`)
  await set(CEO, "status='확정'"); await set(CEO, "status='협의중'"); assert.equal((await doc(d)).at, false)
  // 넣을 때: 사람은 초안으로 · 바깥 자동화는 그대로(누가는 비움)
  const row = by => user(by, `insert into project_documents(project_id,kind,title,url,drive_id,status,source,confirmed_by,confirmed_at) values('${P1}','계약서',$1,$2,$3,'확정','올림','${CEO}',now()) returning id`, [`${by} 계약서`, url(`drive-in-${by === ME ? 1 : by === BOT ? 2 : 3}00`), `drive-in-${by === ME ? 1 : by === BOT ? 2 : 3}00`]).then(r => doc(r[0].id))
  assert.deepEqual(await Promise.resolve(row(ME)).then(r => [r.status, r.by, r.at]), ['초안', null, false]); assert.equal((await row(BOT)).status, '초안')
  assert.deepEqual(await row(CEO).then(r => [r.status, r.by, r.at]), ['확정', CEO, true])
  const o = await outside({ drive_id: 'drive-in-900', kind: '계약서', title: '가온 계약서', status: '확정' })
  assert.deepEqual(await doc(o).then(r => [r.status, r.by, r.at]), ['확정', null, false])
})

test('바깥 자동화의 줄이 들어올 때: 같은 파일이면 id · 확정 · 요청을 이어받고, 다른 파일이면 확정 줄은 남고 물려받지 않음', async () => {
  const d = await put('drive-re-01', { version: '20261220', amount_supply: 500 }), id = await ask(d); await approve(id)
  const same = await outside({ drive_id: 'drive-re-01', title: '솔빛 매대 견적서', version: '20261220', amount_supply: 777, status: '초안' })
  assert.equal(same, d)
  assert.deepEqual(await doc(d).then(r => [r.status, r.by, r.at, +r.mark, r.amount, r.title]), ['확정', CEO, true, Date.parse(AT), 500, '솔빛 매대 견적서'])
  assert.deepEqual([await count('project_documents'), (await look(id)).doc.id], [1, d])
  const g = await put('drive-re-05', { title: '풀린 견적서', file_name: '풀린 견적서.pdf' }), ig = await ask(g); await approve(ig); await decide(ig, false, { say: '다시' })
  assert.equal(await outside({ drive_id: 'drive-re-05', title: '풀린 견적서', file_name: '풀린 견적서.pdf' }), g, '풀린 뒤에도 지난 의견이 끊기지 않게')
  assert.equal((await look(await ask(g))).last_comment, '다시')
  // 팀원이 같은 방법으로 금액 · 주소를 바꾸지 못함
  await db.exec('delete from approvals;delete from project_documents')
  const x = await put('drive-re-02', { amount_supply: 500 }), ix = await ask(x)
  const sneak = (kind, u = url('drive-re-99')) => user(ME, `insert into project_documents(project_id,kind,title,url,drive_id,status,amount_supply) values('${P1}',$1,'솔빛 견적서',$2,'drive-re-02','확정',9) returning id`, [kind, u])
  assert.equal((await sneak('견적서'))[0].id, x)
  assert.deepEqual(await doc(x).then(r => [r.status, r.amount]), ['초안', 500]); assert.equal((await ap(ix)).status, '대기'); assert.equal((await look(ix)).doc.url, url('drive-re-02'))
  await approve(ix); await sneak('계약서')
  assert.deepEqual((await all("select kind,status from project_documents order by kind")), [{ kind: '견적서', status: '확정' }, { kind: '계약서', status: '초안' }], '종류가 다르면 확정 줄은 그대로')
  // 다른 파일(다른 형식)
  await db.exec('delete from approvals;delete from project_documents')
  for (const state of ['확정', '대기']) {
    const a = await put(`drive-re-1${state === '확정' ? 1 : 2}0`, { title: `${state} 견적서`, file_name: `${state} 견적서.xlsx`, version: '3' }), ia = await ask(a); if (state === '확정') await approve(ia)
    const b = await outside({ drive_id: `drive-re-2${state === '확정' ? 1 : 2}0`, title: `${state} 견적서`, file_name: `${state} 견적서.pdf`, version: '3' })
    assert.notEqual(a, b); assert.deepEqual([(await doc(a)).status, (await doc(b)).status, (await ap(ia)).status], [state === '확정' ? '확정' : '초안', '초안', state === '확정' ? '승인' : '대기'])
  }
})

test('PDF 로 바꿔 넣기: 확정했거나 확인을 기다리는 줄의 파일은 그대로', async () => {
  const add = (name, id) => user(ME, 'select project_document_add($1) id', [{ project_id: P1, kind: '견적서', title: '솔빛 견적서', version: '20261221', doc_date: '2026-12-21', url: url(id), drive_id: id, file_name: name, source: '올림' }]).then(r => r[0].id)
  const d = await add('솔빛 견적서_20261221.xlsx', 'drive-px-01'); await file('drive-px-01')
  const id = await ask(d)
  assert.equal(await add('솔빛 견적서_20261221.pdf', 'drive-px-02'), d); assert.equal((await doc(d)).drv, 'drive-px-01')
  await approve(id)
  assert.equal(await add('솔빛 견적서_20261221.pdf', 'drive-px-02'), d); assert.deepEqual(await doc(d).then(r => [r.drv, r.status]), ['drive-px-01', '확정'])
  await decide(id, false, { say: '파일을 바꿔 주세요' })
  await add('솔빛 견적서_20261221.pdf', 'drive-px-02'); assert.equal((await doc(d)).drv, 'drive-px-02', '풀린 뒤에는 PDF 로')
  // 다른 프로젝트로 옮긴 파일의 확정 줄도 옮겨짐
  await user(CEO, "update project_documents set status='확정' where id=$1", [d])
  assert.equal((await user(ME, 'select project_document_add($1) id', [{ project_id: P2, kind: '견적서', title: '솔빛 견적서', url: url('drive-px-02'), drive_id: 'drive-px-02' }]))[0].id, d)
  assert.equal((await one('select project_id p from project_documents where id=$1', [d])).p, P2)
})

test('확정한 뒤 파일이 바뀜: 협의중 + 올린 사람에게 한 통 · 이름만 바뀌거나 시각이 그대로면 유지 · 다시 와도 한 번', async () => {
  const d = await put('drive-ch-01'), id = await ask(d, { by: MATE }); await approve(id); await db.exec('delete from notifications')
  await file('drive-ch-01'); await file('drive-ch-01', { name: '솔빛 견적서 (제출본).pdf', at: '2026-12-30T08:00:00Z' })
  assert.deepEqual(await doc(d).then(r => [r.status, +r.mark]), ['확정', Date.parse('2026-12-30T08:00:00Z')])
  await file('drive-ch-01', { name: '솔빛 견적서 (제출본).pdf', size: 120, at: '2026-12-31T01:00:00Z' })
  assert.deepEqual(await doc(d).then(r => [r.status, r.by, r.at, r.mark]), ['협의중', null, false, null])
  await file('drive-ch-01', { size: 130, at: '2026-12-31T02:00:00Z' })
  assert.deepEqual(await notes(), [{ u: MATE, title: '확정한 뒤 파일이 바뀌었습니다 · 솔빛 견적서', body: '확정이 풀렸습니다. 대표 확인을 다시 받아 주세요.', link: `/projects?id=${P1}` }])
  // 요청 없이 관리자가 고른 확정: 넣은 사람 → 없으면 확정한 사람 · 바깥 자동화가 넣은 확정도 풀림
  await db.exec('delete from notifications')
  const e = await put('drive-ch-02', { title: '둘째', created_by: null }), f = await outside({ drive_id: 'drive-ch-03', title: '셋째', file_name: '셋째.pdf', status: '확정' }); await file('drive-ch-03')
  await user(CEO, "update project_documents set status='확정' where id=$1", [e])
  for (const x of ['drive-ch-02', 'drive-ch-03']) await file(x, { size: 7, at: '2026-12-31T03:00:00Z' })
  assert.deepEqual([(await doc(e)).status, (await doc(f)).status], ['협의중', '협의중']); assert.deepEqual((await notes()).map(n => [n.u, n.title.slice(-2)]), [[CEO, '둘째']])
})

test('고친 때가 앞으로 가도 바뀐 것: 예전 파일로 덮으면(크기가 같아도) 확정이 풀림 · 동기화와 10분 점검 모두', async () => {
  for (const [i, more] of [{ size: 55 }, { size: 100 }, { size: 55, name: '이름도 바뀜.pdf' }].entries()) {
    const drive = `drive-old-0${i}`, d = await put(drive, { title: `옛 ${i}` }); await approve(await ask(d))
    await file(drive, { at: '2026-12-01T00:00:00Z', ...more }); assert.equal((await doc(d)).status, '협의중', `트리거 ${i}`)
  }
  const d = await put('drive-old-09', { title: '옛 9' }); await approve(await ask(d))
  await db.exec('alter table drive_index disable trigger drive_index_confirmed'); await file('drive-old-09', { size: 55, at: '2026-12-01T00:00:00Z' }); await db.exec('alter table drive_index enable trigger drive_index_confirmed')
  await db.query('select private.doc_confirm_due_tick()'); assert.equal((await doc(d)).status, '협의중')
})

test('주소는 파일 자리가 그 파일이어야: 물음표 뒤나 다른 사이트에 id 를 끼워 넣어도 거절', async () => {
  const id = 'drive-ur-0001', ok = async (u, drive = id) => (await one('select private.doc_url_ok($1,$2) v', [u, drive])).v
  for (const u of [url(id), `https://drive.google.com/file/d/${id}/view?usp=drivesdk`, `https://docs.google.com/spreadsheets/d/${id}/edit#gid=0`, `https://docs.google.com/document/u/0/d/${id}/edit`, `https://drive.google.com/open?id=${id}`, `https://drive.google.com/uc?id=${id}&export=download`]) assert.equal(await ok(u), true, u)
  for (const u of [`https://drive.google.com/file/d/other-file-01/view?x=${id}`, `https://drive.google.com/file/d/other-file-01/view#${id}`, `https://example.com/file/d/${id}/view`, `https://drive.google.com.example.com/file/d/${id}/view`, `https://drive.google.com/file/d/${id}x/view`, `https://drive.google.com/open?id=other-file-01&id=${id}`, `https://drive.google.com/uc?id=${id}&id=other-file-01`, null]) assert.equal(await ok(u), false, String(u))
  assert.equal(await ok('https://example.com/a', null), true)
  const bad = `https://drive.google.com/file/d/other-file-01/view?x=${id}`, d = await put(id, { url: bad })
  await no(ask(d), /맞지 않|다시/)
  await db.query('update project_documents set url=$2 where id=$1', [d, url(id)]); const a = await ask(d), v = await look(a)
  await db.query('update project_documents set url=$2 where id=$1', [d, bad])
  await no(decide(a, true, { drive: v.doc.drive_id, mark: v.mark }), /파일이 바뀌|다시 열어/); assert.equal((await doc(d)).status, '초안')
})

test('본 금액일 때만 확정 · 확정 뒤 읽은 금액 · 차수 · 프로젝트는 관리자만', async () => {
  const d = await put('drive-am-01', { amount_read: 45000000 }), a = await ask(d), v = await look(a), seen = { drive: v.doc.drive_id, mark: v.mark }
  await user(ME, 'update project_documents set amount_read=54000000 where id=$1', [d])
  for (const amount of [45000000, null]) await no(decide(a, true, { ...seen, amount }), /공급가가 바뀌었습니다/, 'P0001')
  assert.equal((await doc(d)).status, '초안')
  await user(ME, 'update project_documents set amount_supply=50000000 where id=$1', [d])
  await no(decide(a, true, { ...seen, amount: 54000000 }), /공급가가 바뀌었습니다/)
  await decide(a, true, { ...seen, amount: 50000000 }); assert.equal((await doc(d)).status, '확정')
  for (const s of ['amount_read=1', 'amount_read=null', "version='9'", `project_id='${P2}'`]) await no(user(ME, `update project_documents set ${s} where id=$1`, [d]), /확정된 자료는 관리자만/, '42501')
  const e = await put('drive-am-02', { title: '금액 없음' }); await approve(await ask(e))
  await user(ME, 'update project_documents set amount_read=7 where id=$1', [e]); assert.equal((await doc(e)).status, '확정', '비어 있던 금액을 읽는 것은 됨')
})

test('같은 제목으로 다시 올려도 휴대폰이 울림: 처리 · 취소한 요청의 알림은 읽음으로 (합치기 트리거와 함께)', async () => {
  await db.exec(`create function merge_repeat()returns trigger language plpgsql set search_path=public as $$declare h bigint;begin
    select id into h from notifications where user_id=new.user_id and kind=new.kind and read_at is null and title=new.title limit 1;
    if h is null then return new;end if;update notifications set created_at=now(),body=new.body,link=new.link where id=h;return null;end$$;
  create trigger merge_repeat before insert on notifications for each row execute function merge_repeat()`)
  try {
    const d = await put('drive-rp-01'), n = by => count('notifications', `user_id='${by}'`)
    const a = await ask(d); assert.equal(await n(CEO), 1)
    await user(ME, "update approvals set status='취소' where id=$1", [a]); assert.equal(await count('notifications', `user_id='${CEO}' and read_at is null`), 0)
    const b = await ask(d); assert.equal(await n(CEO), 2, '취소한 뒤 다시')
    await decide(b, false, { say: '하나' }); assert.deepEqual([await n(ME), await count('notifications', `user_id='${CEO}' and read_at is null`)], [1, 0])
    const c = await ask(d); assert.equal(await n(CEO), 3); await decide(c, false, { say: '둘' }); assert.equal(await n(ME), 2, '두 번째 고칠 것도')
    assert.equal(await count('notifications', 'read_at is not null and not read_by_system'), 0, '사람이 읽은 것으로 세지 않음')
  } finally { await db.exec('drop trigger merge_repeat on notifications;drop function merge_repeat') }
})

test('확인 담당을 바꾸면 기다리던 요청도 따라감: 새 담당에게 한 통 · 뺀 담당은 못 함 · 자기가 올린 것은 관리자에게', async () => {
  const d = await put('drive-rt-01'), a = await ask(d, { due: later(5) }), mine = await ask(await put('drive-rt-02', { title: '다온 견적서' }), { by: CFO })
  await db.exec('delete from notifications')
  await user(CEO, "insert into approval_routes(kind,approver_id) values('제출 자료',$1)", [CFO])
  assert.deepEqual([(await ap(a)).who, (await ap(mine)).who], [CFO, null])
  assert.deepEqual((await notes()).map(n => [n.u, n.link]), [[CFO, `/approvals?id=${a}`]]); assert.match((await notes())[0].body, /나래 요청 · 마감/)
  await user(CEO, "update approval_routes set approver_id=$1 where kind='제출 자료'", [MATE])
  assert.deepEqual([(await ap(a)).who, (await ap(mine)).who], [MATE, MATE])
  assert.equal(await count('notifications', `user_id='${CFO}' and read_at is null`), 0)
  await no(approve(a, CFO), /확인 담당만/)
  await user(CEO, "delete from approval_routes where kind='제출 자료'"); assert.equal((await ap(a)).who, null)
  assert.equal(await count('notifications', `user_id='${CEO}' and read_at is null`), 2)
  await user(CEO, "insert into approval_routes(kind,approver_id) values('지출',$1)", [CFO]); assert.equal((await ap(a)).who, null, '다른 종류의 담당은 상관없음')
})

test('관리자가 새 차수를 바로 확정하면 앞 차수의 요청은 거둠 → 확정은 하나 · 마감 알림 없음', async () => {
  const a = await ask(await put('drive-nw-02', { version: '2' }), { due: later(20) }), other = await ask(await put('drive-nw-09', { title: '다른 견적서' }), { due: later(20) })
  const c = await put('drive-nw-03', { version: '3', doc_date: '2026-12-22' }); assert.equal((await ap(a)).status, '대기', '올리기만 하면 그대로')
  await user(CEO, "update project_documents set status='확정' where id=$1", [c])
  assert.deepEqual(await ap(a).then(r => [r.status, r.say]), ['취소', '새 차수로 확정']); assert.equal((await ap(other)).status, '대기')
  await no(decide(a, true, { drive: 'drive-nw-02', mark: AT }), /이미|취소/); assert.equal(await count('project_documents', "status='확정'"), 1)
  await db.exec(`delete from notifications;begin;select set_config('app.doc_confirm','on',true);update approvals set payload=payload-'reminded' where kind='제출 자료';commit`); await db.query('select private.doc_confirm_due_tick()')
  assert.deepEqual((await notes()).map(n => n.link), [`/approvals?id=${other}`])
})

test('저절로 만든 마감 · 세금계산서 할 일은 이름에 설치가 있어도 근무 계획(현장 직출)을 만들지 않음', async () => {
  for (const ref of ['invoice:1', 'bid:1:proposal', 'docfix:1']) await db.query("insert into tasks(title,project_id,assignee_id,due_date,start_date,origin_ref) values($1,$2,$3,'2099-01-05','2099-01-05',$4)", [`세금계산서 발행 · 설치 후 잔금 ${ref}`, P1, ME, ref])
  assert.equal(await count('work_plans'), 0)
  await db.query("insert into tasks(title,project_id,assignee_id,due_date,start_date) values('매장 설치',$1,$2,'2099-01-05','2099-01-05')", [P1, ME]); assert.equal(await count('work_plans'), 1)
})

test('5분 동기화: 큰 저장이 빠르고, 알림이나 문서 저장이 실패해도 목록은 저장됨 · 놓친 것은 10분 점검이 찾음', async () => {
  const d = await put('drive-bk-00001'), id = await ask(d); await approve(id)
  const bulk = at => db.query("insert into drive_index(id,project_id,name,size,modified_at) select 'drive-bk-'||lpad(i::text,5,'0'),$1,'파일 '||i,i,$2::timestamptz from generate_series(1,5000) i on conflict(id) do update set name=excluded.name,size=excluded.size,modified_at=excluded.modified_at", [P1, at])
  const time = async at => { const t = performance.now(); await bulk(at); return performance.now() - t }
  await db.exec("create or replace function public.notify(p_user uuid,p_kind text,p_title text,p_body text,p_link text)returns bigint language plpgsql security definer as $$begin raise exception '알림 고장';end$$")
  try { await time('2026-12-31T01:00:00Z') } finally { await db.exec(await fn('0004_workspace_agents.sql', 'notify')) }
  assert.equal(await count('drive_index', "modified_at='2026-12-31T01:00:00Z'"), 5000)
  assert.equal((await doc(d)).status, '확정', '고장 난 동안에는 그대로')
  await db.exec('alter table drive_index disable trigger drive_index_confirmed'); const off = await time('2026-12-31T02:00:00Z')
  await db.exec('alter table drive_index enable trigger drive_index_confirmed;delete from notifications')
  assert.equal((await one('select private.doc_confirm_due_tick() n')).n, 0)
  assert.equal((await doc(d)).status, '협의중'); assert.equal(await count('notifications', "title like '확정한 뒤%'"), 1)
  const on = await time('2026-12-31T03:00:00Z')
  assert.ok(on < off * 6 + 1500, `켬 ${on} · 끔 ${off}`)
  // 확정할 때 목록에 없던 파일은 점검이 고친 때를 채움 · 확정한 뒤에 고쳐진 것이면 풀림
  const e = await put('drive-bk-late1', { title: '늦게 1' }, null), f = await put('drive-bk-late2', { title: '늦게 2' }, null)
  await user(CEO, "update project_documents set status='확정' where id=any($1)", [[e, f]])
  await file('drive-bk-late1'); await file('drive-bk-late2', { at: later(1) })
  await db.exec((await one("select command c from cron.job where name='doc_confirm_due'")).c)
  assert.deepEqual([(await doc(e)).status, +(await doc(e)).mark, (await doc(f)).status], ['확정', Date.parse(AT), '협의중'])
})

test('마감 알림: 하루 안 · 세 시간 안에 한 번씩 · 올릴 때 이미 가까우면 겹치지 않음 · 처리했거나 지난 것은 없음', async () => {
  const tick = async () => { await db.exec('delete from notifications'); await db.query('select private.doc_confirm_due_tick()'); return (await notes()).map(n => [n.u, n.title, n.body]) }
  const move = (id, h) => db.query(`select set_config('app.doc_confirm','on',false)`).then(() => db.query("update approvals set payload=payload||jsonb_build_object('due',$1::text) where id=$2", [later(h), id])).then(() => db.query(`select set_config('app.doc_confirm','',false)`))
  const id = await ask(await put('drive-du-01'), { due: later(30) })
  assert.deepEqual(await tick(), [])
  await move(id, 20)
  assert.deepEqual(await tick(), [[CEO, '확인 마감 하루 전 · 견적서 · 솔빛 견적서', `마감 ${kst(later(20))}`]]); assert.deepEqual(await tick(), [])
  await move(id, 2)
  assert.deepEqual(await tick(), [[CEO, '확인 마감 3시간 전 · 견적서 · 솔빛 견적서', `마감 ${kst(later(2))}`]]); assert.deepEqual(await tick(), [])
  await move(id, -1); assert.deepEqual(await tick(), [])
  await user(CEO, "insert into approval_routes(kind,approver_id) values('제출 자료',$1)", [SUB])
  const near = await ask(await put('drive-du-02', { title: '가까운 것' }), { due: later(10) })
  assert.deepEqual((await ap(near)).p.reminded, ['24']); assert.deepEqual(await tick(), [])
  await move(near, 1); assert.deepEqual((await tick()).map(x => x[0]), [SUB])
  // 기한을 뒤로 옮기면 다시 알림 · 같은 기한으로 한마디만 고치면 그대로
  const due = later(23); await ask((await ap(near)).p.document_id, { due: later(40) }); assert.deepEqual((await ap(near)).p.reminded, [])
  await move(near, 23); assert.equal((await tick()).length, 1); await ask((await ap(near)).p.document_id, { due, note: '한마디' }); assert.deepEqual([(await ap(near)).p.reminded, (await ap(near)).p.note], [['24'], '한마디']); assert.deepEqual(await tick(), [])
  await approve(near); assert.deepEqual(await tick(), [])
})

test('자료를 폐기하거나 지우면 기다리던 요청을 거둠 · 프로젝트를 지워도 · 사람을 지워도 막히지 않음', async () => {
  const a = await put('drive-rm-01', { title: '하나' }), b = await put('drive-rm-02', { title: '둘' }), c = await put('drive-rm-03', { title: '셋', project_id: P2 })
  const [ia, ib, ic] = [await ask(a), await ask(b), await ask(c)]
  await user(ME, "update project_documents set status='폐기' where id=$1", [a]); await user(CEO, 'delete from project_documents where id=$1', [b])
  assert.deepEqual([(await ap(ia)).status, (await ap(ia)).say, (await ap(ib)).status, (await ap(ib)).say], ['취소', '폐기한 자료', '취소', '자료가 지워짐'])
  assert.deepEqual(await look(ib).then(v => [v.doc, v.mark, v.changed_since_request, v.newer, v.prev]), [null, null, false, false, []])
  await no(decide(ib, true), /이미 처리된/)
  await db.query('begin'); await db.query('delete from projects where id=$1', [P2]); assert.equal((await ap(ic)).status, '취소'); await db.query('rollback')
  await approve(ic, CEO)
  await db.query('begin'); await db.query('delete from profiles where id=$1', [CEO]); await db.query('delete from profiles where id=$1', [ME])
  assert.deepEqual(await doc(c).then(r => [r.status, r.by, r.at]), ['확정', null, true]); assert.equal((await ap(ic)).by, null); await db.query('rollback')
})

test('확인 화면: 다른 결재는 보이지 않음 · 활성 팀원만 · 차수 순서는 최신 표시와 같은 규칙 · 앞 차수 셋', async () => {
  const other = (await user(CEO, "insert into approvals(kind,title,requested_by,content) values('업무 보고','비밀 보고',$1,'비밀') returning id", [CEO]))[0].id
  assert.equal(await look(other, ME), null); assert.equal(await look(randomUUID(), ME), null)
  const names = ['20261221', '20261221_9', '20261221_16', '수정', '2차', '3차', null, '최종', '20261220_3']
  let seed = 11; const rnd = n => (seed = (seed * 48271) % 2147483647) % n
  for (let i = 0; i < 25; i++) {
    await db.exec('delete from project_documents')
    for (let j = 0; j < 5; j++) await put(`drive-od-${i}-${j}00`, { version: names[rnd(names.length)], doc_date: rnd(4) ? '2026-12-21' : '2026-12-20', status: rnd(6) ? '초안' : '폐기', created_at: `2026-12-21T0${rnd(5)}:00:00Z`, is_latest: false }, null)
    await db.query("select private.project_doc_latest($1,'견적서','솔빛 견적서')", [P1])
    const top = await one('select id from project_documents where is_latest')
    assert.deepEqual((await all('select g.id from project_documents d, private.doc_group(d.id) g where g.n=1 group by 1')).map(r => r.id), [top.id])
  }
  await db.exec('delete from project_documents')
  const v = []; for (const n of [1, 9, 10, 11, 12]) v.push(await put(`drive-pv-${n}00`, { version: `20261221_${n}`, doc_date: '2026-12-21' }))
  const id = await ask(v[4]); await no(look(id, OUT), /팀원만/)
  assert.deepEqual([(await look(id)).prev.map(p => p.version), (await look(id)).newer], [['20261221_11', '20261221_10', '20261221_9'], false])
  await user(ME, "update project_documents set status='폐기' where id=$1", [v[3]])
  assert.deepEqual((await look(id)).prev.map(p => p.id), [v[2], v[1], v[0]])
})

test('프로젝트 화면의 목록: 동료에게도 기다리는 것과 고칠 것이 보임 · 취소 · 다른 프로젝트 · 다른 결재는 빠짐 · 활성 팀원만', async () => {
  const list = async (by = MATE, p = P1) => (await user(by, 'select doc_confirm_list($1) v', [p]))[0].v
  const a = await put('drive-ls-01'), b = await put('drive-ls-02', { title: '솔빛 가구 견적서' }), c = await put('drive-ls-03', { title: '다른 일 견적서', project_id: P2 })
  await user(CEO, "insert into approvals(kind,title,requested_by,content) values('업무 보고','비밀 보고',$1,'비밀')", [CEO])
  assert.deepEqual(await list(), [])
  const [ia, ib, ic] = [await ask(a, { due: later(72), note: '3쪽' }), await ask(b), await ask(c)]
  await user(CEO, "select doc_confirm_decide($1,false,'수량 확인')", [ia])
  // 화면 형식(lib/docConfirm.ts DocConfirm)과 칸 이름이 같음
  const row = (await list()).find(x => x.id === ia)
  assert.deepEqual(Object.keys(row).sort(), ['approver_id', 'comment', 'created_at', 'decided_at', 'decided_by', 'document_id', 'due', 'id', 'note', 'requested_by', 'status'])
  assert.deepEqual([row.document_id, row.status, row.comment, row.note, row.requested_by, row.decided_by], [a, '반려', '수량 확인', '3쪽', ME, CEO])
  assert.deepEqual([(await list()).length, (await list(MATE, P2)).map(x => x.id)], [2, [ic]])
  await user(ME, "update approvals set status='취소' where id=$1", [ib])
  assert.deepEqual((await list()).map(x => x.id), [ia])
  await no(list(OUT), /팀원만/, '42501'); await no(as('anon', null, 'select doc_confirm_list($1)', [P1]), /permission denied/)
})

test('다른 종류의 결재는 그대로: 직접 승인 · 지출 → 결제 등록 · AI 가 올린 것 → 바로 실행 · 알림 글', async () => {
  const ins = (kind, more = {}, by = ME) => { const r = { kind, title: `${kind} 하나`, requested_by: by, ...more }; return user(by, `insert into approvals(${Object.keys(r)}) values(${Object.keys(r).map((_, i) => `$${i + 1}`)}) returning id`, Object.values(r)).then(x => x[0].id) }
  const pay = await ins('지출', { amount: 11000 }), rep = await ins('업무 보고'), bot = await ins('제안', { payload: '{"agent_code":"AD"}' }, BOT)
  await user(ME, "update approvals set title='업무 보고 둘',payload='{\"a\":1}' where id=$1", [rep])
  for (const id of [pay, rep, bot]) await user(CEO, "update approvals set status='승인' where id=$1", [id])
  assert.deepEqual(await all('select amount::int,status,approval_id a from payments'), [{ amount: 11000, status: '예정', a: pay }])
  assert.deepEqual(await all('select approval_id a,agent_code c from approval_followups'), [{ a: bot, c: 'AD' }])
  await user(CEO, "update approvals set status='반려' where id=$1", [rep]); await no(user(CEO, "update approvals set status='반려' where id=$1", [pay]), /결제 대장/)
  assert.deepEqual((await notes()).map(n => n.title), ['지출 하나 · 지출', '업무 보고 하나 · 업무 보고', '제안 하나 · 제안', '지출 하나 · 승인됨', '업무 보고 둘 · 승인됨', '업무 보고 둘 · 승인 후 반려됨'])
  assert.equal((await notes())[0].body, '나래 요청')
  const s = await ins('업무 보고'); await server("update approvals set status='승인' where id=$1", [s]); assert.equal((await ap(s)).status, '승인')
})

test('권한과 등록: 안쪽 함수는 아무도 못 부름 · 예약 하나 · 확인 목록 두 줄', async () => {
  const mine = [...(await read(CONFIRM)).matchAll(/create or replace function (public|private)\.(\w+)/g)].map(m => [m[1], m[2]])
  for (const [s, n] of mine) {
    const r = await one(`select has_function_privilege('anon',p.oid,'execute') a,has_function_privilege('authenticated',p.oid,'execute') u,prosecdef d,proconfig::text c from pg_proc p join pg_namespace x on x.oid=p.pronamespace where nspname=$1 and proname=$2`, [s, n])
    assert.deepEqual([r.a, r.u], [false, ['doc_confirm_request', 'doc_confirm_decide', 'doc_confirm_look', 'doc_confirm_list', 'project_document_add'].includes(n)], n)
    assert.match(r.c, /search_path/, n)
  }
  assert.deepEqual(await all('select name,at from cron.job'), [{ name: 'doc_confirm_due', at: '3-59/10 * * * *' }])
  assert.equal(await count('usage_checks', "key like 'doc-confirm-%'"), 2)
  assert.equal((await one("select convalidated v from pg_constraint where conname='approvals_kind_check'")).v, false)
})

test('제출 마감(20261231230000_bid_due)과 함께: 확정되면 할 일이 끝나고, 풀리면 다시 열리고, 알림은 늘어나지 않음', async () => {
  await db.exec(`create table if not exists acct_holidays(day date primary key);create or replace function private.rule_day_off(p_day date)returns boolean language sql stable set search_path='' as $$select extract(isodow from p_day)>5$$;`)
  for (const f of ['20261117150000_task_work_log.sql', '20261231230000_bid_due.sql']) await db.exec(await read(f))
  await user(CEO, 'select project_bid_save($1,$2,$3,null)', [P1, later(240), ME])
  await db.exec('delete from notifications')
  const a = await put('drive-bd-01', { doc_date: later(0).slice(0, 10) }), b = await put('drive-bd-02', { kind: '제안서', title: '솔빛 제안서', file_name: '솔빛 제안서.pdf', doc_date: later(0).slice(0, 10) })
  const step = async () => (await one("select status from tasks where origin_ref like 'bid:%:confirm'")).status
  const [ia, ib] = [await ask(a), await ask(b)]
  await approve(ia); assert.equal(await step(), '할 일'); await approve(ib); assert.equal(await step(), '완료')
  await decide(ib, false, { say: '다시' }); assert.equal(await step(), '할 일')
  assert.deepEqual((await notes()).map(n => n.title.split(' ').slice(-2).join(' ')), ['확인 요청', '확인 요청', '견적서 확인됨', '제안서 확인됨', '것 있음'])
  assert.equal(await count('tasks', "origin_ref like 'docfix:%'"), 1)
})
