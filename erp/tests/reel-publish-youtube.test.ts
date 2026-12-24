import test from 'node:test'
import assert from 'node:assert/strict'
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
const file = new Blob([new Uint8Array(100)], { type: 'video/mp4' }), text = { title: '제목', description: '글' }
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
  assert.equal((calls[3].body as Blob).size, 60)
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
