// 노트 → 워드(docx) · 마크다운(md) 파일 (2026-12-26 위클리 보드 완성도). 누를 때만 불러옴. 글 규칙은 순수 함수(시험 tests/note-export.test.ts)
import { inlineText, type NoteBlock } from './noteDoc.ts'
import { docxParts } from './slideExport.ts'

const cellsOf = (content: unknown): string[][] => {
  const rows = (content as { rows?: { cells?: unknown[] }[] } | null)?.rows
  return Array.isArray(rows) ? rows.map(r => (r.cells ?? []).map(c => inlineText(c).replace(/\s*\n\s*/g, ' ').trim())) : []
}

/** 링크까지 살린 한 줄 */
function mdInline(content: unknown): string {
  if (!Array.isArray(content)) return inlineText(content)
  return content.map(c => {
    const v = c as { type?: string; href?: string; text?: string; styles?: Record<string, unknown>; content?: unknown }
    if (v?.type === 'link') return `[${inlineText(v.content)}](${v.href ?? ''})`
    const t = inlineText([c]), core = t.trim()
    if (!core || !v?.styles) return t
    const mark = v.styles.code ? '`' : v.styles.bold ? '**' : v.styles.italic ? '*' : v.styles.strike ? '~~' : ''
    return mark ? t.replace(core, () => mark + core + mark) : t
  }).join('')
}

export function noteMarkdown(title: string, doc: readonly NoteBlock[]): string {
  const out: string[] = [`# ${title.trim() || '노트'}`, '']
  const walk = (list: readonly NoteBlock[], depth: number) => {
    let n = 0
    const pad = '  '.repeat(depth)
    for (const x of list) {
      n = x.type === 'numberedListItem' ? n + 1 : 0
      const t = mdInline(x.content), item = /ListItem$/.test(x.type)
      if (!item && out[out.length - 1] !== '') out.push('')
      if (x.type === 'table') {
        const rows = cellsOf(x.content).map(r => `| ${r.map(c => c.replace(/\|/g, '\\|')).join(' | ')} |`)
        if (rows.length) out.push(rows[0], `|${' --- |'.repeat(cellsOf(x.content)[0].length)}`, ...rows.slice(1))
      } else if (x.type === 'heading') out.push(`${'#'.repeat(Math.min(6, Number(x.props?.level ?? 2) + 1))} ${t}`)
      else if (x.type === 'checkListItem') out.push(`${pad}- [${x.props?.checked ? 'x' : ' '}] ${t}`)
      else if (x.type === 'numberedListItem') out.push(`${pad}${n}. ${t}`)
      else if (item) out.push(`${pad}- ${t}`)
      else if (x.type === 'quote' || x.type === 'callout') out.push(`> ${t.replace(/\n/g, '\n> ')}`)
      else if (x.type === 'codeBlock') out.push('```', inlineText(x.content), '```')
      else if (x.type === 'divider') out.push('---')
      else out.push(pad + t)
      if (x.children?.length) walk(x.children, depth + 1)
    }
  }
  walk(doc, 0)
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`
}

/** 워드에 넣을 줄: 첫 줄은 제목 */
export function noteLines(title: string, doc: readonly NoteBlock[]): string[] {
  const out: string[] = [title.trim() || '노트']
  const walk = (list: readonly NoteBlock[], depth: number) => {
    let n = 0
    const pad = '    '.repeat(depth)
    for (const x of list) {
      n = x.type === 'numberedListItem' ? n + 1 : 0
      const t = inlineText(x.content)
      if (x.type === 'table') out.push(...cellsOf(x.content).map(r => r.join(' | ')))
      else if (x.type === 'heading') out.push('', t)
      else if (x.type === 'checkListItem') out.push(`${pad}${x.props?.checked ? '☑' : '☐'} ${t}`)
      else if (x.type === 'numberedListItem') out.push(`${pad}${n}. ${t}`)
      else if (/ListItem$/.test(x.type)) out.push(`${pad}· ${t}`)
      else if (x.type === 'divider') out.push('────────')
      else out.push(...t.split('\n').map(l => pad + l))
      if (x.children?.length) walk(x.children, depth + 1)
    }
  }
  walk(doc, 0)
  while (out.length > 1 && !out[out.length - 1].trim()) out.pop()
  return out
}

export async function noteFile(kind: 'docx' | 'md', title: string, doc: readonly NoteBlock[]): Promise<File> {
  const name = `${title.replace(/[\\/:*?"<>|]/g, ' ').trim() || '노트'}.${kind}`
  if (kind === 'md') return new File([noteMarkdown(title, doc)], name, { type: 'text/markdown;charset=utf-8' })
  const { strToU8, zipSync } = await import('fflate')
  const lines = noteLines(title, doc)
  const parts = docxParts([{ name: title, title: lines[0], lines }])
  const zip = zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)])))
  return new File([zip as BlobPart], name, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
}
