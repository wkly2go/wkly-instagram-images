import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SUBMIT_KINDS, folderKey, kstDay, projectDocKind, submitDirs, submitKindOf } from '../supabase/functions/drive-upload/submitDocs.ts'
import { confirmedQuoteTotal, submitItems, vendorNamesOf, versionGroups, withoutVersioned, type DocVersion } from '../src/lib/submitDocs.ts'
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
  assert.equal(submitKindOf('01.협의자료/02.발신/20261210', '[아트리어] SP 삼화 본사 브랜드존 견적서 - 20261210.pdf'), '최종 견적서')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261210', '[아트리어] SP 삼화 본사 브랜드존 디자인 제안서 - 20261210.pdf'), '디자인 시안')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261216 - 대표님 시안 전송', '[아트리어] 삼화페인트 모델링,렌더링 시안.pdf'), '디자인 시안')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261216 - [AGK] LED, 유리 견적요청서', '[아트리어] 유리, LED 견적요청서.pdf'), '기타 제출')
  assert.equal(submitKindOf('01.협의자료/02.발신/20261214 - 수정안 제출', 'MD계획_2차보고서.pdf'), '기타 제출')
  assert.equal(submitKindOf('01.협의자료/02.발신', '실행내역 정산.xlsx'), '기타 제출')
  // 자리 밖은 해당 없음 (수신 · 견적서 작업 폴더 · 성과물 · 맨 위)
  assert.equal(submitKindOf('01.협의자료/01.수신', '견적서.pdf'), null)
  assert.equal(submitKindOf('01.협의자료/05.견적서/실행내역', '정산.xlsx'), null)
  assert.equal(submitKindOf('02.성과물/02.제안서', '제안서.pdf'), null)
  assert.equal(submitKindOf(null, '계약서.pdf'), null)
  assert.equal(SUBMIT_KINDS.length, 4)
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
    { id: 'FILE_IN_CONTRACT_1', name: '견적서_20261202_32.pdf', mime_type: 'application/pdf', path: '01.협의자료/04.계약서/20261202', url: null, modified_at: '2026-12-02T03:00:00Z' },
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
