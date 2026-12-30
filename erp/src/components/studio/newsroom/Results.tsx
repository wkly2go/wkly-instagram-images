import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { friendlyError } from '../../../lib/api'
import { useApp, useAsync } from '../../../lib/app'
import { MEDIA_NAME, mediaOf } from '../../../lib/contentReview'
import { dateTimeLabel } from '../../../lib/date'
import type { NewsApi } from '../../../lib/studio/newsApi'
import { perThousand, type Article, type Progress } from '../../../lib/studio/newsDesk'
import { ask } from '../../Ask'
import { Button, Empty } from '../../ui'

const metrics = { views: '조회', reach: '도달', saves: '저장', shares: '공유', likes: '좋아요', comments: '댓글' }
const milestones = [['15분 점검', 15], ['24시간 점검', 1440], ['7일 점검', 10080]] as const
const kinds = [...milestones.map(x => x[0]), '정정 접수', '정정 확인', '후속 취재']
export default function Results({ article: a, news, reviewer, refresh }: { article: Article; news: NewsApi; reviewer: boolean; refresh: () => void }) {
  const { toast } = useApp()
  const { data, error, reload } = useAsync<Progress | null>(() => news.status(a.id), [news, a.id], null)
  const [phone, setPhone] = useState(false), [desktop, setDesktop] = useState(false)
  const [busy, setBusy] = useState(false), [reason, setReason] = useState('')
  const [kind, setKind] = useState(kinds[0]), [note, setNote] = useState('')
  const [issue, setIssue] = useState('')
  const home = data?.channels.find(c => c.service === 'homepage')
  const url = home?.url
  useEffect(() => { setPhone(false); setDesktop(false) }, [url])
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden && !busy) reload() }, 60000)
    return () => window.clearInterval(timer)
  }, [busy, reload])
  async function request(fn: () => Promise<void>, text: string) {
    if (busy) return
    setBusy(true); setIssue('')
    try { await fn(); toast(text); reload(); refresh() }
    catch (e) { const s = friendlyError(e); setIssue(s); toast(s) }
    finally { setBusy(false) }
  }
  if (!data || error) return <Empty>{error || '발행 기록을 불러오는 중'} <Button kind="outline" onClick={reload}>다시 불러오기</Button></Empty>
  return <>
    <div className="nd-line">
      <h3>채널별 발행 결과</h3><Button size="sm" kind="outline" onClick={reload}><RefreshCw size={14}/> 새로 고침</Button>
    </div>
    <p className="nd-quiet">현재 화면은 1분마다 갱신됩니다. 실적은 기존 수집기가 확인한 마지막 값입니다. 측정되지 않은 항목은 — 로 표시합니다.</p>
    {issue && <p className="nd-alert" role="alert">{issue}</p>}
    {data.held_at && <p className="nd-alert">보류 중 · {data.hold_reason} · {dateTimeLabel(data.held_at)}</p>}
    <div className="nd-grid">
      {data.channels.map(c => <section key={c.service} className="nd-box">
        <h3>{MEDIA_NAME[c.service]} <span>{c.status}</span></h3>
        <div className="nd-actions">
          <span>{c.posted_at ? '게시 ' + dateTimeLabel(c.posted_at) : c.publish_at ? '예정 ' + dateTimeLabel(c.publish_at) : '시각 미정'}</span>
          {c.url && mediaOf(c.url) === c.service && <a className="nd-link" href={c.url} target="_blank" rel="noreferrer">게시물 열기 ↗</a>}
        </div>
        {c.error && <p className="nd-alert">{c.error}</p>}
        {c.status === '확인 필요' && <p>전송 결과가 불분명합니다. 실제 게시 여부를 대조할 때까지 재시도를 막습니다.</p>}
        {c.status === '실패' && reviewer && !data.held_at && <div><Button disabled={busy} kind="outline" onClick={async () => {
          if (await ask(MEDIA_NAME[c.service] + '에 게시되지 않은 것을 확인하고 이 채널만 다시 시도할까요?')) void request(() => news.retry(a.id, c.service), '재시도를 요청했습니다.')
        }}>이 채널만 다시 시도</Button></div>}
        <dl className="nd-numbers">{(Object.keys(metrics) as (keyof typeof metrics)[]).map(k => <div key={k}><dt>{metrics[k]}</dt><dd>{c.metrics?.[k]?.toLocaleString() ?? '—'}</dd></div>)}</dl>
        {c.metrics && c.metrics.reach != null && c.metrics.reach > 0 && <p>도달 1,000회당　저장 {perThousand(c.metrics.saves, c.metrics.reach)}　공유 {perThousand(c.metrics.shares, c.metrics.reach)}</p>}
        <p className="nd-quiet">{c.metrics?.measured_at ? '측정 ' + dateTimeLabel(c.metrics.measured_at) : '측정값 없음'}</p>
      </section>)}
    </div>
    {!url && <p className="nd-quiet">회사 PC에서 아임웹 로그인과 확장 프로그램, 홈페이지 게시 화면을 유지하세요. 확인된 실제 주소가 도착할 때까지 SNS가 대기합니다.</p>}
    {url && home?.status === '올림' && !data.confirmed_at && reviewer && !data.held_at && <section className="nd-box nd-form">
      <h3>로그아웃 상태의 원문 확인</h3>
      <p>기자명, 본문, 대표 사진, 출처 링크와 이해관계 표시를 모두 대조하세요.</p>
      <label className="nd-check"><input type="checkbox" checked={phone} onChange={e => setPhone(e.target.checked)} />휴대폰 확인</label>
      <label className="nd-check"><input type="checkbox" checked={desktop} onChange={e => setDesktop(e.target.checked)} />PC 확인</label>
      <div><Button kind="primary" disabled={busy || !desktop || !phone} onClick={async () => {
        if (await ask(a.social.length ? '확인한 원문 주소를 연결하고 승인된 SNS 발행을 시작할까요?' : '홈페이지 확인을 기록할까요?')) void request(() => news.confirm(a.id, url), '원문 확인을 기록했습니다.')
      }}>{a.social.length ? '원문 확인 후 SNS 발행' : '원문 확인 완료'}</Button></div>
    </section>}
    {data.confirmed_at && <p>원문 확인 완료 · {dateTimeLabel(data.confirmed_at)}</p>}
    <div className="nd-grid nd-form">
      <section className="nd-box">
        <h3>후속 점검</h3>
        {home?.posted_at && milestones.map(([name, minutes]) => <p key={name}>{name}　{dateTimeLabel(new Date(Date.parse(home.posted_at!) + minutes * 60000).toISOString())}</p>)}
        <select aria-label="기록 종류" value={kind} onChange={e => setKind(e.target.value)}>{kinds.map(k => <option key={k}>{k}</option>)}</select>
        <textarea rows={3} aria-label="후속 점검 내용" value={note} maxLength={3000} onChange={e => setNote(e.target.value)} placeholder="관찰한 변화, 정정 전후와 근거, 채널별 조치, 다음 취재를 기록하세요."/>
        <p className="nd-quiet">이력에만 남습니다. 정정이 필요하면 발행도 별도로 보류하세요.</p>
        <div><Button kind="outline" disabled={busy || !note.trim()} onClick={() => void request(async () => { await news.follow(a.id, kind, note); setNote('') }, '점검을 기록했습니다.')}>기사 이력에 저장</Button></div>
      </section>
      {reviewer && <section className="nd-box">
        <h3>발행 보류와 정정</h3>
        <p>아직 시작하지 않은 작업을 멈춥니다. 이미 게시했거나 외부에 전송한 건은 원문과 채널에서 별도로 정정해야 합니다.</p>
        {data.held_at ? <div><Button kind="outline" disabled={busy} onClick={async () => {
          if (await ask('내용을 바꾸지 않고 같은 승인본의 발행을 재개할까요?')) void request(() => news.resume(a.id), '재개를 요청했습니다.')
        }}>같은 승인본 재개</Button></div> : <>
          <input aria-label="보류 사유" value={reason} onChange={e => setReason(e.target.value)} placeholder="보류 사유" maxLength={500}/>
          <div><Button kind="outline" disabled={busy || !reason.trim()} onClick={() => void request(async () => { await news.hold(a.id, reason); setReason('') }, '남은 발행을 보류했습니다.')}>대기 중인 발행 보류</Button></div>
        </>}
      </section>}
    </div>
  </>
}
