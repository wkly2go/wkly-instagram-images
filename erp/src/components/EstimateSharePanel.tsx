// 견적 고객 확인 링크 (2026-12-22) — 설계 › 견적 화면의 한 칸. 규칙 lib/estimateShare.ts
//  - '고객 확인 링크 만들기'를 눌러야만 만든다(자동 없음). 고객용 사본에는 품목 · 규격 · 단위 · 수량 · 단가 · 금액 · 합계만 들어간다
//  - 링크 주소는 만든 직후 한 번만 보인다(서버에는 토큰의 sha256 만 남음). 메일 · 문자는 보내지 않고 담당자가 복사해 전한다
//  - 고객 답은 이 칸을 열 때 읽는다(알림 · 예약 없음)
import { useState } from 'react'
import { Badge, Button, type Tone } from './ui'
import { useAction, useApp, useAsync } from '../lib/app'
import { copyText } from '../lib/board'
import { VARIANT_LABELS, type DesignBase, type DesignProject, type Estimate, type EstimateLine } from '../lib/design'
import { buildShareSnapshot, latestResponse, sharePath, shareProblems, shareState, type EstimateShare, type ShareSource, type ShareState } from '../lib/estimateShare'
import './EstimateSharePanel.css'

const TONE: Record<ShareState, Tone> = { 확인: 'blue', '수정 요청': 'red', 대기: 'yellow', 만료: 'gray', 취소: 'gray' }
const LABEL: Record<ShareState, string> = { 확인: '고객 확인', '수정 요청': '수정 요청', 대기: '답 기다림', 만료: '기한 지남', 취소: '끈 링크' }
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' }) : '')

export default function EstimateSharePanel({ project, base, est, lines, confirmed }: { project: DesignProject; base: DesignBase; est: Estimate; lines: EstimateLine[]; confirmed: boolean }) {
  const { api, toast } = useApp()
  const { run, busy } = useAction()
  const { data: shares, reload } = useAsync(() => api.listEstimateShares([est.id]), [est.id], [] as EstimateShare[])
  const [fresh, setFresh] = useState<{ id: string; url: string } | null>(null)

  const variant = est.variant === 'standard' ? '' : ` (${VARIANT_LABELS[est.variant]})`
  const source: ShareSource = {
    title: `${project.estimate_rules?.doc?.title?.trim() || project.name}${variant}`,
    revision: est.revision,
    lines,
    totals: est.totals,
    tradeNames: Object.fromEntries(base.trades.map(t => [t.code, t.name])),
  }
  // 견적을 바꿔 고른 직후에는 앞 견적의 줄이 잠깐 남아 있을 수 있다 — 그 사이에는 만들지 못하게
  const ready = lines.length > 0 && lines.every(l => l.estimate_id === est.id)
  const problems = ready ? shareProblems(source) : []
  const answer = latestResponse(shares, est.id)

  const make = () => {
    if (!confirmed && !window.confirm('아직 확정하지 않은 견적 초안입니다. 그래도 고객에게 보여 줄 링크를 만들까요?')) return
    void run(async () => {
      const r = await api.createEstimateShare(est.id, buildShareSnapshot(source))
      setFresh({ id: r.share.id, url: `${window.location.origin}${sharePath(r.token)}` })
      reload()
    }, '고객 확인 링크를 만들었습니다. 주소를 복사해 고객에게 보내 주세요.')
  }
  const copy = async () => { if (fresh) toast((await copyText(fresh.url)) ? '링크를 복사했습니다.' : '복사하지 못했습니다. 주소를 직접 골라 복사해 주세요.') }
  const off = (s: EstimateShare) => {
    if (!window.confirm('이 링크를 끌까요? 고객이 더는 열 수 없습니다.')) return
    void run(async () => { await api.revokeEstimateShare(s.id); if (fresh?.id === s.id) setFresh(null); reload() }, '링크를 껐습니다.')
  }

  return (
    <section className="est-share" aria-label="고객 확인 링크">
      <div className="est-share-head">
        <strong>고객 확인</strong>
        {answer && <Badge tone={TONE[answer.response!]}>{LABEL[answer.response!]}</Badge>}
        <span className="est-share-gap" />
        <Button size="sm" kind="outline" disabled={busy || !ready || problems.length > 0} onClick={make}>고객 확인 링크 만들기</Button>
      </div>
      {problems.length > 0
        ? <p className="est-share-note red">{problems.join(' ')}</p>
        : <p className="est-share-note">고객에게는 품목 · 규격 · 수량 · 단가 · 금액 · 합계만 보입니다. 링크는 14일 동안 열리고, 메일은 보내지 않으니 주소를 복사해 전해 주세요.</p>}
      {fresh && (
        <div className="est-share-new">
          <input className="input" readOnly value={fresh.url} aria-label="고객 확인 링크 주소" onFocus={e => e.currentTarget.select()} />
          <Button size="sm" onClick={() => void copy()}>링크 복사</Button>
          <p>이 주소는 지금만 보입니다. 화면을 떠나면 다시 볼 수 없으니 복사해 두세요.</p>
        </div>
      )}
      {shares.length > 0 && (
        <ul className="est-share-list">
          {shares.map(s => {
            const st = shareState(s)
            return (
              <li key={s.id}>
                <Badge tone={TONE[st]}>{LABEL[st]}</Badge>
                <span className="when">{day(s.created_at)} 만듦{st === '대기' ? ` · ${day(s.expires_at)}까지` : ''}</span>
                {s.response && <span className="who">{s.responder_name} · {day(s.responded_at)}</span>}
                {st === '대기' && <Button size="sm" kind="ghost" disabled={busy} onClick={() => off(s)}>링크 끄기</Button>}
                {s.responder_note && <p className="said">{s.responder_note}</p>}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
