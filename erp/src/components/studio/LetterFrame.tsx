// 뉴스레터를 받는 사람이 보는 모양 그대로 · 확인하고 월요일 10시에 보내기 (2026-12-25 · 12-31)
import { useMemo, useState } from 'react'
import { Download, Send } from 'lucide-react'
import { useAction, useApp, useAsync } from '../../lib/app'
import { mdWithDay } from '../../lib/interviews'
import { letterHtml, letterText, type LetterDoc } from '../../lib/studio/letter'
import { canBook, DAY_LIMIT, HOME, letterHash, type LetterReaders, type LetterSend } from '../../lib/studio/letterSend'
import { ask } from '../Ask'
import { Badge, Button } from '../ui'
import './Letter.css'
import { LEGAL_EMPTY, LegalCheck } from './LegalCheck'

export function LetterFrame({ doc, issue, phone }: { doc: LetterDoc; issue: string; phone?: boolean }) {
  // 틀 안에서는 스크립트가 돌지 않고, 링크만 새 창으로 열림
  const html = useMemo(() => letterHtml(doc, issue, window.location.origin).replace('<head>', '<head><base target="_blank">'), [doc, issue])
  return <div className={`ltr-frame${phone ? ' phone' : ''}`}><iframe title="뉴스레터 미리 보기" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={html} /></div>
}

/** 확인하고 월요일 오전 10시에 보내기 (2026-12-31 대표가 카드에서 '확인하면 10시에 자동 발송'을 고름)
 *  누른 사람이 본 글 그대로만 나간다. 확인하지 않은 호 · 확인한 뒤 바뀐 호는 나가지 않는다 */
export function LetterPost({ doc, issue, review, version, open, onDone }: { doc: LetterDoc; issue: string; review: string; version: number; /** 검수 대기나 승인 상태인지 */ open: boolean; onDone: () => void }) {
  const { api, me, version: turn } = useApp()
  const { run, busy } = useAction()
  const [again, setAgain] = useState(0), [legal, setLegal] = useState(LEGAL_EMPTY)
  const sent = useAsync(() => api.letterSend(issue), [api, issue, turn, again], null as LetterSend | null)
  const boss = me.role === 'admin' && !me.is_agent, can = open && canBook(issue, Date.now())
  const people = useAsync(() => (boss && can ? api.letterReaders(issue) : Promise.resolve(null)), [api, issue, boss, can], null as LetterReaders | null)
  const s = sent.data?.review_id === review ? sent.data : null, n = people.data
  const day = mdWithDay(issue)
  const book = async () => {
    if (!n || !(await ask(`${day} 오전 10시에 광고 메일까지 동의한 구독자 ${n.readers}명에게 이 글 그대로 보낼까요?`))) return
    const hash = await letterHash(doc, issue)
    if (await run(async () => { await api.legalOk(review, version, legal.answers); await api.bookLetter(issue, review, version, hash) }, `${day} 오전 10시에 보내도록 예약했습니다.`)) { setAgain(again + 1); onDone() }
  }
  const cancel = async () => {
    if (await ask('예약을 취소할까요? 다시 확인하기 전에는 나가지 않습니다.') && await run(() => api.cancelLetter(issue), '예약을 취소했습니다.')) setAgain(again + 1)
  }
  const take = () => {
    const url = URL.createObjectURL(new Blob([letterHtml(doc, issue, HOME)], { type: 'text/html;charset=utf-8' }))
    Object.assign(document.createElement('a'), { href: url, download: `더위클리레터_${issue.replaceAll('-', '')}.html` }).click()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  const booked = s?.status === '예약'
  return <div className="ltr-post">
    {sent.error ? <p className="rv-sub" role="alert">{sent.error}</p> : s && <p className="ltr-sent" role="status"><Badge tone={booked || s.status === '보냄' ? 'green' : s.status === '못 보냄' || s.status === '일부 보냄' ? 'red' : 'gray'}>{booked ? '발송 예약' : s.status}</Badge> <span>{booked ? `${day} 오전 10시에 저절로 나갑니다.` : s.sent > 0 ? `${s.sent}명에게 보냈습니다.` : ''}{s.note ? ` ${s.note}` : ''}</span></p>}
    {can && !booked && (boss ? <>
      {people.error ? <p className="rv-sub" role="alert">{people.error}</p> : <ul className="ltr-facts">
        <li><b>보내는 때</b><span>{day} 오전 10시</span></li>
        <li><b>받는 분</b><span>{n ? `광고 메일까지 동의한 구독자 ${n.readers}명` : '세는 중'}</span></li>
        <li><b>수신 거부</b><span>사람마다 자기 주소로 들어갑니다.</span></li>
        {n && n.notice > 0 && <li><b>동의 결과</b><span>{n.notice}명의 메일 맨 아래에 광고 수신에 동의한 날과 처리 결과가 한 줄 들어갑니다. 한 사람에게 한 번만 알립니다.</span></li>}
      </ul>}
      {n && n.readers > DAY_LIMIT && <p className="st-note" role="alert">받는 분이 {n.readers}명입니다. 무료 메일 도구는 하루 100통까지라 일부가 못 나갈 수 있습니다.</p>}
      <LegalCheck kinds={['뉴스레터']} text={letterText(doc)} seen={`${review}:${version}`} onChange={setLegal} />
      <div className="iva-btns"><Button kind="primary" disabled={busy || !n?.readers || !legal.ready} onClick={() => void book()}><Send size={14} /> 확인하고 월요일 10시에 보내기</Button></div>
      <p className="rv-sub">누르지 않으면 이번 호는 나가지 않습니다. 누른 뒤 글을 고치면 예약이 풀리니 다시 확인해 주세요.</p>
    </> : <p className="rv-sub">관리자가 확인하면 {day} 오전 10시에 저절로 나갑니다.</p>)}
    {!s && open && !can && <p className="rv-sub">보내는 때가 지났거나 월요일 호가 아니라 저절로 보낼 수 없습니다.</p>}
    <div className="iva-btns">
      {booked && boss && <Button kind="outline" size="sm" disabled={busy} onClick={() => void cancel()}>예약 취소</Button>}
      <Button kind="outline" size="sm" onClick={take}><Download size={13} /> 메일 파일 받기</Button>
    </div>
  </div>
}
