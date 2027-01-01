import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test, { after } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { HOME_NAMES } from '../src/lib/lazyNames.ts'
import { draftRow, itemRows, popSlug, popupRow, preview, publishAt, rowProblem, seriesDoc, trendRow } from '../src/lib/studio/homePost.ts'
import { emptyItem, emptyPopup } from '../src/lib/studio/popup.ts'
import { trendDemo } from '../src/lib/studio/trendDemo.ts'

const temp = await mkdtemp(join(dirname(fileURLToPath(import.meta.url)), '.home-post-'))
await build({ entryPoints: [fileURLToPath(new URL('../src/lib/studio/homePostApi.ts', import.meta.url))], outdir: temp, bundle: true, platform: 'node', format: 'esm', packages: 'external', outExtension: { '.js': '.mjs' }, logLevel: 'silent' })
const { createDemoHomePostApi, runnerState } = await import(pathToFileURL(join(temp, 'homePostApi.mjs')).href)
after(async () => { await rm(temp, { recursive: true, force: true }) })

const popup = { ...emptyPopup(), title: '예시 <조명> 팝업', region: '홍대', start: '2027-01-02', end: '2027-01-10', hours: '11:00 – 20:00', district: '서울 마포구', address: '예시로 1', venue: '예시 공간', intro: '도입', info: '정보', sources: '예시 https://example.com', cover: 'x',
  items: [{ ...emptyItem('a1', 'x'), heading: '입구 <1>', body: '설명' }, { ...emptyItem('a2', 'y'), heading: '둘째', body: '설명' }] }

test('팝업 스케줄은 사진 자리 하나와 일정표 칸을 함께 만든다', () => {
  const r = popupRow('p', popup, ['f1', 'f2'])
  assert.equal(r.category, '홍대팝업'); assert.equal(r.board, 'schedule'); assert.deepEqual(r.photos, ['f1'])
  assert.equal(rowProblem(r), null); assert.doesNotMatch(r.html, /사진 넣기/); assert.match(r.html, /&lt;조명&gt;/)
  assert.equal(r.pop?.region, '홍대'); assert.equal(r.pop?.slug, popSlug(popup)); assert.match(r.pop!.slug, /^2027-01-02-예시-조명-팝업$/)
})
test('팝업 아이템은 사진 한 장에 글 하나', () => {
  const rows = itemRows('p', popup, ['f1', 'f2'])
  assert.deepEqual(rows.map(r => [r.key, r.photos[0]]), [['a1', 'f1'], ['a2', 'f2']])
  assert.ok(rows.every(r => rowProblem(r) === null && r.pop === null && !/<1>/.test(r.html)))
})
test('사진 자리와 수가 다르면 막는다', () => {
  assert.match(rowProblem(popupRow('p', popup, []))!, /사진/)
  assert.equal(preview('<p>[[사진 1]]</p>', ['blob:1"x']), '<p><img src="blob:1&quot;x" alt=""></p>')
})
test('트렌드는 공개일 오전 10시, 지난 날이면 바로', () => {
  const now = Date.parse('2027-01-03T00:00:00Z')
  assert.equal(publishAt('2027-01-04', now), '2027-01-04T01:00:00.000Z'); assert.equal(publishAt('2027-01-02', now), null); assert.equal(publishAt(null, now), null)
})
test('올리는 PC 상태', () => {
  const now = Date.now(), at = new Date(now - 60_000).toISOString()
  assert.equal(runnerState({ seen_at: at, version: '1.0' }, now), 'on'); assert.equal(runnerState({ seen_at: at, version: null }, now), 'no-ext'); assert.equal(runnerState({ seen_at: new Date(now - 600_000).toISOString(), version: '1.0' }, now), 'off'); assert.equal(runnerState(null), 'off')
})
test('나중에 불러오는 이름이 실제 통신과 같고, 같은 글은 두 번 줄 서지 않는다', async () => {
  const api = createDemoHomePostApi()
  assert.deepEqual(Object.keys(api).sort(), Object.keys(HOME_NAMES).sort())
  const r = popupRow('p', popup, ['f1'])
  assert.equal(await api.addHomePosts('r', [r], null), 1); assert.equal(await api.addHomePosts('r', [r], null), 0)
})
test('확장은 우리 화면과 홈페이지에서만 일하고 열쇠를 다루지 않는다', () => {
  const read = (n: string) => readFileSync(new URL(`../public/home-ext/${n}`, import.meta.url), 'utf8'), m = JSON.parse(read('manifest.json'))
  assert.deepEqual(m.permissions, ['scripting']); assert.deepEqual(m.host_permissions, ['https://wkly.imweb.me/*', 'https://www.thewklyn.com/*']); assert.deepEqual(m.content_scripts[0].matches, ['https://wkly-erp.pages.dev/*'])
  assert.doesNotMatch(read('background.js') + read('bridge.js'), /write_token|csrf|cookie|localStorage|password/i)
  assert.match(read('bridge.js'), /location\.pathname !== '\/home-post'/)
})
test('트렌드 글은 표지와 사례 두 장이 제자리에 들어간다', () => {
  const r = trendRow('t', trendDemo(), ['f1', 'f2', 'f3'])
  assert.equal(rowProblem(r), null); assert.doesNotMatch(r.html, /사진 넣기/)
  assert.deepEqual([...r.html.matchAll(/\[\[사진 (\d)\]\]/g)].map(m => m[1]), ['1', '2', '3'])
})

test('시리즈 편의 글은 기사 모양: 첫 사진은 가로판과 원본 두 장, 나머지는 넘기는 칸, h1 없음', () => {
  const photos = [{ alt: '입구', path: 'a' }, { alt: '둘째 <b>', path: 'b' }] as never
  const d = seriesDoc({ line: 'tour', form: '성수' }, { title: '예시 <글>', lead: '첫 **문단**', body: '여는 글\n## 하나\n설명\n- 가\n- 나\n## 둘\n끝', info: [['기간', '1/4 ~ 1/10'], ['', '빈 줄']], photos } as never, photos, '더위클리')
  assert.equal(d.series, 'WHAT’S ROUTE'); assert.equal(d.region, '성수')
  const r = draftRow('d', d, ['wide', 'f1', 'f2'])
  assert.equal(r.board, 'feature'); assert.equal(r.source, 'draft'); assert.equal(rowProblem(r), null)
  assert.match(r.html, /팝업 순례/); assert.match(r.html, /예시 &lt;글&gt;/); assert.match(r.html, /<b>문단<\/b>/)
  assert.doesNotMatch(r.html, /<h1|둘째 <b>|빈 줄|<iframe/)
  assert.equal((r.html.match(/<div/g) ?? []).length, (r.html.match(/<\/div>/g) ?? []).length)
  assert.equal((r.html.match(/<ul><li>가<\/li><li>나<\/li><\/ul>/g) ?? []).length, 1)
  assert.ok(rowProblem(draftRow('d', d, ['wide', 'f1'])))
  const how = seriesDoc({ line: 'howto', form: 'PLAY' }, { title: '가', lead: '나', body: '## 차례 하나\n글', info: [], photos } as never, photos, '더위클리')
  assert.match(draftRow('d', how, ['w', 'a', 'b']).html, /<th>1<\/th><td>차례 하나<\/td>/)
})
