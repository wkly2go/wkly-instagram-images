// 견적서 파일 → 현장 발주 리스트 줄 (엑셀 · PDF 읽기 도구는 올릴 때만 불러옴)
//  스캔 PDF · 사진(jpg · png)은 글자 인식으로 읽음 (2026-12-04 · lib/pdfOcr.ts)
import { asVendorRows, orderRowsFromLines, orderRowsFromSheets, type GridCell, type OrderRow } from './orderList'

export const ORDER_LIST_FILE = /\.(xlsx?|csv|pdf|jpe?g|png|webp)$/i

export async function orderRowsFromFile(file: File, vendor?: string | null, say?: (msg: string) => void): Promise<OrderRow[]> {
  if (!ORDER_LIST_FILE.test(file.name)) return []
  const data = await file.arrayBuffer()
  let rows: OrderRow[]
  if (/\.(jpe?g|png|webp)$/i.test(file.name)) rows = orderRowsFromLines(await (await import('./pdfOcr')).ocrLines(file, say), true)
  else if (/\.pdf$/i.test(file.name)) {
    // 글자가 든 PDF 는 그대로, 글자가 없거나(스캔) 품목 줄이 안 나오면 글자 인식으로 다시
    rows = await (await import('./pdfGrid')).pdfLines(data, file.name).then(l => orderRowsFromLines(l), e => {
      if (/비밀번호/.test(e instanceof Error ? e.message : '')) throw e
      return [] as OrderRow[]
    })
    if (!rows.length) rows = orderRowsFromLines(await (await import('./pdfOcr')).ocrLines(file, say), true)
  } else {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(data, { type: 'array', cellDates: false })
    rows = orderRowsFromSheets(wb.SheetNames.map(n => XLSX.utils.sheet_to_json<GridCell[]>(wb.Sheets[n], { header: 1, raw: true, defval: null })))
  }
  return vendor ? asVendorRows(rows, vendor) : rows
}

/** 올린 견적서를 표로 저장. 못 읽어도 올리기는 성공으로 두고, 화면에 보일 한 줄 안내를 돌려줌 */
export async function saveOrderList(
  api: { replaceOrderLines(projectId: string, docId: string, rows: OrderRow[]): Promise<void> },
  projectId: string, docId: string | null | void, file: File, vendor?: string | null, say?: (msg: string) => void,
): Promise<string> {
  if (!docId) return ''
  if (!ORDER_LIST_FILE.test(file.name)) return ' 발주 리스트는 엑셀 · PDF · 사진 견적서만 자동으로 만들어집니다.'
  try {
    let scanned = false
    const rows = await orderRowsFromFile(file, vendor, msg => ((scanned = true), say?.(msg)))
    if (!rows.length) return ' 품목 표를 찾지 못해 발주 리스트는 만들지 못했습니다 (표가 없거나 글자가 흐린 파일).'
    await api.replaceOrderLines(projectId, docId, rows)
    return ` 현장 발주 리스트에 ${rows.length}줄을 넣었습니다.${scanned ? ' 글자 인식으로 읽은 것이라 품명 · 금액을 원본과 확인해 주세요.' : ''}`
  } catch (e) {
    return ` 발주 리스트는 만들지 못했습니다 (${e instanceof Error ? e.message : '읽기 오류'}).`
  }
}
