import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clientEstimates, docLabel, vendorDocName, vendorEstimates } from '../src/lib/vendorDocs.ts'

const doc = (name: string, kind: '견적서' | '계약서' = '견적서') => ({ id: name, project_id: 'p', kind, name, url: 'https://drive.google.com/file/d/' + encodeURIComponent(name), created_by: null, created_at: '2026-12-03T00:00:00Z' })

test('vendor estimates are matched by the name tag, ignoring spaces and (주)', () => {
  const docs = [doc(vendorDocName('(주)그린 테이블', '견적_최종.pdf')), doc(vendorDocName('오브제랩', 'a.pdf')), doc('우리 견적서.pdf'), doc('[그린테이블] 계약.pdf', '계약서')]
  assert.deepEqual(vendorEstimates(docs, '그린테이블').map(d => docLabel(d.name)), ['견적_최종.pdf'])
  assert.equal(vendorEstimates(docs, '없는 업체').length, 0)
  assert.equal(vendorEstimates(docs, '').length, 0)
})

test('estimates that belong to no vendor are the client estimates', () => {
  const docs = [doc(vendorDocName('오브제랩', 'a.pdf')), doc('우리 견적서.pdf'), doc('[최종] 견적서.pdf')]
  assert.deepEqual(clientEstimates(docs, ['오브제랩', '그린테이블']).map(d => d.name), ['우리 견적서.pdf', '[최종] 견적서.pdf'])
})
