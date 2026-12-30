import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { candidates, defaultProject, domainOf, linkReason, liveRules, searchSenders, senderTotals, uniqueSubjects, type SenderRule } from '../src/lib/mailSenders.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

test('subjects: reply and forward prefixes count once, newest first', () => {
  assert.deepEqual(uniqueSubjects(['RE: 일정 확인', '일정 확인', 'Fwd: 견적', '전달: 견적', '  ', '사진']), ['RE: 일정 확인', 'Fwd: 견적', '사진'])
  assert.deepEqual(uniqueSubjects(null), [])
  assert.deepEqual(uniqueSubjects(['a', 'b', 'c', 'd'], 2), ['a', 'b'])
})

test('default project: page choice, then server hint, only if the project still exists', () => {
  const known = new Set(['p1', 'p2'])
  assert.equal(defaultProject({ suggest_project: 'p2' }, known, 'p1'), 'p1')
  assert.equal(defaultProject({ suggest_project: 'p2' }, known, 'gone'), 'p2')
  assert.equal(defaultProject({ suggest_project: 'gone' }, known), '')
  assert.equal(defaultProject({ suggest_project: null }, known), '')
})

test('candidates: only existing projects, once, at most three', () => {
  assert.deepEqual(candidates({ maybe: ['a', 'x', 'a', 'b', 'c', 'd'] }, new Set(['a', 'b', 'c', 'd'])), ['a', 'b', 'c'])
  assert.deepEqual(candidates({ maybe: null }, new Set()), [])
})

test('link reason: evidence for name and address, nothing for old or skipped mails', () => {
  assert.equal(linkReason({ link_how: 'name', link_why: '가나다, 도면' }), '이름: 가나다, 도면')
  assert.equal(linkReason({ link_how: 'thread', link_why: '같은 대화' }), '같은 대화')
  assert.equal(linkReason({ link_how: 'skip', link_why: '광고' }), '')
  assert.equal(linkReason({}), '')
})

test('search, totals and live rules', () => {
  const list = [
    { addr: 'a@brand.co', name: '김담당', client_name: '브랜드', subjects: ['견적 요청'], n: 3 },
    { addr: 'b@vendor.kr', name: null, client_name: null, subjects: ['시공 일정'], n: 2 },
  ]
  assert.deepEqual(searchSenders(list, '시공').map(s => s.addr), ['b@vendor.kr'])
  assert.deepEqual(searchSenders(list, '브랜드').map(s => s.addr), ['a@brand.co'])
  assert.equal(searchSenders(list, ' ').length, 2)
  assert.deepEqual(senderTotals(list), { senders: 2, mails: 5 })
  assert.equal(domainOf('a@brand.co'), 'brand.co')
  const r = (addr: string, action: SenderRule['action'], at: string): SenderRule => ({ addr, action, project_id: null, updated_at: at, created_by: null })
  assert.deepEqual(liveRules([r('x@a', 'none', '3'), r('y@a', 'ignore', '1'), r('z@a', 'project', '2')]).map(x => x.addr), ['z@a', 'y@a'])
})

test('migration: rules apply only after the automatic ones, past mails are re-linked without waking the contact trigger', () => {
  const sql = read('../supabase/migrations/20261220160000_mail_sender_rules.sql')
  assert.doesNotMatch(sql, /\bdrop\s+(table|function|view|index|trigger|schema|policy)|\bdelete\s+from\b|cron\.unschedule/i)
  assert.match(sql, /revoke all on table public\.mail_sender_rules from anon/)
  assert.match(sql, /revoke insert, update, delete on table public\.mail_sender_rules from authenticated/)
  assert.match(sql, /using \(\(select public\.is_active_member\(\)\)\)/)
  // 상대 규칙은 자동 규칙으로 못 붙였을 때만 · 손으로 고친 것(overrides)보다 앞
  const patch = sql.slice(sql.indexOf('$b$'), sql.lastIndexOf('$b$'))
  assert.match(patch, /if cardinality\(new\.project_ids\) = 0 then/)
  assert.ok(patch.indexOf('mail_sender_rules') < patch.indexOf('mail_apply_overrides'))
  assert.match(sql, /if d2 = d then raise exception/)
  // 지난 메일 다시 맞추기는 subject 로 (synced_at 은 연락처 후보 트리거를 깨움)
  assert.match(sql, /update public\.mail_index m set subject = m\.subject/)
  assert.doesNotMatch(sql, /set synced_at/)
  // 거래 메일 정의는 능력 지표와 같은 목록
  const cap = read('../supabase/migrations/20261119212000_capability_score.sql')
  for (const d of ['redditmail.com', 'hometax.go.kr', 'facebookmail.com', 'apple.com']) { assert.ok(sql.includes(`'${d}'`), d); assert.ok(cap.includes(`'${d}'`), d) }
  for (const fn of ['mail_unlinked_senders(integer)', 'mail_sender_rule_set(text, text, uuid)']) {
    assert.ok(sql.includes(`revoke all on function public.${fn} from public, anon`), fn)
    assert.ok(sql.includes(`grant execute on function public.${fn} to authenticated`), fn)
  }
  assert.match(sql, /v_addr like '%@thewklyn\.com'/)
})

test('page is reachable from the project mail tools and uses the api', () => {
  assert.match(read('../src/App.tsx'), /'\/mail-links': MailLinks/)
  assert.match(read('../src/components/ProjectMails.tsx'), /to=\{`\/mail-links\?project=\$\{project\.id\}`\}/)
  const page = read('../src/pages/MailLinks.tsx')
  assert.match(page, /api\.setSenderRule\(s\.addr, 'project', projectId\)/)
  assert.match(page, /api\.setSenderRule\(s\.addr, 'ignore'\)/)
  assert.match(page, /<ProjectOptions projects=/)
  const css = read('../src/pages/MailLinks.css')
  assert.doesNotMatch(css, /overflow-wrap:\s*anywhere|word-break:\s*break-(all|word)|overflow-x:\s*auto|#[0-9a-f]{3,6}\b|box-shadow/i)
})
