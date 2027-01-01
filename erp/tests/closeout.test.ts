import { test } from 'node:test'
import assert from 'node:assert/strict'
import { closeMine, closeoutDue, closeoutItems, closeoutLine, closeoutMissing, lessonsDraft, tidyLessons, type ClosePayment, type CloseTask } from '../src/lib/closeout.ts'
import type { CloseFacts } from '../src/lib/followApi.ts'

const pay = (x: Partial<ClosePayment>): ClosePayment => ({ direction: '지급', status: '예정', amount: 1_100_000, tax_invoice: '미발행', contract_type: '세금계산서', ...x })
const task = (x: Partial<CloseTask>): CloseTask => ({ title: '할 일', status: '할 일', due_date: null, completed_at: null, ...x })
const facts = (x: Partial<CloseFacts> = {}): CloseFacts => ({ photos: 0, site: 0, contract: false, pins: 0, rooms: [], ...x })
const done = { status: '완료', start_date: '2026-11-01', end_date: '2026-11-30', drive_url: 'https://drive.google.com/x' }

test('점검 칸은 완료인데 마감 확인 전이거나, 진행 중인데 종료일이 지났을 때만 보인다', () => {
  assert.equal(closeoutDue(done, '2026-12-20'), 'done')
  assert.equal(closeoutDue({ ...done, closeout_at: '2026-12-01T00:00:00Z' }, '2026-12-20'), null)
  assert.equal(closeoutDue({ ...done, status: '진행' }, '2026-12-20'), 'ended')
  assert.equal(closeoutDue({ ...done, status: '진행', end_date: '2026-12-20' }, '2026-12-20'), null, '종료일 당일은 아직 아님')
  assert.equal(closeoutDue({ ...done, status: '진행', end_date: null }, '2026-12-20'), null)
  assert.equal(closeoutDue({ ...done, status: '문의', end_date: '2026-01-01' }, '2026-12-20'), null)
  assert.equal(closeoutDue({ ...done, status: 'NIC' }, '2026-12-20'), null)
  assert.equal(closeoutDue({ ...done, code: 'AR0000' }, '2026-12-20'), null, '경영업무 프로젝트는 대상이 아님')
  assert.equal(closeoutDue({ ...done, code: 'AR2611-06' }, '2026-12-20'), 'done')
})

test('항목마다 남은 것 · 확인됨 · 기록 없음을 가린다', () => {
  const items = closeoutItems({
    project: done,
    payments: [
      pay({ direction: '수금', status: '청구', amount: 22_000_000 }),
      pay({ direction: '수금', status: '완료', amount: 11_000_000, tax_invoice: '발행' }),
      pay({ direction: '지급', status: '완료', amount: 3_300_000, tax_invoice: '미발행' }),
      pay({ direction: '지급', status: '완료', amount: 500_000, tax_invoice: '미발행', card_paid: true }),
      pay({ direction: '지급', status: '완료', amount: 400_000, tax_invoice: '미발행', contract_type: '일용근로' }),
      pay({ direction: '지급', status: '취소', amount: 9_900_000 }),
      pay({ direction: '지급', status: '예정', amount: 7_000_000, is_estimate: true }),
    ],
    tasks: [task({ status: '완료' }), task({ status: '진행 중' })],
    facts: facts(),
  })
  const by = Object.fromEntries(items.map(i => [i.id, i]))
  assert.equal(by.receive.state, 'todo'); assert.equal(by.receive.amount, 22_000_000)
  assert.equal(by.pay.state, 'ok', '취소 · 예상 비용은 줄 돈으로 세지 않음')
  assert.equal(by.invoice.state, 'todo')
  assert.match(by.invoice.text, /발행 안 한 매출 1건 · 못 받은 매입 1건/, '카드 결제 · 일용근로는 계산서 대상이 아님')
  assert.equal(by.tasks.state, 'todo')
  assert.equal(by.photos.state, 'todo')
  assert.equal(by.contract.state, 'todo')
  assert.deepEqual(closeoutMissing(items).map(i => i.id), ['receive', 'invoice', 'tasks', 'photos', 'contract'])
  assert.equal(closeoutLine(items, 'ok'), '줄 돈')
})

test('자료가 없으면 기록 없음으로 따로 보이고, 다 끝났으면 남은 것이 없다', () => {
  const empty = closeoutItems({ project: { ...done, drive_url: null }, payments: [], tasks: [], facts: facts() })
  assert.ok(empty.every(i => i.state === 'na'))
  assert.equal(closeoutLine(empty, 'na'), '받을 돈 · 줄 돈 · 계산서 · 할 일 · 준공 사진 · 계약서')
  const all = closeoutItems({
    project: done,
    payments: [pay({ direction: '수금', status: '완료', tax_invoice: '발행' }), pay({ status: '완료', tax_invoice: '발행' })],
    tasks: [task({ status: '완료' })],
    facts: facts({ photos: 12, contract: true }),
  })
  assert.deepEqual(closeoutMissing(all), [])
  assert.equal(closeoutLine(all, 'ok'), '받을 돈 · 줄 돈 · 계산서 · 할 일 · 준공 사진 12개 · 계약서')
})

test('준공 사진 · 계약서 · 도면 핀 · 협업방은 사실대로만 남은 것으로 센다', () => {
  const run = (f: Partial<CloseFacts>, project: object = {}, payments: ClosePayment[] = []) => Object.fromEntries(closeoutMissing(closeoutItems({ project: { ...done, ...project }, payments, tasks: [], facts: facts(f) })).map(i => [i.room ?? i.id, i.text]))
  assert.deepEqual(run({ site: 40 }), { photos: '준공 사진 폴더에 사진이 없습니다 · 현장 사진 40개는 있음' })
  assert.deepEqual(run({}, { category: '콘텐츠' }), {}, '현장이 없는 콘텐츠는 준공 사진을 묻지 않음')
  assert.ok(run({ site: 3 }, { category: '콘텐츠' }).photos)
  assert.equal(run({ photos: 1 }, {}, [pay({ direction: '수금', status: '완료', tax_invoice: '발행' })]).contract, '계약서 자료가 없습니다')
  assert.deepEqual(run({ photos: 1, pins: 2, rooms: [{ id: 'r1', title: '[시험] 방' }, { id: 'r2', title: '[시험] 둘째 방' }] }), { pins: '해결하지 않은 핀 2개', r1: '아직 열려 있음 · [시험] 방', r2: '아직 열려 있음 · [시험] 둘째 방' })
})

test('계산서 때문에 저절로 만든 할 일은 계산서 줄과 두 번 세지 않는다', () => {
  const at = (origin_ref: string) => closeoutMissing(closeoutItems({ project: done, payments: [], tasks: [task({ origin_ref })], facts: facts({ photos: 1 }) })).map(i => i.id)
  assert.deepEqual([at('invoice:x'), at('docfix:x')], [[], ['tasks']])
})

test('내가 마감할 것: 담당에게, 담당이 없거나 그만뒀으면 관리자에게', () => {
  const active = new Set(['boss', 'me']), boss = { id: 'boss', role: 'admin' }, me = { id: 'me', role: 'member' }
  const who = (x: object) => [boss, me].filter(m => closeMine({ ...done, ...x }, m, active, '2026-12-20')).map(m => m.id)
  assert.deepEqual(who({ owner_id: 'me' }), ['me'])
  assert.deepEqual(who({ owner_id: null }), ['boss'])
  assert.deepEqual(who({ owner_id: 'gone' }), ['boss'])
  assert.deepEqual(who({ owner_id: 'me', closeout_at: '2026-12-01T00:00:00Z' }), [])
})

test('비워 둔 좋았던 점 · 바꿀 점은 저장하지 않고, 적은 것은 그대로 둔다', () => {
  assert.equal(tidyLessons('■ 기간\n· 2026.11.01\n■ 좋았던 점\n· \n■ 다음에 바꿀 점\n· '), '■ 기간\n· 2026.11.01')
  assert.equal(tidyLessons('■ 좋았던 점\n· 자재를 먼저 받음\n■ 다음에 바꿀 점\n· '), '■ 좋았던 점\n· 자재를 먼저 받음')
  assert.equal(tidyLessons('철수 인력을 하루 먼저 부를 것'), '철수 인력을 하루 먼저 부를 것')
  assert.equal(tidyLessons('■ 좋았던 점\n· \n■ 다음에 바꿀 점\n· '), '')
})

test('참고할 점 초안은 자료에서 채우고 금액은 넣지 않는다', () => {
  const text = lessonsDraft({
    project: done,
    payments: [
      pay({ category: '목공', payee: '가나목공' }), pay({ category: '목공', payee: '가나목공' }), pay({ category: '목공', payee: '다라목공' }),
      pay({ category: '노무비', payee: '홍길동' }), pay({ category: '운영비', payee: '식대' }), pay({ category: '전기', payee: '기타' }),
      pay({ direction: '수금', category: '광고주', payee: '발주처' }),
    ],
    tasks: [
      task({ title: '도면 확정', status: '완료', due_date: '2026-11-05', completed_at: '2026-11-09T03:00:00Z' }),
      task({ title: '추가 공사 1,200,000 협의', status: '완료', due_date: '2026-11-05', completed_at: '2026-11-08T03:00:00Z' }),
      task({ title: '철수', status: '완료', due_date: '2026-11-30', completed_at: '2026-11-30T03:00:00Z' }),
    ],
    logs: [
      { log_date: '2026-11-03', content: '현장 실측 진행', user_id: 'u1' },
      { log_date: '2026-11-12', content: '조명 위치 변경 요청으로 재시공', user_id: 'u2' },
      { log_date: '2026-11-13', content: '추가 공사 1,200,000 협의', user_id: 'u1' },
    ],
    nameOf: id => ({ u1: '김하나', u2: '이두리' })[id] ?? '',
  })
  assert.match(text, /■ 기간\n· 2026\.11\.01 ~ 2026\.11\.30 \(30일\)/)
  assert.match(text, /· 목공: 가나목공 · 다라목공/)
  assert.doesNotMatch(text, /노무비|운영비|홍길동|발주처|전기/)
  assert.match(text, /끝낸 할 일 3건 · 그중 기한을 넘겨 끝낸 일 2건/)
  assert.match(text, /늦어진 일: 도면 확정 \(4일\)/)
  assert.match(text, /기록 3건 \(11\.03 ~ 11\.13\) · 적은 사람 김하나 · 이두리/)
  assert.match(text, /눈여겨볼 기록 11\.12: 조명 위치 변경 요청으로 재시공/)
  assert.doesNotMatch(text, /1,200,000/, '금액이 적힌 일지 줄과 할 일은 옮기지 않음')
  assert.match(text, /■ 좋았던 점\n· \n■ 다음에 바꿀 점\n· $/)
  assert.ok(text.length <= 2000)
})
