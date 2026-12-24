import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isStaleChunkError, refetchWrongAssets } from '../src/lib/staleChunk.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

test('a page that cannot load after a new deploy is told apart from other errors', () => {
  for (const m of ['Failed to fetch dynamically imported module: https://wkly-erp.pages.dev/assets/Admin-AbC.js', 'Importing a module script failed.', 'error loading dynamically imported module', 'Unable to preload CSS for /assets/Design-x.css'])
    assert.equal(isStaleChunkError(new TypeError(m)), true, m)
  const chunk = new Error('Loading chunk 12 failed.'); chunk.name = 'ChunkLoadError'
  assert.equal(isStaleChunkError(chunk), true)
  assert.equal(isStaleChunkError(new TypeError("Cannot read properties of undefined (reading 'map')")), false)
  assert.equal(isStaleChunkError('네트워크 오류'), false)
})

test('every page, the quick window, the app root and both public pages sit inside the error guard', () => {
  const app = read('../src/App.tsx')
  assert.match(app, /<ErrorBoundary key=\{path\}[\s\S]*?>\s*<Suspense[\s\S]*?<Page \/>[\s\S]*?<\/Suspense>\s*<\/ErrorBoundary>/)
  assert.match(app, /<ErrorBoundary area="빠른 창">\s*<Suspense[\s\S]*?<Quick \/>/)
  // 뒤에서 따로 불러오는 칸(채팅 · 오른쪽 일정 · 비서 · 통합 검색 · 업체 상세)도 저마다 막이 안에 — 조각 파일을 못 받아도 그 칸만 안내
  assert.match(app, /<ErrorBoundary area="통합 검색"><CommandPaletteHost \/><\/ErrorBoundary>/)
  const shell = read('../src/components/Shell.tsx')
  // 2026-11-30 the chat moved from the left iPhone column into the assistant window's tabs
  assert.match(read('../src/components/AssistantFloat.tsx'), /<ErrorBoundary area=\{[^}]*\}>\s*<Suspense[\s\S]*?<QuickChat/)
  assert.match(shell, /<ErrorBoundary area="비서">\s*<Suspense[\s\S]*?<AssistantFloat/)
  assert.match(read('../src/components/WebSearch.tsx'), /<ErrorBoundary area="일정"><Suspense fallback=\{null\}><RightSchedule \/>/)
  assert.match(read('../src/components/RightSchedule.tsx'), /<ErrorBoundary area="업체 상세">\s*<Suspense[\s\S]*?<ClientDetail/)
  assert.match(read('../src/main.tsx'), /<ErrorBoundary area="인트라넷" full>\s*<RouterProvider>/)
  assert.match(read('../src/pages/InterviewFormPage.tsx'), /<ErrorBoundary area="인터뷰지" full><InterviewFormPage/)
  assert.match(read('../src/pages/GuestRoom.tsx'), /<ErrorBoundary area="협업방" full><GuestApp/)
})

test('the guard never reloads by itself (updates only when the person presses the button)', () => {
  const src = read('../src/components/ErrorBoundary.tsx')
  const reloads = [...src.matchAll(/window\.location\.reload\(\)|openLatest\(\)/g)].length
  const inClick = [...src.matchAll(/onClick=\{\(\) => (?:window\.location\.reload\(\)|\{ this\.setState\(\{ opening: true \}\); void openLatest\(\) \})\}/g)].length
  assert.ok(reloads > 1)
  assert.equal(reloads, inClick)
})

test('a missing chunk answers 404 instead of the first page, so browsers never keep the wrong file for a year', () => {
  // Cloudflare Pages: the nearest 404.html wins over the single-page fallback, and its answer is sent with no-store
  assert.ok(read('../public/assets/404.html').length > 0)
  assert.throws(() => read('../public/404.html'), '맨 위 404.html 을 두면 /review 같은 주소가 모두 404 가 됨')
})

test('opening the new version refetches only the files the browser kept wrongly', async () => {
  const reply = (type: string, status = 200) => ({ ok: status < 400, status, headers: { get: () => type }, json: async () => ['assets/good.js', 'assets/bad.js', 'assets/bad.css', 'assets/none.js'] })
  const again: string[] = []
  const get = async (url: string, o: RequestInit) => {
    if (url.startsWith('/asset-list.json')) return reply('application/json')
    if (o.cache === 'reload') { again.push(url); return reply('application/javascript') }
    assert.equal(o.cache, 'only-if-cached')
    if (url.includes('none')) throw new TypeError('Failed to fetch')
    return url.includes('bad') ? reply('text/html; charset=utf-8') : reply('application/javascript')
  }
  assert.equal(await refetchWrongAssets(get as unknown as typeof fetch), 2)
  assert.deepEqual(again.sort(), ['/assets/bad.css', '/assets/bad.js'])
})
