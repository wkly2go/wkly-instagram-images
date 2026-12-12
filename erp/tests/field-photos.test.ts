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
