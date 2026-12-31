import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), KIM = randomUUID(), LEE = randomUUID(), OUT = randomUUID(), PROJ = randomUUID()
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;grant usage on schema auth to authenticated;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,name text,role text,active boolean,is_agent boolean default false);
  insert into profiles values('${ADMIN}','대표','admin',true,false),('${KIM}','김하나','member',true,false),('${LEE}','이두리','member',true,false),('${OUT}','나간이','member',false,false);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create table notifications(id bigint generated always as identity,user_id uuid,kind text,title text,body text,link text);
  create function public.notify(p_user uuid,p_kind text,p_title text,p_body text,p_link text)returns bigint language sql security definer set search_path='' as $$insert into public.notifications(user_id,kind,title,body,link) values(p_user,p_kind,p_title,p_body,p_link) returning id$$;
  create table projects(id uuid primary key,name text);insert into projects values('${PROJ}','시험 프로젝트');
  create table approvals(id uuid primary key);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table project_boards(id uuid primary key default gen_random_uuid(),project_id uuid references projects(id) on delete set null,title text not null default '새 보드',scene jsonb not null default '{"elements":[],"files":{}}',version int not null default 1,created_by uuid,updated_by uuid,created_at timestamptz default now(),updated_at timestamptz default now(),is_template boolean default false,guest_editor text,live_key text default 'k');
  alter table project_boards enable row level security;
  create policy s on project_boards for select to authenticated using(public.is_active_member());create policy d on project_boards for delete to authenticated using(created_by=auth.uid() or public.is_admin());create policy u on project_boards for update to authenticated using(public.is_active_member());
  grant select,update,delete on project_boards,projects to authenticated;
  create function public.board_live_count(b project_boards)returns int language sql stable as $$select count(*)::int from jsonb_array_elements(b.scene->'elements') e where coalesce(e->>'isDeleted','false')<>'true'$$;`)
  for (const f of ['20261226110000_board_notes', '20261226150000_board_history_trash_comments', '20261231160000_guest_board_versions']) await db.exec(await readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'))
})
after(() => db.close())
async function as(user, sql, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const T = (id, text, version = 1, more = {}) => ({ id, type: 'text', text, version, versionNonce: 1, ...more })
const scene = (...els) => JSON.stringify({ elements: els, files: { f1: { id: 'f1' } } })
const board = async (sc, by = KIM) => (await db.query('insert into project_boards(title,scene,created_by,updated_by,project_id) values($1,$2,$3,$3,(select id from projects where id=$4)) returning id', ['시험 보드', sc, by, PROJ])).rows[0].id
const save = (user, id, sc) => as(user, 'update project_boards set scene=$2,version=version+1,updated_by=$3,updated_at=now() where id=$1', [id, sc, user])
const kept = async id => (await db.query('select * from board_versions where item_id=$1 order by id desc', [id])).rows
const get = async id => (await db.query('select * from project_boards where id=$1', [id])).rows[0]

test('지난 모습: 처음 바뀔 때 남고, 곧바로 또 바뀌면 안 남고, 절반 넘게 사라지면 바로 남음', async () => {
  const id = await board(scene(T('a', '1'), T('b', '2'), T('c', '3'), T('d', '4')))
  await save(KIM, id, scene(T('a', '1', 2), T('b', '2'), T('c', '3'), T('d', '4')))
  assert.equal((await kept(id)).length, 1)
  assert.equal((await kept(id))[0].saved_name, '김하나')
  await save(KIM, id, scene(T('a', '1', 3), T('b', '2'), T('c', '3'), T('d', '4')))
  assert.equal((await kept(id)).length, 1)
  await save(KIM, id, scene(T('a', '1', 3), T('b', '2', 2, { isDeleted: true }), T('c', '3', 2, { isDeleted: true }), T('d', '4', 2, { isDeleted: true })))
  assert.equal((await kept(id)).length, 2)
})
test('되돌리기: 지금 모습을 먼저 남기고, 요소 버전이 지금 것보다 높고, 새로 생긴 것은 지운 것으로', async () => {
  const id = await board(scene(T('a', '처음', 1), T('b', '둘')))
  await save(KIM, id, scene(T('a', '바뀜', 9), T('n', '새것', 4)))
  const v = (await kept(id))[0]
  await assert.rejects(as(OUT, 'select board_version_restore($1)', [v.id]))
  await assert.rejects(as(null, 'select board_version_restore($1)', [v.id], 'anon'))
  await as(LEE, 'select board_version_restore($1)', [v.id])
  const now = await get(id), e = k => now.scene.elements.find(x => x.id === k)
  assert.equal(e('a').text, '처음'); assert.ok(e('a').version > 9)
  assert.equal(e('b').text, '둘')
  assert.equal(e('n').isDeleted, true); assert.ok(e('n').version > 4)
  assert.equal(now.version, 3); assert.equal(now.updated_by, LEE)
  assert.equal((await kept(id))[0].data.elements[0].text, '바뀜')
})
test('지난 모습은 한 보드에 20개까지', async () => {
  const id = await board(scene(T('a', '1')))
  for (let i = 0; i < 25; i++) { await db.query("update board_versions set kept_at=now()-interval '1 hour' where item_id=$1", [id]); await save(KIM, id, scene(T('a', String(i), i + 2))) }
  assert.equal((await kept(id)).length, 20)
})
const guestSave = (id, sc) => db.query("update project_boards set scene=$2,version=version+1,updated_by=null,guest_editor='시험 손님',updated_at=now() where id=$1", [id, sc])
const four = i => scene(T('a', `가${i}`, i + 2), T('b', '2'), T('c', '3'), T('d', '4')), one = i => scene(T('a', `나${i}`, i + 2))
test('외부인이 4개 · 1개를 되풀이해 40번 저장해도 팀원이 만든 모습이 남고, 외부인 것은 3분에 하나까지만', async () => {
  const id = await board(scene(T('a', '팀원 글'), T('b', '2'), T('c', '3'), T('d', '4')))
  for (let i = 0; i < 40; i++) await guestSave(id, i % 2 ? four(i) : one(i))
  let v = await kept(id)
  assert.equal(v.length, 1); assert.equal(v[0].saved_by, KIM); assert.equal(v[0].data.elements[0].text, '팀원 글')
  // 4분씩 쉬어 가며 40번이어도 개수는 20 + 팀원 것 하나
  for (let i = 0; i < 40; i++) { await db.query("update board_versions set kept_at=kept_at-interval '4 minutes' where item_id=$1", [id]); await guestSave(id, i % 2 ? four(i) : one(i)) }
  v = await kept(id)
  assert.equal(v.length, 21)
  assert.deepEqual(v.filter(x => x.saved_by).map(x => x.data.elements[0].text), ['팀원 글'])
})
test('외부인이 아주 큰 버전 · 틀린 버전을 넣어도 되돌리기가 됨', async () => {
  const id = await board(scene(T('a', '처음'), T('b', '둘')))
  await guestSave(id, scene(T('a', '바뀜', 3e9), T('b', '둘', 1.5), T('n', '새것', 3e9), T('m', '수가 아님', 'x')))
  await as(LEE, 'select board_version_restore($1)', [(await kept(id))[0].id])
  const now = await get(id), e = k => now.scene.elements.find(x => x.id === k)
  assert.equal(e('a').text, '처음'); assert.equal(e('n').isDeleted, true)
  for (const x of now.scene.elements) assert.ok(Number.isInteger(x.version) && x.version <= 1_000_100_000, String(x.version))
  await as(LEE, 'select board_version_restore($1)', [(await kept(id))[0].id])
  assert.equal((await get(id)).scene.elements.find(x => x.id === 'a').text, '바뀜')
})
test('휴지통: 보드를 지우면 노트 · 댓글까지 담기고 그대로 되살아남 · 알림은 다시 안 감', async () => {
  const id = await board(scene(T('a', '글')))
  const n = (await as(KIM, 'insert into board_notes(board_id,title,doc,created_by) values($1,$2,$3,$4) returning id', [id, '회의', JSON.stringify([{ id: 'x', type: 'paragraph', content: [{ type: 'text', text: '바닥재 견적' }] }]), KIM]))[0].id
  const c = (await as(KIM, 'insert into board_comments(board_id,x,y,body,author_id) values($1,1,2,$2,$3) returning id', [id, '@이두리 여기 봐 주세요', KIM]))[0].id
  await as(LEE, 'insert into board_comments(board_id,parent_id,body,author_id) values($1,$2,$3,$4)', [id, c, '봤습니다', LEE])
  const bell = (await db.query('select user_id,title,link from notifications order by id')).rows
  assert.deepEqual(bell.map(b => b.user_id), [LEE, KIM])
  assert.match(bell[0].title, /언급/); assert.match(bell[1].title, /답글/); assert.match(bell[1].link, new RegExp(c))
  assert.equal((await as(LEE, 'delete from project_boards where id=$1 returning id', [id])).length, 0)
  await as(KIM, 'delete from project_boards where id=$1', [id])
  assert.equal(await get(id), undefined)
  assert.deepEqual((await as(LEE, 'select kind,title from board_trash')).map(r => r.kind), ['board'])
  await assert.rejects(as(LEE, 'select data from board_trash'))
  await db.query('delete from projects where id=$1', [PROJ])
  await as(LEE, 'select board_trash_restore($1)', [id])
  const back = await get(id)
  assert.equal(back.scene.elements[0].text, '글'); assert.equal(back.project_id, null)
  assert.equal((await db.query('select id from board_notes where id=$1', [n])).rows.length, 1)
  assert.equal((await db.query('select id from board_comments where board_id=$1', [id])).rows.length, 2)
  assert.equal((await db.query('select count(*)::int n from notifications')).rows[0].n, 2)
  assert.equal((await as(LEE, 'select id from board_trash')).length, 0)
  await as(KIM, 'delete from board_notes where id=$1', [n])
  assert.equal((await as(LEE, 'select kind from board_trash'))[0].kind, 'note')
  await as(LEE, 'select board_trash_restore($1)', [n])
  assert.equal((await db.query('select title from board_notes where id=$1', [n])).rows[0].title, '회의')
})
test('찾기: 보드 안의 글과 노트 글까지 · 지운 글은 안 나옴 · % 는 글자 그대로', async () => {
  await board(scene(T('a', '대리석 카운터'), T('b', '옛날 간판', 2, { isDeleted: true })))
  assert.equal((await as(LEE, "select * from board_search('대리석')"))[0].kind, '보드')
  assert.match((await as(LEE, "select * from board_search('바닥재')"))[0].snippet, /바닥재 견적/)
  assert.equal((await as(LEE, "select * from board_search('옛날')")).length, 0)
  assert.equal((await as(LEE, "select * from board_search('%%')")).length, 0)
  assert.equal((await as(OUT, "select * from board_search('대리석')")).length, 0)
})
test('댓글: 남의 글을 고치거나 지우지 못하고, 해결 표시는 누구나', async () => {
  const id = await board(scene(T('a', 'ㄱ')))
  const c = (await as(KIM, 'insert into board_comments(board_id,body,author_id) values($1,$2,$3) returning id', [id, '확인', KIM]))[0].id
  await assert.rejects(as(LEE, "update board_comments set body='바꿈' where id=$1", [c]))
  await assert.rejects(as(LEE, 'insert into board_comments(board_id,body,author_id) values($1,$2,$3)', [id, '사칭', KIM]))
  assert.equal((await as(LEE, 'delete from board_comments where id=$1 returning id', [c])).length, 0)
  assert.equal((await as(LEE, 'update board_comments set resolved_at=now(),resolved_by=$2 where id=$1 returning id', [c, LEE])).length, 1)
})
