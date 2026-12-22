// 템플릿으로 시작: 할 일이 하나도 없는 프로젝트에서 종류(팝업스토어 · 인테리어 · 페스티벌)를 고르면 단계별 할 일을 미리 보여 주고, 만들기를 눌러야 넣음.
import { useMemo, useState } from 'react'
import { useAction, useApp } from '../lib/app'
import { shortDate, todayKey, weekday } from '../lib/date'
import { TASK_TEMPLATES, defaultStart, planFrom, savedMessage, suggestTemplate, templateTask } from '../lib/taskTemplates'
import type { Project } from '../lib/types'
import { Button, Chip } from './ui'
import './TaskStarter.css'

const day = (key: string) => `${shortDate(key)} (${weekday(key)})`

export function TaskStarter({ project }: { project: Project }) {
  const { api, toast } = useApp()
  const { busy, run } = useAction()
  const [key, setKey] = useState('')
  const [start, setStart] = useState(() => defaultStart(project.start_date, todayKey()))
  const tpl = TASK_TEMPLATES.find(t => t.key === key)
  const lines = useMemo(() => (tpl ? planFrom(tpl, start) : []), [tpl, start])
  const hint = suggestTemplate(project)
  const make = () => run(async () => {
    if (!tpl) return
    let made = 0
    try {
      for (const l of lines) {
        await api.saveTask(templateTask(project.id, tpl.key, l))
        made++
      }
    } catch (e) {
      // 하나도 못 만들었으면 오류 그대로 · 중간에 멈췄으면 어디까지 만들었는지 알림(다시 시도 단추는 두지 않음)
      if (!made) throw e
    }
    toast(savedMessage(lines.map(l => l.title), made))
  })
  return (
    <section className="tstart" aria-label="템플릿으로 시작">
      <div className="tstart-head">
        <b>템플릿으로 시작</b>
        <span className="t-cap">아직 할 일이 없습니다. 종류를 고르면 단계별 할 일을 미리 보여 줍니다.</span>
      </div>
      <div className="tstart-pick">
        {TASK_TEMPLATES.map(t => (
          <Chip key={t.key} active={t.key === key} onClick={() => !busy && setKey(k => (k === t.key ? '' : t.key))} title={t.note}>
            {t.name}{!key && t.key === hint ? ' · 추천' : ''}
          </Chip>
        ))}
      </div>
      {tpl && (
        <>
          <label className="tstart-date">
            <span className="t-cap">시작일</span>
            <input className="input" type="date" value={start} onChange={e => setStart(e.target.value)} disabled={busy} aria-label="시작일" />
          </label>
          {lines.length === 0 ? <span className="t-cap">시작일을 골라 주세요.</span> : (
            <table className="tstart-table">
              <thead>
                <tr><th>제목</th><th>시작</th><th>마감</th></tr>
              </thead>
              <tbody>
                {lines.map(l => (
                  <tr key={l.key}><td>{l.title}</td><td>{day(l.start_date)}</td><td>{day(l.due_date)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="tstart-foot">
            <span className="t-cap">담당은 만든 뒤 정합니다 · 일요일 시작은 월요일로 옮깁니다 · 만든 할 일은 프로젝트 일정에 보입니다</span>
            <Button kind="ghost" size="sm" onClick={() => setKey('')} disabled={busy}>닫기</Button>
            <Button size="sm" onClick={() => void make()} disabled={busy || !lines.length}>{lines.length}건 만들기</Button>
          </div>
        </>
      )}
    </section>
  )
}
