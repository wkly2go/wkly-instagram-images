import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

// AI 없이 만든 릴스: 얼굴을 사람이 확인해야 배포 · 저절로 만든 것은 검수자에게 알림 · 확인한 멘트로 다시 만들기
const db = new PGlite()
const ADMIN = randomUUID(), LEAD = randomUUID(), MAKER = randomUUID(), KEY = 'wkly_' + 'a'.repeat(48)
const UNSEEN = '지나가는 방문객 얼굴이 남았는지 다시 확인하지 못했습니다. 완성본에서 한번 봐 주세요.'
const sql = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema storage;create schema cron;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false);
  insert into profiles values('${ADMIN}','admin',true,false),('${LEAD}','member',true,false),('${MAKER}','member',true,false);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create table notifications(id bigint generated always as identity,user_id uuid,kind text,title text,body text,link text);
  create function public.notify(p_user uuid,p_kind text,p_title text,p_body text,p_link text)returns bigint language sql security definer set search_path='' as $$insert into public.notifications(user_id,kind,title,body,link)values(p_user,p_kind,p_title,p_body,p_link)returning id$$;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(bucket_id text,name text,metadata jsonb,created_at timestamptz default now());alter table storage.objects enable row level security;
  grant usage on schema storage,auth,public to authenticated,anon,service_role;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table vault.secrets(id uuid primary key default gen_random_uuid(),name text,secret text);
  create view vault.decrypted_secrets as select name,secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(text,text,text)returns uuid language sql as $$insert into vault.secrets(secret,name)values($1,$2)returning id$$;
  create function vault.update_secret(uuid,text)returns void language sql as $$update vault.secrets set secret=$2 where id=$1$$;
  create table net.calls(id bigint generated always as identity,url text,body jsonb);
  create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 1000)returns bigint language sql as $$insert into net.calls(url,body)values(url,body)returning id$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table app_settings(key text primary key,value jsonb,updated_at timestamptz);create table studio_items(id uuid primary key default gen_random_uuid(),review_id uuid,revision int default 1,created_by uuid);
  create table trend_articles(home_review_id uuid,created_by uuid);create table popups(home_review_id uuid,item_review_id uuid,created_by uuid);create table interview_articles(home_review_id uuid,feed_review_id uuid,created_by uuid);
  create function private.db_calm()returns boolean language sql as $$select true$$;`)
  await db.exec((await sql('20261127160000_video_edit_jobs.sql')).split('-- 미리보기 보관함')[0])
  await db.exec('alter table public.video_edit_jobs add column removed_at timestamptz')
  for (const f of ['20261127161000_video_worker_token.sql', '20261223230000_video_script_review.sql', '20261224040000_reel_editor.sql', '20261224060000_reel_two_covers.sql', '20261222160000_content_reviews.sql']) await db.exec(await sql(f))
  await db.exec('alter table content_reviews add column if not exists removed_at timestamptz')
  for (const f of ['20261224070000_reel_publish.sql', '20261224080000_youtube_direct.sql', '20261225030000_feed_publish.sql', '20261226180000_auto_week.sql']) await db.exec(await sql(f))
  await db.exec('set check_function_bodies=off;' + await sql('20261227140000_feed_clip.sql') + ';set check_function_bodies=on')
  await db.exec(await sql('20261230190000_reel_manual.sql'))
  for (let i = 0; i < 2; i++) await db.exec(await sql('20261230220000_reels_without_ai.sql')) // 두 번 적용해도 같아야 함
  await db.query(`insert into private.video_worker_tokens(token_hash, name) values (encode(sha256(convert_to($1, 'UTF8')), 'hex'), 't')`, [KEY])
  await as(ADMIN, 'select content_review_roles_save($1,$2)', [[MAKER], [LEAD]])
})
after(() => db.close())
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const server = (q, args) => as(null, q, args, 'service_role'), one = async (q, a = []) => (await db.query(q, a)).rows[0]
const code = c => e => e.code === c, faces = e => e.code === '22023' && /방문객 얼굴이 모두 가려졌는지/.test(e.message)
const PLAN = { title: '시험', proxy: { made: new Date().toISOString() }, clips: [{ name: 'a', duration: 9 }], cover: { name: '시험', tags: [], lines: ['한 줄'] }, blocks: ['open', 'brand', 'space', 'space', 'close'].map(role => ({ role, say: '말이에요.', shots: [{ clip: 1, start: 0, seconds: 2 }] })) }
async function reel(look, plan = PLAN) {
  const { id: job } = await one("insert into video_edit_jobs(title,source_folder,status,created_by,look,plan,finished_at) values('시험 릴스','a/영상','완료',$1,$2,$3,now()) returning id", [MAKER, JSON.stringify(look), JSON.stringify(plan)])
  const [{ id }] = await server("select reel_review_save($1,$2,'시험 릴스','글',$4,10,$3) id", [job, MAKER, `drive-${randomUUID()}`, `${job}/v1/a.mp4`])
  await as(LEAD, "select content_review_decide($1,1,true,'')", [id])
  return { id, job }
}
const begin = id => server('select reel_publish_begin($1,1,$2,$3::jsonb)', [id, LEAD, '[{"service":"instagram"}]'])

test('직접 쓴 릴스와 얼굴을 다시 확인하지 못한 릴스는 검수자가 확인한 뒤에만 올라간다', async () => {
  for (const x of [await reel({ manual: true }), await reel({}, { ...PLAN, voice_note: UNSEEN }), await reel({}, { ...PLAN, research_note: `기사 없음. ${UNSEEN}` })]) {
    await assert.rejects(begin(x.id), faces)
    await assert.rejects(as(MAKER, 'select video_faces_ok($1)', [x.job]), code('42501'))
    await as(LEAD, 'select video_faces_ok($1)', [x.job])
    assert.equal((await one('select faces_ok_by b from video_edit_jobs where id=$1', [x.job])).b, LEAD)
    await begin(x.id)
  }
  await begin((await reel({ series: 'curation' })).id) // AI 가 얼굴까지 확인한 것은 그대로
})
test('완성본이 새로 만들어지면 앞의 확인은 치지 않고, 요청할 때 미리 적어 둔 확인도 치지 않는다', async () => {
  const x = await reel({ manual: true })
  await as(LEAD, 'select video_faces_ok($1)', [x.job])
  await db.query("update video_edit_jobs set finished_at = now() + interval '1 minute' where id=$1", [x.job])
  await assert.rejects(begin(x.id), faces)
  const { id } = await one("insert into video_edit_jobs(title,source_folder,status) values('대기','a','대기') returning id")
  await assert.rejects(as(LEAD, 'select video_faces_ok($1)', [id]), code('22023'))
  await assert.rejects(as(null, 'select video_faces_ok($1)', [id], 'anon'), code('42501'))
})
test('요청을 넣으면서 얼굴 확인을 미리 적어 둘 수 없다', async () => {
  await db.exec('grant select,insert on public.video_edit_jobs to authenticated')
  const put = (cols, vals) => as(MAKER, `insert into video_edit_jobs(title,source_folder,created_by${cols}) values('시험','a/영상','${MAKER}'${vals})`)
  await put('', '')
  await assert.rejects(put(',faces_ok_at', ",now() + interval '1 year'"), code('42501'))
  await assert.rejects(put(',faces_ok_by', `,'${LEAD}'`), code('42501'))
})
test('규칙이 생기기 전에 승인한 편은 막지 않는다', async () => {
  const x = await reel({ manual: true })
  await db.query("update content_reviews set decided_at = now() - interval '3 days' where id=$1", [x.id])
  await begin(x.id)
})
test('한 주 자리의 배포도 같은 확인을 거친다', async () => {
  const x = await reel({ manual: true })
  const { id } = await one("insert into auto_slots(day,hm,line,status,job_id) values((now() at time zone 'Asia/Seoul')::date + 1,'18:00','tips','확인 대기',$1) returning id", [x.job])
  const go = () => as(LEAD, "select auto_slot_approve($1,$2,'글','제목',array['instagram'])", [id, x.id])
  await assert.rejects(go(), faces)
  await as(LEAD, 'select video_faces_ok($1)', [x.job]); await go()
  assert.equal((await one('select status s from auto_slots where id=$1', [id])).s, '승인')
})
test('저절로 만든 릴스가 멘트를 기다리면 검수자에게, 사람이 요청한 것은 그 사람에게 알린다', async () => {
  const save = async by => {
    await db.exec('delete from notifications')
    const { id } = await one("insert into video_edit_jobs(title,source_folder,status,created_by,review_script) values('시험 릴스','a','편집 중',$1,true) returning id", [by])
    await db.query('select public.agent_video_script_save($1,$2,$3)', [KEY, id, JSON.stringify(PLAN)])
    return [id, (await db.query('select user_id,title,link from notifications')).rows]
  }
  const [id, auto] = await save(null)
  assert.deepEqual(auto, [{ user_id: LEAD, title: '멘트를 기다리는 릴스', link: `/review?m=video&reel=${id}` }])
  assert.deepEqual((await save(MAKER))[1].map(n => [n.user_id, n.title]), [[MAKER, '릴스 멘트 확인']])
})
test('지난 글로 다시 만들기: 완성본과, 확인한 멘트가 있는 실패한 요청만', async () => {
  const add = async (status, ok) => (await one("insert into video_edit_jobs(title,source_folder,status,created_by,look,plan,script_ok_at) values('시험','a',$1,$2,'{\"series\":\"curation\"}',$3,$4) returning id", [status, MAKER, JSON.stringify(PLAN), ok ? new Date().toISOString() : null])).id
  for (const id of [await add('완료', false), await add('실패', true)]) {
    const [{ n }] = await as(MAKER, 'select video_edit_again($1) n', [id])
    const made = await one('select status,parent_id,review_script,script_ok_at,plan from video_edit_jobs where id=$1', [n])
    assert.deepEqual([made.status, made.parent_id, made.review_script, made.script_ok_at, made.plan.blocks.length], ['멘트 확인', id, true, null, 5])
  }
  await assert.rejects(as(MAKER, 'select video_edit_again($1)', [await add('실패', false)]), code('22023'))
})
test('권한은 앞과 같다', async () => {
  const can = async (role, fn) => (await one('select has_function_privilege($1,$2,\'execute\') y', [role, fn])).y
  assert.deepEqual([await can('authenticated', 'public.reel_publish_begin(uuid,integer,uuid,jsonb)'), await can('service_role', 'public.reel_publish_begin(uuid,integer,uuid,jsonb)')], [false, true])
  assert.deepEqual([await can('anon', 'public.auto_slot_approve(uuid,uuid,text,text,text[])'), await can('authenticated', 'public.auto_slot_approve(uuid,uuid,text,text,text[])')], [false, true])
  assert.deepEqual([await can('authenticated', 'private.reel_faces_open(uuid)'), await can('anon', 'public.video_edit_again(uuid)')], [false, false])
})
