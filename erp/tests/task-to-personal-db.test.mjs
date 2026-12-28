// 할 일을 '개인으로' 바꾸면 저절로 적힌 업무 일지 줄까지 사라지는지 (2026-12-28 대표 '개인일정 쓰기는 업무일지에 포함하지말고')
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { taskInLog } from '../src/lib/taskLog.ts'

const db = new PGlite()
const [ME, OTHER] = [randomUUID(), randomUUID()]
const sqlOf = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
const as = async (user, fn) => {
  await db.query(`select set_config('request.jwt.claim.sub',$1,false)`, [user])
  await db.exec('set role authenticated')
  try { return await fn() } finally { await db.exec('reset role') }
}
const add = (title, status, who = ME, extra = {}) => as(who, async () => (await db.query('insert into tasks(title,status,assignee_id,created_by,due_date,start_date,memo) values($1,$2,$3,$3,$4,$5,$6) returning id', [title, status, who, extra.due ?? null, extra.start ?? null, extra.memo ?? null])).rows[0].id)
const logs = async () => (await db.query('select content,task_id from work_logs order by content')).rows
before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,is_agent boolean default false);
  create table tasks(id uuid primary key default gen_random_uuid(),title text,status text default '할 일',assignee_id uuid,created_by uuid,project_id uuid,memo text,start_date date,due_date date);
  create table work_logs(id uuid primary key default gen_random_uuid(),user_id uuid,log_date date,kind text,content text,project_id uuid,memo text,created_at timestamptz default now());
  create table personal_events(id uuid primary key default gen_random_uuid(),user_id uuid default auth.uid(),title text,start_date date,end_date date,start_time time,memo text,done boolean default false);`)
  await db.exec(await sqlOf('20261117150000_task_work_log.sql'))
  await db.exec(await sqlOf('20261228130000_task_to_personal.sql'))
  await db.exec(await sqlOf('20261228150000_personal_to_task.sql'))
  await db.exec(`alter table work_logs enable row level security;create policy a on work_logs for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
  alter table personal_events enable row level security;create policy a on personal_events for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
  grant usage on schema auth,public to authenticated,anon;grant all on tasks,work_logs,personal_events to authenticated;`)
  await db.query('insert into profiles(id) values($1),($2)', [ME, OTHER])
})
after(() => db.close())

test('an automatic log line disappears with the task and the event keeps its dates', async () => {
  const id = await add('치과 예약', '완료', ME, { start: '2026-12-29', due: '2026-12-30', memo: '오후' })
  assert.deepEqual((await logs()).map(l => l.content), ['치과 예약 — 완료'])
  await as(ME, () => db.query('select task_to_personal($1)', [id]))
  assert.deepEqual(await logs(), [])
  assert.equal((await db.query('select 1 from tasks')).rows.length, 0)
  const [e] = (await db.query('select title,start_date::text s,end_date::text e,memo,done,user_id from personal_events')).rows
  assert.deepEqual(e, { title: '치과 예약', s: '2026-12-29', e: '2026-12-30', memo: '오후', done: true, user_id: ME })
})

test('a line the person wrote stays, and only the assignee can convert', async () => {
  await as(ME, () => db.query(`insert into work_logs(user_id,log_date,kind,content) values($1,(now() at time zone 'Asia/Seoul')::date,'업무','거래처 방문 준비하고 돌아옴')`, [ME]))
  const id = await add('거래처 방문', '완료')
  // 손으로 적은 줄에 이어질 뿐 두 줄이 되지 않음 (개인 업무 칸의 '한 일'이 기대는 규칙)
  assert.deepEqual((await logs()).map(l => [l.content, l.task_id]), [['거래처 방문 준비하고 돌아옴', id]])
  await assert.rejects(as(OTHER, () => db.query('select task_to_personal($1)', [id])), /내가 담당인/)
  await as(ME, () => db.query('select task_to_personal($1)', [id]))
  assert.deepEqual((await logs()).map(l => l.content), ['거래처 방문 준비하고 돌아옴'])
})

test('a personal event becomes my task in one step, only for its owner', async () => {
  const add = (title, from, to, time) => as(ME, async () => (await db.query('insert into personal_events(title,start_date,end_date,start_time,memo) values($1,$2,$3,$4,$5) returning id', [title, from, to, time, '메모'])).rows[0].id)
  const one = await add('거래처 통화', '2026-12-29', '2026-12-29', '14:30')
  const many = await add('출장', '2027-01-04', '2027-01-06', null)
  await assert.rejects(as(OTHER, () => db.query('select personal_to_task($1)', [one])), /찾지 못했습니다/)
  await as(ME, () => db.query('select personal_to_task($1),personal_to_task($2)', [one, many]))
  const rows = (await db.query(`select title,assignee_id=$1 mine,start_date::text s,due_date::text d,memo,status from tasks where title in ('14:30 거래처 통화','출장') order by d`, [ME])).rows
  assert.deepEqual(rows, [{ title: '14:30 거래처 통화', mine: true, s: null, d: '2026-12-29', memo: '메모', status: '할 일' }, { title: '출장', mine: true, s: '2027-01-04', d: '2027-01-06', memo: '메모', status: '할 일' }])
  assert.equal((await db.query('select 1 from personal_events where id in ($1,$2)', [one, many])).rows.length, 0)
})

test('visitors cannot call it', async () => {
  await db.exec('set role anon')
  await assert.rejects(db.query('select task_to_personal($1)', [randomUUID()]), /permission denied/)
  await db.exec('reset role')
})

test('a written log finds the longest open task title it contains', () => {
  const t = (title, status = '할 일') => ({ title, status })
  const list = [t('견적서'), t('견적서 회신'), t('견적서 회신 2차'), t('도면 정리', '완료')]
  assert.equal(taskInLog('오전에 견적서 회신 2차 보냄', list)?.title, '견적서 회신 2차')
  assert.equal(taskInLog('견적서 회신함', list)?.title, '견적서 회신')
  assert.equal(taskInLog('견적서 확인', list), undefined)
  assert.equal(taskInLog('도면 정리 마침', list), undefined)
})
