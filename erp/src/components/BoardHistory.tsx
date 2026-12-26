// 위클리 보드 · 노트의 지난 모습 (2026-12-26) — 저절로 남은 것(DB 트리거)을 보고 되돌림. 되돌리기 전 지금 모습도 남으니 다시 되돌릴 수 있음
import { useEffect, useState } from 'react'
import { ArrowLeft, RotateCcw, X } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { relativeLabel } from '../lib/date'
import type { BoardVersion } from '../lib/boardExtraApi'
import { ask } from './Ask'
import './BoardTalk.css'

export interface HistoryProps {
  itemId: string
  what: '보드' | '노트'
  /** 되돌리기 전에 지금 고치던 것을 저장 (못 했으면 false) */
  before: () => Promise<boolean>
  after: () => Promise<void> | void
  /** 지난 모습 그리기: 보드는 그림 주소 · 노트는 글 */
  show: (data: unknown) => Promise<{ img?: string; text?: string }>
  onClose: () => void
  back?: boolean
}
const when = (iso: string) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))

export default function BoardHistory({ itemId, what, before, after, show, onClose, back }: HistoryProps) {
  const { api, toast } = useApp()
  const [tick, setTick] = useState(0)
  const { data, loading, error } = useAsync(() => api.listBoardVersions(itemId), [api, itemId, tick], [] as BoardVersion[])
  const [on, setOn] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const restore = async (v: BoardVersion) => {
    if (!(await ask(`${when(v.saved_at)} 모습으로 되돌릴까요? 지금 모습도 목록에 남아 다시 되돌릴 수 있습니다.`))) return
    setBusy(true)
    try {
      if (!(await before())) throw new Error('지금 고친 것을 먼저 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.')
      await api.restoreBoardVersion(v.id)
      await after()
      setOn(null); setTick(t => t + 1)
      toast(`${when(v.saved_at)} 모습으로 되돌렸습니다.`)
    } catch (e) { toast(e instanceof Error ? e.message : '되돌리지 못했습니다.') } finally { setBusy(false) }
  }
  const stop = (e: { stopPropagation(): void }) => e.stopPropagation()
  const body = <>
    <div className="bnotes-head">
      {back && <button type="button" className="icon-btn" onClick={onClose} title="노트로" aria-label="노트로"><ArrowLeft size={14} /></button>}
      <b>지난 모습</b><span className="grow" />
      {!back && <button type="button" className="icon-btn" onClick={onClose} title="지난 모습 닫기" aria-label="지난 모습 닫기"><X size={14} /></button>}
    </div>
    {!loading && !data.length && <p className="bnotes-empty bhist-empty">{error ? '지난 모습을 불러오지 못했습니다.' : `아직 남은 것이 없습니다. ${what}를 고치면 20분마다 한 번, 크게 지워지면 바로 저절로 남습니다.`}</p>}
    <ul className="bhist-list">
      {data.map(v => (
        <li key={v.id} className={on === v.id ? 'on' : ''}>
          <button type="button" className="bhist-row" aria-expanded={on === v.id} onClick={() => setOn(on === v.id ? null : v.id)}>
            <b>{when(v.saved_at)}</b><span>{v.saved_name ?? '팀원'} · {relativeLabel(v.saved_at)}{v.live ? ` · ${what === '보드' ? '그림' : '줄'} ${v.live}개` : ''}</span>
          </button>
          {on === v.id && <See id={v.id} show={show} busy={busy} onRestore={() => void restore(v)} />}
        </li>
      ))}
    </ul>
  </>
  return back ? body : <aside className="bnotes" aria-label="지난 모습" onKeyDown={stop} onKeyUp={stop} onWheel={stop}>{body}</aside>
}

function See({ id, show, busy, onRestore }: { id: number; show: HistoryProps['show']; busy: boolean; onRestore: () => void }) {
  const { api } = useApp()
  const [got, setGot] = useState<{ img?: string; text?: string } | null | 'fail'>(null)
  useEffect(() => {
    let live = true, url: string | undefined
    api.boardVersionData(id).then(show).then(v => { if (live) { url = v.img; setGot(v) } else if (v.img) URL.revokeObjectURL(v.img) }).catch(() => { if (live) setGot('fail') })
    return () => { live = false; if (url) URL.revokeObjectURL(url) }
  }, [api, id]) // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="bhist-see">
    {got === null ? <span role="status">그 모습을 그리는 중입니다.</span> : got === 'fail' ? <span role="status">그 모습을 그리지 못했습니다. 되돌리기는 할 수 있습니다.</span> : got.img ? <img src={got.img} alt="지난 모습" /> : <pre>{got.text || '빈 글'}</pre>}
    <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={onRestore}><RotateCcw size={13} /> {busy ? '되돌리는 중' : '이 모습으로 되돌리기'}</button>
  </div>
}
