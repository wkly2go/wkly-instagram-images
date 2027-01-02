import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SUBMIT_KINDS, folderKey, kstDay, projectDocKind, submitDirs, submitKindOf } from '../supabase/functions/drive-upload/submitDocs.ts'
import { canConfirm, confirmAsk, confirmView, confirmedQuoteTotal, docStatusChoices, newVersionOf, renameVersions, submitItems, unpricedQuotes, unversioned, vendorNamesOf, versionChange, versionExtras, versionGroups, withoutVersioned, type DocVersion } from '../src/lib/submitDocs.ts'
import type { DocConfirm } from '../src/lib/docConfirm.ts'
import { clientEstimates, docLabel, vendorEstimates } from '../src/lib/vendorDocs.ts'

// 제출 · 계약 자료 (2026-12-17 대표 '우리가 제출하고 계약하는 자료를 모아 두는 곳을 따로 · 구글드라이브와 연동 · 맨 위로')
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

test('올릴 자리: 계약서는 01.협의자료/04.계약서, 나머지는 02.발신/<날짜> - <종류>', () => {
  assert.deepEqual(submitDirs('계약서', '20261217'), ['01.협의자료', '04.계약서'])
  assert.deepEqual(submitDirs('최종 견적서', '20261217'), ['01.협의자료', '02.발신', '20261217 - 최종 견적서'])
  assert.deepEqual(submitDirs('디자인 시안', '20261217'), ['01.협의자료', '02.발신', '20261217 - 디자인 시안'])
  assert.deepEqual(submitDirs('기타 제출', '20261217'), ['01.협의자료', '02.발신', '20261217 - 기타 제출'])
  assert.equal(kstDay(Date.parse('2026-12-17T15:30:00Z')), '20261218') // 한국 날짜
  assert.equal(projectDocKind('계약서'), '계약서')
  assert.equal(projectDocKind('최종 견적서'), '견적서')
  assert.equal(projectDocKind('디자인 시안'), null)
  assert.deepEqual(submitDirs('입찰제안서', '20261217'), ['01.협의자료', '02.발신', '20261217 - 입찰제안서'])
  assert.equal(projectDocKind('입찰제안서'), null, '제안서는 project_docs 기록이 없음 (차수 기록에만)')
})

test('폴더 이름은 빈칸 · 풀어쓴 한글(맥) · 대소문자와 상관없이 같은 폴더', () => {
  assert.equal(folderKey('02. 발신'), folderKey('02.발신'))
  assert.equal(folderKey('01.협의자료'.normalize('NFD')), folderKey('01.협의자료'))
})

test('드라이브 자리 · 이름으로 칸을 정함 (팀이 이미 쓰던 02.발신 날짜 폴더 포함)', () => {
  const nfd = (s: string) => s.normalize('NFD')
  assert.equal(submitKindOf('01.협의자료/04.계약서', '계약서 초안.docx'), '계약서')
  assert.equal(submitKindOf(nfd('01.협의자료/04.계약서/날인본'), 'a.pdf'), '계약서')
  // 인트라넷에서 올린 날짜 폴더는 종류가 폴더 끝에
  assert.equal(submitKindOf('01.협의자료/02.발신/20261217 - 최종 견적서', 'x.pdf'), '최종 견적서')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261217 - 디자인 시안', '견적.pdf'), '디자인 시안')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261217 - 기타 제출', '시안.pdf'), '기타 제출')
  // 예전 날짜 폴더는 폴더 · 파일 이름으로
  assert.equal(submitKindOf('01.협의자료/02.발신/20261210', '[아트리어] 가온 본사 브랜드존 견적서 - 20261210.pdf'), '최종 견적서')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261210', '[아트리어] 가온 본사 브랜드존 디자인 제안서 - 20261210.pdf'), '입찰제안서')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261216 - 대표님 시안 전송', '[아트리어] 가온페인트 모델링,렌더링 시안.pdf'), '디자인 시안')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261216 - [AGK] LED, 유리 견적요청서', '[아트리어] 유리, LED 견적요청서.pdf'), '기타 제출')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261214 - 수정안 제출', 'MD계획_2차보고서.pdf'), '기타 제출')
  assert.equal(submitKindOf('01.협의자료/02.발신', '실행내역 정산.xlsx'), '기타 제출')
  // 자리 밖은 해당 없음 (수신 · 견적서 작업 폴더 · 성과물 · 맨 위)
  assert.equal(submitKindOf('01.협의자료/01.수신', '견적서.pdf'), null)
  assert.equal(submitKindOf('01.협의자료/05.견적서/실행내역', '정산.xlsx'), null)
  assert.equal(submitKindOf('02.성과물/02.제안서', '제안서.pdf'), null)
  assert.equal(submitKindOf(null, '계약서.pdf'), null)
  assert.equal(SUBMIT_KINDS.length, 5)
  // 입찰제안서 (2026-12-31) — '제안서' · 입찰만 · 단순한 '제안'은 디자인 시안 · 받은 제안요청서 · 공고는 아님
  assert.equal(submitKindOf('01.협의자료/02.발신/20261231 - 입찰제안서', '별첨.pdf'), '입찰제안서')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261210', nfd('가온 입찰 발표본.pdf')), '입찰제안서')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261210', 'Popup Proposal.pdf'), '입찰제안서')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261210', '천장 제안.pdf'), '디자인 시안')
  assert.notEqual(submitKindOf('01.협의자료/02.발신/20261210', '입찰 제안요청서.hwp'), '입찰제안서')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261216 - 제안서 전송', '투시도.jpg'), '디자인 시안', '파일 이름이 폴더 이름보다 먼저')
  // 견적서 자리 (2026-12-31)
  assert.equal(submitKindOf('01.협의자료/04.계약서/20261202', nfd('가온 견적서_20261202_32.pdf')), '최종 견적서')
  assert.equal(submitKindOf('01.협의자료/04.계약서', '계약용 견적서.pdf'), '계약서')
  assert.equal(submitKindOf('01.협의자료/04.계약서/업체', '가온목공 견적서.pdf'), '계약서')
  assert.equal(submitKindOf('01.협의자료/05.견적서/20261221', nfd('AR2612-91_가온_견적서_20261221_3.pdf')), '최종 견적서')
  assert.equal(submitKindOf('05.견적서/20261221', '[아트리어] 가온 견적서.pdf'), '최종 견적서', '프로젝트 폴더 바로 아래에 둔 곳도')
  assert.equal(submitKindOf('01.협의자료/05.견적서', '가온목공 견적서.pdf'), null)
  assert.equal(submitKindOf('01.협의자료/05.견적서', '[가온목공] 아트리어 견적서.pdf'), null, '업체가 우리에게 낸 것')
  for (const n of ['견적요청서', '발주 견적서', '실행 견적서', '원가 견적', '견적 정산', '견적서 내부 검토'])
    for (const d of ['02.발신', '05.견적서']) assert.notEqual(submitKindOf(`01.협의자료/${d}`, `[아트리어] 가온 ${n}.pdf`), '최종 견적서', n)
})

const file = (id: string, path: string, name: string, at: string, mime = 'application/pdf') => ({ id, project_id: 'p', name, mime_type: mime, parent_id: null, path, url: `https://drive.google.com/file/d/${id}/view`, icon_url: null, size: 1, modified_at: at, modified_by: null })
const doc = (id: string, kind: '계약서' | '견적서', name: string, url: string, at = '2026-12-01T00:00:00Z') => ({ id, project_id: 'p', kind, name, url, created_by: 'u', created_at: at })

test('드라이브 파일 + 예전 기록을 한 목록으로 · 같은 파일은 한 번 · 업체 견적서는 빼고 · 최근 것 먼저', () => {
  const files = [
    file('contract0001', '01.협의자료/04.계약서', '용역계약서_서명.pdf', '2026-12-10T00:00:00Z'),
    file('quote000001', '01.협의자료/02.발신/20261217 - 최종 견적서', '최종견적.xlsx', '2026-12-17T00:00:00Z'),
    file('design00001', '01.협의자료/02.발신/20261216 - 대표님 시안 전송', '시안.pdf', '2026-12-16T00:00:00Z'),
    file('folder00001', '01.협의자료/02.발신', '20261216 - 대표님 시안 전송', '2026-12-16T00:00:00Z', 'application/vnd.google-apps.folder'),
    file('inbox000001', '01.협의자료/01.수신', '받은 견적.pdf', '2026-12-17T00:00:00Z'),
  ]
  const docs = [
    doc('k1', '계약서', '[아트리어] 하이브 용역위탁계약서.pdf', 'https://drive.google.com/file/d/oldcontract1/view', '2026-11-17T00:00:00Z'),
    doc('k2', '견적서', '최종견적.xlsx', 'https://drive.google.com/file/d/quote000001/view'), // 위 드라이브 파일과 같음 → 한 번만
    doc('k3', '견적서', '[원아크릴]아트리어-포켓몬.xls', 'https://drive.google.com/file/d/vendorquote1/view'), // 업체 견적서 (이름표 뒤 빈칸 없음)
    doc('k4', '견적서', '우리 견적서 1차.pdf', 'https://drive.google.com/file/d/ourquote0001/view', '2026-12-02T00:00:00Z'),
  ]
  const out = submitItems(files, docs, vendorNamesOf([{ payee: '원아크릴', direction: '지급' }, { payee: '발주처', direction: '수금' }], [{ payee: '이미지칼라' }]))
  assert.deepEqual(out['계약서'].map(i => i.name), ['용역계약서_서명.pdf', '[아트리어] 하이브 용역위탁계약서.pdf'])
  assert.equal(out['계약서'][1].where, '수신방')
  assert.deepEqual(out['최종 견적서'].map(i => i.name), ['최종견적.xlsx', '우리 견적서 1차.pdf'])
  assert.equal(out['최종 견적서'][0].doc?.id, 'k2') // 드라이브 파일에 기록이 이어짐
  assert.equal(out['최종 견적서'][0].where, '20261217 - 최종 견적서')
  assert.deepEqual(out['디자인 시안'].map(i => i.name), ['시안.pdf'])
  assert.equal(out['기타 제출'].length, 0)
})

test('업체 이름표 뒤에 빈칸이 없어도 그 업체 견적서 (우리 견적서로 섞이지 않음)', () => {
  const d = (name: string) => doc(name, '견적서', name, 'https://drive.google.com/file/d/abcdefghijk1/view')
  const docs = [d('[원아크릴]아트리어-포켓몬.xls'), d('[이미지칼라] uv.xls'), d('우리.pdf')]
  assert.deepEqual(vendorEstimates(docs, '원아크릴').map(x => docLabel(x.name)), ['아트리어-포켓몬.xls'])
  assert.deepEqual(clientEstimates(docs, ['원아크릴', '이미지칼라']).map(x => x.name), ['우리.pdf'])
})

test('프로젝트 화면 맨 위에 제출 · 계약 자료 · 아래 칸에는 발주 리스트만 · 서버는 정해진 자리만', () => {
  const page = read('../src/pages/Projects.tsx')
  assert.ok(page.indexOf('<SubmitDocs project={p} />') > 0 && page.indexOf('<SubmitDocs project={p} />') < page.indexOf('<ProjectBoards project={p} />'))
  const docs = read('../src/components/ProjectDocs.tsx')
  assert.ok(docs.includes('<OrderList') && !docs.includes('KINDS.map'))
  const fn = read('../supabase/functions/drive-upload/index.ts')
  assert.ok(fn.includes("b.mode === 'docs'") && fn.includes("b.mode === 'docs_done'"))
  assert.ok(fn.includes("first_seen_at: '2000-01-01T00:00:00Z'")) // 수신방 '수신 자료'로 안 올라감
  assert.ok(fn.includes('keys[1] !== folderKey(CONTRACT_DIR) && keys[1] !== folderKey(SENT_DIR)'))
})

// 차수 이력 (2026-12-20 · 견적 · 계약 보관 표 project_documents 를 화면에)
const ver = (x: Partial<DocVersion>): DocVersion => ({ id: Math.random().toString(36).slice(2), project_id: 'p', kind: '견적서', title: '브랜드존 제작시공 견적서 (공종별)', version: null, doc_date: '2026-12-18', amount_supply: 95_000_000, status: '초안', url: 'https://drive.google.com/file/d/AAAAAAAAAAAA/view', drive_id: null, note: null, is_latest: false, created_at: '2026-12-18T01:00:00Z', ...x })

test('차수 이력: 같은 제목끼리 묶고 최신 차수가 맨 위 (최신 표시 → 날짜 → 차수 글 순)', () => {
  const rows = [
    ver({ version: '20261218_5' }), ver({ version: '20261218_13', is_latest: false }), ver({ version: '20261218_7', is_latest: true }),
    ver({ title: '브랜드존  제작시공 견적서 (공종별) ', version: '20261218_6' }),
    ver({ title: '안산공장 견적서', version: '20261218_10', doc_date: '2026-12-19' }), ver({ title: '안산공장 견적서', version: '20261218_9', doc_date: '2026-12-18' }),
    ver({ kind: '계약서', title: '제작시공 계약서', version: '1202 피드백', status: '협의중' }),
  ]
  const q = versionGroups(rows, '견적서')
  assert.deepEqual(q.map(g => g.title), ['안산공장 견적서', '브랜드존 제작시공 견적서 (공종별)'], '최근 묶음이 위 · 빈칸만 다른 제목은 같은 묶음')
  assert.equal(q[1].latest.version, '20261218_7', '최신 표시가 붙은 차수가 맨 위')
  assert.deepEqual(q[1].older.map(r => r.version), ['20261218_13', '20261218_6', '20261218_5'], '차수 글은 숫자로 견줌 (13 > 6 > 5)')
  assert.equal(q[0].latest.version, '20261218_10')
  assert.deepEqual(versionGroups(rows, '계약서').map(g => [g.title, g.latest.status, g.older.length]), [['제작시공 계약서', '협의중', 0]])
  assert.deepEqual(versionGroups([], '견적서'), [])
})

test('차수 기록에 든 드라이브 파일은 파일 목록에서 빠진다 (다른 칸에 있어도) · 확정 견적 합계는 제목마다 한 건', () => {
  const files = [
    { id: 'FILE_IN_CONTRACT_1', name: '계약서_20261202_32.pdf', mime_type: 'application/pdf', path: '01.협의자료/04.계약서/20261202', url: null, modified_at: '2026-12-02T03:00:00Z' },
    { id: 'FILE_PLAIN_000002', name: '계약서 최종.pdf', mime_type: 'application/pdf', path: '01.협의자료/04.계약서', url: null, modified_at: '2026-12-03T03:00:00Z' },
  ] as never
  const items = submitItems(files, [], [])
  assert.equal(items['계약서'].length, 2)
  const rows = [ver({ drive_id: 'FILE_IN_CONTRACT_1' }), ver({ drive_id: null, url: 'https://drive.google.com/file/d/NOT_IN_LIST_0003/view' })]
  const left = withoutVersioned(items, rows)
  assert.deepEqual(left['계약서'].map(i => i.driveId), ['FILE_PLAIN_000002'])
  assert.equal(withoutVersioned(items, []), items, '차수 기록이 없으면 그대로')

  const total = confirmedQuoteTotal([
    ver({ title: 'A 견적서', status: '확정', amount_supply: 40_000_000, doc_date: '2026-12-10' }),
    ver({ title: 'A 견적서', status: '확정', amount_supply: 45_000_000, doc_date: '2026-12-15' }),
    ver({ title: 'B 견적서', status: '확정', amount_supply: 3_200_000 }),
    ver({ title: 'C 견적서', status: '제출', amount_supply: 9_000_000 }),
    ver({ kind: '계약서', title: '계약서', status: '확정', amount_supply: 99_000_000 }),
  ])
  assert.equal(total, 48_200_000, '제목마다 가장 최근 확정 한 건 · 계약서 · 확정 아닌 것은 빼고')
})

// 올리면 차수까지 (2026-12-31 · 이름 · 금액은 지어낸 것)
const drv = (id: string, path: string, name: string, day = '2026-12-20') => file(id, path, name, `${day}T01:00:00Z`)

test('몇 차인지: 오래된 것이 1차 · 이름에 적힌 차수가 더 크면 그 수 · 기호만 다른 제목은 한 문서', () => {
  const rows = [ver({ id: 'a', title: '가람 쇼룸 견적서', version: '20261218', doc_date: '2026-12-18' }), ver({ id: 'c', title: '가람쇼룸-견적서', version: '20261221_2', doc_date: '2026-12-21', is_latest: true }), ver({ id: 'b', title: '가람 쇼룸 견적서', version: '20261221', doc_date: '2026-12-21' })]
  const [g, ...rest] = versionGroups(rows, '견적서')
  assert.equal(rest.length, 0)
  assert.deepEqual(g.nth, { a: 1, b: 2, c: 3 })
  assert.deepEqual([g.latest.id, ...g.older.map(r => r.id)], ['c', 'b', 'a'])
  assert.deepEqual(versionGroups([ver({ id: 'x', version: '3차' }), ver({ id: 'y', version: '20261225', doc_date: '2026-12-25' })], '견적서')[0].nth, { x: 3, y: 4 })
  assert.equal(versionGroups([ver({ kind: '제안서', title: '운영 제안서' })], '제안서').length, 1)
})

test('형식만 다른 파일(pdf 옆 pptx)은 그 차수 줄에 붙고 목록에서는 빠진다', () => {
  const files = [drv('prop_pdf_0001', '01.협의자료/02.발신/20261221', '가람 운영 제안서_20261221.pdf'), drv('prop_ppt_0001', '01.협의자료/02.발신/20261221', '가람 운영 제안서_20261221.pptx'), drv('prop_old_0001', '01.협의자료/02.발신/20261218', '가람 운영 제안서_20261218.pdf')]
  const items = submitItems(files, [], [])
  assert.equal(items['입찰제안서'].length, 3)
  const rows = [ver({ id: 'v1', kind: '제안서', title: '가람 운영 제안서', version: '20261221', doc_date: '2026-12-21', drive_id: 'prop_pdf_0001', file_name: '가람 운영 제안서_20261221.pdf', source: '올림' })]
  assert.deepEqual(withoutVersioned(items, rows)['입찰제안서'].map(i => i.driveId), ['prop_old_0001'])
  assert.deepEqual(versionExtras(items, rows).v1.map(x => x.ext), ['PPTX'])
  // 바깥 자동화가 적은 줄(파일 이름 없음)은 그 드라이브 파일의 이름으로 알아봄
  assert.deepEqual(versionExtras(items, [ver({ id: 'v2', kind: '제안서', title: '다른 이름으로 적은 제안서', version: '20261221_9', doc_date: '2026-12-21', drive_id: 'prop_pdf_0001' })]).v2.map(x => x.ext), ['PPTX'])
})

test('지난 자료: 차수 기록에 없는 우리 문서만 · old 폴더 포함 · 같은 차수는 pdf 하나 · 오래된 것 먼저', () => {
  const Q = '01.협의자료/05.견적서'
  const files = [
    drv('quote_x_new01', Q, '[아트리어] 가람 쇼룸 견적서_20261221.xlsx'), drv('quote_p_new01', Q, '[아트리어] 가람 쇼룸 견적서_20261221.pdf'),
    drv('quote_p_old01', `${Q}/old`, '[아트리어] 가람 쇼룸 견적서_20261215.pdf'), drv('quote_dup_001', `${Q}/old`, '[아트리어] 가람 쇼룸 견적서_20261221.pdf'),
    drv('quote_p_done1', `${Q}/old`, '[아트리어] 가람 쇼룸 견적서_20261210.pdf'), drv('quote_x_done1', `${Q}/old`, '[아트리어] 가람 쇼룸 견적서_20261210.xlsx'),
    drv('vendor_q_0001', Q, '[나래목공] 가람 쇼룸 견적서.pdf'), drv('contract_0001', '01.협의자료/04.계약서', '가람 용역계약서.docx', '2026-12-22'), drv('photo_000001', '01.협의자료/04.계약서', '계약 현장.jpg'),
  ]
  const rows = [ver({ title: '가람 쇼룸 견적서', version: '20261210', doc_date: '2026-12-10', drive_id: 'quote_p_done1', file_name: '[아트리어] 가람 쇼룸 견적서_20261210.pdf' })]
  const list = unversioned({ id: 'p', code: 'AR2612-91' }, files, rows)
  assert.deepEqual(list.map(v => [v.kind, v.doc_date, v.file_name.split('.').pop()]), [['견적서', '2026-12-15', 'pdf'], ['견적서', '2026-12-21', 'pdf'], ['계약서', '2026-12-22', 'docx']])
  assert.ok(list.every(v => v.source === '드라이브' && v.key && v.amount_read === null && v.project_id === 'p'))
  // 적고 나면 남는 것이 없음 (단추가 사라짐)
  assert.deepEqual(unversioned({ id: 'p', code: 'AR2612-91' }, files, [...rows, ...list.map(v => ver({ ...v }))]), [])
})

test('올린 파일의 차수 줄: 이름의 날짜 · 없으면 오늘', () => {
  const v = newVersionOf('p', '견적서', { name: '[아트리어] 가람 쇼룸 견적서_20261221_3.pdf', drive_id: 'abcdefghij1', url: 'https://drive.google.com/file/d/abcdefghij1/view', day: '2026-12-31' }, '올림', 45_000_000)
  assert.deepEqual([v.title, v.version, v.doc_date, v.amount_read, v.source], ['가람 쇼룸 견적서', '20261221_3', '2026-12-21', 45_000_000, '올림'])
  assert.equal(newVersionOf('p', '계약서', { name: '용역계약서.pdf', drive_id: 'abcdefghij2', url: '', day: '2026-12-31' }, '올림').doc_date, '2026-12-31')
})

test('앞 차수와 차이: 둘 다 금액을 알 때만 (읽은 금액도 씀 · 폐기한 차수는 건너뜀)', () => {
  const g = (rows: DocVersion[]) => versionGroups(rows, '견적서')[0]
  const v1 = ver({ version: '1차', doc_date: '2026-12-01', amount_supply: 43_000_000 }), v2 = ver({ version: '2차', doc_date: '2026-12-02', amount_supply: 50_000_000, status: '폐기' })
  const v3 = ver({ version: '3차', doc_date: '2026-12-03', amount_supply: null, amount_read: 45_000_000 })
  assert.equal(versionChange(g([v1, v2, v3])), 2_000_000)
  assert.equal(versionChange(g([v1, { ...v3, amount_read: null }])), null)
  assert.equal(versionChange(g([v3])), null)
})

test('이름 고치기: 이미 있는 문서면 그 제목으로 합침', () => {
  const a = ver({ id: 'a', title: '가람 쇼룸 견적서', version: '20261218', is_latest: true }), b = ver({ id: 'b', title: '가람 본점 견적', version: '20261221', doc_date: '2026-12-21', is_latest: true })
  const rows = [a, b]
  const groups = versionGroups(rows, '견적서')
  assert.equal(groups.length, 2)
  assert.deepEqual(renameVersions(rows, groups[0], ' 가람쇼룸 견적서 '), { ids: ['b'], title: '가람 쇼룸 견적서' })
  assert.deepEqual(renameVersions(rows, groups[1], '가람 별관 견적서'), { ids: ['a'], title: '가람 별관 견적서' })
})

test('같은 이름으로 고쳐 다시 넣은 파일은 숨기지 않고 따로 차수로 · 같은 내용의 사본만 한 번', () => {
  const S = '01.협의자료/02.발신'
  const sized = (id: string, path: string, name: string, day: string, size: number) => ({ ...drv(id, path, name, day), size })
  const N = '[아트리어] 솔빛 견적서.pdf'
  const files = [sized('same_a_0002', `${S}/20261222 - 2차`, N, '2026-12-22', 22), sized('same_a_0001', `${S}/20261216 - 1차`, N, '2026-12-16', 11), sized('same_a_copy', `${S}/20261223 - 다시`, N, '2026-12-23', 22)]
  const items = submitItems(files, [], [])
  const rows = [ver({ id: 'r1', title: '솔빛 견적서', doc_date: '2026-12-16', drive_id: 'same_a_0001', file_name: N, status: '제출', source: '올림' })]
  assert.deepEqual(withoutVersioned(items, rows)['최종 견적서'].map(i => i.driveId), ['same_a_copy', 'same_a_0002'])
  assert.deepEqual(versionExtras(items, rows), {})
  assert.deepEqual(unversioned({ id: 'p' }, files, rows).map(v => [v.drive_id, v.doc_date]), [['same_a_copy', '2026-12-23']])
  // 하나도 적지 않은 때: 내용이 다른 것마다 한 줄 · 날짜 순
  const all = unversioned({ id: 'p' }, files, [])
  assert.deepEqual(all.map(v => [v.drive_id, v.doc_date]), [['same_a_0001', '2026-12-16'], ['same_a_copy', '2026-12-23']])
  const noted = all.map(v => ver({ ...v }))
  assert.deepEqual(unversioned({ id: 'p' }, files, noted), [])
  assert.deepEqual(withoutVersioned(items, noted)['최종 견적서'], [])
})

test('다른 프로젝트의 연번이 든 견적서는 지난 자료 정리에 넣지 않는다', () => {
  const files = [drv('other_code_1', '01.협의자료/05.견적서', 'AR2609-03_다른곳_견적서_20260901.pdf'), drv('own_code_01', '01.협의자료/05.견적서', 'AR2612-91_솔빛_견적서_20261221.pdf')]
  assert.deepEqual(unversioned({ id: 'p', code: 'AR2612-91' }, files, []).map(v => v.drive_id), ['own_code_01'])
})

test('폐기한 차수는 최신으로 보이지 않는다 (남은 것이 없을 때만)', () => {
  const v1 = ver({ id: 'v1', version: '1차', doc_date: '2026-12-20', status: '제출' }), v2 = ver({ id: 'v2', version: '2차', doc_date: '2026-12-22', status: '폐기' })
  for (const [x, y] of [[true, false], [false, false], [false, true]]) assert.equal(versionGroups([{ ...v1, is_latest: x }, { ...v2, is_latest: y }], '견적서')[0].latest.id, 'v1')
  assert.equal(versionGroups([v2], '견적서')[0].latest.id, 'v2')
})

test('확정했지만 금액을 확인하지 않은 견적을 셈 (제목마다 가장 최근 확정 한 건)', () => {
  const A = ver({ title: 'A 견적서', status: '확정', amount_supply: 10_000_000 }), B = ver({ title: 'B 견적서', status: '확정', amount_supply: null, amount_read: 5_000_000 })
  assert.deepEqual([confirmedQuoteTotal([A, B]), unpricedQuotes([A, B])], [10_000_000, 1])
  assert.equal(unpricedQuotes([A, ver({ title: 'A 견적서', status: '확정', amount_supply: null, doc_date: '2026-12-01' }), ver({ title: 'C 견적서', status: '제출', amount_supply: null })]), 0)
  const ui = read('../src/components/SubmitDocs.tsx')
  assert.ok(ui.includes('disabled={saving || unpriced > 0}') && ui.includes('금액 확인 안 된 확정 견적'))
})

test('형식이 다른 고친 파일(날짜가 다름)은 앞 차수에 붙지 않는다 · 연번이 한쪽에만 든 같은 차수는 한 줄', () => {
  const S = '01.협의자료/02.발신'
  const files = [drv('fmt_xlsx_0001', S, '[아트리어] 솔빛 견적서.xlsx', '2026-12-20'), drv('fmt_pdf_00002', S, '[아트리어] 솔빛 견적서.pdf', '2026-12-30')]
  const items = submitItems(files, [], [])
  for (const [had, next] of [[files[0], files[1]], [files[1], files[0]]]) {
    const rows = [ver({ title: '솔빛 견적서', doc_date: had.modified_at!.slice(0, 10), drive_id: had.id, file_name: had.name })]
    assert.deepEqual(withoutVersioned(items, rows)['최종 견적서'].map(i => i.driveId), [next.id])
    assert.deepEqual(versionExtras(items, rows), {})
    assert.deepEqual(unversioned({ id: 'p' }, files, rows).map(v => v.drive_id), [next.id])
  }
  assert.deepEqual(unversioned({ id: 'p' }, files, []).map(v => v.drive_id), ['fmt_xlsx_0001', 'fmt_pdf_00002'])
  const pair = [drv('code_pdf_0001', S, '[아트리어] 솔빛 견적서_20261221.pdf'), drv('code_ppt_0001', S, '[아트리어] AR2612-91_솔빛_견적서_20261221.pptx')]
  assert.deepEqual(unversioned({ id: 'p', code: 'AR2612-91' }, pair, []).map(v => v.drive_id), ['code_pdf_0001'])
  const row = ver({ id: 'v', title: '솔빛 견적서', version: '20261221', doc_date: '2026-12-21', drive_id: 'code_pdf_0001', file_name: pair[0].name })
  assert.deepEqual(versionExtras(submitItems(pair, [], []), [row]).v.map(x => x.ext), ['PPTX'])
  assert.deepEqual(unversioned({ id: 'p' }, pair, [{ ...row, title: '사람이 고친 이름' }]), [], '제목을 고친 줄도 알아봄')
})

test('같은 날: 날짜가 든 이름 뒤에 온 수정 · 2차 · 이름만 있는 파일이 최신이고 2차', () => {
  const day = { title: '솔빛 견적서', doc_date: '2026-12-21' }
  const first = ver({ ...day, id: 'a', version: '20261221', created_at: '2026-12-21T01:00:00Z', is_latest: true })
  for (const version of ['수정', '2차', null]) {
    const [g] = versionGroups([{ ...first, is_latest: false }, ver({ ...day, id: 'b', version, created_at: '2026-12-21T05:00:00Z' })], '견적서')
    assert.deepEqual([g.latest.id, g.nth], ['b', { a: 1, b: 2 }], String(version))
  }
  // 같은 꼴끼리는 숫자 · 섞여도 순서가 하나 (늦게 넣은 순서와 상관없음)
  const mix = [ver({ ...day, id: 'n16', version: '20261221_16', created_at: '2026-12-21T01:00:00Z' }), ver({ ...day, id: 'fix', version: '수정', created_at: '2026-12-21T02:00:00Z' }), ver({ ...day, id: 'n9', version: '20261221_9', created_at: '2026-12-21T03:00:00Z' })]
  for (const rows of [mix, [...mix].reverse(), [mix[1], mix[0], mix[2]]]) {
    const [g] = versionGroups(rows, '견적서')
    assert.deepEqual([g.latest, ...g.older].map(r => r.id), ['n16', 'n9', 'fix'])
  }
})

// 대표 확인 (2026-12-31)
const req = (document_id: string, status: DocConfirm['status'], more: Partial<DocConfirm> = {}): DocConfirm => ({ id: `${document_id}-${status}`, status, document_id, due: null, note: null, comment: null, requested_by: 'u', approver_id: null, decided_by: null, decided_at: status === '대기' ? null : '2026-12-31T05:00:00Z', created_at: '2026-12-31T01:00:00Z', ...more })
const two = () => [ver({ id: 'v1', title: '솔빛 제안서', version: '1차', doc_date: '2026-12-20', status: '제출' }), ver({ id: 'v2', title: '솔빛 제안서', version: '2차', doc_date: '2026-12-22', status: '초안', is_latest: true })]

test("팀원이 고르는 상태에는 '확정'이 없다 (관리자는 그대로)", () => {
  assert.deepEqual(docStatusChoices(false), ['초안', '제출', '협의중', '폐기'])
  assert.ok(docStatusChoices(true).includes('확정'))
})

test('차수 줄: 확정 · 확인 대기 · 고칠 것 · 확정이 풀림 (같은 차수의 가장 최근 요청만)', () => {
  const [, v2] = two()
  assert.equal(confirmView(v2, []).state, null)
  assert.equal(confirmView(v2, [req('v1', '대기')]).state, null, '다른 차수의 요청')
  assert.equal(confirmView(v2, [req('v2', '대기')]).state, 'wait')
  const again = [req('v2', '반려', { comment: '금액 확인' }), req('v2', '대기', { created_at: '2026-12-31T09:00:00Z' })]
  assert.equal(confirmView(v2, again).state, 'wait')
  assert.equal(confirmView(v2, [again[0]]).req?.comment, '금액 확인')
  assert.equal(confirmView(v2, [req('v2', '승인')]).state, 'undone')
  const done = { ...v2, status: '확정' as const }
  assert.deepEqual([confirmView(done, [req('v2', '승인')]).on, confirmView({ ...done, confirmed_at: '2026-12-30T00:00:00Z' }, []).on, confirmView(done, []).on], ['2026-12-31T05:00:00Z', '2026-12-30T00:00:00Z', null])
  assert.equal(confirmView({ ...v2, status: '폐기' }, [req('v2', '반려')]).state, null)
})

test("'대표 확인 받기'는 문서마다 최신 차수에만 · 고칠 것 뒤에는 '다시' · 앞 차수가 대기 중이면 함께 알림", () => {
  const rows = two()
  const g = versionGroups(rows, '견적서')[0]
  assert.equal(g.latest.id, 'v2')
  assert.deepEqual(confirmAsk(g, []), { again: false, waiting: null })
  assert.equal(confirmAsk(g, [req('v2', '대기')]), null)
  assert.equal(confirmAsk(g, [req('v2', '반려')])?.again, true)
  assert.equal(confirmAsk(g, [req('v1', '반려')])?.again, true, '고친 파일을 새 차수로 올린 뒤')
  assert.equal(confirmAsk(g, [req('v1', '대기')])?.waiting?.doc.id, 'v1')
  for (const status of ['확정', '폐기'] as const) assert.equal(confirmAsk({ ...g, latest: { ...g.latest, status } }, []), null)
  assert.equal(confirmAsk({ ...g, older: [{ ...g.older[0], status: '확정' }] }, [req('v1', '승인')])?.again, false, '확정된 앞 차수 뒤의 새 차수는 처음 받는 확인')
})

test('확인하기: 관리자와 승인 담당만 (담당도 자기가 올린 것은 못 함)', () => {
  const c = req('v', '대기', { approver_id: 'b', requested_by: 'a' })
  assert.deepEqual([{ id: 'x', role: 'admin' }, { id: 'b', role: 'member' }, { id: 'a', role: 'member' }].map(me => canConfirm(me, c)), [true, true, false])
  assert.equal(canConfirm({ id: 'b', role: 'member' }, { ...c, requested_by: 'b' }), false)
  const ui = read('../src/components/SubmitDocs.tsx')
  assert.ok(ui.includes('/approvals?id=${c.id}') && ui.includes('docStatusChoices(me.role ===') && ui.includes("lazy(() => import('./BidDue'))"))
})

test('번호를 새로 매긴 프로젝트의 예전 번호 파일도 차수로 정리된다', () => {
  const files = [drv('old_code_001', '01.협의자료/05.견적서', '[아트리어] AR2612-91 쇼룸 견적서_20261220.pdf')]
  assert.equal(unversioned({ id: 'p', code: 'PJ2701-03', old_code: 'AR2612-91' }, files, []).length, 1)
  assert.equal(unversioned({ id: 'p', code: 'PJ2701-03', old_code: null }, files, []).length, 0)
  // 화면이 예전 번호를 빼먹지 않는지
  assert.match(readFileSync(new URL('../src/components/SubmitDocs.tsx', import.meta.url), 'utf8'), /unversioned\(\{ id: project\.id, code: project\.code, old_code: project\.old_code \}/)
})
