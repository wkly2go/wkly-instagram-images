import { useState } from 'react'
import { useApp, useAsync } from '../lib/app'
import { todayKey } from '../lib/date'
import { formMissing, HR_FORMS, hrFormHtml, type HrFormKind, type HrFormPerson } from '../lib/hrForms'
import type { Department, HrRecord } from '../lib/types'
import { Button, Field, Modal } from './ui'
import './HrDesk.css'

/** 서류 바로 만들기 — 사람을 고르고 서류를 누르면 등록된 정보로 채워져 열림. 만들기 · 인쇄까지만(저장 · 발송은 하지 않음) */
export function HrForms() {
  const { api, profiles, version } = useApp()
  const { data } = useAsync(async () => { const [hr, depts] = await Promise.all([api.listHrRecords(), api.listDepartments()]); return { hr, depts } }, [version], { hr: [] as HrRecord[], depts: [] as Department[] })
  const people = profiles.filter(p => !p.is_agent && p.role !== 'admin')
  const [who, setWho] = useState(''), [kind, setKind] = useState<HrFormKind | null>(null)
  const [more, setMore] = useState({ on: todayKey(), purpose: '', job: '', ended_on: '' })
  const p = people.find(x => x.id === who) ?? people[0]
  if (!p) return null
  const h = data.hr.find(x => x.profile_id === p.id)
  const person: HrFormPerson = { name: p.name, company: h?.company, dept: data.depts.find(d => d.member_ids.includes(p.id))?.name, rank: h?.rank || p.title, joined_on: h?.joined_on, birthday: h?.birthday, address: h?.address, phone: h?.phone, employee_no: h?.employee_no }
  const cert = kind === '재직증명서' || kind === '경력증명서', leaving = kind === '경력증명서' || kind === '사직서'
  const html = kind ? hrFormHtml(kind, person, more) : '', lack = kind ? formMissing(kind, person, more) : []
  return (
    <section className="hrd-card">
      <div className="hrd-top"><h3>서류 바로 만들기</h3><span className="hrd-sub">사람을 고르고 서류를 누르면 채워져 열립니다</span></div>
      <div className="hrd-pick" role="group" aria-label="누구">{people.map(x => <Button key={x.id} size="sm" kind={x.id === p.id ? 'primary' : 'outline'} aria-pressed={x.id === p.id} onClick={() => setWho(x.id)}>{x.name}</Button>)}</div>
      <div className="hrd-forms" role="group" aria-label="서류">{HR_FORMS.map(k => <button key={k} type="button" onClick={() => { setMore({ on: todayKey(), purpose: '', job: '', ended_on: '' }); setKind(k) }}>{k}</button>)}</div>
      {kind && (
        <Modal wide title={`${kind} · ${p.name}`} onClose={() => setKind(null)} actions={<><Button kind="ghost" onClick={() => setKind(null)}>닫기</Button><Button onClick={() => void import('../lib/printDoc').then(m => m.printHtml(html))}>인쇄 · PDF 저장</Button></>}>
          <div className="hrd">
            {lack.length > 0 && <div className="hrd-note">비어 있는 칸: {lack.join(' · ')}. 인사관리 › 팀원에서 채우거나, 인쇄한 뒤 손으로 적습니다.</div>}
            <div className="hrd-form">
              <Field label="서류 날짜"><input type="date" className="input" value={more.on} onChange={e => e.target.value && setMore({ ...more, on: e.target.value })} /></Field>
              {leaving && <Field label={kind === '사직서' ? '퇴직하려는 날' : '퇴사일'}><input type="date" className="input" value={more.ended_on} onChange={e => setMore({ ...more, ended_on: e.target.value })} /></Field>}
              {cert && <Field label="용도"><input className="input" maxLength={40} value={more.purpose} placeholder="예: 은행 제출용" onChange={e => setMore({ ...more, purpose: e.target.value })} /></Field>}
              {(cert || kind === '야간 · 휴일근로 동의서') && <Field label={cert ? '담당 업무' : '대상 업무'}><input className="input" maxLength={60} value={more.job} onChange={e => setMore({ ...more, job: e.target.value })} /></Field>}
            </div>
            <iframe className="hrd-paper" title={`${kind} 미리보기`} sandbox="" srcDoc={html} />
          </div>
        </Modal>
      )}
    </section>
  )
}
