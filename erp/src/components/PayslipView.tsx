import type { MyPayslip, PayLine } from '../lib/hrDesk'
import './HrDesk.css'

const won = (n: number) => n.toLocaleString('ko-KR'), dot = (s: string) => s.replace(/-/g, '.')
/** 명세서 한 장 — 관리자가 보내기 전에 보는 것과 본인이 받는 것이 같은 모양 */
export function PayslipView({ s }: { s: Pick<MyPayslip, 'name' | 'company' | 'from_on' | 'to_on' | 'pay_on' | 'pays' | 'cuts' | 'gross' | 'cut' | 'net' | 'note'> & Partial<Pick<MyPayslip, 'no' | 'birthday'>> }) {
  const table = (head: string, list: PayLine[], sum: number) => (
    <table className="hrd-view">
      <thead><tr><th>{head}</th><th className="r">금액</th><th>계산 방법</th></tr></thead>
      <tbody>{list.filter(l => l.amount > 0).map((l, i) => <tr key={i}><td>{l.name}</td><td className="r">{won(l.amount)}</td><td>{l.how || '–'}</td></tr>)}<tr><td><b>{head} 합계</b></td><td className="r"><b>{won(sum)}</b></td><td /></tr></tbody>
    </table>
  )
  return (
    <div>
      <p className="hrd-sub">{s.company} · {s.name}{s.no ? ` · 사원번호 ${s.no}` : s.birthday ? ` · ${dot(s.birthday)}` : ''}</p>
      <p className="hrd-sub">계산 기간 {dot(s.from_on)} ~ {dot(s.to_on)} · 지급일 {dot(s.pay_on)}</p>
      {table('지급', s.pays, s.gross)}{table('공제', s.cuts, s.cut)}
      <div className="hrd-sum hrd-net"><span>실제 받는 금액</span><b>{won(s.net)}</b></div>
      {s.note && <p className="hrd-sub">{s.note}</p>}
    </div>
  )
}
