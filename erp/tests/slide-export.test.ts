import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8, unzipSync, strFromU8 } from 'fflate'
import * as X from 'xlsx'
import { docxParts, lineCells, pageTexts, sheetsOf, unwrapLines, type ExEl } from '../src/lib/slideExport.ts'
import { docxXmlText } from '../src/lib/slideFiles.ts'
import { documentToSlides, layoutSlide } from '../src/lib/slideMaker.ts'
import { driveFetchPlan, giveBoardFiles, takeBoardFiles } from '../src/lib/boardHandoff.ts'

const t = (id: string, x: number, y: number, text: string, frameId = 'F', more: Partial<ExEl> = {}): ExEl => ({ id, type: 'text', x, y, width: 300, height: 40, frameId, text, fontSize: 30, ...more })

test('글 읽는 순서: 위 → 아래 · 같은 줄은 왼쪽 → 오른쪽 · 자리 글 · 지운 글 · 다른 슬라이드 제외', () => {
  const els = [t('b', 100, 300, '· 둘째'), t('r', 900, 200, '오른쪽'), t('l', 100, 204, '왼쪽'), t('h', 100, 50, '제목'), t('p', 100, 400, '제목을 입력하세요'), t('d', 100, 500, '지움', 'F', { isDeleted: true }), t('o', 0, 0, '다른 장', 'G')]
  const [p, g] = pageTexts(els, [{ id: 'F', name: '슬라이드 1' }, { id: 'G' }])
  assert.deepEqual(p.lines, ['제목', '왼쪽', '오른쪽', '· 둘째'])
  assert.equal(p.title, '제목')
  assert.equal(g.name, '슬라이드 2')
})

test('접힌 줄은 한 줄로 되돌림', () => {
  assert.deepEqual(unwrapLines('· 긴 글이\n   이어집니다\n· 다음'), ['· 긴 글이 이어집니다', '· 다음'])
})

test('워드: 만든 파일을 다시 읽으면 같은 글 · 슬라이드 사이 쪽 나눔', () => {
  const parts = docxParts([{ name: 's1', title: '회의 <1>', lines: ['회의 <1>', '· 안건 & 결정'] }, { name: 's2', title: '둘째', lines: ['둘째', '본문'] }])
  const zip = zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)])))
  const doc = strFromU8(unzipSync(zip)['word/document.xml'])
  assert.equal(docxXmlText(doc), '회의 <1>\n· 안건 & 결정\n둘째\n본문')
  assert.equal(doc.match(/pageBreakBefore/g)?.length, 1)
  assert.ok(doc.includes('<w:pStyle w:val="Heading1"/>'))
})

test('엑셀: 줄 → 칸 · 숫자 · (계속) 장은 이어 붙임 · 시트 이름 정리', () => {
  assert.deepEqual(lineCells('· 목재 | 3 | 1,200,000'), ['목재', 3, 1200000])
  assert.deepEqual(lineCells('010-1234 | 0012'), ['010-1234', '0012'])
  const sheets = sheetsOf([
    { name: 'a', title: '견적: 1차/2차', lines: ['견적: 1차/2차', '품목 | 수량', '목재 | 3'] },
    { name: 'b', title: '견적: 1차/2차 (계속)', lines: ['견적: 1차/2차 (계속)', '철물 | 5'] },
    { name: 'c', title: '견적  1차 2차', lines: ['견적  1차 2차'] },
  ])
  assert.equal(sheets.length, 2)
  assert.equal(sheets[0].name, '견적  1차 2차')
  assert.deepEqual(sheets[0].rows, [['품목', '수량'], ['목재', 3], ['철물', 5]])
  assert.notEqual(sheets[1].name.toLowerCase(), sheets[0].name.toLowerCase())
  const wb = X.utils.book_new()
  for (const s of sheets) X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(s.rows), s.name)
  const back = X.read(X.write(wb, { type: 'array', bookType: 'xlsx' }), { type: 'array' })
  assert.equal(back.Sheets[back.SheetNames[0]].B3.v, 5)
})

test('엑셀 → 슬라이드 → 엑셀: 표가 그대로 돌아옴', () => {
  const specs = documentToSlides('견적', '품목 | 수량 | 금액\n목재 | 3 | 1,200,000')
  const els: ExEl[] = []; const frames: { id: string }[] = []
  specs.forEach((s, i) => { for (const e of layoutSlide(s, { x: 0, y: 0, w: 1920, h: 1080 }, `슬라이드 ${i + 1}`, `f${i}`)) { if (e.kind === 'frame') frames.push({ id: e.id }); else if (e.kind === 'text') els.push({ id: e.id, type: 'text', x: e.x, y: e.y, width: e.w, height: e.h, frameId: e.frame, text: e.text, fontSize: e.fontSize }) } })
  const sheets = sheetsOf(pageTexts(els, frames))
  assert.deepEqual(sheets.at(-1)!.rows, [['품목', '수량', '금액'], ['목재', 3, 1200000]])
})

test('드라이브에서 받기: 구글 문서 · 시트 · 슬라이드는 워드 · 엑셀 · PPT 로 · 맡긴 파일은 한 번만', () => {
  assert.ok(driveFetchPlan('a b', 'application/vnd.google-apps.spreadsheet', '표').url.includes('/export?mimeType='))
  assert.equal(driveFetchPlan('x', 'application/vnd.google-apps.document', '글').name, '글.docx')
  assert.equal(driveFetchPlan('x', 'application/pdf', 'a.pdf').url, 'https://www.googleapis.com/drive/v3/files/x?alt=media&supportsAllDrives=true')
  giveBoardFiles('b1', [{ name: 'a' } as File])
  assert.equal(takeBoardFiles('b1').length, 1)
  assert.equal(takeBoardFiles('b1').length, 0)
})

test('한글(hwpx): 틀의 본문만 바꾼 파일을 다시 읽으면 같은 글 · 쪽 설정 유지 · mimetype 맨 앞 무압축', async () => {
  const { readFileSync } = await import('node:fs')
  const { hwpxSection, hwpxPreview } = await import('../src/lib/slideExport.ts')
  const { hwpxLines } = await import('./helpers/hwpxRead.ts')
  const pages = [{ name: 's', title: '회의록 · 하이브', lines: ['회의록 · 하이브', '· 포토월 위치 확정', '· 견적 & <재검토>'] }, { name: 's2', title: '둘째 장', lines: ['둘째 장', '본문 한 줄'] }]
  const parts = unzipSync(new Uint8Array(readFileSync(new URL('../public/templates/blank.hwpx', import.meta.url))))
  const sec = hwpxSection(strFromU8(parts['Contents/section0.xml']), pages)
  assert.ok(sec.includes('<hp:secPr') && sec.includes('<hp:pagePr'), '쪽 설정 유지')
  assert.equal(sec.match(/pageBreak="1"/g)?.length, 1)
  assert.ok(!sec.includes('linesegarray'))
  assert.deepEqual(hwpxLines(sec), ['회의록 · 하이브', '· 포토월 위치 확정', '· 견적 & <재검토>', '둘째 장', '본문 한 줄'])
  parts['Contents/section0.xml'] = strToU8(sec)
  parts['Preview/PrvText.txt'] = strToU8(hwpxPreview(pages))
  const { mimetype, ...others } = parts
  const zip = zipSync({ mimetype: [mimetype, { level: 0 }], ...others })
  assert.equal(strFromU8(zip.slice(30, 38)), 'mimetype')
  assert.equal(zip[8] | (zip[9] << 8), 0, '무압축')
  assert.equal(strFromU8(unzipSync(zip).mimetype), 'application/hwp+zip')
  assert.equal(hwpxSection('<x/>', pages), '<x/>', '틀이 다르면 그대로')
})
