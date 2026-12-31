import { useState } from 'react'
import { useAction, useApp, useAsync } from '../lib/app'
import { clientByName, connectSuggestion, needsClient, setProjectClient, suggestMeta, suggestName, type ContactSuggestion } from '../lib/contactSuggest'
import { Link } from '../lib/router'
import type { Client, Contact, Project, ProjectContact } from '../lib/types'
import { Badge, Button, Empty, Modal } from './ui'
import './ContactSuggest.css'

// 메일에서 찾은 담당자 (2026-12-31) — 프로젝트 화면의 거래처 칸과 거래처 화면의 '담당자가 없는 프로젝트'가 같이 씀

const OPTIONS = 'csg-clients'
function ClientOptions({ clients }: { clients: Client[] }) {
  return <datalist id={OPTIONS}>{[...clients].sort((a, b) => a.name.localeCompare(b.name, 'ko')).map(c => <option key={c.id} value={c.name} />)}</datalist>
}

/** 거래처 고르기 · 새로 적기 한 줄 */
function ClientPick({ clients, start = '', busy, focus, onPick }: { clients: Client[]; start?: string; busy: boolean; focus?: boolean; onPick: (name: string) => void }) {
  const [name, setName] = useState(start)
  const isNew = !!name.trim() && !clientByName(clients, name)
  return (
    <form className="csg-pick" onSubmit={e => { e.preventDefault(); if (name.trim() && !busy) onPick(name) }}>
      <input className="input" list={OPTIONS} value={name} onChange={e => setName(e.target.value)} placeholder="거래처 고르기 · 새로 적기" aria-label="거래처" maxLength={80} autoFocus={focus} />
      <button type="submit" className="btn btn-outline btn-sm" disabled={busy || !name.trim()}>{isNew ? '새 거래처로 연결' : '이 거래처로 연결'}</button>
    </form>
  )
}

/** 찾은 사람 줄 — 메일에서 다시 찾는 것은 여기서 누른 뒤에만 (onChange · 다른 저장마다 다시 찾지 않음) */
function SuggestRows({ project: p, list, clients, onChange }: { project: Project; list: ContactSuggestion[]; clients: Client[]; onChange: () => void }) {
  const { api, toast } = useApp()
  const { busy, run } = useAction()
  const [asking, setAsking] = useState<string | null>(null)
  const connect = async (s: ContactSuggestion, clientName?: string) => {
    if (await run(() => connectSuggestion(api, p, s, clientName), `${suggestName(s)} 님을 연결했습니다.`)) onChange()
  }
  const skip = async (s: ContactSuggestion) => {
    if (!(await run(() => api.skipContactSuggestion(p.id, s.email, true)))) return
    onChange()
    toast('다시 권하지 않습니다.', () => void api.skipContactSuggestion(p.id, s.email, false).then(onChange))
  }
  return (
    <ul className="csg-rows">
      {list.map(s => (
        <li key={s.email}>
          <span className="csg-who">
            <b>{suggestName(s)}</b>
            {s.contact_id && s.client_name && <span className="csg-meta">{s.client_name}</span>}
            <span className="csg-mail" title={s.email}>{s.email}</span>
          </span>
          <span className="csg-meta" title={`받은 메일 ${s.received}통 · 보낸 메일 ${s.sent}통`}>{suggestMeta(s)}</span>
          <span className="csg-acts">
            <Button kind="outline" size="sm" disabled={busy} aria-expanded={needsClient(p, s) ? asking === s.email : undefined} onClick={() => (needsClient(p, s) ? setAsking(asking === s.email ? null : s.email) : void connect(s))}>연결</Button>
            <Button kind="ghost" size="sm" disabled={busy} onClick={() => void skip(s)}>아님</Button>
          </span>
          {asking === s.email && needsClient(p, s) && <ClientPick clients={clients} start={s.client_name ?? ''} busy={busy} focus onPick={name => void connect(s, name)} />}
        </li>
      ))}
    </ul>
  )
}

/** 프로젝트 화면: 이 프로젝트의 메일에서 찾은 사람 (없으면 아무것도 안 보임) · linked = 이미 연결한 사람 */
export function SuggestedContacts({ project, clients, linked }: { project: Project; clients: Client[]; linked: string[] }) {
  const { api } = useApp()
  const { data: found, reload } = useAsync(() => api.listContactSuggestions(project.id).catch(() => [] as ContactSuggestion[]), [project.id], [] as ContactSuggestion[])
  const data = found.filter(s => !linked.includes(s.email))
  if (!data.length) return null
  return (
    <div className="csg">
      <span className="csg-title">메일에서 찾은 담당자</span>
      <ClientOptions clients={clients} />
      <SuggestRows project={project} list={data} clients={clients} onChange={reload} />
    </div>
  )
}

const OPEN = ['진행', '제안 · 견적', '문의']

/** 거래처 화면: 담당자가 없는 열린 프로젝트를 한곳에서 잇기 */
export function ContactBatch({ projects, clients, contacts }: { projects: Project[]; clients: Client[]; contacts: Contact[] }) {
  const { api, version } = useApp()
  const [open, setOpen] = useState(false)
  const { data: links, loading } = useAsync<ProjectContact[] | null>(() => api.listProjectContacts({}), [version], null)
  if (!links) return null
  const linked = new Set(links.map(l => l.project_id))
  const list = projects.filter(p => OPEN.includes(p.status) && !linked.has(p.id))
  if (!open && (loading || !list.length)) return null
  return (
    <>
      <button type="button" className="csg-line" onClick={() => setOpen(true)}>담당자가 없는 프로젝트 {list.length}개 ›</button>
      {open && <BatchWindow list={list} clients={clients} contacts={contacts} onClose={() => setOpen(false)} />}
    </>
  )
}

function BatchWindow({ list, clients, contacts, onClose }: { list: Project[]; clients: Client[]; contacts: Contact[]; onClose: () => void }) {
  const { api } = useApp()
  const { busy, run } = useAction()
  const { data: found, loading, error, reload } = useAsync<ContactSuggestion[] | null>(() => api.listContactSuggestions(), [], null)
  const of = (p: Project) => (found ?? []).filter(s => s.project_id === p.id)
  // 찾은 사람이 있는 프로젝트 먼저, 같으면 진행 · 제안 · 문의 순
  const rows = [...list].sort((a, b) => Number(!of(a).length) - Number(!of(b).length) || OPEN.indexOf(a.status) - OPEN.indexOf(b.status) || (b.code ?? '').localeCompare(a.code ?? ''))
  return (
    <Modal title={`담당자가 없는 프로젝트 ${list.length}개`} onClose={onClose} wide over>
      <ClientOptions clients={clients} />
      {error && <span className="csg-meta" role="alert">메일에서 찾지 못했습니다. {error}</span>}
      {!found && loading ? <Empty>메일에서 찾는 중…</Empty> : !rows.length ? <Empty>모두 연결했습니다.</Empty> : (
        <ul className="csg-batch">
          {rows.map(p => {
            const people = of(p)
            const client = clients.find(c => c.id === p.client_id)
            const mine = client ? contacts.filter(c => c.client_id === client.id) : []
            return (
              <li key={p.id}>
                <div className="csg-proj">
                  <Badge>{p.status}</Badge>
                  <Link to={`/projects?id=${p.id}`}>{p.name}</Link>
                  <span className="csg-meta">{client?.name ?? '거래처 없음'}</span>
                </div>
                {people.length > 0 ? <SuggestRows project={p} list={people} clients={clients} onChange={reload} /> : (
                  <div className="csg-none">
                    <span className="csg-meta">메일에서 찾은 사람이 없습니다.</span>
                    {!client && <ClientPick clients={clients} busy={busy} onPick={name => void run(() => setProjectClient(api, p.id, name), '거래처를 연결했습니다.')} />}
                    {mine.length > 0 && (
                      <select className="select" value="" disabled={busy} aria-label={`${p.name} 담당자`} onChange={e => e.target.value && void run(() => api.linkProjectContact(p.id, e.target.value), '담당자를 연결했습니다.')}>
                        <option value="">담당자 고르기 ({mine.length})</option>
                        {mine.map(c => <option key={c.id} value={c.id}>{c.name}{c.title ? ` · ${c.title}` : ''}</option>)}
                      </select>
                    )}
                    <Link to={`/projects?id=${p.id}`} className="csg-add">담당자 추가 ›</Link>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
