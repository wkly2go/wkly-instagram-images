// 제작소 자료 요청 할 일 (20261230130000_studio_material_tasks): 사람이 할 것만, 한 번만, 다 채우면 저절로 끝
import { before, after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { makeHowto, makeInterview, makeRoute, makeVenue } from '../src/lib/studio/autoMake.ts'

const db = new PGlite()
const BOSS = randomUUID(), MAKER = randomUUID(), PROJECT = randomUUID()
const THU = '2027-01-07T00:30:00Z', MON = '2027-01-11T00:30:00Z', WEEK = '2027-01-11'
before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema private;create schema cron;
  create table profiles(id uuid primary key,active boolean,is_agent boolean default false);
  insert into profiles values('${BOSS}',true),('${MAKER}',true);
  create table content_review_roles(one boolean,makers uuid[],reviewers uuid[],quiet uuid[],quiet_to uuid[]);
  create function public.auto_week_on(text)returns boolean language sql as $$select true$$;
  create table auto_drafts(kind text,day date,status text);
  create table auto_slots(id uuid primary key default gen_random_uuid(),day date,hm text default '15:00',line text,form text default '',status text default '자료 기다림',title text default '',wait text[] default '{}',studio_id uuid,job_id uuid);
  create table tasks(id uuid primary key default gen_random_uuid(),title text,memo text,start_date date,due_date date check(start_date is null or due_date is null or start_date<=due_date),assignee_id uuid,project_id uuid,status text,completed_at timestamptz,created_by uuid,origin_ref text);
  create function done_at()returns trigger language plpgsql as $$begin new.completed_at:=case when new.status='완료' then coalesce(new.completed_at,clock_timestamp()) end;return new;end$$;
  create trigger done_at before update on tasks for each row execute function done_at();
  create table cards(task uuid);
  create function private.task_card()returns trigger language plpgsql as $$begin insert into public.cards values(new.id);return null;end$$;
  create function private.task_guess_project(text,text)returns uuid language sql as $$select '${PROJECT}'::uuid$$;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;`)
  const sql = await readFile(new URL('../supabase/migrations/20261230130000_studio_material_tasks.sql', import.meta.url), 'utf8')
  await db.exec(sql); await db.exec(sql) // 두 번 적용해도 같아야 함
  // ROUTE 를 한 주 앞 금요일 촬영분으로 바꾼 뒤의 정의
  await db.exec(`alter table auto_drafts add column if not exists asked_at timestamptz;create table trend_articles(id uuid,publish_on date,removed_at timestamptz);create function public.ai_budget_state(text,boolean default false)returns jsonb language sql as $$select '{"use":"auto","ok":true}'::jsonb$$`)
  const later = await readFile(new URL('../supabase/migrations/20261231237000_route_two_popups.sql', import.meta.url), 'utf8')
  for (const name of ['studio_request_open', 'studio_request_text']) { const from = later.indexOf(`create or replace function private.${name}`); await db.exec(later.slice(from, later.indexOf('$$;', from) + 3)) }
})
after(() => db.close())
beforeEach(() => db.exec(`delete from tasks;delete from private.studio_requests;delete from auto_slots;delete from auto_drafts;delete from content_review_roles;insert into content_review_roles values(true,array['${BOSS}','${MAKER}']::uuid[],'{}',array['${BOSS}']::uuid[],array['${MAKER}']::uuid[])`))
const rows = async (q, a) => (await db.query(q, a)).rows
const slot = async (day, line, wait, more = {}) => (await rows('insert into auto_slots(day,line,form,wait,title,studio_id)values($1,$2,$3,$4,$5,$6)returning id', [day, line, more.form ?? '', wait, more.title ?? '', more.studio ? randomUUID() : null]))[0].id
const tick = async at => (await rows('select private.studio_request_tick($1) r', [at]))[0].r
const tasks = () => rows("select id,title,memo,due_date::text due,assignee_id who,project_id project,status,split_part(origin_ref,':',3) kind,origin_ref ref from tasks order by origin_ref")
const FILM = '아직 쓰지 않은 촬영 영상을 기다립니다', ALLOW = '브랜드의 이미지 사용 허락을 확인해 주세요'
const route = (form, meal = null) => makeRoute(form, '2027-01-15', [], [], meal, []).wait

test('종류마다 한 건: 사람이 찍거나 채울 것만, 알림을 받지 않는 사람 말고 제작 담당에게', async () => {
  await slot('2027-01-11', 'curation', [FILM])
  await slot('2027-01-15', 'route', route('성수'), { form: '성수' })
  await slot('2027-01-13', 'interview', [ALLOW], { title: 'WHAT’S INTERVIEW 가상브랜드', studio: true })
  await slot('2027-01-14', 'venue', ['공간 사진 2장이 더 필요합니다'], { title: 'WHAT’S VENUE 가상공간', studio: true })
  await slot('2027-01-12', 'trend', ['1장 사진 설명, 사진 1장', '2장 사진 설명, 사진 1장', '3장 사진 1장', '4장 사진 1장'], { studio: true })
  await slot('2027-01-18', 'curation', [FILM]) // 그다음 주 것은 넣지 않음
  assert.deepEqual(await tick(THU), { made: 4, updated: 0, closed: 0 })
  const all = Object.fromEntries((await tasks()).map(t => [t.kind, t]))
  assert.deepEqual(Object.keys(all).sort(), ['맛집 정보', '브랜드 허락', '원고 · 사진', '촬영'].sort())
  assert.ok(Object.values(all).every(t => t.who === MAKER && t.project === PROJECT && t.status === '할 일' && t.memo.includes('/review?s=make&of=2027-01-11')))
  const film = all['촬영']
  assert.equal(film.title, '콘텐츠 촬영 (1월 11일 ~ 1월 17일)'); assert.equal(film.due, '2027-01-08')
  assert.match(film.memo, /- 1월 11일\(월\) CURATION: 새로 찍은 팝업 1곳, 영상 10개 이상 · 1월 8일\(금\)까지\n- 1월 15일\(금\) ROUTE 성수: 팝업 2곳 이상 \(지금 0곳\), 맛집 1곳 · 1월 8일\(금\)까지/)
  assert.match(film.memo, /- ROUTE: 20270108_지역 \/ 팝업 이름 \/ 영상 .*잠실.*\n- ROUTE 맛집: 20270108_지역 \/ 맛집 가게이름 \/ 영상/)
  assert.equal(all['맛집 정보'].due, '2027-01-08'); assert.match(all['맛집 정보'].memo, /ROUTE 성수: 가게 이름, 먹은 음식, 맛 한마디/)
  assert.match(all['브랜드 허락'].memo, /1월 13일\(수\) INTERVIEW 가상브랜드: 이미지 사용 허락 확인 · 1월 12일\(화\)까지/)
  assert.match(all['원고 · 사진'].memo, /TREND NOW: 사진 4장 이상 넣기, 빈 글 칸 채우기/); assert.match(all['원고 · 사진'].memo, /VENUE 가상공간: 사진 2장 넣기/)
  assert.ok(Object.values(all).every(t => t.memo.split('\n').every(l => l.length <= 90)))
  assert.equal((await rows('select * from cards')).length, 0)
  assert.deepEqual(await tick(THU), { made: 0, updated: 0, closed: 0 })
})

test('기계가 나중에 하는 것은 할 일로 만들지 않음', async () => {
  await slot('2027-01-11', 'tour', ['혼잡도는 올리는 날 아침 9시대에 채워집니다', '이날 볼 수 있는 팝업 2곳 (3곳부터 만듦)'], { form: '성수', studio: true })
  await slot('2027-01-12', 'howto', ['이번 달 AI 한도에 닿았습니다. 매달 1일 오전 9시에 다시 됩니다.'], { form: 'PLAY' })
  await slot('2027-01-13', 'trend', ['이 날짜의 트렌드 원고를 기다립니다'])
  await slot('2027-01-14', 'trend', ['트렌드 원고를 저절로 쓰는 중입니다'])
  await slot('2027-01-14', 'interview', ['답변이 온 브랜드를 기다립니다'])
  assert.deepEqual(await tick(THU), { made: 0, updated: 0, closed: 0 })
  // 사람이 내린 날의 원고는 저절로 쓰지 않으므로 사람 일
  await db.exec("insert into auto_drafts values('trend','2027-01-13','내림')")
  await tick(THU)
  assert.match((await tasks())[0].memo, /1월 13일\(수\) TREND NOW: 트렌드 원고 넣기/)
})

test('auto-make 가 실제로 적는 글귀를 알아봄', async () => {
  const kinds = async (line, wait, more = {}) => { await db.exec('delete from auto_slots'); await slot('2027-01-13', line, wait, more); return (await rows("select kind,say from private.studio_request_open('2027-01-11','2027-01-17') order by kind")).map(x => `${x.kind}: ${x.say}`) }
  assert.deepEqual(await kinds('route', route('홍대'), { form: '홍대' }), ['맛집 정보: 가게 이름, 먹은 음식, 맛 한마디', '촬영: 팝업 2곳 이상 (지금 0곳), 맛집 1곳'])
  assert.deepEqual(await kinds('route', route('홍대', { name: '가게', dish: '국수', taste: '맑아요', ad: false }), { form: '홍대' }), ['촬영: 팝업 2곳 이상 (지금 0곳), 맛집 1곳'])
  assert.deepEqual(await kinds('venue', makeVenue('2027-01-13', [], []).wait), ['원고 · 사진: 정보와 사진을 갖춘 새 공간 글'])
  assert.deepEqual(await kinds('interview', makeInterview('2027-01-13', [], []).wait), [])
  assert.match((await kinds('howto', makeHowto('DISPLAY', '2027-01-13', [], null).wait, { form: 'DISPLAY' }))[0], /^원고 · 사진: 사진이 있는 .+ 글 \d곳 이상 \(지금 0곳\)$/)
  const code = await readFile(new URL('../src/lib/studio/autoMake.ts', import.meta.url), 'utf8') + await readFile(new URL('../supabase/functions/auto-make/index.ts', import.meta.url), 'utf8')
  for (const said of [FILM, ALLOW, '표지 사진을 넣어 주세요', '저절로 쓴 원고에 고칠 것이 있습니다', '이 날짜의 트렌드 원고를 기다립니다', '트렌드 원고의 카드 글을 기다립니다', '사진을 받지 못했습니다', '맛집 글에서 금액을 빼 주세요', '장이 더 필요합니다']) assert.ok(code.includes(said), said)
})

test('다 채우면 저절로 끝나고, 잠깐 난 오류는 채운 것으로 치지 않음', async () => {
  const a = await slot('2027-01-12', 'curation', [FILM]), b = await slot('2027-01-15', 'route', route('성수'), { form: '성수' })
  await tick(THU)
  await db.query("update auto_slots set wait=array['홈페이지 자료를 읽지 못했습니다.'] where id=$1", [a])
  await db.query("update auto_slots set wait=$2 where id=$1", [b, route('성수', { name: '가게', dish: '국수', taste: '맑아요', ad: false })])
  assert.equal((await tick('2027-01-08T03:30:00Z')).closed, 1) // 맛집 정보만
  assert.deepEqual((await tasks()).map(t => [t.kind, t.status]).sort(), [['맛집 정보', '완료'], ['촬영', '할 일']].sort())
  await db.query("update auto_slots set wait='{}',status='만드는 중',job_id=gen_random_uuid()")
  assert.equal((await tick('2027-01-08T04:30:00Z')).closed, 1)
  assert.ok((await tasks()).every(t => t.status === '완료'))
  // 이 함수가 끝낸 것은 월요일에 새로 빠진 것이 있으면 다시 엶
  await slot('2027-01-14', 'curation', [FILM])
  assert.deepEqual(await tick(MON), { made: 0, updated: 1, closed: 0 })
  const film = (await tasks()).find(t => t.kind === '촬영')
  assert.equal(film.status, '할 일'); assert.equal(film.due, '2027-01-13'); assert.doesNotMatch(film.memo, /ROUTE 성수/)
})

test('월요일에는 아직 빠진 것으로 고치고, 사람이 끝낸 것 · 지운 것 · 고친 것은 그대로', async () => {
  const fill = async () => { await slot('2027-01-12', 'curation', [FILM]); return slot('2027-01-14', 'curation', [FILM]) }
  const id = await fill(); await tick(THU)
  await db.query("update auto_slots set status='확인 대기',wait='{}' where id=$1", [id])
  assert.deepEqual(await tick(MON), { made: 0, updated: 1, closed: 0 })
  let [t] = await tasks(); assert.equal(t.due, '2027-01-11'); assert.doesNotMatch(t.memo, /14일/)
  for (const by of ["update tasks set status='완료'", "update tasks set status='진행 중'", "update tasks set memo=memo||' 내가 적은 말'", "update tasks set due_date='2027-01-20'", "update tasks set start_date=due_date", 'delete from tasks']) {
    await db.exec("delete from tasks;delete from private.studio_requests;delete from auto_slots"); await fill(); await tick(THU)
    await db.exec(by); await slot('2027-01-15', 'curation', [FILM]); const was = await tasks()
    assert.deepEqual(await tick(MON), { made: 0, updated: 0, closed: 0 }, by); assert.deepEqual(await tasks(), was, by)
  }
})

test('다른 요일과 9시 30분 전에는 만들지 않고, 맡길 사람이 없으면 담당을 비움', async () => {
  await slot('2027-01-12', 'curation', [FILM])
  for (const at of ['2027-01-06T00:30:00Z', '2027-01-07T00:10:00Z', '2027-01-07T11:30:00Z']) assert.deepEqual(await tick(at), { made: 0, updated: 0, closed: 0 }, at)
  await db.exec(`update content_review_roles set makers=array['${BOSS}']::uuid[],quiet_to='{}'`)
  await tick(THU); assert.equal((await tasks())[0].who, null)
})
