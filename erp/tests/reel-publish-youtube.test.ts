import test from 'node:test'
import assert from 'node:assert/strict'
import { blobSource, rangeSource, toBufferStore, PART } from '../supabase/functions/reel-publish/transfer.ts'
import { apiOff, myChannel, processed, setCover, uploadShort, YoutubeError, YoutubeUnsure } from '../supabase/functions/reel-publish/youtube.ts'

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown }
/** 차례로 답하는 가짜 유튜브 ('끊김' 은 답 없이 끊어진 것) */
function fake(answers: (Response | '끊김')[]) {
  const calls: Call[] = []
  const f = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET', headers: init.headers as Record<string, string>, body: init.body })
    const a = answers.shift()
    if (!a || a === '끊김') throw new TypeError('network')
    return a
  }) as unknown as typeof fetch
  return { f, calls }
}
const J = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })
const place = () => new Response(null, { status: 200, headers: { location: 'https://upload.test/1' } })
const part = (range?: string) => new Response(null, { status: 308, headers: range ? { range } : {} })
const file = blobSource(new Blob([new Uint8Array(100)])), text = { title: '제목', description: '글' }
const up = (f: typeof fetch, begin = async () => {}) => uploadShort('t', file, text, begin, f)

test('공개 · 아동용 아님 · AI 표시로 올리고 영상 번호를 돌려준다', async () => {
  const { f, calls } = fake([place(), J({ id: 'abc' })])
  let begun = 0
  assert.equal(await up(f, async () => { begun = calls.length }), 'abc')
  assert.equal(begun, 1)
  const b = JSON.parse(calls[0].body as string)
  assert.deepEqual([b.status.privacyStatus, b.status.selfDeclaredMadeForKids, b.status.containsSyntheticMedia, b.snippet.title], ['public', false, true, '제목'])
  assert.equal(calls[0].headers['X-Upload-Content-Length'], '100')
})
test('보내다 끊기면 받은 데를 묻고 남은 것만 보낸다', async () => {
  const { f, calls } = fake([place(), '끊김', part('bytes=0-39'), J({ id: 'abc' })])
  assert.equal(await up(f), 'abc')
  assert.equal(calls[2].headers['Content-Range'], 'bytes */100')
  assert.equal(calls[3].headers['Content-Range'], 'bytes 40-99/100')
  assert.equal((calls[3].body as Uint8Array).length, 60)
})
test('답만 못 받고 다 올라갔으면 그 영상 번호를 받는다', async () => {
  const { f, calls } = fake([place(), '끊김', J({ id: 'done' })])
  assert.equal(await up(f), 'done')
  assert.equal(calls.length, 3)
})
test('올라갔는지 끝내 모르면 실패라고 하지 않는다', async () => {
  await assert.rejects(up(fake([place(), '끊김', '끊김', '끊김', '끊김']).f), YoutubeUnsure)
})
test('거절은 까닭을 사람 말로 알려 준다', async () => {
  const no = (reason: string) => J({ error: { message: 'x', errors: [{ reason }] } }, 403)
  await assert.rejects(up(fake([no('uploadLimitExceeded')]).f), /하루 업로드 한도/)
  await assert.rejects(up(fake([place(), J({ error: { message: 'bad <a href="x">title</a>' } }, 400)]).f), (e: Error) => e instanceof YoutubeError && /bad title/.test(e.message))
  const off = await myChannel('t', fake([no('accessNotConfigured')]).f).catch(e => e)
  assert.ok(apiOff(off))
  await assert.rejects(myChannel('t', fake([J({ items: [] })]).f), /채널이 없습니다/)
})
test('처리가 끝나야 커버를 넣을 때로 본다', async () => {
  const is = (uploadStatus: string, processingStatus?: string, more = {}) => processed('t', 'v', fake([J({ items: [{ status: { uploadStatus, ...more }, processingDetails: { processingStatus } }] })]).f)
  assert.equal(await is('uploaded', 'processing'), 'wait')
  assert.equal(await is('processed', 'processing'), 'wait')
  assert.equal(await is('processed', 'succeeded'), 'done')
  assert.match((await is('rejected', 'terminated', { rejectionReason: 'duplicate' }) as { bad: string }).bad, /duplicate/)
  assert.equal(await processed('t', 'v', fake([J({})]).f), 'wait')
})
test('커버는 그림 종류를 맞춰 보낸다', async () => {
  const { f, calls } = fake([J({})])
  await setCover('t', 'v', new Blob(['x'], { type: 'image/png' }), f)
  assert.equal(calls[0].headers['Content-Type'], 'image/png')
})

// ── 2026-12-26 큰 영상 (메모리를 넘겨 멈추던 것)
test('유튜브: 조각씩 보내고 마지막 조각 앞에서만 올리는 중으로 적는다', async () => {
  const { f, calls } = fake([place(), part('bytes=0-39'), part('bytes=0-79'), J({ id: 'abc' })])
  let begun = 0
  assert.equal(await uploadShort('t', file, text, async () => { begun = calls.length }, f, 40), 'abc')
  assert.deepEqual(calls.slice(1).map(c => c.headers['Content-Range']), ['bytes 0-39/100', 'bytes 40-79/100', 'bytes 80-99/100'])
  assert.equal(begun, 3)
})
test('유튜브: 마지막 조각을 보내기 전에 끊기면 올라가지 않은 것이라 실패로 적는다', async () => {
  let begun = false
  await assert.rejects(uploadShort('t', file, text, async () => { begun = true }, fake([place(), '끊김', '끊김', '끊김', '끊김']).f, 40), YoutubeError)
  assert.equal(begun, false)
})
const big = PART * 2 + 10, zeros = { size: big, part: async (a: number, b: number) => new Uint8Array(b - a) }
const R = (status: number, headers: Record<string, string> = {}) => new Response(null, { status, headers })
test('Buffer: 큰 영상은 조각씩, 끊기면 받은 데부터 이어 보낸다', async () => {
  const { f, calls } = fake([R(201, { location: '/uploads/1' }), R(204, { 'upload-offset': String(PART) }), '끊김', R(200, { 'upload-offset': String(PART) }), R(204, { 'upload-offset': String(PART * 2) }), J({ id: 'a1', status: 'ready' })])
  assert.equal(await toBufferStore('k', 'o', '영상.mp4', zeros, f, 0), 'a1')
  assert.equal(calls[0].body, undefined)
  assert.equal(calls[0].headers['Upload-Length'], String(big))
  assert.deepEqual(calls.slice(1).map(c => [c.url, c.method, c.headers['Upload-Offset']]), [['PATCH', '0'], ['PATCH', String(PART)], ['HEAD', undefined], ['PATCH', String(PART)], ['PATCH', String(PART * 2)]].map(x => ['https://uploads.buffer.com/uploads/1', ...x]))
})
test('Buffer: 작은 사진은 한 번에 · 권한이 없으면 까닭을 알려 준다 · 다른 곳에 열쇠를 보내지 않는다', async () => {
  const one = fake([J({ id: 'p1', status: 'ready' }, 201)])
  assert.equal(await toBufferStore('k', 'o', 'a.jpg', file, one.f), 'p1')
  assert.equal((one.calls[0].body as Uint8Array).length, 100)
  await assert.rejects(toBufferStore('k', 'o', 'a.jpg', file, fake([R(403)]).f), /assets:write/)
  const away = fake([R(201, { location: 'https://evil.test/1' })])
  await assert.rejects(toBufferStore('k', 'o', 'a.mp4', zeros, away.f), /알 수 없는 주소/)
  assert.equal(away.calls.length, 1)
})
test('원본은 범위로 읽고, 두 곳이 같은 조각을 쓰면 한 번만 받는다', async () => {
  const asked: string[] = []
  const s = rangeSource(100, async range => { asked.push(range); return asked.length === 1 ? R(503) : new Response(new Uint8Array(40), { status: 206 }) }, 0)
  const [a, b] = await Promise.all([s.part(0, 40), s.part(0, 40)])
  assert.equal(a, b)
  assert.deepEqual(asked, ['bytes=0-39', 'bytes=0-39'])
  await assert.rejects(rangeSource(100, async () => R(404), 0).part(0, 40), /받지 못했습니다 \(404\)/)
})
