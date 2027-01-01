import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { daysLeft, docPath, driveWanted, docsFilter, docsGrouped, defaultGroups, docsOfTab, groupsOfTab, looksLikePlan, money, subGroup, subProblem, subTotal, type CompanyDoc, type CompanySub } from '../src/lib/companyRules.ts'
import { docToDownload, docsShown, pairFor, sameKindFile, swapFile } from '../src/lib/companyPairs.ts'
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

test('사업계획서는 형식과 상관없이 한 묶음에만 모이고, 그 묶음이 없으면 형식대로 보인다', () => {
  const d = (id: string, category: string, file_name: string, admin_only = true) => ({ id, title: id, category, file_name, admin_only, kind: '자료', mime: '', created_at: '2027-01-01T01:00:00Z' }) as CompanyDoc
  // 팀 공개 사업계획서는 잠긴 폴더에 저절로 들어가지 않는다 (2027-01-02)
  const docs = [d('a', '사업계획서', 'a.pdf'), d('b', ' 사업계획서 ', 'b.xlsx'), d('c', '사업계획서', 'c.pdf', false)]
  const look = (g?: ReturnType<typeof defaultGroups>) => docsGrouped(docs, undefined, g).map(x => `${x.group.name}:${x.docs.map(y => y.id).join('')}`)
  assert.deepEqual(look(), ['PDF:c', '사업계획서:ab'])
  assert.deepEqual(look(defaultGroups().filter(g => g.auto !== '사업계획서')), ['PDF:ac', '문서 파일:b'])
})

test('양식은 따로 둔 탭에만 · 사진 묶음은 보이지 않고 사진은 문서 파일로', () => {
  const docs = [{ kind: '자료' as const, id: 1 }, { kind: '양식' as const, id: 2 }]
  assert.deepEqual([docsOfTab(docs, 'docs'), docsOfTab(docs, 'forms')].map(x => x.map(d => d.id)), [[1], [2]])
  const rows = ['PDF', '사진', null].flatMap(auto => ['docs', 'forms', 'plans'].map(tab => ({ id: `${tab}-${auto}`, tab, auto, name: auto ?? '내 묶음', sort: 1 })))
  assert.deepEqual(groupsOfTab(rows, 'forms').map(g => g.id), ['forms-PDF', 'forms-null'])
  const pic = { id: 'p', title: 'p', category: '', file_name: 'p.jpg', kind: '양식', mime: 'image/jpeg', created_at: '2027-01-01T01:00:00Z' } as CompanyDoc
  assert.deepEqual(docsGrouped([pic], undefined, defaultGroups('forms')).map(g => g.group.name), ['문서 파일'])
})

test('사업계획서 · IR 파일만 올릴 때 관리자만 보기를 미리 고른다', () => {
  assert.ok(looksLikePlan(['2027 사업계획서.pdf', 'WKLY_IR_2027.pdf']) && looksLikePlan(['사업계획서.pdf'.normalize('NFD')]))
  for (const n of [[], ['견적서.pdf'], ['사업계획서.pdf', '견적서.pdf'], ['FIRE.pdf', 'Hair.pdf']]) assert.ok(!looksLikePlan(n), n.join())
})

test('효과 버전과 PDF 는 다른 묶음, 묶음 안 차례는 서로 같음', () => {
  const d = (title: string, file_name: string, category = '포트폴리오', created_at = '2026-12-27T01:00:00Z') => ({ title, file_name, category, kind: '자료', mime: '', created_at }) as CompanyDoc
  const got = docsGrouped([d('다', 'c.pdf'), d('가', 'a.pdf'), d('다, 효과', 'c.web.zip'), d('가, 효과', 'a.web.zip'), d('소개서', 's.pdf', '회사 소개서'), d('새 것', 'n.pdf', '포트폴리오', '2026-12-28T01:00:00Z'), d('견적', 'e.xlsx', '견적서')])
  assert.deepEqual(got.map(g => [g.group.name, g.docs.map(x => x.title)]), [['움직이는 효과 버전', ['가, 효과', '다, 효과']], ['PDF', ['새 것', '가', '다', '소개서']], ['문서 파일', ['견적']]])
})

test('효과 버전과 PDF 는 이름으로 짝을 짓고, 카드는 효과 버전 하나 · 내려받기는 PDF', () => {
  const d = (id: string, file_name: string, o: Partial<CompanyDoc> = {}): CompanyDoc => ({ id, kind: '자료', category: '포트폴리오', company: '더위클리', title: id, note: '', file_path: 'team/x', file_name, file_size: 1, mime: '', admin_only: false, created_by: null, created_at: '2026-12-27T01:00:00Z', ...o })
  const web = d('w', '포트폴리오 (누끼, 효과).web.zip'), pdf = d('p', '포트폴리오 (누끼).pdf'), other = d('o', '포트폴리오 (매거진).pdf')
  assert.equal(pairFor(web, [web, pdf, other])?.id, 'p'); assert.equal(pairFor(pdf, [web, pdf, other])?.id, 'w')
  assert.equal(pairFor(web, [web, pdf, d('p2', '포트폴리오 (누끼).pdf')]), null) // 둘이면 짐작하지 않음
  assert.equal(pairFor(web, [web, { ...pdf, admin_only: true }]), null); assert.equal(pairFor(other, [web, pdf, other]), null)
  const on = { ...web, pdf_doc_id: 'p' }, all = [on, pdf, other]
  assert.equal(pairFor(d('p3', '포트폴리오 (누끼).pdf'), all), null)
  assert.deepEqual(docsShown(all).map(x => x.id), ['w', 'o']); assert.equal(docToDownload(on, all).id, 'p'); assert.equal(docToDownload(other, all).id, 'o')
  assert.ok(sameKindFile('a.web.zip', 'b.WEB.ZIP') && !sameKindFile('a.web.zip', 'b.zip') && !sameKindFile('a.pdf', 'b.web.zip'))
})

test('파일 바꾸기: 새 파일과 줄이 바뀐 뒤에만 예전 파일을 지우고, 권한이 없으면 새 파일을 치운다', async () => {
  const doc = { id: 'w', file_name: 'a.web.zip', file_path: 'team/old.web.zip', admin_only: false } as CompanyDoc
  const run = async (rows: { id: string }[]) => {
    const log: string[] = []
    const q = { eq: () => q, select: async () => { log.push('row'); return { data: rows, error: null } } }
    const sb = { storage: { from: () => ({ upload: async () => { log.push('up'); return { error: null } }, remove: async (p: string[]) => { log.push(p[0] === doc.file_path ? 'rm old' : 'rm new') } }) }, from: () => ({ update: () => q }) }
    const r = await swapFile(sb as never, doc, new File(['x'], 'b.web.zip'), async () => { log.push('drive') }).then(x => x.drive, (e: Error) => e.message)
    return [r, log.join()]
  }
  assert.deepEqual(await run([{ id: 'w' }]), [true, 'up,row,rm old,drive'])
  assert.deepEqual(await run([]), ['올린 사람이나 관리자만 바꿀 수 있습니다.', 'up,row,rm new'])
  await assert.rejects(swapFile({} as never, doc, new File(['x'], 'b.pdf'), async () => undefined), /같은 형식/)
})
