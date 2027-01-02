// 비서가 모든 메뉴를 설명하고, 적힌 일만 대신 한다 (2027-01-02)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEEDS, deedAsk, explainDeeds, menuKey, menusIn } from '../supabase/functions/agent-chat/deeds.ts'
import { match } from '../supabase/functions/agent-chat/quick.ts'
import { type Look, runRule } from '../supabase/functions/agent-chat/quickRun.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
const fn = read('../supabase/functions/agent-chat/index.ts')
const tabs = [...read('../src/components/Shell.tsx').split('export const TABS')[1].split('\n]')[0].matchAll(/\{ key: '(\w+)', label: '([^']+)', path: '([^']+)'(, admin: true)?/g)].map(m => ({ key: m[1], label: m[2], path: m[3], admin: !!m[4] }))
const block = (name: string) => fn.split(new RegExp(`const ${name}: Anthropic\\.Tool(?:\\[\\])? = `))[1].split(/\n[\]}]/)[0]
const inside = (name: string) => new Set([...block(name).matchAll(/name: '([a-z_]+)'/g)].map(m => m[1]))
const look = (o: Partial<Look> = {}): Look => ({ run: async () => { throw new Error('자료를 읽지 않아야 함') }, today: '2027-01-02', me: { id: 'u', name: '담당자' }, admin: false, ceo: false, ads: async () => [], spend: async () => null, ...o })
const ask = async (q: string, o?: Partial<Look>) => { const m = match(q); assert.equal(m?.intent, 'deeds', q); return await runRule(m!, look(o)) }

test('every menu is explained, with the same name, address and admin mark as the menu itself', () => {
  assert.ok(tabs.length >= 27)
  assert.deepEqual(Object.entries(DEEDS).map(([key, m]) => ({ key, label: m.label, path: m.path, admin: !!m.admin })).sort((a, b) => a.key.localeCompare(b.key)), tabs.sort((a, b) => a.key.localeCompare(b.key)))
  for (const [k, m] of Object.entries(DEEDS)) assert.ok(m.what && m.self.length, k)
})
test('only tools that exist are promised, and the ones kept for the owner are marked so', () => {
  const boss = new Set([...inside('CEO_TOOLS'), ...inside('POWER_TOOLS'), 'gov_read'])
  for (const [k, m] of Object.entries(DEEDS)) for (const x of m.deeds) {
    assert.match(fn, new RegExp(`name: '${x.tool}'`), `${k}: ${x.tool}`)
    assert.equal(!!x.boss, boss.has(x.tool), `${k}: ${x.tool}`)
    if (/초안/.test(x.say)) assert.equal(x.how, 'draft', x.say)
  }
})
test('a teammate asks in plain words and gets the answer without an AI or a look at any record', async () => {
  for (const t of tabs.filter(t => !t.admin)) assert.match((await ask(deedAsk(t.label)))!, new RegExp(`^${t.label}: `), t.label)
  const p = (await ask('프로젝트에서 뭐 해 줄 수 있어?'))!
  assert.match(p, /말씀하시면 바로 하는 일/); assert.match(p, /화면에서 직접 하시는 일/); assert.match(p, /\]\(https:\/\/wkly-erp\.pages\.dev\/projects\)/); assert.doesNotMatch(p, /임대료/)
  assert.match((await ask('드라이브 화면 설명해 줘'))!, /^드라이브: /)
  assert.match((await ask('너는 뭐 할 수 있어'))!, /메뉴마다 이렇게/)
})
test('owner-only and admin-only work is not shown to others', async () => {
  const all = (await ask('뭐 할 수 있어'))!
  for (const w of ['입출금 장부', '정부지원사업', '받을 돈', '관리:']) assert.ok(!all.includes(w), w)
  assert.equal(await ask('입출금 장부에서 뭐 할 수 있어'), null)
  assert.match((await ask('입출금 장부에서 뭐 할 수 있어', { admin: true, ceo: true }))!, /받을 돈/)
  assert.doesNotMatch((await ask('프로젝트에서 뭐 할 수 있어', { admin: true }))!, /임대료/)
  assert.deepEqual(menusIn('입출금 장부 어떻게 써', { admin: false, ceo: false }), [])
  assert.equal(menusIn('드라이브 쓰는 법', { admin: false, ceo: false })[0].menu, '드라이브')
})
test('anything that is not a menu is left to the assistant', async () => {
  assert.equal(await ask('제주도에서 뭐 할 수 있어'), null)
  for (const q of ['이 화면 설명해 줘', '이 계약서 설명해 줘', '그거에서 뭐 할 수 있어', '프로젝트에서 뭐 해야 돼', '회의에서 뭐 했어']) assert.notEqual(match(q)?.intent, 'deeds', q)
  assert.equal(menuKey('업무 근태'), 'team'); assert.equal(menuKey('없는 메뉴'), null); assert.ok(explainDeeds(null, { admin: true, ceo: true }))
})
