// 아트리어 구글 광고 수치 받기: 실제 스크립트가 보낸 것을 실제 함수로 받아 저장
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { adCompany } from '../src/lib/adWorkspace.ts'

let handler, dir, saved = [], info = null
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ad-report-'))
  await build({ entryPoints: [new URL('../supabase/functions/ad-google-report/index.ts', import.meta.url).pathname], outfile: join(dir, 'index.mjs'), bundle: true, format: 'esm', logLevel: 'error', plugins: [{ name: 'fake-db', setup(b) {
    b.onResolve({ filter: /^npm:@supabase/ }, () => ({ path: 'db', namespace: 'fake' }))
    b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ contents: 'export const createClient = globalThis.fakeClient' }))
  } }] })
  globalThis.fakeClient = () => ({ rpc: async () => ({ data: 'rkey' }), from: t => ({ upsert: async v => { if (t === 'ad_daily') saved = v; else info = v; return { error: null } } }) })
  globalThis.Deno = { env: { get: () => 'x' }, serve: f => { handler = f } }
  await import(pathToFileURL(join(dir, 'index.mjs')).href)
})
after(() => rm(dir, { recursive: true, force: true }))
const post = (body, key = 'rkey') => handler(new Request('http://x', { method: 'POST', headers: { 'x-ad-key': key }, body: JSON.stringify(body) }))
const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)

/** 구글 애즈 스크립트를 가짜 AdsApp 으로 돌려 보낼 내용을 꺼냄. mutate 가 없어 광고를 바꾸려 하면 실패함 */
async function sent() {
  const src = (await readFile(new URL('../src/lib/googleAdsReport.js', import.meta.url), 'utf8')).replace('__URL__', 'http://x').replace('__KEY__', 'rkey')
  const list = ['1', '2'].map(id => ({ campaign: { id, name: '검색' }, segments: { date: today }, metrics: { impressions: '100', clicks: '7', costMicros: '1500000000', conversions: 0.5 } }))
  let i = 0, out
  new Function('AdsApp', 'Utilities', 'UrlFetchApp', 'console', `${src}\n;main()`)(
    { currentAccount: () => ({ getTimeZone: () => 'Asia/Seoul', getCustomerId: () => '123-456-7890' }), search: () => ({ hasNext: () => i < list.length, next: () => list[i++] }) },
    { formatDate: d => d.toISOString().slice(0, 10) }, { fetch: (_, o) => (out = o, { getResponseCode: () => 200 }) }, { log() {} })
  return out
}

test('스크립트가 보낸 수치를 아트리어 이름표로 저장하고 받은 때를 남김', async () => {
  const o = await sent(), r = await post(JSON.parse(o.payload), o.headers['x-ad-key'])
  assert.deepEqual(await r.json(), { ok: true, saved: 1 })
  assert.deepEqual([saved[0].campaign, saved[0].platform, saved[0].cost, saved[0].clicks, saved[0].conversions], ['[아트리어] 검색', 'Google', 3000, 14, 1])
  assert.deepEqual([adCompany(saved[0].campaign), adCompany('AR_문의_검색_2612'), adCompany('WKLY_전환_검색_2612')], ['아트리어', '아트리어', '더위클리'])
  assert.deepEqual([info.key, info.value.last_day], ['ad_google_report_info', today])
})
test('열쇠가 틀리거나 더위클리 계정이거나 꼴이 틀리면 아무것도 저장하지 않음', async () => {
  saved = []
  const day = { date: today, id: '1', name: '검색', impressions: 1, clicks: 1, cost: 1, conversions: 0 }
  assert.equal((await post({ account: '123-456-7890', days: [day] }, 'x')).status, 403)
  assert.equal((await post({ account: '820-001-7292', days: [day] })).status, 400)
  for (const bad of [{ cost: -1 }, { cost: null }, { date: '2999-01-01' }, { name: ' ' }]) assert.equal((await post({ account: '123-456-7890', days: [day, { ...day, ...bad }] })).status, 400)
  assert.deepEqual(saved, [])
})
