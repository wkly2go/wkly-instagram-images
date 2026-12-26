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
  for (const f of ['20261226110000_board_notes', '20261226150000_board_history_trash_comments', '20261226160000_board_styles_stars_links']) await db.exec(await readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'))
})
after(() => db.close())
async function as(user, sql, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const board = async title => (await db.query('insert into project_boards(title,created_by) values($1,$2) returning id', [title, KIM])).rows[0].id
const note = async (b, title, doc = []) => (await db.query('insert into board_notes(board_id,kind,title,doc,created_by) values($1,$2,$3,$4,$5) returning id', [b, '노트', title, JSON.stringify(doc), KIM])).rows[0].id
const link = href => [{ type: 'paragraph', content: [{ type: 'link', href, content: [{ type: 'text', text: '연결' }] }] }]

test('함께 쓰는 색: 팀원은 만들고 고치고, 지우기는 만든 사람과 관리자만', async () => {
  const add = (u, name, color = '#ff0000') => as(u, "insert into board_styles(kind,name,color,created_by) values('색',$1,$2,$3) returning id", [name, color, u])
  const [{ id }] = await add(KIM, '강조')
  await assert.rejects(add(KIM, ' 강조 '), /duplicate/)
  await assert.rejects(add(KIM, '이상한 값', 'red'), /check/)
  await assert.rejects(add(OUT, '나간 사람'))
  await assert.rejects(as(KIM, "insert into board_styles(kind,name,color,created_by) values('색','남의 이름','#000000',$1)", [LEE]))
  await assert.rejects(as(KIM, "insert into board_styles(kind,name,color,created_by) values('글자','글자인데 색','#000000',$1)", [KIM]), /check/)
  await as(LEE, "update board_styles set color='#00ff00' where id=$1", [id])
  assert.equal((await as(KIM, 'select color from board_styles'))[0].color, '#00ff00')
  await assert.rejects(as(LEE, 'update board_styles set created_by=$2 where id=$1', [id, LEE]), /permission/)
  assert.equal((await as(LEE, 'delete from board_styles where id=$1 returning id', [id])).length, 0)
  assert.equal((await as(OUT, 'select * from board_styles')).length, 0)
  await assert.rejects(as(null, 'select * from board_styles', [], 'anon'), /permission/)
  assert.equal((await as(ADMIN, 'delete from board_styles where id=$1 returning id', [id])).length, 1)
})
test('즐겨찾기: 나만 보이고, 남의 이름으로 못 넣고, 노트를 지우면 함께 사라짐', async () => {
  const n = await note(await board('ㄱ'), '노트')
  await as(KIM, 'insert into board_note_stars(user_id,note_id) values($1,$2)', [KIM, n])
  assert.equal((await as(KIM, 'select * from board_note_stars')).length, 1)
  assert.equal((await as(LEE, 'select * from board_note_stars')).length, 0)
  await assert.rejects(as(LEE, 'insert into board_note_stars(user_id,note_id) values($1,$2)', [KIM, n]))
  assert.equal((await as(LEE, 'delete from board_note_stars where note_id=$1 returning note_id', [n])).length, 0)
  await db.query('delete from board_notes where id=$1', [n])
  assert.equal((await db.query('select * from board_note_stars')).rows.length, 0)
})
test('휴지통에서 되살리면 별도 돌아옴 (노트 하나 · 보드째)', async () => {
  const b = await board('되살릴 보드'), n = await note(b, '별 단 노트')
  await as(KIM, 'insert into board_note_stars(user_id,note_id) values($1,$2)', [KIM, n])
  for (const [table, id] of [['board_notes', n], ['project_boards', b]]) {
    await db.query(`delete from ${table} where id=$1`, [id])
    assert.equal((await as(KIM, 'select * from board_note_stars')).length, 0)
    await assert.rejects(as(LEE, 'select stars from board_trash'), /permission/)
    await as(LEE, 'select board_trash_restore($1)', [id])
    assert.equal((await as(KIM, 'select * from board_note_stars')).length, 1)
  }
})
test('나를 연결한 노트: 노트와 보드를 가려서 찾고 자기 자신은 뺌', async () => {
  const a = await board('가'), b = await board('나'), n = await note(a, '대상')
  const l1 = await note(b, '노트를 연결', link(`https://x.test/board?id=${a}&note=${n}`)), l2 = await note(b, '보드를 연결', link(`https://x.test/board?id=${a}`))
  await note(a, '같은 보드 안', link(`https://x.test/board?id=${a}`))
  const back = (u, note = null, bd = null) => as(u, 'select id,board from board_note_backlinks($1,$2)', [note, bd])
  assert.deepEqual(await back(LEE, n), [{ id: l1, board: '나' }])
  assert.deepEqual((await back(LEE, null, a)).map(v => v.id), [l2])
  assert.equal((await back(LEE)).length, 0); assert.equal((await back(OUT, n)).length, 0)
  await assert.rejects(as(null, 'select * from board_note_backlinks($1,null)', [n], 'anon'), /permission/)
})
test('다시 적용해도 그대로', async () => { await db.exec(await readFile(new URL('../supabase/migrations/20261226160000_board_styles_stars_links.sql', import.meta.url), 'utf8')) })
