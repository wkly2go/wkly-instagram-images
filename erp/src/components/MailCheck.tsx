// 보내기 전 확인 · 보낸 결과 (메일 쓰기 · 2026-12-31)
//  여기서 본 그대로만 나감(저장 번호 · 첨부의 고친 때 · 주의를 서버가 다시 견줌). 누른 뒤 5초 안에 취소하거나 창을 닫으면 아무것도 나가지 않음
//  갔는지 모르면 '보내기'를 다시 보이지 않고 '보냈는지 확인'만 (두 번 보내지 않게)
import { useEffect, useState } from 'react'
import { breakAddr, breakName } from '../lib/breakName'
import { useApp } from '../lib/app'
import { MAIL_FROM, MAIL_NAMES, fromName, isOwnAddr, missingFile, otherCompany, sentName, type MailDraft } from '../lib/mailRules'
import { sizeOf } from './MailFiles'
import { Badge, Button } from './ui'

export function MailCheck({ d, prefix, nameOf, known, warns, changed, sure, setSure, counting }: {
  d: MailDraft; prefix: string; nameOf: (a: string) => string | null | undefined
  /** 주고받은 적 있는 주소 (못 읽었으면 null — '처음'이라고 짐작하지 않음) */
  known: string[] | null; warns: Record<string, string[]>; changed: string[]
  sure: boolean; setSure: (v: boolean) => void; /** 세는 중이면 확인 표시를 잠금 */ counting: boolean
}) {
  const { me, profiles } = useApp()
  const who = (label: string, list: string[]) => list.length > 0 && (
    <>
      <dt>{label}</dt>
      <dd className="mck-who">
        {list.map(a => (
          <span key={a}>{nameOf(a) && <b>{nameOf(a)}</b>} <span className="mcp-mail">{breakAddr(a)}</span>{known && !known.includes(a) && !isOwnAddr(a, profiles) && <Badge tone="yellow">처음 보내는 주소</Badge>}</span>
        ))}
      </dd>
    </>
  )
  const other = otherCompany(d)
  const warned = d.files.some(f => (warns[f.id] ?? []).length)
  return (
    <div className="mck">
      <dl>
        {who('받는 사람', d.to_addrs)}
        {who('참조', d.cc_addrs)}
        {who('숨은 참조', d.bcc_addrs)}
        <dt>보내는 이름</dt>
        <dd><b>{fromName(d.company, me)}</b> <span className="mcp-mail">{breakAddr(MAIL_FROM)}</span></dd>
        <dt>제목</dt>
        <dd><b>{d.subject}</b></dd>
      </dl>
      <div className="mck-body">
        {d.body.trimEnd()}
        {d.sign.trim() && <span className="mck-sign">{d.sign.trim()}</span>}
      </div>
      {other && <p className="mck-note"><Badge tone="yellow">회사 이름</Badge> {MAIL_NAMES[d.company]} 메일인데 글에 ‘{other}’가 있습니다.</p>}
      {d.files.length > 0 ? (
        <div className="mck-files" aria-label="첨부">
          {d.files.map(f => (
            <div key={f.id} className="mcp-file">
              <span className="mcp-fname">{breakName(sentName(f))}</span>
              <span className="mcp-fsize">{sizeOf(f)}</span>
              {((warns[f.id] ?? []).length > 0 || changed.includes(f.id)) && <span className="mcp-fwarn">{(warns[f.id] ?? []).map(w => <Badge key={w} tone="yellow">{w}</Badge>)}{changed.includes(f.id) && <Badge>붙인 뒤 고친 파일</Badge>}</span>}
            </div>
          ))}
        </div>
      ) : (
        missingFile(d, prefix) && <p className="mck-note"><Badge tone="yellow">첨부 없음</Badge> 파일을 붙이지 않은 메일입니다.</p>
      )}
      {warned && (
        <label className="mck-sure">
          <input type="checkbox" checked={sure} disabled={counting} onChange={e => setSure(e.target.checked)} />
          <span>첨부에 적힌 주의를 확인했습니다. 이대로 보냅니다.</span>
        </label>
      )}
    </div>
  )
}

export type SentState = { status: 'sending' } | { status: 'sent' | 'unknown'; error?: string; thread?: string | null }

export function MailSent({ d, state, demo, onCheck, checking }: { d: Pick<MailDraft, 'to_addrs' | 'cc_addrs' | 'bcc_addrs' | 'subject' | 'company'>; state: SentState; demo: boolean; onCheck: () => void; checking: boolean }) {
  const n = d.to_addrs.length + d.cc_addrs.length + d.bcc_addrs.length - 1
  // 오래 걸리면 무엇을 기다리는지 말해 줌
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (state.status !== 'sending') return
    const t = setTimeout(() => setSlow(true), 8000)
    return () => clearTimeout(t)
  }, [state.status])
  return (
    <div className="mck-done" role="status">
      <b>{state.status === 'sending' ? '보내는 중입니다' : state.status === 'sent' ? '보냈습니다' : '보냈는지 확인이 필요합니다'}</b>
      <span>{d.to_addrs[0]}{n > 0 ? ` 외 ${n}명` : ''}</span>
      <span>{d.subject}</span>
      {state.status === 'sending' && <span className="mcp-hint">{slow ? '첨부를 읽는 중이라 조금 더 걸립니다. ' : ''}이 창은 닫아도 됩니다. 결과가 나올 때까지 인트라넷은 끄지 마세요.</span>}
      {state.status === 'sent' && <span className="mcp-hint">{demo ? '체험 모드라 실제로 보내지는 않았습니다.' : `${MAIL_NAMES[d.company]} 이름으로 나갔습니다. 답장이 오면 알림으로 알려 드립니다.`}</span>}
      {state.status === 'unknown' && (
        <>
          <span className="mcp-hint">{state.error ?? '지메일의 답을 받지 못했습니다.'} 두 번 나가지 않게 다시 보내기는 막아 두었습니다.</span>
          <Button kind="primary" disabled={checking} onClick={onCheck}>{checking ? '확인 중' : '보냈는지 확인'}</Button>
        </>
      )}
    </div>
  )
}
