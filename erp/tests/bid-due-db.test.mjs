// 제출 마감 · 계약 뒤 준비 (20261231230000_bid_due) — 이름은 모두 지어낸 것
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { splitReceipts } from '../src/lib/afterContract.ts'

const db = new PGlite()
const [ME, MATE, BOT, GONE, P1, P2, C] = Array.from({ length: 7 }, () => randomUUID())
const read = f => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
const CONFIRM = '20261231220000_doc_confirm.sql'
/** 마이그레이션에서 함수 하나만 (운영과 같은 정의) */
const fn = async (f, name) => { const s = await read(f), from = s.search(new RegExp(`create or replace function (public|private)\\.${name}\\b`)); return s.slice(from, s.indexOf("$$;", from) + 3) }
const all = async (sql, args) => (await db.query(sql, args)).rows
async function as(uid, sql, args = []) {
  await db.exec(`select set_config('test.uid','${uid ?? ''}',false);set role authenticated`)
  try { return await all(sql, args) } finally { await db.exec(`reset role;select set_config('test.uid','',false)`) }
}
const day = n => new Date(Date.now() + 9 * 3600e3 + n * 864e5).toISOString().slice(0, 10)
/** 오늘부터 n 일 뒤쯤의 수요일 (주말 · 공휴일을 피해 계산이 늘 같게) */
const wed = n => { let k = n; while (new Date(`${day(k)}T00:00:00Z`).getUTCDay() !== 3) k++; return day(k) }
const back = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10)
const save = (d, { hm = '14:00', owner = ME, place = null, by = ME, p = P1 } = {}) => as(by, 'select project_bid_save($1,$2,$3,$4)', [p, d && `${d}T${hm}:00+09:00`, owner, place])
const steps = async (p = P1) => Object.fromEntries((await all(`select split_part(origin_ref,':',3) step,title,due_date::text due,status,assignee_id who from tasks where origin_ref like 'bid:'||$1||':%'`, [p])).map(r => [r.step, r]))
const states = async () => { const s = await steps(); return ['proposal', 'quote', 'confirm', 'submit'].map(k => s[k]?.status ?? '-').join(',') }
const doc = async (kind, status = '초안', more = {}) => { const r = { project_id: P1, kind, title: `${kind} 가온`, status, ...more }; return (await all(`insert into project_documents(${Object.keys(r)}) values(${Object.keys(r).map((_, i) => `$${i + 1}`)}) returning id`, Object.values(r)))[0].id }
const notes = () => all('select user_id u,title,body,link from notifications order by id')
const count = async (t, w = 'true') => (await all(`select count(*)::int n from ${t} where ${w}`))[0].n

before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  grant usage on schema public,auth to anon,authenticated;
  create table profiles(id uuid primary key,name text,active boolean default true,is_agent boolean default false,role text default 'member');
  insert into profiles values('${ME}','가온',true,false),('${MATE}','나래',true,false),('${BOT}','봇',true,true),('${GONE}','다솜',false,false);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create table acct_holidays(day date primary key);
  create function private.rule_day_off(p_day date)returns boolean language sql stable security definer set search_path='' as $$select extract(isodow from p_day)>5 or exists(select 1 from public.acct_holidays h where h.day=p_day)$$;
  create table clients(id uuid primary key,name text);insert into clients values('${C}','솔빛상사');
  create table projects(id uuid primary key,name text,client_id uuid);insert into projects values('${P1}','솔빛 팝업','${C}'),('${P2}','다른 일',null);
  create table project_finances(project_id uuid primary key,contract_amount bigint);
  create table project_documents(id uuid primary key default gen_random_uuid(),project_id uuid,kind text,title text,status text,is_latest boolean default true,doc_date date,created_at timestamptz default now());
  create table tasks(id uuid primary key default gen_random_uuid(),project_id uuid references projects(id) on delete cascade,title text not null,memo text,phase text,assignee_id uuid,start_date date,due_date date check(start_date is null or start_date<=due_date),status text default '할 일' check(status in('할 일','진행 중','완료')),completed_at timestamptz,created_by uuid,created_at timestamptz default now(),origin_ref text);
  create table work_logs(id uuid primary key default gen_random_uuid(),user_id uuid,log_date date,kind text,content text,project_id uuid,memo text,created_at timestamptz default now());
  create table payments(id uuid primary key default gen_random_uuid(),direction text,project_id uuid references projects(id),client_id uuid,payee text,title text not null,contract_type text,stage text check(char_length(stage)<=40),amount bigint not null,vat bigint default 0,tax_invoice text default '미발행',tax_invoice_date date,status text default '예정',is_estimate boolean default false,requested_date date default current_date,due_date date,created_by uuid,created_at timestamptz default now());
  create table notifications(id serial,user_id uuid,kind text,title text,body text,link text);
  create function public.notify(p_user uuid,p_kind text,p_title text,p_body text,p_link text)returns bigint language plpgsql security definer as $$begin insert into public.notifications(user_id,kind,title,body,link) values(p_user,p_kind,p_title,p_body,p_link);return 1;end$$;
  create table cards(title text);
  create function private.task_card()returns trigger language plpgsql security definer as $$begin insert into public.cards values(new.title);return null;end$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  await db.exec(await fn('0075_task_double_submit_guard.sql', 'task_double_submit_guard'))
  await db.exec(await fn('0001_init.sql', 'tasks_set_completed_at'))
  await db.exec(await fn(CONFIRM, 'tasks_notify_assignee'))
  await db.exec(`create trigger a before insert on tasks for each row execute function private.task_double_submit_guard();
  create trigger b before insert or update on tasks for each row execute function public.tasks_set_completed_at();
  create trigger tasks_notify_assignee after insert or update on tasks for each row execute function public.tasks_notify_assignee();`)
  await db.exec((await read(CONFIRM)).match(/create or replace trigger tasks_card[^;]+;/)[0])
  await db.exec(await read('20261117150000_task_work_log.sql'))
  await db.exec('grant all on all tables in schema public to authenticated')
  const sql = await read('20261231230000_bid_due.sql')
  await db.exec(sql); await db.exec(sql) // 두 번 적용해도 같아야 함
})
after(() => db.close())
beforeEach(() => db.exec('reset role;delete from payments;delete from tasks;delete from project_bids;delete from project_documents;delete from notifications;delete from cards;delete from work_logs;delete from acct_holidays;delete from project_finances'))

test('마감에서 업무일로 거꾸로 세어 네 가지 · 공휴일은 건너뜀 · 카드도 본인 알림도 없음', async () => {
  const d = wed(14)
  await save(d)
  const s = await steps()
  assert.deepEqual([s.proposal.due, s.quote.due, s.confirm.due, s.submit.due], [back(d, 5), back(d, 5), back(d, 2), d]) // 수요일 → 금 · 월
  assert.deepEqual(Object.values(s).map(x => x.title).sort(), ['견적서 올리기', '대표 확인 받기', '입찰제안서 올리기', '제출하기 (14:00 마감)'])
  assert.ok(Object.values(s).every(x => x.who === ME && x.status === '할 일' && !/현장|설치|철수|시공|감리|반입|반출/.test(x.title)))
  assert.deepEqual([await count('cards'), await count('notifications'), await count('work_logs')], [0, 0, 0])
  await db.exec(`insert into acct_holidays values('${back(d, 2)}')`)
  await save(wed(21)); await save(d)
  const h = await steps()
  assert.deepEqual([h.proposal.due, h.confirm.due], [back(d, 6), back(d, 5)])
  await db.exec(`insert into tasks(project_id,title) values('${P1}','손으로 만든 일')`)
  assert.equal(await count('cards'), 1, '다른 할 일의 카드는 그대로')
})

test('가까운 마감은 오늘로 당기고 지난 마감 · 잘못된 담당 · AI · 나간 사람은 거절', async () => {
  await save(day(1), { hm: '23:59' })
  const s = await steps()
  assert.ok([s.proposal, s.quote, s.confirm].every(x => x.due === day(0) && x.due <= s.submit.due))
  await assert.rejects(save(day(-1)), /이미 지난 시각/)
  await assert.rejects(save(day(9), { owner: BOT }), /담당할 팀원/)
  await assert.rejects(save(day(9), { owner: GONE }), /담당할 팀원/)
  await assert.rejects(save(day(9), { by: GONE }), /팀원만/)
  await assert.rejects(save(day(9), { by: BOT }), /팀원만/)
  await assert.rejects(as(ME, `insert into project_bids(project_id,due_at) values('${P2}',now())`), /permission denied/)
  await assert.rejects(save(day(9), { place: '가'.repeat(201) }), /200자/)
  assert.equal((await as(GONE, 'select * from project_bids')).length, 0)
  assert.equal((await as(MATE, 'select * from project_bids')).length, 1)
})

test('다른 사람에게 맡기면 알림은 한 통 · 날짜만 옮기면 없음 · 담당을 바꾸면 새 담당에게 한 통', async () => {
  const d = wed(14)
  await save(d, { owner: MATE, place: '전자입찰' })
  const [n, ...rest] = await notes()
  assert.equal(rest.length, 0)
  assert.equal(n.u, MATE); assert.equal(n.title, '새 할 일 배정 · 제출 마감 준비 4가지')
  assert.equal(n.body, `가온님이 배정했어요 · 솔빛 팝업 · 마감 ${d.slice(5).replace('-', '.')} 14:00`)
  assert.match(n.link, /^\/projects\?task=[0-9a-f-]{36}$/)
  await as(ME, `update tasks set assignee_id=$1 where origin_ref like '%:quote'`, [ME])
  await save(wed(21), { owner: MATE, hm: '16:30' })
  assert.equal((await notes()).length, 1)
  const s = await steps()
  assert.equal(s.submit.due, wed(21)); assert.equal(s.submit.title, '제출하기 (16:30 마감)'); assert.equal(s.quote.who, ME, '따로 맡긴 것은 그대로')
  await save(wed(21), { owner: ME, by: MATE, hm: '16:30' })
  assert.deepEqual((await notes()).map(x => x.u), [MATE, ME])
  // 묶음 밖의 배정 알림은 그대로
  await as(ME, `insert into tasks(project_id,title,assignee_id,created_by) values($1,'도면 정리',$2,$3)`, [P1, MATE, ME])
  assert.equal((await notes()).at(-1).title, '새 할 일 배정 · 도면 정리')
})

test('제출 방법만 고치면 손으로 옮긴 날짜는 그대로 · 지운 단계는 되살리지 않음', async () => {
  const d = wed(14)
  await save(d)
  await as(ME, `update tasks set due_date=$1 where origin_ref like '%:proposal'`, [back(d, 6)])
  await as(ME, `delete from tasks where origin_ref like '%:quote'`)
  await save(d, { place: '방문 제출' })
  const s = await steps()
  assert.equal(s.proposal.due, back(d, 6)); assert.equal(s.quote, undefined)
  assert.equal((await all('select place from project_bids'))[0].place, '방문 제출')
})

test('올라오면 끝나고, 모두 확정되면 대표 확인도 끝 · 풀리거나 새 차수가 오면 다시 할 일', async () => {
  await save(wed(14))
  const p = await doc('제안서')
  assert.equal(await states(), '완료,할 일,할 일,할 일')
  await all(`update project_documents set status='확정' where id=$1`, [p])
  assert.equal(await states(), '완료,할 일,할 일,할 일', '견적서가 아직이면 끝난 것이 아님')
  const q = await doc('견적서')
  assert.equal(await states(), '완료,완료,할 일,할 일')
  await all(`update project_documents set status='확정' where id=$1`, [q])
  assert.equal(await states(), '완료,완료,완료,할 일')
  assert.deepEqual((await all('select content from work_logs order by content')).map(r => r.content), ['견적서 올리기 — 완료', '대표 확인 받기 — 완료', '입찰제안서 올리기 — 완료'])
  await all(`update project_documents set status='협의중' where id=$1`, [q])
  assert.equal(await states(), '완료,완료,할 일,할 일')
  await all(`update project_documents set status='확정' where id=$1`, [q])
  // 새 차수: 넣은 뒤 앞 차수의 '최신'이 풀림
  await doc('견적서'); await all('update project_documents set is_latest=false where id=$1', [q])
  assert.equal(await states(), '완료,완료,할 일,할 일')
  // 제출까지 끝낸 뒤의 협의 차수로는 다시 열지 않음
  await all(`update tasks set status='완료' where project_id='${P1}'`)
  await all(`update project_documents set status='협의중' where id=$1`, [p])
  assert.equal(await states(), '완료,완료,완료,완료')
  // 사람이 손으로 끝낸 것은 초안이 더 올라와도 그대로
  await all(`update tasks set status='할 일' where origin_ref like '%:submit'`)
  await doc('제안서')
  assert.equal(await states(), '완료,완료,완료,할 일')
})

test('이미 올라와 있던 자료는 된 것으로(일지에는 안 적음) · 오래된 것과 폐기는 세지 않음', async () => {
  await doc('제안서', '초안', { created_at: new Date(Date.now() - 90 * 864e5).toISOString() })
  await doc('견적서', '폐기')
  await doc('견적서', '초안', { doc_date: day(-200) }) // 예전 파일을 오늘 차수로 정리한 것
  await save(wed(14))
  assert.equal(await states(), '할 일,할 일,할 일,할 일')
  await save(null)
  assert.equal(await count('tasks'), 0)
  await doc('제안서')
  await save(wed(14), { owner: MATE })
  assert.equal(await states(), '완료,할 일,할 일,할 일')
  assert.equal(await count('work_logs'), 0)
  assert.equal((await notes())[0].title, '새 할 일 배정 · 제출 마감 준비 3가지')
  // 바로 지우고 다시 넣어도 '두 번 저장' 막기에 걸리지 않음
  await save(null); await save(wed(14), { owner: MATE })
  assert.equal(await states(), '완료,할 일,할 일,할 일'); assert.equal(await count('tasks'), 4)
})

test('마감을 지우면 시작 안 한 것만 사라짐 · 제출을 마친 뒤 새 마감은 새 묶음', async () => {
  await save(wed(14))
  await as(ME, `update tasks set status='진행 중' where origin_ref like '%:quote'`)
  await save(null)
  assert.deepEqual(await all(`select title,split_part(origin_ref,':',1) k from tasks`), [{ title: '견적서 올리기', k: 'bidpast' }])
  assert.equal(await count('project_bids'), 0)
  await db.exec('delete from tasks')
  await save(wed(14)); await doc('제안서'); await doc('견적서')
  await all(`update project_bids set due_at=now()-interval '1 day'`)
  await all(`update tasks set status='완료' where origin_ref like '%:submit'`)
  await save(wed(28))
  assert.equal(await states(), '할 일,할 일,할 일,할 일', '앞 제출의 자료로 끝나지 않음')
  assert.equal(await count('tasks', "origin_ref like 'bidpast:%'"), 3)
})

test('마감 전에 일찍 낸 뒤 넣은 다음 마감도 새 묶음 · 같은 마감을 다시 저장하면 그대로', async () => {
  await save(wed(14)); await db.exec("update tasks set status='완료' where origin_ref like '%:submit'")
  await save(wed(14), { place: '메일' }); assert.equal(await count('tasks', "origin_ref like 'bidpast:%'"), 0)
  await save(wed(21))
  assert.deepEqual([await count('tasks', "origin_ref like 'bid:%' and status='할 일'"), await count('tasks', "origin_ref like 'bidpast:%' and status='완료'")], [4, 1])
})

test('안 내는 자료를 손으로 끝내거나 지우면 대표 확인도 다시 봄 · 아직 확정 전이면 그대로', async () => {
  const confirm = async () => (await all("select status from tasks where origin_ref like 'bid:%:confirm'"))[0]?.status
  for (const gone of ["update tasks set status='완료' where origin_ref like 'bid:%:proposal'", "delete from tasks where origin_ref like 'bid:%:proposal'"])
    for (const [status, want] of [['초안', '할 일'], ['확정', '완료']]) {
      await db.exec('delete from project_bids;delete from tasks;delete from project_documents')
      await save(wed(14)); await doc('견적서', status); assert.equal(await confirm(), '할 일', '제안서를 아직 기다림')
      await db.exec(gone); assert.equal(await confirm(), want, `견적서 ${status}`)
    }
  // 마감을 지울 때는 끝난 것으로 남지 않고 함께 사라짐
  await as(ME, 'select project_bid_save($1,null,null,null)', [P1]); assert.equal(await count('tasks', "origin_ref like 'bid%:submit'"), 0)
})

test('할 일을 못 고쳐도 문서는 저장됨 · 프로젝트를 지우면 함께 사라짐', async () => {
  await save(wed(14))
  await db.exec(`create function boom()returns trigger language plpgsql as $$begin raise exception 'x';end$$;create trigger boom before update on tasks for each row execute function boom()`)
  await doc('제안서')
  await db.exec('drop trigger boom on tasks;drop function boom')
  assert.equal(await count('project_documents'), 1)
  await save(wed(14), { p: P2 })
  await db.exec(`delete from projects where id='${P2}'`)
  assert.equal(await count('project_bids'), 1); assert.equal(await count('tasks'), 4)
  await db.exec(`insert into projects values('${P2}','다른 일',null)`)
})

const SUM = 45_000_001
const plan = (rows, { by = ME, contract = SUM, p = P1 } = {}) => as(by, 'select project_receipts_create($1,$2,$3) n', [p, contract, JSON.stringify(rows)])
const rows = (ratio = [30, 40, 30], dates = [day(20), null, day(3)]) => splitReceipts(SUM, ratio, dates)

test('받을 회차와 세금계산서 할 일을 한 번만 · 공급가 합이 계약과 같음', async () => {
  await assert.rejects(plan(rows()), /금액이 바뀌었습니다/)
  await db.exec(`insert into project_finances values('${P1}',${SUM})`)
  assert.equal((await plan(rows()))[0].n, 3)
  const pays = await all(`select stage,title,payee,amount::int a,vat::int v,due_date::text d,status,tax_invoice t,contract_type c,direction,requested_date r,created_by b from payments order by array_position(array['계약금 · 30%','중도금 · 40%','잔금 · 30%'],stage)`)
  assert.deepEqual(pays.map(p => [p.stage, p.title, p.d]), [['계약금 · 30%', '솔빛상사 계약금', day(20)], ['중도금 · 40%', '솔빛상사 중도금', null], ['잔금 · 30%', '솔빛상사 잔금', day(3)]])
  assert.equal(pays.reduce((n, p) => n + p.a - p.v, 0), SUM); assert.equal(pays.reduce((n, p) => n + p.v, 0), Math.round(SUM / 10))
  assert.ok(pays.every(p => p.status === '예정' && p.t === '미발행' && p.c === '세금계산서' && p.direction === '수금' && p.r === null && p.b === ME))
  const tasks = await all(`select title,due_date::text d,assignee_id who from tasks where origin_ref like 'invoice:%' order by due_date nulls last`)
  assert.deepEqual(tasks, [{ title: '세금계산서 발행 · 잔금', d: day(0), who: ME }, { title: '세금계산서 발행 · 계약금', d: day(13), who: ME }, { title: '세금계산서 발행 · 중도금', d: null, who: ME }])
  assert.deepEqual([await count('cards'), await count('notifications')], [0, 0])
  await assert.rejects(plan(rows()), /이미 있습니다/)
  await assert.rejects(plan(rows(), { by: MATE }), /이미 있습니다/)
  assert.equal(await count('payments'), 3)
  assert.equal((await as(ME, 'select project_invoice_tasks($1) n', [P1]))[0].n, 0)
})

test('틀린 금액 · 빈 회차 · AI · 손님은 만들지 못함 · 거래처가 없어도 됨', async () => {
  await db.exec(`insert into project_finances values('${P1}',${SUM}),('${P2}',${SUM})`)
  const bad = rows(); bad[0].amount += 1
  await assert.rejects(plan(bad), /합이 계약 금액과/)
  await assert.rejects(plan([]), /1개부터 12개/)
  await assert.rejects(plan(rows(), { contract: SUM - 1 }), /바뀌었습니다/)
  await assert.rejects(plan(rows(), { by: BOT }), /팀원만/)
  await db.exec('set role anon'); await assert.rejects(all('select project_receipts_create($1,1,$2)', [P1, '[]']), /permission denied/); await db.exec('reset role')
  assert.equal(await count('payments'), 0); assert.equal(await count('tasks'), 0)
  await plan(rows([100], [null]), { p: P2 })
  assert.deepEqual(await all('select title,stage,payee from payments'), [{ title: '발주처 일시불', stage: '일시불 · 100%', payee: null }])
})

test('이미 있던 회차에는 할 일만 · 발행하면 끝 · 취소 · 삭제하면 사라짐 · 날짜를 따라감', async () => {
  const pay = async (stage, more = {}) => { const r = { direction: '수금', project_id: P1, title: '솔빛', stage, amount: 1100, vat: 100, due_date: day(30), ...more }; return (await all(`insert into payments(${Object.keys(r)}) values(${Object.keys(r).map((_, i) => `$${i + 1}`)}) returning id`, Object.values(r)))[0].id }
  const a = await pay('잔금 · 50%'), b = await pay('잔금 · 50%'), c = await pay(null)
  await pay('선금', { status: '완료' }); await pay('선금', { tax_invoice: '발행' }); await pay('선금', { is_estimate: true }); await pay('외주', { direction: '지급' })
  assert.equal((await as(MATE, 'select project_invoice_tasks($1) n', [P1]))[0].n, 3)
  const of = async id => (await all(`select title,status,due_date::text d from tasks where origin_ref='invoice:'||$1`, [id]))[0]
  assert.deepEqual([(await of(a)).title, (await of(b)).title].sort(), ['세금계산서 발행 · 잔금', '세금계산서 발행 · 잔금 2'])
  assert.equal((await of(c)).title, '세금계산서 발행 · 솔빛')
  await all(`update payments set due_date=$2 where id=$1`, [a, day(40)]); assert.equal((await of(a)).d, day(33))
  await all(`update payments set tax_invoice='발행' where id=$1`, [a]); assert.equal((await of(a)).status, '완료')
  await all(`update payments set tax_invoice='미발행' where id=$1`, [a]); assert.equal((await of(a)).status, '할 일')
  await all(`update payments set status='취소' where id=$1`, [b]); assert.equal(await of(b), undefined)
  await all('delete from payments where id=$1', [c]); assert.equal(await of(c), undefined)
})
