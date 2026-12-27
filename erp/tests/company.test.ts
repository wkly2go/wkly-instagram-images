import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { daysLeft, docPath, driveWanted, docsFilter, docsGrouped, docsOfTab, money, subGroup, subProblem, subTotal, type CompanyDoc, type CompanySub } from '../src/lib/companyRules.ts'
import { accountUrl, cancelGuide, endFields, safeSubUrl } from '../src/lib/subLinks.ts'

const sub = (o: Partial<CompanySub>): CompanySub => ({ id: 'x', name: 'A', company: '공통', plan: '', amount: 0, currency: 'KRW', cycle: '월', renew_on: null, account: '', pay_with: '', used_by: '', url: '', memo: '', active: true, updated_at: '', ...o })

test('monthly, yearly, free and unknown subscriptions are kept apart and summed on their own', () => {
  assert.equal(subGroup(sub({})), '월 구독'); assert.equal(subGroup(sub({ cycle: '연', check_note: '금액 확인' })), '연간 구독')
  assert.equal(subGroup(sub({ cycle: '기타', check_note: '주기 확인' })), '확인 필요'); assert.equal(subGroup(sub({ cycle: '기타' })), '그 밖')
  assert.equal(subGroup(sub({ cycle: '구입' })), '구입한 프로그램'); assert.equal(subGroup(sub({ cycle: '구입', active: false })), '해지')
  assert.equal(subGroup(sub({ name: '[계정] 사진 채널', cycle: '기타' })), '무료')
  assert.equal(subGroup(sub({ name: '[계정] 코드', cycle: '기타', check_note: '요금제 확인' })), '확인 필요')
  assert.equal(subGroup(sub({ active: false, cycle: '연' })), '해지')
  assert.deepEqual(subTotal([sub({ amount: 120000, cycle: '연' }), sub({ amount: 20, currency: 'USD', cycle: '연' }), sub({ cycle: '연' })]), { KRW: 120000, USD: 20, blank: 1 })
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

test('구독 계정 · 해지 주소: https 만 열고, 확인한 곳만 해지 순서를 안내', () => {
  assert.equal(safeSubUrl('figma.com/files'), 'https://figma.com/files')
  for (const bad of ['javascript:alert(1)', 'http://a.com', 'https://id:pw@a.com', 'data:text/html,x', '', '메모']) assert.equal(safeSubUrl(bad), null, bad)
  assert.match(subProblem(sub({ url: 'javascript:alert(1)' }))!, /https/)
  // 같은 어도비라도 팀 플랜과 개인 플랜은 해지 화면이 다름
  assert.equal(cancelGuide(sub({ name: 'Adobe Creative Cloud Pro', url: 'https://adminconsole.adobe.com' }))!.open, 'https://adminconsole.adobe.com/account')
  assert.equal(cancelGuide(sub({ name: 'Adobe Creative Cloud (네이버 계정)', url: 'https://account.adobe.com/plans' }))!.open, 'https://account.adobe.com/plans')
  for (const name of ['Supabase (wkly-erp)', 'Google Workspace Business Plus', 'thewklyn.com 도메인 (Squarespace · Google 결제)', 'Google Cloud Platform & APIs']) assert.ok(cancelGuide(sub({ name }))!.danger, name)
  assert.equal(cancelGuide(sub({ name: '모르는 도구', url: 'https://a.com' })), null)
  assert.equal(accountUrl(sub({ name: '모르는 도구', url: 'https://a.com/x' })), 'https://a.com/x')
  assert.equal(accountUrl(sub({ name: '모르는 도구' })), null)
  assert.equal(accountUrl(sub({ name: 'Claude Pro' })), 'https://claude.ai/settings/billing')
})

test('해지로 적기: 남은 기간은 쓰는 중으로 두고 다음 결제 알림은 멈춤', () => {
  assert.deepEqual(endFields('2027-01-27', '2026-12-25'), { active: true, ends_on: '2027-01-27', renew_on: null })
  assert.equal(endFields('2026-12-25', '2026-12-25').active, false)
})

test('a business plan file shows only in the plans tab, never in both', () => {
  const docs = [{ category: '사업계획서' }, { category: ' 사업계획서 ' }, { category: '포트폴리오' }, { category: '' }]
  assert.equal(docsOfTab(docs, true).length, 2)
  assert.deepEqual(docsOfTab(docs, false), [{ category: '포트폴리오' }, { category: '' }])
})

test('효과 버전과 PDF 는 다른 묶음, 묶음 안 차례는 서로 같음', () => {
  const d = (title: string, file_name: string, category = '포트폴리오', created_at = '2026-12-27T01:00:00Z') => ({ title, file_name, category, kind: '자료', mime: '', created_at }) as CompanyDoc
  const got = docsGrouped([d('다', 'c.pdf'), d('가', 'a.pdf'), d('다, 효과', 'c.web.zip'), d('가, 효과', 'a.web.zip'), d('소개서', 's.pdf', '회사 소개서'), d('새 것', 'n.pdf', '포트폴리오', '2026-12-28T01:00:00Z'), d('견적', 'e.xlsx', '견적서')])
  assert.deepEqual(got.map(g => [g.group, g.docs.map(x => x.title)]), [['움직이는 효과 버전', ['가, 효과', '다, 효과']], ['PDF', ['새 것', '가', '다', '소개서']], ['문서 파일', ['견적']]])
})
