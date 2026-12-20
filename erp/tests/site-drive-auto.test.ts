import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { baseName, dayFolder, extOf, findSame, isLegacy, legacyMarkedNames, planFor, reviseTail, rootOf, type QueueRow } from '../supabase/functions/site-photos-drive-auto/rules.ts'
import { fitSize, markShapes, MARKED_MAX_SIDE } from '../src/lib/siteMarkRender.ts'
import { markSizes, MARK_VIEW_WIDTH } from '../src/lib/siteMarks.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
const NOW = Date.parse('2026-12-20T05:00:00Z')
const marks = [{ x1: 0.1, y1: 0.2, x2: 0.5, y2: 0.2, value: '1200' }]
const row = (o: Partial<QueueRow> = {}): QueueRow => ({
  id: 'ab12cd34-0000-4000-8000-000000000001',
  project_id: 'p1',
  path: 'p1/x.jpg',
  marks,
  created_at: '2026-12-09T02:31:00Z',
  code: 'AR2612-06',
  drive_url: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp',
  drive_project_id: null,
  folder_id: null,
  orig_file_id: null,
  orig_name: null,
  marked_file_id: null,
  marked_marks: null,
  tries: 0,
  marked_path: null,
  marked_render_marks: null,
  rendered_at: null,
  ...o,
})

test('names: Korean day folder and photo name with short id', () => {
  assert.equal(dayFolder('2026-12-09T02:31:00Z'), '261209_실측사진')
  // 한국 시각으로 날짜가 넘어감 (UTC 15:30 = 다음 날 00:30)
  assert.equal(dayFolder('2026-12-09T15:30:00Z'), '261210_실측사진')
  assert.equal(baseName(row()), '261209_1131_실측_ab12cd')
  assert.equal(reviseTail('2026-12-20T01:05:00Z'), '_수정1220-1005')
  assert.equal(rootOf('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp?usp=x'), '1AbCdEfGhIjKlMnOp')
  assert.equal(rootOf(null), null)
  assert.deepEqual(extOf('a/b.PNG'), { ext: 'png', mime: 'image/png' })
  assert.deepEqual(extOf('a/b'), { ext: 'jpg', mime: 'image/jpeg' })
})

test('plan: new photo copies the original; marked waits for a settled render of the current marks', () => {
  assert.deepEqual(planFor(row(), NOW), { orig: true, marked: false, revise: false, moved: false })
  const rendered = { marked_path: 'p1/marked.jpg', marked_render_marks: marks }
  // 방금 그림 → 10분 기다림
  assert.equal(planFor(row({ ...rendered, rendered_at: new Date(NOW - 5 * 60_000).toISOString() }), NOW).marked, false)
  assert.equal(planFor(row({ ...rendered, rendered_at: new Date(NOW - 11 * 60_000).toISOString() }), NOW).marked, true)
  // 그림이 지금 치수와 다르면(고치는 중) 복사하지 않음
  assert.equal(planFor(row({ ...rendered, marked_render_marks: [], rendered_at: '2026-12-19T00:00:00Z' }), NOW).marked, false)
})

test('plan: done photos are left alone, changed marks make a new revised file, moved photos start over', () => {
  const done = row({ drive_project_id: 'p1', orig_file_id: 'o1', marked_file_id: 'm1', marked_marks: marks, marked_path: 'p1/m.jpg', marked_render_marks: marks, rendered_at: '2026-12-19T00:00:00Z' })
  assert.deepEqual(planFor(done, NOW), { orig: false, marked: false, revise: false, moved: false })
  const changed = { ...marks[0], value: '1250' }
  const edited = { ...done, marks: [changed], marked_render_marks: [changed] }
  assert.deepEqual(planFor(edited, NOW), { orig: false, marked: true, revise: true, moved: false })
  const moved = { ...done, project_id: 'p2' }
  assert.deepEqual(planFor(moved, NOW), { orig: true, marked: true, revise: false, moved: true })
})

test('same content already in the folder is reused (photos uploaded by hand on 11/13)', () => {
  const files = [{ id: 'a', name: '261112_1430_실측01.jpg', md5Checksum: 'ABC' }, { id: 'b', name: 'x.jpg' }]
  assert.equal(findSame(files, 'abc')?.id, 'a')
  assert.equal(findSame(files, 'zzz'), null)
  // 그때 치수선 이름은 '<이름>_치수.jpg'
  assert.deepEqual(legacyMarkedNames('261112_1518_실측01.jpg'), ['261112_1518_실측01_치수.jpg', '261112_1518_실측01.jpg', '261112_1518_실측01_치수선.jpg'])
  assert.equal(isLegacy('261112_1518_실측01.jpg', '261112_1518_실측_ab12cd'), true)
  assert.equal(isLegacy('261112_1518_실측_ab12cd.jpg', '261112_1518_실측_ab12cd'), false)
})

test('marked image: same sizes as the wide screen, scaled to the picture width', () => {
  assert.deepEqual(fitSize(4032, 3024), { width: MARKED_MAX_SIDE, height: 1800 })
  assert.deepEqual(fitSize(800, 600), { width: 800, height: 600 })
  const [s] = markShapes(marks, 2000, 1500)
  const k = 2000 / MARK_VIEW_WIDTH
  const size = markSizes(MARK_VIEW_WIDTH)
  assert.equal(s.label, '1200')
  assert.equal(s.lineWidth, size.line * k)
  assert.equal(s.fontPx, size.text * k)
  assert.deepEqual(s.line, { x1: 200, y1: 300, x2: 1000, y2: 300 })
  assert.equal(markShapes([{ x1: 0, y1: 0, x2: 1, y2: 1, value: '' }], 1000, 1000)[0].label, '#1')
})

test('wiring: migration, schedule, server function and screens stay connected', () => {
  const sql = read('../supabase/migrations/20261220180000_site_photos_drive_auto.sql')
  assert.match(sql, /cron\.schedule\('site_photos_drive', '1,11,21,31,41,51 \* \* \* \*'/)
  assert.match(sql, /functions\/v1\/site-photos-drive-auto/)
  assert.match(sql, /revoke all on function public\.site_photos_drive_queue\(integer\) from public, anon, authenticated/)
  assert.match(sql, /revoke insert, update, delete on public\.site_photo_drive from authenticated/)
  assert.doesNotMatch(sql, /\bdelete from\b|drop table/i)
  const fn = read('../supabase/functions/site-photos-drive-auto/index.ts')
  assert.match(fn, /x-sync-key/)
  // 드라이브 파일을 고치거나 지우지 않음: PATCH · DELETE · trashed 없음
  assert.doesNotMatch(fn, /method: '(PATCH|DELETE)'|trashed: true/)
  const site = read('../src/pages/Site.tsx')
  assert.match(site, /renderPending\(api, \{ projectId: shot\.project_id/)
  assert.match(site, /드라이브 자동 저장/)
  const auto = read('../src/lib/automation.ts')
  assert.match(auto, /site_photos_drive:/)
})
