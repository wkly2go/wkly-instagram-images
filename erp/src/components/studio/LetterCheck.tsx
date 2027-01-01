// 이번 월요일 레터를 저절로 채워 보여 주고, 관리자가 한 번 누르면 저장 · 배포로 보내기 · 월요일 10시 예약까지 이어짐
//  (2027-01-01 대표 '모든 컨테츠는 간단하게 승인 배포 버튼만 눌러서 배포하게 만들어')
//  사람이 고친 글은 그대로 두고 새로 올라온 글만 더한다. 보는 글 그대로만 예약하고, 누르지 않으면 나가지 않는다
import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Pencil, Send } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { uploadProblem } from '../../lib/contentReview'
import { shortDate, weekday } from '../../lib/date'
import { Link } from '../../lib/router'
import { letterIssues, letterText, type LetterDoc } from '../../lib/studio/letter'
import { canBook, DAY_LIMIT, letterHash, type LetterReaders } from '../../lib/studio/letterSend'
import { letterNow } from '../../lib/studio/readyLine'
import { Button, Empty, Modal } from '../ui'
import { letterCover } from './letterCover'
import { LetterFrame } from './LetterFrame'
import './Letter.css'
import { LEGAL_EMPTY, LegalCheck } from './LegalCheck'

/** 연 때의 글로 고정 */
interface Got { doc: LetterDoc; block: string[] }

export function LetterCheck({ issue, today, place = '', onSkip = null, onClose, onDone }: { issue: string; today: string; place?: string; onSkip?: (() => void) | null; onClose: () => void; onDone: () => void }) {
  const { api, me, toast } = useApp()
  const boss = me.role === 'admin' && !me.is_agent, day = `${shortDate(issue)}(${weekday(issue)})`
  const [got, setGot] = useState<Got | null>(null), [error, setError] = useState(''), [step, setStep] = useState('')
  // 누르다 멈췄을 때 다시 눌러도 같은 저장 · 같은 검수 건을 이어 씀
  const revision = useRef(0), fresh = useRef(crypto.randomUUID())
  useEffect(() => {
    let live = true
    void (async () => {
      const now = await letterNow(api, issue, await api.listReviews())
      if (live) { revision.current = now.revision; setGot(now) }
    })().catch(e => { if (live) setError(friendlyError(e)) })
    return () => { live = false }
  }, [api, issue])
  const people = useAsync(() => (boss ? api.letterReaders(issue) : Promise.resolve(null)), [api, issue, boss], null as LetterReaders | null), n = people.data
  const block = got?.block ?? [], warn = got ? letterIssues(got.doc).filter(x => !x.block) : []
  const edit = `/review?m=letter&letter=${issue}`

  const [legal, setLegal] = useState(LEGAL_EMPTY)
  const book = async () => {
    if (!got) return
    const { doc } = got
    try {
      setStep('저장하는 중')
      const row = await api.letter(issue), mine = await letterHash(doc, issue)
      if ((row?.revision ?? 0) !== revision.current) throw new Error('그사이 다른 사람이 고쳤습니다. 창을 닫고 다시 열어 확인해 주세요.')
      const all = await api.listReviews(), had = all.find(r => r.id === (row?.review_id ?? fresh.current) && r.status !== '내림')
      let id = had?.id ?? fresh.current, version = had?.version ?? 0
      // 이미 배포로 보낸 글과 보는 글이 같으면 그 검수 건 그대로, 다르면 보는 글로 새 판을 올림
      if (!had || !row?.sent_doc || row.review_id !== had.id || await letterHash(row.sent_doc, issue) !== mine) {
        if (!row || await letterHash(row.doc, issue) !== mine) revision.current = await api.saveLetter(issue, revision.current, doc)
        const title = `더위클리 레터 ${issue.replaceAll('-', '.')}`, files = [await letterCover(doc, issue)], problem = uploadProblem(title, files)
        if (problem) throw new Error(problem)
        version += 1
        await api.submitReview({ id, version, title, kind: '뉴스레터', caption: letterText(doc), files }, () => setStep('올리는 중'))
        await api.linkLetter(issue, id, doc).catch(() => new Promise(ok => window.setTimeout(ok, 1500)).then(() => api.linkLetter(issue, id, doc)))
      }
      setStep('예약하는 중')
      await api.legalOk(id, version, legal.answers)
      await api.bookLetter(issue, id, version, mine)
      toast(`${day} 오전 10시에 보내도록 예약했습니다.`)
      onDone()
    } catch (e) { toast(friendlyError(e)); setStep('') }
  }
  return (
    <Modal wide title={`더위클리 레터 · ${day} 오전 10시`} onClose={onClose} actions={<>
      <Link className="btn btn-outline" to={edit}><Pencil size={14} /> 고치기</Link>
      {onSkip && <Button kind="outline" disabled={!!step} onClick={onSkip}>다음 {place} <ChevronRight size={14} /></Button>}
      {boss && <Button kind="primary" disabled={!!step || !got || block.length > 0 || !n?.readers || !canBook(issue, Date.now()) || !legal.ready} onClick={() => void book()}><Send size={15} /> {step || '확인하고 월요일 10시에 보내기'}</Button>}
    </>}>
      {error ? <p className="rv-sub" role="alert">{error}</p> : !got ? <Empty>지난주에 올라온 글로 채우는 중</Empty> : <div className="ltr-look">
        <ul className="ltr-facts">
          <li><b>제목</b><span>{got.doc.subject}</span></li>
          <li><b>받는 분</b><span>{!boss ? `관리자가 확인하면 ${day} 오전 10시에 나갑니다.` : people.error ?? (n ? `광고 메일까지 동의한 구독자 ${n.readers}명` : '세는 중')}</span></li>
          {n && n.notice > 0 && <li><b>동의 결과</b><span>{n.notice}명의 메일 맨 아래에 광고 수신에 동의한 날과 처리 결과가 한 줄 들어갑니다.</span></li>}
          {today <= got.doc.to && <li><b>담은 글</b><span>오늘까지 올라온 글입니다. 일요일까지 더 올라올 글을 담으려면 월요일 10시 전에 확인해 주세요.</span></li>}
        </ul>
        {n && n.readers > DAY_LIMIT && <p className="st-note" role="alert">받는 분이 {n.readers}명입니다. 무료 메일 도구는 하루 100통까지라 일부가 못 나갈 수 있습니다.</p>}
        {block.length > 0 && <div className="st-note" role="alert"><b>먼저 채울 것</b><ul>{block.map(x => <li key={x}>{x}</li>)}</ul></div>}
        {warn.length > 0 && <ul className="iva-dots">{warn.map(x => <li key={x.text}>{x.text}</li>)}</ul>}
        <LetterFrame doc={got.doc} issue={issue} phone={false} />
        {boss && !block.length && <LegalCheck kinds={['뉴스레터']} text={letterText(got.doc)} seen={issue} onChange={setLegal} />}
      </div>}
    </Modal>
  )
}
