// 포트폴리오 자동 업데이트 DB — 화면에는 권한이 없고, 한 번에 하나만 만들고, 카드 줄과 공유 링크는 그대로 파일만 바뀐다
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), W = randomUUID(), P = randomUUID()
const one = async (q, a = []) => (await db.query(q, a)).rows[0]
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create table profiles(id uuid primary key);
  create schema private;create function private.video_worker_check(p_token text)returns void language plpgsql as $$begin if p_token<>'ok' then raise exception 'no' using errcode='28000'; end if; end$$;
  create table company_docs(id uuid primary key,title text,note text,file_name text,file_path text,file_size bigint,admin_only boolean default false,drive_file_id text,drive_url text,updated_at timestamptz);
  insert into company_docs(id,title,note,file_name,file_path,file_size,drive_file_id) values('${W}','포트폴리오','','a.web.zip','team/old.zip',1,'driveold000'),('${P}','포트폴리오','','a.pdf','team/old.pdf',1,null);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  const sql = await readFile(new URL('../supabase/migrations/20261227063000_portfolio_update.sql', import.meta.url), 'utf8')
  const key = await readFile(new URL('../supabase/migrations/20261227083000_portfolio_worker_key.sql', import.meta.url), 'utf8')
  await db.exec(sql + key); await db.exec(sql + key)
})
after(() => db.close())
const doc = (id, path, drive = null) => ({ id, title: '새 이름', note: '총 3장', file_name: 'b.zip', file_path: path, file_size: 9, drive_file_id: drive })

test('로그인한 사람도 표를 직접 읽지 못한다', async () => {
  for (const role of ['authenticated', 'anon']) {
    await db.exec(`set role ${role}`)
    await assert.rejects(db.query('select * from portfolio_jobs'), /permission denied/)
    await assert.rejects(db.query('select * from portfolio_job_take()'), /permission denied/)
    await db.exec('reset role')
  }
  await assert.rejects(db.query(`select agent_portfolio_pending('x')`), { code: '28000' })
})
test('한 번에 하나 · 맡기 · 파일 바꾸기 · 드라이브에 사본이 있는 예전 파일만 지울 목록', async () => {
  await db.query(`insert into portfolio_posts(idx) values(7)`)
  await db.query(`insert into portfolio_jobs(items) values('[{"idx":7}]')`)
  await assert.rejects(db.query(`insert into portfolio_jobs(items) values('[]')`), /portfolio_jobs_one/)
  assert.equal((await one(`select agent_portfolio_pending('ok') r`)).r, true)
  const job = await one('select * from portfolio_job_take()')
  assert.equal(job.status, '만드는 중')
  assert.equal((await one(`select agent_portfolio_pending('ok') r`)).r, false)
  assert.equal(await one('select * from portfolio_job_take()'), undefined)
  // 카드가 지워졌으면 아무것도 바꾸지 않는다
  await assert.rejects(db.query('select portfolio_job_finish($1,$2,$3)', [job.id, JSON.stringify([doc(W, 'team/n.zip'), doc(randomUUID(), 'team/x')]), '{}']), /카드가 지워져/)
  assert.equal((await one('select file_path from company_docs where id=$1', [W])).file_path, 'team/old.zip')
  const r = await one('select portfolio_job_finish($1,$2,$3) old', [job.id, JSON.stringify([doc(W, 'team/n.zip', 'drivenew000'), doc(P, 'team/n.pdf')]), '{"count":120}'])
  assert.deepEqual(r.old, ['team/old.zip'])
  assert.match((await one('select drive_url from company_docs where id=$1', [W])).drive_url, /drivenew000/)
  assert.equal((await one('select state from portfolio_posts where idx=7')).state, '넣음')
  assert.equal((await one('select status from portfolio_jobs')).status, '완료')
})
test('두 번 멈춘 일은 실패로 남는다', async () => {
  await db.query(`insert into portfolio_jobs(status,tries,updated_at) values('만드는 중',2,now()-interval '2 hours')`)
  assert.equal(await one('select * from portfolio_job_take()'), undefined)
  assert.equal((await one(`select count(*)::int n from portfolio_jobs where status='실패'`)).n, 1)
})
