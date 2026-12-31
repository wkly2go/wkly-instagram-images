// 메일에서 찾은 담당자: 잇는 순서 · 거래처 묻기 · 메일 주소 (2026-12-31) — 이름과 주소는 모두 지어낸 것
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { clientByName, connectSuggestion, needsClient, setProjectClient, suggestMeta, suggestName, type ContactSuggestion } from '../src/lib/contactSuggest.ts'
import { gmailComposeUrl } from '../src/lib/links.ts'
import type { Client, Contact, Project } from '../src/lib/types'

const s = (more: Partial<ContactSuggestion> = {}): ContactSuggestion => ({ project_id: 'p1', email: 'new@gaon.example', name: '한가온', n: 6, received: 4, sent: 2, last_at: '2026-12-27T16:30:00Z', contact_id: null, contact_name: null, client_id: null, client_name: null, ...more })
function fake(clients: Client[] = [], contacts: Contact[] = []) {
  const did: string[] = []
  const project = { id: 'p1', client_id: null as string | null }
  return { did, project, clients, contacts, api: {
    listClients: async () => clients, listContacts: async () => contacts,
    saveClient: async (c: Partial<Client>) => { const x = { id: `k${clients.length + 1}`, ...c } as Client; clients.push(x); did.push(`client ${c.name}`); return x },
    saveContact: async (c: Partial<Contact>) => { const x = { id: `c${contacts.length + 1}`, ...c } as Contact; contacts.push(x); did.push(`contact ${c.name}@${c.client_id}`); return x },
    saveProject: async (p: Partial<Project>) => { project.client_id = p.client_id ?? null; did.push(`project ${p.client_id}`); return p as Project },
    linkProjectContact: async (_: string, id: string) => { did.push(`link ${id}`) },
  } }
}
const K = (id: string, name: string) => ({ id, name }) as Client
const C = (id: string, email: string, client_id: string) => ({ id, name: '원래이름', email, client_id }) as Contact

test('이름 · 통수 · 마지막 날짜(한국)', () => {
  assert.equal(suggestMeta(s()), '6통 · 마지막 12.28')
  assert.equal(suggestMeta(s({ last_at: null })), '6통')
  assert.equal(suggestName(s({ name: null })), 'new')
  assert.equal(suggestName(s({ contact_name: '원래이름' })), '원래이름')
})

test('이미 있는 연락처는 잇고, 프로젝트에 거래처가 없으면 그 사람의 거래처로', async () => {
  const f = fake([K('k1', '가온상사')], [C('c1', 'New@gaon.example ', 'k1')])
  await connectSuggestion(f.api, f.project, s({ contact_id: 'c1' }))
  assert.deepEqual(f.did, ['project k1', 'link c1'])
  const g = fake([K('k1', '가온상사')], [C('c1', 'new@gaon.example', 'k1')])
  await connectSuggestion(g.api, { id: 'p1', client_id: 'k9' }, s({ contact_id: 'c1' }))
  assert.deepEqual(g.did, ['link c1'], '있는 거래처는 바꾸지 않음')
})

test('같은 메일을 쓰는 연락처가 둘이면 화면에 보인 그 사람을 잇는다', async () => {
  const f = fake([], [C('old', 'new@gaon.example', 'kX'), C('right', 'new@gaon.example', 'kA')])
  await connectSuggestion(f.api, f.project, s({ contact_id: 'right', client_id: 'kA' }))
  assert.deepEqual(f.did, ['project kA', 'link right'])
})

test('메일에서 다시 찾는 것은 누른 뒤에만 — 다른 저장(version)마다 부르지 않음', () => {
  const src = readFileSync(new URL('../src/components/ContactSuggest.tsx', import.meta.url), 'utf8')
  const calls = [...src.matchAll(/api\.listContactSuggestions\([^\n]*\n?/g)].map(m => m[0])
  assert.equal(calls.length, 2)
  for (const c of calls) assert.doesNotMatch(c, /version/)
})

test('새 사람은 프로젝트의 거래처 아래에 만들고, 거래처가 없으면 물은 이름으로', async () => {
  const f = fake()
  await connectSuggestion(f.api, { id: 'p1', client_id: 'k9' }, s())
  assert.deepEqual(f.did, ['contact 한가온@k9', 'link c1'])
  assert.ok(needsClient({ client_id: null }, s()) && !needsClient({ client_id: null }, s({ contact_id: 'c1' })) && !needsClient({ client_id: 'k' }, s()))
  const g = fake()
  await assert.rejects(connectSuggestion(g.api, g.project, s()), /거래처/)
  assert.deepEqual(g.did, [])
  await connectSuggestion(g.api, g.project, s(), ' 가온상사 ')
  assert.deepEqual(g.did, ['client 가온상사', 'project k1', 'contact 한가온@k1', 'link c1'])
  // 도중에 끊겨 다시 눌러도 거래처 · 연락처를 또 만들지 않음
  g.did.length = 0
  await connectSuggestion(g.api, { id: 'p1', client_id: null }, s(), '(주)가온 상사')
  assert.deepEqual(g.did, ['project k1', 'link c1'])
})

test("같은 거래처 찾기: '(주)' · 빈칸 차이는 같은 곳, 빈 이름은 없음", async () => {
  const list = [K('a', '(주)나루'), K('b', '나루')]
  assert.equal(clientByName(list, '나루')?.id, 'b')
  assert.equal(clientByName(list, '주식회사 나루')?.id, 'a')
  assert.equal(clientByName(list, ' '), undefined)
  const f = fake(list)
  assert.equal(await setProjectClient(f.api, 'p1', '나루'), 'b')
})

test('메일 쓰기는 늘 회사 메일 계정으로 열고, 보내는 코드는 없음', () => {
  const u = new URL(gmailComposeUrl({ to: 'a@x.example,b@x.example', subject: '[AR0000-00 시험] ' }))
  assert.deepEqual([u.searchParams.get('authuser'), u.searchParams.get('to'), u.searchParams.get('su')], ['info@thewklyn.com', 'a@x.example,b@x.example', '[AR0000-00 시험] '])
  assert.ok(!new URL(gmailComposeUrl({ subject: '가' })).searchParams.has('to'))
  for (const f of ['components/ProjectMailWrite.tsx', 'components/ContactSuggest.tsx', 'lib/contactSuggest.ts']) assert.doesNotMatch(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), /functions\.invoke|fetch\(|sendMail/)
})
