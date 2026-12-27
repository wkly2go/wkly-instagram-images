import test from 'node:test'
import assert from 'node:assert/strict'
import { canFilm, filmFile, filmPage, filmProblem } from '../src/lib/studio/film.ts'
import type { StudioDoc } from '../src/lib/studio/model'

const doc = (film?: StudioDoc['film']) => ({ classic: true, pages: [['search2', 'p0'], ['tall2', 'p1,p9'], ['tall2', 'p2']], lead: '', caption: null, photos: {}, adjust: {}, ...(film && { film }) }) as StudioDoc
test('영상은 사진 자리를 따라다닌다: 장을 옮겨도 그 장, 그 장이 없으면 그림', () => {
  const d = doc({ slot: 'p1', path: 'x/y.mp4' })
  assert.equal(filmPage(d), 1)
  assert.equal(filmPage({ ...d, pages: [d.pages[0], d.pages[2], d.pages[1]] }), 2)
  assert.equal(filmPage({ ...d, pages: [d.pages[0], d.pages[2]] }), -1)
  assert.equal(filmPage(doc({ slot: 'p0', path: 'x/y.mp4' })), -1) // 표지는 늘 그림
  assert.equal(filmPage(doc()), -1)
})
test('TREND NOW 만, 3:4 · 3~60초 · 40MB 까지', () => {
  assert.equal(canFilm('trend', doc()), true)
  assert.equal(canFilm('interview', doc()), false)
  const f = { name: 'a.mp4', type: 'video/mp4', size: 3_000_000 }, v = { width: 1080, height: 1440, seconds: 10.4 }
  assert.equal(filmProblem(f, v), null)
  for (const bad of [{ ...v, height: 1920 }, { ...v, height: 1350 }, { ...v, seconds: 2 }, { ...v, seconds: 61 }, { ...v, seconds: NaN }]) assert.ok(filmProblem(f, bad))
  assert.match(filmProblem({ ...f, type: 'video/quicktime' })!, /MP4/)
  assert.match(filmProblem({ ...f, size: 41 * 1024 * 1024 })!, /40MB/)
})
test('올릴 때 그 장만 영상 파일로 바뀐다', async () => {
  const api = { studioFilm: async (p: string) => new Blob([p]) } as never, d = doc({ slot: 'p1', path: 'x/y.mp4' })
  assert.equal(await filmFile(api, d, 0), null)
  const f = await filmFile(api, d, 1)
  assert.deepEqual([f!.name, f!.type, await f!.text()], ['2.mp4', 'video/mp4', 'x/y.mp4'])
})
