import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { guessTitle, printBodyHtml, printDocHtml } from '../src/lib/printDoc.ts'
import { cleanForPrint } from '../src/lib/printTokens.ts'
import XLSX from 'xlsx'
import { deflateSync, inflateSync, unzipSync, zipSync, strToU8 } from 'fflate'
import { hwpRead, hwpSectionText, hwpxText } from '../supabase/functions/agent-chat/hwpCore.ts'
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
  const r = pickFiles([row('me', '계약서.docx', ''), row('me', '견적.xlsx', ''), row('me', 'a.pdf', 'application/pdf'), row('me', '사진.png', 'image/png'), row('you', 'b.pdf', 'application/pdf'), row('me', 'old.pdf', 'application/pdf', 1000, '2026-12-04T01:00:00Z'), row('me', 'big.pdf', 'application/pdf', 9_000_000), row('me', '도면.zip', '')], 'me', at)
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
  assert.equal(drivePlan('application/x-hwp', '계약서.hwp', 50_000).kind, 'hwp')
  assert.equal(drivePlan('application/msword', '옛.doc', 50_000).kind, 'none')
})

// 한글 파일을 손으로 만들어 읽어 본다
const u16 = (codes: number[]) => { const b = new Uint8Array(codes.length * 2); codes.forEach((c, i) => { b[i * 2] = c & 255; b[i * 2 + 1] = c >> 8 }); return b }
const rec = (tag: number, body: Uint8Array) => { const big = body.length >= 0xfff; const h = (tag | ((big ? 0xfff : body.length) << 20)) >>> 0; const out = new Uint8Array(4 + (big ? 4 : 0) + body.length); const v = new DataView(out.buffer); v.setUint32(0, h, true); if (big) v.setUint32(4, body.length, true); out.set(body, big ? 8 : 4); return out }
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length } return o }
const chars = (s: string) => [...s].map(c => c.charCodeAt(0))
const deps = { CFB: XLSX.CFB as never, inflateSync, unzipSync: unzipSync as never }
function makeHwp(flags: number, section: Uint8Array, prv = '') {
  const head = new Uint8Array(256); head.set(strToU8('HWP Document File')); head[36] = flags
  const cfb = XLSX.CFB.utils.cfb_new()
  XLSX.CFB.utils.cfb_add(cfb, '/FileHeader', head)
  XLSX.CFB.utils.cfb_add(cfb, '/BodyText/Section0', section)
  if (prv) XLSX.CFB.utils.cfb_add(cfb, '/PrvText', u16(chars(prv)))
  return new Uint8Array(XLSX.CFB.write(cfb, { type: 'buffer' }) as ArrayLike<number>)
}
test('한글(hwp) 본문을 읽는다', () => {
  // 표 제어 문자(11)는 8글자 자리를 건너뛰고, 탭(9)은 탭으로, 줄 바꿈(10)은 줄 바꿈으로
  const para1 = rec(67, u16([...chars('제1조'), 9, 0, 0, 0, 0, 0, 0, 9, ...chars('목적'), 13]))
  const para2 = rec(67, u16([11, 0, 0, 0, 0, 0, 0, 11, ...chars('갑'), 10, ...chars('을'), 13]))
  const long = rec(67, u16(chars('가'.repeat(3000))))
  const body = cat(rec(66, new Uint8Array(22)), para1, rec(68, new Uint8Array(8)), para2, long)
  assert.equal(hwpSectionText(body).split('\n').slice(0, 3).join('|'), '제1조\t목적|갑|을')
  const zipped = hwpRead(makeHwp(1, deflateSync(body)), deps)
  assert.ok('text' in zipped && zipped.text.startsWith('제1조\t목적\n갑\n을\n가가') && zipped.text.length > 3000)
  const plain = hwpRead(makeHwp(0, body), deps)
  assert.ok('text' in plain && plain.text.startsWith('제1조'))
  const locked = hwpRead(makeHwp(3, body), deps)
  assert.ok('why' in locked && locked.why.includes('암호'))
  const dist = hwpRead(makeHwp(5, body, '미리보기 글'), deps)
  assert.ok('text' in dist && dist.text === '미리보기 글' && !!dist.note)
  assert.ok('why' in hwpRead(strToU8('그냥 글'), deps))
})
test('한글(hwpx) 본문을 읽는다', () => {
  const xml = '<hs:sec><hp:p><hp:run><hp:t>계약 금액</hp:t><hp:tab/><hp:t>1,000원 &amp; 부가세</hp:t></hp:run></hp:p><hp:p><hp:run><hp:t>끝</hp:t></hp:run></hp:p></hs:sec>'
  assert.equal(hwpxText(xml).trim(), '계약 금액\t1,000원 & 부가세\n끝')
  const r = hwpRead(zipSync({ 'mimetype': strToU8('application/hwp+zip'), 'Contents/section1.xml': strToU8('<hp:p><hp:t>둘째</hp:t></hp:p>'), 'Contents/section0.xml': strToU8(xml) }), deps)
  assert.ok('text' in r && r.text === '계약 금액\t1,000원 & 부가세\n끝\n둘째')
  assert.equal(fileKind({ path: 'x', name: '공문.hwp', type: '' }), 'hwp')
  assert.equal(fileKind({ path: 'x', name: '공문.hwpx', type: '' }), 'hwp')
})

// 2026-12-04 대표 '출력할 때는 따로 허락 받지 말고 바로 출력해'
import { shouldAutoPrint, addPrintLog, AUTO_MAX_IN_WINDOW } from '../src/lib/autoPrint.ts'
import { createRequire } from 'node:module'
import { readFileSync as readSrc } from 'node:fs'

test('바로 출력: 방금 온 답만 · 같은 답은 한 번만 · 10분에 6번까지', () => {
  const now = 1_800_000_000_000
  assert.equal(shouldAutoPrint([], 'a', now - 5_000, now), true)
  assert.equal(shouldAutoPrint([], 'a', now - 5 * 60_000, now), false, '예전 답(다시 열었을 때)은 저절로 출력하지 않는다')
  assert.equal(shouldAutoPrint([], '', now, now), false)
  assert.equal(shouldAutoPrint([], 'a', Number.NaN, now), false)
  let log = addPrintLog([], 'a', now)
  assert.equal(shouldAutoPrint(log, 'a', now, now), false, '같은 답은 한 번만')
  for (let i = 0; i < AUTO_MAX_IN_WINDOW; i++) log = addPrintLog(log, `m${i}`, now)
  assert.equal(shouldAutoPrint(log, 'z', now, now), false, '짧은 시간에 너무 많이는 안 함')
  assert.equal(shouldAutoPrint(log, 'z', now + 11 * 60_000, now + 11 * 60_000), true)
})

test('바로 출력: PC 프로그램 길 고르기 · 화면 연결', () => {
  // electron 없이 planOf 만 읽기 위해 require 를 가로챔
  const src = readSrc(new URL('../desktop/print-now.js', import.meta.url), 'utf8')
  const mod = { exports: {} as { planOf: (job: unknown, platform: string) => { how: string } } }
  const req = createRequire(import.meta.url)
  new Function('module', 'require', src)(mod, (n: string) => (n === 'electron' ? {} : req(n)))
  const { planOf } = mod.exports
  assert.equal(planOf({ html: '<p>a</p>' }, 'darwin').how, 'html')
  assert.equal(planOf({ bytes: new ArrayBuffer(10), type: 'application/pdf' }, 'darwin').how, 'lp')
  assert.equal(planOf({ bytes: new ArrayBuffer(10), type: 'application/pdf' }, 'win32').how, 'none')
  assert.equal(planOf({ bytes: new ArrayBuffer(10), type: 'image/png' }, 'win32').how, 'image')
  assert.equal(planOf({ bytes: new ArrayBuffer(10), type: 'application/x-msdownload' }, 'darwin').how, 'none')
  assert.equal(planOf({}, 'darwin').how, 'none')
  assert.match(src, /javascript: false/, '출력용 숨긴 창은 스크립트를 돌리지 않는다')
  const main = readSrc(new URL('../desktop/main.js', import.meta.url), 'utf8')
  assert.match(main, /print-now'[\s\S]{0,300}from !== ORIGIN \|\| !loggedIn/, '인트라넷에 로그인한 화면의 요청만 받는다')
  const ui = readSrc(new URL('../src/components/TaskAssistant.tsx', import.meta.url), 'utf8')
  assert.match(ui, /auto=\{m\.pending \? undefined/, '비서 창만 바로 출력 (일반 채팅은 단추)')
})

test('한글 파일 출력: 화면도 비서와 같은 읽기 규칙을 쓴다', () => {
  const drive = readSrc(new URL('../src/lib/printDrive.ts', import.meta.url), 'utf8')
  assert.match(drive, /agent-chat\/hwpCore\.ts/, '화면의 한글 인쇄는 hwpCore 를 누를 때 불러온다')
  assert.match(drive, /\\\.hwpx\?\$/, 'hwp · hwpx 둘 다')
  const core = readSrc(new URL('../supabase/functions/agent-chat/hwpCore.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(core, /npm:|Deno\./, 'hwpCore 는 브라우저에서도 도는 순수 규칙만 (서버용 불러오기는 hwp.ts)')
})
