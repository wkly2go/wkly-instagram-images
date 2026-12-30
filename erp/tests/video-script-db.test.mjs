import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

// 릴스 멘트 확인 흐름을 실제 DB 로: 요청 → 맥이 멘트 저장 → 팀원이 고침 → 맥이 그 멘트로 다시 받음
const read = n => readFileSync(new URL(`../supabase/migrations/${n}`, import.meta.url), 'utf8')
const ME = '00000000-0000-4000-8000-000000000001'
const KEY = 'wkly_' + 'a'.repeat(48)
const plan = { title: '응원봉', cover: { name: '응원봉', tags: [], lines: ['옛 줄'], photo: { clip: 2 } }, blocks: [
  { role: 'open', label: '', say: '가 봤어?', read: '가 봤어?', shots: [{ clip: 1 }] }, { role: 'brand', label: 'HYBE', say: '하이브 팝업이야.', read: '하이브 팝업이야.', shots: [{ clip: 2 }] },
  { role: 'space', label: '월', say: '벽이 화면이야.', read: '벽이 화면이야.', shots: [{ clip: 3 }] }, { role: 'space', label: '단상', say: '육각이야.', read: '육각이야.', shots: [{ clip: 4 }] },
  { role: 'close', label: '', say: '뭐가 끌려?', read: '뭐가 끌려?', facts: [], shots: [{ clip: 5 }] }] }

test('멘트 확인: 저장 → 고치기 → 그 멘트로 만들기', async () => {
  const db = new PGlite()
  const jobs = read('20261127160000_video_edit_jobs.sql').split('-- 미리보기 보관함')[0]
  await db.exec(`create schema storage; create table storage.buckets(id text, allowed_mime_types text[]); create role anon; create role authenticated; create role service_role; create schema auth; create schema private;
    create table public.profiles(id uuid primary key); insert into public.profiles values ('${ME}');
    create table public.usage_checks(key text primary key, area text, device text, who text, title text, steps text, expect text, path text, since date, sort int);
    create function auth.uid() returns uuid language sql as $$ select '${ME}'::uuid $$;
    create function public.is_active_member() returns boolean language sql as $$ select coalesce(current_setting('t.member', true), 'on') = 'on' $$;
    create function public.is_admin() returns boolean language sql as $$ select false $$;
    create table public.sent(title text, body text); create function public.notify(a uuid, b text, c text, d text, e text) returns void language sql as $$ insert into public.sent values (c, d) $$;`)
  await db.exec(jobs); await db.exec('alter table public.video_edit_jobs add column removed_at timestamptz'); await db.exec(read('20261127161000_video_worker_token.sql')); for (const f of ['20261223230000_video_script_review.sql', '20261224040000_reel_editor.sql', '20261224060000_reel_two_covers.sql']) await db.exec(read(f))
  await db.query(`insert into private.video_worker_tokens(token_hash, name) values (encode(sha256(convert_to($1, 'UTF8')), 'hex'), 't')`, [KEY])
  const { rows: [{ id }] } = await db.query(`insert into public.video_edit_jobs(title, source_folder, review_script) values ('응원봉', 'a', true) returning id`)
  const claim = async () => (await db.query(`select public.agent_video_job_claim($1, 'mac') j`, [KEY])).rows[0].j
  const confirm = p => db.query('select public.video_script_confirm($1, $2)', [id, JSON.stringify(p)])

  await assert.rejects(db.query(`select public.agent_video_job_claim('wkly_x', 'mac')`), /유효하지 않은 열쇠/)
  const first = await claim()
  assert.deepEqual([first.review, first.script], [true, null])
  await db.query('select public.agent_video_script_save($1, $2, $3)', [KEY, id, JSON.stringify(plan)])
  assert.equal(await claim(), null)
  assert.deepEqual((await db.query('select * from public.sent')).rows, [{ title: '릴스 멘트 확인', body: '응원봉' }])

  const says = plan.blocks.map(b => b.say), edit = { says, facts: [['기간', '12.15 – 12.27']], cover: { name: ' HYBE 응원봉 ', tags: ['비디오 월'], lines: ['새 줄'] } }
  await assert.rejects(confirm({ ...edit, says: says.slice(1) }), /형식/)
  await assert.rejects(confirm({ ...edit, says: ['', ...says.slice(1)] }), /비울 수 없습니다/)
  await assert.rejects(confirm({ ...edit, says: [says[0], says[1], '', ' ', says[4]] }), /하나는/)
  await assert.rejects(confirm({ ...edit, cover: { ...edit.cover, name: ' ' } }), /표지 이름/)
  await db.exec(`set t.member = 'off'`); await assert.rejects(confirm(edit), /팀원만/); await db.exec(`set t.member = 'on'`)
  await confirm({ ...edit, says: [says[0], '하이브가 연 팝업이야.', '', says[3], says[4]] })
  const next = await claim()
  assert.equal(next.review, false)
  assert.deepEqual(next.script.blocks.map(b => b.label), ['', 'HYBE', '단상', ''])
  assert.deepEqual([next.script.blocks[0].read, next.script.blocks[1].say, next.script.blocks[1].read], ['가 봤어?', '하이브가 연 팝업이야.', ''])
  assert.deepEqual([next.script.blocks[3].facts, next.script.cover], [[['기간', '12.15 – 12.27']], { name: 'HYBE 응원봉', tags: ['비디오 월'], lines: ['새 줄'], photo: { clip: 2 } }])
  await assert.rejects(confirm(edit), /멘트를 확인할 수 있는 요청이 아닙니다/)

  // 커버 고르기: 모양 이름만 보내면 그 모양의 사진이 함께 온다. 없는 모양은 거절
  const covers = [{ style: 'ask', name: '이게 전부', tags: [], lines: ['응원봉?'], photo: { clip: 1, ring: { x: 0.5, y: 0.5, w: 0.2, h: 0.2 } } }, { style: 'grid', name: '이 중에', tags: [], lines: ['하나는?', ''], photo: { clip: 3 }, more: [{ clip: 4 }] }]
  await db.query(`update public.video_edit_jobs set status = '멘트 확인', script_ok_at = null, plan = plan || $2 where id = $1`, [id, JSON.stringify({ form: 'two', cover: covers[0], covers })])
  const two = { ...edit, says: next.script.blocks.map(b => b.say), facts: [] }
  await assert.rejects(confirm({ ...two, cover: { ...edit.cover, style: 'lens' } }), /고른 커버/)
  await confirm({ ...two, cover: { style: 'grid', name: '골라 봐', tags: [], lines: ['내 것은?', ''] } })
  assert.deepEqual((await claim()).script.cover, { ...covers[1], name: '골라 봐', lines: ['내 것은?', ''] })
})

test('화면에서 고치기: 저장 번호 · 빈칸 · 이대로 만들기 · 완성본 다시 고치기', async () => {
  const db = new PGlite()
  await db.exec(`create schema storage; create table storage.buckets(id text, allowed_mime_types text[]); insert into storage.buckets values ('video-edits', '{video/mp4}'); create role anon; create role authenticated; create role service_role; create schema auth; create schema private;
    create table public.profiles(id uuid primary key); insert into public.profiles values ('${ME}');
    create table public.usage_checks(key text primary key, area text, device text, who text, title text, steps text, expect text, path text, since date, sort int);
    create function auth.uid() returns uuid language sql as $$ select '${ME}'::uuid $$;
    create function public.is_active_member() returns boolean language sql as $$ select coalesce(current_setting('t.member', true), 'on') = 'on' $$;
    create function public.is_admin() returns boolean language sql as $$ select false $$;
    create function public.notify(a uuid, b text, c text, d text, e text) returns void language sql as $$ select $$;`)
  await db.exec(read('20261127160000_video_edit_jobs.sql').split('-- 미리보기 보관함')[0])
  await db.exec('alter table public.video_edit_jobs add column removed_at timestamptz')
  for (const f of ['20261127161000_video_worker_token.sql', '20261223230000_video_script_review.sql', '20261224040000_reel_editor.sql', '20261224060000_reel_two_covers.sql']) await db.exec(read(f))
  await db.exec(read('20261224060000_reel_two_covers.sql')) // 두 번 적용해도 같아야 함
  await db.exec('create table public.studio_items(series text constraint studio_items_series_check check (true)); create table public.studio_templates(kind text, series text, body jsonb, constraint studio_templates_series_check check (true), constraint studio_templates_shape check (true))')
  await db.exec(read('20261226170500_studio_series_design.sql'))
  await db.exec(read('20261226190000_route_curation_swap.sql'))
  const route = read('20261226210000_route_reels.sql'); await db.exec(route.slice(route.indexOf('create or replace function private.reel_plan_problem'), route.indexOf('notify pgrst')))
  await db.query(`insert into private.video_worker_tokens(token_hash, name) values (encode(sha256(convert_to($1, 'UTF8')), 'hex'), 't')`, [KEY])
  const claim = async () => (await db.query(`select public.agent_video_job_claim($1, 'mac') j`, [KEY])).rows[0].j
  const row = async i => (await db.query('select * from public.video_edit_jobs where id = $1', [i])).rows[0]
  const save = (i, rev, p, make = false) => db.query('select public.video_plan_save($1, $2, $3, $4) r', [i, rev, JSON.stringify(p), make]).then(r => r.rows[0].r)
  const again = i => db.query('select public.video_edit_again($1) r', [i]).then(r => r.rows[0].r)
  const { rows: [{ id }] } = await db.query(`insert into public.video_edit_jobs(title, source_folder, review_script, look) values ('응원봉', 'a', true, '{"note":{"y":500}}') returning id`)
  assert.deepEqual((await claim()).look, { note: { y: 500 } }, '고른 템플릿의 자리가 맥에 간다')

  const full = { ...plan, place: '하이브', clips: ['a.mov', 'b.mov'], look: { note: { y: 500 } }, proxy: { path: `${id}/clips-1.mp4`, made: new Date().toISOString(), clips: [] },
    blocks: plan.blocks.map(b => ({ ...b, shots: b.shots.map(s => ({ ...s, start: 0, seconds: 2, people: true })) })) }
  await assert.rejects(save(id, 0, full), /고칠 수 있는 요청이 아닙니다/, '맥이 만드는 중에는 못 고침')
  await db.query('select public.agent_video_script_save($1, $2, $3)', [KEY, id, JSON.stringify(full)])

  const blank = structuredClone(full); blank.blocks[2].say = ''
  assert.equal(await save(id, 0, { ...blank, clips: ['남의것'], proxy: { path: '남의것' } }), 1, '고치는 중에는 빈칸을 저장함')
  assert.deepEqual([(await row(id)).plan.clips, (await row(id)).plan.proxy.path], [full.clips, full.proxy.path], '촬영 파일 이름과 편집용 영상 자리는 화면이 바꾸지 못함')
  await assert.rejects(save(id, 0, full), /다른 사람이 먼저/)
  await assert.rejects(save(id, 1, blank, true), /1자부터 90자/)
  const swap = structuredClone(full); swap.blocks.reverse()
  await assert.rejects(save(id, 1, swap), /순서/)
  await assert.rejects(save(id, 1, { ...full, blocks: full.blocks.map(b => ({ ...b, shots: [] })) }), /컷이 1개부터/)
  await assert.rejects(save(id, 1, { ...full, blocks: full.blocks.map(b => ({ ...b, shots: [{ clip: 'x', start: 0, seconds: 1 }] })) }), /컷 형식/)
  await db.exec(`set t.member = 'off'`); await assert.rejects(save(id, 1, full), /팀원만/); await assert.rejects(again(id), /팀원만/); await db.exec(`set t.member = 'on'`)
  const put = structuredClone(full); put.blocks[2].put = { note: { x: 80 } }; put.look = { sub: { off: true } }
  assert.equal(await save(id, 1, put, true), 2)
  const got = await claim()
  assert.deepEqual([got.review, got.draft, got.script.look, got.script.blocks[2].put], [false, null, put.look, put.blocks[2].put])
  assert.equal('covers' in got.script || 'hand' in got.script, false, '예전 모양의 지시서에는 새 칸이 생기지 않음')
  await assert.rejects(again(id), /완성된 영상만/)

  // 완성본은 그대로 두고 새 요청으로
  await db.query(`update public.video_edit_jobs set status = '완료', plan = plan || '{"segments":[1],"voice_note":"x"}' where id = $1`, [id])
  const next = await again(id)
  assert.equal(await again(id), next, '두 번 눌러도 하나')
  const copy = await row(next)
  assert.deepEqual([copy.status, copy.parent_id, copy.script_ok_at, copy.plan.segments, copy.plan.blocks[2].put, copy.rev], ['멘트 확인', id, null, undefined, put.blocks[2].put, 0])
  assert.equal((await row(id)).status, '완료')
  // 편집용 영상이 오래됐으면 맥이 먼저 준비한다
  await db.query(`delete from public.video_edit_jobs where id = $1`, [next])
  await db.query(`update public.video_edit_jobs set plan = jsonb_set(plan, '{proxy,made}', '"2026-01-01T00:00:00Z"') where id = $1`, [id])
  const old = await again(id), ready = await claim()
  assert.deepEqual([ready.id, ready.review, ready.script, ready.draft.blocks.length], [old, true, null, 5])
  await db.query(`update public.video_edit_jobs set status = '완료', plan = '{"segments":[]}' where id = $1`, [old])
  await assert.rejects(again(old), /예전 방식/)

  // 질문으로 여는 릴스: 고른 커버와 모양마다의 문구가 함께 저장되고, 사람이 고친 것이라고 적힌다
  const { rows: [{ id: b }] } = await db.query(`insert into public.video_edit_jobs(title, source_folder, status, plan) values ('둘', 'a', '멘트 확인', $1) returning id`, [JSON.stringify({ ...full, form: 'two' })])
  const face = { style: 'grid', name: '이 중에', tags: [], lines: ['하나는?', ''], photo: { clip: 1, start: 0 }, more: [{ clip: 2, start: 1 }] }
  await assert.rejects(save(b, 0, { ...full, cover: { ...face, style: '없는 모양' } }), /커버 형식/)
  await assert.rejects(save(b, 0, { ...full, cover: { ...face, more: [1, 2, 3, 4] } }), /커버 형식/)
  await save(b, 0, { ...full, cover: face, covers: [face, { ...face, style: 'ask' }] })
  const saved = (await row(b)).plan
  assert.deepEqual([saved.cover, saved.covers.length, saved.hand, saved.form], [face, 2, true, 'two'])

  // 시리즈 릴스: 커버 모양과 서는 자리, 장면의 자리 표시가 남고 시리즈는 화면이 바꾸지 못한다
  const { rows: [{ id: c }] } = await db.query(`insert into public.video_edit_jobs(title, source_folder, status, plan) values ('셋', 'a', '멘트 확인', $1) returning id`, [JSON.stringify({ ...full, form: 'two', series: 'spot' })])
  const spot = { style: 'spot', name: '무지개 방', tags: ['가운데'], lines: ['시험 팝업', '성수', ''], photo: { clip: 1, start: 0 }, here: { x: 280, y: 1200, k: 1 } }
  await save(c, 0, { ...full, series: 'curation', cover: spot, blocks: full.blocks.map((x, i) => (i === 2 ? { ...x, here: { x: 500, y: 1200, k: 1 } } : x)) })
  const third = (await row(c)).plan
  assert.deepEqual([third.series, third.cover, third.blocks[2].here], ['spot', spot, { x: 500, y: 1200, k: 1 }])
})

test('직접 쓰는 릴스: 안내 글이 남으면 두 길 모두 만들지 못하고, 다 적으면 AI 표시 없이 그대로 만든다', async () => {
  const db = new PGlite()
  await db.exec(`create schema storage; create table storage.buckets(id text, allowed_mime_types text[]); create role anon; create role authenticated; create role service_role; create schema auth; create schema private;
    create table public.profiles(id uuid primary key); insert into public.profiles values ('${ME}');
    create table public.usage_checks(key text primary key, area text, device text, who text, title text, steps text, expect text, path text, since date, sort int, status text default '대기');
    create function auth.uid() returns uuid language sql as $$ select '${ME}'::uuid $$; create function public.is_active_member() returns boolean language sql as $$ select true $$; create function public.is_admin() returns boolean language sql as $$ select false $$;
    create function public.notify(a uuid, b text, c text, d text, e text) returns void language sql as $$ select $$;`)
  await db.exec(read('20261127160000_video_edit_jobs.sql').split('-- 미리보기 보관함')[0])
  await db.exec('alter table public.video_edit_jobs add column removed_at timestamptz')
  for (const f of ['20261127161000_video_worker_token.sql', '20261223230000_video_script_review.sql', '20261224040000_reel_editor.sql', '20261224060000_reel_two_covers.sql', '20261230190000_reel_manual.sql']) await db.exec(read(f))
  await db.exec(`update public.usage_checks set status = '됨' where key = 'reel-manual'`)
  await db.exec(read('20261230190000_reel_manual.sql')) // 두 번 적용해도 같고, 사람이 적은 결과는 그대로
  assert.equal((await db.query(`select status, array_length(string_to_array(steps, E'\\n'), 1) n from public.usage_checks where key = 'reel-manual'`)).rows[0].status, '됨')
  const left = { ...plan, clips: ['a.mov'], blocks: plan.blocks.map((b, i) => ({ ...b, say: `(안내) ${i}번 글`, read: `(안내) ${i}번 글`, card: i === 2 ? { kind: 'steps', steps: [{ label: '(안내)할 일' }] } : undefined, shots: b.shots.map(s => ({ ...s, start: 0, seconds: 2, people: true })) })) }
  const add = async p => (await db.query(`insert into public.video_edit_jobs(title, source_folder, status, review_script, look, plan) values ('직접', 'a', '멘트 확인', true, '{"series":"tips","manual":true}', $1) returning id`, [JSON.stringify(p)])).rows[0].id
  const save = (i, rev, p, make) => db.query('select public.video_plan_save($1, $2, $3, $4) r', [i, rev, JSON.stringify(p), make]).then(r => r.rows[0].r)
  const a = await add(left)
  assert.equal(await save(a, 0, left, false), 1, '적는 중에는 안내가 남아 있어도 저장된다')
  await assert.rejects(save(a, 1, left, true), /1번 장면을 아직 적지 않았습니다/)
  const said = { ...left, blocks: left.blocks.map(b => ({ ...b, say: '적은 말', read: '' })) }
  await assert.rejects(save(a, 1, said, true), /3번 장면을/, '단계 이름에 남은 안내도 막는다')
  await assert.rejects(save(a, 1, { ...left, blocks: said.blocks.map((b, i) => ({ ...b, card: undefined, read: i === 3 ? '(안내) 소리' : '' })) }, true), /4번 장면을/)
  assert.equal(await save(a, 1, { ...said, blocks: said.blocks.map(b => ({ ...b, card: b.card && { kind: 'steps', steps: [{ label: '예약' }] } })) }, true), 2)

  const b = await add(left), confirm = says => db.query('select public.video_script_confirm($1, $2)', [b, JSON.stringify({ says, facts: [], cover: { name: '시험', tags: [], lines: [] } })])
  await assert.rejects(confirm(left.blocks.map(x => x.say)), /1번 장면을/)
  await assert.rejects(confirm(['가', '나', '다', '라', '마']), /3번 장면을/)
  await confirm(['가', '나', '', '라', '마'])
  const done = (await db.query('select plan::text p, status from public.video_edit_jobs where id = $1', [b])).rows[0]
  assert.equal(done.status, '대기'); assert.doesNotMatch(done.p, /안내/)
  const acl = (await db.query(`select has_function_privilege('anon', 'public.video_script_confirm(uuid,jsonb)', 'execute') a, has_function_privilege('authenticated', 'public.video_script_confirm(uuid,jsonb)', 'execute') b, has_function_privilege('authenticated', 'private.reel_plan_problem(jsonb,boolean)', 'execute') c`)).rows[0]
  assert.deepEqual(acl, { a: false, b: true, c: false })
})
