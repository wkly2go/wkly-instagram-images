import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { autoVersionOf, docDay, docKey, isOtherProject, parseDocName, versionKindOf } from '../supabase/functions/drive-upload/docVersion.ts'

// 파일 이름 → 제목 · 차수 (2026-12-31 '올리면 차수까지') — 이름은 모두 지어낸 것
const parsed = (n: string) => { const d = parseDocName(n); return [d.title, d.version, d.day] }

test('회사 이름표 · 연번 · 날짜를 빼고 제목과 차수로 나눔', () => {
  for (const [name, title, version, day] of [
    ['[아트리어] AR2612-91_가온 본사_브랜드존_견적서_20261221_16.pdf', '가온 본사 브랜드존 견적서', '20261221_16', '2026-12-21'],
    ['AR2612-91_가온_견적서_공종별_20261221.pdf', '가온 견적서 공종별', '20261221', '2026-12-21'],
    ['TW2612-03 솔빛 제안서 (2026.12.21).pdf', '솔빛 제안서', '20261221', '2026-12-21'],
    ['(아트리어 가견적) 솔빛 매장 연출 - 260827.pptx', '솔빛 매장 연출', '20260827', '2026-08-27'],
    ['261221_아트리어 솔빛_제작_견적서.PDF', '아트리어 솔빛 제작 견적서', '20261221', '2026-12-21'],
    ['솔빛 견적서 20261221 (2).xlsx', '솔빛 견적서', '20261221_2', '2026-12-21'],
    ['솔빛 견적서_20261221 최종.pdf', '솔빛 견적서', '20261221 최종', '2026-12-21'],
    ['솔빛 견적서_20261221_9 수정.pdf', '솔빛 견적서', '20261221_9 수정', '2026-12-21'],
    ['솔빛 제안서_2차.pdf', '솔빛 제안서', '2차', null],
    ['솔빛 2차 견적서.pdf', '솔빛 견적서', '2차', null],
    ['솔빛 2차 공사 견적서.pdf', '솔빛 2차 공사 견적서', null, null],
    ['계약서_날인본.pdf', '계약서', '날인본', null],
    ['솔빛 견적서 (1).pdf', '솔빛 견적서', null, null],
    ['[B동] 견적서 26.12.21', 'B동 견적서', '20261221', '2026-12-21'],
    ['솔빛 견적서_20261340.pdf', '솔빛 견적서 20261340', null, null],
    ['[아트리어 견적서].pdf', '아트리어 견적서', null, null],
  ] as const) {
    assert.deepEqual(parsed(name), [title, version, day], name)
    assert.deepEqual(parsed(name.normalize('NFD')), [title, version, day], `풀어쓴 한글: ${name}`)
  }
  assert.equal(parseDocName('솔빛 견적서_20261221_3.pptx').stem, parseDocName('솔빛 견적서_20261221_3.pdf').stem)
  assert.ok(parseDocName(`${'가'.repeat(300)}.pdf`).title.length <= 200)
})

test('같은 문서는 기호 · 순서 · 회사 이름이 달라도 같은 열쇠', () => {
  assert.equal(docKey('가온 본사 브랜드존 견적서 (공종별)'), docKey('가온_본사_브랜드존_공종별 견적서'.normalize('NFD')))
  assert.equal(docKey('아트리어 솔빛 견적서'), docKey('솔빛  최종 견적서'))
  assert.notEqual(docKey('솔빛 A동 견적서'), docKey('솔빛 B동 견적서'))
  assert.equal(docKey('견적서'), '견적서')
})

test('드라이브에 바로 넣은 파일 가운데 우리 견적서 · 계약서 · 제안서만', () => {
  const kind = (path: string | null, name: string, mime = '') => autoVersionOf(path, name, mime)?.kind ?? null
  const sent = '01.협의자료/02.발신/20261221', quote = '01.협의자료/05.견적서/20261221'
  assert.equal(kind(sent, 'AR2612-91_가온_견적서_20261221_1.pdf'), '견적서')
  assert.equal(kind(quote.normalize('NFD'), '[아트리어] 가온 견적서.xlsx'.normalize('NFD')), '견적서')
  assert.equal(kind('05.견적서/20261221', '더위클리 가온 견적서.pptx'), '견적서')
  assert.equal(kind('01.협의자료/04.계약서', '가온 제작 계약서.docx'), '계약서')
  assert.equal(kind(sent, '가온 팝업 제안서.pdf'), '제안서')
  assert.equal(kind('02.성과물/02.제안서', '가온 팝업 제안서_2차.pptx'), '제안서')
  assert.equal(kind(sent, '아트리어 가온 견적서', 'application/vnd.google-apps.spreadsheet'), '견적서')
  for (const [path, name] of [
    [sent, '가온 견적서.pdf'], // 우리 것인지 모름
    [quote, '[솔빛목공] 아트리어 견적서.pdf'], [`${quote}/전문업체`, '아트리어 견적서.pdf'], ['01.협의자료/05.견적서/견적서 참고', '아트리어 견적서.pdf'],
    [`${quote}/내부검토`, '아트리어 견적서.pdf'], [quote, '아트리어 실행 견적서.xlsx'], [sent, '[아트리어] 유리 견적요청서.pdf'],
    [quote, '아트리어 견적서.zip'], [quote, '아트리어 견적서.jpg'], ['01.협의자료/04.계약서', '사업자등록증.pdf'],
    ['01.협의자료/01.수신', '아트리어 견적서.pdf'], ['02.성과물/02.제안서', '투시도.pdf'], ['02.성과물/02.제안서', '입찰 제안요청서.hwp'], [null, '아트리어 견적서.pdf'],
  ] as const) assert.equal(kind(path, name), null, `${path} ${name}`)
  assert.deepEqual([versionKindOf('최종 견적서'), versionKindOf('계약서'), versionKindOf('입찰제안서'), versionKindOf('디자인 시안')], ['견적서', '계약서', '제안서', null])
})

test('문서 날짜: 이름 → 폴더 → 고친 날 (한국 날짜)', () => {
  assert.equal(docDay('01.협의자료/02.발신/20261216 - 시안 전송', '솔빛 견적서_20261220.pdf', '2026-12-22T01:00:00Z'), '2026-12-20')
  assert.equal(docDay('01.협의자료/02.발신/20261216 - 시안 전송'.normalize('NFD'), '솔빛 견적서.pdf', '2026-12-22T01:00:00Z'), '2026-12-16')
  assert.equal(docDay('01.협의자료/04.계약서', '계약서.pdf', '2026-12-22T16:00:00Z'), '2026-12-23')
})

test('이름의 연번이 다른 프로젝트면 참고 사본', () => {
  assert.equal(isOtherProject('AR2609-03_다른곳_견적서_20260901.pdf', 'AR2612-91'), true)
  assert.equal(isOtherProject('AR2612-91_솔빛_견적서.pdf', 'AR2612-91'), false)
  assert.equal(isOtherProject('ar2612-1 솔빛 견적서.pdf', 'AR2612-01'), false)
  assert.equal(isOtherProject('[아트리어] 솔빛 견적서.pdf', 'AR2612-91'), false)
  assert.equal(isOtherProject('AR2609-03_다른곳_견적서.pdf', null), false, '이 프로젝트의 연번을 모르면 가르지 않음')
})

test('드라이브 동기화: 새 파일만 적고, 실패해도 목록 저장은 그대로', () => {
  const fn = readFileSync(new URL('../supabase/functions/gdrive/index.ts', import.meta.url), 'utf8')
  const at = (s: string) => { const i = fn.indexOf(s); assert.ok(i > 0, s); return i }
  assert.ok(at('await upsertRows(rows)\n      const noted = await registerDocs(rows, deadline).catch(() => false)') < at('if (!noted && (state.doc_tries ?? 0) < DOC_TRIES)'), '목록을 저장한 다음에')
  // 다 적지 못하면 다음 쪽 표시를 저장하지 않고 이 쪽을 다시 봄 (끝없이는 아님)
  assert.ok(at('if (!noted && (state.doc_tries ?? 0) < DOC_TRIES)') < at('await save({ token, doc_tries: 0 })'))
  assert.match(fn, /if \(Date\.now\(\) > deadline\) return false/)
  assert.match(fn, /gte\('first_seen_at', new Date\(Date\.now\(\) - 86400_000\)/)
  // 수신방: 오래된 순 200개만 보다 막히던 방식으로 되돌리지 않기
  assert.match(fn, /rpc\('drive_inbox_next', \{ p_limit: 40 \}\)/)
  assert.ok(!fn.includes("order('first_seen_at', { ascending: true })"))
})
