import assert from 'node:assert/strict'
import test from 'node:test'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import * as XLSX from 'xlsx'
import { editedName, isEditOf, officeKind, officeLink } from '../src/lib/office.ts'
import { asNumber, fitOffice, readText } from '../src/lib/officeFit.ts'
import { linesToDocx } from '../src/lib/hwpDocx.ts'

test('문서 종류: 확장자 먼저, 없으면 형식 · 구글 문서와 PDF 는 아님', () => {
  assert.equal(officeKind('견적.XLSX'), 'cell'); assert.equal(officeKind('a.hwpx'), 'hwp'); assert.equal(officeKind('a.ppt'), 'slide')
  assert.equal(officeKind('이름만', 'application/msword'), 'word'); assert.equal(officeKind('내역.csv', 'text/csv'), 'cell')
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

const X = ((XLSX as { default?: typeof XLSX }).default ?? XLSX)
const cells = async (f: File) => { const wb = X.read(new Uint8Array(await f.arrayBuffer()), { type: 'array' }); return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true }) as unknown[][] }
const pack = (type: string, more: Record<string, string> = {}) => new Blob([zipSync(Object.fromEntries(Object.entries({ '[Content_Types].xml': `<Types><Override PartName="/x" ContentType="${type}"/><Override PartName="/xl/vbaProject.bin" ContentType="application/vnd.ms-office.vbaProject"/></Types>`, ...more }).map(([k, v]) => [k, strToU8(v)]))) as BlobPart])
test('매크로 엑셀 · 슬라이드 쇼는 보통 형식으로 바꾸고 매크로를 뺀다', async () => {
  const a = await fitOffice(pack('application/vnd.ms-excel.sheet.macroEnabled.main+xml', { 'xl/vbaProject.bin': 'm', 'xl/_rels/workbook.xml.rels': '<R><Relationship Id="r1" Target="vbaProject.bin"/><Relationship Id="r2" Target="styles.xml"/></R>' }), '정산.xlsm', 'cell')
  assert.equal(a.file.name, '정산.xlsx'); assert.match(a.note ?? '', /매크로/)
  const z = unzipSync(new Uint8Array(await a.file.arrayBuffer()))
  assert.ok(!z['xl/vbaProject.bin']); assert.ok(!/vba/i.test(strFromU8(z['[Content_Types].xml']))); assert.equal(strFromU8(z['xl/_rels/workbook.xml.rels']), '<R><Relationship Id="r2" Target="styles.xml"/></R>')
  const b = await fitOffice(pack('application/vnd.openxmlformats-officedocument.presentationml.slideshow.main+xml'), '제안.ppsx', 'slide')
  assert.equal(b.file.name, '제안.pptx'); assert.equal(b.note, undefined)
})
test('이름과 속이 다르면 속을 따르고, 손상 · 암호 · 빈 파일은 까닭을 알린다', async () => {
  assert.equal((await fitOffice(pack('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml'), '내역.xls', 'cell')).file.name, '내역.xlsx')
  await assert.rejects(fitOffice(new Blob([new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3])]), 'a.xlsx', 'cell'), /손상/)
  await assert.rejects(fitOffice(new Blob(['그냥 글자']), 'a.docx', 'word'), /손상/)
  await assert.rejects(fitOffice(new Blob([]), 'a.docx', 'word'), /빈 파일/)
  const lock = new Uint8Array(2048); lock.set([0xd0, 0xcf]); [...'EncryptedPackage'].forEach((c, i) => { lock[1152 + i * 2] = c.charCodeAt(0) })
  await assert.rejects(fitOffice(new Blob([lock]), 'a.xlsx', 'cell'), /암호/)
})
test('은행 xls(속은 웹 문서)와 CSV 는 엑셀로 · 전화번호와 계좌번호는 글 그대로', async () => {
  const web = await fitOffice(new Blob(['<html><meta charset="utf-8"><table><tr><td>거래일</td><td>금액</td><td>계좌</td></tr><tr><td>가</td><td>1,234,500</td><td>0123456789</td></tr></table></html>']), '거래내역.xls', 'cell')
  assert.equal(web.file.name, '거래내역.xlsx'); assert.deepEqual(await cells(web.file), [['거래일', '금액', '계좌'], ['가', 1234500, '0123456789']])
  const cp949 = new Uint8Array([0xb0, 0xa1, 0x2c, 0x30, 0x31, 0x30, 0x0a, 0x37, 0x2c, 0x38]) // 가,010 / 7,8
  assert.equal(readText(cp949), '가,010\n7,8'); assert.deepEqual(await cells((await fitOffice(new Blob([cp949]), 'a.csv', 'cell')).file), [['가', '010'], [7, 8]])
  assert.equal(asNumber('12345678901234567'), null); assert.equal(asNumber('1,23'), null); assert.equal(asNumber('-1,234.5'), -1234.5); assert.equal(asNumber('2026-12-26'), null)
})
