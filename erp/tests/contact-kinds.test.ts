import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contactKind, kindGuessed, CONTACT_KINDS } from '../src/lib/contactKinds.ts'

test('a picked kind wins over any guess', () => {
  assert.equal(contactKind({ kind: '회사운영', title: '마케팅 팀장' }, { category: '협력사' }), '회사운영')
  assert.equal(kindGuessed({ kind: '회사운영' }), false)
  assert.equal(kindGuessed({ kind: '없는 구분' }), true)
})
test('guesses from the title, then the company', () => {
  assert.equal(contactKind({ title: '브랜드 마케팅 매니저' }, { category: '클라이언트' }), '마케터')
  assert.equal(contactKind({ title: '실장' }, { category: '협력사', name: '그린테이블' }), '협력사')
  assert.equal(contactKind({ title: '세무사' }, { category: '협력사' }), '회사운영')
  assert.equal(contactKind({ title: '담당' }, { name: '합정 세무회계', category: '기타' }), '회사운영')
  assert.equal(contactKind({ title: '디자이너' }, { category: '클라이언트' }), '디자인·제작')
  assert.equal(contactKind({ title: 'PM' }, { category: '클라이언트' }), '영업·기획')
  assert.equal(contactKind({ title: '주무관' }, null), '공공기관')
  assert.equal(contactKind({ title: '에디터' }, null), '미디어·홍보')
  assert.equal(contactKind({}, null), '기타')
})
test('every guess is one of the listed kinds', () => {
  for (const t of ['', '대표', '매니저', '팀장']) assert.ok(CONTACT_KINDS.includes(contactKind({ title: t }, { category: '클라이언트' })))
})
