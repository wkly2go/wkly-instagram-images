// 견적서 파일 → 현장 발주 리스트 줄 (엑셀 · PDF 읽기 도구는 올릴 때만 불러옴)
import { asVendorRows, orderRowsFromLines, orderRowsFromSheets, type GridCell, type OrderRow } from './orderList'

export const ORDER_LIST_FILE = /\.(xlsx?|csv|pdf)$/i

export async function orderRowsFromFile(file: File, vendor?: string | null): Promise<OrderRow[]> {
  if (!ORDER_LIST_FILE.test(file.name)) return []
  const data = await file.arrayBuffer()
  let rows: OrderRow[]
  if (/\.pdf$/i.test(file.name)) rows = orderRowsFromLines(await (await import('./pdfGrid')).pdfLines(data, file.name))
  else {
    const XLSX = await import('xlsx')
    const wb = XLSX.read(data, { type: 'array', cellDates: false })
    rows = orderRowsFromSheets(wb.SheetNames.map(n => XLSX.utils.sheet_to_json<GridCell[]>(wb.Sheets[n], { header: 1, raw: true, defval: null })))
  }
  return vendor ? asVendorRows(rows, vendor) : rows
}

/** 올린 견적서를 표로 저장. 못 읽어도 올리기는 성공으로 두고, 화면에 보일 한 줄 안내를 돌려줌 */
export async function saveOrderList(
  api: { replaceOrderLines(projectId: string, docId: string, rows: OrderRow[]): Promise<void> },
  projectId: string, docId: string | null | void, file: File, vendor?: string | null,
): Promise<string> {
  if (!docId) return ''
  if (!ORDER_LIST_FILE.test(file.name)) return ' 발주 리스트는 엑셀 · PDF 견적서만 자동으로 만들어집니다.'
  try {
    const rows = await orderRowsFromFile(file, vendor)
    if (!rows.length) return ' 품목 표를 찾지 못해 발주 리스트는 만들지 못했습니다 (스캔 PDF · 표 없는 파일).'
    await api.replaceOrderLines(projectId, docId, rows)
    return ` 현장 발주 리스트에 ${rows.length}줄을 넣었습니다.`
  } catch (e) {
    return ` 발주 리스트는 만들지 못했습니다 (${e instanceof Error ? e.message : '읽기 오류'}).`
  }
}
