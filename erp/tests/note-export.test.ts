import { test } from 'node:test'
import assert from 'node:assert/strict'
import { noteFile, noteLines, noteMarkdown } from '../src/lib/noteExport.ts'
const x = (type: string, content: unknown, props = {}, children: never[] = []) => ({ id: type, type, props, content, children })
const doc = [
  x('heading', '결정', { level: 2 }), x('bulletListItem', '하나', {}, [x('checkListItem', '속', { checked: true })] as never[]),
  x('numberedListItem', '가'), x('numberedListItem', '나'), x('callout', '중요'),
  x('paragraph', [{ type: 'text', text: '굵게 ', styles: { bold: true } }, { type: 'link', href: 'https://a.b/c', content: [{ type: 'text', text: '링크', styles: {} }] }]),
  x('table', { type: 'tableContent', rows: [{ cells: ['이름', '수'] }, { cells: ['A|B', '3'] }] }),
]
test('노트 → 마크다운: 목록 · 체크 · 번호 · 링크 · 표', () => {
  const md = noteMarkdown('회의', doc)
  for (const s of ['# 회의', '### 결정', '- 하나\n  - [x] 속\n1. 가\n2. 나', '> 중요', '**굵게** [링크](https://a.b/c)', '| 이름 | 수 |\n| --- | --- |\n| A\\|B | 3 |']) assert.ok(md.includes(s), `${s}\n---\n${md}`)
})
test('노트 → 워드: 글이 빠지지 않고 파일이 만들어짐', async () => {
  const l = noteLines('회의', doc).join('\n')
  for (const s of ['결정', '· 하나', '☑ 속', '2. 나', '중요', '굵게 링크', 'A|B | 3']) assert.ok(l.includes(s), s)
  const f = await noteFile('docx', '회의: 1/2', doc)
  assert.equal(f.name, '회의  1 2.docx'); assert.ok(f.size > 1000)
})
