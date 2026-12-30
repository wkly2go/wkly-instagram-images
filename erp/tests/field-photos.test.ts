import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fieldCountLabel, fieldKind, fieldMediaUrl, stepIndex, thumbSized, uploaders, viewableFiles } from '../src/lib/fieldPhotos.ts'

test('fieldKind', () => {
  assert.equal(fieldKind('image/jpeg'), 'image')
  assert.equal(fieldKind('video/mp4'), 'video')
  assert.equal(fieldKind('application/pdf'), 'other')
})

test('viewableFiles sorts by name and drops others', () => {
  const f = (name: string, mime: string) => ({ id: name + 'xxxxxxxxxx', name, mime, size: 1 })
  const r = viewableFiles([f('b.jpg', 'image/jpeg'), f('a.mp4', 'video/mp4'), f('c.pdf', 'application/pdf')])
  assert.deepEqual(r.map(x => x.name), ['a.mp4', 'b.jpg'])
})

test('labels and urls', () => {
  assert.equal(fieldCountLabel([{ id: '1', name: 'a', mime: 'image/jpeg', size: 1 }, { id: '2', name: 'b', mime: 'video/mp4', size: 1 }]), '사진 1 · 영상 1')
  assert.equal(fieldCountLabel([]), '파일 없음')
  assert.match(fieldMediaUrl('abc', 't k'), /abc\?alt=media.*access_token=t%20k$/)
  assert.equal(thumbSized('https://lh3.googleusercontent.com/x=s220'), 'https://lh3.googleusercontent.com/x=s480')
  assert.equal(stepIndex(0, -1, 3), 2)
  assert.equal(stepIndex(2, 1, 3), 0)
})

test('siteFolders counts drive site photos by folder (NFD paths too) · newest shooting day first', async () => {
  const { siteFolders, indexFolderRows, needsThumbView } = await import('../src/lib/fieldPhotos.ts')
  const nfd = '03.현장일보/01.현장사진/20261016'.normalize('NFD')
  const row = (id: string, parent_id: string, name: string, mime_type: string, path: string, modified_at: string) => ({ id, parent_id, name, mime_type, path, size: 1, modified_at })
  const g = siteFolders(indexFolderRows([
    row('a1', 'A', 'IMG_2.HEIC', 'image/heif', nfd, '2026-10-16'),
    row('a2', 'A', 'IMG_1.JPG', 'image/jpeg', nfd, '2026-12-17'), // 나중에 옮겨 담아도 폴더 이름의 날짜로
    row('b1', 'B', 'x.jpg', 'image/jpeg', '03.현장일보/04.준공사진', '2026-12-01'),
    row('b2', 'B', 'x.mp4', 'video/mp4', '03.현장일보/04.준공사진', '2026-11-01'),
    row('c1', 'C', 'plan.jpg', 'image/jpeg', '02.도면', '2026-12-05'),
    row('d1', 'D', 'memo.pdf', 'application/pdf', '03.현장일보/01.현장사진', '2026-12-05'),
  ]))
  assert.deepEqual(g.map(x => [x.label, x.images, x.videos, x.when, x.files]), [['03.현장일보 › 04.준공사진', 1, 1, '2026-12-01', null], ['01.현장사진 › 20261016', 2, 0, '2026-10-16', null]])
  assert.equal(needsThumbView('image/heif', 'a'), true)
  assert.equal(needsThumbView('image/jpeg', 'a.jpg'), false)
})

test('폴더 이름의 날짜 · 묶음 찾기', async () => {
  const { pathDay, bundleHit } = await import('../src/lib/fieldPhotos.ts')
  assert.equal(pathDay('현장/20260430/시공 - 20260429_d5c'), '2026-04-30')
  assert.equal(pathDay('현장/현장시공사진 20260219~/260226_사진'), '2026-02-26')
  assert.equal(pathDay('현장/2026043012'), null)
  assert.equal(pathDay('현장/209913 견적'), null)
  assert.ok(bundleHit('02.현장일보/20260430'.normalize('NFD'), ' 현장  0430 '.trim()))
  assert.ok(!bundleHit('02.현장일보/20260430', '현장 0501'))
})

test('여러 사람이 한 묶음에 올린 사진: 올린 사람 모두 (처음 올린 사람 먼저)', () => {
  const row = { uploaded_by: 'a', files: [{ id: '1', name: 'x', mime: 'image/jpeg', size: 1 }, { id: '2', name: 'y', mime: 'image/jpeg', size: 1, by: 'b' }, { id: '3', name: 'z', mime: 'image/jpeg', size: 1, by: 'a' }] }
  assert.deepEqual(uploaders(row), ['a', 'b'])
  assert.deepEqual(uploaders({ uploaded_by: null, files: [] }), [])
})

test('one row per day: bundles from different folders and people merge, unrecorded drive files join their day', async () => {
  const { dayGroups } = await import('../src/lib/fieldPhotos.ts')
  const img = (id: string, name: string, by?: string) => ({ id, name, mime: 'image/jpeg', size: 1, ...(by ? { by } : {}) })
  const rows = [
    // same day, two folders (취재 자료 folder · project 현장사진 folder), two people
    { shot_on: '2026-12-13', place: null, uploaded_by: 'kim', files: [img('a2', '261213_090116.jpg', 'park'), img('a1', '261213_082712.jpg', 'kim')] },
    { shot_on: '2026-12-13', place: null, uploaded_by: 'park', files: [img('b1', '261213_101928.jpg', 'park'), img('a1', '261213_082712.jpg', 'kim')] },
    { shot_on: '2026-12-12', place: '킨텍스', uploaded_by: 'park', files: [img('c1', '261212_100000.jpg')] },
  ]
  const folders = [
    { id: 'd1', images: 1, videos: 0, when: '', path: '03.현장일보/01.현장사진/261213_현장사진', label: '', files: [img('b1', '261213_101928.jpg'), img('x1', '261213_102243.jpg')] },
    { id: 'd2', images: 1, videos: 0, when: '', path: '03.현장일보/01.현장사진/20261016', label: '', files: null },
    { id: 'd3', images: 1, videos: 0, when: '', path: '03.현장일보/01.현장사진/261211_현장사진', label: '', files: [img('y1', '261211_090000.jpg')] },
  ]
  const { days, rest } = dayGroups(rows, folders)
  assert.deepEqual(days.map(d => d.day), ['2026-12-13', '2026-12-12', '2026-12-11'])
  // 12/13: one row, files once each, in shooting order, including the one whose record was lost
  assert.deepEqual(days[0].files.map(f => f.id), ['a1', 'a2', 'b1', 'x1'])
  // people in the order they first shot that day
  assert.deepEqual(days[0].who, ['kim', 'park'])
  assert.equal(days[0].files.find(f => f.id === 'x1')?.by, undefined)
  // rows without per-file names fall back to the row's uploader
  assert.equal(days[1].files[0].by, 'park')
  assert.equal(days[1].place, '킨텍스')
  // a day that exists only in the drive folder still gets its row · other site folders stay separate
  assert.deepEqual(days[2].files.map(f => f.id), ['y1'])
  assert.deepEqual(rest.map(f => f.path), ['03.현장일보/01.현장사진/20261016'])
  assert.deepEqual(dayGroups([], []), { days: [], rest: [] })
})
