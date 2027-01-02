// 화이트보드 편집기 사용성 고침 (2026-12-19 '바로 고칠 것') — 목록 · 미리보기 규칙과 화면 코드가 그대로인지
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { refit } from '../src/lib/boardPages.ts'
import { previewTime, readWithFallback, stalePreviews, withCount } from '../src/lib/board.ts'

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8')

test('목록의 요소 수: 서버가 센 숫자를 쓰고, 예전 방식으로 받았으면 지운 것을 빼고 셈', () => {
  const rows = withCount([
    { id: 'a', count: 7 },
    { id: 'b', elements: [{}, { isDeleted: true }, { isDeleted: false }] },
    { id: 'c', count: 0, elements: [{}] },
    { id: 'd', elements: null },
  ])
  assert.deepEqual(rows, [{ id: 'a', count: 7 }, { id: 'b', count: 2 }, { id: 'c', count: 0 }, { id: 'd', count: 0 }])
  assert.ok(!('elements' in rows[1]))
})

test('목록 읽기: 새 방식이 거절되면 예전 방식으로 한 번 더 · 되면 한 번만', async () => {
  const calls: string[] = []
  const ok = await readWithFallback([async () => { calls.push('new'); return { data: [1], error: null } }, async () => { calls.push('old'); return { data: [2], error: null } }])
  assert.deepEqual([ok.data, calls], [[1], ['new']])
  const back = await readWithFallback([async () => { calls.push('new'); return { data: null, error: { message: 'no such column' } } }, async () => { calls.push('old'); return { data: [2], error: null } }])
  assert.deepEqual([back.data, back.error, calls], [[2], null, ['new', 'new', 'old']])
  const bad = await readWithFallback([async () => ({ data: null, error: 'x' }), async () => ({ data: null, error: 'y' })])
  assert.equal(bad.error, 'y')
  const api = src('lib/boardApi.ts')
  assert.match(api, /count:board_live_count/)
  assert.match(api, /readWithFallback\(\[\(\) => run\(LIST_COLS\), \(\) => run\(OLD_LIST_COLS\)\]\)/)
  // 보드를 여는 요청만 그림 전체를 받는다
  assert.equal((api.match(/scene->elements/g) ?? []).length, 1)
})

test('지난 미리보기만 지움: 방금 올린 것 · 보드가 가리키는 것 · 1분 안의 것 · 붙인 사진은 그대로', () => {
  const now = 1_800_000_000_000
  const name = (ago: number) => `preview-${(now - ago).toString(36)}.jpg`
  assert.equal(previewTime(name(0)), now)
  assert.equal(previewTime('photo-abc.jpg'), null)
  assert.equal(previewTime('preview-zz.png'), null)
  const mine = name(0), current = name(5 * 60_000), fresh = name(30_000), old1 = name(10 * 60_000), old2 = name(86_400_000)
  const drop = stalePreviews([mine, current, fresh, old1, old2, 'AbC123.png', 'figma-x-1.jpg', 'preview-ZZ.jpg'], mine, current, now)
  assert.deepEqual(drop, [old1, old2])
  assert.deepEqual(stalePreviews([mine], mine, null, now), [])
  assert.match(src('lib/boardApi.ts'), /stalePreviews\(/)
})

test('편집기: 단추를 누른 뒤 초점을 판으로 · 미리보기는 내용이 바뀌면 다시 · 그림 주소는 놓아 줌 · PDF 는 페이지만', () => {
  const core = src('components/BoardEditorCore.tsx')
  assert.match(core, /onClick=\{backToCanvas\}/)
  assert.match(core, /if \(e\.detail === 0\) return/)                       // 키보드로 누른 단추는 초점을 옮기지 않음
  assert.match(core, /\.slide-insert:not\(\[hidden\]\), \.board-figma, \.slide-present/)       // 우리 창이 열려 있으면 그대로
  assert.match(core, /const frames = pageList\(els as never as PageBox\[\]\)/) // 섹션은 PDF 쪽으로 세지 않음
  const panel = src('components/SlidePanel.tsx')
  assert.match(panel, /\.rev \?\? /)
  assert.ok((panel.match(/URL\.revokeObjectURL/g) ?? []).length >= 4)
  const props = src('components/BoardPropsPanel.tsx')
  assert.ok(props.indexOf('useState<{ key: string; v: number } | null>(null)') < props.indexOf('if (!b) return null'), '훅은 이른 반환보다 앞에')
  assert.match(props, /stack\(els, s, axis, g, undefined, true\)/)
  const css = src('pages/Board.css')
  assert.match(css, /\.bpp-field input \{ min-width: 4ch; \}/)
})

test('긴 제목을 고칠 때 글 칸의 폭을 자르지 않음 (잘리면 배율만큼 왼쪽으로 밀림)', () => {
  // 화면 전체 규칙이 textarea 를 100% 로 자르므로, 글 칸에서는 풀어 두어야 함
  assert.match(src('pages/Board.css'), /textarea\.excalidraw-wysiwyg \{ max-width: none !important; min-width: 0 !important; \}/)
})

test('연 뒤 옆 칸이 열려 폭이 달라지면 다시 맞추고, 사람이 움직였거나 고르는 중이면 그대로 둠', () => {
  const a = { width: 1200, height: 760, zoom: 1, scrollX: 10, scrollY: 20 }
  assert.equal(refit(a, { ...a }), 'keep')
  assert.equal(refit(a, { ...a, width: 860 }), 'fit')
  assert.equal(refit(a, { ...a, height: 400 }), 'keep')   // 휴대폰 자판이 올라온 것
  assert.equal(refit(a, { ...a, width: 860, scrollX: 90 }), 'stop')
  assert.equal(refit(a, { ...a, width: 860, zoom: 0.5 }), 'stop')
  assert.equal(refit(a, { ...a, width: 860, busy: true }), 'stop')
})

test('슬라이드가 없을 때 안내가 칸 맨 아래로 밀리지 않음', () => {
  assert.match(src('pages/Board.css'), /\.slide-list:empty \{ display: none; \}/)
})
