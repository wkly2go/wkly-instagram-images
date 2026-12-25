// 견적 '내부용 보기' (관리자만) — 견적 줄 옆에 원가 · 이윤 · 이윤율, 맨 아래 합계.
// 원가는 실행 단가(단가 탭 › 실행 단가)에서 같은 공종 · 품목 · 규격 · 단위로 찾는다. 열 때 계산만 하고 저장하지 않는다.
import { useMemo } from 'react'
import { useApp, useAsync } from '../lib/app'
import { manwon } from '../lib/date'
import { estimateMargins, loadCosts, marginTotals, rateText, totalCells, type MarginLine, type MarginTotals } from '../lib/estimateMargin'
import type { EstimateLine, UnitCost } from '../lib/design'
import './EstimateInternal.css'

interface Group { key: string; name: string; rows: EstimateLine[] }
const NONE = { costs: [] as UnitCost[], cut: false, refined: false }

export default function EstimateInternal({ lines, groups, filtered, groupLabel, variant }: { lines: EstimateLine[]; groups: Group[]; filtered: boolean; groupLabel: string; variant?: string }) {
  const { api, version } = useApp()
  // 받을 것이 달라질 때만 다시 받음 — 공종 · 품목 이름 묶음
  const want = useMemo(() => [...new Set(lines.map(l => `${l.trade_code}|${l.item}`))].sort().join('\n'), [lines])
  // 서버는 공종마다 400줄까지만 줌(designApi listUnitCosts) — 꽉 찬 공종은 품목 이름으로 다시 받아 합침(lib loadCosts)
  const { data: got, loading, error } = useAsync(() => loadCosts(lines, (s, t) => api.listUnitCosts(s, t)), [want, version], NONE)
  const { data: vendors } = useAsync(() => api.listDesignVendors(), [version], [])
  // 읽는 동안은 앞 견적의 단가로 계산하지 않음(모두 '–')
  const calc = useMemo(() => estimateMargins(lines, loading ? [] : got.costs), [lines, got, loading])
  const byId = useMemo(() => new Map(calc.lines.map(m => [m.id, m])), [calc])
  const vname = (id: string | null) => (id ? vendors.find(v => v.id === id)?.name ?? '' : '')
  const t = calc.totals
  const dash = (n: number | null) => (n == null ? '–' : manwon(n))
  const neg = (n: number | null) => (n != null && n < 0 ? ' red' : '')
  /** 소계 · 합계 줄 — 모르는 줄이 섞이면 '원가 아는 줄만' 한 줄을 더 둬 금액 − 원가 = 이윤이 맞게 */
  const sumRows = (key: string, label: string, s: MarginTotals, cls: string) => {
    const partial = s.unknown > 0
    const known = s.margin != null
    const cells = (rev: number, show: boolean) => (<>
      <td className="n" data-l="금액">{manwon(rev)}</td>
      <td className="n" data-l="원가">{show ? manwon(s.cost) : '–'}</td>
      <td className={`n${show ? neg(s.margin) : ''}`} data-l="이윤">{show ? dash(s.margin) : '–'}</td>
      <td className={`n${show ? neg(s.rate) : ''}`} data-l="이윤율">{show ? rateText(s.rate) : '–'}</td>
    </>)
    return [
      <tr key={key} className={cls}><td colSpan={4} className="ei-sublabel">{label}</td>{cells(s.revenue, known && !partial)}</tr>,
      ...(partial && known ? [<tr key={`${key}-known`} className={`${cls} ei-known`}><td colSpan={4} className="ei-sublabel">└ 원가 아는 줄만</td>{cells(s.knownRevenue, true)}</tr>] : []),
    ]
  }

  if (error) return <p className="ei-note red">실행 단가를 불러오지 못했습니다. 잠시 뒤 다시 열어 보세요.</p>
  return (
    <div className="ei">
      <dl className="ei-totals" aria-label="내부용 합계">
        {totalCells(t).map(c => (
          <div key={c.label}><dt>{c.label}</dt><dd className={neg(c.value).trim()}>{c.rate ? rateText(c.value) : dash(c.value)}</dd></div>
        ))}
      </dl>
      <p className="ei-note">
        매출은 견적 줄 금액(직접 공사비)의 합 · 원가는 수량 × 실행 단가(승인된 것 중 가장 싼 곳).
        {variant && variant !== 'standard' && <> 실행 단가에는 등급 구분이 없어, 이 등급의 원가 · 이윤은 등급과 상관없이 같은 실행 단가로 계산한 값입니다.</>}
        {loading ? <> 실행 단가를 읽는 중…</> : <>
          {t.unknown > 0 && <> 원가나 단가를 모르는 {t.unknown}줄은 '–'로 두고 원가 · 이윤 · 이윤율 계산에서 뺐습니다.</>}
          {t.negative > 0 && <span className="red"> 이윤이 0 아래인 줄 {t.negative}개.</span>}
          {got.cut ? <> 실행 단가가 많아 일부만 견주었습니다.</>
            : got.refined && <> 실행 단가가 많은 공종은 품목 이름으로 다시 찾았습니다(띄어쓰기 · 이름이 다르게 적힌 단가는 빠질 수 있음).</>}
        </>}
      </p>
      <div className="ei-wrap">
        <table className="ei-table">
          <colgroup><col className="k-sec" /><col /><col className="k-qty" /><col className="k-won" /><col className="k-won" /><col className="k-won" /><col className="k-won" /><col className="k-rate" /></colgroup>
          <thead><tr><th>{groupLabel}</th><th>품목</th><th>수량</th><th>단가</th><th>금액</th><th>원가</th><th>이윤</th><th>이윤율</th></tr></thead>
          <tbody>{groups.flatMap(g => {
            const sub = marginTotals(g.rows.map(l => byId.get(l.id)).filter((m): m is MarginLine => !!m))
            return [
              ...g.rows.map((l, i) => {
                const m = byId.get(l.id)
                const minus = m?.margin != null && m.margin < 0
                const vendor = vname(m?.vendor_id ?? null)
                return (
                  <tr key={l.id} className={minus ? 'ei-neg' : ''}>
                    <td className="ei-sec" data-l={groupLabel}>{i === 0 ? g.name : ''}</td>
                    <td className="ei-item">
                      <b>{l.item}</b>
                      {l.spec && <span>{l.spec}</span>}
                      {vendor && <span>업체 · {vendor}</span>}
                      {m?.cost_date && <span>원가 기준일 · <time dateTime={m.cost_date}>{m.cost_date}</time></span>}
                      {l.note && <span>메모 · {l.note}</span>}
                    </td>
                    <td className="n" data-l="수량">{l.qty.toLocaleString('ko-KR')} {l.unit}</td>
                    <td className="n" data-l="단가">{dash(l.unit_price)}</td>
                    <td className="n" data-l="금액">{dash(m?.revenue ?? null)}</td>
                    <td className="n" data-l="원가">{dash(m?.cost ?? null)}</td>
                    <td className={`n${minus ? ' red' : ''}`} data-l="이윤">{dash(m?.margin ?? null)}</td>
                    <td className={`n${minus ? ' red' : ''}`} data-l="이윤율">{rateText(m?.rate)}</td>
                  </tr>)
              }),
              ...sumRows(`${g.key}-sum`, `${g.name} 소계${filtered ? ' (찾은 줄만)' : ''}`, sub, 'ei-sub'),
            ]
          })}</tbody>
          <tfoot>{sumRows('total', `합계${filtered ? ' (전체 줄)' : ''}`, t, 'ei-total')}</tfoot>
        </table>
      </div>
    </div>
  )
}
