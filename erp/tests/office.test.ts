import assert from 'node:assert/strict'
import test from 'node:test'
import { editedName, isEditOf, officeKind, officeLink } from '../src/lib/office.ts'
import { linesToDocx } from '../src/lib/hwpDocx.ts'

test('문서 종류: 확장자 먼저, 없으면 형식 · 구글 문서와 PDF 는 아님', () => {
  assert.equal(officeKind('견적.XLSX'), 'cell'); assert.equal(officeKind('a.hwpx'), 'hwp'); assert.equal(officeKind('a.ppt'), 'slide')
  assert.equal(officeKind('이름만', 'application/msword'), 'word')
  assert.equal(officeKind('a.pdf', 'application/pdf'), null); assert.equal(officeKind('시트', 'application/vnd.google-apps.spreadsheet'), null)
})
test('원본 이름은 그대로 두고 _수정 새 이름 · 예전 형식은 요즘 형식으로', () => {
  assert.equal(editedName('견적.xls', 'cell', []), '견적_수정.xlsx')
  assert.equal(editedName('견적_수정.xlsx', 'cell', ['견적_수정.xlsx', '견적_수정2.xlsx']), '견적_수정3.xlsx')
  assert.equal(editedName('공문.hwp', 'hwp', []), '공문_수정.docx')
  assert.equal(editedName('정산.xlsm', 'cell', [], '정산.xlsm'), '정산_수정.xlsm'); assert.equal(officeKind('계약.docx', 'application/vnd.google-apps.document'), null)
  assert.ok(isEditOf('견적_수정2.xlsx', '견적.xlsx')); assert.ok(!isEditOf('견적_수정안.xlsx', '견적.xlsx')); assert.ok(!isEditOf('견적.xlsx', '견적.xlsx'))
})
test('편집 창에서 열 주소: 드라이브 파일과 올린 엑셀만 · 구글이 만든 문서 · 폴더 · 내려받기는 아님', () => {
  const id = 'A'.repeat(20)
  assert.equal(officeLink(`https://drive.google.com/file/d/${id}/view`)?.driveId, id)
  assert.equal(officeLink(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=drivesdk&rtpof=true&sd=true`)?.driveId, id)

  assert.equal(officeLink(`https://docs.google.com/spreadsheets/d/${id}/edit`), null)
  assert.equal(officeLink(`https://drive.google.com/drive/folders/${id}`), null)
  assert.equal(officeLink(`https://drive.google.com/uc?export=download&id=${id}`), null)
  assert.equal(officeLink('https://evil.example/storage/v1/object/a.xlsx'), null)
  assert.ok(officeLink('https://x.supabase.co/storage/v1/object/sign/b/a.xlsx?token=t')); assert.equal(officeLink('https://x.supabase.co/storage/v1/object/sign/b/a.png?token=t'), null)
})
test('한글 → 워드: 표는 칸 수를 맞추고 글은 XML 로 안전하게', () => {
  const x = linesToDocx([['제목 <1> & 2'], ['품목', '수량', '금액'], ['합계', '100'], ['끝']])['word/document.xml']
  assert.match(x, /제목 &lt;1&gt; &amp; 2/)
  assert.equal(x.match(/<w:tbl>/g)?.length, 1); assert.equal(x.match(/<w:tr>/g)?.length, 2); assert.match(x, /<w:gridSpan w:val="2"\/>/)
})
