import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bindScreenErrors, errorNote, reportScreenError } from '../src/lib/screenError.ts'

test('what could be somebody’s data never leaves the screen', () => {
  assert.equal(errorNote(new TypeError("Cannot read properties of undefined (reading 'map')")), "TypeError: Cannot read properties of undefined (reading 'map')")
  assert.equal(errorNote(new Error('홍길동님 결제를 찾지 못했습니다')), 'Error: (안내 글)')
  const note = errorNote(new SyntaxError(`Unexpected token 'a@b.co', "010-1234-5678" at https://x.test/p?id=9 me@corp.kr 11111111-1111-4111-8111-111111111111 row 42`))
  assert.doesNotMatch(note, /a@b|010|x\.test|corp|1111|42/)
  assert.equal(errorNote(undefined), 'Error'); assert.ok(errorNote(new Error('x'.repeat(900))).length <= 200)
})
test('the same error is sent once, at most ten kinds, and a failed send changes nothing', async () => {
  const sent: string[][] = []
  bindScreenErrors(async (...a) => { sent.push(a); throw new Error('offline') })
  for (let i = 0; i < 3; i++) reportScreenError('프로젝트', new TypeError('same'), 'b1')
  for (let i = 0; i < 30; i++) reportScreenError(`화면${i}`, new TypeError('same'), 'b1')
  await new Promise(r => setTimeout(r, 5))
  assert.equal(sent.length, 10); assert.deepEqual(sent[0], ['b1', '프로젝트', 'TypeError: same'])
  bindScreenErrors(null); reportScreenError('프로젝트', new Error('x'), 'b1'); assert.equal(sent.length, 10)
})
test('the guard reports real errors but not a screen left open across a deploy', () => {
  assert.match(readFileSync(new URL('../src/components/ErrorBoundary.tsx', import.meta.url), 'utf8'), /if \(!isStaleChunkError\(error\)\) void import\('\.\.\/lib\/screenError'\)/)
})
