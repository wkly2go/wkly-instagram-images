// 견적서 파일 → 발주 리스트 줄 (엑셀 · PDF 읽기 도구는 올릴 때만 불러옴)
//  스캔 PDF · 사진(jpg · png)은 글자 인식으로 읽음 (2026-12-04 · lib/pdfOcr.ts)
//  2026-12-04 대표 '견적서에 모든파일을 다 읽을 수 있게만들어' · '이미지파일도 읽어서 문서화시켜':
//   한글(hwp · hwpx) · 워드(docx) 표 · 글 파일 · 엑셀 계열(xlsm · xlsb · ods · tsv) · 압축(zip 안의 파일들) · 사진(gif · bmp · avif 포함)
import { asVendorRows, orderRowsFromLines, orderRowsFromSheets, orderRowsFromTable, ORDER_LIST_FILE, type GridCell, type OrderRow } from './orderList'

export { ORDER_LIST_FILE }

const IMAGE = /\.(jpe?g|png|webp|gif|bmp|avif|tiff?|heic|heif)$/i
const SHEET = /\.(xlsx?|xlsm|xlsb|ods|csv|tsv)$/i
/** 파일 → 표(시트)마다 줄 · 칸 (글자 인식 없이 글자가 든 파일만 · 발주 리스트와 견적 합계 lib/quoteTotal.ts 가 같이 씀 · 2026-12-31) */
export async function readTables(name: string, data: ArrayBuffer): Promise<GridCell[][][]> {
  if (/\.pdf$/i.test(name)) return [await (await import('./pdfGrid')).pdfLines(data, name)]
  if (/\.hwpx?$/i.test(name)) {
    const [X, ff, { hwpLines }] = await Promise.all([import('xlsx'), import('fflate'), import('../../supabase/functions/agent-chat/hwpCore.ts')])
    type Deps = Parameters<typeof hwpLines>[1]
    const got = hwpLines(new Uint8Array(data), { CFB: X.CFB as unknown as Deps['CFB'], inflateSync: ff.inflateSync, unzipSync: ff.unzipSync as Deps['unzipSync'] })
    if ('why' in got) throw new Error(got.why)
    return [got.lines]
  }
  if (/\.docx$/i.test(name)) {
    const [ff, { xmlTableLines }] = await Promise.all([import('fflate'), import('../../supabase/functions/agent-chat/hwpCore.ts')])
    const xml = ff.unzipSync(new Uint8Array(data), { filter: f => f.name === 'word/document.xml' })['word/document.xml']
    if (!xml) throw new Error('워드 본문을 찾지 못했습니다')
    return [xmlTableLines(new TextDecoder().decode(xml), 'w')]
  }
  if (/\.doc$/i.test(name)) throw new Error('예전 워드(.doc)는 표를 읽지 못합니다 — docx 나 PDF 로 저장해 올려 주세요')
  if (/\.txt$/i.test(name)) {
    const u = new Uint8Array(data)
    let text = new TextDecoder('utf-8').decode(u)
    if (text.includes('\ufffd')) text = new TextDecoder('euc-kr').decode(u)
    return [text.split(/\r?\n/).map(l => l.split(/\t|\s{2,}|\s*\|\s*/).map(c => c.trim()).filter(Boolean)).filter(l => l.length)]
  }
  if (SHEET.test(name)) {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(data, { type: 'array', cellDates: false })
    return wb.SheetNames.map(n => XLSX.utils.sheet_to_json<GridCell[]>(wb.Sheets[n], { header: 1, raw: true, defval: null }))
  }
  return []
}
async function rowsOf(name: string, data: ArrayBuffer, file: File | null, say?: (msg: string) => void, depth = 0): Promise<OrderRow[]> {
  const blob = () => file ?? new File([data], name)
  if (IMAGE.test(name)) {
    if (/\.(heic|heif|tiff?)$/i.test(name) && !(await createImageBitmap(blob()).then(b => (b.close(), true), () => false))) throw new Error('이 브라우저가 열 수 없는 사진 형식입니다 — JPG · PNG 로 바꿔 올려 주세요')
    return orderRowsFromLines(await (await import('./pdfOcr')).ocrLines(blob(), say), true)
  }
  if (/\.pdf$/i.test(name)) {
    // 글자가 든 PDF 는 그대로, 글자가 없거나(스캔) 품목 줄이 안 나오면 글자 인식으로 다시
    const rows = await readTables(name, data).then(t => orderRowsFromLines(t[0] as string[][]), e => {
      if (/비밀번호/.test(e instanceof Error ? e.message : '')) throw e
      return [] as OrderRow[]
    })
    return rows.length ? rows : orderRowsFromLines(await (await import('./pdfOcr')).ocrLines(blob(), say), true)
  }
  if (/\.(hwpx?|docx?|txt)$/i.test(name)) return orderRowsFromTable((await readTables(name, data))[0] as string[][])
  if (/\.zip$/i.test(name)) {
    if (depth) return []
    const ff = await import('fflate')
    const inside = ff.unzipSync(new Uint8Array(data), { filter: f => ORDER_LIST_FILE.test(f.name) && !/\.zip$/i.test(f.name) && !/(^|\/)(\.|__MACOSX)/.test(f.name) && f.originalSize < 40_000_000 })
    const out: OrderRow[] = []
    for (const n of Object.keys(inside).sort().slice(0, 20)) {
      const b = inside[n]
      out.push(...(await rowsOf(n, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, null, say, 1).catch(() => [])))
    }
    return out
  }
  if (SHEET.test(name)) return orderRowsFromSheets(await readTables(name, data))
  return []
}

export async function orderRowsFromFile(file: File, vendor?: string | null, say?: (msg: string) => void): Promise<OrderRow[]> {
  if (!ORDER_LIST_FILE.test(file.name)) return []
  const rows = await rowsOf(file.name, await file.arrayBuffer(), file, say)
  return vendor ? asVendorRows(rows, vendor) : rows
}

/** 올린 견적서를 표로 저장. 못 읽어도 올리기는 성공으로 두고, 화면에 보일 한 줄 안내를 돌려줌 */
export async function saveOrderList(
  api: { replaceOrderLines(projectId: string, docId: string, rows: OrderRow[]): Promise<void> },
  projectId: string, docId: string | null | void, file: File, vendor?: string | null, say?: (msg: string) => void,
): Promise<string> {
  if (!docId) return ''
  if (!ORDER_LIST_FILE.test(file.name)) return ' 발주 리스트는 엑셀 · PDF · 한글 · 워드 · 사진 · 압축 파일 견적서에서 자동으로 만들어집니다.'
  try {
    let scanned = false
    const rows = await orderRowsFromFile(file, vendor, msg => ((scanned = true), say?.(msg)))
    if (!rows.length) return ' 품목 표를 찾지 못해 발주 리스트는 만들지 못했습니다 (표가 없거나 글자가 흐린 파일).'
    await api.replaceOrderLines(projectId, docId, rows)
    return ` 발주 리스트에 ${rows.length}줄을 넣었습니다.${scanned ? ' 글자 인식으로 읽은 것이라 품명 · 금액을 원본과 확인해 주세요.' : ''}`
  } catch (e) {
    return ` 발주 리스트는 만들지 못했습니다 (${e instanceof Error ? e.message : '읽기 오류'}).`
  }
}
