// 화이트보드 슬라이드 → 워드(docx) · 엑셀(xlsx) 내보내기 (2026-12-11 대표 지시 '워드와 엑셀 ppt 와 한글 파일들을 열어서 수정하고 내보내기')
//  - 슬라이드마다 글 상자를 위 → 아래, 왼쪽 → 오른쪽 순으로 읽어 글만 내보냄(도형 · 사진 · 서식은 PPT · PDF 로)
//  - 워드: 슬라이드 첫 글 = 제목, 나머지 = 문단 · 슬라이드 사이 쪽 나눔 / 엑셀: 슬라이드마다 시트 · 'a | b | c' 줄은 칸으로
//  - 순수 규칙 (시험 tests/slide-export.test.ts) · 파일 묶기는 부르는 쪽이 fflate · xlsx 를 넘김
export interface ExEl { id: string; type?: string; x: number; y: number; width: number; height: number; frameId?: string | null; isDeleted?: boolean; text?: string; fontSize?: number }
export interface PageText { name: string; title: string; lines: string[] }

const PLACEHOLDERS = new Set(['제목을 입력하세요', '부제목을 입력하세요', '내용을 입력하세요', '· 내용을 입력하세요', '글을 입력하세요', '사진을 넣어 주세요'])

/** 줄 바꿈으로 접힌 글(이어지는 줄은 세 칸 들여씀)을 한 줄로 되돌림 */
export function unwrapLines(text: string): string[] {
  const out: string[] = []
  for (const raw of String(text ?? '').split('\n')) {
    if (/^ {3}\S/.test(raw) && out.length && out[out.length - 1]) out[out.length - 1] += ' ' + raw.trim()
    else out.push(raw.replace(/\s+$/, ''))
  }
  return out
}

/** 슬라이드마다 글을 읽는 순서대로 */
export function pageTexts(els: readonly ExEl[], frames: readonly { id: string; name?: string | null }[]): PageText[] {
  return frames.map((f, i) => {
    const texts = els.filter(e => e.type === 'text' && !e.isDeleted && e.frameId === f.id && e.text && !PLACEHOLDERS.has(e.text.trim()))
    const rowOf = (e: ExEl) => e.y + Math.min(e.height, (e.fontSize ?? 20) * 1.4) / 2
    const sorted = [...texts].sort((a, b) => (Math.abs(rowOf(a) - rowOf(b)) < 12 ? a.x - b.x : rowOf(a) - rowOf(b)))
    const lines = sorted.flatMap(e => unwrapLines(e.text!)).filter((l, k, arr) => l.trim() || (k > 0 && arr[k - 1].trim()))
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop()
    const name = (f.name ?? '').trim() || `슬라이드 ${i + 1}`
    return { name, title: lines[0]?.trim() || name, lines }
  })
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
const para = (text: string, style?: string, breakBefore = false) =>
  `<w:p>${style || breakBefore ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${breakBefore ? '<w:pageBreakBefore/>' : ''}</w:pPr>` : ''}${text ? `<w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r>` : ''}</w:p>`

/** 워드 파일 안의 조각들 (zip 으로 묶으면 .docx) */
export function docxParts(pages: readonly PageText[]): Record<string, string> {
  const body = pages.filter(p => p.lines.length).map((p, i) => [para(p.lines[0], 'Heading1', i > 0), ...p.lines.slice(1).map(l => para(l))].join('')).join('')
  const font = '<w:rFonts w:ascii="맑은 고딕" w:hAnsi="맑은 고딕" w:eastAsia="맑은 고딕"/>'
  return {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'word/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="320" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="200"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style></w:styles>`,
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body || para('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  }
}

const NUM = /^-?\d{1,3}(,\d{3})+(\.\d+)?$|^-?\d+(\.\d+)?$/
/** 한 줄 → 엑셀 칸들 ('a | b' 는 칸으로 · 글머리 '· ' 는 뗌 · 숫자는 숫자로) */
export function lineCells(line: string): (string | number)[] {
  return line.replace(/^\s*[·•]\s+/, '').split(/\s+\|\s+|\t/).map(c => {
    const t = c.trim()
    return NUM.test(t) && t.replace(/[-,.]/g, '').length <= 15 && !/^0\d/.test(t) ? Number(t.replace(/,/g, '')) : t
  })
}

/** 엑셀 시트들: 슬라이드마다 한 장 · '(계속)' 장은 앞 시트에 이어 붙임 · 시트 이름은 31자 · 겹치면 번호 */
export function sheetsOf(pages: readonly PageText[]): { name: string; rows: (string | number)[][] }[] {
  const out: { name: string; rows: (string | number)[][]; key: string }[] = []
  const used = new Set<string>()
  for (const p of pages) {
    if (!p.lines.length) continue
    const base = p.title.replace(/\s*\(계속\)\s*$/, '')
    const cont = base !== p.title && out.length && out[out.length - 1].key === base
    const rows = p.lines.slice(1).filter(l => l.trim()).map(lineCells)
    if (cont) { out[out.length - 1].rows.push(...rows); continue }
    let name = base.replace(/^■\s*/, '').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || `시트 ${out.length + 1}`
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${name.slice(0, 28)} ${n}`
    used.add(name.toLowerCase())
    out.push({ name, rows: rows.length ? rows : [[p.title]], key: base })
  }
  return out
}

// ── 한글(HWPX) — 빈 문서 틀(public/templates/blank.hwpx)의 본문만 바꿔 씀 (2026-12-11 '한글로도 내보내기')
const hp = (text: string, o: { title?: boolean; pageBreak?: boolean } = {}) =>
  `<hp:p id="0" paraPrIDRef="0" styleIDRef="0" pageBreak="${o.pageBreak ? 1 : 0}" columnBreak="0" merged="0"><hp:run charPrIDRef="${o.title ? 5 : 0}">${text ? `<hp:t>${esc(text)}</hp:t>` : '<hp:t/>'}</hp:run></hp:p>`

/** 틀의 section0.xml → 슬라이드 글을 넣은 본문. 첫 문단(쪽 설정이 든 문단)은 남기고 그 글 자리에 첫 제목을 넣음 */
export function hwpxSection(template: string, pages: readonly PageText[]): string {
  const used = pages.filter(p => p.lines.length)
  const end = template.lastIndexOf('</hs:sec>')
  const SLOT = '<hp:run charPrIDRef="0"><hp:t/></hp:run>'
  const slot = template.lastIndexOf(SLOT)
  if (end < 0 || slot < 0 || !used.length) return template
  const rest: string[] = []
  used.forEach((p, i) => {
    p.lines.forEach((l, k) => { if (i || k) rest.push(hp(l, { title: k === 0, pageBreak: k === 0 && i > 0 })) })
  })
  const first = `<hp:run charPrIDRef="5"><hp:t>${esc(used[0].lines[0])}</hp:t></hp:run>`
  // 줄 자리 정보(linesegarray)는 빈 글 기준이라 뺌 — 한글이 열 때 다시 계산
  const head = (template.slice(0, slot) + first + template.slice(slot + SLOT.length, end)).replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, '')
  return head + rest.join('') + '</hs:sec>'
}

/** 미리보기 글 (Preview/PrvText.txt) */
export const hwpxPreview = (pages: readonly PageText[]) => pages.flatMap(p => p.lines).join('\r\n').slice(0, 1000)
