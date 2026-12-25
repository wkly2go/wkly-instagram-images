// 집행안 한도 지키기를 처음부터 끝까지: 서버 함수 index.ts 를 가짜 DB · 가짜 메타로 돌리고, 구글 애즈 스크립트도 그대로 실행
import { test, before, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const SHEET = 'sheet-id-0123456789abcdef'
let cells = [], account = '820-001-7292', handler, dir, T, plan, camps, insight, metaDown, gcamps, gcost, netDown, clock, failPause
const RealDate = Date
const iso = () => new RealDate(clock).toISOString()
const KEYS = { ad_autopilot_settings: ['id'], ad_trial_state: ['id'], ad_trial_paused: ['platform', 'campaign_id'], ad_autopilot_actions: ['day', 'campaign_id'], ad_daily: ['date', 'platform', 'campaign'], app_settings: ['key'] }
const RPC = { ad_trial_plan: () => plan, ad_meta_token_get: () => 'tk', ad_naver_keys_get: () => null, gdrive_secret_get: () => 'sync' }
function from(name) {
  const rows = (T[name] ??= []), where = []
  let op = 'select', val, opt = {}, one = false
  const q = {
    select: () => q, order: () => q, limit: () => q, eq: (k, v) => (where.push(r => r[k] === v), q), in: (k, l) => (where.push(r => l.includes(r[k])), q),
    is: (k, v) => (where.push(r => (r[k] ?? null) === v), q), gt: () => q, gte: (k, v) => (where.push(r => r[k] >= v), q), lt: (k, v) => (where.push(r => r[k] < v), q), lte: (k, v) => (where.push(r => r[k] <= v), q),
    single: () => (one = true, q), maybeSingle: () => (one = true, q),
    update: v => (op = 'update', val = v, q), delete: () => (op = 'delete', q), insert: v => (op = 'insert', val = v, q), upsert: (v, o = {}) => (op = 'upsert', val = v, opt = o, q),
    then(ok) {
      const hit = rows.filter(r => where.every(f => f(r)))
      if (op === 'update') hit.forEach(r => Object.assign(r, structuredClone(val)))
      if (op === 'delete') T[name] = rows.filter(r => !hit.includes(r))
      if (op === 'insert') { const r = { id: String(rows.length + 1), ...val }; rows.push(r); return ok({ data: r, error: null }) }
      if (op === 'upsert') for (const v of [val].flat()) { const old = rows.find(r => (KEYS[name] ?? ['id']).every(k => r[k] === v[k])); if (!old) rows.push(structuredClone(v)); else if (!opt.ignoreDuplicates) Object.assign(old, v) }
      ok({ data: one ? structuredClone(hit[0] ?? null) : structuredClone(hit), error: null, count: 0 })
    },
  }
  return q
}
const settings = () => [{ key: 'google_oauth_client_id', value: 'c' }, { key: 'ad_google_trial_sheet', value: SHEET }]
const J = (b, status = 200) => new Response(JSON.stringify(b), { status })
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ad-trial-'))
  await build({ entryPoints: [new URL('../supabase/functions/ad-autopilot/index.ts', import.meta.url).pathname], outfile: join(dir, 'index.mjs'), bundle: true, format: 'esm', logLevel: 'error', plugins: [{ name: 'fake-db', setup(b) {
    b.onResolve({ filter: /^npm:@supabase/ }, () => ({ path: 'db', namespace: 'fake' }))
    b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ contents: 'export const createClient = globalThis.fakeClient' }))
  } }] })
  globalThis.fakeClient = () => ({ from, rpc: async n => ({ data: RPC[n]?.() ?? null, error: null }) })
  globalThis.Deno = { env: { get: () => 'x' }, serve: f => { handler = f } }
  globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock])) } static now() { return clock } }
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url), id = u.pathname.split('/').pop()
    if (u.host === 'oauth2.googleapis.com') return J({ access_token: 't' })
    if (u.pathname === `/drive/v3/files/${SHEET}/export`) return new Response(cells.map(r => r.join('\t')).join('\r\n'))
    assert.equal(u.host, 'graph.facebook.com', '메타 말고 다른 곳을 부르지 않음')
    if (init.method === 'POST') { if (failPause === id) return J({ error: { message: '거절' } }, 400); camps.find(c => c.id === id).status = init.body.get('status'); return J({ success: true }) }
    if (metaDown) return J({ error: { message: '점검 중' } }, 500)
    if (id === 'campaigns') return J({ data: camps })
    if (id === 'insights' && u.searchParams.get('fields') === 'spend' && u.searchParams.get('time_increment')) return J({ data: insight })
    return J({ data: [] })
  }
  await import(pathToFileURL(join(dir, 'index.mjs')).href)
})
after(async () => { globalThis.Date = RealDate; await rm(dir, { recursive: true, force: true }) })
beforeEach(() => {
  clock = RealDate.parse('2027-01-05T03:00:00Z')
  plan = { id: 'p1', total: 2_500_000, start_on: '2026-12-26', end_on: '2027-01-24', media: [{ name: '구글 검색', amount: 1_210_000 }, { name: 'ChatGPT', amount: 440_000 }, { name: '메타', amount: 550_000 }, { name: '예비', amount: 300_000 }] }
  T = { ad_autopilot_settings: [{ id: 1, mode: 'off', monthly_cap: 1_000_000, daily_cap: 60_000, max_step_pct: 20, kill_switch: false, target_cpl: null, min_spend: 30_000, meta_account_id: '12345', naver_customer_id: null }],
    ad_trial_state: [{ id: 1, plan_id: null, running: false, started_at: null, chatgpt: null, seen: {}, verdict: null }], app_settings: settings(), profiles: [{ id: 'ceo', active: true, is_agent: false, role: 'admin', title: '대표' }] }
  camps = [{ id: '1', name: '대관', status: 'ACTIVE', daily_budget: '9000' }, { id: '2', name: '사람이 끔', status: 'PAUSED', daily_budget: '9000' }]
  gcamps = [{ id: '71', status: 'ENABLED' }, { id: '72', status: 'PAUSED' }]
  insight = [{ date_start: '2027-01-05', spend: '10000' }]; gcost = [{ date: '2027-01-05', id: '71', cost: 20_000 }]
  metaDown = netDown = false; failPause = null; cells = []
})
const post = async (action, headers) => { const r = await handler(new Request('http://x', { method: 'POST', headers, body: JSON.stringify(typeof action === 'string' ? { action } : action) })); return { status: r.status, body: await r.json() } }
const guard = async () => (await post('guard', { 'x-sync-key': 'sync' })).body
/** 구글 애즈 스크립트를 가짜 AdsApp · 가짜 시트로 실행. 서버의 답은 미리 받아 둠(스크립트의 fetch 는 기다리지 않는 함수라) */
async function google() {
  const src = Object.entries({ SHEET, URL: 'http://x', START: '2026-12-26', END: '2027-01-24', CAP: '1100000' }).reduce((t, [k, v]) => t.replace(`__${k}__`, v), await readFile(new URL('../src/lib/googleAdsGuard.js', import.meta.url), 'utf8'))
  assert.doesNotMatch(src, /__[A-Z]+__/)
  const state = await post('google_state', {}), iter = l => { let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] } }
  assert.deepEqual(Object.keys(state.body), ['active', 'stop', 'resume'])
  const AdsApp = {
    currentAccount: () => ({ getTimeZone: () => 'Asia/Seoul', getCustomerId: () => account }),
    search: q => iter(/segments\.date/.test(q) ? gcost.map(d => ({ campaign: { id: d.id, name: `검색 ${d.id}` }, segments: { date: d.date }, metrics: { impressions: '10', clicks: '2', costMicros: String(d.cost * 1e6), conversions: 0 } })) : gcamps.filter(c => c.status === 'ENABLED').map(c => ({ campaign: { id: c.id } }))),
    mutate: m => { const u = m.campaignOperation.update; assert.match(u.resourceName, /^customers\/8200017292\/campaigns\/\d+$/); gcamps.find(c => c.id === u.resourceName.split('/').pop()).status = u.status; return { isSuccessful: () => true, getErrorMessages: () => [] } },
  }
  const Utilities = { formatDate: () => new RealDate(clock + 9 * 3600_000).toISOString().slice(0, 10) }
  const range = { setNumberFormat: () => range, setValues: v => { cells = v }, getValue: () => cells[0]?.[4] ?? '' }
  const SpreadsheetApp = { openById: id => (assert.equal(id, SHEET), { getSheets: () => [{ getMaxRows: () => 1000, getRange: () => range }] }) }
  const UrlFetchApp = { fetch: (_, o) => { if (netDown) throw new Error('닿지 않음'); assert.deepEqual([o.headers, o.payload], [undefined, '{"action":"google_state"}']); return { getResponseCode: () => state.status, getContentText: () => JSON.stringify(state.body) } } }
  new Function('AdsApp', 'Utilities', 'SpreadsheetApp', 'UrlFetchApp', 'console', `${src}\n;main()`)(AdsApp, Utilities, SpreadsheetApp, UrlFetchApp, { log() {} })
}
const g = id => gcamps.find(c => c.id === id).status, m = id => camps.find(c => c.id === id).status
const notes = () => (T.notifications ?? []).map(n => n.title)

test('열쇠가 틀리면 거절 · 집행안이 없으면 아무것도 바꾸지 않음', async () => {
  assert.equal((await post('guard', {})).status, 403)
  plan = null
  assert.ok((await guard()).skipped); await google()
  assert.deepEqual([m('1'), g('71')], ['ACTIVE', 'ENABLED'])
})
test('평소: 켜진 채로 두고 구글 비용을 광고 성과에 적음', async () => {
  await google(); const r = await guard()
  assert.deepEqual([r.verdict.stop, r.verdict.spent, m('1'), g('71')], [false, 430_000, 'ACTIVE', 'ENABLED'])
  assert.deepEqual(T.ad_daily.map(d => [d.platform, d.cost]), [['Google', 20_000]])
})
test('하루 한도: 두 매체 모두 멈추고, 다음 날 8시 뒤에 서버가 멈춘 것만 다시 켬', async () => {
  insight[0].spend = '80000'; await google(); await guard(); await google()
  assert.deepEqual([m('1'), g('71')], ['PAUSED', 'PAUSED'])
  assert.deepEqual(notes(), ['[광고 집행] 오늘 한도에 닿아 멈췄습니다'])
  clock = RealDate.parse('2027-01-05T21:00:00Z'); await google(); await guard(); await google() // 다음 날 6시
  assert.deepEqual([m('1'), g('71')], ['PAUSED', 'PAUSED'])
  clock = RealDate.parse('2027-01-05T23:30:00Z'); await google(); await guard(); await google() // 8시 30분
  assert.deepEqual([m('1'), m('2'), g('71'), g('72')], ['ACTIVE', 'PAUSED', 'ENABLED', 'PAUSED'])
  assert.equal(T.ad_trial_paused.length, 0)
})
test('총액: 모두 멈추고 다음 날에도 다시 켜지 않음', async () => {
  insight = [{ date_start: '2027-01-04', spend: '700000' }]; gcost = [{ date: '2027-01-04', id: '71', cost: 1_150_000 }]
  await google(); await guard(); await google()
  assert.deepEqual([m('1'), g('71')], ['PAUSED', 'PAUSED'])
  clock += 24 * 3600_000; await google(); await guard(); await google()
  assert.deepEqual([m('1'), g('71')], ['PAUSED', 'PAUSED'])
})
test('메타 숫자를 하루 넘게 못 받으면 멈추고, 돌아오면 다시 켬', async () => {
  await google(); await guard(); metaDown = true
  clock += 25 * 3600_000; await google()
  assert.equal(g('71'), 'PAUSED')
  metaDown = false; await guard(); await google()
  assert.equal(g('71'), 'ENABLED')
})
test('사람이 집행안을 멈추면 모두 끄고 손을 뗌 · 못 끈 것이 있으면 다음 시간에 다시', async () => {
  await google(); await guard(); plan = null; failPause = '1'
  await guard(); assert.equal(T.ad_trial_state[0].running, true); assert.ok(notes().includes('[광고 집행] 끄지 못한 광고가 있습니다'))
  failPause = null; await guard(); await google()
  assert.deepEqual([m('1'), g('71'), T.ad_trial_state[0].running], ['PAUSED', 'PAUSED', false])
  camps[0].status = 'ACTIVE'; gcamps[0].status = 'ENABLED' // 시험이 끝난 뒤 따로 승인받아 켠 광고
  await guard(); await google()
  assert.deepEqual([m('1'), g('71')], ['ACTIVE', 'ENABLED'])
})
test('인트라넷에 닿지 못해도 구글 몫을 다 쓰면 스스로 멈춤', async () => {
  await google(); netDown = true; await google()
  assert.equal(g('71'), 'ENABLED')
  gcost = [{ date: '2027-01-05', id: '71', cost: 1_100_000 }]; await google()
  assert.equal(g('71'), 'PAUSED')
})
test('아침 판단: 자동 운영이 꺼져 있어도 집행안이 있으면 돌고, 없으면 수치만 받음', async () => {
  const tick = async () => (await post('tick', { 'x-sync-key': 'sync' })).body
  const r = await tick(); assert.equal(r.mode, 'auto'); assert.equal(r.mtd_spend, 10_000)
  plan = null; const off = await tick(); assert.equal(off.mode, 'off'); assert.equal(off.proposals, 0); assert.equal(off.executed, 0)
})
test('집행안의 준비된 광고: 승인된 집행안이 있을 때만 · 낮에만 · 몫 안에서 한 번만 켬', async () => {
  const row = budget => [{ id: 'a1', plan_id: 'p1', platform: 'meta', spec: { name: '새 광고', budget }, status: '준비', ids: { campaign: '2' }, created_at: '' }], live = plan
  T.ad_plan_ads = row(400_000)
  plan = null; await guard(); assert.equal(m('2'), 'PAUSED')
  plan = live; clock = RealDate.parse('2027-01-05T14:00:00Z'); await google(); await guard() // 23시
  assert.equal(m('2'), 'PAUSED')
  clock = RealDate.parse('2027-01-06T01:00:00Z'); await google(); await guard()
  assert.deepEqual([m('2'), T.ad_plan_ads[0].status], ['ACTIVE', '켜짐'])
  assert.ok(notes().includes('[광고 집행] 승인하신 광고를 켰습니다'))
  camps[1].status = 'PAUSED'; await google(); await guard() // 사람이 끈 것은 되살리지 않음
  assert.equal(m('2'), 'PAUSED')
  T.ad_plan_ads = row(600_000); await google(); await guard() // 메타 몫(500,000)을 넘음
  assert.deepEqual([m('2'), T.ad_plan_ads[0].status], ['PAUSED', '준비'])
})

test('쉬는 날에는 멈추고 다음 날 8시 뒤에 다시 켬 · 시작 전과 끝난 뒤', async () => {
  T.app_settings = [...settings(), { key: 'ad_trial_limits', value: { plan_id: 'p1', total: 2_300_000, start_on: '2026-12-28', end_on: '2027-01-22', off_days: ['2027-01-05'], drop: ['예비'] } }]
  await google(); await guard(); await google()
  assert.deepEqual([m('1'), g('71')], ['PAUSED', 'PAUSED'])
  assert.deepEqual(notes(), ['[광고 집행] 오늘은 광고를 쉽니다'])
  clock = RealDate.parse('2027-01-05T23:30:00Z'); await google(); await guard(); await google()
  assert.deepEqual([m('1'), g('71')], ['ACTIVE', 'ENABLED'])
  clock = RealDate.parse('2027-01-23T01:00:00Z'); await guard(); await google()
  assert.deepEqual([m('1'), g('71')], ['PAUSED', 'PAUSED'])
})
