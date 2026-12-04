import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { guessTitle, printBodyHtml, printDocHtml } from '../src/lib/printDoc.ts'
import { cleanForPrint } from '../src/lib/printTokens.ts'
import { drivePlan } from '../supabase/functions/agent-chat/drive.ts'
import { docxText, fileKind, folderName, pickFiles, pickShared } from '../supabase/functions/agent-chat/images.ts'

// 비서 출력 · 파일 공유 (2026-12-04 대표 지시)
test('출력 표시를 떼고 제목 · 파일을 돌려준다', () => {
  const r = cleanForPrint('주간 보고\n■ 요약\n· 하나\n\n[[출력:주간 보고]]\n[[파일출력:https://drive.google.com/file/d/abc123DEF456/view|계약서.pdf]]\n[[파일출력:https://evil.example.com/x.pdf|나쁜 것]]')
  assert.equal(r.title, '주간 보고')
  assert.deepEqual(r.files, [{ url: 'https://drive.google.com/file/d/abc123DEF456/view', name: '계약서.pdf' }])
  assert.ok(!r.text.includes('[['))
})
test('글을 제목 · 항목 · 표로 나누고 태그는 글자로만 넣는다', () => {
  const html = printBodyHtml('■ 현황\n· 첫째 <b>\n1. 순서\n\n| 항목 | 금액 |\n|---|---|\n| 선금 | 100 |\n\n그냥 문단')
  assert.ok(html.includes('<h2>현황</h2>'))
  assert.ok(html.includes('<li>첫째 &lt;b&gt;</li>'))
  assert.ok(html.includes('<ol>') && html.includes('<th>항목</th>') && html.includes('<td>100</td>') && html.includes('<p>그냥 문단</p>'))
  assert.equal(guessTitle('견적 비교\n· a'), '견적 비교')
  assert.ok(printDocHtml('', '견적 비교\n· a', 'WKLY DESK').includes('<h1>견적 비교</h1>'))
  assert.ok(!printDocHtml('<script>', 'x', 'm').includes('<script>'))
})
test('비서가 읽을 파일을 고른다 — 사진 제외 · 남의 것 · 오래된 것 · 큰 것 제외', () => {
  const at = '2026-12-04T03:00:00Z'
  const row = (user_id: string, name: string, type: string, size = 1000, created_at = '2026-12-04T02:55:00Z') => ({ user_id, created_at, attachment: { path: `r/${name}`, name, type, size } })
  const r = pickFiles([row('me', '계약서.docx', ''), row('me', '견적.xlsx', ''), row('me', 'a.pdf', 'application/pdf'), row('me', '사진.png', 'image/png'), row('you', 'b.pdf', 'application/pdf'), row('me', 'old.pdf', 'application/pdf', 1000, '2026-12-04T01:00:00Z'), row('me', 'big.pdf', 'application/pdf', 9_000_000), row('me', '도면.hwp', '')], 'me', at)
  assert.deepEqual(r.files.map(f => `${f.name}:${f.kind}`), ['계약서.docx:docx', '견적.xlsx:sheet', 'a.pdf:pdf'])
  assert.equal(r.skipped.length, 2)
  assert.equal(fileKind({ path: 'x', name: 'memo.txt', type: 'text/plain' }), 'text')
  assert.equal(docxText('<w:p><w:r><w:t>제1조</w:t></w:r></w:p><w:p><w:r><w:t>갑 &amp; 을</w:t></w:r></w:p>'), '제1조\n갑 & 을')
})
test('비서 지침 · 도구 · 화면이 이어져 있다', () => {
  const fn = readFileSync(new URL('../supabase/functions/agent-chat/index.ts', import.meta.url), 'utf8')
  assert.ok(fn.includes("name: 'save_project_doc'") && fn.includes("case 'save_project_doc'"))
  assert.ok(fn.includes("'[[출력:문서 제목]]'") && fn.includes('[[파일출력:'))
  assert.ok(fn.includes('...shared.blocks'))
  const ui = readFileSync(new URL('../src/components/TaskAssistant.tsx', import.meta.url), 'utf8')
  assert.ok(ui.includes('{...dropProps}') && !ui.includes('accept="image/*"'))
})

test('대화에 올린 파일을 이름으로 고른다 — 하루 안 · 본인 것 · 가장 최근', () => {
  const now = Date.parse('2026-12-04T03:00:00Z')
  const row = (user_id: string, name: string, created_at: string) => ({ user_id, created_at, attachment: { path: `r/${name}`, name, type: 'application/pdf', size: 10 } })
  const rows = [row('me', '포켓몬 계약서 v1.pdf', '2026-12-04T01:00:00Z'), row('me', '포켓몬 계약서 최종.pdf', '2026-12-04T02:00:00Z'), row('you', '남의 계약서.pdf', '2026-12-04T02:30:00Z'), row('me', '지난주 견적.pdf', '2026-11-28T02:00:00Z')]
  assert.equal(pickShared(rows, 'me', now)?.name, '포켓몬 계약서 최종.pdf')
  assert.equal(pickShared(rows, 'me', now, '계약서 v1')?.name, '포켓몬 계약서 v1.pdf')
  assert.equal(pickShared(rows, 'me', now, '견적'), null)
  assert.equal(folderName('AR2610-11 포켓몬: 화석/박물관'), 'AR2610-11 포켓몬· 화석·박물관')
  const fn = readFileSync(new URL('../supabase/functions/agent-chat/index.ts', import.meta.url), 'utf8')
  assert.ok(fn.includes('chat_file') && fn.includes('driveInboxUpload('))
  assert.ok(!/files\/\$\{[^}]+\}[^`]*method: 'DELETE'/.test(fn))
})

test('드라이브의 워드 파일을 읽는다', () => {
  assert.equal(drivePlan('application/vnd.openxmlformats-officedocument.wordprocessingml.document', '계약서.docx', 50_000).kind, 'docx')
  assert.equal(drivePlan('application/octet-stream', '계약서.docx', 50_000).kind, 'docx')
  assert.equal(drivePlan('application/x-hwp', '계약서.hwp', 50_000).kind, 'none')
})
