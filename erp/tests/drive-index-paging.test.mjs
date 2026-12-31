// 2026-12-18 대표 '인트라넷 프로젝트에 현장사진이 없어졌어 찾아서 돌려놔'
// 원인: 서버(PostgREST)는 한 번에 1,000줄까지만 준다. 화면은 프로젝트 드라이브 색인을 limit 2000 으로 한 번만 받아
// 파일이 1,000개가 넘는 프로젝트(AR2610-11 4,553개 · AR2601-01 2,670개 …)는 예전 현장 사진 · 계약서가 목록에서 빠졌다.
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { mkdtemp, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const temp = await mkdtemp(join(here, '.drive-paging-'))
await build({ entryPoints: [join(here, '../src/lib/supabaseApi.ts')], outdir: temp, bundle: true, platform: 'node', format: 'esm', packages: 'external', outExtension: { '.js': '.mjs' }, define: { 'import.meta.env': '{}' }, logLevel: 'silent' })
const { createSupabaseApi } = await import(pathToFileURL(join(temp, 'supabaseApi.mjs')).href)
const originalFetch = globalThis.fetch
after(async () => {
  globalThis.fetch = originalFetch
  await rm(temp, { recursive: true, force: true })
})

const MAX_ROWS = 1000 // Supabase 기본 '한 번에 최대 줄 수'
const host = 'drive-paging.example.invalid'
const BIG = 'p-big'
const SMALL = 'p-small'

/** 큰 프로젝트: 파일 2,345개 · 같은 시각에 바뀐 파일이 여럿(쪽 경계에서 섞이면 빠지거나 겹침) · 가장 오래된 것이 11/03 실측 사진 */
function fixtureRows() {
  const rows = []
  const at = i => new Date(Date.UTC(2026, 11, 18) - Math.floor(i / 7) * 3_600_000).toISOString() // 7개씩 같은 시각
  for (let i = 0; i < 2340; i++) rows.push({ id: `f${String(i).padStart(5, '0')}`, project_id: BIG, name: `file-${i}.png`, mime_type: 'image/png', path: '01.협의자료/02.슬랙/261218', modified_at: at(i) })
  for (let i = 0; i < 5; i++) rows.push({ id: `old${i}`, project_id: BIG, name: `20261103_14444${i}.jpg`, mime_type: 'image/jpeg', path: '03.현장일보/01.현장사진/20261103_현장실측/03_원본사진', modified_at: '2026-11-04T00:00:00.000Z' })
  rows.push({ id: 'hidden', project_id: BIG, name: '._20261103.jpg', mime_type: 'image/jpeg', path: '03.현장일보/01.현장사진', modified_at: '2026-11-04T00:00:00.000Z' })
  for (let i = 0; i < 10; i++) rows.push({ id: `s${i}`, project_id: SMALL, name: `s-${i}.jpg`, mime_type: 'image/jpeg', path: '03.현장일보/01.현장사진', modified_at: at(i) })
  return rows
}

/** PostgREST 흉내: 한 번에 최대 1,000줄 · order 에 id 가 없으면 같은 시각끼리는 요청마다 순서가 달라질 수 있음 */
function serve(rows) {
  const calls = []
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    assert.equal(url.hostname, host, '운영 API에는 요청하지 않는다')
    const respond = (data, headers = {}) => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json', ...headers } })
    if (url.pathname === '/auth/v1/token') return respond({ access_token: 'fixture-token', refresh_token: 'fixture-refresh', expires_in: 3600, token_type: 'bearer', user: { id: 'fixture-user', aud: 'authenticated', role: 'authenticated' } })
    if (url.pathname === '/auth/v1/logout') return respond({})
    if (url.pathname === '/rest/v1/rpc/site_photo_folders') {
      calls.push(url.searchParams)
      return respond([{ id: 'dir', path: '현장사진', images: 1, videos: 0, latest: null, files: null }])
    }
    if (url.pathname !== '/rest/v1/drive_index') throw new Error(`Unexpected fixture request ${url.pathname}`)
    calls.push(url.searchParams)
    const project = url.searchParams.get('project_id')?.replace(/^eq\./, '')
    const order = url.searchParams.get('order') ?? ''
    const stable = /(^|,)id(\.asc)?(,|$)/.test(order)
    // id 로 순서를 정하지 않으면 같은 시각 파일의 순서가 요청마다 뒤집힘 (실제 DB 도 보장하지 않음)
    const flip = calls.length % 2 === 0 ? -1 : 1
    const tie = (a, b) => (stable ? a.id.localeCompare(b.id) : flip * a.id.localeCompare(b.id))
    const list = rows.filter(r => !project || r.project_id === project).sort((a, b) => b.modified_at.localeCompare(a.modified_at) || tie(a, b))
    const offset = Number(url.searchParams.get('offset') ?? 0)
    const limit = Math.min(Number(url.searchParams.get('limit') ?? MAX_ROWS), MAX_ROWS)
    const page = list.slice(offset, offset + limit)
    return respond(page, { 'Content-Range': page.length ? `${offset}-${offset + page.length - 1}/*` : '*/*' })
  }
  return calls
}

async function signedIn() {
  const api = createSupabaseApi(`https://${host}`, 'fixture-key')
  await api.signIn('fixture@example.invalid', 'fixture-password')
  await api.getSessionUserId()
  return api
}

test('프로젝트 파일이 서버 한 번 한도(1,000줄)를 넘어도 끝까지 받아 예전 현장 사진이 빠지지 않는다', async () => {
  const rows = fixtureRows()
  const calls = serve(rows)
  const api = await signedIn()
  const got = await api.listDriveIndex(BIG)
  const ids = got.map(r => r.id)
  assert.equal(new Set(ids).size, ids.length, '쪽 경계에서 같은 파일이 두 번 나오지 않는다')
  assert.equal(got.length, 2345, '숨김 파일 하나만 빼고 모두')
  for (let i = 0; i < 5; i++) assert.ok(ids.includes(`old${i}`), '가장 오래된 11/03 실측 사진도 들어 있다')
  assert.ok(!ids.includes('hidden'), '맥 숨김 파일은 그대로 뺀다')
  assert.ok(got.every(r => r.project_id === BIG))
  for (let i = 1; i < got.length; i++) assert.ok(got[i - 1].modified_at >= got[i].modified_at, '최근에 바뀐 것부터')
  assert.ok(calls.length >= 3, '1,000줄씩 나눠 받는다')
  assert.ok(calls.every(q => Number(q.get('limit')) <= MAX_ROWS))
})

test('같은 순간 여러 칸(드라이브 자료 · 제출 자료 · 현장 사진)이 부르면 한 번만 받는다', async () => {
  const calls = serve(fixtureRows())
  const api = await signedIn()
  const [a, b, c] = await Promise.all([api.listDriveIndex(BIG), api.listDriveIndex(BIG), api.listDriveIndex(BIG)])
  assert.equal(a.length, 2345)
  assert.deepEqual(b, a)
  assert.deepEqual(c, a)
  assert.equal(calls.length, 3, '2,345줄 = 3쪽 · 세 칸이 나눠 씀')
  a[0].name = '고친 이름'
  assert.notEqual(b[0].name, '고친 이름', '한 칸이 고쳐도 다른 칸 자료는 그대로')
})

test('파일이 적은 프로젝트는 예전처럼 한 번에 받는다', async () => {
  const calls = serve(fixtureRows())
  const api = await signedIn()
  const got = await api.listDriveIndex(SMALL)
  assert.equal(got.length, 10)
  assert.equal(calls.length, 1)
})

// 2026-12-27 파일이 3만 개인 프로젝트: 화면은 최근 5,000개만, 현장 사진(폴더별)과 찾기는 오래된 것까지
const HUGE = 'p-huge'
function hugeRows() {
  const at = i => new Date(Date.UTC(2026, 11, 18) - i * 60_000).toISOString()
  const rows = Array.from({ length: 6200 }, (_, i) => ({ id: `h${String(i).padStart(5, '0')}`, project_id: HUGE, name: `f-${i}.pdf`, mime_type: 'application/pdf', path: '00.협의자료', modified_at: at(i) }))
  return rows
}
test('파일이 아주 많으면 최근 5,000개에서 멈추고 잘렸다고 알려 준다', async () => {
  const calls = serve(hugeRows())
  const api = await signedIn()
  assert.equal((await api.listDriveIndex(HUGE)).length, 5000)
  assert.equal(calls.length, 5)
  assert.equal(api.driveIndexCut(HUGE), true)
  await api.listDriveIndex(SMALL)
  assert.equal(api.driveIndexCut(SMALL), false)
})
test('현장 사진은 폴더 장수를 한 번에 받고, 폴더를 열 때 그 폴더 사진만 받는다', async () => {
  const calls = serve(hugeRows())
  const api = await signedIn()
  const [a, b] = await Promise.all([api.listSiteFolders(HUGE), api.listSiteFolders(HUGE)])
  assert.deepEqual(a, [{ id: 'dir', path: '현장사진', images: 1, videos: 0, latest: null, files: null }])
  assert.deepEqual(b, a)
  assert.equal(calls.length, 1, '여러 칸이 불러도 한 번 · 파일 목록은 받지 않음')
  await api.listFolderMedia(HUGE, 'dir')
  const q = calls.at(-1)
  assert.equal(q.get('project_id'), `eq.${HUGE}`)
  assert.equal(q.get('parent_id'), 'eq.dir')
  assert.match(q.get('or'), /image\/%.*video\/%/)
})
test('찾기 글의 특수 글자는 조건을 깨지 않는다', async () => {
  const calls = serve(hugeRows())
  const api = await signedIn()
  await api.findDriveIndex(HUGE, '견적,서")(%')
  const or = calls.at(-1).get('or')
  assert.ok(or.includes('name.ilike."%견적,서\\")(\\\\%%"'), or)
  assert.equal(calls.at(-1).get('project_id'), `eq.${HUGE}`)
  assert.deepEqual(await api.findDriveIndex(HUGE, ' %% '), [])
})
test('띄어 쓴 낱말은 모두 맞아야 하고 순서는 상관없다 (낱말마다 조건 하나)', async () => {
  const calls = serve(hugeRows())
  const api = await signedIn()
  await api.findDriveIndex(HUGE, '오브제  견적'.normalize('NFD'))
  const ors = calls.at(-1).getAll('or')
  assert.equal(ors.length, 2)
  assert.ok(ors[0].includes('path.ilike."%오브제%"') && ors[0].includes(`path.ilike."%${'오브제'.normalize('NFD')}%"`), ors[0])
  assert.ok(ors[1].includes('name.ilike."%견적%"'), ors[1])
})
