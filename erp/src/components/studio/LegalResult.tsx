// 배포 창의 법률 검토 결과: 검토는 Claude 가 하고(함수 legal-check) 여기에는 결과와 까닭만 보인다 (대표 2027-01-01 '체크해서 알려주기만해 우리는 법률 지식이 없어')
//  사람에게 항목을 누르게 하지 말 것. 기록에 없는 사실 하나만 법률 낱말 없이 묻는다
import { useEffect, useState } from 'react'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { Link } from '../../lib/router'
import { makePath } from '../../lib/studio/makeTabs'
import { CHECKS, type LegalResult as Result } from '../../lib/studio/legalRules'
import { Button } from '../ui'
import './Legal.css'

const HEAD: Record<Result['state'], string> = { ok: '통과했습니다', fix: '고칠 곳이 있습니다', ask: '한 가지만 알려 주세요' }
const NAME = Object.fromEntries(CHECKS.map(c => [c.key, c.name]))
const MARK: Record<Result['state'], string> = { ok: '통과', fix: '고칠 것', ask: '확인' }

/** target 은 편(slot:id)이나 검수 건(review:id). 함께 나갈 홈페이지 글 · 레터는 text 로. stamp 가 바뀌면 다시 본다 */
export function LegalResult({ target, text, kind, later, stamp, onReady }: { target?: string; text?: string; kind?: '홈페이지' | '뉴스레터'; later?: boolean; stamp: string; onReady: (ok: boolean) => void }) {
  const { api, toast } = useApp()
  const [again, setAgain] = useState(0), [busy, setBusy] = useState(false)
  const { data, loading, error } = useAsync(async () => {
    const [a, b] = await Promise.all([target ? api.legalLook(target) : null, text?.trim() ? api.legalText(kind ?? '홈페이지', text, !!later) : null])
    const more = b ? (a ? b.items.filter(i => i.state !== 'ok').map(i => ({ ...i, say: `${kind ?? '홈페이지'} 글: ${i.say}` })) : b.items) : []
    const items = [...(a?.items ?? []), ...more]
    return { items, state: (items.some(i => i.state === 'fix') ? 'fix' : items.some(i => i.state === 'ask') ? 'ask' : 'ok') as Result['state'] }
  }, [api, target, text, stamp, again], null as Result | null)
  const ok = !loading && !error && data?.state === 'ok'
  useEffect(() => onReady(ok), [ok]) // eslint-disable-line react-hooks/exhaustive-deps
  const tell = async (id: string, yes: boolean) => {
    setBusy(true)
    try { await api.legalAnswer(target!, id, yes); setAgain(n => n + 1) } catch (e) { toast(friendlyError(e)) } finally { setBusy(false) }
  }
  const waiting = loading || !data
  return <section className="lc" aria-label="법률 검토" aria-busy={waiting}>
    <header><h4>법률 검토</h4><span className={!waiting && data.state === 'fix' ? 'bad' : undefined} role="status">{error ? '검토하지 못했습니다' : waiting ? 'Claude가 그림과 글을 보고 있습니다' : HEAD[data.state]}</span><Link to={makePath('legal')}>기준 보기</Link></header>
    {error ? <p className="lc-stop" role="alert">{error} <Button kind="outline" size="sm" onClick={() => setAgain(n => n + 1)}>다시 검토</Button></p> : !waiting && <ul>{[...data.items].sort((a, b) => Number(a.state === 'ok') - Number(b.state === 'ok')).map((i, n) => <li key={`${i.key}${n}`} className={`is-${i.state}`}>
      <b>{NAME[i.key]}</b><p>{i.say}{i.q && <strong>{i.q}</strong>}</p>
      {i.q && i.id && target ? <div><Button kind="outline" size="sm" disabled={busy} onClick={() => void tell(i.id!, true)}>네</Button><Button kind="outline" size="sm" disabled={busy} onClick={() => void tell(i.id!, false)}>아니요</Button></div>
        : i.key === 'ad' && i.state === 'ok' && target ? <div><Button kind="outline" size="sm" disabled={busy} onClick={() => void tell('gift', true)}>받은 것이 있음</Button></div> : <span>{MARK[i.state]}</span>}
    </li>)}</ul>}
  </section>
}
