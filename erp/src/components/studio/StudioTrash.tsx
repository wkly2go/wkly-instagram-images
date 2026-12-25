// 콘텐츠 제작실 › 드랍한 게시물 (/review?s=trash · 2026-12-24 대표 '드랍된 게시물은 별도로 표시하고 일주일지나면 삭제해')
// 되살리거나 그대로 두면 일주일 뒤 서버(review-sync)가 지운다. 여기에 바로 지우는 단추는 두지 않음
import { RotateCcw } from 'lucide-react'
import { useAction, useApp, useAsync } from '../../lib/app'
import { relativeLabel } from '../../lib/date'
import { DESIGN_OPEN } from '../../lib/studio/model'
import { dropLabel, restoredText, TRASH_LABEL, type TrashItem } from '../../lib/studio/trash'
import { Button, Empty } from '../ui'

export function StudioTrash() {
  const { api, me, version, profiles } = useApp()
  const { run, busy } = useAction()
  const { data, loading, error, reload } = useAsync(() => api.trashList(), [api, version], [] as TrashItem[])
  // 확정 전 새 디자인은 팀원 화면에 이름도 나오지 않게 (StudioMake 와 같은 기준)
  const list = data.filter(x => x.kind !== 'studio' || x.can || DESIGN_OPEN || me.role === 'admin')
  const posts = list.filter(x => x.drop_at).sort((a, b) => a.drop_at!.localeCompare(b.drop_at!)), rest = list.filter(x => !x.drop_at)
  const Row = (x: TrashItem) => {
    const who = profiles.find(p => p.id === x.removed_by)?.name
    const why = who ? <span>{who}</span> : !x.removed_by && x.kind === 'video' ? <span>다른 버전이 배포되어 드랍</span> : null
    return (
      <li key={`${x.kind}-${x.id}`}>
        <span><b>{x.title}</b>
          <span className="rv-sub"><span>{TRASH_LABEL[x.kind]}</span>{why && <> · {why}</>} · <span>{relativeLabel(x.removed_at)}</span></span>
          {x.drop_at && <span className="st-drop">{dropLabel(x.drop_at)}</span>}</span>
        {x.can && <Button kind="outline" size="sm" disabled={busy} onClick={() => void run(() => api.restoreTrash(x.kind, x.id), restoredText(x.kind))}><RotateCcw size={13} /> 되살리기</Button>}
      </li>
    )
  }
  return (
    <section className="st-trash" aria-label="드랍한 게시물">
      <p className="rv-sub">드랍한 게시물은 일주일 뒤 삭제됩니다. 그전에는 되살릴 수 있습니다. 삭제할 때 제작실이 만든 완성본은 드라이브 휴지통으로 옮기고, 촬영 원본은 건드리지 않습니다.</p>
      {error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
        : !list.length ? <Empty>{loading ? '불러오는 중' : '드랍한 게시물이 없습니다.'}</Empty>
        : <>{posts.length > 0 && <ul>{posts.map(Row)}</ul>}
          {rest.length > 0 && <><h2>지운 광고, 템플릿, 트렌드 글, 팝업</h2><p className="rv-sub">저절로 삭제되지 않습니다.</p><ul>{rest.map(Row)}</ul></>}</>}
    </section>
  )
}
