// 글자 인식(OCR) 결과 → 줄마다 칸 (2026-12-04 대표 '스캔 pdf 도 읽게 만들어')
//  - 낱말 위치로 같은 높이는 한 줄, 글자 높이만큼 벌어지면 다른 칸 (글자 PDF 의 pdfLines 와 같은 규칙)
//  - 숫자는 인식이 자주 흔들림: '1.210.000' · '1,210, 000' · '1,210,000원' → '1,210,000'
export interface OcrWord { text: string; x0: number; y0: number; x1: number; y1: number }

/** 숫자로만 된 칸의 천 단위 구분 바로잡기. 숫자 칸이 아니면 그대로 */
export function fixOcrNumber(cell: string): string {
  // 칸 선 자국이 숫자에 붙은 것: '1]' · '|16' → 숫자만
  const bare = cell.trim().replace(/^[[\](){}|!]+|[[\](){}|!]+$/g, '')
  if (bare !== cell.trim() && /^\d[\d.,]*$/.test(bare)) return fixOcrNumber(bare)
  const s = cell.replace(/\s+/g, '').replace(/[oO]/g, '0').replace(/[lI|]/g, '1')
  if (!/\d/.test(cell) || !/^[₩\\]?-?\d{1,3}([.,]\d{3})+(원)?$/.test(s)) return cell
  return s.replace(/[₩\\원]/g, '').replace(/\./g, ',')
}

const UNIT = /^(m|m2|m3|ea|kg|g|l|ml|mm|cm|km|t|set|box|式)$/i

export function wordsToLines(words: OcrWord[]): string[][] {
  // 표 테두리가 글자로 읽힌 것('|' · '_' · '—')은 버림
  const items = words.map(w => ({ ...w, text: w.text.replace(/[|｜¦_]+/g, ' ').trim() })).filter(w => w.text && !/^[-—–=.·:;'"`~]+$/.test(w.text))
  items.sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2 || a.x0 - b.x0)
  const rows: (typeof items)[] = []
  for (const w of items) {
    const row = rows[rows.length - 1]
    const mid = (w.y0 + w.y1) / 2
    const ref = row?.[0]
    if (ref && Math.abs((ref.y0 + ref.y1) / 2 - mid) <= Math.max(3, Math.min(ref.y1 - ref.y0, w.y1 - w.y0) * 0.6)) row.push(w)
    else rows.push([w])
  }
  return rows.map(row => {
    row.sort((a, b) => a.x0 - b.x0)
    const cells: string[] = []
    let end = -Infinity
    for (const w of row) {
      const h = Math.max(6, w.y1 - w.y0)
      const last = cells[cells.length - 1]
      if (!cells.length || w.x0 - end > h * 0.9) cells.push(w.text)
      // 한글은 글자마다 따로 읽혀 '크 랙 월'처럼 벌어짐 → 바짝 붙은 한글끼리는 붙여 씀
      else if (w.x0 - end < h * 0.2 && /[가-힣]$/.test(last) && /^[가-힣]/.test(w.text)) cells[cells.length - 1] += w.text
      else cells[cells.length - 1] += ' ' + w.text
      end = Math.max(end, w.x1)
    }
    const fixed = cells.map(fixOcrNumber).filter(Boolean)
    // 지운 선 자국이 글자로 읽힌 칸(기호 · 낱자 · 뜻 없는 소문자 한두 자)은 버림. 단위(m · ea · kg …)는 남김
    const junk = (c: string) => /^[^0-9A-Za-z가-힣㎡㎥]+$/.test(c) || (/^[a-z]{1,2}$/.test(c) && !UNIT.test(c)) || /^[ㄱ-ㅎㅏ-ㅣ]+$/.test(c)
    return fixed.some(c => /[가-힣]{2}/.test(c)) ? fixed.filter(c => !junk(c)) : fixed
  }).filter(r => r.length)
}
