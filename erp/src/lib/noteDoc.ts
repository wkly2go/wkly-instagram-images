// 화이트보드 노트의 글 규칙 (2026-12-26 대표 '화이트보드에 노션의 기능을 담아 회의록 작성이나 아이디어 노트에')
//  자동으로 이어지는 것: 회의 녹음을 끝내면 → 회의록 노트가 저절로 생김 → '회의록으로 저장' 한 번이면 결재 회의록 · 드라이브 · 할 일 후보까지
//  순수 함수만 (시험 tests/note-doc.test.ts) — 편집기(BlockNote) 없이 블록 목록만 다룸
export type NoteKind = '회의록' | '아이디어' | '노트'
export const NOTE_KINDS: NoteKind[] = ['회의록', '아이디어', '노트']
export interface NoteBlock { id: string; type: string; props?: Record<string, unknown>; content?: unknown; children?: NoteBlock[] }

let seq = 0
const uid = () => globalThis.crypto?.randomUUID?.() ?? `n${Date.now().toString(36)}${(seq++).toString(36)}`
const b = (type: string, text = '', props: Record<string, unknown> = {}): NoteBlock => ({ id: uid(), type, props, content: text, children: [] })
const h = (text: string) => b('heading', text, { level: 2 })

/** 블록 안 글 (편집기는 글을 조각 목록으로 돌려줌 · 표는 칸마다) */
export function inlineText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map(c => (typeof c === 'string' ? c : c && typeof c === 'object' ? ('text' in c ? String((c as { text: unknown }).text ?? '') : inlineText((c as { content?: unknown }).content)) : '')).join('')
  if (content && typeof content === 'object' && 'content' in content) return inlineText((content as { content: unknown }).content)
  return ''
}

export interface NoteStart { when: string; where?: string; who?: string; agenda?: string; decisions?: string; todos?: string; transcript?: string; audioUrl?: string | null }
const split = (t?: string) => (t ?? '').split('\n').map(l => l.replace(/^\s*(?:[·•\-*]|\d+[.)])\s+/, '').trim()).filter(Boolean)
const listOf = (type: string, t?: string) => { const l = split(t); return l.length ? l.map(x => b(type, x)) : [b(type)] }

/** 새 노트의 틀 */
export function noteTemplate(kind: NoteKind, s: NoteStart): NoteBlock[] {
  if (kind === '회의록') return [
    b('paragraph', `일시: ${s.when}`), b('paragraph', `장소: ${s.where ?? ''}`), b('paragraph', `참석: ${s.who ?? ''}`),
    ...(s.audioUrl ? [b('paragraph', `녹음: ${s.audioUrl}`)] : []),
    h('안건 · 논의'), ...listOf('bulletListItem', s.agenda),
    h('결정 사항'), ...listOf('bulletListItem', s.decisions),
    h('할 일'), ...listOf('checkListItem', s.todos),
    ...(s.transcript?.trim() ? [h('받아쓴 글'), ...split(s.transcript).map(x => b('paragraph', x))] : []),
  ]
  if (kind === '아이디어') return [h('한 줄로'), b('paragraph'), h('아이디어'), b('bulletListItem'), h('참고'), b('bulletListItem'), h('다음에 할 것'), b('checkListItem')]
  return [b('paragraph')]
}

const mention = (t: string) => t.replace(/@(?=\S)/g, '')
/** 노트 → 회의록 글. 체크하지 않은 체크 항목은 어디에 적었든 맨 아래 '할 일'로 모음(결재 화면이 할 일로 읽음) · '받아쓴 글' 아래는 원문 선 뒤로 */
export function noteText(title: string, doc: readonly NoteBlock[]): string {
  const body: string[] = [], todos: string[] = [], raw: string[] = []
  let inRaw = false, inTodo = false, n = 0
  const walk = (list: readonly NoteBlock[], depth: number) => {
    for (const x of list) {
      const text = mention(inlineText(x.content)).trim()
      const pad = '  '.repeat(Math.min(depth, 1))
      n = x.type === 'numberedListItem' ? n + 1 : 0
      if (x.type === 'heading') {
        inRaw = /^받아쓴 글/.test(text)
        inTodo = /^(할\s*일|다음에 할 것|다음 할 일)/.test(text)
        if (text && !inRaw && !inTodo) body.push('', `${text.replace(/[:：]$/, '')}:`)
      } else if (x.type === 'checkListItem') {
        if (text) { if (x.props?.checked) body.push(`${pad}· [끝남] ${text}`); else todos.push(`· ${text}`) }
      } else if (x.type === 'table') {
        const rows = (x.content as { rows?: { cells?: unknown[] }[] } | undefined)?.rows ?? []
        for (const r of rows) body.push((r.cells ?? []).map(c => mention(inlineText(c)).trim()).join(' | '))
      } else if (x.type === 'divider') { /* 글에서는 뺌 */ } else if (text) {
        if (inRaw) raw.push(text)
        else if (inTodo && /ListItem$/.test(x.type)) todos.push(`· ${text}`)
        else body.push(x.type === 'numberedListItem' ? `${pad}${n}. ${text}` : /ListItem$/.test(x.type) ? `${pad}· ${text}` : `${pad}${text}`)
      }
      if (x.children?.length) walk(x.children, depth + 1)
    }
  }
  walk(doc, 0)
  // 내용 없는 제목은 뺌
  const kept = body.filter((l, i) => !(body[i - 1] === '' && l.endsWith(':') && (body[i + 1] === undefined || body[i + 1] === '')))
  return [`회의록 · ${title.trim() || '회의'}`, ...kept, ...(todos.length ? ['', '할 일 (담당 · 기한):', ...todos] : []), ...(raw.length ? ['', '──────── 받아쓰기 원문', ...raw] : [])]
    .join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** 보드에 메모지로 붙일 줄: 목록 항목만 (없으면 글 줄) */
export function stickyLines(doc: readonly NoteBlock[], max = 40): string[] {
  const items: string[] = [], paras: string[] = []
  const walk = (l: readonly NoteBlock[]) => { for (const x of l) { const t = mention(inlineText(x.content)).trim(); if (t) { if (/ListItem$/.test(x.type)) items.push(t); else if (x.type === 'paragraph' || x.type === 'quote') paras.push(t) } if (x.children?.length) walk(x.children) } }
  walk(doc)
  return (items.length ? items : paras).slice(0, max)
}

export const sameBlock = (x?: NoteBlock, y?: NoteBlock) => JSON.stringify(x) === JSON.stringify(y)
/** 세 갈래 합치기(맨 바깥 블록마다): 한쪽만 고친 블록은 고친 쪽 · 둘 다 고친 블록은 둘 다 남김(글을 잃지 않음) · 지운 것은 상대가 안 고쳤을 때만 지움 */
export function mergeNotes(base: readonly NoteBlock[], mine: readonly NoteBlock[], theirs: readonly NoteBlock[]): NoteBlock[] {
  const B = new Map(base.map(x => [x.id, x])), M = new Map(mine.map(x => [x.id, x])), T = new Map(theirs.map(x => [x.id, x]))
  const out: NoteBlock[] = []
  for (const t of theirs) {
    const o = B.get(t.id), m = M.get(t.id)
    if (!m) { if (!o || !sameBlock(o, t)) out.push(t); continue }
    if (sameBlock(m, t) || (o && sameBlock(o, m))) out.push(t)
    else if (o && sameBlock(o, t)) out.push(m)
    else out.push(t, { ...m, id: uid() })
  }
  // 내가 새로 쓴 블록 · 상대가 지웠지만 내가 고친 블록은 내 글에서 바로 앞에 있던 블록 뒤에
  mine.forEach((m, i) => {
    if (T.has(m.id)) return
    const o = B.get(m.id)
    if (o && sameBlock(o, m)) return
    let at = 0
    for (let k = i - 1; k >= 0; k--) { const j = out.findIndex(x => x.id === mine[k].id); if (j >= 0) { at = j + 1; break } }
    out.splice(at, 0, m)
  })
  return out
}

/** 메모지 글을 낱말 사이에서만 줄 바꿈 (보드 편집기는 한글을 글자 중간에서 끊음). max = 한 줄에 드는 한글 수 */
export function wrapWords(text: string, max = 9.5): string {
  const width = (t: string) => [...t].reduce((n, c) => n + (/[\u1100-\uffff]/.test(c) ? 1 : 0.58), 0)
  const out: string[] = []
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const last = out[out.length - 1]
    if (last !== undefined && width(`${last} ${w}`) <= max) out[out.length - 1] = `${last} ${w}`
    else out.push(w)
  }
  return out.join('\n')
}
