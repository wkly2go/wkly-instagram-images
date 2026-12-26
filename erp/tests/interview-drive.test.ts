import test from 'node:test'
import assert from 'node:assert/strict'
import { nameOf, placeOf } from '../supabase/functions/interview-files-drive/rules.ts'
test('인터뷰 자료 자리와 이름: 한국 날짜 · 폴더를 벗어나는 글자 없음 · 확장자는 남김', () => {
  assert.deepEqual(placeOf({ brand: ' A/B:C ' }), ['더위클리', '자료', '인터뷰 자료', 'A·B·C'])
  assert.equal(placeOf({ brand: null })[3], '브랜드 미정')
  assert.equal(nameOf({ name: '소개서.pdf', created_at: '2026-12-25T16:00:00Z' }), '261226_소개서.pdf')
  assert.ok(nameOf({ name: `${'가'.repeat(300)}.pptx`, created_at: '2026-12-25T00:00:00Z' }).endsWith('가.pptx'))
  assert.equal(nameOf({ name: '../../x.png', created_at: '2026-12-25T00:00:00Z' }), '261225_..·..·x.png')
})
