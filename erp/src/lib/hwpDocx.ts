// 한글(hwp · hwpx) → 워드(docx): 글과 표만 옮긴다. 글씨 모양 · 그림 · 쪽 모양은 옮기지 못한다 (문서 편집 창이 그렇게 알린다)
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
const para = (t: string) => `<w:p><w:r><w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`
const WIDE = 9638 // 본문 폭 (A4 · 좌우 2cm · 1/20 pt)

/** 줄마다 칸 → 워드 문서 조각. 칸이 둘 이상인 줄이 이어지면 표 하나로 */
export function linesToDocx(lines: string[][]): Record<string, string> {
  const out: string[] = []
  for (let i = 0; i < lines.length;) {
    if (lines[i].length < 2) { out.push(para(lines[i][0] ?? '')); i++; continue }
    const rows: string[][] = []
    while (i < lines.length && lines[i].length > 1) rows.push(lines[i++])
    const n = Math.max(...rows.map(r => r.length)), w = Math.floor(WIDE / n)
    const line = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(k => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="8C8C8C"/>`).join('')
    out.push(`<w:tbl><w:tblPr><w:tblW w:w="${w * n}" w:type="dxa"/><w:tblBorders>${line}</w:tblBorders></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${w}"/>`.repeat(n)}</w:tblGrid>${rows.map(r =>
      `<w:tr>${r.map((c, k) => { const span = k === r.length - 1 ? n - r.length + 1 : 1; return `<w:tc><w:tcPr><w:tcW w:w="${w * span}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}</w:tcPr>${para(c)}</w:tc>` }).join('')}</w:tr>`).join('')}</w:tbl>`, para(''))
  }
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', O = 'http://schemas.openxmlformats.org'
  return {
    '[Content_Types].xml': `${X}<Types xmlns="${O}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    '_rels/.rels': `${X}<Relationships xmlns="${O}/package/2006/relationships"><Relationship Id="r1" Type="${O}/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${X}<Relationships xmlns="${O}/package/2006/relationships"><Relationship Id="r1" Type="${O}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'word/styles.xml': `${X}<w:styles xmlns:w="${O}/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="맑은 고딕" w:hAnsi="맑은 고딕" w:eastAsia="맑은 고딕"/><w:sz w:val="20"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>`,
    'word/document.xml': `${X}<w:document xmlns:w="${O}/wordprocessingml/2006/main"><w:body>${out.join('') || para('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  }
}

/** 한글 파일을 워드 파일로. 못 읽으면 이유를 담아 던진다 */
export async function hwpToDocx(file: Blob, name: string): Promise<File> {
  const [X, ff, { hwpLines }] = await Promise.all([import('xlsx'), import('fflate'), import('../../supabase/functions/agent-chat/hwpCore.ts')])
  type Deps = Parameters<typeof hwpLines>[1]
  const CFB = ((X as { CFB?: unknown }).CFB ?? (X as { default?: { CFB?: unknown } }).default?.CFB) as Deps['CFB']
  const got = hwpLines(new Uint8Array(await file.arrayBuffer()), { CFB, inflateSync: ff.inflateSync, unzipSync: ff.unzipSync as Deps['unzipSync'] })
  if ('why' in got) throw new Error(got.why)
  const zip = ff.zipSync(Object.fromEntries(Object.entries(linesToDocx(got.lines)).map(([k, v]) => [k, ff.strToU8(v)])))
  return new File([zip as BlobPart], name.replace(/\.hwpx?$/i, '') + '.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
}
