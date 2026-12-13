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

test('siteFolders groups drive site photos by folder (NFD paths too)', async () => {
  const { siteFolders, needsThumbView } = await import('../src/lib/fieldPhotos.ts')
  const nfd = '03.현장일보/01.현장사진/20261016'.normalize('NFD')
  const rows = [
    { id: 'a1xxxxxxxx', name: 'IMG_2.HEIC', mime_type: 'image/heif', path: nfd, size: 1, modified_at: '2026-10-16' },
    { id: 'a2xxxxxxxx', name: 'IMG_1.JPG', mime_type: 'image/jpeg', path: '03.현장일보/01.현장사진/20261016', size: 1, modified_at: '2026-10-17' },
    { id: 'b1xxxxxxxx', name: 'x.jpg', mime_type: 'image/jpeg', path: '03.현장일보/04.준공사진', size: 1, modified_at: '2026-12-01' },
    { id: 'c1xxxxxxxx', name: 'plan.jpg', mime_type: 'image/jpeg', path: '02.도면', size: 1, modified_at: '2026-12-05' },
    { id: 'd1xxxxxxxx', name: 'memo.pdf', mime_type: 'application/pdf', path: '03.현장일보/01.현장사진', size: 1, modified_at: '2026-12-05' },
  ]
  const g = siteFolders(rows)
  assert.deepEqual(g.map(x => x.label), ['03.현장일보 › 04.준공사진', '01.현장사진 › 20261016'])
  assert.deepEqual(g[1].files.map(f => f.name), ['IMG_1.JPG', 'IMG_2.HEIC'])
  assert.equal(needsThumbView('image/heif', 'a'), true)
  assert.equal(needsThumbView('image/jpeg', 'a.jpg'), false)
})

test('여러 사람이 한 묶음에 올린 사진: 올린 사람 모두 (처음 올린 사람 먼저)', () => {
  const row = { uploaded_by: 'a', files: [{ id: '1', name: 'x', mime: 'image/jpeg', size: 1 }, { id: '2', name: 'y', mime: 'image/jpeg', size: 1, by: 'b' }, { id: '3', name: 'z', mime: 'image/jpeg', size: 1, by: 'a' }] }
  assert.deepEqual(uploaders(row), ['a', 'b'])
  assert.deepEqual(uploaders({ uploaded_by: null, files: [] }), [])
})

test('휴대폰 촬영분은 기록과 드라이브 폴더 목록에 두 번 보이지 않음', async () => {
  const { withoutRecorded } = await import('../src/lib/fieldPhotos.ts')
  const folders = [
    { path: 'AR/03.현장일보/01.현장사진/261213_현장사진', label: 'a', latest: '', files: [{ id: 'f1', name: '1.jpg', mime: 'image/jpeg', size: 1 }, { id: 'f2', name: '2.jpg', mime: 'image/jpeg', size: 1 }] },
    { path: 'AR/04.준공사진', label: 'b', latest: '', files: [{ id: 'f9', name: '9.jpg', mime: 'image/jpeg', size: 1 }] },
  ]
  // 기록이 없으면 그대로
  assert.equal(withoutRecorded(folders, []).length, 2)
  // 기록에 있는 파일만 빠지고, 드라이브에 직접 넣은 파일은 남음
  const part = withoutRecorded(folders, [{ files: [{ id: 'f1' }] }])
  assert.deepEqual(part.map(g => g.files.map(f => f.id)), [['f2'], ['f9']])
  // 폴더의 파일이 모두 기록에 있으면 그 폴더는 목록에서 빠짐
  const all = withoutRecorded(folders, [{ files: [{ id: 'f1' }, { id: 'f2' }] }, { files: null }])
  assert.deepEqual(all.map(g => g.path), ['AR/04.준공사진'])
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
    { path: '03.현장일보/01.현장사진/261213_현장사진', label: '', latest: '', files: [img('b1', '261213_101928.jpg'), img('x1', '261213_102243.jpg')] },
    { path: '03.현장일보/01.현장사진/20261016', label: '', latest: '', files: [img('o1', 'old.jpg')] },
    { path: '03.현장일보/01.현장사진/261211_현장사진', label: '', latest: '', files: [img('y1', '261211_090000.jpg')] },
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
