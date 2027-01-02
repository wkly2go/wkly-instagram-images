// 피그마 내용으로 덮기 전에 차이를 보고 고르는 칸 (2027-01-02 대표 '덮어쓰기·양방향 충돌 시 차이 확인, 선택과 복구 안전성을 점검하고')
//  - 처음에는 아무것도 골라 두지 않음(모르고 다 덮지 않게) · 덮는 것과 되돌리는 것은 편집기(BoardEditorCore applyCompare)가 함.
import { useState } from 'react'
import type { DiffItem } from '../lib/figmaDiff'

const HOW: Record<DiffItem['how'], { board: string; figma: string }> = {
  고침: { board: '', figma: '' },
  지움: { board: '보드에서 지움', figma: '다시 살아남' },
  없어짐: { board: '보드에서 고침', figma: '피그마에서 없어져 보드에서도 지워짐' },
}

export function BoardFigmaDiff({ items, keep, again, note, busy, onApply, onClose }: {
  items: DiffItem[]
  /** 앞서 고른 것 (읽지 못해 다시 누를 때 이어 씀) · again = 고르는 사이 내용이 달라진 것 · note = 방금 한 일 */
  keep: ReadonlySet<string>; again: ReadonlySet<string>; note: string; busy: boolean
  onApply: (picked: Set<string>) => void; onClose: () => void
}) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(keep))
  const toggle = (id: string) => setPicked(s => { const q = new Set(s); if (!q.delete(id)) q.add(id); return q })
  if (!items.length) return (
    <div className="board-fdiff">
      <div className="board-flink-acts"><span role="status">{note || '보드에서 고친 것 가운데 피그마와 다른 것이 없습니다.'}</span><button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>닫기</button></div>
    </div>
  )
  return (
    <div className="board-fdiff" role="group" aria-label="보드와 피그마의 차이">
      <div className="board-flink-top"><b>보드와 피그마가 다른 것 {items.length}개</b></div>
      {note && <p className="board-fdiff-note" role="status">{note}</p>}
      <span>고른 것만 피그마 내용으로 바뀝니다. 고르지 않은 것은 보드 그대로 둡니다.</span>
      <ul>
        {items.map(i => (
          <li key={i.id}>
            <label>
              <input type="checkbox" checked={picked.has(i.id)} onChange={() => toggle(i.id)} />
              <span className="board-fdiff-name"><b>{i.kind}</b>{i.name && <span>{i.name}</span>}{again.has(i.id) && <em>그사이 바뀜</em>}</span>
            </label>
            <dl>
              {(i.rows.length ? i.rows : [{ what: i.how, ...HOW[i.how] }]).map(r => (
                <div key={r.what}><dt>{r.what}</dt><dd><small>보드</small> {r.board}</dd><dd><small>피그마</small> {r.figma}</dd></div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
      <div className="board-flink-acts">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onApply(picked)} disabled={!picked.size || busy}>{busy ? '피그마를 다시 읽는 중…' : `고른 ${picked.size}개 피그마 내용으로`}</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setPicked(picked.size === items.length ? new Set() : new Set(items.map(i => i.id)))}>{picked.size === items.length ? '모두 빼기' : '모두 고르기'}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>보드 그대로 두기</button>
      </div>
    </div>
  )
}
