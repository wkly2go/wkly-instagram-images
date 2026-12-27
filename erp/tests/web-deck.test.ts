import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { isWeb } from '../src/lib/docShare.ts'
import { deckHeaders, deckResponse, deckSource, readZipList, webDeckPath } from '../src/lib/webDeck.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
const HOST = 'https://hophgcpszenrvchvbkav.supabase.co/storage/v1/object/sign/company-files/'
const key = (s: string) => Buffer.from(s).toString('base64url')

/** 작은 zip 만들기 (이름 · 내용 · 압축) */
function zip(files: [string, string, boolean][]) {
  const parts: Buffer[] = [], list: Buffer[] = []
  let at = 0
  for (const [name, text, packed] of files) {
    const n = Buffer.from(name), raw = Buffer.from(text), body = packed ? deflateRawSync(raw) : raw
    const h = Buffer.alloc(30), c = Buffer.alloc(46)
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(packed ? 8 : 0, 8); h.writeUInt16LE(n.length, 26)
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(packed ? 8 : 0, 10); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42)
    parts.push(h, n, body); list.push(c, n); at += 30 + n.length + body.length
  }
  const dir = Buffer.concat(list), e = Buffer.alloc(22)
  e.writeUInt32LE(0x06054b50); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, dir, e])
}

test('효과 버전 주소는 회사 자료 보관함의 .web.zip 서명 주소만', () => {
  assert.ok(isWeb('포트폴리오 (매거진, 효과).web.zip') && !isWeb('자료.zip') && !isWeb('a.pdf'))
  const url = `${HOST}team/a-1.zip?token=aa.bb-c_d.ee`
  const path = webDeckPath(url, 'cover.jpg')
  assert.match(path, /^\/w\/[\w-]+\/cover\.jpg$/)
  assert.equal(deckSource(path.split('/')[2]), url)
  assert.throws(() => webDeckPath('https://example.com/a.zip?token=a'))
  for (const bad of ['', '***', key('team/a.zip'), key('team/../other/a.zip?token=a'), key('team/%2e%2e/a.zip?token=a'), key('mail/a.zip?token=a'), key('team/a.zip?token=a&x=1'), key('https://example.com/?token=a')]) assert.equal(deckSource(bad), null, bad)
})
test('zip 목록을 끝부분만으로 읽고, 모자라면 시작 자리를 돌려준다', () => {
  const z = zip([['index.html', 'x'.repeat(500), false], ['img/가.webp', 'yy', true]])
  const list = readZipList(z, z.length)
  assert.ok(list instanceof Map)
  assert.deepEqual([...list.keys()], ['index.html', 'img/가.webp'])
  assert.ok('from' in (readZipList(z.subarray(z.length - 40), z.length) as object))
  assert.equal(readZipList(Buffer.from('zip 아님 zip 아님 zip 아님 zip 아님'), 40), null)
})
test('함수는 파일 하나만 꺼내 가둔 머리말로 준다', async () => {
  const z = zip([['index.html', '<b>안녕</b>', false], ['a.js', 'let a=1;'.repeat(50), true]]), was = globalThis.fetch
  const asked: string[] = []
  globalThis.fetch = (async (u: string, o: { headers: { Range: string } }) => {
    asked.push(u)
    const m = /bytes=(\d*)-(\d*)/.exec(o.headers.Range)!, from = m[1] ? Number(m[1]) : Math.max(0, z.length - Number(m[2])), to = m[1] ? Math.min(Number(m[2]), z.length - 1) : z.length - 1
    return new Response(z.subarray(from, to + 1), { status: 206, headers: { 'content-range': `bytes ${from}-${to}/${z.length}` } })
  }) as typeof fetch
  try {
    const go = (p: string, method = 'GET') => deckResponse(new Request('https://erp.test' + p, { method }))
    const base = webDeckPath(`${HOST}team/t.zip?token=a.b.c`, '')
    const html = await go(base + 'index.html')
    assert.equal(await html.text(), '<b>안녕</b>')
    assert.match(html.headers.get('content-security-policy')!, /^sandbox allow-scripts /)
    assert.equal(await (await go(base + 'a.js')).text(), 'let a=1;'.repeat(50))
    assert.equal((await go(base + 'none.js')).status, 404)
    assert.equal((await go(base + 'index.html', 'POST')).status, 405)
    assert.equal((await go('/w/abc/index.html')).status, 404)
    assert.ok(asked.every(u => u.startsWith(HOST)))
  } finally { globalThis.fetch = was }
})
test('가두는 틀을 풀지 않는다', () => {
  const csp = deckHeaders('index.html', 'https://erp.test')['Content-Security-Policy']
  assert.doesNotMatch(csp + read('../src/components/WebDeck.tsx'), /allow-same-origin|allow-top-navigation|allow-forms/)
  assert.match(csp, /connect-src 'none'/)
  assert.ok((JSON.parse(read('../public/_routes.json')).include as string[]).includes('/w/*'))
})
