// 외부 협업방: 읽음 · 초대 링크 두 기기 · 실시간 열쇠 · 요청 수 제한 · 휴대폰 알림 (20261231150000_collab_chat_reads.sql)
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const mig = f => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
const [ADMIN, STAFF, OUT, P, ROOM, ROOM2, B1, B2, G1, G2] = Array.from({ length: 10 }, () => randomUUID())
const h = c => c.repeat(64)
const q = async (t, a = []) => (await db.query(t, a)).rows
const as = async (uid, run) => {
  await db.exec(`set role authenticated; select set_config('test.uid', '${uid}', false)`)
  try { return await run() } finally { await db.exec(`reset role; select set_config('test.uid', '', false)`) }
}
const service = async run => { await db.exec('set role service_role'); try { return await run() } finally { await db.exec('reset role') } }
const redeem = (inv, ses, dev = '시험 기기') => service(async () => (await q('select public.collab_redeem($1,$2,$3) r', [inv, ses, dev]))[0].r)
const key = async id => (await q('select live_key from project_boards where id=$1', [id]))[0].live_key
const say = async (who, body, room = ROOM) => (await q(`insert into collab_messages(room_id,${who.g ? 'guest_id' : 'user_id'},body) values($1,$2,$3) returning id`, [room, who.g ?? who.u, body]))[0].id
const ring = async () => Number((await q('select count(*) n from private.pushed'))[0].n)

before(async () => {
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls;
  create schema private; create schema auth; create schema cron; create publication supabase_realtime;
  grant usage on schema auth, public to authenticated, anon, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid', true), '')::uuid$$;
  create table cron.job(name text primary key, at text, cmd text);
  create function cron.schedule(text, text, text) returns void language sql as $$insert into cron.job values($1,$2,$3) on conflict(name) do update set at = excluded.at$$;
  create table public.profiles(id uuid primary key, name text, active boolean default true, is_agent boolean default false, role text default 'member');
  create function public.is_active_member() returns boolean language sql stable security definer set search_path = '' as $$select exists(select 1 from public.profiles where id = auth.uid() and active)$$;
  create function public.set_updated_at() returns trigger language plpgsql as $$begin new.updated_at := now(); return new; end$$;
  create table public.projects(id uuid primary key, name text);
  create table public.tasks(id uuid primary key, created_by uuid);
  create table public.project_boards(id uuid primary key, project_id uuid, title text, scene jsonb default '{}', version int default 1, updated_by uuid, updated_at timestamptz default now());
  create table public.notifications(id bigint generated always as identity primary key, user_id uuid, kind text, title text, body text, link text, read_at timestamptz, held_at timestamptz, created_at timestamptz default clock_timestamp());
  create table public.usage_checks(key text primary key, area text, device text, who text, title text, steps text, expect text, path text, since date, sort int);
  create table private.pushed(body jsonb);
  create function private.push_send(p jsonb) returns void language sql as $$insert into private.pushed values(p)$$;
  create function private.notification_staff(p uuid) returns boolean language sql stable as $$select exists(select 1 from public.profiles where id = p and active and not is_agent and role <> 'admin')$$;`)
  for (const f of ['20261117210000_external_collab.sql', '20261118100000_collab_room_company.sql', '20261127233000_collab_room_boards.sql', '20261128090000_board_live_key.sql']) await db.exec(await mig(f))
  const sql = await mig('20261231150000_collab_chat_reads.sql')
  await db.exec(sql)
  await db.exec(sql) // 두 번 적용해도 같음
  // 운영과 같은 '되풀이 합치기'
  await db.exec(`create function private.merge_repeat() returns trigger language plpgsql as $$declare hit bigint; begin
    select id into hit from public.notifications where user_id = new.user_id and kind = new.kind and read_at is null and title = new.title limit 1;
    if hit is not null then update public.notifications set created_at = clock_timestamp(), body = new.body where id = hit; return null; end if; return new; end$$;
  create trigger notifications_merge_repeat before insert on public.notifications for each row execute function private.merge_repeat();
  create trigger notifications_push after insert on public.notifications for each row when (new.held_at is null) execute function private.push_on_notification();`)
  await db.query(`insert into profiles(id,name,active,role) values($1,'시험 대표',true,'admin'),($2,'시험 팀원',true,'member'),($3,'나간 사람',false,'member')`, [ADMIN, STAFF, OUT])
  await db.query(`insert into projects values($1,'시험')`, [P])
  await db.query(`insert into collab_rooms(id,project_id,title) values($1,$3,'시험 방'),($2,$3,'다른 방')`, [ROOM, ROOM2, P])
  await db.query(`insert into project_boards(id,project_id,title) values($1,$3,'가'),($2,$3,'나')`, [B1, B2, P])
  await db.query(`insert into collab_room_boards(room_id,board_id) values($1,$2)`, [ROOM, B1])
  await db.query(`insert into collab_guests(id,room_id,name) values($1,$3,'시험 손님'),($2,$4,'다른 손님')`, [G1, G2, ROOM, ROOM2])
})
after(() => db.close())

test('unread counts only guest messages after my mark, my own reply counts as read, closed rooms drop out', async () => {
  const a = await say({ g: G1 }, '하나'); await say({ g: G1 }, '둘'); await say({ u: ADMIN }, '팀원 글'); await say({ g: G2 }, '다른 방', ROOM2)
  const mine = async uid => Object.fromEntries((await as(uid, () => q('select * from public.collab_unread()'))).map(r => [r.room_id, r.unread]))
  assert.deepEqual(await mine(STAFF), { [ROOM]: 2, [ROOM2]: 1 })
  assert.deepEqual(await mine(ADMIN), { [ROOM2]: 1 })
  assert.deepEqual(await mine(OUT), {})
  await as(STAFF, () => db.query('insert into collab_staff_reads(room_id,user_id,upto) values($1,$2,$3)', [ROOM, STAFF, a]))
  assert.equal((await mine(STAFF))[ROOM], 1)
  await db.query('update collab_messages set deleted_at = now() where body = $1', ['둘'])
  assert.equal((await mine(STAFF))[ROOM], undefined)
  await db.query('update collab_rooms set closed_at = now() where id = $1', [ROOM2])
  assert.deepEqual(await mine(STAFF), {})
  await db.query('update collab_rooms set closed_at = null where id = $1', [ROOM2])
})

test('a staff mark never goes back, never passes the last message, clears my room notification, and is only mine', async () => {
  const top = await say({ g: G1 }, '셋')
  await db.query(`insert into notifications(user_id,kind,title,link) values($1,'멘션','외부 협업방 · 시험 손님','/projects?id=x&collab=${ROOM}'),($1,'멘션','외부 협업방 · 다른 손님','/projects?id=x&collab=${ROOM2}')`, [STAFF])
  const put = (uid, who, upto) => as(uid, () => db.query('insert into collab_staff_reads(room_id,user_id,upto) values($1,$2,$3) on conflict(room_id,user_id) do update set upto = excluded.upto', [ROOM, who, upto]))
  await put(STAFF, STAFF, 1)
  const now = async () => Number((await q('select upto from collab_staff_reads where user_id=$1', [STAFF]))[0].upto)
  const kept = await now()
  await put(STAFF, STAFF, 0); assert.equal(await now(), kept)
  await put(STAFF, STAFF, 999999); assert.equal(await now(), Number(top))
  assert.deepEqual((await q('select title from notifications where user_id=$1 and read_at is null', [STAFF])).map(r => r.title), ['외부 협업방 · 다른 손님'])
  await assert.rejects(put(STAFF, ADMIN, 1))
  await assert.rejects(put(OUT, OUT, 1))
  assert.equal((await as(ADMIN, () => q('select * from collab_staff_reads'))).length, 1)
  await assert.rejects(as(STAFF, () => db.query('delete from collab_staff_reads')))
})

test('one invite opens two devices of the same guest, never a third', async () => {
  await db.query(`insert into collab_links(guest_id,invite_hash,invite_expires_at) values($1,$2,now()+interval '14 days')`, [G1, h('a')])
  const one = await redeem(h('a'), h('1')), two = await redeem(h('a'), h('2')), three = await redeem(h('a'), h('3'))
  assert.equal(one.guest_id, G1); assert.equal(two.guest_id, G1); assert.equal(two.room_id, ROOM)
  assert.deepEqual(three, { ok: false, code: 'used' })
  const ls = await q('select session_hash,invite_hash,uses_left from collab_links where guest_id=$1 order by session_hash', [G1])
  assert.deepEqual(ls, [{ session_hash: h('1'), invite_hash: null, uses_left: 0 }, { session_hash: h('2'), invite_hash: null, uses_left: 0 }])
  // 다시 열리는 것은 3일 안에만
  await db.query(`insert into collab_links(guest_id,invite_hash,invite_expires_at) values($1,$2,now()+interval '14 days')`, [G1, h('b')])
  await redeem(h('b'), h('4'))
  await db.query(`update collab_links set redeemed_at = now() - interval '4 days' where session_hash=$1`, [h('4')])
  assert.equal((await redeem(h('b'), h('5'))).code, 'used')
  // 첫 기기를 끊으면(팀원) 남은 한 번도 못 씀 · 기간 지남 · 해제된 사람 · 닫힌 방
  const code = async (inv, sets) => { await db.query(`insert into collab_links(guest_id,invite_hash,invite_expires_at${sets.col ? ',' + sets.col : ''}) values($1,$2,now()+interval '${sets.d ?? '1 day'}'${sets.col ? ',now()' : ''})`, [sets.g ?? G1, h(inv)]); return (await redeem(h(inv), h('9'))).code }
  assert.equal(await code('c', { col: 'revoked_at' }), 'revoked')
  assert.equal(await code('d', { d: '-1 day' }), 'expired')
  await db.query('update collab_rooms set closed_at=now() where id=$1', [ROOM2])
  assert.equal(await code('e', { g: G2 }), 'closed')
  await db.query('update collab_rooms set closed_at=null where id=$1', [ROOM2])
  assert.equal((await redeem('x', h('9'))).code, 'bad')
})

test('server-only functions refuse staff and visitors', async () => {
  for (const role of ['authenticated', 'anon']) {
    await db.exec(`set role ${role}`)
    await assert.rejects(db.query('select public.collab_redeem($1,$2,$3)', [h('a'), h('b'), 'x']))
    await assert.rejects(db.query(`select public.collab_hit('k',1,60)`))
    if (role === 'anon') { await assert.rejects(db.query('select * from public.collab_unread()')); await assert.rejects(db.query('select * from public.collab_staff_reads')) }
    await db.exec('reset role')
  }
})

test('the live key changes when a guest is cut off, only for the boards of that room, and once on natural expiry', async () => {
  let last = await key(B1); const other = await key(B2)
  const moved = async what => { const k = await key(B1); assert.notEqual(k, last, what); assert.equal(k.length, 64); last = k }
  const same = async what => assert.equal(await key(B1), last, what)
  await db.query(`update collab_guests set name='이름만' where id=$1`, [G1]); await same('이름')
  await db.query(`update collab_guests set revoked_at=now() where id=$1`, [G1]); await moved('해제')
  await db.query(`update collab_guests set revoked_at=null where id=$1`, [G1]); await same('해제 풀기')
  await db.query(`update collab_rooms set closed_at=now() where id=$1`, [ROOM]); await moved('방 닫기')
  await db.query(`update collab_rooms set closed_at=null where id=$1`, [ROOM]); await same('다시 열기')
  await db.query(`update collab_links set revoked_at=now() where session_hash=$1`, [h('1')]); await moved('기기 끊기')
  await db.query(`update collab_guests set expires_at=now()-interval '1 minute' where id=$1`, [G1]); await moved('기간을 지난 날로')
  await db.exec('select private.collab_expire_cut()'); await same('이미 끊은 사람')
  await db.query(`update collab_guests set expires_at=now()+interval '30 days' where id=$1`, [G1])
  await db.exec('alter table collab_guests disable trigger collab_guests_cut')
  await db.query(`update collab_guests set expires_at=now()-interval '1 minute' where id=$1`, [G1])
  await db.exec('alter table collab_guests enable trigger collab_guests_cut')
  await db.exec('select private.collab_expire_cut()'); await moved('저절로 끝남')
  await db.exec('select private.collab_expire_cut()'); await same('한 번만')
  await db.query(`update collab_guests set expires_at=now()+interval '30 days' where id=$1`, [G1])
  assert.equal((await q('select cut_at from collab_guests where id=$1', [G1]))[0].cut_at, null)
  assert.equal(await key(B2), other)
  assert.equal((await q('select name from cron.job')).length, 1)
})

test('request limits count per key inside the window and open again after it', async () => {
  const hit = k => service(async () => (await q(`select public.collab_hit($1,3,60) ok`, [k]))[0].ok)
  assert.deepEqual([await hit('a'), await hit('a'), await hit('a'), await hit('a'), await hit('b')], [true, true, true, false, true])
  await db.exec(`update private.collab_hits set since = now() - interval '61 seconds'`)
  assert.equal(await hit('a'), true)
})

test('guest messages always leave a bell row; only the phone stays quiet for someone looking at the room', async () => {
  await db.exec('truncate private.pushed; truncate public.notifications cascade; truncate public.collab_staff_reads')
  const reply = () => db.query(`insert into notifications(user_id,kind,title,body,link) values($1,'멘션','외부 협업방 · 시험 손님','시험','/projects?id=${P}&collab=${ROOM}')`, [STAFF])
  const bell = async () => Number((await q('select count(*) n from notifications where user_id=$1 and read_at is null', [STAFF]))[0].n)
  // 팀원이 글을 쓰고 창을 닫음 → 10초 뒤 외부인이 답함: 종에는 반드시 남음
  await as(STAFF, () => db.query('insert into collab_staff_reads(room_id,user_id,upto) values($1,$2,0)', [ROOM, STAFF]))
  const lookedAt = s => db.exec(`alter table collab_staff_reads disable trigger collab_staff_reads_keep; update collab_staff_reads set at = now() - interval '${s} seconds'; alter table collab_staff_reads enable trigger collab_staff_reads_keep`)
  await lookedAt(10)
  await reply(); assert.equal(await bell(), 1); assert.equal(await ring(), 0)
  // 정말 보고 있으면 다음 확인 때 알림도 함께 읽음
  await as(STAFF, () => db.query('update collab_staff_reads set upto = 999999 where user_id=$1', [STAFF])); assert.equal(await bell(), 0)
  // 닫은 지 20초가 넘었으면 울림 (앞에서 안 울린 알림에 합쳐져도)
  await lookedAt(10); await reply(); assert.equal(await ring(), 0)
  await lookedAt(21); await reply(); assert.equal(await bell(), 1); assert.equal(await ring(), 1)
  // 다른 방을 보고 있는 것은 상관없음
  await db.exec('truncate private.pushed; truncate public.notifications cascade; truncate public.collab_staff_reads')
  await as(STAFF, () => db.query('insert into collab_staff_reads(room_id,user_id,upto) values($1,$2,0)', [ROOM2, STAFF]))
  await reply(); assert.equal(await ring(), 1)
})

test('guest messages ring the phone: first one, not every one in a burst, again five minutes after the last ring; other mentions stay quiet', async () => {
  await db.exec('truncate private.pushed; truncate public.notifications cascade; truncate public.collab_staff_reads')
  const send = (title, kind = '멘션') => db.query(`insert into notifications(user_id,kind,title,body,link) values($1,$2,$3,'시험','/x')`, [STAFF, kind, title])
  await send('김 팀장님이 나를 불렀습니다'); assert.equal(await ring(), 0)
  await send('외부 협업방 · 시험 손님'); assert.equal(await ring(), 1)
  // 1분마다 이어지는 글: 앞 글에서는 1분이지만, 마지막으로 울린 때에서 5분이 지나면 울림
  // 알림의 때도 함께 되돌림: 시험 DB 의 시계는 1000분의 1초 단위라, 같은 순간에 이어 넣으면 '더 새 글'로 보이지 않아 가끔 실패했음
  const back = min => db.exec(`update private.collab_rings set at = at - interval '${min} minutes'; update public.notifications set created_at = created_at - interval '${min} minutes'`)
  for (const n of [1, 1, 1, 1]) { await back(1); await send('외부 협업방 · 시험 손님'); assert.equal(await ring(), n) }
  await back(1.1); await send('외부 협업방 · 시험 손님'); assert.equal(await ring(), 2)
  await send('외부 협업방 · 시험 손님'); assert.equal(await ring(), 2)
  await db.exec(`update notifications set read_at = now()`)
  assert.equal(await ring(), 2)
  await send('새 결재', '승인'); assert.equal(await ring(), 3)
  const see = async (k, t, u) => (await q('select private.notification_must_see($1,$2,null,$3) v', [k, t, u]))[0].v
  assert.equal(await see('멘션', '외부 협업방 · 시험 손님', STAFF), true)
  assert.equal(await see('시스템', '외부 협업방 · 시험 손님', ADMIN), true)
  assert.equal(await see('시스템', '외부 협업방이 열렸습니다', STAFF), false)
  assert.equal(await see('할 일', '오늘 확인할 할 일 3개', STAFF), false)
})
