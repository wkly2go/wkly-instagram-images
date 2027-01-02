import { useRef, useState } from 'react'
import { useAction, useApp, useAsync } from '../lib/app'
import { addDays, todayKey } from '../lib/date'
import { HR_COMPANIES, HR_DOC_KINDS, type HrDoc, type HrDocInput } from '../lib/hrDesk'
import { ask } from './Ask'
import { HrBackupCard } from './HrBackup'
import { Badge, Button, Empty, Field } from './ui'
import './HrDesk.css'

const dot = (s: string) => s.replace(/-/g, '.')
const blank = (): HrDocInput => ({ company: '', profile_id: null, person: '', kind: '근로계약서', title: '', starts_on: null, ends_on: null, note: '' })

/** 근로계약서와 인사 서류 — 관리자만 (대표 '그로계약과 각종 서류들이야 관리자만 열람가능하게 만들고'). 팀원 · 비서 · 검색 · 회사 드라이브 · 공유 링크와 이어지지 않음(백업은 대표 개인 드라이브로만) */
export function HrDocs() {
  const { api, profiles } = useApp()
  const { busy, run } = useAction()
  const [v, setV] = useState(blank), [files, setFiles] = useState<File[]>([]), [open, setOpen] = useState(false), [q, setQ] = useState(''), [kind, setKind] = useState('')
  const pick = useRef<HTMLInputElement>(null)
  const { data, reload } = useAsync(async () => (await api.hrDesk()).docs(), [], [] as HrDoc[])
  const today = todayKey(), soon = addDays(today, 45)
  const people = profiles.filter(p => !p.is_agent && p.role !== 'admin')
  const find = q.trim().normalize('NFC')
  const shown = data.filter(d => (!kind || d.kind === kind) && (!find || `${d.person} ${d.title} ${d.note}`.normalize('NFC').includes(find)))
  const ending = data.filter(d => d.ends_on && d.ends_on >= today && d.ends_on <= soon)
  const save = async () => {
    const ok = await run(async () => { const h = await api.hrDesk(); for (const f of files) await h.addDoc(f, { ...v, title: files.length > 1 ? '' : v.title }) }, `서류 ${files.length}건을 넣었습니다. 관리자만 볼 수 있습니다.`)
    reload()
    if (ok) { setFiles([]); setV(blank()); setOpen(false); if (pick.current) pick.current.value = '' }
  }
  const show = (d: HrDoc, down: boolean) => {
    // 사파리는 기다린 뒤 여는 새 창을 막으므로 먼저 창을 연다
    const w = down ? null : window.open('', '_blank')
    void run(async () => { try { const url = await (await api.hrDesk()).docUrl(d, down); if (w) { w.opener = null; w.location.href = url } else window.location.assign(url) } catch (e) { w?.close(); throw e } })
  }
  const drop = async (d: HrDoc) => { if (await ask(`'${d.title}'을 지울까요? 되돌릴 수 없습니다.\n근로계약서는 퇴직한 뒤 3년 동안 보관해야 합니다.`)) { await run(async () => (await api.hrDesk()).dropDoc(d), '지웠습니다.'); reload() } }
  return (
    <div className="hrd">
      {ending.length > 0 && <div className="hrd-note">45일 안에 끝나는 계약 {ending.length}건: {ending.map(d => `${d.person || d.title} ${dot(d.ends_on!)}`).join(' · ')}</div>}
      <section className="hrd-card">
        <div className="hrd-top">
          <h3>인사 서류</h3><span className="hrd-sub">{data.length}건 · 관리자만 열람</span>
          <span className="end"><Button kind={open ? 'ghost' : 'blue'} size="sm" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? '닫기' : '서류 넣기'}</Button></span>
        </div>
        {open && (
          <div className="hrd-form">
            <Field label="파일" className="wide"><input ref={pick} type="file" multiple className="input" onChange={e => setFiles([...(e.target.files ?? [])])} /></Field>
            <Field label="회사"><select className="select" value={v.company} onChange={e => setV({ ...v, company: e.target.value })}><option value="">고르기</option>{HR_COMPANIES.map(c => <option key={c}>{c}</option>)}</select></Field>
            <Field label="종류"><select className="select" value={v.kind} onChange={e => setV({ ...v, kind: e.target.value })}>{HR_DOC_KINDS.map(c => <option key={c}>{c}</option>)}</select></Field>
            <Field label="누구"><select className="select" value={v.profile_id ?? ''} onChange={e => setV({ ...v, profile_id: e.target.value || null, person: people.find(p => p.id === e.target.value)?.name ?? '' })}><option value="">공통 · 계정 없음</option>{people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            {!v.profile_id && <Field label="이름 (계정이 없을 때)"><input className="input" maxLength={40} value={v.person} onChange={e => setV({ ...v, person: e.target.value })} /></Field>}
            {files.length < 2 && <Field label="제목" className="half"><input className="input" maxLength={200} value={v.title} placeholder="비우면 파일 이름" onChange={e => setV({ ...v, title: e.target.value })} /></Field>}
            <Field label="시작일"><input type="date" className="input" value={v.starts_on ?? ''} onChange={e => setV({ ...v, starts_on: e.target.value || null })} /></Field>
            <Field label="끝나는 날"><input type="date" className="input" value={v.ends_on ?? ''} min={v.starts_on ?? undefined} onChange={e => setV({ ...v, ends_on: e.target.value || null })} /></Field>
            <div className="wide"><Button disabled={busy || !files.length || !v.company} onClick={() => void save()}>{files.length > 1 ? `${files.length}건 넣기` : '넣기'}</Button></div>
          </div>
        )}
      </section>
      <section className="hrd-card">
        <div className="hrd-top">
          <input className="input" style={{ width: 200 }} value={q} onChange={e => setQ(e.target.value)} placeholder="이름이나 제목 찾기" aria-label="서류 찾기" />
          <select className="select" style={{ width: 150 }} value={kind} onChange={e => setKind(e.target.value)} aria-label="종류"><option value="">모든 종류</option>{HR_DOC_KINDS.map(c => <option key={c}>{c}</option>)}</select>
        </div>
        {!shown.length ? <Empty>{data.length ? '맞는 서류가 없습니다.' : '넣은 서류가 없습니다.'}</Empty> : HR_COMPANIES.map(c => {
          const list = shown.filter(d => d.company === c)
          return list.length ? (
            <div key={c}>
              <div className="hrd-grp">{c} {list.length}건</div>
              <ul className="hrd-list docs">{list.map(d => (
                <li key={d.id}>
                  <span><Badge>{d.kind}</Badge></span>
                  <span className="t"><b>{d.person ? `${d.person} · ` : ''}{d.title}</b></span>
                  <span className="s nw d">{d.starts_on || d.ends_on ? `${d.starts_on ? dot(d.starts_on) : ''} ~ ${d.ends_on ? dot(d.ends_on) : ''}` : `${dot(d.created_at.slice(0, 10))} 넣음`}</span>
                  <span className="acts"><Button kind="outline" size="sm" disabled={busy} onClick={() => show(d, false)}>보기</Button><Button kind="ghost" size="sm" disabled={busy} onClick={() => show(d, true)}>내려받기</Button><Button kind="ghost" size="sm" disabled={busy} onClick={() => void drop(d)}>지우기</Button></span>
                </li>))}</ul>
            </div>
          ) : null
        })}
      </section>
      <HrBackupCard />
    </div>
  )
}
