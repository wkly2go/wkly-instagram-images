// 검색 개선 표와 홈페이지 함수 (DB 20261231100000 · homepage/wkly_seo_desk.sql)
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), REVIEWER = randomUUID(), MEMBER = randomUUID(), KEY = 'test-key', U = 'https://www.thewklyn.com/schedule/?bmode=view&idx=11'
const file = f => readFile(new URL(`../supabase/${f}`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema cron;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function public.is_active_member()returns boolean language sql stable as $$select auth.uid() in ('${MEMBER}'::uuid,'${REVIEWER}'::uuid)$$;
  create function private.review_is_reviewer(p uuid)returns boolean language sql stable as $$select p='${REVIEWER}'::uuid$$;
  create function private.db_calm()returns boolean language sql as $$select true$$;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table profiles(id uuid primary key,name text);insert into profiles values('${REVIEWER}','검수자'),('${MEMBER}','팀원');
  create table app_settings(key text primary key,value jsonb,updated_at timestamptz);
  create table traffic_metrics(day date,source text,dim text,name text,metrics jsonb);
  create table search_index_pages(url text primary key,kind text,lang text,listed boolean default true,archive boolean default false,created_at timestamptz default now(),google_state text,google_crawled_at timestamptz,google_checked_at timestamptz,naver_sent_at timestamptz,bing_sent_at timestamptz);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table wkly_contents(id bigint primary key,board text,idx bigint,kind text,title text,summary text,area text,addr text,start_date date,end_date date,published_at timestamptz,hidden boolean);
  create table wkly_seo(content_id bigint primary key,board text,idx bigint,kind text,title text,description text,keywords text[],faq jsonb,geo_summary text,model text,updated_at timestamptz,guide jsonb,guide_at timestamptz);
  grant usage on schema auth,public to authenticated,anon,service_role;`)
  await db.exec(await file('migrations/20261231100000_seo_desk.sql'))
  await db.exec((await file('homepage/wkly_seo_desk.sql')).replaceAll('<열쇠 지문>', createHash('sha256').update(KEY).digest('hex')))
  await db.query("insert into search_index_pages(url,kind,lang,naver_sent_at,bing_sent_at,google_checked_at) values($1,'popup','ko',now(),now(),now())", [U])
})
after(() => db.close())
async function as(role, user, sql, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const words = t => ({ title: t, description: '설명', geo_summary: '요약', faq: [], keywords: ['가', '나'] })
const row = (x = {}) => ({ url: U, content_id: 1, kind: 'popup', title: '글', issues: [{ area: 'SEO', say: '없음' }], before: null, after: words('새 제목'), changed: ['title'], need: [], weight: 10, mark: 'm1', base_at: null, ...x })
const sync = async (rows, n = 100) => (await as('service_role', null, 'select seo_fix_sync($1,$2) n', [JSON.stringify(rows), n]))[0].n
const board = async (u = REVIEWER) => (await as('authenticated', u, 'select seo_fix_board() b'))[0].b

test('점검할 때마다 제안만 새로 맞추고, 빈 결과로 지우지 않는다', async () => {
  assert.equal(await sync([row(), row({ content_id: 2 })]), 2)
  assert.equal(await sync([row({ after: words('더 새 제목') })]), 1)
  assert.equal((await board()).open[0].after.title, '더 새 제목')
  await assert.rejects(sync([], 0), /없습니다/)
})
test('팀원은 보기만, 정하기는 검수자만', async () => {
  const b = await board(MEMBER), id = b.open[0].id
  assert.equal(b.may, false)
  await assert.rejects(as('authenticated', MEMBER, 'select seo_fix_keep($1)', [id]), /검수자만/)
  for (const q of ['select * from seo_fixes', 'select seo_desk_seen()', "select seo_fix_done(gen_random_uuid(),null,null,null)"]) await assert.rejects(as('authenticated', REVIEWER, q), /permission denied/)
  await assert.rejects(as('anon', null, 'select seo_fix_board()'), /permission denied/)
})
test('적용하면 검색 사이트에 다시 알릴 차례가 되고, 되돌리면 같은 안을 다시 권하지 않는다', async () => {
  const id = (await board()).open[0].id
  await db.query("insert into traffic_metrics select d::date,'gsc','page',$1,'{\"impressions\":10,\"clicks\":1,\"position\":5}' from generate_series(current_date-4,current_date-2,interval '1 day') d", [U])
  await as('service_role', null, 'select seo_fix_done($1,$2,$3,now())', [id, REVIEWER, JSON.stringify(words('고친 제목'))])
  assert.deepEqual((await db.query('select naver_sent_at,bing_sent_at,google_checked_at from search_index_pages')).rows, [{ naver_sent_at: null, bing_sent_at: null, google_checked_at: null }])
  const [d] = (await board()).done
  assert.deepEqual([d.after.title, d.who, d.was.days, Number(d.was.impressions), d.now], ['고친 제목', '검수자', 3, 10, null])
  await as('service_role', null, 'select seo_fix_done($1,$2,null,null)', [id, REVIEWER])
  assert.equal(await sync([row()]), 0)
  assert.equal(await sync([row({ mark: 'm2' })]), 1)
  await as('authenticated', REVIEWER, 'select seo_fix_keep($1)', [(await board()).open[0].id])
  assert.equal(await sync([row({ mark: 'm2' })]), 0)
})
test('홈페이지: 열쇠가 맞아야 하고, 본 뒤에 바뀐 글은 거절하며, 바꾸기 전 줄을 남긴다', async () => {
  await db.exec("insert into wkly_contents values(1,'schedule',11,'popup','글','본문','성수',null,current_date,current_date+9,now(),false),(2,'schedule',12,'popup','끝난 글','','',null,current_date-9,current_date-1,now(),false),(3,'trend',13,'trend','숨긴 글','','',null,null,null,now(),true)")
  await assert.rejects(as('anon', null, "select wkly_seo_desk('no')"), /forbidden/)
  await assert.rejects(as('anon', null, 'select * from wkly_seo_desk_bak'), /permission denied/)
  const list = (await as('anon', null, 'select wkly_seo_desk($1) l', [KEY]))[0].l
  assert.deepEqual(list.map(x => [x.id, x.seo]), [[1, null]])
  const put = async (w, base) => (await as('anon', null, 'select wkly_seo_desk_put($1,1,$2,$3) at', [KEY, w && JSON.stringify(w), base]))[0].at
  const at = await put(words('하나'), null)
  await assert.rejects(put(words('둘'), null), /changed/)
  const exact = (await db.query('select updated_at::text t from wkly_seo')).rows[0].t
  assert.ok(at); await put(words('둘'), exact)
  assert.deepEqual((await db.query('select title,keywords,model from wkly_seo')).rows, [{ title: '둘', keywords: ['가', '나'], model: 'desk' }])
  await put(null, (await db.query('select updated_at::text t from wkly_seo')).rows[0].t)
  assert.equal((await db.query('select count(*)::int n from wkly_seo')).rows[0].n, 0)
  assert.deepEqual((await db.query("select old->>'title' t from wkly_seo_desk_bak order by id")).rows.map(r => r.t), [null, '하나', '둘'])
})
