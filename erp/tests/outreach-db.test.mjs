// 섭외 자동화 DB: 줄 만들기 · 발송 조건 · 답을 허락과 인터뷰로 잇기 · 사람이 하는 일 (20261227040000)
import { before, after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), LEAD = randomUUID(), MAKER = randomUUID()
const DAY = n => new Date(Date.now() + 9 * 3600_000 + n * 86400_000).toISOString().slice(0, 10)
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema cron;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false);
  insert into profiles values('${ADMIN}','admin',true,false),('${LEAD}','member',true,false),('${MAKER}','member',true,false);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function private.review_person(p uuid)returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=p and active and not is_agent)$$;
  create table content_review_roles(one boolean primary key default true,makers uuid[],reviewers uuid[]);insert into content_review_roles values(true,'{}','{${LEAD}}');
  create table notifications(user_id uuid,title text,body text);
  create function public.notify(uuid,text,text,text,text)returns bigint language sql security definer set search_path='' as $$insert into public.notifications values($1,$3,$4)returning 1::bigint$$;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create function private.db_calm()returns boolean language sql as $$select true$$;
  create table called(act text);create function private.auto_week_call(text,text)returns bigint language sql as $$insert into public.called values($2)returning 7::bigint$$;
  create function private.review_is_reviewer(p uuid)returns boolean language sql stable as $$select p in ('${ADMIN}','${LEAD}')$$;
  create function private.popup_same(p text)returns text language sql immutable as $$select lower(regexp_replace(coalesce(p,''),'[[:space:]]+','','g'))$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table app_settings(key text primary key,value jsonb,updated_at timestamptz);
  create table acct_holidays(day date primary key);
  create table popups(id uuid primary key default gen_random_uuid(),doc jsonb,starts date,ends date,revision int not null default 1,permit text not null default '요청 전',permit_at timestamptz,permit_note text not null default '',links jsonb not null default '{}',updated_at timestamptz default now(),removed_at timestamptz);
  create table sales_interviews(id uuid primary key default gen_random_uuid(),brand text not null,event_name text,venue text,stage text,send_channel text,sent_on date,contact text,reply_channel text,replied_at timestamptz,image_use text,interview_ok text,mail_threads text[],source text,created_by uuid);
  create table auto_slots(id uuid primary key default gen_random_uuid(),day date,line text,status text,used text[],review_id uuid);
  create table auto_popups(slug text primary key,title text,start_on date);
  create table reel_posts(review_id uuid,service text,status text,url text,created_at timestamptz default now());
  create table private.sales_contact_suppressions(recipient text);
  create table brand_contacts(email text,opt_out boolean);
  create table private.sales_dm_inbound(mid text,username text,body text,received_at timestamptz);
  grant usage on schema public,auth to authenticated,service_role;`)
  const m = await readFile(new URL('../supabase/migrations/20261227060000_popup_outreach.sql', import.meta.url), 'utf8')
  // 시험은 언제 돌려도 같게: 요일과 시각 조건만 스위치로 바꿈(아래 '시각' 시험이 원문을 확인)
  const clock = "extract(isodow from v_now) > 5 or extract(hour from v_now) not in (10, 11)"
  assert.equal(m.split(clock).length, 2)
  const t = m.replace(clock, "coalesce(current_setting('t.shut',true),'')='1'")
  await db.exec(t)
  await db.exec(t) // 두 번 적용해도 같아야 함
  const after = await readFile(new URL('../supabase/migrations/20261228110000_tour_after_mail.sql', import.meta.url), 'utf8')
  assert.equal(after.split(clock).length, 2)
  for (let i = 0; i < 2; i++) await db.exec(after.replace(clock, "coalesce(current_setting('t.shut',true),'')='1'"))
  const only = await readFile(new URL('../supabase/migrations/20261230320000_outreach_tour_only.sql', import.meta.url), 'utf8')
  assert.equal(only.split(clock).length, 2)
  for (let i = 0; i < 2; i++) await db.exec(only.replace(clock, "coalesce(current_setting('t.shut',true),'')='1'"))
  const permit = await readFile(new URL('../supabase/migrations/20270101040000_schedule_permit.sql', import.meta.url), 'utf8')
  assert.equal(permit.split(clock).length, 2)
  for (let i = 0; i < 2; i++) await db.exec(permit.replace(clock, "coalesce(current_setting('t.shut',true),'')='1'"))
})
after(() => db.close())
beforeEach(() => db.exec("delete from auto_slots;delete from auto_popups;delete from reel_posts;delete from popups;delete from sales_interviews;delete from notifications;delete from brand_contacts;delete from private.sales_contact_suppressions;delete from acct_holidays;delete from called;update app_settings set value='{\"read\":true}' where key='auto_outreach'"))
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const server = (q, a) => as(null, q, a, 'service_role')
const code = c => e => e.code === c
const TOUR = 'https://www.instagram.com/p/base/'
const add = async (title, email = '', more = {}) => (await db.query('insert into popups(doc,starts,ends,permit,permit_note,links) values($1,$2,$3,$4,$5,$6) returning id', [JSON.stringify({ title, contact: email, venue: '가상홀' }), DAY(0), more.ends ?? DAY(20), more.permit ?? '요청 전', more.note ?? '', JSON.stringify(more.out ? {} : { tour: TOUR })])).rows[0].id
const seed = () => server('select outreach_seed() n').then(r => r[0].n)
const get = async id => (await db.query('select o.*, p.permit from popup_outreach o join popups p on p.id=o.popup_id where popup_id=$1', [id])).rows[0]
const write = async id => { await db.query("update popup_outreach set subject='제목',body=$2 where popup_id=$1", [id, '글 ' + TOUR]); return id }
const seen = async (...ids) => JSON.stringify(await Promise.all(ids.map(async i => { const { popup_id, email, subject, body } = await get(i); return { popup_id, email, subject, body } })))
const approve = async (user, ...ids) => (await as(user, 'select outreach_approve($1) r', [await seen(...ids)]))[0].r
// 누른 뒤 나갈 때가 된 것으로
const due = () => db.exec("update popup_outreach set send_at=now()-interval '1 minute' where send_at is not null")
const ready = async (title, email) => { const id = await add(title, email); await seed(); await write(id); await approve(LEAD, id); await due(); return id }
const take = () => server('select * from outreach_send_take()')
const reply = (id, seen, given, needs = '', stop = false) => server('select outreach_reply($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, [seen], '메일', JSON.stringify(given), '{}', '', needs, '답 요약', stop])
const set = (user, id, act, value = '', ask = '') => as(user, 'select outreach_set($1,$2,$3,$4)', [id, act, value, ask])

test('줄 만들기: 정해진 팝업과 곧 끝나는 팝업은 빼고, 따로 나가는 메일과 겹치지 않는다', async () => {
  const a = await add('가', 'a@ga.kr'), b = await add('나'), c = await add('다', '', { permit: '요청함' }), d = await add('라', 'd@ra.kr', { note: '12월 28일 10시 발송 예정' })
  for (const [t, more] of [['마', { permit: '필요 없음' }], ['바', { permit: '허락' }], ['사', { ends: DAY(3), out: true }]]) await add(t, '', more)
  assert.equal(await seed(), 4); assert.equal(await seed(), 0)
  assert.deepEqual([(await get(a)).stage, (await get(b)).stage, (await get(c)).stage], ['보낼 준비', '주소 찾기', '답 기다림'])
  assert.ok((await get(d)).hold_until)
  await db.query("update popups set permit='필요 없음' where id=$1", [a]); await seed()
  assert.equal((await get(a)).stage, '보류')
})
test('배포하기: 검수자가 본 그대로일 때만, 누르기 전에는 나가지 않는다', async () => {
  const id = await write((await (async () => { const x = await add('가', 'a@ga.kr'); await seed(); return x })()))
  assert.equal((await take()).length, 0) // 누르지 않은 것
  await assert.rejects(approve(MAKER, id), code('42501'))
  await assert.rejects(as(LEAD, 'select outreach_approve($1)', [JSON.stringify([{ popup_id: id, email: 'a@ga.kr', subject: '제목', body: '다른 글' }])]), code('22023'))
  await assert.rejects(as(LEAD, "select outreach_approve('[]')"), code('22023'))
  const r = await approve(LEAD, id), o = await get(id)
  assert.deepEqual([r.n, o.stage, o.approved_by], [1, '보낼 차례', LEAD]); assert.ok(o.send_at)
  await assert.rejects(approve(LEAD, id), code('22023')) // 두 번 누름
  await db.query("update popup_outreach set send_at=now()+interval '1 hour' where popup_id=$1", [id]); assert.equal((await take()).length, 0)
  await set(MAKER, id, 'back'); await due(); assert.deepEqual([(await get(id)).stage, (await take()).length], ['보낼 준비', 0])
  // 주소를 바꾸면 다시 확인받는다
  await approve(LEAD, id); await set(MAKER, id, 'email', 'b@ga.kr'); await due(); assert.deepEqual([(await get(id)).stage, (await take()).length], ['보낼 준비', 0])
})
test('나가는 때: 평일 10시대면 바로, 아니면 다음 평일 10시', async () => {
  await db.query("insert into acct_holidays values('2027-01-01')")
  const slot = async (at, hold = null) => (await db.query("select to_char(private.outreach_slot($1::timestamptz,$2::date) at time zone 'Asia/Seoul','MM-DD HH24:MI') s", [at, hold])).rows[0].s
  assert.deepEqual([await slot('2026-12-27T10:00+09'), await slot('2026-12-28T09:00+09'), await slot('2026-12-28T10:30+09'), await slot('2026-12-28T12:00+09'), await slot('2026-12-31T15:00+09'), await slot('2026-12-27T10:00+09', '2026-12-29')],
    ['12-28 10:00', '12-28 10:00', '12-28 10:30', '12-29 10:00', '01-04 10:00', '12-29 10:00'])
})
test('방문 희망일이 다가온 것은 날짜를 고쳐 다시 확인받는다', async () => {
  const id = await ready('가', 'a@ga.kr')
  await db.query('update popup_outreach set visit_on=$2 where popup_id=$1', [id, DAY(2)]); await seed()
  assert.deepEqual([(await get(id)).stage, (await get(id)).subject], ['보낼 준비', ''])
})
test('발송: 시각 밖이거나 쉬는 날이면 내주지 않는다', async () => {
  const id = await ready('가', 'a@ga.kr')
  await db.exec("select set_config('t.shut','1',false)")
  assert.equal((await take()).length, 0)
  await db.exec("select set_config('t.shut','',false)")
  await db.query('insert into acct_holidays values($1)', [DAY(0)]); assert.equal((await take()).length, 0)
  await db.exec('delete from acct_holidays')
  assert.equal((await take())[0].popup_id, id)
  assert.equal((await take()).length, 0) // 보내는 중인 것을 두 번 내주지 않음
  await server('select outreach_sent($1,$2,$3)', [id, 'm1', 't1'])
  assert.deepEqual([(await get(id)).stage, (await get(id)).permit], ['답 기다림', '요청함'])
  await assert.rejects(as(ADMIN, 'select * from outreach_send_take()'), code('42501'))
})
test('발송: 같은 주소 2주, 수신 거부, 하루 30통', async () => {
  const a = await ready('가', 'a@ga.kr'); await take(); await server('select outreach_sent($1,null,null)', [a])
  await ready('나', 'a@ga.kr'); assert.equal((await take()).length, 0)
  await db.exec("insert into brand_contacts values('b@na.kr',true);insert into private.sales_contact_suppressions values('c@da.kr')")
  await ready('다', 'b@na.kr'); await ready('라', 'c@da.kr'); assert.equal((await take()).length, 0)
  for (let i = 0; i < 31; i++) await ready('팝업' + i, `p${i}@x${i}.kr`)
  let n = 1
  for (; n < 40; n++) { const [r] = await take(); if (!r) break; await server('select outreach_sent($1,null,null)', [r.popup_id]) }
  assert.equal(n, 30)
})
test('멈춘 발송은 다시 보내지 않고 사람이 정한다', async () => {
  const id = await ready('가', 'a@ga.kr'); await take()
  await db.query("update popup_outreach set tried_at=now()-interval '11 minutes' where popup_id=$1", [id]); await seed()
  assert.equal((await get(id)).stage, '확인 필요'); assert.equal((await take()).length, 0)
  await set(MAKER, id, 'sent', '보냄'); assert.equal((await get(id)).stage, '답 기다림')
})
test('답: 허락은 이미지와 인터뷰로 이어지고, 같은 답을 두 번 적지 않는다', async () => {
  const id = await ready('가 @성수', 'a@ga.kr'); await take(); await server('select outreach_sent($1,$2,$3)', [id, 'm', 't'])
  await reply(id, 'r1', { image: '허락', interview: '허락', visit: '조건' }, '현장 취재: 조건 확인')
  let r = await get(id)
  assert.deepEqual([r.permit, r.image, r.visit, r.stage], ['허락', '허락', '조건', '확인 필요'])
  const iv = (await db.query('select * from sales_interviews')).rows
  assert.deepEqual([iv.length, iv[0].brand, iv[0].stage, iv[0].image_use], [1, '가', '답변', '가능'])
  await reply(id, 'r1', { image: '거절' }); assert.equal((await get(id)).image, '허락')
  assert.deepEqual((await db.query('select user_id from notifications')).rows, [{ user_id: LEAD }])
  await set(MAKER, id, 'answer', '허락', 'visit'); r = await get(id)
  assert.deepEqual([r.visit, r.stage, r.needs], ['허락', '답 옴', ''])
})
test('조건이 붙은 답은 허락이 아니고, 사람이 정한 것은 뒤집지 않는다', async () => {
  const a = await add('가', '', { permit: '요청함' }), b = await add('나', '', { permit: '요청함' }); await seed()
  await reply(a, 'r', { image: '조건' }, '확인'); assert.equal((await get(a)).permit, '요청함')
  await db.query("update popups set permit='거절' where id=$1", [b]); await reply(b, 'r', { image: '허락' }); assert.equal((await get(b)).permit, '거절')
})
test('되돌아온 메일과 연락 중단', async () => {
  const id = await ready('가', 'a@ga.kr'); await take(); await server('select outreach_sent($1,$2,$3)', [id, 'm', 't'])
  await server('select outreach_bounced($1,$2)', [id, ['b1']])
  assert.deepEqual([(await get(id)).stage, (await get(id)).permit], ['주소 없음', '요청 전'])
  await set(MAKER, id, 'email', 'New@ga.kr'); assert.deepEqual([(await get(id)).stage, (await get(id)).email], ['보낼 준비', 'new@ga.kr'])
  await write(id); await approve(LEAD, id); await due(); await take(); await server('select outreach_sent($1,$2,$3)', [id, 'm2', 't2'])
  await reply(id, 'r9', {}, '연락 중단', true); await ready('나', 'new@ga.kr'); assert.equal((await take()).length, 0)
})
test('사람이 하는 일과 권한', async () => {
  const id = await ready('가', 'a@ga.kr')
  await assert.rejects(set(MAKER, id, 'email', '틀린 주소'), code('22023'))
  await set(MAKER, id, 'hold'); assert.equal((await take()).length, 0)
  await set(MAKER, id, 'again'); assert.equal((await get(id)).stage, '보낼 준비')
  await assert.rejects(as(MAKER, 'select outreach_switch(true)'), code('42501'))
  await as(ADMIN, 'select outreach_switch(true)')
  const [{ d }] = await as(MAKER, 'select outreach_desk() d'); assert.deepEqual([d.read, d.can, d.admin, !!d.next], [true, false, false, true])
  await assert.rejects(as(MAKER, "update popup_outreach set stage='답 옴'"), code('42501'))
  await assert.rejects(as(null, 'select * from popup_outreach', [], 'anon'), code('42501'))
})
test('DM: 메일 주소가 없는 곳만 적고, 메일 하루 통수에 넣지 않는다', async () => {
  const id = await ready('다', 'c@da.kr')
  await assert.rejects(set(MAKER, id, 'dm', '글'), code('22023'))
  await db.query("update popup_outreach set stage='주소 없음', email='' where popup_id=$1", [id])
  await assert.rejects(set(MAKER, id, 'dm', '글'), code('22023')) // 인스타그램 주소가 없음
  await db.query(`update popups set doc = jsonb_set(doc,'{instagram}','"https://www.instagram.com/ganada/"') where id=$1`, [id])
  await set(MAKER, id, 'dm', '보낸 글')
  const r = await get(id); assert.deepEqual([r.stage, r.body, !!r.sent_at], ['답 기다림', '보낸 글', true])
  assert.equal((await db.query('select permit from popups where id=$1', [id])).rows[0].permit, '요청함')
  const [{ d }] = await as(MAKER, 'select outreach_desk() d'); assert.equal(d.today, 0)
})
test('팝업순례: 올린 피드의 팝업만, 올린 뒤에 준비하고 이미 물은 곳에는 다시 보내지 않는다', async () => {
  const URL_ = 'https://www.instagram.com/p/tour/', review = randomUUID(), out = { out: true }
  const a = await add('가 팝업', 'a@ga.kr', out), b = await add('나 팝업', 'b@na.kr', { ...out, ends: DAY(2) }), asked = await add('다 팝업', 'c@da.kr', { ...out, permit: '요청함' }), other = await add('라 팝업', 'd@ra.kr', out), yes = await add('마 팝업', 'e@ma.kr', { ...out, permit: '허락' })
  await seed(); assert.equal(await get(a), undefined); assert.equal((await get(asked)).stage, '답 기다림') // 순례에 없으면 준비하지 않음
  await db.query('insert into auto_popups values($1,$2,$3)', ['slug-a', '가팝업', DAY(0)])
  await db.query("insert into auto_slots(day,line,status,used,review_id) values($1,'tour','승인',$2,$3)", [DAY(0), ['slug-a', b, asked, yes], review])
  await db.query("insert into auto_slots(day,line,status,used) values($1,'tour','확인 대기',$2)", [DAY(0), ['다른 동네']])
  await seed(); await seed()
  assert.deepEqual([!!(await get(a)).after_on, !!(await get(b)).after_on, await get(other), await get(yes)], [true, true, undefined, undefined]) // 올릴 때까지 기다림
  assert.deepEqual(await server('select * from outreach_tour_week()'), [])
  await db.query("insert into reel_posts(review_id,service,status,url) values($1,'instagram','올림',$2)", [review, URL_]); await db.exec("update auto_slots set status='올림' where review_id is not null")
  await seed()
  const r = await get(a); assert.deepEqual([r.stage, r.after_on, /올린 곳/.test(r.note)], ['보낼 준비', null, true])
  assert.deepEqual((await server('select title, ready from outreach_tour_week() order by title')).map(x => [x.title, x.ready]), [['가 팝업', true], ['나 팝업', true], ['다 팝업', true], ['마 팝업', true]])
  await assert.rejects(as(MAKER, 'select * from outreach_tour_week()'), code('42501'))
  assert.deepEqual((await db.query("select doc->>'title' t from popups where links->>'tour'=$1 order by 1", [URL_])).rows.map(x => x.t), ['가 팝업', '나 팝업'])
  // 새 글을 쓴 뒤에는 되돌리지 않고, 사람이 배포해야 나감
  await db.query("update popup_outreach set pick='{\"talk\":true}',subject='제목',body='글 '||$1::text where popup_id in ($2,$3)", [URL_, a, b]); await seed()
  assert.match((await get(b)).body, /tour/); assert.ok((await get(b)).pick); assert.deepEqual(await take(), [])
  await approve(LEAD, b); await due(); await seed(); assert.deepEqual((await take()).map(x => x.popup_id), [b])
})
test('팝업순례: 같은 날 올릴 편이 남아 있으면 검색량을 견주지 않는다', async () => {
  const review = randomUUID(), a = await add('가 팝업', 'a@ga.kr', { out: true }), b = await add('나 팝업', '', { out: true })
  await db.query("insert into auto_slots(day,line,status,used,review_id) values($1,'tour','올림',$2,$3)", [DAY(0), [a], review]); await db.query("insert into reel_posts(review_id,service,status,url) values($1,'instagram','올림','https://www.instagram.com/p/x/')", [review])
  await db.query("insert into auto_slots(day,line,status,used) values($1,'tour','승인',$2)", [DAY(0), [b]])
  assert.deepEqual((await server('select title, ready from outreach_tour_week()')), [{ title: '가 팝업', ready: false }])
})
test('순례에 없는 팝업은 나가지 않고, 사람이 보류를 풀어 고른 곳만 나간다', async () => {
  const id = await ready('가 팝업', 'a@ga.kr'); await db.query("update popups set links='{}' where id=$1", [id]); assert.deepEqual(await take(), [])
  await set(MAKER, id, 'hold'); await set(MAKER, id, 'again'); assert.equal((await get(id)).by_hand, true)
  await write(id); assert.deepEqual(await take(), []); await approve(LEAD, id); await due(); assert.deepEqual((await take()).map(x => x.popup_id), [id])
})
test('DM: 물은 것만 적는다', async () => {
  for (const [talk, want] of [[false, ['image']], [true, ['image', 'interview']]]) {
    const id = await add(`가${talk} 팝업`); await seed()
    await db.query(`update popups set doc = jsonb_set(doc,'{instagram}','"https://www.instagram.com/ganada/"') where id=$1`, [id]); await db.query('update popup_outreach set pick=$2 where popup_id=$1', [id, JSON.stringify({ talk })])
    await set(MAKER, id, 'dm', '글'); assert.deepEqual((await get(id)).asks, want)
  }
})
test('찾은 팝업은 지운 것도 다시 넣지 않는다', async () => {
  const p = title => server('select outreach_popup_add($1,$2) id', [JSON.stringify({ title, start: DAY(1), end: DAY(30) }), '{}']).then(r => r[0].id)
  const id = await p('새 팝업'); assert.ok(id)
  await db.query('update popups set removed_at=now() where id=$1', [id]); assert.equal(await p('새팝업'), null)
})

test("팝업 스케줄 '허락하기': 검수자가 본 글 그대로 이미지 허락만 묻고, 취소할 수 있고, 두 번 나가지 않는다", async () => {
  const HOME = 'https://www.thewklyn.com/schedule/?bmode=view&idx=7', subject = '[더위클리] 가 팝업 이미지 사용 허가 요청', body = '안녕하세요. '.repeat(10) + HOME
  const home = async (title, more = {}) => { const id = await add(title, '', { out: true, ...more }); await db.query('update popups set links=$2 where id=$1', [id, JSON.stringify(more.links ?? { home: HOME })]); return id }
  const ask = (user, id, email = 'a@ga.kr', s = subject, b = body) => as(user, 'select popup_permit_mail($1,$2,$3,$4) at', [id, email, s, b])
  const no = (p, re) => assert.rejects(p, e => re.test(e.message))
  const id = await home('가 팝업', { ends: DAY(4) })
  await assert.rejects(ask(MAKER, id), code('42501')); await assert.rejects(ask(null, id), code('42501')); await assert.rejects(as(LEAD, 'select popup_permit_mail($1,$2,$3,$4)', [id, 'a@ga.kr', subject, body], 'anon'), code('42501'))
  await no(ask(LEAD, id, '주소'), /주소/); await no(ask(LEAD, id, 'a@ga.kr', subject, '안녕하세요. '.repeat(10)), /내용이 바뀌/)
  assert.ok((await ask(LEAD, id))[0].at)
  let r = await get(id); assert.deepEqual([r.stage, r.email, r.asks, r.subject, r.body, r.by_hand, r.approved_by], ['보낼 차례', 'a@ga.kr', ['image'], subject, body, true, LEAD])
  await no(ask(LEAD, id), /섭외 화면/)
  await seed(); assert.equal((await get(id)).body, body) // 예약이 글을 바꾸지 않음
  await set(LEAD, id, 'back'); await due(); assert.deepEqual(await take(), [])
  await ask(LEAD, id); await due()
  await no(ask(LEAD, await home('나 팝업')), /같은 주소/)
  assert.deepEqual((await take()).map(x => x.popup_id), [id]); assert.deepEqual(await take(), []) // 나흘 뒤 끝나도 이미지 허락은 물음
  await server('select outreach_sent($1,$2,$3)', [id, 'm1', 't1']); r = await get(id); assert.deepEqual([r.stage, r.permit], ['답 기다림', '요청함'])
  await no(ask(LEAD, id), /이미 요청/)
})
test("'허락하기'를 누를 수 없는 팝업", async () => {
  const HOME = 'https://www.thewklyn.com/schedule/?bmode=view&idx=8', body = '안녕하세요. '.repeat(10) + HOME
  const no = async (re, links, more = {}) => { const id = await add('가 팝업', '', { out: true, ...more }); await db.query('update popups set links=$2 where id=$1', [id, JSON.stringify(links)]); await assert.rejects(as(LEAD, 'select popup_permit_mail($1,$2,$3,$4)', [id, 'z@ga.kr', '[더위클리] 가', body]), e => re.test(e.message)); assert.equal(await get(id), undefined) }
  await no(/주소가 아직/, { home: 'https://www.thewklyn.com/schedule' }); await no(/섭외 화면/, { home: HOME, tour: TOUR }); await no(/이미 요청/, { home: HOME }, { permit: '거절' })
  await no(/따로 나갑니다/, { home: HOME }, { note: '허락 메일이 1월 4일 10시에 따로 나갑니다' }); await no(/끝나는 팝업/, { home: HOME }, { ends: DAY(-1) })
  await db.exec("insert into brand_contacts values('Z@ga.kr',true)"); await no(/연락하지 않기로/, { home: HOME })
})
