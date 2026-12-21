import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL, checkHealth, healthBody, healthOk } from '../src/lib/healthCheck.ts'
import { ownerTasks } from '../src/lib/ownerChecklist.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
const env = (k: string) => (read('../.env.production').match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1] ?? '').replace(/["\r]/g, '').trim()

test('the /health address uses the same public values as the screen (no secrets)', () => {
  assert.equal(PUBLIC_SUPABASE_URL, env('VITE_SUPABASE_URL'))
  assert.equal(PUBLIC_SUPABASE_ANON_KEY, env('VITE_SUPABASE_ANON_KEY'))
  // 공개 키(role anon)만 — 서버 전용 키가 섞이지 않게
  const payload = JSON.parse(Buffer.from(PUBLIC_SUPABASE_ANON_KEY.split('.')[1], 'base64url').toString())
  assert.equal(payload.role, 'anon')
})

test('judgement matches the GitHub monitor: login 200 and database 200/204/404', () => {
  assert.equal(healthOk(200, 200), true)
  assert.equal(healthOk(200, 404), true)
  assert.equal(healthOk(200, 500), false)
  assert.equal(healthOk(0, 200), false)
  assert.equal(healthBody({ ok: true, auth: 200, db: 200, ms: 120 }), 'ok 120ms')
  assert.equal(healthBody({ ok: false, auth: 200, db: 0, ms: 8000 }), 'down auth=200 db=0 8000ms')
})

test('checkHealth calls both, tags the ping as health, and treats a network error as down', async () => {
  const calls: { url: string; body?: unknown }[] = []
  const ok = async (url: string, init?: RequestInit) => { calls.push({ url, body: init?.body }); return new Response('ok', { status: 200 }) }
  let t = 0
  const r = await checkHealth(ok, 1000, () => (t += 50))
  assert.equal(r.ok, true)
  assert.ok(calls.some(c => c.url.endsWith('/auth/v1/health')))
  assert.ok(calls.some(c => c.url.endsWith('/rest/v1/rpc/monitor_ping') && c.body === '{"p_source":"health"}'))
  const bad = await checkHealth(async () => { throw new Error('offline') }, 1000)
  assert.deepEqual([bad.ok, bad.auth, bad.db], [false, 0, 0])
})

test('function, route, migration and checklist line', () => {
  const fn = read('../functions/health.ts')
  assert.match(fn, /status: r\.ok \? 200 : 503/)
  assert.match(fn, /'Cache-Control': 'no-store'/)
  assert.ok(JSON.parse(read('../public/_routes.json')).include.includes('/health'))
  const sql = read('../supabase/migrations/20261220170000_health_monitor.sql')
  assert.doesNotMatch(sql, /\bdrop\s+(table|function)|\bdelete\s+from\b/i)
  assert.match(sql, /create or replace function public\.monitor_ping\(p_source text\)/)
  assert.match(sql, /grant execute on function public\.monitor_ping\(text\) to anon/)
  const t = ownerTasks({ kma: true, holiday: true, calendar: true, drive_connected_at: null, anthropic_admin: true, naver_mail: true, figma_boards: 1, photos_no_project: 0 }, '2026-12-20').find(x => x.id === 'health')!
  assert.equal(t.done, false)
  assert.ok(t.steps.join(' ').includes('https://wkly-erp.pages.dev/health'))
  assert.ok(!/(카드|결제 정보를 넣)/.test(t.steps.join(' ').replace('결제 정보는 넣지 않습니다', '')))
})
