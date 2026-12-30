import test from 'node:test'
import assert from 'node:assert/strict'
import { digest, pullPlan } from '../supabase/functions/drive-auto-save/plan.ts'

const root = 'example-root-01'
const names = ['더위클리', '자료', '기획서', 'WKLY-90Days.pdf']
const data = new TextEncoder().encode('%PDF-1.7\n%example\n%%EOF')
const hash = await digest(data)
type Variant = { older?: object; missing?: boolean; repeated?: boolean; incomplete?: boolean; page?: boolean; file?: object; bytes?: Uint8Array<ArrayBuffer>; present?: boolean }

function fixture(o: Variant = {}) {
  const registered: unknown[] = [], saved: string[] = []
  let level = 0, downloaded = 0
  const request = async (input: string | Request | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    assert.equal(url.host, 'www.googleapis.com')
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer dummy')
    assert.equal(init?.method ?? 'GET', 'GET')
    if (url.searchParams.get('alt') === 'media') {
      downloaded++
      assert.equal(url.pathname, '/drive/v3/files/example-file-3')
      return new Response(o.bytes ?? data)
    }
    const parent = level === 0 ? root : 'example-file-' + (level - 1)
    const name = names[level], mimeType = level === 3 ? 'application/pdf' : 'application/vnd.google-apps.folder'
    assert.equal(url.searchParams.get('q'), `'${parent}' in parents and name = '${name}' and mimeType = '${mimeType}' and trashed = false`)
    const item = { id: 'example-file-' + level, parents: [parent], name, mimeType, trashed: false,
      ...(level === 3 && { createdTime: '2026-12-30T01:10:00Z', size: String(data.length), sha256Checksum: hash, ...o.file }) }
    const files = level === 3 && o.older ? [{ ...item, id: 'example-old-file', ...o.older }, item] : [item]
    level++
    return Response.json({ files: o.missing ? [] : o.repeated ? [item, item] : files, incompleteSearch: o.incomplete,
      nextPageToken: o.page ? 'another-page' : undefined })
  }
  const io = {
    async register(id: string, fingerprint?: string, size?: number) {
      registered.push({ id, fingerprint, size })
      return o.present ? 'present' as const : fingerprint ? 'imported' as const : 'ready' as const
    },
    async put(name: string, bytes: Uint8Array<ArrayBuffer>, fingerprint: string) {
      assert.deepEqual(bytes, data)
      assert.equal(fingerprint, hash)
      saved.push(name)
    },
  }
  return { run: (dir = root) => pullPlan(dir, 'dummy', io, request), saved, registered, downloads: () => downloaded, levels: () => level }
}

test('회사 폴더부터 정확히 4단계만 읽고 PDF 원본과 대조한 후 team/ 사본을 등록한다', async () => {
  const f = fixture()
  assert.equal(await f.run(), 'imported')
  assert.deepEqual(f.saved, ['team/wkly-plan/example-file-3-' + hash + '.pdf'])
  assert.deepEqual(f.registered.at(-1), { id: 'example-file-3', fingerprint: hash, size: data.length })
  assert.equal(f.downloads(), 1)
  assert.equal(f.levels(), 4)
})

test('잘못된 루트·중복·불완전한 검색·다른 경로·다른 이름·바로가기·휴지통은 받지 않는다', async () => {
  const invalid = fixture()
  await assert.rejects(invalid.run("root' or true"))
  assert.equal(invalid.levels(), 0)
  for (const item of [{ repeated: true }, { incomplete: true }, { page: true }, { file: { name: 'OTHER.pdf' } },
    { file: { parents: [root] } }, { file: { id: '../other' } }, { file: { mimeType: 'application/vnd.google-apps.shortcut' } }, { file: { trashed: true } }]) {
    const f = fixture(item)
    await assert.rejects(f.run())
    assert.deepEqual(f.saved, [])
    assert.equal(f.downloads(), 0)
  }
})

test('기존 수신·발신·폴더 없음은 다운로드와 저장 없이 끝난다', async () => {
  for (const [variant, outcome] of [[{ present: true }, 'present'], [{ missing: true }, 'missing'],
    [{ file: { appProperties: { wklySource: 'cd:outgoing' } } }, 'outgoing']] as const) {
    const f = fixture(variant)
    assert.equal(await f.run(), outcome)
    assert.equal(f.downloads(), 0)
    assert.deepEqual(f.saved, [])
  }
})

test('PDF가 아닌 파일·용량 초과·수신 중 변경·불완전한 수신은 저장되지 않는다', async () => {
  for (const variant of [
    { file: { size: 32 * 1024 * 1024 } }, { file: { sha256Checksum: 'a'.repeat(64) } },
    { bytes: data.slice(0, 10) }, { bytes: new Uint8Array(data.length) }, { bytes: new Uint8Array(data.length + 1) },
  ]) {
    const f = fixture(variant)
    await assert.rejects(f.run())
    assert.deepEqual(f.saved, [])
  }
})

test('동명 기획서는 가장 최근에 올린 한 파일만 받고 동시 등록·시각 불명은 보류한다', async () => {
  const latest = fixture({ older: { createdTime: '2026-12-29T01:00:00Z', modifiedTime: '2026-12-31T01:00:00Z' } })
  assert.equal(await latest.run(), 'imported')
  assert.deepEqual(latest.saved, ['team/wkly-plan/example-file-3-' + hash + '.pdf'])
  for (const older of [{ createdTime: 'bad' }, { createdTime: '2026-12-30T01:10:00Z' }]) {
    const ambiguous = fixture({ older })
    await assert.rejects(ambiguous.run())
    assert.equal(ambiguous.downloads(), 0)
    assert.deepEqual(ambiguous.saved, [])
  }
})
