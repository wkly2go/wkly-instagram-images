// 팝업 기사 저장과 보내기 · 홈페이지 글에 잇는 채널 주소 (DB 20261228160000)
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), ME = randomUUID(), OTHER = randomUUID(), OUT = randomUUID()
const file = n => readFile(new URL(`../supabase/migrations/${n}.sql`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function public.is_active_member()returns boolean language sql stable as $$select auth.uid() is not null and auth.uid()<>'${OUT}'$$;
  create function public.is_admin()returns boolean language sql stable as $$select false$$;
  create function private.review_is_reviewer(p uuid)returns boolean language sql stable as $$select p='${ME}'$$;
  create function private.review_person(p uuid)returns boolean language sql stable as $$select p is not null and p<>'${OUT}'$$;
  create function private.content_drop_at(k text,i uuid)returns timestamptz language sql stable as $$select null::timestamptz$$;
  create function private.content_drops()returns table(kind text,id uuid,title text,removed_at timestamptz,removed_by uuid,owner uuid,drop_at timestamptz)language sql stable as $$select null::text,null::uuid,null::text,null::timestamptz,null::uuid,null::uuid,null::timestamptz where false$$;
  create table profiles(id uuid primary key);insert into profiles values('${ME}'),('${OTHER}'),('${OUT}');
  create table content_reviews(id uuid primary key default gen_random_uuid(),title text default '제목',kind text default '릴스',status text default '게시함',version int default 1,reel_job_id uuid,posted_url text,posted_at timestamptz default now(),created_by uuid,removed_by uuid,removed_from text,purged_at timestamptz,updated_at timestamptz,removed_at timestamptz);
  create table content_review_files(id uuid primary key default gen_random_uuid(),review_id uuid,version int default 1,mime text default 'image/jpeg',path text);
  create table content_review_notes(id serial,review_id uuid,version int,user_id uuid,kind text,body text);
  create table content_posts(id uuid primary key default gen_random_uuid(),review_id uuid,media text,url text,posted_at timestamptz default now());
  create table reel_posts(id uuid primary key default gen_random_uuid(),review_id uuid,service text,status text default '올림',url text,updated_at timestamptz default now());
  create table studio_items(id uuid primary key default gen_random_uuid(),title text,review_id uuid,created_by uuid,removed_at timestamptz,removed_by uuid);
  create table trend_articles(id uuid primary key default gen_random_uuid(),doc jsonb default '{}',studio_id uuid,home_review_id uuid,created_by uuid,removed_at timestamptz,removed_by uuid);
  create table interview_articles(interview_id uuid default gen_random_uuid(),home_review_id uuid,feed_review_id uuid);
  create table auto_slots(id uuid default gen_random_uuid(),line text,used text[],review_id uuid);
  create table popups(id uuid primary key default gen_random_uuid(),doc jsonb default '{}',links jsonb default '{}',home_review_id uuid,item_review_id uuid,created_by uuid,removed_at timestamptz,removed_by uuid);
  create table video_edit_jobs(id uuid,created_by uuid,status text,claimed_at timestamptz,finished_at timestamptz,removed_at timestamptz,removed_by uuid);
  create table growth_items(id uuid,kind text,owner_id uuid,status text,document jsonb,campaign_id uuid,revision int,removed_at timestamptz,removed_by uuid);
  create table content_ads(id uuid,review_id uuid,status text,created_by uuid,removed_from text,removed_at timestamptz,removed_by uuid,updated_at timestamptz);
  create table studio_templates(id uuid,name text,created_by uuid,removed_at timestamptz,removed_by uuid);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  grant usage on schema auth to authenticated,anon;`)
  await db.exec(await file('20261227120000_home_posts'))
  await db.exec(await file('20261228160000_popup_stories'))
  await db.exec(await file('20261228160000_popup_stories')) // 두 번 돌려도 같음
})
after(() => db.close())
async function as(user, sql, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const one = async (sql, args) => (await db.query(sql, args)).rows[0]
const code = c => e => e.code === c
const review = (o = {}) => { const k = Object.keys(o); return one(`insert into content_reviews(${k.join() || 'id'}) values(${k.map((_, i) => `$${i + 1}`).join() || 'gen_random_uuid()'}) returning id`, Object.values(o)).then(r => r.id) }
const reel = (r, service, url) => db.query('insert into reel_posts(review_id,service,url) values($1,$2,$3)', [r, service, url])
const feed = async () => (await as(null, 'select home_channel_feed() j', [], 'anon'))[0].j
const W = 'https://www.thewklyn.com/schedule/?bmode=view&idx='

test('저장: 그사이 남이 고쳤으면 거절, 표를 직접 고치지 못함', async () => {
  const id = randomUUID(), save = (rev, user = ME) => as(user, "select popup_story_save($1,$2,null,'{\"title\":\"가\"}') n", [id, rev]).then(r => r[0].n)
  assert.equal(await save(0), 1); assert.equal(await save(1), 2)
  await assert.rejects(save(1), code('40001')); await assert.rejects(save(0), code('40001')); await assert.rejects(save(2, OUT), code('42501'))
  await assert.rejects(as(ME, 'update popup_stories set revision=9'), code('42501'))
  assert.equal((await as(OUT, 'select * from popup_stories')).length, 0)
  // 지우고 되살리기는 만든 사람만
  await assert.rejects(as(OTHER, "select content_trash_put('story',$1)", [id]), code('42501'))
  await as(ME, "select content_trash_put('story',$1)", [id])
  assert.deepEqual((await as(ME, 'select kind,title from content_drop_list()')), [{ kind: 'story', title: '가' }])
  await as(ME, "select content_trash_restore('story',$1)", [id])
})
test('검수에 보낸 글로만 줄 세우고, 올라가면 기사 목록과 채널 주소가 나감', async () => {
  const id = randomUUID(), home = await review({ kind: '홈페이지', status: '검수 대기', created_by: ME }), clip = await review()
  await reel(clip, 'youtube', 'https://www.youtube.com/shorts/abc')
  await as(ME, "select popup_story_save($1,0,null,'{}')", [id])
  const doc = { title: '기사', series: 'WHAT’S SPOT', lead: '첫 문단', key: [{ text: '사실' }], reels: [clip, '이상한 값'] }
  await assert.rejects(as(OTHER, 'select popup_story_sent($1,$2,$3)', [id, home, doc]), code('22023'))
  await as(ME, 'select popup_story_sent($1,$2,$3)', [id, home, doc])
  assert.deepEqual((await feed()).stories, [])
  await db.query("update content_reviews set status='승인' where id=$1", [home])
  const f = (await one('insert into content_review_files(review_id) values($1) returning id', [home])).id
  await as(ME, 'select home_post_add($1,$2::jsonb)', [home, JSON.stringify([{ source: 'story', source_id: id, board: 'schedule', category: '팝업큐레이션', title: '기사', html: '<p>[[사진 1]]</p>', photos: [f] }])])
  await db.query("update home_posts set status='확인 필요' where review_id=$1", [home])
  await as(ME, "select home_post_set((select id from home_posts where review_id=$1),'url',$2)", [home, W + 501])
  const j = await feed()
  assert.equal(j.stories.length, 1); assert.equal(j.stories[0].idx, 501); assert.equal(j.stories[0].series, 'WHAT’S SPOT')
  assert.deepEqual(j.links['501'], { youtube: 'https://www.youtube.com/shorts/abc' })
})
test('채널 주소: 트렌드 · 인터뷰 · 하우투는 저절로, 다른 틱톡 계정과 내린 게시물은 나가지 않음', async () => {
  const feedPost = await review({ posted_url: 'https://www.instagram.com/p/trend/' }), home = await review({ kind: '홈페이지', posted_url: W + 601 })
  const s = (await one('insert into studio_items(review_id) values($1) returning id', [feedPost])).id
  await db.query('insert into trend_articles(studio_id,home_review_id) values($1,$2)', [s, home])
  const how = await review(), gone = await review({ status: '내림' })
  await reel(how, 'instagram', 'https://www.instagram.com/reel/how/'); await reel(how, 'tiktok', 'https://www.tiktok.com/@other/video/1'); await reel(gone, 'instagram', 'https://www.instagram.com/reel/gone/')
  await db.query("insert into auto_slots(line,used,review_id) values('howto',array['602602','폴더/이름'],$1),('howto',array['603603'],$2),('curation',array['604604'],$1)", [how, gone])
  const { links } = await feed()
  assert.deepEqual(links['601'], { instagram: 'https://www.instagram.com/p/trend/' }); assert.deepEqual(links['602602'], { instagram: 'https://www.instagram.com/reel/how/' })
  assert.equal(links['603603'], undefined); assert.equal(links['604604'], undefined)
})
test('저절로 이어지지 않은 것은 주소를 넣어 이음', async () => {
  const r = await review({ title: '안 이어진 릴스' })
  await reel(r, 'instagram', 'https://www.instagram.com/reel/open/')
  const open = () => as(ME, 'select * from home_channel_open()').then(x => x.map(o => o.title))
  assert.deepEqual(await open(), ['안 이어진 릴스']); assert.equal((await as(OUT, 'select * from home_channel_open()')).length, 0)
  await assert.rejects(as(ME, 'select home_channel_link($1,$2)', [r, 'https://example.com/?idx=1']), code('22023'))
  await assert.rejects(as(OUT, 'select home_channel_link($1,$2)', [r, W + 701]), code('42501'))
  await as(ME, 'select home_channel_link($1,$2)', [r, W + 701]); await as(ME, 'select home_channel_link($1,$2)', [r, W + 701])
  assert.deepEqual(await open(), []); assert.deepEqual((await feed()).links['701'], { instagram: 'https://www.instagram.com/reel/open/' })
  // 제작실 밖에서 올린 주소는 적은 것이 앞섬
  await db.query("insert into home_channels(idx,instagram) values(701,'https://www.instagram.com/reel/hand/')")
  assert.equal((await feed()).links['701'].instagram, 'https://www.instagram.com/reel/hand/')
  await assert.rejects(db.query("insert into home_channels(idx,youtube) values(1,'javascript:1')"), code('23514'))
  await assert.rejects(as(null, 'select * from home_channels', [], 'anon'), code('42501'))
})
