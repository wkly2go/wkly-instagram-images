// 인턴은 승인받은 프로젝트만 (20270102160000_intern_access) — 이름은 모두 지어낸 것
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
const db = new PGlite()
const [BOSS, LEAD, OTHER, MEM, IN] = Array.from({ length: 5 }, () => randomUUID())
const [OLD, LEFT] = [randomUUID(), randomUUID()]
const [P1, P2] = [randomUUID(), randomUUID()]
const all = async (q, a) => (await db.query(q, a)).rows
async function as(uid, q, a = []) {
  await db.exec(`select set_config('test.uid','${uid ?? ''}',false);set role authenticated`)
  try { return await all(q, a) } finally { await db.exec(`reset role;select set_config('test.uid','',false)`) }
}
const desk = async (u = IN) => (await as(u, 'select intern_desk() v'))[0].v
const no = (p, re) => assert.rejects(p, e => { assert.match(e.message, re); return true })
const set = (u, p, on, i = IN) => as(u, 'select intern_project_set($1,$2,$3)', [i, p, on])
before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  grant usage on schema public,auth,private to authenticated;
  create table profiles(id uuid primary key,name text,title text,role text default 'member',active boolean default true,is_agent boolean default false);
  create table departments(id uuid default gen_random_uuid(),name text,lead_id uuid,member_ids uuid[] default '{}',sort int default 0);
  create table projects(id uuid primary key,code text,name text,status text default '진행',start_date date,end_date date,location text,description text);
  create table tasks(id uuid primary key default gen_random_uuid(),project_id uuid,title text,assignee_id uuid,created_by uuid,status text default '할 일',start_date date,due_date date,memo text,completed_at timestamptz,created_at timestamptz default now());
  create table work_logs(id uuid primary key default gen_random_uuid(),user_id uuid,log_date date default current_date,kind text,content text,project_id uuid,created_at timestamptz default now());
  create table notes(u uuid,k text,t text,b text,l text);
  create function notify(a uuid,b text,c text,d text,e text) returns bigint language sql as $$insert into public.notes values(a,b,c,d,e);select 1::bigint$$;
  create function is_active_member() returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles p where p.id=auth.uid() and p.active)$$;
  create function is_admin() returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles p where p.id=auth.uid() and p.active and p.role='admin')$$;
  grant select on projects,tasks to authenticated;alter table projects enable row level security;create policy a on projects for select to authenticated using(is_active_member());
  insert into profiles(id,name,title,role) values('${BOSS}','가온','대표','admin'),('${LEAD}','나래','선임','member'),('${OTHER}','다솜','선임','member'),('${MEM}','라온','주임','member'),('${IN}','마루',null,'member');
  insert into departments(name,lead_id,member_ids) values('공간','${LEAD}','{${LEAD},${MEM},${IN}}'),('홍보','${OTHER}','{${OTHER}}');
  insert into projects(id,code,name,description) values('${P1}','PJ-1','달빛 매장','계약 비밀'),('${P2}','PJ-2','숨은 일','비밀');
  insert into tasks(project_id,title,assignee_id,created_by,memo) values('${P1}','남의 일','${MEM}','${MEM}','비밀 메모'),('${P2}','숨은 할 일','${IN}','${MEM}',null);`)
  // 이미 있던 인턴 둘(쓰는 중 · 그만둠) · 비활성 계정에게 열려 있던 옛 길
  await db.exec(`insert into profiles(id,name,title,active) values('${OLD}','바다','인턴',true),('${LEFT}','사월','인턴',false);
  create function research_deep_poll(a bigint) returns jsonb language sql security definer as $$select '{"비밀":1}'::jsonb$$;
  create function field_survey_merge(p_project text,p_kind text,p_id text,p_data jsonb) returns jsonb language sql security definer as $$select p_data$$;
  create table work_plans(user_id uuid,reason text);alter table work_plans enable row level security;grant all on work_plans to authenticated;create policy own on work_plans for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
  create table left_log(id uuid);create function private.planbox_left() returns trigger language plpgsql security definer as $$begin insert into public.left_log values(new.id);return null;end$$;
  grant update on profiles to authenticated;grant select on profiles to authenticated;`)
  await db.exec(await readFile(new URL('../supabase/migrations/20270102160000_intern_access.sql', import.meta.url), 'utf8'))
  await db.query(`update profiles set title='인턴',active=true where id=$1`, [IN])
})
after(() => db.close())

test('직함이 인턴이면 비활성이 되어 기존 잠금에 걸리고, 활성으로 바꿔도 다시 잠김', async () => {
  assert.equal((await all('select active from profiles where id=$1', [IN]))[0].active, false)
  await db.query('update profiles set active=true where id=$1', [IN])
  assert.equal((await all('select active from profiles where id=$1', [IN]))[0].active, false)
  assert.equal((await as(IN, 'select * from projects')).length, 0)
  assert.equal((await as(MEM, 'select * from projects')).length, 2)
})
test('승인 전에는 아무 프로젝트도 안 보이고 쓸 수도 없음 · 인턴이 아니면 null', async () => {
  const d = await desk()
  assert.deepEqual([d.projects, d.tasks, d.logs, d.boss], [[], [], [], '나래'])
  await no(as(IN, 'select intern_task_add($1,$2)', [P1, '몰래']), /승인받은 프로젝트가 아닙니다/)
  await no(as(IN, 'select intern_log_add($1,$2)', [P1, '몰래']), /승인받은/)
  for (const u of [MEM, BOSS, null]) assert.equal(await desk(u), null)
})
test('신청은 부서장에게만 알림 · 한 번에 하나', async () => {
  await as(IN, 'select intern_ask($1)', ['매장 도면 작업'])
  assert.deepEqual((await all('select u from notes')).map(r => r.u), [LEAD])
  await no(as(IN, 'select intern_ask($1)', ['또']), /이미 신청/)
  await no(as(MEM, 'select intern_ask($1)', ['나도']), /신청할 수 없는/)
})
test('부서장과 관리자만 승인 · 다른 부서장 · 팀원 · 인턴 본인은 못 함', async () => {
  for (const u of [OTHER, MEM, IN, null]) await no(set(u, P1, true), /부서장만/)
  for (const u of [OTHER, MEM, IN]) assert.deepEqual((await as(u, 'select intern_list() v'))[0].v, [])
  await set(LEAD, P1, true)
  const l = (await as(LEAD, 'select intern_list() v'))[0].v
  assert.deepEqual([l.length, l[0].projects, l[0].ask], [1, [P1], null])
  await no(set(LEAD, P1, true, MEM), /인턴을 찾을 수|부서장/)
})
test('승인한 프로젝트만 보이고, 메모 · 설명은 안 나가고, 내 할 일만 바꿈', async () => {
  const id = (await as(IN, 'select intern_task_add($1,$2) v', [P1, '도면 정리']))[0].v
  await as(IN, 'select intern_log_add($1,$2)', [P1, '치수 확인'])
  const d = await desk()
  assert.deepEqual(d.projects.map(p => p.name), ['달빛 매장'])
  assert.deepEqual(d.tasks.map(t => [t.title, t.mine]).sort(), [['남의 일', false], ['도면 정리', true]].sort())
  assert.equal(d.logs.length, 1)
  assert.doesNotMatch(JSON.stringify(d), /비밀|숨은/)
  await as(IN, 'select intern_task_set($1,$2)', [id, '완료'])
  for (const t of await all(`select id from tasks where title in ('남의 일','숨은 할 일')`)) await no(as(IN, 'select intern_task_set($1,$2)', [t.id, '완료']), /내 할 일만/)
  await no(as(IN, 'select intern_task_add($1,$2)', [P2, 'x']), /승인받은/)
})
test('승인을 거두거나 이용을 멈추면 바로 닫힘', async () => {
  await set(LEAD, P1, false)
  const d = await desk()
  assert.deepEqual([d.projects, d.tasks, d.logs], [[], [], []])
  await set(LEAD, P1, true)
  await as(LEAD, 'select intern_stop($1,true)', [IN])
  assert.equal(await desk(), null)
  await no(as(IN, 'select intern_task_add($1,$2)', [P1, 'x']), /승인받은/)
  await as(LEAD, 'select intern_stop($1,false)', [IN])
  assert.equal((await desk()).projects.length, 1)
})
test('직접 표를 읽지 못함 · 관리자와 AI 는 인턴이 되지 않음 · 직함을 바꾸면 인턴 길이 닫힘', async () => {
  await no(as(IN, 'select * from private.intern_projects'), /permission denied/)
  await no(as(IN, 'select private.intern_on($1)', [IN]), /permission denied/)
  await db.query(`update profiles set title='인턴' where id=$1`, [BOSS])
  assert.equal((await all('select active from profiles where id=$1', [BOSS]))[0].active, true)
  await db.query(`update profiles set title='사원' where id=$1`, [IN])
  assert.equal(await desk(), null)
  await db.query('update profiles set active=true where id=$1', [IN])
  assert.equal((await as(IN, 'select * from projects')).length, 2)
})

test('이미 있던 인턴도 잠기고, 그만둔 계정은 멈춘 채로', async () => {
  await db.query(`update profiles set title='인턴' where id=$1`, [IN]) // 앞 시험이 바꾼 직함을 되돌림
  const r = await all('select p.active,i.stopped from profiles p join private.interns i on i.profile_id=p.id where p.id=any($1) order by i.stopped', [[OLD, LEFT]])
  assert.deepEqual(r, [{ active: false, stopped: false }, { active: false, stopped: true }])
  assert.ok(await desk(OLD)); assert.equal(await desk(LEFT), null)
  await db.query(`update profiles set name='사월이' where id=$1`, [LEFT]); assert.equal(await desk(LEFT), null)
})
test('팀원이 자기 직함에 인턴을 적거나, 인턴이 직함을 지우는 것은 막힘', async () => {
  await no(as(MEM, `update profiles set title='인턴 교육 담당' where id='${MEM}'`), /관리자만/)
  await no(as(IN, `update profiles set title='사원' where id='${IN}'`), /관리자만/)
  await as(MEM, `update profiles set title='대리' where id='${MEM}'`)
  assert.equal((await all('select active from profiles where id=$1', [MEM]))[0].active, true)
})
test('비활성 계정에게 열려 있던 옛 길이 막히고, 팀원은 그대로 씀', async () => {
  for (const u of [IN, MEM]) await no(as(u, 'select research_deep_poll(1)'), /permission denied/)
  await no(as(IN, `select field_survey_merge('a','b','c','{}')`), /팀원만/)
  assert.deepEqual((await as(MEM, `select field_survey_merge('a','b','c','{"x":1}') v`))[0].v, { x: 1 })
  await no(as(IN, `insert into work_plans values('${IN}','재택')`), /row-level security/)
  await as(MEM, `insert into work_plans values('${MEM}','재택')`)
})
test('직함만 인턴으로 바꿔도 사업계획서 승인을 거둠 · 승격하면 명단에서 빠짐', async () => {
  await as(BOSS, `update profiles set title='인턴' where id='${OTHER}'`)
  assert.equal((await all('select count(*)::int n from left_log where id=$1', [OTHER]))[0].n, 1)
  await as(BOSS, `update profiles set title='선임',active=true where id='${OTHER}'`)
  assert.equal((await all('select count(*)::int n from private.interns where profile_id=$1', [OTHER]))[0].n, 0)
  assert.equal(await desk(OTHER), null)
})
test('부서장이 AI 면 신청은 관리자에게 감 · 마이그레이션을 다시 실행해도 됨', async () => {
  await db.query(`update profiles set is_agent=true where id=$1`, [LEAD])
  await db.query(`update private.intern_asks set done_at=now()`); await db.query('delete from notes')
  await as(IN, `select intern_ask('새 일')`)
  assert.deepEqual((await all('select u from notes')).map(x => x.u), [BOSS])
  await db.query(`update profiles set is_agent=false where id=$1`, [LEAD])
  await db.exec(await readFile(new URL('../supabase/migrations/20270102160000_intern_access.sql', import.meta.url), 'utf8'))
  assert.deepEqual((await as(MEM, `select field_survey_merge('a','b','c','{"x":2}') v`))[0].v, { x: 2 })
})
