// 경영 계획 2단계 DB: 금액과 투자 · 결정은 관리자만, 팀원은 비율과 자기 담당 항목만
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const U = '00000000-0000-0000-0000-00000000000'
test('plan_items 권한 · plan_money 집계 · plan_rates 비율 · plan_goals_set', async () => {
  const db = new PGlite()
  await db.exec(`create role authenticated;create role anon;create schema auth;create schema private;grant usage on schema auth,private to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('t.uid',true),'')::uuid$$;
    create function is_active_member() returns boolean language sql stable as $$select coalesce(current_setting('t.role',true),'') in ('admin','member')$$;
    create function is_admin() returns boolean language sql stable as $$select coalesce(current_setting('t.role',true),'')='admin'$$;
    create table profiles(id uuid primary key);insert into profiles values('${U}1'),('${U}2');
    create table projects(id uuid primary key default gen_random_uuid(),code text,division text,deal_result text,deal_at timestamptz);
    create table project_finances(project_id uuid,contract_amount numeric);
    create table payments(project_id uuid,direction text,status text,is_estimate boolean default false,due_date date,paid_date date,amount numeric,vat numeric);
    create table tax_invoices(our_biz_no text,partner_biz_no text,direction text,write_date date,supply numeric,created_at timestamptz default now());
    create table app_settings(key text primary key,value jsonb);
    create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
    insert into projects values('${U}a','PJ1','AR','수주','2027-01-31 16:00+00'),('${U}b','PJ2','RS','수주','2026-12-31 16:00+00');
    insert into project_finances values('${U}a',700);
    insert into payments values('${U}a','수금','완료',false,null,'2027-01-10',110,10),('${U}a','수금','청구',false,'2027-01-20',null,220,20),('${U}a','수금','취소',false,'2027-01-20',null,999,0),('${U}b','지급','예정',true,'2027-01-20',null,999,0);
    insert into tax_invoices values('302-88-02334','999-99-99999','매출','2027-01-05',300),('302-88-02334','218-87-03900','매출','2027-01-06',100),('302-88-02334','1','매입','2027-01-07',5000),('302-88-02334','1','매출','2026-12-07',5000);
    insert into app_settings values('business_goals_2027','{"wkly_revenue_krw":1000,"arterior_revenue_krw":1000,"priority":"keep"}');`)
  const sql = await readFile(new URL('../supabase/migrations/20270102190000_plan_money_items.sql', import.meta.url), 'utf8')
  await db.exec(sql)
  await db.exec(sql) // 다시 실행해도 같음
  const as = async (role, n, q) => {
    await db.exec(`set role authenticated;select set_config('t.role','${role}',false),set_config('t.uid','${U}${n}',false)`)
    try { return (await db.query(q)).rows } finally { await db.exec('reset role') }
  }
  const admin = q => as('admin', 1, q), staff = q => as('member', 2, q)

  await admin(`insert into plan_items(kind,title,stage,amount) values('투자','가','준비',5)`)
  await admin(`insert into plan_items(kind,title,stage) values('결정','나','대기')`)
  await admin(`insert into plan_items(kind,title,stage,owner_id) values('아이템','다','구상','${U}2'),('아이템','라','구상','${U}1')`)
  assert.deepEqual((await staff('select title from plan_items order by title')).map(r => r.title), ['다', '라'])
  assert.equal((await admin('select 1 from plan_items')).length, 4)
  assert.equal((await as('none', 2, 'select 1 from plan_items')).length, 0)
  assert.equal((await staff(`update plan_items set stage='검증' where title='다' returning 1`)).length, 1)
  assert.equal((await staff(`update plan_items set stage='검증' where title='라' returning 1`)).length, 0)
  await assert.rejects(staff(`update plan_items set kind='투자',stage='준비' where title='다'`))
  // 관리자 전용 계획에서 온 항목은 담당자라도 못 보고, 팀원이 스스로 켜거나 끌 수 없음
  await admin(`insert into plan_items(kind,title,stage,owner_id,admin_only) values('아이템','숨김','구상','${U}2',true)`)
  assert.equal((await staff(`select 1 from plan_items where title='숨김'`)).length, 0)
  assert.equal((await staff(`update plan_items set admin_only=false where title='숨김' returning 1`)).length, 0)
  await assert.rejects(staff(`update plan_items set admin_only=true where title='다'`))
  assert.equal((await admin(`delete from plan_items where title='숨김' returning 1`)).length, 1)
  await assert.rejects(staff(`insert into plan_items(kind,title,stage) values('아이템','마','구상')`))
  assert.equal((await staff(`delete from plan_items where title='다' returning 1`)).length, 0)
  await assert.rejects(admin(`insert into plan_items(kind,title,stage,amount) values('아이템','바','구상',5)`))
  await assert.rejects(admin(`insert into plan_items(kind,title,stage) values('아이템','바','납입')`))

  await assert.rejects(staff('select plan_money(2027)'), /관리자만/)
  const m = (await admin('select plan_money(2027) v'))[0].v
  assert.deepEqual(m.sales, [{ co: 'AR', m: 1, sum: 400, inner: 100 }])
  assert.deepEqual(m.files.map(f => [f.co, f.n, f.last]), [['AR', 3, '2027-01-07']])
  assert.deepEqual(m.paid, [{ co: 'AR', m: 1, sum: 100, n: 1 }])
  assert.deepEqual(m.open, [{ co: 'AR', dir: '수금', due: '2027-01-20', n: 1, sum: 220 }])
  // 한국 시각으로 달을 나눔: 1/31 16시(UTC)는 2월, 12/31 16시는 1월
  assert.deepEqual(m.deals.map(d => [d.co, d.m, d.n, d.blank]).sort(), [['AR', 2, 1, 0], ['TW', 1, 1, 1]])

  assert.deepEqual((await staff('select plan_rates(2027) v'))[0].v, { TW: null, AR: 40, ALL: null })
  await assert.rejects(as('none', 2, 'select plan_rates(2027)'))
  await assert.rejects(staff(`select plan_goals_set(2027,'{"inner_revenue_krw":1}')`), /관리자만/)
  await assert.rejects(admin(`select plan_goals_set(2027,'{"priority":"x"}')`))
  await assert.rejects(admin(`select plan_goals_set(2027,'{"wkly_quarters":[1,2]}')`))
  await admin(`select plan_goals_set(2027,'{"inner_revenue_krw":500,"quarters_set":true}')`)
  await db.exec(`insert into tax_invoices values('218-87-03900','1','매출','2027-02-05',200)`)
  assert.deepEqual((await staff('select plan_rates(2027) v'))[0].v, { TW: 20, AR: 40, ALL: 33 }) // (200+400-100)/(2000-500)
  assert.equal((await db.query(`select value->>'priority' p from app_settings`)).rows[0].p, 'keep')
})
