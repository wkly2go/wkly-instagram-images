// 게시물 기록 (DB 20261225040000) 과 광고 집행안 승인 (DB 20261225060000)
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), MAKER = randomUUID(), AI = randomUUID(), GONE = randomUUID()
const read = f => readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema cron;create schema vault;create schema net;create schema extensions;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,name text,role text,active boolean,is_agent boolean default false);
  insert into profiles values('${ADMIN}','대표','admin',true,false),('${MAKER}','팀원','member',true,false),('${AI}','AI','admin',true,true),('${GONE}','퇴사','member',false,false);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create table notifications(id bigint generated always as identity,user_id uuid,title text,kind text check(kind in('할 일','알람','승인','일일 보고','멘션','시스템','결제')));
  create function public.notify(p_user uuid,p_kind text,p_title text,p_body text,p_link text)returns bigint language sql security definer set search_path='' as $$insert into public.notifications(user_id,title,kind)values(p_user,p_title,p_kind)returning id$$;
  grant usage on schema auth,public to authenticated,anon,service_role;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table vault.secrets(name text,secret text);create view vault.decrypted_secrets as select name,secret as decrypted_secret from vault.secrets;
  insert into vault.secrets values('INSTAGRAM_ACCESS_TOKEN','SECRET-IG'),('YOUTUBE_API_KEY','SECRET-YT');
  create type extensions.http_response as(status int,content_type varchar,headers text,content varchar);
  create table extensions.fake(pattern text,status int,content text,ord int);
  create function extensions.http_set_curlopt(text,text)returns boolean language sql as $$select true$$;
  create function extensions.http_get(u text)returns extensions.http_response language sql as $$select row(status,'json','',content)::extensions.http_response from extensions.fake where u like pattern order by ord limit 1$$;
  create table ad_autopilot_settings(id int primary key,mode text,kill_switch boolean default false,updated_by uuid,updated_at timestamptz);insert into ad_autopilot_settings values(1,'off');
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  const posts = await read('20261225020000_studio_posts_drops')
  await db.exec(posts.match(/create or replace function private\.post_media[\s\S]*?\$\$;/)[0])
  await db.exec(await read('20261225040000_content_metrics'))
  await db.exec(await read('20261227010000_metrics_all_posts'))
  await db.exec(await read('20261225060000_ad_plans'))
  await db.exec(await read('20261225080000_ad_plan_notice_kind'))
  await db.exec(`create table app_settings(key text primary key,value jsonb,updated_at timestamptz);create table content_review_roles(reviewers uuid[]);insert into content_review_roles values('{}');
  create table tasks(id uuid primary key default gen_random_uuid(),title text,assignee_id uuid,due_date date,status text,memo text,created_by uuid,origin_ref text);`)
  await db.exec((await read('20261222160000_content_reviews')).match(/create or replace function private\.review_is_reviewer[\s\S]*?\$\$;/)[0])
  await db.exec(await read('20261225100000_content_improvements'))
})
after(() => db.close())
async function as(user, sql, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const q = async (sql, args = []) => (await db.query(sql, args)).rows
const code = c => e => e.code === c
const board = async () => (await as(MAKER, 'select post_performance(90) p'))[0].p

test('같은 게시물은 주소가 달라도 한 건, 못 잰 값은 빈칸, 같은 날은 항목마다 마지막 값', async () => {
  const at = h => new Date(Date.now() - h * 3600_000).toISOString(), base = { published_at: at(30), title: '글' }
  const put = p => q('select private.post_metrics_put($1::jsonb) r', [JSON.stringify(p)])
  const rows = [{ ...base, url: 'https://www.instagram.com/reel/A1/', measured_at: at(0.02), views: '10', likes: '' }, { ...base, url: 'https://www.instagram.com/p/A1/?x=1', measured_at: at(0.01), views: '', ad_views: '4' }, { ...base, url: 'https://example.com/x', measured_at: at(0) }]
  assert.deepEqual((await put(rows))[0].r, { saved: 2, skipped: 1 })
  assert.equal((await put(rows))[0].r.saved, 0)
  const [p, ...rest] = await board()
  assert.equal(rest.length, 0)
  const d = p.days.at(-1)
  assert.equal(p.ref, 'instagram:A1'); assert.equal(d.ad_views, 4); assert.equal(d.likes, null)
})
test('팀원은 읽기만, 끊긴 계정과 로그인 전에는 못 봄', async () => {
  await assert.rejects(as(MAKER, "insert into content_reports(day) values(current_date)"), code('42501'))
  await assert.rejects(as(null, 'select post_performance(7)', [], 'anon'), code('42501'))
  assert.deepEqual((await as(GONE, 'select post_performance(90) p'))[0].p, [])
})
test('매일 받기: 한 매체가 실패해도 다른 매체는 저장, 열쇠는 어디에도 남지 않음', async () => {
  const now = new Date().toISOString()
  const ig = { data: [{ id: '9', permalink: 'https://www.instagram.com/reel/R9/', caption: '첫 줄\n둘째', timestamp: now.replace('Z', '+0000'), media_product_type: 'REELS', like_count: 3, comments_count: 0, insights: { data: [{ name: 'views', values: [{ value: 77 }] }, { name: 'saved', values: [{ value: 1 }] }] } }], paging: { next: 'x?access_token=SECRET-IG' } }
  const f = (p, s, c, o) => q('insert into extensions.fake values($1,$2,$3,$4)', [p, s, JSON.stringify(c), o])
  await f('%/me/media%', 200, ig, 1); await f('%/9/insights%', 200, { data: [{ values: [{ value: 3250 }] }] }, 1); await f('%/me?fields%', 200, { followers_count: 11894 }, 1); await f('%googleapis%', 403, {}, 9)
  const out = (await q('select private.post_metrics_tick() t'))[0].t
  assert.match(out, /instagram 1/); assert.match(out, /youtube 실패 403/)
  const d = (await board()).find(p => p.ref === 'instagram:R9')
  assert.equal(d.title, '첫 줄'); assert.equal(d.days[0].views, 77); assert.equal(d.days[0].watch, 3.25); assert.equal(d.days[0].reach, null)
  assert.equal(Number((await q("select value from channel_metrics where media='instagram'"))[0].value), 11894)
  assert.doesNotMatch(JSON.stringify([out, await q('select * from post_metrics')]), /SECRET/)
})

test('아침에는 다음 쪽까지 받고, 매체에서 지운 글은 내려간 것으로 알림', async () => {
  const old = (h, id) => ({ id, permalink: `https://www.instagram.com/p/${id}/`, caption: id, timestamp: new Date(Date.now() - h * 3600_000).toISOString(), media_product_type: 'FEED', like_count: 1, comments_count: 0, insights: { data: [{ name: 'views', values: [{ value: 5 }] }] } })
  await q("delete from extensions.fake where pattern like '%/me/media%'"); await q("update public.post_metrics set measured_at=measured_at-interval '1 hour'")
  const src = await read('20261227010000_metrics_all_posts')
  // 시각에 따라 쪽수가 달라 시험에서는 늘 세 쪽으로
  await db.exec(src.match(/create or replace function private\.post_metrics_tick[\s\S]*?\nend \$\$;/)[0].replace(/v_pages int := [^;]+;/, 'v_pages int := 3;'))
  const f = (p, c, o) => q('insert into extensions.fake values($1,200,$2,$3)', [p, JSON.stringify(c), o])
  await f('%/me/media%after=2%', { data: [old(900, 'OLD1')] }, 0)
  await f('%/me/media%', { data: [old(1, 'NEW1'), old(700, 'NEW2')], paging: { next: 'https://graph.instagram.com/v21.0/1/media?after=2' } }, 1)
  await q("update extensions.fake set pattern='%/media%after=2%' where pattern like '%after=2%'")
  assert.match((await q('select private.post_metrics_tick() t'))[0].t, /instagram 3/)
  const got = Object.fromEntries((await board()).map(p => [p.ref, p.gone]))
  assert.equal(got['instagram:OLD1'], false); assert.equal(got['instagram:NEW1'], false); assert.equal(got['instagram:R9'], true)
})

const plan = (over = {}) => ({ title: '한 달 시험', total: 2000000, start_on: new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10), end_on: new Date(Date.now() + 9 * 3600_000 + 29 * 86400_000).toISOString().slice(0, 10), media: [{ name: '메타', amount: 2000000 }], ...over })
const putPlan = async p => (await q('select private.ad_plan_put($1::jsonb) id', [JSON.stringify(p)]))[0].id
const decide = (u, id, p, yes = true) => as(u, 'select ad_plan_decide($1,$2,$3,$4,$5)', [id, yes, p.total, p.start_on, p.end_on])
const live = async () => (await q('select id from private.ad_plan_live()')).map(r => r.id)

test('집행안: 대표만, 본 총액 그대로일 때만 승인되고 기록은 고칠 수 없음', async () => {
  const p = plan(), first = await putPlan(p), id = await putPlan(p)
  assert.equal((await q('select status from ad_plans where id=$1', [first]))[0].status, '바뀜')
  assert.deepEqual(await live(), [])
  for (const u of [MAKER, AI, GONE]) await assert.rejects(decide(u, id, p), code('42501'))
  await assert.rejects(decide(ADMIN, id, { ...p, total: 1 }), code('55000'))
  await assert.rejects(decide(ADMIN, first, p), code('55000'))
  await decide(ADMIN, id, p)
  assert.deepEqual(await live(), [id])
  const row = (await q('select * from ad_plans where id=$1', [id]))[0]
  assert.equal(row.decided_by, ADMIN); assert.ok(row.decided_at)
  await assert.rejects(q('update ad_plans set total=9000000 where id=$1', [id]), code('42501'))
  await assert.rejects(as(ADMIN, 'update ad_plans set total=1'), code('42501'))
  // 진행 중에는 다른 안을 겹쳐 승인할 수 없음
  const next = await putPlan(p); await assert.rejects(decide(ADMIN, next, p), code('55000')); await decide(ADMIN, next, p, false)
  assert.equal((await q('select status from ad_plans where id=$1', [next]))[0].status, '반려')
  assert.ok((await q('select title from notifications')).every(n => !/\d/.test(n.title)))
})
test('멈추기는 팀원 누구나, 긴급 정지도 함께 켜지고 다시 살아나지 않음', async () => {
  const [id] = await live()
  await assert.rejects(as(GONE, 'select ad_plan_stop($1)', [id]), code('42501'))
  await as(MAKER, 'select ad_plan_stop($1)', [id])
  await as(MAKER, 'select ad_plan_stop($1)', [id])
  const row = (await q('select status,stopped_by from ad_plans where id=$1', [id]))[0]
  assert.deepEqual(row, { status: '멈춤', stopped_by: MAKER })
  assert.equal((await q('select kill_switch k from ad_autopilot_settings'))[0].k, true)
  assert.deepEqual(await live(), [])
  await assert.rejects(q("update ad_plans set status='승인' where id=$1", [id]), code('42501'))
  await assert.rejects(putPlan(plan({ total: 0 })), code('23514'))
})
test('개선할 것: 보고와 함께 들어오고, 반영하면 규칙은 켜지고 할 일이 생김', async () => {
  const items = [{ title: '첫 3초', action: '첫 3초 규칙', why: '넘긴 비율' }, { title: '제품을 크게', action: '제작 규칙' }, { title: '답글 달기', url: 'https://www.youtube.com/x' }]
  const put = (day, list = items) => q('select private.content_report_put($1::jsonb)', [JSON.stringify({ day, good: 'g', items: list })])
  await put('2026-12-25'); await put('2026-12-25'); await put('2026-12-26')
  const list = async () => as(MAKER, 'select * from content_improvements order by created_at, title')
  assert.equal((await list()).length, 3)
  const by = Object.fromEntries((await list()).map(x => [x.title, x])), to = (who, t, s) => as(who, 'select content_improve($1,$2)', [by[t].id, s])
  await assert.rejects(to(MAKER, '첫 3초', '반영'), code('42501'))
  await assert.rejects(to(AI, '답글 달기', '반영'), code('42501'))
  await assert.rejects(to(GONE, '답글 달기', '반영'), code('42501'))
  await assert.rejects(as(null, 'select content_improve($1,$2)', [by['답글 달기'].id, '반영'], 'anon'), code('42501'))
  await assert.rejects(as(ADMIN, "update content_improvements set status='반영'"), code('42501'))
  const hook = async () => (await q("select value->>'on' v from app_settings where key='reel_hook'"))[0]?.v
  await to(ADMIN, '첫 3초', '반영'); assert.equal(await hook(), 'true')
  await put('2026-12-27'); assert.equal((await list()).length, 3)
  await to(ADMIN, '첫 3초', '제안'); assert.equal(await hook(), 'false')
  await to(ADMIN, '첫 3초', '넘김'); assert.equal(await hook(), 'false')
  await to(MAKER, '답글 달기', '반영'); await to(MAKER, '답글 달기', '반영')
  const tasks = await q('select * from tasks')
  assert.equal(tasks.length, 1); assert.equal(tasks[0].assignee_id, MAKER); assert.match(tasks[0].memo, /youtube/)
  await assert.rejects(to(MAKER, '답글 달기', '제안'), code('22023'))
  // 예전처럼 items 없이 불러도 됨
  await q('select private.content_report_put($1::jsonb)', [JSON.stringify({ day: '2026-12-28', next: 'n' })])
})
test('홈페이지 글마다 조회: 방문 기록이 시작한 뒤 올린 글만, 0 은 0 으로', async () => {
  await db.exec(`create type extensions.http_header as(field varchar,value varchar);create function extensions.http_header(varchar,varchar)returns extensions.http_header language sql as $$select row($1,$2)::extensions.http_header$$;
  create type extensions.http_request as(method varchar,uri varchar,headers extensions.http_header[],content_type varchar,content varchar);create table sent(b jsonb);
  create function extensions.http(r extensions.http_request)returns extensions.http_response language plpgsql as $$begin insert into public.sent values(r.content::jsonb);return row(200,'json','','{"since":"2026-12-17T03:25:00Z","posts":[{"idx":11,"views":9,"visitors":6},{"idx":12,"views":0,"visitors":0},{"idx":13,"views":2,"visitors":1}]}')::extensions.http_response;end$$;
  create table if not exists content_reviews(id uuid primary key,title text);create table content_posts(review_id uuid,media text,url text,label text default '',posted_at timestamptz);
  insert into content_reviews values('00000000-0000-0000-0000-0000000000a1','팝업 아이템 2건');
  insert into content_posts values('00000000-0000-0000-0000-0000000000a1','homepage','https://www.thewklyn.com/trend/?bmode=view&idx=11','',now()),('00000000-0000-0000-0000-0000000000a1','homepage','https://www.thewklyn.com/trend/?bmode=view&idx=12','둘째',now()),('00000000-0000-0000-0000-0000000000a1','homepage','https://www.thewklyn.com/trend/?bmode=view&idx=13','','2026-12-10'),('00000000-0000-0000-0000-0000000000a1','instagram','https://www.instagram.com/p/AAAAA/','',now());`)
  await db.exec(await read('20261225110000_homepage_post_views'))
  assert.equal((await q('select private.homepage_posts_tick() t'))[0].t, '홈페이지: 연결 안 됨')
  await db.exec(`insert into vault.secrets values('HOME_TRAFFIC_KEY','K');insert into app_settings values('homepage_publishable_key','"pub"',now())`)
  assert.equal((await q('select private.homepage_posts_tick() t'))[0].t, '홈페이지 2')
  assert.deepEqual((await q('select b from sent'))[0].b.p_ids.sort(), [11, 12, 13])
  assert.deepEqual((await q("select ref,title,views::int v,reach::int r from post_metrics where media='homepage' and ref in('homepage:11','homepage:12','homepage:13') order by ref")), [{ ref: 'homepage:11', title: '팝업 아이템 2건', v: 9, r: 6 }, { ref: 'homepage:12', title: '둘째', v: 0, r: 0 }])
})
