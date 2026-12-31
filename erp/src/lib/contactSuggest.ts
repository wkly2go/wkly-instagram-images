import type { Api } from './api'
import type { Client, Contact, Project } from './types'

// 메일에서 찾은 담당자 (2026-12-31) — 프로젝트에 붙은 메일의 상대를 모아 보여 주고, 사람이 '연결'을 눌렀을 때만 이음
// 찾는 규칙은 DB 함수 project_contact_suggest 한 곳 (우리 주소 · 알림 · 영수증 · 광고와 '아님'으로 둔 사람은 거기서 빠짐)
export interface ContactSuggestion {
  project_id: string
  email: string
  name: string | null
  n: number
  received: number
  sent: number
  last_at: string | null
  /** 이미 연락처에 있는 사람 */
  contact_id: string | null
  contact_name: string | null
  /** 그 사람의 거래처 · 연락처에 없으면 같은 메일 도메인을 쓰는 거래처(짐작) */
  client_id: string | null
  client_name: string | null
}

export const suggestName = (s: Pick<ContactSuggestion, 'contact_name' | 'name' | 'email'>) => s.contact_name || s.name || s.email.split('@')[0]
/** '6통 · 마지막 12.28' (한국 날짜) */
export function suggestMeta(s: Pick<ContactSuggestion, 'n' | 'last_at'>): string {
  if (!s.last_at) return `${s.n}통`
  return `${s.n}통 · 마지막 ${new Date(Date.parse(s.last_at) + 9 * 3600e3).toISOString().slice(5, 10).replace('-', '.')}`
}
/** 새 사람인데 프로젝트에 거래처가 없으면 거래처부터 정해야 함 (이미 있는 사람은 그 사람의 거래처를 따름) */
export const needsClient = (p: Pick<Project, 'client_id'>, s: Pick<ContactSuggestion, 'contact_id'>) => !p.client_id && !s.contact_id

const norm = (v: string) => v.replace(/\s|㈜|\(주\)|주식회사/g, '').toLowerCase()
/** 적은 이름과 같은 거래처 ('(주)' · 빈칸 차이는 같은 곳) */
export const clientByName = (clients: Client[], name: string) => (norm(name) ? clients.find(c => c.name === name.trim()) ?? clients.find(c => norm(c.name) === norm(name)) : undefined)

type LinkApi = Pick<Api, 'listClients' | 'saveClient' | 'saveProject' | 'listContacts' | 'saveContact' | 'linkProjectContact'>

/** 프로젝트에 거래처 정하기: 있는 이름이면 그 거래처, 없으면 새 거래처 */
export async function setProjectClient(api: LinkApi, projectId: string, name: string): Promise<string> {
  const id = clientByName(await api.listClients(), name)?.id ?? (await api.saveClient({ name: name.trim(), category: '클라이언트' })).id
  await api.saveProject({ id: projectId, client_id: id } as Project)
  return id
}

/** 찾은 사람 잇기 — 도중에 끊겨 다시 눌러도 거래처 · 연락처가 두 번 생기지 않게 있는지부터 봄 */
export async function connectSuggestion(api: LinkApi, p: Pick<Project, 'id' | 'client_id'>, s: ContactSuggestion, clientName = ''): Promise<void> {
  const list = await api.listContacts()
  // 화면에 보인 그 사람이 먼저 — 같은 메일을 쓰는 연락처가 둘이어도 다른 사람을 잇지 않게
  const known = list.find(c => c.id === s.contact_id) ?? list.find(c => c.email?.trim().toLowerCase() === s.email)
  let contactId = known?.id
  if (known) {
    if (!p.client_id && known.client_id) await api.saveProject({ id: p.id, client_id: known.client_id } as Project)
  } else {
    if (!p.client_id && !clientName.trim()) throw new Error('거래처를 고르거나 적어 주세요.')
    const clientId = p.client_id ?? (await setProjectClient(api, p.id, clientName))
    contactId = (await api.saveContact({ client_id: clientId, name: suggestName(s), title: null, phone: null, email: s.email, memo: null, is_primary: false } as Contact)).id
  }
  await api.linkProjectContact(p.id, contactId!)
}
