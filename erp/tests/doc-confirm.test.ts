import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { DOC_CONFIRM_KIND, byDue, confirmTitle, defaultDue, dueLabel, duePast, dueUrgent, fileKey, fileSettling, lookChange } from '../src/lib/docConfirm.ts'
import { APPROVAL_KINDS } from '../src/lib/types.ts'
import { approvalSummary } from '../src/lib/reportReads.ts'
import { createDocConfirmDemo } from '../src/lib/docConfirmDemo.ts'

// 견적서 · 제안서 · 계약서 대표 확인 (2026-12-31) — 순수 규칙과 '승인'으로 새는 길이 없는지
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
const at = (s: string) => Date.parse(`${s}+09:00`)

test('마감 글: 한국 시각 01.05 14:00 · 못 읽으면 빈 글', () => {
  assert.equal(dueLabel('2027-01-05T05:00:00Z'), '01.05 14:00')
  assert.equal(dueLabel('2027-01-04T15:30:00+00:00'), '01.05 00:30')
  assert.equal(dueLabel(null), '')
  assert.equal(dueLabel('모름'), '')
})

test('언제까지 기본값: 제출 마감 하루 전 18시, 지났으면 마감 시각, 마감이 없으면 다음 평일 18시', () => {
  const now = at('2027-01-01T10:00:00')
  assert.equal(dueLabel(defaultDue('2027-01-05T05:00:00Z', now)), '01.04 18:00')
  assert.equal(dueLabel(defaultDue('2027-01-02T05:00:00Z', now)), '01.01 18:00')
  assert.equal(dueLabel(defaultDue('2027-01-02T05:00:00Z', at('2027-01-01T18:00:00'))), '01.02 14:00', '하루 전 18시가 지났으면 마감 시각')
  assert.equal(dueLabel(defaultDue(null, now)), '01.04 18:00', '금요일이면 월요일')
  assert.equal(dueLabel(defaultDue(null, at('2026-12-31T10:00:00'), new Set(['2027-01-01']))), '01.04 18:00', '공휴일도 건너뜀')
  assert.equal(dueLabel(defaultDue('2026-12-30T05:00:00Z', now)), '01.04 18:00', '이미 지난 마감은 쓰지 않음')
  assert.equal(dueLabel(defaultDue(null, at('2027-01-05T00:10:00'))), '01.06 18:00', '자정 바로 뒤도 한국 날짜로')
})

test('급한 마감: 24시간 안이거나 지난 것', () => {
  const now = at('2027-01-04T15:00:00')
  assert.equal(dueUrgent('2027-01-05T05:00:00Z', now), true)
  assert.equal(dueUrgent('2027-01-05T07:00:00Z', now), false)
  assert.equal(dueUrgent('2027-01-03T05:00:00Z', now), true)
  assert.equal(duePast('2027-01-03T05:00:00Z', now), true)
  assert.equal(duePast('2027-01-05T05:00:00Z', now), false)
  assert.equal(dueUrgent(null, now), false)
})

test('처리할 것 순서: 마감 있는 것이 먼저 · 가까운 순 · 나머지는 그대로', () => {
  const list = [{ id: 'a' }, { id: 'b', due: '2027-01-06T05:00:00Z' }, { id: 'c', due: null }, { id: 'd', due: '2027-01-05T14:00:00+09:00' }]
  assert.deepEqual(byDue(list).map(x => x.id), ['d', 'b', 'a', 'c'])
  assert.deepEqual(list.map(x => x.id), ['a', 'b', 'c', 'd'], '받은 목록은 건드리지 않음')
})

test('제목: 종류 · 차수 · 문서 이름 — 금액 자리는 없음', () => {
  assert.equal(confirmTitle('견적서', '2차', ' 가온 라운지 팝업 견적서 '), '견적서 2차 · 가온 라운지 팝업 견적서')
  assert.equal(confirmTitle('제안서', '', '운영 제안서'), '제안서 · 운영 제안서')
  assert.equal(confirmTitle('제안서', null, '가'.repeat(300)).length, 200)
})

test('앞 차수와 차이: 폐기는 건너뛰고, 금액을 모르면 말하지 않음', () => {
  const row = (n: number | null, status = '제출', read: number | null = null) => ({ amount_supply: n, amount_read: read, status }) as never
  assert.equal(lookChange({ doc: row(12_000_000), prev: [row(1, '폐기'), row(10_000_000)] }), 2_000_000)
  assert.equal(lookChange({ doc: row(null, '초안', 9_000_000), prev: [row(10_000_000)] }), -1_000_000)
  assert.equal(lookChange({ doc: row(null), prev: [row(10_000_000)] }), null)
  assert.equal(lookChange({ doc: row(5), prev: [] }), null)
})

test('본 파일의 이름표: 파일이나 고친 때가 달라지면 달라짐', () => {
  const doc = { id: 'x', drive_id: 'fileA', url: 'u' } as never
  const doc2 = { id: 'x', drive_id: 'fileB', url: 'u' } as never
  const k = fileKey({ doc, mark: '2027-01-01T00:00:00Z' })
  assert.notEqual(k, fileKey({ doc, mark: '2027-01-01T00:00:01Z' }))
  assert.notEqual(k, fileKey({ doc: doc2, mark: '2027-01-01T00:00:00Z' }))
  assert.equal(fileKey(null), '')
})

test('방금 고친 파일: 목록에 들어올 때까지 10분만 기다림', () => {
  const now = Date.parse('2027-01-01T00:10:00Z')
  assert.equal(fileSettling('2027-01-01T00:00:00Z', '2027-01-01T00:08:00.000Z', now), true)
  assert.equal(fileSettling('2027-01-01T00:00:00Z', '2027-01-01T00:00:00.500Z', now), false, '같은 때')
  assert.equal(fileSettling('2026-12-01T00:00:00Z', '2026-12-31T00:00:00Z', now), false, '오래 지나도 안 들어오면 기다리지 않음')
  assert.equal(fileSettling(null, '2027-01-01T00:08:00Z', now), false)
})

test('목록 요약에 마감이 실림 (본문 · 메모는 빠짐)', () => {
  const s = approvalSummary({ id: '1', kind: DOC_CONFIRM_KIND, title: 't', content: 'c', payload: { due: '2027-01-05T05:00:00Z', project_id: 'p', note: '비밀' } } as never)
  assert.equal(s.due, '2027-01-05T05:00:00Z')
  assert.equal('payload' in s, false)
  assert.match(read('../src/lib/reportReads.ts'), /due:payload->>due/)
})

test('승인하는 길은 모두 확인 화면으로: decideApproval 을 부르는 곳이 늘면 여기서 알아챔', () => {
  assert.ok((APPROVAL_KINDS as readonly string[]).includes(DOC_CONFIRM_KIND), '승인 담당 설정 · 종류 거르기에 보이게')
  const files = ['../src/components/', '../src/pages/'].flatMap(d => readdirSync(new URL(d, import.meta.url)).filter(f => f.endsWith('.tsx')).map(f => d + f))
  const callers = files.filter(f => read(f).includes('.decideApproval(')).map(f => f.split('/').pop()).sort()
  // WorkReports 는 업무 보고만, AdTeamPlan 은 광고 기획만 거름
  assert.deepEqual(callers, ['AdTeamPlan.tsx', 'ApprovalParts.tsx', 'ChatCards.tsx', 'WorkReports.tsx'])
  assert.match(read('../src/components/ApprovalParts.tsx'), /if \(isDocConfirm\(approval\)\)/)
  assert.match(read('../src/components/ChatCards.tsx'), /isDocConfirm\(a\)/)
  assert.match(read('../src/pages/Approvals.tsx'), /lazy\(\(\) => import\('\.\.\/components\/DocConfirm'\)\)/)
})

test('체험 모드도 같은 규칙: 요청 한 건 · 새 차수로 올리면 앞 요청 취소 · 다른 파일이면 거절 · 고칠 것은 할 일과 알림 하나씩', async () => {
  const base = { project_id: 'p1', kind: '제안서', title: '가온 라운지 제안서', amount_supply: null, status: '초안', url: 'u', note: null, is_latest: false, created_at: '2027-01-01T00:00:00Z' }
  const docs = [{ ...base, id: 'd1', version: '1차', doc_date: '2027-01-01', drive_id: 'f1' }, { ...base, id: 'd2', version: '2차', doc_date: '2027-01-02', drive_id: 'f2' }] as Record<string, unknown>[]
  const approvals: Record<string, unknown>[] = [], tasks: Record<string, unknown>[] = [], sent: [string, string][] = []
  let me = 'staff'
  const api = createDocConfirmDemo({
    approvals: () => approvals as never, tasks: () => tasks as never, projects: () => [{ id: 'p1', code: null, name: '가온 라운지' }], route: () => null, me: () => me, admin: () => me === 'boss', admins: () => [{ id: 'boss' }], nameOf: () => '이름',
    docs: async () => docs as never, setDoc: (id, p) => { Object.assign(docs.find(d => d.id === id)!, p) }, notify: (u, _k, t) => { sent.push([String(u), t]) }, log: () => undefined, save: () => undefined,
  })
  const first = await api.requestDocConfirm('d1', { due: '2027-01-05T05:00:00Z', note: '', label: '1차' })
  assert.equal(await api.requestDocConfirm('d1', { due: null, note: '다시', label: '1차' }), first, '같은 차수는 새로 만들지 않음')
  const id = await api.requestDocConfirm('d2', { due: null, note: '', label: '2차' })
  assert.equal(approvals.find(a => a.id === first)!.status, '취소')
  assert.equal((await api.listDocConfirms('p1')).length, 1)
  await assert.rejects(api.decideDocConfirm(id, true, null, { drive: 'f2', mark: base.created_at, amount: null }), /권한/)
  me = 'boss'
  await assert.rejects(api.decideDocConfirm(id, true, null, { drive: 'f1', mark: base.created_at, amount: null }), /파일이 바뀌/)
  await assert.rejects(api.decideDocConfirm(id, true, null, { drive: 'f2', mark: null, amount: null }), /파일이 바뀌/)
  await assert.rejects(api.decideDocConfirm(id, false, ' ', { drive: 'f2', mark: null, amount: null }), /고칠지/)
  sent.length = 0
  await assert.rejects(api.decideDocConfirm(id, true, null, { drive: 'f2', mark: base.created_at, amount: -1 }), /공급가가 바뀌/)
  await api.decideDocConfirm(id, true, null, { drive: 'f2', mark: base.created_at, amount: null })
  assert.equal(docs[1].status, '확정')
  await assert.rejects(api.decideDocConfirm(id, true, null, { drive: 'f2', mark: base.created_at, amount: null }), /이미 처리/, '두 번 눌러도 한 번만')
  await api.decideDocConfirm(id, false, '2쪽 기간', { drive: 'f2', mark: base.created_at, amount: null })
  assert.equal(docs[1].status, '협의중', '확정 풀림')
  assert.deepEqual(tasks.map(t => [t.title, t.assignee_id, t.memo, t.origin_ref]), [['[고칠 것] 제안서 2차 · 가온 라운지 제안서', 'staff', '2쪽 기간', `docfix:${id}`]])
  assert.deepEqual(sent, [['staff', '제안서 2차 · 가온 라운지 제안서 확인됨'], ['staff', '제안서 2차 · 가온 라운지 제안서 고칠 것 있음']])
})
