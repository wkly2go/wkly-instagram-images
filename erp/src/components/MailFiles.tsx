// 메일 첨부 (2026-12-31) — 프로젝트 자료(제출 자료 먼저) · 회사 자료 · PC 파일(드라이브에 먼저 저장)
//  드라이브 파일은 읽기만 함. 붙이는 순간 서버가 이 프로젝트의 파일인지 · 조심할 점이 있는지 봄
import { useRef, useState } from 'react'
import { FileText, FolderKanban, HardDriveUpload, Library, Search, X } from 'lucide-react'
import { friendlyError } from '../lib/api'
import { useApp, useAsync } from '../lib/app'
import { breakName } from '../lib/breakName'
import { fileSize, type CompanyDoc } from '../lib/companyApi'
import { isWeb } from '../lib/docShare'
import { uploadLarge } from '../lib/gdrive'
import { MAX_BYTES, canAttach, isNative, mmdd, sentName, totalBytes, type MailCompany, type MailFile, type MailFileRef } from '../lib/mailRules'
import { kstDay, versionGroups, type DocVersion } from '../lib/submitDocs'
import type { DriveIndexFile, Project } from '../lib/types'
import { Badge } from './ui'

type Open = 'project' | 'company' | null
type Line = MailFileRef & { note: string; badge?: string; kind?: string }

export const sizeOf = (f: { size: number; mime: string }) => (isNative(f) ? 'PDF 로 바꿔 보냄' : f.size ? fileSize(f.size) : '')

export function MailFiles({ project, company, files, warns, onAdd, onRemove, busyNote, setBusyNote }: {
  project: Project | null; company: MailCompany; files: MailFile[]; warns: Record<string, string[]>
  onAdd: (refs: MailFileRef[], kind?: string) => Promise<void>; onRemove: (id: string) => void
  /** 올리는 중 글 (보내기를 막음) */
  busyNote: string | null; setBusyNote: (s: string | null) => void
}) {
  const { api, toast } = useApp()
  const [pick, setPick] = useState<Open>(null)
  const input = useRef<HTMLInputElement>(null)
  const total = totalBytes(files)
  const over = total > MAX_BYTES
  const noDrive = !project ? '프로젝트를 고르면 PC 파일을 붙일 수 있습니다' : !project.drive_url ? '이 프로젝트는 드라이브 폴더가 아직 없어 PC 파일을 붙일 수 없습니다' : null

  const upload = async (list: File[]) => {
    if (!list.length || busyNote || !project) return
    const big = list.find(f => f.size > MAX_BYTES)
    if (big) return toast(`18MB 를 넘는 파일은 지메일이나 외부 협업방으로 보내 주세요: ${big.name}`)
    try {
      for (const [i, file] of list.entries()) {
        const step = (r: number) => setBusyNote(`드라이브에 저장하는 중 ${list.length > 1 ? `${i + 1}/${list.length} · ` : ''}${Math.round(r * 100)}%`)
        step(0)
        const s = await api.submitDocStart(project.id, '기타 제출', { name: file.name, mime: file.type || 'application/octet-stream', size: file.size, day: kstDay() })
        if (!s) throw new Error('이 프로젝트는 드라이브 폴더가 아직 없습니다.')
        const g = await uploadLarge('', file, s.folder_id, async () => s.url, step)
        if (!g.id) throw new Error('올린 뒤 파일 정보를 받지 못했습니다.')
        await api.submitDocDone(project.id, { file_id: g.id, folder_id: s.folder_id })
        await onAdd([{ src: 'drive', id: g.id, name: file.name }])
      }
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setBusyNote(null)
    }
  }

  return (
    <div className="mcp-row" onDragOver={e => { if (!noDrive) e.preventDefault() }} onDrop={e => { e.preventDefault(); if (noDrive) toast(`${noDrive}.`); else void upload([...e.dataTransfer.files]) }}>
      <span className="mcp-l">첨부</span>
      <div className="mcp-files">
        {files.map(f => (
          <div key={f.id} className="mcp-file">
            <FileText size={14} aria-hidden="true" />
            <span className="mcp-fname">{breakName(sentName(f))}</span>
            <span className="mcp-fsize">{sizeOf(f)}</span>
            <button type="button" className="icon-btn sm" onClick={() => onRemove(f.id)} aria-label={`${f.name} 빼기`} title="첨부에서 빼기"><X size={13} /></button>
            {(warns[f.id] ?? []).length > 0 && <span className="mcp-fwarn">{warns[f.id].map(w => <Badge key={w} tone="yellow">{w}</Badge>)}</span>}
          </div>
        ))}
        <div className="mcp-fbtns">
          <button type="button" className="btn btn-outline btn-sm" disabled={!project} aria-expanded={pick === 'project'} onClick={() => setPick(p => (p === 'project' ? null : 'project'))} title={project ? '이 프로젝트 드라이브의 견적서 · 제안서 · 도면' : '프로젝트를 고르면 쓸 수 있습니다'}><FolderKanban size={13} /> 프로젝트 자료</button>
          <button type="button" className="btn btn-outline btn-sm" aria-expanded={pick === 'company'} onClick={() => setPick(p => (p === 'company' ? null : 'company'))} title="사업자등록증 · 회사 소개서처럼 회사 자료실에 있는 파일"><Library size={13} /> 회사 자료</button>
          <button type="button" className="btn btn-outline btn-sm" disabled={!!noDrive || !!busyNote} onClick={() => input.current?.click()} title={noDrive ?? '프로젝트 드라이브의 02.발신 폴더에 저장한 뒤 붙입니다'}><HardDriveUpload size={13} /> PC에서</button>
          {files.length > 0 && <span className={`mcp-total${over ? ' over' : ''}`}>{fileSize(total)} / 18MB</span>}
        </div>
        {noDrive && project && <span className="mcp-hint">{noDrive}.</span>}
        {busyNote && <span className="mcp-hint" role="status">{busyNote}</span>}
        {over && <span className="mcp-warn" role="alert">첨부가 18MB 를 넘습니다. 큰 파일은 지메일이나 외부 협업방으로 보내 주세요.</span>}
        {pick === 'project' && project && <ProjectPick key={project.id} project={project} have={files} onAdd={onAdd} onRemove={onRemove} onClose={() => setPick(null)} />}
        {pick === 'company' && <CompanyPick company={company} have={files} onAdd={onAdd} onRemove={onRemove} onClose={() => setPick(null)} />}
      </div>
      <input ref={input} type="file" hidden multiple onChange={e => { void upload([...(e.target.files ?? [])]); e.target.value = '' }} />
    </div>
  )
}

interface PickProps { have: MailFile[]; onAdd: (refs: MailFileRef[], kind?: string) => Promise<void>; onRemove: (id: string) => void; onClose: () => void }

function PickList({ lines, empty, have, onAdd, onRemove }: Omit<PickProps, 'onClose'> & { lines: Line[]; empty: string }) {
  const [busy, setBusy] = useState<string | null>(null)
  if (!lines.length) return <span className="mcp-hint">{empty}</span>
  return (
    <ul className="mcp-pick-list">
      {lines.map(l => {
        const on = have.some(f => f.id === l.id)
        return (
          <li key={`${l.src}${l.id}`}>
            <span className="mcp-pname"><span>{breakName(l.name)}</span><span className="mcp-pnote">{l.badge && <Badge>{l.badge}</Badge>}{l.note}</span></span>
            <button type="button" className={`btn btn-sm ${on ? 'btn-ghost' : 'btn-outline'}`} disabled={!!busy} aria-label={`${l.name} ${on ? '빼기' : '붙이기'}`}
              onClick={async () => {
                if (on) return onRemove(l.id)
                setBusy(l.id)
                await onAdd([{ src: l.src, id: l.id, name: l.name }], l.kind)
                setBusy(null)
              }}>{busy === l.id ? '확인 중' : on ? '빼기' : '붙이기'}</button>
          </li>
        )
      })}
    </ul>
  )
}

function ProjectPick({ project, onClose, ...rest }: PickProps & { project: Project }) {
  const { api } = useApp()
  const [q, setQ] = useState('')
  const [asked, setAsked] = useState('')
  const base = useAsync(async () => {
    const [docs, recent] = await Promise.all([api.listProjectDocuments(project.id).catch(() => [] as DocVersion[]), api.recentMailFiles(project.id).catch(() => [] as DriveIndexFile[])])
    return { docs, recent }
  }, [api, project.id], null as null | { docs: DocVersion[]; recent: DriveIndexFile[] })
  const found = useAsync(async () => (asked ? (await api.findDriveIndex(project.id, asked)).filter(f => f.mime_type !== 'application/vnd.google-apps.folder' && canAttach(f.mime_type)).slice(0, 40) : null), [api, project.id, asked], null as DriveIndexFile[] | null)
  const file = (f: DriveIndexFile): Line => ({ src: 'drive', id: f.id, name: f.name, note: [f.modified_at && mmdd(f.modified_at), f.path?.split('/').pop()].filter(Boolean).join(' · ') })
  // 제출 자료는 문서마다 최신 차수 하나씩
  const docs = (['견적서', '제안서', '계약서'] as const).flatMap(k => versionGroups(base.data?.docs ?? [], k).map(g => ({ d: g.latest, n: g.nth[g.latest.id] })))
    .filter(x => x.d.drive_id && x.d.status !== '폐기').sort((a, b) => b.d.doc_date.localeCompare(a.d.doc_date))
    .map(({ d, n }): Line => ({ src: 'drive', id: d.drive_id!, name: d.file_name ?? d.title, badge: `${d.kind} ${n}차`, note: `${d.doc_date.slice(5).replace('-', '.')} · ${d.status}`, kind: d.kind }))
  const recent = (base.data?.recent ?? []).filter(f => !docs.some(x => x.id === f.id)).slice(0, 8).map(file)
  return (
    <div className="mcp-pick" aria-label="프로젝트 자료 고르기">
      <form className="mcp-pick-h" onSubmit={e => { e.preventDefault(); setAsked(q.trim()) }}>
        <input className="input" value={q} onChange={e => { setQ(e.target.value); if (!e.target.value.trim()) setAsked('') }} placeholder="파일 · 폴더 이름으로 찾기" aria-label="파일 찾기" />
        <button type="submit" className="btn btn-outline btn-sm"><Search size={13} /> 찾기</button>
        <button type="button" className="link-btn t-cap" onClick={onClose}>닫기</button>
      </form>
      {asked ? (
        found.loading ? <span className="mcp-hint">찾는 중입니다.</span> : <PickList lines={(found.data ?? []).map(file)} empty={`맞는 파일이 없습니다: ${asked}`} {...rest} />
      ) : !base.data ? (
        <span className="mcp-hint">{base.error ?? '불러오는 중입니다.'}</span>
      ) : (
        <>
          {docs.length > 0 && <><b className="mcp-pick-t">제출 · 계약 자료</b><PickList lines={docs} empty="" {...rest} /></>}
          <b className="mcp-pick-t">최근 고친 파일</b>
          <PickList lines={recent} empty="최근 문서가 없습니다. 이름으로 찾아 주세요." {...rest} />
        </>
      )}
    </div>
  )
}

function CompanyPick({ company, onClose, ...rest }: PickProps & { company: MailCompany }) {
  const { api } = useApp()
  const { data, error } = useAsync(() => api.listCompanyDocs(), [api], null as CompanyDoc[] | null)
  const [q, setQ] = useState('')
  const ours = company === 'AR' ? '아트리어' : '더위클리'
  // '관리자만' 자료와 효과 버전(.web.zip)은 붙이지 않음 · 보내는 회사의 자료가 위로
  const lines = (data ?? []).filter(c => !c.admin_only && !isWeb(c.file_name) && `${c.title} ${c.category} ${c.file_name}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => Number(b.company === ours) - Number(a.company === ours))
    .map((c): Line => ({ src: 'company', id: c.id, name: c.title, badge: c.company, note: [c.category, fileSize(c.file_size)].join(' · ') }))
  return (
    <div className="mcp-pick" aria-label="회사 자료 고르기">
      <div className="mcp-pick-h">
        <input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="사업자등록증 · 소개서" aria-label="회사 자료 찾기" />
        <button type="button" className="link-btn t-cap" onClick={onClose}>닫기</button>
      </div>
      {data ? <PickList lines={lines.slice(0, 40)} empty={q ? '맞는 회사 자료가 없습니다.' : '붙일 수 있는 회사 자료가 없습니다.'} {...rest} /> : <span className="mcp-hint">{error ?? '불러오는 중입니다.'}</span>}
    </div>
  )
}
