import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { daysLeft, docPath, driveWanted, docsFilter, money, monthlyTotals, subProblem, type CompanyDoc, type CompanySub } from '../src/lib/companyRules.ts'

const sub = (o: Partial<CompanySub>): CompanySub => ({ id: 'x', name: 'A', company: '공통', plan: '', amount: 0, currency: 'KRW', cycle: '월', renew_on: null, account: '', pay_with: '', used_by: '', url: '', memo: '', active: true, updated_at: '', ...o })

test('totals are per currency, yearly plans count a twelfth, ended ones are left out', () => {
  const t = monthlyTotals([sub({ amount: 12000 }), sub({ amount: 120000, cycle: '연' }), sub({ amount: 20, currency: 'USD' }), sub({ amount: 99999, active: false }), sub({ amount: 5, cycle: '기타' })])
  assert.equal(t.KRW, 22000); assert.equal(t.USD, 20); assert.equal(t.yearlyKRW, 264000); assert.equal(t.active, 4); assert.equal(t.other, 1)
  assert.equal(money(1490454.5, 'KRW'), '1,490,455원'); assert.equal(money(20, 'USD'), '$20.00')
})

test('days left and what must not be typed in', () => {
  assert.equal(daysLeft('2026-12-02', '2026-11-29'), 3); assert.equal(daysLeft('2026-11-28', '2026-11-29'), -1); assert.equal(daysLeft(null, '2026-11-29'), null)
  assert.match(subProblem(sub({ name: '' }))!, /이름/)
  assert.match(subProblem(sub({ account: 'a@b.c 비밀번호 1234' }))!, /비밀번호/)
  assert.match(subProblem(sub({ pay_with: '4111 1111 1111 1111' }))!, /카드/)
  assert.equal(subProblem(sub({ pay_with: '법인카드 끝 4417', account: 'info@example.com' })), null)
})

test('files land in the folder that matches who may see them', () => {
  assert.match(docPath(true, '사업자등록증.PDF', 'abc', 1), /^admin\/1-abc\.pdf$/)
  assert.match(docPath(false, '이름없음', 'abc', 1), /^team\/1-abc\.bin$/)
  const d = (o: Partial<CompanyDoc>): CompanyDoc => ({ id: 'd', kind: '자료', category: '', company: '공통', title: 't', note: '', file_path: 'team/x', file_name: 'f.pdf', file_size: 1, mime: '', admin_only: false, created_by: null, created_at: '', ...o })
  const docs = [d({ title: '견적서 양식', kind: '양식', company: '아트리어' }), d({ title: '회사 소개서', company: '더위클리' })]
  assert.equal(docsFilter(docs, { kind: '양식', company: '전체', q: '' }).length, 1)
  assert.equal(docsFilter(docs, { kind: '전체', company: '더위클리', q: '소개' }).length, 1)
  const sql = readFileSync(new URL('../supabase/migrations/20261129020000_company_library.sql', import.meta.url), 'utf8')
  assert.match(sql, /company_subscriptions_admin[\s\S]+is_admin\(\)/)
  assert.match(sql, /name like 'admin\/%' and \(select public\.is_admin\(\)\)/)
  assert.match(sql, /not admin_only or \(select public\.is_admin\(\)\)/)
  assert.doesNotMatch(sql, /password|비밀번호 text/i)
})

test('드라이브 저장 대상: 팀원 모두 보는 자료 중 아직 드라이브에 없는 것만', () => {
  assert.equal(driveWanted({ admin_only: false, drive_file_id: null }), true)
  assert.equal(driveWanted({ admin_only: false, drive_file_id: 'f1' }), false)
  assert.equal(driveWanted({ admin_only: true, drive_file_id: null }), false)
})
