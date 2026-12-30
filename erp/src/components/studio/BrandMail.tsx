// 브랜드에 보낼 메일 초안을 검수 화면에서 보고 고치고 확인하는 칸 (2026-12-30). 여기서 메일이 나가지 않는다
import { useEffect, useRef, useState } from 'react'
import { Copy } from 'lucide-react'
import { Badge, Button } from '../ui'
import { friendlyError as friendly } from '../../lib/api'
import { useApp } from '../../lib/app'
import { copyText } from '../../lib/board'
import type { Review } from '../../lib/contentReview'

export function BrandMail({ item, reviewer, front }: { item: Review; reviewer: boolean; front: boolean }) {
  const { api, bump, toast } = useApp(), m = item.mail!, box = useRef<HTMLElement>(null)
  const [d, setD] = useState({ to: m.mail_to, cc: m.mail_cc, subject: m.subject, body: m.body }), [busy, setBusy] = useState(false)
  const changed = d.to.trim() !== m.mail_to || d.cc.trim() !== m.mail_cc || d.subject.trim() !== m.subject || d.body.trim() !== m.body.trim()
  // 화면을 옮긴 뒤 맨 위로 맞추는 일(scrollSpot)과 사진이 자리를 잡은 다음에
  useEffect(() => { const t = front ? setTimeout(() => box.current?.scrollIntoView?.({ block: 'start' }), 700) : 0; return () => clearTimeout(t) }, [front])
  const act = async (confirm: boolean) => {
    setBusy(true)
    try {
      const v = changed ? await api.saveReviewMail(item.id, m.version, d) : m.version
      if (confirm) await api.confirmReviewMail(item.id, v)
      toast(confirm ? '메일을 확인했습니다.' : '메일을 저장했습니다.'); bump()
    } catch (e) { toast(friendly(e)); if (changed) bump() }
    setBusy(false)
  }
  const field = (k: 'to' | 'cc' | 'subject', label: string) => <label className="rp-field"><span>{label}</span><input className="input" value={d[k]} maxLength={k === 'subject' ? 300 : 500} disabled={busy} onChange={e => setD({ ...d, [k]: e.target.value })} /></label>
  return <section ref={box} className="rv-mail">
    <h3><span>브랜드에 보낼 메일 <Badge>{m.status}</Badge></span> <Button kind="outline" size="sm" onClick={() => void copyText(d.body).then(ok => toast(ok ? '메일 본문을 복사했습니다.' : '복사하지 못했습니다. 글을 직접 선택해 주세요.'))}><Copy size={13} /> 본문 복사</Button></h3>
    {field('to', '받는 사람')}{field('cc', '참조')}{field('subject', '제목')}
    <label className="rp-field"><span>본문</span><textarea className="input" rows={16} maxLength={20000} value={d.body} disabled={busy} onChange={e => setD({ ...d, body: e.target.value })} /></label>
    {m.files.length > 0 && <div className="rp-field"><span>첨부 파일 {m.files.length}개</span><ul className="rv-mail-files">{m.files.map(f => <li key={f}>{f}</li>)}</ul></div>}
    <p className="rv-sub">확인해도 메일은 나가지 않습니다. 보내기는 회사 메일에서 직접 합니다.</p>
    <span className="rv-more">
      {changed && <Button kind="outline" size="sm" disabled={busy || !d.subject.trim() || !d.body.trim()} onClick={() => void act(false)}>메일 저장</Button>}
      {reviewer && (changed || m.status !== '확인함') && <Button size="sm" disabled={busy || !d.to.trim() || !d.subject.trim() || !d.body.trim()} onClick={() => void act(true)}>{changed ? '저장하고 확인' : '메일 확인'}</Button>}
    </span>
  </section>
}
