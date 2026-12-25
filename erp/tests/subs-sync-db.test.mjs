// 구독 자동 갱신 표 · 규칙 (DB 20261225170000)
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), MEMBER = randomUUID()
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema vault;create schema cron;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false);insert into profiles values('${ADMIN}','admin',true),('${MEMBER}','member',true);
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table notifications(user_id uuid,kind text,title text,body text,link text);
  create view vault.decrypted_secrets as select 'GDRIVE_SYNC_KEY' as name,'k' as decrypted_secret;
  create table cron.job(jobname text);create function cron.schedule(a text,b text,c text)returns bigint language sql as $$insert into cron.job values(a);select 1::bigint$$;
  create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int)returns bigint language sql as $$select 1::bigint$$;
  create table company_subscriptions(id uuid primary key default gen_random_uuid(),name text not null,company text not null default '공통',plan text not null default '',amount numeric(14,2) not null default 0,currency text not null default 'KRW',
    cycle text not null default '월',renew_on date,account text not null default '',pay_with text not null default '',used_by text not null default '',url text not null default '',memo text not null default '',active boolean not null default true,created_by uuid,created_at timestamptz default now(),updated_at timestamptz default now());
  alter table company_subscriptions enable row level security;create policy a on company_subscriptions for all to authenticated using((select is_admin()))with check((select is_admin()));
  grant usage on schema auth,public to authenticated,anon,service_role;grant all on company_subscriptions to authenticated,service_role;
  insert into company_subscriptions(name,cycle,currency,renew_on) values('Supabase (wkly-erp)','월','USD','2027-01-12'),('Figma Professional','연','USD','2027-11-29'),('Claude Pro (Anthropic)','연','KRW','2027-08-08'),('ChatGPT Pro','월','USD',null),
    ('도메인 thewklyn.com (Squarespace)','연','KRW','2027-11-17'),('thewklyn.com 도메인 (Squarespace · Google 결제)','연','KRW','2027-11-17');
  update company_subscriptions set amount=768 where name='Figma Professional';`)
  await db.exec(await readFile(new URL('../supabase/migrations/20261225170000_company_subs_sync.sql', import.meta.url), 'utf8'))
})
after(() => db.close())
async function as(role, user, sql, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
let n = 0
const ev = (key, kind, happened_on, o = {}) => ({ dedupe: [key, kind, happened_on, o.amount].join('|'), mail_id: `m${++n}`, key, service: key, sender: 'x', kind, happened_on, known: true, ...o })
const put = async (...e) => (await as('service_role', null, 'select company_sub_events_put($1) r', [JSON.stringify(e)]))[0].r
const sub = async key => (await db.query(`select *,renew_on::text renew,last_paid_on::text paid,ends_on::text ends from company_subscriptions where sync_key=$1`, [key])).rows[0]
const notes = async () => (await db.query('select * from notifications')).rows

test('확인된 결제가 금액 · 결제일을 바꾸고 두 번 들어가지 않음', async () => {
  const pay = ev('supabase', '결제', '2026-12-12', { amount: 35.13, currency: 'USD', cycle: '월' })
  assert.deepEqual(await put(pay), { new: 1, ask: 0, failed: 0 }); assert.equal((await put(pay)).new, 0)
  const s = await sub('supabase'); assert.deepEqual([Number(s.amount), s.paid, s.renew, s.manual_at], [35.13, '2026-12-12', '2027-01-12', null])
  await put(ev('figma', '결제', '2026-11-29', { amount: 192, currency: 'USD', cycle: '연' }))
  assert.equal(Number((await sub('figma')).amount), 192)
  assert.equal(Number((await db.query(`select prev_amount from company_sub_events where sync_key='figma'`)).rows[0].prev_amount), 768)
  await put(ev('figma', '결제', '2026-12-20', { amount: 9, currency: 'USD', cycle: '월' }))
  const f = await sub('figma'); assert.deepEqual([Number(f.amount), Number(f.last_paid_amount), f.renew], [192, 9, '2027-11-29'], '연 구독에 온 월 정산은 연 금액을 바꾸지 않음')
})
test('사람이 고친 값은 그보다 앞선 메일이 덮지 못하고, 뒤에 온 결제는 반영', async () => {
  await as('authenticated', ADMIN, `update company_subscriptions set amount=40 where sync_key='supabase'`)
  assert.ok((await sub('supabase')).manual_at)
  await put(ev('supabase', '결제', '2026-12-13', { amount: 11, currency: 'USD', cycle: '월' })); 
  await db.exec(`select set_config('app.subs_sync','1',false);update company_subscriptions set manual_at='2026-12-20' where sync_key='supabase';select set_config('app.subs_sync','',false)`)
  await put(ev('supabase', '결제', '2026-12-14', { amount: 12, currency: 'USD', cycle: '월' })); assert.equal(Number((await sub('supabase')).amount), 40)
  await put(ev('supabase', '결제', '2027-01-12', { amount: 25, currency: 'USD', cycle: '월' }))
  const s = await sub('supabase'); assert.deepEqual([Number(s.amount), s.renew, s.renew_source], [25, '2027-02-12', '계산'])
})
test('금액을 모르는 영수증은 지어내지 않고 확인할 것으로 · 고치면 지워짐', async () => {
  await put(ev('claude', '영수증', '2026-12-17')); let s = await sub('claude')
  assert.equal(Number(s.amount), 0); assert.match(s.check_note, /12\.17 영수증/)
  await as('authenticated', ADMIN, `update company_subscriptions set amount=100 where sync_key='claude'`); assert.equal((await sub('claude')).check_note, '')
})
test('새 구독은 아는 곳만 바로 넣고, 처음 보는 곳은 관리자가 고름', async () => {
  await db.exec('delete from notifications')
  const r = await put(ev('chatgpt-business', '새 구독', '2026-12-13', { service: 'ChatGPT Business', plan: 'Business', amount: 1200, currency: 'USD', cycle: '연' }), ev('mail:tool.io', '결제', '2026-12-14', { service: '도구', amount: 12, currency: 'USD', cycle: '월', known: false }))
  assert.deepEqual(r, { new: 2, ask: 1, failed: 0 })
  const g = await sub('chatgpt-business'); assert.deepEqual([g.name, Number(g.amount), g.renew, g.renew_source], ['ChatGPT Business', 1200, '2027-12-13', '계산'])
  assert.equal(await sub('mail:tool.io'), undefined)
  const [note] = await notes(); assert.equal(note.user_id, ADMIN); assert.doesNotMatch(note.title + note.body, /1200|\$|12\.00/)
  const [{ id }] = (await db.query(`select id from company_sub_events where state='확인 필요'`)).rows
  await assert.rejects(as('authenticated', MEMBER, 'select company_sub_event_decide($1,true)', [id]), /관리자만/)
  assert.equal((await as('authenticated', MEMBER, 'select * from company_sub_events')).length, 0)
  await as('authenticated', ADMIN, 'select company_sub_event_decide($1,true)', [id]); assert.equal(Number((await sub('mail:tool.io')).amount), 12)
  await put(ev('mail:no.io', '결제', '2026-12-14', { known: false })); const no = (await db.query(`select id from company_sub_events where state='확인 필요'`)).rows[0].id
  await as('authenticated', ADMIN, 'select company_sub_event_decide($1,false)', [no])
  assert.equal((await put(ev('mail:no.io', '결제', '2027-01-14', { known: false }))).ask, 0, '아니라고 한 곳은 다시 묻지 않음')
})
test('해지 예정은 끝나는 날 해지 · 다시 결제되면 되살림', async () => {
  await put(ev('chatgpt', '해지 예정', '2026-11-15', { next_on: '2099-01-01' })); let c = await sub('chatgpt'); assert.deepEqual([c.active, c.ends], [true, '2099-01-01'])
  await put(ev('chatgpt', '해지', '2026-12-13')); assert.equal((await sub('chatgpt')).active, false)
  await put(ev('chatgpt', '결제', '2026-12-20', { amount: 20, currency: 'USD', cycle: '월' })); c = await sub('chatgpt'); assert.equal(c.active, true); assert.match(c.check_note, /해지로/)
})
test('결제 메일이 안 오면 적어 두고 다음 회차는 계산한 날짜로', async () => {
  await db.exec(`select set_config('app.subs_sync','1',false);update company_subscriptions set last_paid_on=current_date-65,renew_on=current_date-35,check_note='' where sync_key='supabase';select set_config('app.subs_sync','',false);select private.company_subscription_tick()`)
  const s = await sub('supabase'); assert.match(s.check_note, /메일이 오지 않았습니다/); assert.equal(s.renew_source, '계산'); assert.ok(new Date(s.renew) >= new Date(new Date().toISOString().slice(0, 10)))
})
test('두 번 적힌 줄은 지우지 않고 합침 · 함수는 정해진 역할만', async () => {
  const m = (await db.query(`select active,merged_into from company_subscriptions where name='도메인 thewklyn.com (Squarespace)'`)).rows[0]; assert.equal(m.active, false); assert.ok(m.merged_into)
  await assert.rejects(as('authenticated', ADMIN, `select company_sub_events_put('[]')`), /permission denied/)
  await assert.rejects(as('anon', null, 'select company_subs_refresh()'), /permission denied/)
  await assert.rejects(as('authenticated', MEMBER, 'select company_subs_refresh()'), /관리자만/)
})
