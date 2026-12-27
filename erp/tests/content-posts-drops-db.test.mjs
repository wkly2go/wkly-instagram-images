// 배포한 매체 · 링크 기록과 '드랍한 게시물은 일주일 뒤 삭제' (DB 20261225020000)
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), LEAD = randomUUID(), MAKER = randomUUID(), OTHER = randomUUID(), AI = randomUUID()
const HOME = 'https://www.thewklyn.com/POPUP-ITEMS/?bmode=view&idx='
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema storage;create schema cron;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false);
  insert into profiles values('${ADMIN}','admin',true,false),('${LEAD}','member',true,false),('${MAKER}','member',true,false),('${OTHER}','member',true,false),('${AI}','member',true,true);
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
  create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 1000)returns bigint language sql as $$select 1::bigint$$;
  create table clients(id uuid primary key);create table contacts(id uuid primary key,client_id uuid);create table projects(id uuid primary key,client_id uuid,division text);
  create table marketing_campaigns(id uuid primary key,document jsonb);
  create table mail_index(id text primary key,thread_id text,from_addr text,from_name text,labels text[],subject text,sent_at timestamptz,synced_at timestamptz);
  create function public.agent_token_check(text,text)returns uuid language sql as $$select null::uuid$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  for (const f of ['20261222160000_content_reviews', '20261222170000_content_studio', '0113_sales_pipeline', '0114_growth_workspace', '0117_growth_approval_context', '20261117130000_growth_instagram_publish', '20261127160000_video_edit_jobs', '20261223220000_content_trash', '20261224010000_studio_templates', '20261224070000_reel_publish', '20261224080000_youtube_direct', '20261225010000_studio_versions', '20261225020000_studio_posts_drops'])
    await db.exec(await readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'))
  await db.exec('set check_function_bodies=off;' + await readFile(new URL('../supabase/migrations/20261227140000_feed_clip.sql', import.meta.url), 'utf8') + ';set check_function_bodies=on')
  await as(ADMIN, 'select content_review_roles_save($1,$2)', [[MAKER], [LEAD]])
})
after(() => db.close())
async function as(user, sql, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const code = c => e => e.code === c
const q = async (sql, args = []) => (await db.query(sql, args)).rows
const row = async (table, id) => (await q(`select * from ${table} where id=$1`, [id]))[0]
const put = (user, kind, id) => as(user, 'select content_trash_put($1,$2)', [kind, id])
const back = (user, kind, id) => as(user, 'select content_trash_restore($1,$2)', [kind, id])
const list = user => as(user, 'select * from content_drop_list()')
const due = async () => (await as(null, 'select content_drop_due() d', [], 'service_role'))[0].d
const done = (kind, id) => as(null, "select content_drop_done($1,$2,'{}')", [kind, id], 'service_role')
/** 드랍한 지 n일 된 것으로 (기능이 켜진 날도 함께 앞으로) */
const age = async (table, id, days) => { await q(`update ${table} set removed_at=now()-make_interval(days=>$2) where id=$1`, [id, days]); await q("update private.content_drop_start set since=now()-interval '60 days'") }
const video = async (status = '완료', parent = null, ago = 0) => (await q("insert into video_edit_jobs(created_by,title,source_folder,status,parent_id,result_path,preview_path,created_at) values($1,'영상','폴더',$2,$3,'촬영/편집본/영상_261224-1200.mp4','previews/x.mp4',now()-make_interval(hours=>$4)) returning id", [MAKER, status, parent, ago]))[0].id
const review = async (status = '승인', job = null, by = MAKER, folder = null) => (await q("insert into content_reviews(id,title,kind,status,created_by,reel_job_id,drive_folder_id,posted_at) values($1,'완성본','릴스',$2::text,$3,$4,$5,case when $2::text='게시함' then now() end) returning id", [randomUUID(), status, by, job, folder]))[0].id
const record = async p => (await q('select private.content_posted_record($1::jsonb) id', [JSON.stringify({ by: ADMIN, posted_at: '2026-12-01T00:00:00Z', ...p })]))[0].id
const links = id => q('select media,url,label from content_posts where review_id=$1 order by url', [id])

test('개발실에서 올린 글 묶음: 한 항목에 매체와 링크로 남고, 다시 적어도 늘지 않음', async () => {
  const p = { title: '팝업 아이템 시험', kind: '홈페이지', links: [{ url: `${HOME}1`, label: '하나' }, { url: `${HOME}2`, label: '둘' }] }
  const id = await record(p)
  assert.equal((await row('content_reviews', id)).status, '게시함')
  assert.equal(await record(p), id)
  // 나중에 인스타그램에도 올렸으면 같은 항목에 더해짐
  assert.equal(await record({ ...p, links: [...p.links, { url: 'https://www.instagram.com/p/AAA/' }] }), id)
  assert.deepEqual((await links(id)).map(x => x.media), ['instagram', 'homepage', 'homepage'])
  await assert.rejects(record({ title: '남의 주소', kind: '피드', links: [{ url: 'https://example.com/a' }] }), code('22023'))
  await assert.rejects(record({ title: '앞날', posted_at: '2999-01-01T00:00:00Z', links: p.links }), code('22023'))
})

test('개발실에서 올린 릴스는 채널 기록으로 남아 두 번 올라가지 않음', async () => {
  const id = await record({ title: '릴스 시험', kind: '릴스', links: [{ url: 'https://www.instagram.com/reel/R1/' }, { url: 'https://www.youtube.com/shorts/Y1' }, { url: `${HOME}77` }] })
  assert.deepEqual((await q("select service from reel_posts where review_id=$1 and status='올림' order by 1", [id])).map(x => x.service), ['instagram', 'youtube'])
  assert.deepEqual((await links(id)).map(x => x.media), ['homepage'])
  // 화면에서 남은 채널의 주소를 적으면 그 채널도 올린 것으로
  await as(MAKER, 'select content_post_add($1,$2)', [id, 'https://www.tiktok.com/@a/video/1'])
  assert.equal((await q("select count(*)::int n from reel_posts where review_id=$1 and service='tiktok' and status='올림'", [id]))[0].n, 1)
  await assert.rejects(as(MAKER, 'select content_post_add($1,$2)', [id, 'https://www.instagram.com/reel/R1/']), code('23505'))
})

test('주소 적기: 배포완료에만 · AI 계정과 비로그인은 안 됨 · 빼기는 적은 사람과 관리자', async () => {
  const wait = await review('승인'), out = await review('게시함')
  await assert.rejects(as(MAKER, 'select content_post_add($1,$2)', [wait, `${HOME}5`]), code('22023'))
  await assert.rejects(as(AI, 'select content_post_add($1,$2)', [out, `${HOME}5`]), code('42501'))
  await assert.rejects(as(null, 'select content_post_add($1,$2)', [out, `${HOME}5`], 'anon'), code('42501'))
  await as(MAKER, 'select content_post_add($1,$2)', [out, `${HOME}5`])
  const { id } = (await q('select id from content_posts where review_id=$1', [out]))[0]
  await assert.rejects(as(OTHER, 'select content_post_remove($1)', [id]), code('42501'))
  await assert.rejects(as(MAKER, "insert into content_posts(review_id,media,url) values($1,'homepage','https://www.thewklyn.com/x')", [out]), code('42501'))
  await as(ADMIN, 'select content_post_remove($1)', [id])
  assert.equal((await links(out)).length, 0)
  await assert.rejects(as(MAKER, "select private.content_posted_record('{}')"), code('42501'))
})

test('배포되면 앞 버전만 드랍: 만드는 중 · 검수에 있는 것 · 나중에 만든 것 · 다른 갈래는 그대로', async () => {
  const a = await video('완료', null, 9), b = await video('실패', a, 8), busy = await video('편집 중', a, 7), checked = await video('완료', a, 6), out = await video('완료', b, 5), later = await video('완료', out, 1), alone = await video('완료', null, 9)
  await review('검수 대기', checked)
  const r = await review('승인', out)
  await as(MAKER, "select content_review_posted($1,'')", [r])
  const gone = async id => !!(await row('video_edit_jobs', id)).removed_at
  assert.deepEqual(await Promise.all([a, b, busy, checked, out, later, alone].map(gone)), [true, true, false, false, false, false, false])
  assert.equal((await list(MAKER)).find(x => x.id === a).removed_by, null)
  // 되살린 것은 주소를 고쳐 적어도 다시 드랍되지 않음
  await back(MAKER, 'video', a)
  await as(MAKER, "select content_review_posted($1,'https://www.instagram.com/reel/Z/')", [r])
  assert.equal(await gone(a), false)
  // 배포한 것 · 검수에 있는 것은 사람이 눌러도 드랍되지 않음
  await assert.rejects(put(ADMIN, 'video', out), code('22023'))
  await assert.rejects(put(ADMIN, 'video', checked), code('22023'))
})

test('일주일 전에는 지울 목록에 없고 되살릴 수 있음 · 켜지기 전에 지운 것은 켜진 날부터 셈', async () => {
  const id = await video()
  await put(MAKER, 'video', id)
  await q("update video_edit_jobs set removed_at=now()-interval '30 days' where id=$1", [id])
  await q('update private.content_drop_start set since=now()')
  const [x] = (await list(MAKER)).filter(y => y.id === id)
  assert.ok(x.drop_at > new Date(Date.now() + 6.9 * 86400e3) && x.can)
  assert.equal((await due()).some(y => y.id === id), false)
  await assert.rejects(done('video', id), code('22023'))
  await back(MAKER, 'video', id)
})

test('일주일이 지나면: 되살릴 수 없고, 다른 버전이 쓰는 사본은 빼고 지움', async () => {
  const id = await video(), child = await video('완료', id)
  await q(`update video_edit_jobs set preview_path='previews/'||id||'.mp4' where id=$1`, [id])
  await q(`update video_edit_jobs set plan=$2 where id=$1`, [child, { proxy: { path: `previews/${id}-clips.mp4` } }])
  await put(MAKER, 'video', id); await age('video_edit_jobs', id, 8)
  assert.equal((await list(MAKER)).find(y => y.id === id).can, false)
  await assert.rejects(back(ADMIN, 'video', id), code('22023'))
  const x = (await due()).find(y => y.id === id)
  assert.equal(x.result, '촬영/편집본/영상_261224-1200.mp4')
  assert.ok(x.paths.includes(`previews/${id}.mp4`) && !x.paths.includes(`previews/${id}-clips.mp4`))
  await done('video', id)
  assert.equal(await row('video_edit_jobs', id), undefined)
  assert.equal((await row('video_edit_jobs', child)).parent_id, null)
  assert.equal((await q('select title from private.content_drop_log where item_id=$1', [id]))[0].title, '영상')
})

test('검수 항목: 껍데기만 남아 드라이브 폴더가 다시 들어오지 않고, 드라이브에 사람이 넣은 폴더는 건드리지 않음', async () => {
  const mine = await review('승인', null, MAKER, 'folder-mine'), theirs = await review('승인', null, null, 'folder-theirs')
  for (const id of [mine, theirs]) { await put(ADMIN, 'review', id); await age('content_reviews', id, 8) }
  const all = await due()
  assert.equal(all.find(x => x.id === mine).folder, 'folder-mine')
  assert.equal(all.find(x => x.id === theirs).folder, null)
  await done('review', mine)
  const r = await row('content_reviews', mine)
  assert.ok(r.purged_at && r.status === '내림' && r.drive_folder_id === 'folder-mine')
  assert.equal((await list(ADMIN)).some(x => x.id === mine), false)
  await assert.rejects(back(ADMIN, 'review', mine), code('42501'))
})

test('글과 캐러셀도 지우고, 원본 사진이 드라이브로 가기 전이면 기다림 · 광고와 템플릿은 저절로 지우지 않음', async () => {
  const text = (await q("insert into growth_items(id,kind,title,owner_id,status,document,created_by,updated_by) values($1,'content','글',$2,'작성 중','{}',$2,$2) returning id", [randomUUID(), MAKER]))[0].id
  await q("insert into growth_revisions(item_id,revision,snapshot) values($1,99,'{}')", [text])
  const st = randomUUID()
  await as(MAKER, "select studio_item_save($1,0,'interview','캐러셀','2026-12-21','{\"pages\":[]}'::jsonb)", [st])
  await q("insert into studio_photos(id,item_id,name,path,orig_path,mime,created_by) values($1,$2,'a.jpg','s/a.jpg','s/a-orig.jpg','image/jpeg',$3)", [randomUUID(), st, MAKER])
  const tpl = randomUUID()
  await as(MAKER, "select studio_template_save($1,'reel',null,'틀',$2::jsonb)", [tpl, JSON.stringify({ template: 'cuts', target_seconds: 45, review_script: true, instructions: '' })])
  for (const [k, t, id] of [['text', 'growth_items', text], ['studio', 'studio_items', st], ['template', 'studio_templates', tpl]]) { await put(MAKER, k, id); await age(t, id, 9) }
  let all = await due()
  assert.ok(all.some(x => x.id === text) && !all.some(x => x.id === st) && !all.some(x => x.id === tpl))
  await q('update studio_photos set orig_path=null where item_id=$1', [st])
  all = await due()
  assert.deepEqual(all.find(x => x.id === st).paths, ['s/a.jpg'])
  await q("update studio_items set doc = doc || jsonb_build_object('film', jsonb_build_object('slot','p1','path',id::text||'/a.mp4')) where id=$1", [st])
  assert.deepEqual((await due()).find(x => x.id === st).paths.sort(), [`${st}/a.mp4`, 's/a.jpg'].sort())
  await done('text', text); await done('studio', st)
  assert.equal(await row('growth_items', text), undefined)
  assert.equal(await row('studio_items', st), undefined)
  assert.equal((await list(MAKER)).find(x => x.id === tpl).drop_at, null)
  for (const who of [ADMIN, MAKER]) await assert.rejects(as(who, 'select content_drop_due()'), code('42501'))
})
