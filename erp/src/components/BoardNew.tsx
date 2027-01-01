// 새 보드 창 — 이름 · 어디에 · 시작할 틀을 한 번에 고르고 바로 엶 (2027-01-01)
import { useState } from 'react'
import { PenLine, Plus } from 'lucide-react'
import { useApp } from '../lib/app'
import type { ProjectBoard } from '../lib/boardApi'
import { nextBoardTitle } from '../lib/boardList'
import type { Project } from '../lib/types'
import { PlacePick, useBoardThumbs } from './BoardCards'
import { Modal } from './ui'

export function BoardNew({ boards, projects, onClose, onMade }: { boards: ProjectBoard[]; projects: Project[]; onClose: () => void; onMade: (id: string) => void }) {
  const { api, bump, toast } = useApp()
  const templates = boards.filter(b => b.is_template)
  const thumbs = useBoardThumbs(templates)
  const [name, setName] = useState('')
  const [to, setTo] = useState('')
  const [from, setFrom] = useState('')
  const [busy, setBusy] = useState(false)
  const auto = nextBoardTitle(to ? `${projects.find(p => p.id === to)?.name ?? '프로젝트'} 보드` : '공통 보드', boards.filter(b => !b.is_template && (b.project_id ?? '') === to))
  const run = async () => {
    if (busy) return
    setBusy(true)
    try {
      const title = name.trim() || auto
      const id = from ? await api.copyBoard(from, { projectId: to || null, title }) : (await api.createBoard(to || null, title)).id
      bump()
      onMade(id)
    } catch (e) { toast(e instanceof Error ? e.message : '보드를 만들지 못했습니다.'); setBusy(false) }
  }
  return (
    <Modal title="새 보드" onClose={onClose}
      actions={<><button type="button" className="btn btn-ghost" onClick={onClose}>취소</button><button type="button" className="btn btn-primary" onClick={() => void run()} disabled={busy}><Plus size={14} /> 만들고 열기</button></>}>
      <form className="col gap-10" onSubmit={e => { e.preventDefault(); void run() }}>
        <label className="vf-field wide"><span>이름</span><input className="input" autoFocus value={name} maxLength={60} placeholder={`비워 두면 ‘${auto}’`} onChange={e => setName(e.target.value)} /></label>
        <PlacePick value={to} onChange={setTo} projects={projects} />
        {templates.length > 0 && <div className="vf-field wide"><span>시작할 틀</span><div className="bnew-start" role="group" aria-label="시작할 틀">
          <button type="button" aria-pressed={!from} onClick={() => setFrom('')}><span className="bcard-pic"><span className="bcard-none"><PenLine size={18} /></span></span>빈 보드</button>
          {templates.map(t => (
            <button key={t.id} type="button" aria-pressed={from === t.id} onClick={() => setFrom(t.id)}><span className="bcard-pic">{t.preview_path && thumbs[t.preview_path] ? <img src={thumbs[t.preview_path]} alt="" /> : <span className="bcard-none"><PenLine size={18} /></span>}</span>{t.title}</button>
          ))}
        </div></div>}
      </form>
    </Modal>
  )
}
