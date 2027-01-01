// 사업계획서 폴더 화면 규칙 — 잠글 자료 고르기 · 막는 키 · 번호 모양
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codeText, sealKey, toSeal } from '../src/lib/planRules.ts'
import { defaultGroups, type CompanyDoc } from '../src/lib/companyRules.ts'

const key = (key: string, m: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey', boolean>> = {}) => sealKey({ key, ctrlKey: false, metaKey: false, shiftKey: false, ...m })
test('캡처 · 인쇄 · 저장 · 복사 키를 알아보고 보통 키는 그대로 둔다', () => {
  assert.deepEqual([key('PrintScreen'), key('4', { metaKey: true, shiftKey: true }), key('S', { metaKey: true, shiftKey: true }), key('p', { ctrlKey: true }), key('c', { metaKey: true }), key('S', { ctrlKey: true })], ['캡처 키 누름', '캡처 키 누름', '캡처 키 누름', '인쇄 누름', 'block', 'block'])
  assert.deepEqual([key('p'), key('ArrowDown'), key('Escape'), key('r', { ctrlKey: true })], [null, null, null, null])
  assert.equal(codeText('12345678'), '1234 5678'); assert.equal(codeText('123'), '123')
})
test('잠글 것은 이 폴더에 든 팀 공개 자료와 그 짝 PDF 뿐', () => {
  const d = (id: string, x: Partial<CompanyDoc> = {}) => ({ id, kind: '자료', category: '기획서', admin_only: false, group_id: null, pdf_doc_id: null, ...x }) as CompanyDoc
  const docs = [d('효과', { group_id: '사업계획서', pdf_doc_id: '짝' }), d('짝'), d('이미', { group_id: '사업계획서', admin_only: true, pdf_doc_id: '남은짝' }), d('남은짝'), d('모두보기', { category: '사업계획서' }), d('다른폴더', { category: '사업계획서', group_id: 'PDF', admin_only: true })]
  assert.deepEqual(toSeal(docs, defaultGroups()).map(x => x.id), ['효과', '짝', '남은짝'])
})
