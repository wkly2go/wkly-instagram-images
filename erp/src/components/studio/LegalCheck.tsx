// 배포 단추 위의 법률 검토: 항목마다 사람이 하나씩 누름. 미리 눌러 두거나 한 번에 모두 누르는 단추를 만들지 말 것 (막는 곳은 DB 트리거 content_legal_guard)
import { useEffect, useState } from 'react'
import { makePath } from '../../lib/studio/makeTabs'
import { CHECKS, legalDone, legalScan, needs, type Answers, type CheckKey } from '../../lib/studio/legalRules'
import { Link } from '../../lib/router'
import './Legal.css'

export interface LegalState { answers: Answers; ready: boolean }
export const LEGAL_EMPTY: LegalState = { answers: {}, ready: false }

/** seen(편 · 판)이 바뀌면 답을 모두 비우고, 글만 고치면 글과 협찬 표시만 다시 묻는다 */
export function LegalCheck({ kinds, film, later, text, seen, onChange }: { kinds: string[]; film?: boolean; /** 팝업 스케줄 · 팝업순례: 사진 허락을 올린 뒤에 받음 */ later?: boolean; text: string; seen: string; onChange: (s: LegalState) => void }) {
  const [a, setA] = useState<Answers>({})
  const scan = legalScan(text)
  const ask = new Set<CheckKey>(film ? CHECKS.map(c => c.key) : kinds.flatMap(needs))
  const blocked = scan.stop.length > 0
  useEffect(() => { setA({}) }, [seen])
  useEffect(() => { setA(x => ({ ...x, text: undefined, ad: undefined })) }, [text])
  const done = !blocked && kinds.every(k => legalDone(k, a, film))
  useEffect(() => { onChange({ answers: a, ready: done }) }, [a, done]) // eslint-disable-line react-hooks/exhaustive-deps
  const left = [...ask].filter(k => !a[k]).length
  return <section className="lc" aria-label="법률 검토">
    <header><h4>법률 검토</h4><span>{blocked ? '고칠 것이 있습니다' : left ? `${left}가지 남음` : '마쳤습니다'}</span><Link to={makePath('legal')}>기준 보기</Link></header>
    {scan.stop.map(x => <p key={x} className="lc-stop">{x}</p>)}
    {scan.warn.map(x => <p key={x} className="lc-warn">{x}</p>)}
    <ul>{CHECKS.filter(c => ask.has(c.key)).map(c => <li key={c.key}>
      <p><b>{c.name}</b>{c.line}</p>
      <div role="group" aria-label={c.name}>
        <button type="button" aria-pressed={a[c.key] === 'ok'} onClick={() => setA(x => ({ ...x, [c.key]: 'ok' }))}>확인했습니다</button>
        {c.none && <button type="button" aria-pressed={a[c.key] === 'none'} onClick={() => setA(x => ({ ...x, [c.key]: 'none' }))}>{c.none}</button>}
        {later && c.key === 'image' && <button type="button" aria-pressed={a.image === 'later'} onClick={() => setA(x => ({ ...x, image: 'later' }))}>공식 이미지 그대로 쓰고 올린 뒤 허락받기</button>}
      </div>
    </li>)}</ul>
  </section>
}
