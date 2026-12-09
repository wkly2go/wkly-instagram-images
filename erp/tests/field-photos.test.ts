import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fieldCountLabel, fieldKind, fieldMediaUrl, stepIndex, thumbSized, viewableFiles } from '../src/lib/fieldPhotos.ts'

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
