// 콘텐츠 제작실 › 지운 자료 (/review?s=trash): 지운 것을 보고 되돌림. 완전히 지우는 단추는 두지 않음
import { RotateCcw } from 'lucide-react'
import { useAction, useApp, useAsync } from '../../lib/app'
import { relativeLabel } from '../../lib/date'
import { DESIGN_OPEN } from '../../lib/studio/model'
import { restoredText, TRASH_LABEL, type TrashItem } from '../../lib/studio/trash'
import { Button, Empty } from '../ui'

export function StudioTrash() {
  const { api, me, version, profiles } = useApp()
  const { run, busy } = useAction()
  const { data, loading, error, reload } = useAsync(() => api.trashList(), [api, version], [] as TrashItem[])
  // 확정 전 새 디자인은 팀원 화면에 이름도 나오지 않게 (StudioMake 와 같은 기준)
  const list = data.filter(x => x.kind !== 'studio' || x.can || DESIGN_OPEN || me.role === 'admin')
  return (
    <section className="st-trash" aria-label="지운 자료">
      <p className="rv-sub">지운 자료는 여기에 남아 있어 언제든 되돌릴 수 있습니다. 드라이브의 촬영 원본과 완성본은 지워지지 않습니다. 게시한 콘텐츠와 켜진 광고는 기록이라 지울 수 없습니다.</p>
      {error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
        : !list.length ? <Empty>{loading ? '불러오는 중' : '지운 자료가 없습니다.'}</Empty>
        : <ul>{list.map(x => {
          const who = profiles.find(p => p.id === x.removed_by)?.name
          return (
            <li key={`${x.kind}-${x.id}`}>
              <span><b>{x.title}</b><span className="rv-sub"><span>{TRASH_LABEL[x.kind]}</span> · {who && <><span>{who}</span> · </>}<span>{relativeLabel(x.removed_at)} 지움</span></span></span>
              {x.can && <Button kind="outline" size="sm" disabled={busy} onClick={() => void run(() => api.restoreTrash(x.kind, x.id), restoredText(x.kind))}><RotateCcw size={13} /> 되돌리기</Button>}
            </li>
          )
        })}</ul>}
    </section>
  )
}
