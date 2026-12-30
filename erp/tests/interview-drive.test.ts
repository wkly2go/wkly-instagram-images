import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { boardNameOf, boardPlaceOf, chunksOf, docPlaceOf, folderKey, MAIL_PLACE, mailSrcOf, nameOf, placeOf, rootOf } from '../supabase/functions/drive-auto-save/rules.ts'
test('인터뷰 자료 자리와 이름: 한국 날짜 · 폴더를 벗어나는 글자 없음 · 확장자는 남김', () => {
  assert.deepEqual(placeOf({ brand: ' A/B:C ' }), ['더위클리', '자료', '인터뷰 자료', 'A·B·C'])
  assert.equal(placeOf({ brand: null })[3], '브랜드 미정')
  assert.equal(nameOf({ name: '소개서.pdf', created_at: '2026-12-25T16:00:00Z' }), '261226_소개서.pdf')
  assert.ok(nameOf({ name: `${'가'.repeat(300)}.pptx`, created_at: '2026-12-25T00:00:00Z' }).endsWith('가.pptx'))
  assert.equal(nameOf({ name: '../../x.png', created_at: '2026-12-25T00:00:00Z' }), '261225_..·..·x.png')
})
test('보드 사진 자리와 이름: 협의자료 아래 · 현장 사진과 섞지 않음 · 빈칸이 다른 폴더도 같게 봄', () => {
  assert.deepEqual(boardPlaceOf({ title: '1차 / 회의' }), ['01.협의자료', '위클리 보드', '1차 · 회의'])
  assert.equal(boardNameOf({ path: 'b/3814cabf00.jpg', key: 'b/3814cabf00', created_at: '2026-12-20T04:34:48Z' }), '261220_보드 사진_3814cabf.jpg')
  assert.equal(folderKey('01. 협의자료'), folderKey('01.협의자료'.normalize('NFD')))
  assert.equal(rootOf('https://drive.google.com/drive/folders/abcdefghijkl?x=1'), 'abcdefghijkl'); assert.equal(rootOf(null), null)
})

test('회사 자료: 화면에서 올릴 때와 같은 자리 · 조각은 빈틈없이 이어짐', () => {
  assert.deepEqual(docPlaceOf({ company: '더위클리', kind: '자료', category: '기획서' }), ['더위클리', '자료', '기획서'])
  assert.deepEqual(docPlaceOf({ company: '공통', kind: '양식', category: null }), ['공통', '양식'])
  assert.deepEqual(chunksOf(10, 4), [{ from: 0, to: 3 }, { from: 4, to: 7 }, { from: 8, to: 9 }])
  assert.deepEqual(chunksOf(8, 4), [{ from: 0, to: 3 }, { from: 4, to: 7 }])
})

test('메일 첨부: 받은 자료 자리에 사본만 · 프로젝트마다 한 번 · 예전 파일로 적음', () => {
  assert.deepEqual(MAIL_PLACE, ['01.협의자료', '01.수신'])
  assert.notEqual(mailSrcOf({ id: 'f', project_id: 'a' }), mailSrcOf({ id: 'f', project_id: 'b' }))
  const fn = readFileSync(new URL('../supabase/functions/drive-auto-save/index.ts', import.meta.url), 'utf8')
  const part = fn.slice(fn.indexOf('for (const row of mails)'))
  assert.match(part, /\/copy\?fields=id/)
  assert.match(part, /first_seen_at: '2000-01-01T00:00:00Z'/)
  assert.ok(part.indexOf('uploaded(src)') < part.indexOf('/copy?') && part.indexOf("from('drive_index')") < part.indexOf("from('mail_file_drive')"))
  assert.doesNotMatch(fn, /method: '(DELETE|PATCH)'|trashed: true|removeParents/)
})
