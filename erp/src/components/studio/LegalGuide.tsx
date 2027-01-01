// 제작 › 법률 검토: 허용되는 예와 안 되는 예, 배포 전에 확인할 것, 근거 법령과 판례 (대표 2027-01-01 '법률 검토 가이드라인탭을 만들어'). 글은 lib/studio/legal.ts 에서만
import { useState } from 'react'
import { CHECKS } from '../../lib/studio/legalRules'
import { LAWS, LEGAL_CLAIM, LEGAL_NOTE, LEGAL_READ, LEGAL_RULES, TOPICS, type LawKey, type Verdict } from '../../lib/studio/legal'
import { Badge } from '../ui'
import './Legal.css'

const SHOW: ('전체' | Verdict)[] = ['전체', '됨', '조건부', '안 됨']
const HEAD: Record<Verdict, string> = { 됨: '써도 되는 것', 조건부: '확인하면 되는 것', '안 됨': '쓰지 않는 것' }

/** 판결 날짜와 사건 번호 중간에서 줄이 나뉘지 않게 */
const tied = (name: string) => name.replace(/(\d+\.|선고|자) (?=\d|선고|자)/g, '$1\u00a0').replace(/(\d) (판결|결정)$/, '$1\u00a0$2')

export default function LegalGuide() {
  const [topic, setTopic] = useState(TOPICS[0].key)
  const [show, setShow] = useState<(typeof SHOW)[number]>('전체')
  const t = TOPICS.find(x => x.key === topic) ?? TOPICS[0]
  const used = [...new Set(t.cases.flatMap(c => c.law ?? []))] as LawKey[]
  const rows = (['됨', '조건부', '안 됨'] as Verdict[]).filter(v => show === '전체' || v === show).map(v => ({ v, cases: t.cases.filter(c => c.v === v) })).filter(x => x.cases.length)
  return <section className="lg">
    <p className="lg-note"><b>변호사 자문이 아닙니다</b><span>{LEGAL_NOTE}</span></p>
    <div className="lg-two">
      <section><h3>배포 규칙</h3><ul>{LEGAL_RULES.map(x => <li key={x}>{x}</li>)}</ul></section>
      <section><h3>Claude가 보는 것</h3><dl>{CHECKS.map(c => <div key={c.key}><dt>{c.name}</dt><dd>{c.line}</dd></div>)}</dl></section>
    </div>
    <section>
      <h3>사례로 보는 기준</h3>
      <div className="lg-pick" role="group" aria-label="주제">{TOPICS.map(x => <button key={x.key} type="button" aria-pressed={x.key === t.key} onClick={() => setTopic(x.key)}>{x.name}</button>)}</div>
      <div className="lg-line"><p>{t.line}</p><div className="lg-show" role="group" aria-label="보기">{SHOW.map(s => <button key={s} type="button" aria-pressed={s === show} onClick={() => setShow(s)}>{s}</button>)}</div></div>
      {rows.map(({ v, cases }) => <div key={v} className={`lg-group ${v === '안 됨' ? 'no' : v === '됨' ? 'ok' : 'if'}`}>
        <h4>{HEAD[v]} <b>{cases.length}</b></h4>
        <ul>{cases.map(c => <li key={c.what}>
          <strong>{c.what}</strong><p>{c.why}</p><p className="lg-do"><b>{v === '안 됨' ? '대신' : '할 일'}</b>{c.do}</p>
          <small>{c.law ? c.law.map(k => <span key={k}>{tied(LAWS[k].name)}</span>) : '회사 규칙'}</small>
        </li>)}</ul>
      </div>)}
    </section>
    <section>
      <h3>{t.name}의 근거</h3>
      <table><thead><tr><th>법령과 판례</th><th>읽은 요지</th><th>확실한 정도</th></tr></thead>
        <tbody>{used.map(k => <tr key={k}><td><a href={LAWS[k].url} target="_blank" rel="noopener noreferrer">{tied(LAWS[k].name)}</a></td><td>{LAWS[k].gist}</td><td><Badge>{LAWS[k].sure}</Badge></td></tr>)}</tbody></table>
      <p className="lg-read">{Number(LEGAL_READ.slice(0, 4))}년 {Number(LEGAL_READ.slice(5, 7))}월 {Number(LEGAL_READ.slice(8))}일에 읽은 요지입니다. 법이 바뀌었을 수 있으니 분쟁 전에는 원문을 다시 봅니다.</p>
    </section>
    <section><h3>내려 달라는 연락을 받으면</h3><ol>{LEGAL_CLAIM.map(x => <li key={x}>{x}</li>)}</ol></section>
  </section>
}
