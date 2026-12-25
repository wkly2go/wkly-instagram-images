// 제작 › 광고 소재: 광고에 쓰는 이미지 묶음과 검수 상태 (2026-12-25). 승인 · 집행은 '광고' 단계에서만, 여기서 광고를 켜는 단추를 두지 말 것
import { Upload } from 'lucide-react'
import { useApp, useAsync } from '../../lib/app'
import { isAdCreative } from '../../lib/contentPlans'
import { filesOf, isVideo, statusLabel, type Review } from '../../lib/contentReview'
import { relativeLabel } from '../../lib/date'
import { Link, useRouter } from '../../lib/router'
import { Badge, Button, Empty } from '../ui'
import { AdPhotos } from './AdPhotos'
import { stateOf } from './StudioMake'
import './CreativeDesk.css'

export function CreativeDesk({ reviews, onUpload }: { reviews: Review[]; onUpload: () => void }) {
  const list = reviews.filter(r => isAdCreative(r) && r.status !== '내림')
  return (
    <section className="cd" aria-label="광고 소재">
      <p className="st-note">광고에 쓸 이미지를 모아 두는 곳입니다. 눌러서 확인하고 승인하면 됩니다. 광고를 켜는 일은 <Link to="/review?s=ads">광고</Link>에서 합니다. <Button kind="outline" size="sm" onClick={onUpload}><Upload size={13} /> 소재 올리기</Button></p>
      {!list.length ? <Empty>올라온 광고 소재가 없습니다. 제목에 '광고 소재'를 넣어 올리면 여기에 보입니다.</Empty> : <ul>{list.map(r => <li key={r.id}><Card r={r} /></li>)}</ul>}
      <AdPhotos />
    </section>
  )
}

function Card({ r }: { r: Review }) {
  const { api } = useApp()
  const { navigate } = useRouter()
  const files = filesOf(r, r.version), pics = files.filter(f => !isVideo(f)).slice(0, 4)
  const { data: urls } = useAsync(() => Promise.all(pics.map(f => api.reviewFileUrl(f).catch(() => ''))), [api, r.id, r.version], [] as string[])
  return (
    <button type="button" className="cd-card" onClick={() => navigate(`/review?id=${r.id}`)}>
      <span className="cd-pics">{pics.map((f, i) => (urls[i] ? <img key={f.id} src={urls[i]} alt="" loading="lazy" /> : <i key={f.id} />))}{!pics.length && <i />}</span>
      <span className="cd-info"><b>{r.title}</b><span><Badge tone={stateOf({ review_id: r.id }, [r]).tone}>{statusLabel(r)}</Badge><span>{files.length}장</span><span>{relativeLabel(r.updated_at)}</span></span></span>
    </button>
  )
}
