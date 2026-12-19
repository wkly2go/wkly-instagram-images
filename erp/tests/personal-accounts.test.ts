import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { matches, pickAccounts, sinceDate, type PersonalAccount } from '../supabase/functions/agent-chat/personal.ts'

const chat = readFileSync(new URL('../supabase/functions/agent-chat/index.ts', import.meta.url), 'utf8')
const sql = readFileSync(new URL('../supabase/migrations/20261220090000_personal_accounts.sql', import.meta.url), 'utf8')
const list: PersonalAccount[] = [
  { id: 'a1', provider: 'google', email: 'me@gmail.com', label: '개인' },
  { id: 'a2', provider: 'google', email: 'family@gmail.com', label: null },
  { id: 'a3', provider: 'naver', email: 'me@naver.com', label: '네이버' },
]

test('pickAccounts: empty / all → every account, filter by provider, email, label, id', () => {
  assert.equal(pickAccounts(list, '').length, 3)
  assert.equal(pickAccounts(list, 'all', 'google').length, 2)
  assert.deepEqual(pickAccounts(list, 'ME@GMAIL.COM').map(a => a.id), ['a1'])
  assert.deepEqual(pickAccounts(list, '네이버').map(a => a.id), ['a3'])
  assert.deepEqual(pickAccounts(list, 'family').map(a => a.id), ['a2'])
  assert.equal(pickAccounts(list, 'nobody').length, 0)
})

test('sinceDate gives IMAP date and matches needs every word', () => {
  assert.equal(sinceDate(1, Date.UTC(2026, 11, 20, 3)), '19-Dec-2026')
  assert.ok(matches('견적서 보내드립니다 kim@x.com', '견적 kim'))
  assert.ok(!matches('견적서', '견적 계약'))
  assert.ok(matches('아무거나', ''))
})

test('personal content stays in the owner 1:1 chat', () => {
  assert.match(chat, /async function myAccounts\(ctx: Ctx\)[\s\S]{0,80}if \(!moneyOk\(ctx\)\) return \[\]/)
  assert.match(chat, /case 'personal_mail': \{\s*if \(!moneyOk\(ctx\)\)/)
  assert.match(chat, /개인 계정\(2026-12-20/)
  // secrets only through service_role functions; screen RPCs never return secrets
  assert.match(sql, /grant execute on function public\.personal_account_save[^;]*personal_account_secret\(uuid\)[^;]*to service_role;/)
  assert.doesNotMatch(sql.slice(sql.indexOf('function public.my_personal_accounts')), /decrypted_secret/)
  assert.doesNotMatch(sql, /\bdelete from\b/i)
})
