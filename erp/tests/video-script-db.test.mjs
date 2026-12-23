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
    create function auth.uid() returns uuid language sql as $$ select '${ME}'::uuid $$;
    create function public.is_active_member() returns boolean language sql as $$ select coalesce(current_setting('t.member', true), 'on') = 'on' $$;
    create function public.is_admin() returns boolean language sql as $$ select false $$;
    create table public.sent(title text, body text); create function public.notify(a uuid, b text, c text, d text, e text) returns void language sql as $$ insert into public.sent values (c, d) $$;`)
  await db.exec(jobs); await db.exec('alter table public.video_edit_jobs add column removed_at timestamptz'); await db.exec(read('20261127161000_video_worker_token.sql')); await db.exec(read('20261223230000_video_script_review.sql'))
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
})
