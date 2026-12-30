// 실서비스 접속 없이 기존 검수·발행·성과 SQL과 취재 데스크를 한 DB에 설치한다.
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const LEAD = randomUUID(), WRITER = randomUUID(), STAFF = randomUUID()
const WEB = 'https://www.thewklyn.com/feature/?bmode=view&idx=1203'
const sql = name => readFile(new URL('../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8')
const one = async (query, params = []) => (await db.query(query, params)).rows[0]
const error = code => e => e.code === code
async function run(user, expr, params = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await one('select ' + expr + ' as result', params)).result }
  finally { await db.exec('reset role') }
}
const service = (expr, params) => run(null, expr, params, 'service_role')
const reviewer = (expr, params) => run(LEAD, expr, params)
before(async () => {
  await db.exec(`create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; create schema private; create schema storage; create schema cron; create schema vault; create schema net;
    grant usage on schema storage,auth,public to authenticated,anon,service_role;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false);
    insert into profiles values('${LEAD}','admin',true,false),('${WRITER}','member',true,false),('${STAFF}','member',true,false);
    create function public.is_active_member()returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
    create function public.is_admin()returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
    create function public.notify(p_user uuid,p_kind text,p_title text,p_body text,p_link text)returns bigint language sql as $$select 1::bigint$$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text,metadata jsonb,created_at timestamptz default now()); alter table storage.objects enable row level security;
    create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
    create function private.auto_week_call(text,text)returns bigint language sql as $$select 42::bigint where $1='reel-publish' and $2='news-due'$$;
    create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
    create table video_edit_jobs(id uuid primary key default gen_random_uuid(),title text,status text,created_by uuid,removed_at timestamptz);
    create table studio_items(id uuid,review_id uuid,created_by uuid);
    create table trend_articles(home_review_id uuid,created_by uuid,studio_id uuid);
    create table popups(id uuid,home_review_id uuid,item_review_id uuid,created_by uuid,links jsonb);
    create table interview_articles(home_review_id uuid,feed_review_id uuid,created_by uuid);
    create table auto_slots(line text,used text[],review_id uuid);`)
  await db.exec(await sql('20261222160000_content_reviews'))
  await db.exec('alter table content_reviews add column removed_at timestamptz; set check_function_bodies=off')
  // 미사용 부가 기능(금고, 휴지통, 매체 통계 수집기)의 외부 의존성은 지연 확인한다.
  for (const m of ['20261224070000_reel_publish', '20261224080000_youtube_direct', '20261225020000_studio_posts_drops',
    '20261225040000_content_metrics', '20261227120000_home_posts', '20261227140000_feed_clip', '20261228100000_review_maker',
    '20261228160000_popup_stories', '20261228170000_home_feature_board']) {
    // 기존 홈페이지 테스트와 같이 시간대 제한만 고정. 예약 시각과 상태 검사는 그대로 실행.
    await db.exec((await sql(m)).replace('v_hour not between 10 and 20 or', ''))
  }
  await db.exec('set check_function_bodies=on')
  await db.exec(await sql('20261230101000_news_desk'))
  await reviewer('content_review_roles_save($1,$2)', [[WRITER], [LEAD]])
  // 실제 인트라넷 구성에서 검수/승인과 외부 발행 차단을 확인한다.
  const guard = await sql('20261230102000_news_review_guard')
  assert.doesNotMatch(guard, /cron[.]schedule|auto_week_call|net[.]http_post/i)
  await db.exec(guard)
  await db.exec(guard)
  const { id, web, pkg, reel } = await prepare()
  await approve(id)
  assert.equal((await one("select to_regprocedure('public.news_release(uuid,integer)') proc")).proc, null)
  await assert.rejects(reviewer('home_post_add($1,$2)', [web, JSON.stringify([pkg.home_post])]), error('42501'))
  await assert.rejects(service('reel_publish_begin($1,1,$2,$3)', [reel, LEAD, JSON.stringify([{ service: 'instagram' }])]), error('42501'))
  assert.equal((await one('select count(*)::int n from home_posts')).n, 0)
  assert.equal((await one('select count(*)::int n from reel_posts')).n, 0)
  // 이후의 외부 연동 모의 시험은 운영 마이그레이션과 분리한다.
  const fixture = await readFile(new URL('./fixtures/news-dispatch-offline.sql', import.meta.url), 'utf8')
  await db.exec(fixture)
  await db.exec(fixture)
})
beforeEach(() => db.exec('truncate news_articles,home_posts,home_channels,reel_posts,post_metrics cascade'))
after(() => db.close())

async function review(kind) {
  const id = randomUUID(), video = kind === '릴스'
  const files = (video ? ['1.mp4'] : ['1.jpg', '2.jpg']).map(name => ({ name, path: id + '/v1/' + name }))
  for (const f of files) await db.query("insert into storage.objects values('review-files',$1,$2)", [f.path, { mimetype: video ? 'video/mp4' : 'image/jpeg', size: 4 }])
  await run(WRITER, "content_review_submit($1,1,'현장 취재',$2,'본문',$3)", [id, kind, JSON.stringify(files)])
  await db.query('update content_review_files set drive_file_id=id::text where review_id=$1', [id])
  if (kind !== '홈페이지') await reviewer("content_review_decide($1,1,true,'')", [id])
  return id
}
async function prepare(services = ['instagram'], publish = new Date(Date.now() - 1000), submit = true) {
  const story = randomUUID(), doc = { title: '현장 취재', writer: '취재팀', sources: '현장 관찰' }
  const id = await run(WRITER, 'news_create($1,$2,null)', [story, doc])
  const web = await review('홈페이지'), reel = await review('릴스')
  await run(WRITER, 'popup_story_sent($1,$2,$3)', [story, web, doc])
  const { photos } = await one('select jsonb_agg(id order by sort) photos from content_review_files where review_id=$1', [web])
  const pkg = {
    story_doc: doc, home_review_id: web, home_version: 1, publish_at: publish.toISOString(), visits: [{ site: 'S1', evidence: '현장 사진' }],
    brief: { facts: true, privacy: true, rights: true, reply: true, credit: '현장취재팀', evidence: '현장사진', relation: 'none' },
    home_post: { key: 'home', source: 'story', source_id: story, board: 'feature', category: '특집기사', title: doc.title,
      html: '<p>[[사진 1]]</p><p>[[사진 2]]</p>', photos, pop: null },
    social: services.map(service => ({ review_id: reel, version: 1, service, body: service + ' 기사 {{url}}', title: service === 'youtube' ? '영상' : '' })),
  }
  if (submit) await run(WRITER, "news_change($1,1,'submit',$2)", [id, pkg])
  return { id, web, reel, story, pkg }
}
const approve = id => reviewer("news_change($1,2,'approve',$2)", [id, { independent: true }])
const release = id => reviewer('news_release($1,3)', [id])
const status = id => run(WRITER, 'news_status($1)', [id])
const claim = () => reviewer("home_post_claim('test')")
const confirm = id => reviewer('news_confirm_home($1,$2)', [id, WEB])
const take = () => service('news_dispatch_take()')
const begin = (job, name = '@theweekly_magazine') => service("news_dispatch_begin($1,$2,'buffer')", [job.claim, name])
const mark = (id, state, url = null) => service('reel_publish_mark($1,$2,null,$3)', [id, state, url])
async function posted(services) {
  const a = await prepare(services)
  await approve(a.id); await release(a.id)
  const job = await claim()
  await reviewer('home_post_done($1,$2)', [job.id, WEB])
  await confirm(a.id)
  return a
}

test('검수 판본·역할·홈페이지 확인을 차례로 검증하고 직접 우회와 중복 발행을 막는다', async () => {
  const { id, web, pkg, reel } = await prepare()
  await assert.rejects(reviewer('news_release($1,2)', [id]), error('22023'))
  await approve(id)
  await assert.rejects(run(WRITER, 'news_release($1,3)', [id]), error('42501'))
  await assert.rejects(reviewer('news_release($1,2)', [id]), error('40001'))
  await assert.rejects(reviewer('home_post_add($1,$2)', [web, JSON.stringify([pkg.home_post])]), error('42501'))
  await assert.rejects(service('reel_publish_begin($1,1,$2,$3)', [reel, LEAD, JSON.stringify([{ service: 'instagram' }])]), error('42501'))
  await release(id); await release(id)
  await assert.rejects(run(STAFF, 'news_status($1)', [id]), error('42501'))
  await assert.rejects(reviewer('news_dispatch_take()'), error('42501'))
  assert.deepEqual((await status(id)).channels.map(x => x.status), ['승인', '홈페이지 확인 대기'])
  assert.equal((await take()).job, null)
  await assert.rejects(confirm(id), error('22023'))
  const h = await claim()
  assert.equal(h.html, pkg.home_post.html)
  assert.equal(h.photos.length, 2)
  assert.equal(await claim(), null)
  await reviewer('home_post_done($1,$2)', [h.id, WEB])
  await assert.rejects(reviewer('news_confirm_home($1,$2)', [id, WEB + '1']), error('22023'))
  await assert.rejects(service('reel_publish_begin($1,1,$2,$3)', [reel, LEAD, JSON.stringify([{ service: 'instagram' }])]), error('42501'))
  assert.equal((await one('select private.news_dispatch_tick() n')).n, null)
  await confirm(id); await confirm(id)
  assert.equal(Number((await one('select private.news_dispatch_tick() n')).n), 42)
  const { job } = await take()
  assert.equal(job.caption, 'instagram 기사 ' + WEB)
  const b = await begin(job)
  assert.equal(b.files.length, 1)
  await assert.rejects(begin(job), error('40001'))
  assert.deepEqual(await take(), { job: null, pending: [reel] })
})

test('예약 후 보류·재개 시 원래 시각 유지, 권리 만료 시 전송 중단, 다른 홈페이지 항목은 그대로', async () => {
  const when = new Date(Date.now() + 86400000), { id, web, pkg } = await prepare([], when)
  await approve(id); await release(id)
  assert.equal(await claim(), null)
  await assert.rejects(run(WRITER, "news_hold($1,'확인')", [id]), error('42501'))
  await reviewer("news_hold($1,'사진 교체 여부 확인')", [id])
  const paused = await status(id)
  assert.equal(paused.hold_reason, '사진 교체 여부 확인')
  assert.equal(paused.channels[0].status, '취소')
  await reviewer('news_resume($1)', [id])
  assert.equal(Date.parse((await status(id)).channels[0].publish_at), +when)
  assert.equal(await claim(), null)
  await db.query("update news_articles set rights_until = current_date - 2 where id=$1", [id])
  await db.query("update home_posts set publish_at=now() where review_id=$1", [web])
  assert.equal(await claim(), null)
  assert.equal((await status(id)).channels[0].status, '실패')
  await assert.rejects(reviewer("news_retry($1,'homepage')", [id]), error('22023'))
  const other = await review('홈페이지')
  await reviewer("content_review_decide($1,1,true,'')", [other])
  const { photos } = await one('select jsonb_agg(id order by sort) photos from content_review_files where review_id=$1', [other])
  const row = { ...pkg.home_post, source_id: randomUUID(), photos }
  assert.equal(await reviewer('home_post_add($1,$2)', [other, JSON.stringify([row])]), 1)
  assert.equal((await claim()).board, 'feature')
})
test('결과가 불확실한 홈페이지·채널 발행은 기존 경로에서도 중복 금지', async () => {
  const { id } = await prepare()
  await approve(id); await release(id)
  const h = await claim()
  await reviewer("home_post_fail($1,'응답 없음',false)", [h.id])
  await assert.rejects(reviewer("home_post_set($1,'retry')", [h.id]), error('22023'))
  await assert.rejects(reviewer("news_retry($1,'homepage')", [id]), error('22023'))
  await reviewer("home_post_set($1,'url',$2)", [h.id, WEB])
  await confirm(id)
  const j = (await take()).job, first = await begin(j)
  await mark(first.posts.instagram, '확인 필요')
  await assert.rejects(reviewer("news_retry($1,'instagram')", [id]), error('22023'))
  assert.equal((await take()).job, null)
  assert.equal((await status(id)).channels[1].status, '확인 필요')
})
test('채널별 독립 실패와 재시도, 보류 전 실행 키 폐기, 노출하지 않은 주소의 지표는 미수집', async () => {
  const { id } = await posted(['instagram', 'tiktok', 'youtube'])
  const stale = (await take()).job
  await reviewer("news_hold($1,'표기 확인')", [id])
  await assert.rejects(begin(stale), error('40001'))
  assert.equal((await take()).job, null)
  assert.deepEqual((await status(id)).channels.map(x => x.status), ['올림','보류','보류','보류'])
  await reviewer('news_resume($1)', [id])
  const ig = (await take()).job
  assert.notEqual(ig.claim, stale.claim)
  const b = await begin(ig)
  await mark(b.posts.instagram, '실패')
  await reviewer("news_retry($1,'instagram')", [id])
  const ig2 = await begin((await take()).job)
  assert.notEqual(b.posts.instagram, ig2.posts.instagram)
  await mark(ig2.posts.instagram, '올림', 'https://www.instagram.com/reel/ABC/')
  const tt = (await take()).job
  await assert.rejects(begin(tt, '@other'), error('22023'))
  await service("news_dispatch_fail($1,'계정 미연결')", [tt.claim])
  const yt = await begin((await take()).job)
  await mark(yt.posts.youtube, '올림', 'https://youtu.be/video777')
  assert.equal((await take()).job, null)
  const items = (await status(id)).channels
  assert.deepEqual(items.map(x => x.status), ['올림','올림','실패','올림'])
  assert.equal(items[2].error, '계정 미연결')
  assert.ok(items.every(x => x.metrics === null))
  await db.query('select private.post_metrics_put($1)', [JSON.stringify([
    { url: WEB, measured_at: '2026-12-27T00:00Z', views: 0 },
    { url: 'https://www.instagram.com/p/ABC', measured_at: '2026-12-27T00:00Z', views: 9 },
    { url: 'https://www.instagram.com/p/ABC', measured_at: '2026-12-28T00:00Z', views: 10, saves: 2 },
    { url: 'https://www.youtube.com/watch?v=video777', measured_at: '2026-12-28T00:00Z', views: 21 },
  ])])
  const stats = (await status(id)).channels
  assert.deepEqual(stats.map(x => x.metrics?.views), [0, 10, undefined, 21])
  assert.equal(stats[1].metrics.saves, 2)
  await reviewer("news_retry($1,'tiktok')", [id])
  const final = await begin((await take()).job)
  await mark(final.posts.tiktok, '올림', 'https://www.tiktok.com/@theweekly_magazine/video/12345')
  assert.equal((await status(id)).channels[2].status, '올림')
  assert.equal((await one('select private.news_dispatch_tick() n')).n, null)
  assert.equal(Number((await one('select count(*) n from home_channels')).n), 1)
  const feed = await run(null, 'home_channel_feed()', [], 'anon')
  assert.match(JSON.stringify(feed), /theweekly_magazine/)
  assert.doesNotMatch(JSON.stringify(feed), /표기 확인|취재팀|현장 사진/)
})
test('이미 승인한 SNS 소재가 그사이 교체되면 이전 작업과 새 작업 모두 차단', async () => {
  const { reel } = await posted(['youtube'])
  const j = (await take()).job
  await db.query('update private.news_social set claimed_at=now()-interval \'11 min\' where claim=$1', [j.claim])
  const newer = (await take()).job
  await assert.rejects(begin(j), error('40001'))
  await db.query('update content_reviews set version=version+1 where id=$1', [reel])
  await assert.rejects(begin(newer), error('40001'))
  assert.equal(Number((await one('select count(*) n from reel_posts')).n), 0)
})

// 실제 Edge 함수 코드를 격리한 런타임에서 실행한다. 네트워크·계정만 가짜이며
// RPC는 위와 같은 PostgreSQL 인스턴스에서 서비스 역할 권한으로 실행한다.
async function worker(transport, simulate = true) {
  const { default: ts } = await import('typescript')
  const { runInNewContext } = await import('node:vm')
  const background = []
  let handler
  const sb = {
    async rpc(name, args = {}) {
      const fake = { comment_secret_get: 'test-sync', buffer_key_get: 'test-buffer', gdrive_secret_get: 'test-drive', youtube_token_get: null }
      if (Object.hasOwn(fake, name)) return { data: fake[name] }
      assert.ok(['news_dispatch_take','news_dispatch_begin','news_dispatch_send','news_dispatch_fail','reel_publish_mark'].includes(name), name)
      const bind = Object.keys(args).map((k,i) => k + ' => $' + (i + 1)).join(',')
      try { return { data: await service(name + '(' + bind + ')', Object.values(args)) } }
      catch (error) { return { error } }
    },
    from(table) {
      assert.ok(['app_settings','reel_posts'].includes(table))
      let ids
      return {
        select() { return this }, eq() { return this },
        in(_, values) { ids = values; return this },
        maybeSingle() { return { data: { value: 'test' } } },
        async not() {
          const result = await db.query("select * from reel_posts where id=any($1) and status='올리는 중' and buffer_id is not null", [ids])
          return { data: result.rows }
        },
      }
    },
  }
  const globals = {
    Deno: { env: { get: name => name === 'WKLY_NEWS_DISPATCH_ENABLED' && simulate ? 'true' : '' }, serve: fn => { handler = fn } },
    EdgeRuntime: { waitUntil: p => background.push(p) },
    Request, Response, URL, URLSearchParams, AbortSignal, TextEncoder, btoa, setTimeout: fn => fn(), fetch: transport,
  }
  const imports = new Map()
  for (const path of ['./transfer.ts', './youtube.ts', '../../../src/lib/reelPublish.ts', './index.ts']) {
    const source = await readFile(new URL('../supabase/functions/reel-publish/' + path, import.meta.url), 'utf8')
    const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
    const exports = {}
    const require = key => key.startsWith('npm:@supabase/supabase-js') ? { createClient: () => sb } : imports.get(key)
    runInNewContext(outputText, { ...globals, exports, require }, { filename: path })
    imports.set(path, exports)
  }
  return async (key = 'test-sync') => {
    const res = await handler(new Request('https://example.invalid', {
      method: 'POST', headers: { 'x-sync-key': key }, body: JSON.stringify({ action: 'news-due', caption: '무시할 요청', services: ['extra'] }),
    }))
    await Promise.all(background.splice(0))
    return res.status
  }
}
test('인트라넷 기본값에서 뉴스룸 전송 경로는 비활성', async () => {
  const tick = await worker(() => assert.fail('외부 요청 금지'), false)
  assert.equal(await tick(), 403)
})

test('Edge 함수 실행 — 가짜 Drive·Buffer 전송으로 채널별 본문과 계정, 전송 결과, 중복 방지 확인', async () => {
  const { id } = await posted(['youtube','instagram','tiktok'])
  const sent = []
  let noResponse = false
  const links = {
    instagram: 'https://www.instagram.com/reel/sample', youtube: 'https://youtu.be/sample7',
    tiktok: 'https://www.tiktok.com/@theweekly_magazine/video/1301',
  }
  const tick = await worker(async (url, options) => {
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'test' })
    if (url.startsWith('https://www.googleapis.com/drive/v3/files/')) {
      return url.includes('alt=media') ? new Response('test', { status: 206 }) : Response.json({ size: 4 })
    }
    if (url === 'https://uploads.buffer.com/uploads') return Response.json({ id: 'test-asset' })
    assert.equal(url, 'https://api.buffer.com')
    const { query, variables } = JSON.parse(options.body)
    const reply = data => Response.json({ data })
    if (query.includes('organizations')) return reply({ account: { organizations: [{ id: 'test-org' }] } })
    if (query.includes('channels(input:')) return reply({ channels: [
      { id: 'wrong-channel', service: 'tiktok', name: 'other', displayName: 'theweekly_magazine' },
      ...Object.keys(links).map(service => ({ service, id: service, name: 'theweekly_magazine', displayName: '더위클리' })),
    ] })
    if (query.includes('dailyPostingLimits')) return reply({ now: [] })
    if (query.includes('createPost')) {
      sent.push(variables.input)
      if (noResponse) throw new Error('등록 요청 직후 연결 끊김')
      return reply({ createPost: { post: { id: variables.input.channelId, status: 'sending' } } })
    }
    assert.ok(query.includes('post(input:'))
    return reply({ p0: { status: 'sent', externalLink: links[variables.i0.id] } })
  })
  assert.equal(await tick('wrong-key'), 403)
  assert.equal(sent.length, 0)
  for (let i = 0; i < 4; i++) assert.equal(await tick(), 200)
  assert.deepEqual(sent.map(p => [p.channelId,p.text]), ['instagram','tiktok','youtube'].map(s => [s,s + ' 기사 ' + WEB]))
  assert.equal(sent[2].metadata.youtube.title, '영상')
  const final = await status(id)
  assert.deepEqual(final.channels.map(c => c.status), ['올림','올림','올림','올림'])
  for (const c of final.channels.slice(1)) assert.equal(c.url, links[c.service])
  noResponse = true
  const second = await prepare(['instagram'])
  await approve(second.id); await release(second.id)
  const secondHome = await claim()
  await reviewer('home_post_done($1,$2)', [secondHome.id,WEB + '2'])
  await reviewer('news_confirm_home($1,$2)', [second.id,WEB + '2'])
  assert.equal(await tick(), 200)
  assert.equal((await status(second.id)).channels[1].status, '확인 필요')
  assert.equal(await tick(), 200)
  assert.equal(sent.length, 4)
})

test('제작·검수 권한, 비활성 계정·자동화 계정 차단, 원표 직접 수정 및 원본 교체 금지', async () => {
  const { id, story } = await prepare()
  const agent = randomUUID(), inactive = randomUUID()
  await db.query("insert into profiles values($1,'admin',true,true),($2,'admin',false,false)", [agent, inactive])
  for (const u of [STAFF, agent, inactive]) {
    assert.equal(await run(u, 'news_member()'), false)
    assert.equal(Number(await run(u, '(select count(*) from news_articles)')), 0)
    assert.equal(Number(await run(u, '(select count(*) from news_log)')), 0)
    await assert.rejects(run(u, "news_create($1,'{}',null)", [randomUUID()]), error('42501'))
    await assert.rejects(run(u, "news_change($1,2,'approve',$2)", [id,{ independent: true }]), error('42501'))
    await assert.rejects(run(u, 'news_release($1,2)', [id]), error('42501'))
  }
  await assert.rejects(run(null, 'news_member()', [], 'anon'), error('42501'))
  await assert.rejects(run(WRITER, "popup_story_save($1,1,null,'{}')", [story]), error('42501'))
  await db.exec('set role authenticated')
  try {
    for (const q of ["update news_articles set status='approved'", 'delete from news_log', 'delete from news_events', 'select * from private.news_social'])
      await assert.rejects(db.query(q), error('42501'))
  } finally { await db.exec('reset role') }
  await assert.rejects(reviewer("news_change($1,2,'approve','{}')", [id]), error('42501'))
  await reviewer('content_review_roles_save($1,$2)', [[WRITER], [LEAD,WRITER]])
  try {
    await assert.rejects(run(WRITER, "news_change($1,2,'approve',$2)", [id,{ independent: true }]), error('42501'))
  } finally { await reviewer('content_review_roles_save($1,$2)', [[WRITER], [LEAD]]) }
})
test('취재 일정 동시 수정 충돌과 기사 연결 실패 시 원고까지 롤백, 1회 연결 성공', async () => {
  const draft = { id: randomUUID(), title: '현장 일정', starts_at: '2027-01-01T11:00:00+09:00', ends_at: '2027-01-01T12:00:00+09:00',
    location: '현장', assignee: '취재팀', details: '입장 동선', status: 'tentative' }
  const save = data => run(WRITER, 'to_jsonb(news_save_event($1))', [data])
  const old = await save(draft)
  const newer = await save({ ...old, status: 'confirmed' })
  await assert.rejects(save({ ...old, status: 'cancelled' }), error('40001'))
  const story = randomUUID(), make = e => run(WRITER, "news_create($1,$2,$3)", [story, { title: '현장취재' }, e])
  await assert.rejects(make(old), error('40001'))
  assert.equal(await one('select id from popup_stories where id=$1',[story]), undefined)
  assert.equal(await one('select id from news_articles where story_id=$1',[story]), undefined)
  const id = await make(newer)
  assert.equal((await one('select article_id from news_events where id=$1',[draft.id])).article_id, id)
  await assert.rejects(run(WRITER, 'news_create($1,$2,$3)', [randomUUID(), { title: '두번째' }, newer]), /연결/)
})
test('이해관계 있는 검수자, 이용 기한 경과, 공시 누락, 근거 누락을 각 단계에서 거절', async () => {
  const { id, pkg } = await prepare([], undefined, false)
  const submit = data => run(WRITER, "news_change($1,1,'submit',$2)", [id, data])
  await assert.rejects(submit({ ...pkg, rights_until: '2020-01-01' }), /기한/)
  await assert.rejects(submit({ ...pkg, brief: { ...pkg.brief, relation: 'provided' } }), /공시/)
  await assert.rejects(submit({ ...pkg, visits: [{ site: 'S1', evidence: '' }] }), /근거/)
  await submit({ ...pkg, brief: { ...pkg.brief, business_id: LEAD } })
  await assert.rejects(approve(id), error('42501'))
  assert.equal((await one('select status from news_articles where id=$1', [id])).status,'review')
})
test('승인 취소와 재작성은 새 판본으로, 재승인 후 발행·후속 점검과 정정 이력을 한 기사에 보관', async () => {
  const { id, story, web, pkg } = await prepare([])
  await approve(id)
  await assert.rejects(reviewer("news_change($1,3,'return','{}')", [id]), /사유/)
  await reviewer("news_change($1,3,'return',$2)", [id, { note: '현장 동선 보충' }])
  await assert.rejects(release(id), error('40001'))
  const doc = { ...pkg.story_doc, title: '현장 취재 수정본' }
  await run(WRITER, "popup_story_save($1,1,null,$2)", [story,doc])
  const files = ['1.jpg','2.jpg'].map(name => ({ name, path: web + '/v2/' + name }))
  for (const f of files) await db.query("insert into storage.objects values('review-files',$1,$2)", [f.path, { mimetype: 'image/jpeg', size: 8 }])
  await run(WRITER, "content_review_submit($1,2,$2,'홈페이지','고친 본문',$3)", [web,doc.title,JSON.stringify(files)])
  await run(WRITER, 'popup_story_sent($1,$2,$3)', [story,web,doc])
  const { photos } = await one('select jsonb_agg(id order by sort) photos from content_review_files where review_id=$1 and version=2', [web])
  const data = { ...pkg, home_version: 2, story_doc: doc, home_post: { ...pkg.home_post, photos, title: doc.title } }
  await assert.rejects(run(WRITER, "news_change($1,4,'submit',$2)", [id, pkg]), error('40001'))
  await run(WRITER, "news_change($1,4,'submit',$2)", [id, data])
  await reviewer("news_change($1,5,'approve',$2)", [id, { independent: true }])
  await assert.rejects(run(WRITER, "news_followup($1,'15분 점검','게시물 확인')", [id]), /발행/)
  await reviewer('news_release($1,6)', [id])
  const h = await claim()
  assert.equal(h.title, doc.title)
  assert.ok(h.photos.every(x => x.includes('/v2/')))
  await reviewer('home_post_done($1,$2)', [h.id, WEB])
  await confirm(id)
  for (const kind of ['15분 점검','24시간 점검','7일 점검','정정 접수','정정 확인','후속 취재'])
    await run(WRITER, 'news_followup($1,$2,$3)', [id,kind,'확인 기록'])
  const history = (await db.query('select revision,action,snapshot from news_log where article_id=$1 order by id', [id])).rows
  assert.deepEqual(history.filter(x => x.action === '승인').map(x => x.snapshot.home_version), [1,2])
  assert.deepEqual(history.slice(-6).map(x => x.revision), [6,6,6,6,6,6])
})
test('파일 전송 준비 중 보류, 오래된 작업, 같은 실행의 중복 전송은 외부 등록 직전에 중지', async () => {
  const { id } = await posted(['instagram','youtube'])
  const { posts: first } = await begin((await take()).job)
  const send = post => service('news_dispatch_send($1)', [post])
  await reviewer("news_hold($1,'게시 직전 확인')", [id])
  await assert.rejects(send(first.instagram), error('22023'))
  await mark(first.instagram,'실패')
  await reviewer('news_resume($1)', [id])
  await assert.rejects(send(first.instagram), error('40001'))
  await reviewer("news_retry($1,'instagram')", [id])
  const { posts: retry } = await begin((await take()).job)
  await assert.rejects(send(first.instagram), error('40001'))
  await send(retry.instagram)
  await assert.rejects(send(retry.instagram), error('40001'))
  await reviewer("news_hold($1,'보류 중에도 전송 결과 확인')", [id])
  assert.equal((await take()).job, null)
  await mark(retry.instagram, '올림', 'https://www.instagram.com/reel/sample')
  assert.deepEqual((await status(id)).channels.map(x => x.status), ['올림','올림','보류'])
})
