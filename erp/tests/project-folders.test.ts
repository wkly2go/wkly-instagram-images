import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FOLDER_GROUPS, inSlot, pickDir, putSlot, slotKeyOf, sumSlots } from '../supabase/functions/drive-upload/projectFolders.ts'
import { submitDirs } from '../supabase/functions/drive-upload/submitDocs.ts'

// 프로젝트 폴더 칸 (2027-01-02 대표 '폴더 내부 구조도 인트라넷과 연동되게 만들어')
const row = (a: string, b: string, files: number, more = {}) => ({ a, b, files, own: files, docs: files, latest: null, folder: null, ...more })

test('번호 · 빈칸 · 풀어쓴 한글이 달라도 같은 자리', () => {
  assert.equal(slotKeyOf('02.성과물', '04.투시도'), '성과물/투시도')
  assert.equal(slotKeyOf('02. 성과물', '03.투시도'), '성과물/투시도')
  assert.equal(slotKeyOf('01.협의자료'.normalize('NFD'), '01.수신'.normalize('NFD')), '협의자료/수신')
  assert.equal(slotKeyOf('04.납품도서', '20261203-건설사요청'), '납품도서')
})
test('표준에 없는 것은 그 묶음의 그 밖 · 비슷한 이름을 표준으로 보지 않음', () => {
  assert.equal(slotKeyOf('02.성과물', '00.FONT'), '성과물/그 밖')
  assert.equal(slotKeyOf('01.협의자료', '01.협력업체수신'), '협의자료/그 밖')
  assert.equal(slotKeyOf('01.협의자료', ''), '협의자료/그 밖')
  assert.equal(slotKeyOf('', ''), '그 밖')
  assert.equal(slotKeyOf('기타폴더', '도면'), '그 밖')
})
test('견적서 폴더는 어디에 있든 한 칸 · 새로 넣는 자리는 01.협의자료/05.견적서 하나', () => {
  assert.equal(slotKeyOf('05.견적서', '업체'), '협의자료/견적서')
  assert.equal(slotKeyOf('01.협의자료', '05.견적서'), '협의자료/견적서')
  assert.deepEqual(putSlot('협의자료/견적서')?.dirs, ['01.협의자료', '05.견적서'])
  const s = sumSlots([row('05.견적서', '', 2, { latest: '2027-01-01T00:00:00+00:00', folder: 'old' }), row('01.협의자료', '05.견적서', 3, { latest: '2026-12-01T00:00:00+00:00' })]).get('협의자료/견적서')!
  assert.equal(s.files, 5)
  assert.equal(s.latest, '2027-01-01T00:00:00+00:00')
  assert.deepEqual(s.keys, ['05.견적서/', '01.협의자료/05.견적서'])
})
test('다른 칸에서 올리는 자리와 모르는 자리는 서버가 받지 않음', () => {
  for (const k of ['협의자료/수신', '협의자료/발신', '협의자료/계약서', '현장일보/현장사진', '그 밖', '성과물/그 밖', '', undefined]) assert.equal(putSlot(k), null, String(k))
  assert.ok(putSlot('성과물/도면') && putSlot('납품도서'))
  // 제출 · 계약 자료와 같은 폴더를 가리키는지
  const dirs = FOLDER_GROUPS.flatMap(g => g.slots).map(s => s.dirs.join('/'))
  assert.ok(dirs.includes(submitDirs('계약서', '20270102').join('/')))
  assert.ok(dirs.includes(submitDirs('디자인 시안', '20270102').slice(0, 2).join('/')))
})
test('번호만 다른 폴더가 있으면 그 폴더를 씀 · 같은 이름이 먼저', () => {
  assert.equal(pickDir([{ name: '03.투시도' }, { name: '04.스팩북' }], '04.투시도')?.name, '03.투시도')
  assert.equal(pickDir([{ name: '03.투시도' }, { name: '04. 투시도' }], '04.투시도')?.name, '04. 투시도')
  assert.equal(pickDir([{ name: '00.OLD' }], '01.도면'), null)
})
test('올린 뒤 기록은 그 자리에 올린 파일만', () => {
  const s = putSlot('성과물/투시도')!
  assert.ok(inSlot(s, ['02. 성과물', '03.투시도']))
  assert.ok(!inSlot(s, ['02.성과물']))
  assert.ok(!inSlot(s, ['02.성과물', '01.도면']))
  assert.ok(!inSlot(s, ['02.성과물', '04.투시도', 'OLD']))
  assert.ok(inSlot(putSlot('납품도서')!, ['04.납품도서']))
})
