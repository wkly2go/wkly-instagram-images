// 낱말 나눠 찾기 · 맥 한글 이름 견주기 (2026-12-31)
import test from 'node:test'
import assert from 'node:assert/strict'
import { hasWords, ilikeOr, nfc, searchScore, searchWords } from '../src/lib/nfc.ts'

const mac = (s: string) => s.normalize('NFD')
test('띄어 쓴 낱말이 모두 있으면 찾는다 (순서 · 맥 이름 상관없이)', () => {
  assert.equal(searchScore([mac('물결 견적서 오브제.pdf')], '오브제 견적'), 1.8)
  assert.equal(searchScore(['견적서 1차.pdf'], '오브제 견적', ['오브제상회']), 1.2)
  assert.equal(searchScore(['도면.pdf'], '오브제 견적', ['오브제 견적']), 0, '딸린 정보만으로는 나오지 않음')
  assert.equal(searchScore(['견적서.pdf'], '오브제 견적'), 0)
  assert.equal(searchScore(['견적', '오브제'], '오브제 견적'), 1.8, '여러 칸을 합쳐서')
})
test('한 낱말 · 초성은 지금까지와 같다', () => {
  assert.equal(searchScore(['한남 쇼룸'], '한남'), 3)
  assert.equal(searchScore(['새 한남 쇼룸'], '한남'), 2)
  assert.equal(searchScore(['한남 쇼룸'], 'ㅎㄴ'), 1.5)
  assert.equal(searchScore(['한남 쇼룸'], 'ㅎㄴ ㅅㄹ'), 1.5)
  assert.equal(searchScore(['한남 쇼룸'], 'ㅎㄴ 쇼룸'), 1.8)
  assert.equal(searchScore(['한남'], '성수', ['성수']), 0)
  assert.equal(searchScore(['무엇이든'], ''), 1)
  assert.equal(searchScore([null, undefined], '한남'), 0)
})
test('조건 글: 특수 글자는 글자 그대로 · 두 꼴 모두', () => {
  assert.equal(ilikeOr(['name'], 'a,b)'), 'name.ilike."%a,b)%"')
  assert.equal(ilikeOr(['name'], '50%_'), 'name.ilike."%50\\\\%\\\\_%"')
  assert.equal(ilikeOr(['name'], 'a"b'), 'name.ilike."%a\\"b%"')
  assert.equal(ilikeOr(['name', 'path'], '견적').split(',').length, 4)
})
test('도구', () => {
  assert.deepEqual(searchWords(` ${mac('견적')}  A a 견적 `), ['견적', 'a'])
  assert.ok(hasWords([mac('05.견적서'), 'x.PDF', null], 'pdf 견적서'))
  assert.ok(!hasWords(['견적'], '견적 도면'))
  assert.equal(nfc(null), '')
})
test('맥 이름으로 올린 업체 견적서 · 회사 자료 · 채팅 파일도 맞는다', async () => {
  const { vendorEstimates, clientEstimates } = await import('../src/lib/vendorDocs.ts')
  const docs = [{ id: '1', kind: '견적서', name: mac('[물결목공] 견적.pdf') }] as never[]
  assert.equal(vendorEstimates(docs, '물결목공').length, 1)
  assert.equal(clientEstimates(docs, ['물결목공']).length, 0)
  const { docsFilter } = await import('../src/lib/companyRules.ts')
  const own = [{ title: mac('회사 소개서'), category: '소개', file_name: 'a.pdf', note: '', kind: '자료', company: '공통' }] as never[]
  assert.equal(docsFilter(own, { kind: '전체', company: '전체', q: '소개서 회사' }).length, 1)
  const { matchesText } = await import('../src/lib/chatSearchKind.ts')
  assert.ok(matchesText({ content: mac('도면 보냈습니다') } as never, '도면'))
})
