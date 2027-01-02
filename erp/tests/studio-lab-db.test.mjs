// 분석실 DB (20270102060000_studio_lab): 이틀째 값 고르기, 제안까지만 넣기, 권한, 조사 한 번, 첫 3초 비율. 지어낸 자료만 씀
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), ADMIN = randomUUID(), MAKER = randomUUID(), AI = randomUUID(), REVIEW = randomUUID(), JOB = randomUUID()
const read = f => readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')
const one = async (sql, p = []) => Object.values((await db.query(sql, p)).rows[0] ?? {})[0]
const as = async (role, id, fn) => { await db.exec(`select set_config('request.jwt.claim.sub','${id ?? ''}',false);set role ${role}`); try { return await fn() } finally { await db.exec('reset role') } }
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema cron;create schema vault;create schema net;create schema extensions;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,name text,role text,active boolean,is_agent boolean default false);
  insert into profiles values('${ADMIN}','대표','admin',true,false),('${MAKER}','팀원','member',true,false),('${AI}','AI','admin',true,true);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  grant usage on schema auth,public to authenticated,anon,service_role;
  create table cron.made(name text,at text,cmd text);create function cron.schedule(a text,b text,c text)returns bigint language sql as $$insert into cron.made values(a,b,c) returning 1::bigint$$;
  create table net.sent(url text,headers jsonb,body jsonb);create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int)returns bigint language sql as $$insert into net.sent values($1,$2,$3) returning 1::bigint$$;
  create table vault.secrets(name text,secret text);create view vault.decrypted_secrets as select name,secret as decrypted_secret from vault.secrets;
  insert into vault.secrets values('INSTAGRAM_ACCESS_TOKEN','SECRET-IG'),('YOUTUBE_API_KEY','SECRET-YT'),('GDRIVE_SYNC_KEY','SECRET-SYNC');
  create type extensions.http_response as(status int,content_type varchar,headers text,content varchar);create table extensions.fake(pattern text,status int,content text,ord int);
  create function extensions.http_set_curlopt(text,text)returns boolean language sql as $$select true$$;
  create function extensions.http_get(u text)returns extensions.http_response language sql as $$select row(status,'json','',content)::extensions.http_response from extensions.fake where u like pattern order by ord limit 1$$;
  create table app_settings(key text primary key,value jsonb,updated_at timestamptz);create table content_review_roles(reviewers uuid[]);insert into content_review_roles values('{}');
  create table tasks(id uuid primary key default gen_random_uuid(),title text,assignee_id uuid,due_date date,status text,memo text,created_by uuid,origin_ref text);
  create table video_edit_jobs(id uuid primary key,plan jsonb,look jsonb,duration_seconds numeric,removed_at timestamptz);create table content_reviews(id uuid primary key,caption text,posted_url text,reel_job_id uuid);
  create table reel_posts(review_id uuid,url text,body text);create table content_posts(review_id uuid,url text);create table traffic_metrics(day date,source text,dim text,name text,metrics jsonb);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  await db.exec((await read('20261225020000_studio_posts_drops')).match(/create or replace function private\.post_media[\s\S]*?\$\$;/)[0])
  await db.exec(await read('20261225040000_content_metrics'))
  await db.exec((await read('20261222160000_content_reviews')).match(/create or replace function private\.review_is_reviewer[\s\S]*?\$\$;/)[0])
  await db.exec(await read('20261225100000_content_improvements'))
  const sql = await read('20270102060000_studio_lab')
  await db.exec(sql); await db.exec(sql) // 두 번 실행해도 같음
})
after(() => db.close())
const IG = 'https://www.instagram.com/reel/TEST1/', YT = 'https://www.youtube.com/watch?v=TESTVIDEO01'
const put = list => db.query('select private.post_metrics_put($1::jsonb,$2)', [JSON.stringify(list), 'auto'])
const material = async () => (await as('service_role', null, () => one('select public.lab_material(60)')))

test('올린 지 이틀째에 가장 가까운 값을 고르고, 지시서의 여는 말과 길이를 잇는다', async () => {
  const at = new Date(Date.now() - 9 * 86400_000), m = (h, views) => ({ url: IG, title: '게시 글 첫 줄', published_at: at.toISOString(), measured_at: new Date(at.getTime() + h * 3600_000).toISOString(), views, saves: views / 100, shares: 1 })
  await put([m(3, 100), m(30, 300), m(47, 500), m(60, 600), m(200, 9000)])
  await put([{ url: YT, title: '유튜브 제목', published_at: at.toISOString(), measured_at: new Date(at.getTime() + 20 * 3600_000).toISOString(), views: 7 }])
  await put([{ url: 'https://www.instagram.com/p/FEED1/', title: '사진', published_at: at.toISOString(), measured_at: new Date(at.getTime() + 48 * 3600_000).toISOString(), views: 50 }])
  await db.exec(`insert into video_edit_jobs values('${JOB}','{"blocks":[{"say":"시험동 팝업 세 곳, 어떤 순서가 좋을까요?"}]}','{"series":"route"}',33.5);insert into content_reviews values('${REVIEW}','게시 글',null,'${JOB}');insert into reel_posts values('${REVIEW}','${IG}','올린 글');
    insert into traffic_metrics values('2026-12-30','youtube','video','TESTVIDEO01','{"subscribers":2}'),('2026-12-31','youtube','video','TESTVIDEO01','{"subscribers":1}')`)
  const { posts } = await material(), ig = posts.find(p => p.media === 'instagram'), yt = posts.find(p => p.media === 'youtube')
  assert.equal(posts.length, 2, '사진 피드는 영상 분석에 넣지 않음')
  assert.deepEqual([ig.views, ig.saves, ig.open, ig.sec, ig.series, ig.caption], [500, 5, '시험동 팝업 세 곳, 어떤 순서가 좋을까요?', 33.5, 'route', '올린 글'])
  assert.deepEqual([yt.views, yt.subs, yt.open], [null, 3, ''], '이틀째 값이 없으면 비움')
})

const PROPOSAL = [{ title: '첫 문장에 숫자 넣기', why: '까닭', url: IG, lab: { key: 'number', want: true, media: 'instagram', measure: 'views', base: 400 } }]
test('분석은 제안까지만 넣는다. 같은 성격은 겹쳐 넣지 않고, 반영은 검수자만', async () => {
  const propose = list => as('service_role', null, () => one('select public.lab_propose($1::jsonb)', [JSON.stringify(list)]))
  assert.equal(await propose(PROPOSAL), 1); assert.equal(await propose(PROPOSAL), 0)
  assert.equal(await propose([{ ...PROPOSAL[0], title: '다른 말로 쓴 같은 성격' }]), 0)
  assert.equal(await propose([{ title: '조사에서 나온 것', why: '', url: 'https://example.com', lab: null }]), 1)
  assert.deepEqual((await db.query('select status,action,lab is null as bare from content_improvements order by title')).rows, [{ status: '제안', action: '제작 규칙', bare: true }, { status: '제안', action: '제작 규칙', bare: false }])
  const id = await one("select id from content_improvements where lab is not null")
  await assert.rejects(as('authenticated', MAKER, () => db.query('select content_improve($1,$2)', [id, '반영'])), /검수자/)
  await as('authenticated', ADMIN, () => db.query('select content_improve($1,$2)', [id, '반영']))
  const m = await material(); assert.equal(m.guided, true, '이번 주에 안내나 조사에서 온 제안이 있음')
  const r = m.rules; assert.equal(r.length, 1); assert.equal(r[0].status, '반영'); assert.ok(r[0].decided_at); assert.equal(r[0].lab.key, 'number')
})

test('분석 결과: 팀원은 읽기만, 손님과 서버 밖에서는 함수를 못 부른다', async () => {
  const week = (r, hot) => as('service_role', null, () => db.query('select lab_week_put($1,$2,$3,$4,$5)', ['2026-12-28', JSON.stringify(r), hot && JSON.stringify(hot), '[{"key":"a","seen":"2027-01-02"}]', null]))
  await week({ say: ['처음'] }, [{ id: 'x' }]); await week({ say: ['다시'] }, null)
  const row = (await as('authenticated', MAKER, () => db.query('select result,hot,sources from lab_weeks'))).rows[0]
  assert.deepEqual([row.result.say, row.hot, row.sources.length], [['다시'], [{ id: 'x' }], 1], '못 받은 쇼츠는 앞의 것을 지우지 않음')
  assert.equal((await as('authenticated', randomUUID(), () => db.query('select * from lab_weeks'))).rows.length, 0)
  await assert.rejects(as('authenticated', ADMIN, () => db.query("update lab_weeks set hot='[]'")), /permission/)
  await assert.rejects(as('service_role', null, () => db.query('select * from lab_weeks')), /permission/)
  for (const f of ['lab_youtube_key()', 'lab_material(7)', "lab_propose('[]')", 'lab_titles()', `lab_who('${ADMIN}')`, "lab_research_take('2026-12-28')"]) for (const who of ['authenticated', 'anon']) await assert.rejects(as(who, ADMIN, () => db.query(`select public.${f}`)), /permission/, f)
  await assert.rejects(week.call ? as('service_role', null, () => db.query("select lab_week_put('2026-12-29','{}',null,null,null)")) : null, /check/, '월요일만')
  const who = id => as('service_role', null, () => one('select public.lab_who($1)', [id]))
  assert.deepEqual([await who(ADMIN), await who(MAKER), await who(AI)], [{ member: true, reviewer: true }, { member: true, reviewer: false }, { member: false, reviewer: false }])
})

test('조사는 한 번에 하나, 끝나면 하루 한 번. 실패하면 다시', async () => {
  const take = () => as('service_role', null, () => one("select public.lab_research_take('2026-12-28')")), done = s => as('service_role', null, () => db.query('select lab_research_done($1,$2)', ['2026-12-28', JSON.stringify({ state: s, at: new Date().toISOString(), note: '', items: [] })]))
  assert.deepEqual((await take()).say, ['다시']); assert.equal(await take() ?? null, null)
  await done('실패'); assert.ok(await take()); await done('끝'); assert.equal(await take() ?? null, null)
})

test('첫 3초에 넘긴 비율과 팔로우 수: 마지막으로 잰 줄에 적고, 막히면 비워 두고, 열쇠를 남기지 않는다', async () => {
  const ts = new Date(Date.now() - 2 * 86400_000).toISOString(), url = 'https://www.instagram.com/reel/NEW1/'
  await put([{ url, title: '새 릴스', published_at: ts, measured_at: new Date(Date.now() - 7200_000).toISOString(), views: 10 }, { url, title: '새 릴스', published_at: ts, measured_at: new Date(Date.now() - 3600_000).toISOString(), views: 20 }])
  const put1 = (pattern, status, content, ord) => db.query('insert into extensions.fake values($1,$2,$3,$4)', [pattern, status, JSON.stringify(content), ord])
  await put1('%/me/media%', 200, { data: [{ id: '1', permalink: url, timestamp: ts, media_product_type: 'REELS' }, { id: '2', permalink: IG, timestamp: ts, media_product_type: 'REELS' }] }, 1)
  await put1('%/1/insights?metric=reels_skip_rate%', 200, { data: [{ name: 'reels_skip_rate', values: [{ value: 61.27 }] }] }, 1)
  await put1('%/2/insights%', 400, { error: {} }, 1)
  await put1('%follows_and_unfollows%', 200, { data: [{ total_value: { breakdowns: [{ results: [{ dimension_values: ['FOLLOWER'], value: 9 }, { dimension_values: ['NON_FOLLOWER'], value: 4 }] }] } }] }, 1)
  assert.equal(await one('select private.lab_metrics_tick()'), 'skip 1 follows 6')
  assert.deepEqual((await db.query("select views,skip_rate::float s from post_metrics where url=$1 order by measured_at", [url])).rows, [{ views: 10, s: null }, { views: 20, s: 61.3 }])
  assert.deepEqual((await db.query("select metric,value::int v,count(*)::int n from channel_metrics group by 1,2 order by 1")).rows, [{ metric: 'follows', v: 9, n: 3 }, { metric: 'unfollows', v: 4, n: 3 }])
  await db.exec('delete from extensions.fake'); await put1('%', 500, {}, 1)
  assert.equal(await one('select private.lab_metrics_tick()'), 'skip 0 follows 0')
})
test('예약은 분석만 부른다. 조사를 부르는 예약이 없다', async () => {
  await db.query("select private.lab_tick('2026-12-28')"); await db.query('select private.lab_tick()')
  assert.deepEqual((await db.query('select body from net.sent')).rows.map(r => r.body), [{ action: 'tick', week: '2026-12-28' }, { action: 'tick' }])
  assert.ok((await db.query("select cmd from cron.made where name in ('studio_lab','lab_metrics')")).rows.every(r => !/research/.test(r.cmd)))
  assert.equal(await one("select private.ai_budget_group('studio-lab')"), 'write')
})
