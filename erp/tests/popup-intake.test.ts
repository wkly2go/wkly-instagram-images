import assert from 'node:assert/strict'
import test from 'node:test'
import { merge, readItems } from '../supabase/functions/popup-intake/rules.ts'
import { itemIssues, type PopupDoc } from '../src/lib/studio/popup.ts'

const photo = '11111111-1111-4111-8111-111111111111'
const item = { id: 'a1', photo, cat: 'VMD', heading: '선반', body: '흰 선반에 인형을 놓았다.' }
const base = { title: '예시 팝업', en: 'EXAMPLE', venue: '예시몰 1층', address: '서울 마포구 예시로 1', region: '홍대', start: '2026-12-29', end: '2027-01-26', industry: '캐릭터', keywords: '#예시' }

test('새 팝업은 바로 배포할 수 있는 모양으로 들어감', () => {
  const { doc, added } = merge(null, base, readItems([item]))
  assert.deepEqual(added, ['a1'])
  const d = doc as unknown as PopupDoc
  assert.deepEqual(itemIssues(d, d.items), [])
})
test('있는 글과 아이템은 그대로 두고 빈 칸과 새 것만 채움', () => {
  const old = { title: '원래 이름', address: '', region: '도심', venue: '', items: [{ id: 'a1', heading: '원래 글' }] }
  const { doc, added } = merge(old, base, readItems([item, { ...item, id: 'a2' }]))
  assert.deepEqual(added, ['a2'])
  assert.equal(doc.title, '원래 이름')
  assert.equal(doc.region, '홍대')
  assert.equal((doc.items![0] as unknown as { heading: string }).heading, '원래 글')
})
test('번호가 겹치거나 빈 글은 거절', () => {
  assert.throws(() => readItems([item, item]))
  assert.throws(() => readItems([{ ...item, body: '' }]))
})
