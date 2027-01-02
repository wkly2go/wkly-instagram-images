import { useState } from 'react'
import { useAction, useApp, useAsync } from '../lib/app'
import { todayKey } from '../lib/date'
import { HR_COMPANIES } from '../lib/hrDesk'
import { doneThisTime, dutiesFor, headcount, periodStart, type DutyGroup, type DutyView, type Firm, type Training } from '../lib/hrDuties'
import type { HrRecord } from '../lib/types'
import { ask } from './Ask'
import { Badge, Button, Field, Modal } from './ui'
import './HrDesk.css'

const dot = (s: string) => s.replace(/-/g, '.')
const GROUPS: DutyGroup[] = ['교육', '서류', '근로조건']

/** 직원 수에 맞는 법정 교육과 의무. 5명 · 10명이 되면 저절로 켜짐 (규칙은 lib/hrDuties.ts) */
export function HrDuties() {
  const { api, profiles, version } = useApp()
  const { busy, run } = useAction()
  const [write, setWrite] = useState<{ company: string; v: DutyView } | null>(null), [log, setLog] = useState({ on: todayKey(), how: '', people: '' })
  const { data, reload } = useAsync(async () => { const h = await api.hrDesk(), [firms, trainings, hr] = await Promise.all([h.firms(), h.trainings(), api.listHrRecords()]); return { firms, trainings, hr } }, [version], { firms: [] as Firm[], trainings: [] as Training[], hr: [] as HrRecord[] })
  const today = todayKey(), companyOf = (id: string) => data.hr.find(h => h.profile_id === id)?.company
  const firms = HR_COMPANIES.map(c => data.firms.find(f => f.company === c)).filter((f): f is Firm => !!f)
  const own = (f: Firm) => headcount(f, profiles, companyOf), all = firms.reduce((a, f) => a + own(f), 0), together = firms.some(f => f.together)
  const loose = profiles.filter(p => !p.is_agent && p.role !== 'admin' && (p.active || !!p.title?.includes('인턴')) && !companyOf(p.id))
  const act = async (f: () => Promise<unknown>, msg: string) => { const ok = await run(f, msg); reload(); return ok }
  const put = (f: Firm, v: Partial<Firm>) => void act(async () => (await api.hrDesk()).saveFirm({ ...f, ...v }), '바꿨습니다.')
  const setCompany = (id: string, company: string) => void act(async () => { const r = data.hr.find(h => h.profile_id === id); await api.saveHrRecord({ joined_on: null, phone: null, birthday: null, address: null, emergency_contact: null, note: null, ...r, profile_id: id, company }) }, '회사를 정했습니다.')
  if (!firms.length) return null
  return (
    <div className="hrd">
      {loose.length > 0 && (
        <section className="hrd-card">
          <div className="hrd-top"><h3>어느 회사 직원인지 정해 주세요</h3><span className="hrd-sub">{loose.length}명 · 정해야 인원을 셀 수 있습니다</span></div>
          <ul className="hrd-list duty">{loose.map(p => <li key={p.id}><span><b>{p.name}</b> <span className="s">{p.title}</span></span><span className="acts">{HR_COMPANIES.map(c => <Button key={c} kind="outline" size="sm" disabled={busy} onClick={() => setCompany(p.id, c)}>{c}</Button>)}</span></li>)}</ul>
        </section>)}
      {!together && all >= 5 && firms.every(f => own(f) < 5) && <div className="hrd-note">두 회사를 더하면 {all}명입니다. 한 사업장으로 보게 되면 5명 이상 규정이 적용됩니다. 노무사에게 확인해 주세요.</div>}
      <label className="hrd-check"><input type="checkbox" checked={together} disabled={busy} onChange={e => put(firms[0], { together: e.target.checked })} />두 회사를 한 사업장으로 보고 인원을 더하기</label>
      <div className="hrd-two">{firms.map(f => {
        const n = together ? all : own(f), list = dutiesFor(n, f), next = list.filter(v => !v.on)
        return (
          <section className="hrd-card" key={f.company}>
            <div className="hrd-top"><h3>{f.company}</h3><span className="end"><Badge>{n >= 5 ? '5명 이상 규정 적용' : '5명 미만'}</Badge></span></div>
            <div className="hrd-n"><b>{n}명</b><span className="hrd-sub">{together ? '두 회사 합계' : '대표를 뺀 직원과 인턴'}</span></div>
            <div className="hrd-form" style={{ margin: '8px 0 12px' }}>
              <Field label="계정 없는 직원 수" className="half"><input className="input" inputMode="numeric" key={f.extra} defaultValue={f.extra} disabled={busy} onBlur={e => { const x = Math.min(500, Number(e.target.value.replace(/\D/g, ''))); if (x !== f.extra) put(f, { extra: x }) }} /></Field>
              <div className="wide">{([['pension', '퇴직연금을 도입했음'], ['builder', '건설업을 함'], ['office_only', '모두 사무직으로만 일함 (현장 없음)']] as const).map(([k, label]) => <label className="hrd-check" key={k}><input type="checkbox" checked={f[k]} disabled={busy} onChange={e => put(f, { [k]: e.target.checked })} />{label}</label>)}</div>
            </div>
            {n < 1 && <p className="hrd-sub">직원이 없어 지금 해야 하는 것이 없습니다.</p>}
            {GROUPS.filter(g => list.some(v => v.on && v.d.group === g)).map(g => (
              <div key={g}>
                <div className="hrd-grp">{g === '교육' ? '해야 하는 교육' : g}</div>
                <ul className="hrd-list duty">{list.filter(v => v.on && v.d.group === g).map(v => {
                  const done = doneThisTime(v, f.company, data.trainings, today), last = data.trainings.find(t => t.company === f.company && t.duty === v.d.key)
                  return (
                    <li key={v.d.key}>
                      <span><b>{v.d.title}</b>{v.d.every && <span className="s"> · {v.d.every}</span>}<br /><span className="s">{v.how}</span><br /><span className="s">{v.d.law}</span>
                        {last && <><br /><span className="s">마지막 {dot(last.done_on)} · {last.how || '방법 적지 않음'} <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={async () => { if (await ask('이 교육 기록을 지울까요?')) await act(async () => (await api.hrDesk()).dropTraining(last.id), '지웠습니다.') }}>기록 지우기</button></span></>}</span>
                      {g === '교육' && <span className="acts">{periodStart(v.d.every, today) && <Badge>{done ? '완료' : '아직'}</Badge>}<Button kind="outline" size="sm" onClick={() => { setLog({ on: today, how: '', people: '' }); setWrite({ company: f.company, v }) }}>한 날 적기</Button></span>}
                    </li>)
                })}</ul>
              </div>))}
            {next.length > 0 && <details><summary className="hrd-grp">인원이 늘면 켜지는 것 {next.length}가지</summary><ul className="hrd-list duty">{next.map(v => <li key={v.d.key} className="off"><span>{v.d.title}<br />{v.how}</span><span className="nw">{v.d.from}명부터</span></li>)}</ul></details>}
          </section>)
      })}</div>
      <p className="hrd-sub">조문은 2027년 1월 2일에 국가법령정보센터에서 읽었습니다. 법에서 말하는 직원 수는 한 달 동안 날마다 일한 사람을 평균한 것이라 이 숫자와 다를 수 있습니다.</p>
      {write && (
        <Modal title={`${write.company} · ${write.v.d.title}`} onClose={() => setWrite(null)} actions={<><Button kind="ghost" onClick={() => setWrite(null)}>취소</Button><Button disabled={busy || !log.on || log.on > today || !log.how.trim()} onClick={async () => { if (await act(async () => (await api.hrDesk()).addTraining({ company: write.company, duty: write.v.d.key, done_on: log.on, how: log.how.trim(), people: log.people.trim() }), '교육 기록을 넣었습니다.')) setWrite(null) }}>저장</Button></>}>
          <div className="hrd">
            <p className="hrd-sub">{write.v.how}</p>
            <Field label="교육한 날"><input type="date" className="input" max={today} value={log.on} onChange={e => setLog({ ...log, on: e.target.value })} /></Field>
            <Field label="방법"><input className="input" maxLength={200} value={log.how} placeholder="예: 고용노동부 자료 배포, 회의에서 1시간" onChange={e => setLog({ ...log, how: e.target.value })} /></Field>
            <Field label="받은 사람"><input className="input" maxLength={300} value={log.people} placeholder="예: 대표와 직원 모두" onChange={e => setLog({ ...log, people: e.target.value })} /></Field>
            <p className="hrd-sub">수료증이나 사진은 서류 탭의 교육 기록에 넣어 주세요.</p>
          </div>
        </Modal>)}
    </div>
  )
}
