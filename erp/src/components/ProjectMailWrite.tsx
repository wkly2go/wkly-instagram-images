import { useEffect, useRef, useState } from 'react'
import { Mail } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { gmailComposeUrl } from '../lib/links'
import { mailSubjectPrefix, type Contact, type Project, type ProjectContact } from '../lib/types'
import './ContactSuggest.css'

/** 메일 쓰기 (2026-12-31): 회사 메일 계정으로 열고 받는 사람 = 연결한 담당자, 제목 = [연번 프로젝트명] → 답장 · 첨부가 이 프로젝트로 자동 분류
 *  담당자가 없으면 받는 사람 없이, 한 명이면 바로, 둘 넘으면 누구에게 쓸지 고름 · 보내기는 사람이 지메일에서 누름 */
export function ProjectMailWrite({ project: p, contacts }: { project: Project; contacts: Contact[] }) {
  const { api, version } = useApp()
  const { data: links } = useAsync(() => api.listProjectContacts({ projectId: p.id }), [version, p.id], [] as ProjectContact[])
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const off = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', off)
    document.addEventListener('keydown', off)
    return () => { document.removeEventListener('pointerdown', off); document.removeEventListener('keydown', off) }
  }, [open])
  const people = links.map(l => contacts.find(c => c.id === l.contact_id)).filter((c): c is Contact => !!c?.email?.trim())
  const subject = mailSubjectPrefix(p)
  const url = (list: Contact[]) => gmailComposeUrl({ to: list.map(c => c.email!.trim()).join(','), subject })
  const hint = `제목 앞에 ${subject.trim()} 가 들어간 새 메일 (답장 · 첨부가 이 프로젝트로 자동 분류)`
  const label = <><Mail size={13} /> 메일 쓰기</>
  if (people.length < 2) return (
    <a className="btn btn-outline btn-sm" href={url(people)} target="_blank" rel="noreferrer" data-external title={people.length ? `${people[0].name} 님에게 · ${hint}` : `담당자를 연결하면 받는 사람이 채워집니다 · ${hint}`}>{label}</a>
  )
  return (
    <span className="mailto" ref={box}>
      <button type="button" className="btn btn-outline btn-sm" aria-haspopup="menu" aria-expanded={open} title={hint} onClick={() => setOpen(v => !v)}>{label}</button>
      {open && (
        <span className="mailto-menu" role="menu" style={(box.current?.getBoundingClientRect().right ?? 999) < 340 ? { left: 0, right: 'auto' } : undefined}>
          {people.map(c => <a key={c.id} role="menuitem" href={url([c])} target="_blank" rel="noreferrer" data-external onClick={() => setOpen(false)}>{c.name}<span>{c.email}</span></a>)}
          <a role="menuitem" href={url(people)} target="_blank" rel="noreferrer" data-external onClick={() => setOpen(false)}>모두에게 ({people.length}명)</a>
        </span>
      )}
    </span>
  )
}
