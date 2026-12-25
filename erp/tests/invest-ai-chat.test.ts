import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { soloAgent, visiblePeople } from '../supabase/functions/agent-chat/solo.ts'

const chat = readFileSync(new URL('../supabase/functions/agent-chat/index.ts', import.meta.url), 'utf8')
const person = (id: string, role = 'member', is_agent = false, active = true) => ({ id, role, is_agent, active })
const ceo = person('ceo', 'admin'), staff = person('staff'), sec = person('sec', 'member', true), staffSec = person('staffSec', 'member', true)
const expert = person('expert', 'member', true), hq = person('hq', 'member', true)
const all = [expert, ceo, staff, sec, staffSec, hq]
const secretaries = new Map([['sec', 'ceo'], ['staffSec', 'staff']])
const adminOnly = new Set(['expert'])
const solo = (m: string[] | null, who: typeof ceo) => soloAgent(m, who, all, secretaries, adminOnly)

test('투자유치 AI 는 관리자와의 1:1 에서만 답한다', () => {
  assert.deepEqual(solo(['ceo', 'expert'], ceo), { agent: expert, kind: 'expert' })
  assert.deepEqual(solo(['staff', 'expert'], staff), { silent: true })
  assert.deepEqual(solo(null, ceo), {})
  assert.deepEqual(solo(['ceo', 'staff', 'expert'], ceo), {})
  assert.deepEqual(solo(['ceo', 'expert'], person('ceo', 'admin', false, false)), { silent: true })
})

test('개인 비서와 총괄은 앞과 같다', () => {
  assert.deepEqual(solo(['ceo', 'sec'], ceo), { agent: sec, kind: 'secretary' })
  assert.deepEqual(solo(['ceo', 'staffSec'], ceo), {})
  assert.deepEqual(solo(['staff', 'hq'], staff), {})
})

test('다른 팀원의 AI 는 투자유치 AI 를 모른다', () => {
  const ids = (who: typeof ceo, self?: string) => visiblePeople(all, who, secretaries, adminOnly, self).map(p => p.id)
  assert.deepEqual(ids(staff, 'staffSec'), ['ceo', 'staff', 'staffSec', 'hq'])
  assert.deepEqual(ids(ceo, 'sec'), ['expert', 'ceo', 'staff', 'sec', 'hq'])
})

test('여러 사람이 보는 방 · 팀원의 지시에서는 나서지 않는다', () => {
  assert.match(chat, /const agents = people\.filter\(p => p\.is_agent && p\.active && !adminOnly\.has\(p\.id\)\)/)
  assert.match(chat, /if \(expert && !\(requester\.role === 'admin'[\s\S]{0,120}status: '보류'/)
})

test('전용 지침: 회사 숫자는 자료에 있는 것만 · 연락은 하지 않음', () => {
  const p = chat.slice(chat.indexOf('function expertPrompt'), chat.indexOf('function customPrompt'))
  assert.match(p, /자료에 없어 모릅니다/)
  assert.match(p, /메일 · 투자자 연락 · 신청 · 제출은 하지 않는다/)
  assert.match(chat, /if \(c && isGovExpert\(ctx\)\) return expertPrompt\(ctx, c\)/)
})
