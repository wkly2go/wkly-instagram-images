// 제작 › 광고 소재 › 광고에 쓸 수 있는 사진 (2026-12-25 대표 '대관업체 자료만 사용가능하고 우리가 실행한 프로젝트 사진만')
//  새 소재는 여기서 '쓰는' 사진으로만 만듦. 지우지 않고 쓰지 않음으로 둠
import { useAction, useApp, useAsync } from '../../lib/app'
import type { AdPhoto } from '../../lib/studio/adPhotosApi'
import { Badge, Button, Empty, SectionHead } from '../ui'

export function AdPhotos() {
  const { api, me, version } = useApp()
  const { run, busy } = useAction()
  const { data, loading, error, reload } = useAsync(() => api.adPhotos(), [api, version], [] as AdPhoto[])
  const list = [...data].sort((a, b) => Number(b.active) - Number(a.active)), using = data.filter(p => p.active).length
  return (
    <section className="cd-photos" aria-label="광고에 쓸 수 있는 사진">
      <SectionHead title="광고에 쓸 수 있는 사진" count={using || undefined} />
      <p className="st-note">대관 공간과 우리가 실행한 프로젝트의 사진만 있습니다. 새 소재는 이 사진으로만 만듭니다.</p>
      {error && !loading ? <p className="rv-sub" role="alert">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
        : !list.length ? <Empty>{loading ? '불러오는 중' : '등록된 사진이 없습니다.'}</Empty>
        : <ul>{list.map(p => (
          <li key={p.id} className={p.active ? undefined : 'is-off'}>
            <a href={p.origin} target="_blank" rel="noreferrer" title="출처 보기"><img src={p.image_url} alt="" loading="lazy" /></a>
            <b>{p.title}</b>
            <span className="cd-tags"><Badge tone="outline">{p.source}</Badge>{p.has_text && <Badge tone="gray">인스타그램만</Badge>}{!p.active && <Badge tone="gray">쓰지 않음</Badge>}</span>
            {me.role === 'admin' && <Button kind="outline" size="sm" disabled={busy} title={`${p.title} ${p.active ? '쓰지 않기' : '다시 쓰기'}`} onClick={() => void run(() => api.setAdPhotoActive(p.id, !p.active), p.active ? '앞으로 만드는 소재에 쓰지 않습니다.' : '다시 쓸 수 있습니다.')}>{p.active ? '쓰지 않기' : '다시 쓰기'}</Button>}
          </li>
        ))}</ul>}
    </section>
  )
}
