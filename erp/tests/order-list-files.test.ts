import { test } from 'node:test'
import assert from 'node:assert/strict'
import XLSX from 'xlsx'
import { inflateSync, unzipSync, zipSync, strToU8 } from 'fflate'
import { hwpLines, hwpSectionLines, xmlTableLines } from '../supabase/functions/agent-chat/hwpCore.ts'
import { orderRowsFromTable, ORDER_LIST_FILE } from '../src/lib/orderList.ts'

const u16 = (s: string) => { const b = new Uint8Array(s.length * 2); for (let i = 0; i < s.length; i++) { b[i * 2] = s.charCodeAt(i) & 255; b[i * 2 + 1] = s.charCodeAt(i) >> 8 } return b }
const rec = (tag: number, level: number, body: Uint8Array) => { const h = new Uint8Array(4 + body.length); new DataView(h.buffer).setUint32(0, tag | (level << 10) | (body.length << 20), true); h.set(body, 4); return h }
const cat = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of p) { o.set(x, at); at += x.length } return o }
const cell = (r: number, c: number, t: string) => { const lh = new Uint8Array(16); const v = new DataView(lh.buffer); v.setUint16(8, c, true); v.setUint16(10, r, true); return cat(rec(72, 2, lh), rec(66, 2, new Uint8Array(4)), rec(67, 3, u16(t))) }

const QUOTE = [['품명', '규격', '단위', '수량', '단가', '금액', '비고'], ['가벽 제작', 'W4,840 × H2,440', '식', '1', '3,382,000', '3,382,000', '도장 포함'], ['포디움', '600×600', '개', '3', '406,000', '1,218,000', ''], ['합계', '', '', '', '', '4,600,000', '']]

test('한글(hwp) 표를 행 · 칸으로 읽어 품목 줄을 만든다', () => {
  const section = cat(
    rec(66, 0, new Uint8Array(4)), rec(67, 1, u16('견 적 서')),
    rec(66, 0, new Uint8Array(4)), rec(71, 1, new Uint8Array(8)), rec(77, 2, new Uint8Array(8)),
    ...QUOTE.flatMap((row, r) => row.map((t, c) => cell(r, c, t))),
    rec(66, 0, new Uint8Array(4)), rec(67, 1, u16('감사합니다')),
  )
  const lines = hwpSectionLines(section)
  assert.deepEqual(lines[0], ['견 적 서'])
  assert.deepEqual(lines[2].slice(0, 3), ['가벽 제작', 'W4,840 × H2,440', '식'])
  assert.deepEqual(lines.at(-1), ['감사합니다'])
  const rows = orderRowsFromTable(lines)
  assert.equal(rows.length, 2)
  assert.deepEqual([rows[1].item, rows[1].unit, rows[1].qty, rows[1].est_price, rows[1].est_amount], ['포디움', '개', 3, 406000, 1218000])

  const head = new Uint8Array(256); head.set(strToU8('HWP Document File'))
  const cfb = XLSX.CFB.utils.cfb_new()
  XLSX.CFB.utils.cfb_add(cfb, '/FileHeader', head)
  XLSX.CFB.utils.cfb_add(cfb, '/BodyText/Section0', section)
  const got = hwpLines(new Uint8Array(XLSX.CFB.write(cfb, { type: 'buffer' }) as ArrayLike<number>), { CFB: XLSX.CFB as never, inflateSync, unzipSync: unzipSync as never })
  assert.ok('lines' in got && orderRowsFromTable(got.lines).length === 2)
})

test('워드(docx) · 한글(hwpx) 표도 같은 줄로 읽는다', () => {
  const docx = `<w:body><w:p><w:r><w:t>견적서</w:t></w:r></w:p><w:tbl>${QUOTE.map(r => `<w:tr w:rsidR="1"><w:trPr/>${r.map(c => `<w:tc><w:p><w:r><w:t>${c.replace('×', '&amp;')}</w:t></w:r></w:p></w:tc>`).join('')}</w:tr>`).join('')}</w:tbl></w:body>`
  const a = orderRowsFromTable(xmlTableLines(docx, 'w'))
  assert.equal(a.length, 2)
  assert.equal(a[0].spec, 'W4,840 & H2,440')
  const hwpx = `<hp:p><hp:run><hp:tbl>${QUOTE.map(r => `<hp:tr>${r.map(c => `<hp:tc name=""><hp:subList><hp:p><hp:run><hp:t>${c}</hp:t></hp:run></hp:p></hp:subList></hp:tc>`).join('')}</hp:tr>`).join('')}</hp:tbl></hp:run></hp:p>`
  const zip = zipSync({ 'Contents/section0.xml': strToU8(hwpx) })
  const got = hwpLines(zip, { CFB: XLSX.CFB as never, inflateSync, unzipSync: unzipSync as never })
  assert.ok('lines' in got)
  const b = orderRowsFromTable((got as { lines: string[][] }).lines)
  assert.deepEqual(b.map(r => r.est_amount), [3382000, 1218000])
})

test('머리 줄 없는 표는 곱이 맞는 줄로 읽고, 받는 파일 형식이 넓다', () => {
  assert.equal(orderRowsFromTable([['조명 설치', 'EA', '4', '50,000', '200,000']]).length, 1)
  for (const n of ['a.hwp', 'a.HWPX', 'a.docx', 'a.zip', 'a.txt', 'a.xlsm', 'a.gif', 'a.heic', 'a.pdf']) assert.ok(ORDER_LIST_FILE.test(n), n)
  assert.ok(!ORDER_LIST_FILE.test('a.mp4'))
})
