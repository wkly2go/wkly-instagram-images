import { Pencil } from 'lucide-react'
import { useAction, useApp } from '../lib/app'
import { shortDate, toDateKey, todayKey, weekday } from '../lib/date'
import type { PersonalEvent } from '../lib/types'
import { Board, type BoardCol } from './Board'
import { Badge } from './ui'

/** '내 할 일' 안의 개인 업무 묶음 — 나만 보임(personal_events). 체크하면 완료, 줄을 누르면 고치기 · 회사 일정으로 바꾸기 */
export function HomePersonalTasks({ label, list, fresh, onEdit }: { label: string; list: PersonalEvent[]; fresh?: string | null; onEdit: (e: PersonalEvent) => void }) {
  const { api } = useApp()
  const { busy, run } = useAction()
  const today = todayKey()
  if (!list.length) return null
  const day = (d: string) => (d === today ? '오늘' : `${shortDate(d)} ${weekday(d)}`)
  const cols: BoardCol<PersonalEvent>[] = [
    {
      key: 'check',
      label: '',
      width: 34,
      kind: 'center',
      cell: e => (
        <input type="checkbox" className="task-check" checked={!!e.done} disabled={busy} onClick={ev => ev.stopPropagation()} aria-label={`${e.title} 완료`} title="체크 → 완료 (달력에 완료로 남음)"
          onChange={() => void run(() => api.savePersonalEvent({ id: e.id, title: e.title, start_date: e.start_date, end_date: e.end_date, done: !e.done }), '완료했습니다. 달력에서 다시 열 수 있습니다.')} />
      ),
    },
    { key: 'status', label: '상태', width: 72, cell: e => (e.end_date < today ? <Badge tone="red">지연</Badge> : <Badge tone="outline">개인</Badge>) },
    { key: 'title', label: '할 일', kind: 'title', cell: e => <span className="t-smallb">{e.title}</span> },
    // 날짜 칸은 위 할 일 표와 같은 자리에 오도록 폭 · 숨김을 TaskBoard 와 맞춤
    { key: 'made', label: '작성일', width: 78, cell: e => <span className="t-meta">{day(toDateKey(e.created_at))}</span> },
    { key: 'start', label: '시작일', width: 78, hideMid: true, cell: e => <span className="t-meta">{day(e.start_date)}</span> },
    { key: 'due', label: '마감일', width: 96, cell: e => <span className={`t-meta${e.end_date < today ? ' t-red' : ''}`}>{day(e.end_date)}</span> },
    { key: 'time', label: '시간', width: 150, hideNarrow: true, cell: e => (e.start_time ? <span className="t-meta">{e.start_time.slice(0, 5)}</span> : '-') },
    { key: 'memo', label: '메모', width: 280, hideNarrow: true, hideMid: true, cell: e => <span title={e.memo ?? undefined}>{e.memo ? e.memo.split('\n')[0] : '-'}</span> },
    {
      key: 'act',
      label: '',
      width: 84,
      kind: 'center',
      cell: e => (
        <button type="button" className="icon-btn sm" onClick={ev => (ev.stopPropagation(), onEdit(e))} aria-label={`${e.title} 고치기`} title="고치기 · 회사 일정으로 바꾸기">
          <Pencil size={13} />
        </button>
      ),
    },
  ]
  return (
    <div className="col gap-2">
      <div className="home-tasks-h">
        <span className="t-bodyb">🔒 {label}</span>
        <Badge>{list.length}</Badge>
        <span className="t-cap">나만 보임</span>
      </div>
      <Board rows={list} cols={cols} rowKey={e => e.id} onRow={onEdit} rowClass={e => (e.id === fresh ? 'fresh' : undefined)} compact className="task-board" />
    </div>
  )
}
