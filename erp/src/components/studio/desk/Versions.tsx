// 이전 버전 (2026-12-24 · DB 20261225010000_studio_versions): 고치는 동안 10분마다 서버가 저절로 남긴 것을 보고 되돌림
import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { friendlyError } from '../../../lib/api'
import { useApp } from '../../../lib/app'
import { allSlots, pageCount, type SeriesKey, type StudioDoc } from '../../../lib/studio/model'
import { loadPictures, type Pictures } from '../../../lib/studio/pictures'
import type { StudioVersion } from '../../../lib/studio/studioApi'
import { Button } from '../../ui'
import { PageCanvas } from '../PageCanvas'
import { Dialog } from './Dialog'

const when = (iso: string) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))
export function Versions({ id, series, locked, onBack, onClose }: { id: string; series: SeriesKey; locked: boolean; onBack: (d: StudioDoc) => void; onClose: () => void }) {
  const { api, profileName } = useApp()
  const [list, setList] = useState<StudioVersion[] | null>(null), [error, setError] = useState(''), [at, setAt] = useState(0), [pics, setPics] = useState<Pictures>({})
  useEffect(() => { let live = true; api.studioVersions(id).then(v => { if (live) setList(v) }).catch(e => { if (live) setError(friendlyError(e)) }); return () => { live = false } }, [api, id])
  const one = list?.[at]
  useEffect(() => { let live = true; setPics({}); if (one) loadPictures(api, one.doc, allSlots(series, one.doc)).then(p => { if (live) setPics(p) }).catch(() => undefined); return () => { live = false } }, [api, one, series])
  return (
    <Dialog label="이전 버전" onClose={onClose}>
      <div className="dk-versions">
        <header><h2>이전 버전</h2><span className="rv-sub">고치는 동안 10분마다 저절로 남깁니다. 되돌린 뒤에도 '되돌리기'로 지금 것을 다시 볼 수 있습니다.</span></header>
        {error ? <p role="alert">{error}</p> : !list ? <p>불러오는 중</p> : !list.length ? <p>아직 남은 이전 버전이 없습니다. 고치기 시작하면 저절로 남습니다.</p> : <>
          <ol>{list.map((v, i) => <li key={v.id}><button type="button" aria-pressed={i === at} onClick={() => setAt(i)}><b>{when(v.saved_at)}</b><span>{profileName(v.saved_by)}</span></button></li>)}</ol>
          <div className="dk-vpages">{one && Array.from({ length: pageCount(series, one.doc) }, (_, n) => <PageCanvas key={`${one.id}-${n}`} series={series} doc={one.doc} pics={pics} page={n} width={240} label={`${n + 1}번째 장`} />)}</div>
          <Button kind="primary" size="sm" disabled={locked || !one} onClick={() => { onBack(one!.doc); onClose() }}>이 버전으로 되돌리기</Button>
        </>}
      </div>
      <button type="button" className="icon-btn dk-shut" aria-label="닫기" onClick={onClose}><X size={18} /></button>
    </Dialog>
  )
}
