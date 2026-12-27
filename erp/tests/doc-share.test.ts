import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DOC_SHARE_TOKEN_RE, docShareLive, docSharePath, isImage, isPdf } from '../src/lib/docShare.ts'
import { newShareToken } from '../src/lib/estimateShare.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
test('공유 주소와 상태', () => {
  const t = newShareToken()
  assert.match(t, DOC_SHARE_TOKEN_RE)
  assert.equal(docSharePath(t), `/d/${t}`)
  const now = Date.parse('2027-01-01T00:00:00Z')
  assert.ok(docShareLive({ expires_at: '2027-01-02T00:00:00Z', revoked_at: null }, now))
  assert.ok(!docShareLive({ expires_at: '2026-12-31T00:00:00Z', revoked_at: null }, now))
  assert.ok(!docShareLive({ expires_at: '2027-01-02T00:00:00Z', revoked_at: '2026-12-31T00:00:00Z' }, now))
  assert.ok(isPdf('더위클리.PDF') && isImage('a.jpg') && !isPdf('a.pptx') && !isImage('a.svg', 'image/svg+xml'))
})
test('받는 분 주소는 공개 화면 함수를 거치고, 서버 함수는 팀 자료만 연다', () => {
  assert.ok((JSON.parse(read('../public/_routes.json')).include as string[]).includes('/d/*'))
  assert.match(read('../functions/d/[[path]].ts'), /DOC_SHARE_PAGE/)
  assert.match(read('../supabase/functions/company-share/index.ts'), /startsWith\('team\/'\)/)
})
