// 아트리어 구글 광고 수치 받기: 실제 스크립트가 시트에 적은 것을 실제 함수로 읽어 저장
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { adCompany } from '../src/lib/adWorkspace.ts'

let handler, dir, saved = [], info = null, tsv = ''
const SHEET = 'sheet-id-0123456789abcdef', realFetch = globalThis.fetch
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ad-report-'))
  await build({ entryPoints: [new URL('../supabase/functions/ad-google-report/index.ts', import.meta.url).pathname], outfile: join(dir, 'index.mjs'), bundle: true, format: 'esm', logLevel: 'error', plugins: [{ name: 'fake-db', setup(b) {
    b.onResolve({ filter: /^npm:@supabase/ }, () => ({ path: 'db', namespace: 'fake' }))
    b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ contents: 'export const createClient = globalThis.fakeClient' }))
  } }] })
  const settings = { google_oauth_client_id: 'c', ad_google_report_sheet: SHEET }
  globalThis.fakeClient = () => ({ rpc: async () => ({ data: 'skey' }), from: t => ({
    select: () => ({ eq: (_, k) => ({ maybeSingle: async () => ({ data: k === 'ad_google_report_info' ? info : settings[k] ? { value: settings[k] } : null }) }) }),
    upsert: async v => { if (t === 'ad_daily') saved = v; else info = v; return { error: null } } }) })
  globalThis.fetch = async url => String(url).includes('oauth2') ? Response.json({ access_token: 't' }) : (assert.match(String(url), new RegExp(`files/${SHEET}/export`)), new Response(tsv))
  globalThis.Deno = { env: { get: () => 'x' }, serve: f => { handler = f } }
  await import(pathToFileURL(join(dir, 'index.mjs')).href)
})
after(() => { globalThis.fetch = realFetch; return rm(dir, { recursive: true, force: true }) })
const pull = (key = 'skey') => handler(new Request('http://x', { method: 'POST', headers: { 'x-sync-key': key }, body: '{}' }))
const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)

/** 구글 애즈 스크립트를 가짜 AdsApp 으로 돌려 시트에 적은 줄을 꺼냄. mutate 가 없어 광고를 바꾸려 하면 실패함 */
async function written() {
  const src = (await readFile(new URL('../src/lib/googleAdsReport.js', import.meta.url), 'utf8')).replace('__SHEET__', SHEET)
  const list = ['1', '2'].map(id => ({ campaign: { id, name: '검색' }, segments: { date: today }, metrics: { impressions: '100', clicks: '7', costMicros: '1500000000', conversions: 0.5 } }))
  let i = 0, out
  const range = { setNumberFormat: f => (assert.equal(f, '@'), range), setValues: v => { out = v } }
  new Function('AdsApp', 'Utilities', 'SpreadsheetApp', 'console', `${src}\n;main()`)(
    { currentAccount: () => ({ getTimeZone: () => 'Asia/Seoul', getCustomerId: () => '123-456-7890' }), search: () => ({ hasNext: () => i < list.length, next: () => list[i++] }) },
    { formatDate: d => d.toISOString().slice(0, 10) },
    { openById: id => (assert.equal(id, SHEET), { getSheets: () => [{ getMaxRows: () => 1000, getRange: () => range }] }) }, { log() {} })
  assert.ok(out.every(r => r.length === 7 && r.every(c => typeof c === 'string')))
  return out.map(r => r.join('\t')).join('\r\n')
}

test('스크립트가 적은 수치를 아트리어 이름표로 저장하고, 새로 적힌 것이 없으면 그냥 지나감', async () => {
  tsv = await written() + '\r\n2020-01-01\t9\t앞서 적힌 남은 줄\t1\t1\t1\t0'
  assert.deepEqual(await (await pull()).json(), { ok: true, saved: 1 })
  assert.deepEqual([saved[0].campaign, saved[0].platform, saved[0].cost, saved[0].clicks, saved[0].conversions], ['[아트리어] 검색', 'Google', 3000, 14, 1])
  assert.deepEqual([adCompany(saved[0].campaign), adCompany('AR_문의_검색_2612'), adCompany('WKLY_전환_검색_2612')], ['아트리어', '아트리어', '더위클리'])
  assert.deepEqual([info.key, info.value.last_day, info.value.at], ['ad_google_report_info', today, tsv.split('\t')[2]])
  saved = []
  assert.equal((await (await pull()).json()).same, true)
  assert.deepEqual(saved, [])
})
test('열쇠가 틀리거나 더위클리 계정이거나 쓰다 만 시트면 아무것도 저장하지 않음 · 빈 시트는 기다림', async () => {
  saved = []; info = null
  const day = [today, '1', '검색', '1', '1', '1', '0'], sheet = (account, n, ...days) => [['wkly-ads-1', account, new Date().toISOString(), n], ...days].map(r => r.join('\t')).join('\n')
  tsv = sheet('123-456-7890', 1, day)
  assert.equal((await pull('x')).status, 403)
  tsv = sheet('820-001-7292', 1, day); assert.equal((await pull()).status, 400)
  tsv = sheet('123-456-7890', 3, day); assert.equal((await pull()).status, 400)
  for (const [i, v] of [[5, '-1'], [5, ''], [0, '2999-01-01'], [2, ' ']]) { tsv = sheet('123-456-7890', 2, day, day.with(i, v)); assert.equal((await pull()).status, 400) }
  tsv = ''; assert.equal((await (await pull()).json()).waiting, true)
  assert.deepEqual(saved, [])
})
