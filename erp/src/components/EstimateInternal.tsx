// 견적 '내부용 보기' (관리자만) — 견적 줄 옆에 원가 · 이윤 · 이윤율, 맨 아래 합계.
// 원가는 실행 단가(단가 탭 › 실행 단가)에서 같은 공종 · 품목 · 규격 · 단위로 찾는다. 열 때 계산만 하고 저장하지 않는다.
import { useMemo } from 'react'
import { useApp, useAsync } from '../lib/app'
import { manwon } from '../lib/date'
import { estimateMargins, rateText } from '../lib/estimateMargin'
import type { EstimateLine, UnitCost } from '../lib/design'
import './EstimateInternal.css'

interface Group { key: string; name: string; rows: EstimateLine[] }
/** 서버가 한 번에 주는 실행 단가 줄 수 (designApi listUnitCosts) — 이만큼 꽉 차면 일부만 받은 것 */
const PAGE = 400

export default function EstimateInternal({ lines, groups, filtered, groupLabel }: { lines: EstimateLine[]; groups: Group[]; filtered: boolean; groupLabel: string }) {
  const { api, version } = useApp()
  const trades = useMemo(() => [...new Set(lines.map(l => l.trade_code))].sort(), [lines])
  const { data: costs, loading, error } = useAsync(
    () => Promise.all(trades.map(t => api.listUnitCosts('', t))), [trades.join(','), version], [] as UnitCost[][])
  const { data: vendors } = useAsync(() => api.listDesignVendors(), [version], [])
  const calc = useMemo(() => estimateMargins(lines, costs.flat()), [lines, costs])
  const byId = useMemo(() => new Map(calc.lines.map(m => [m.id, m])), [calc])
  const vname = (id: string | null) => (id ? vendors.find(v => v.id === id)?.name ?? '' : '')
  const cut = costs.some(list => list.length >= PAGE)
  const t = calc.totals
  const dash = (n: number | null) => (n == null ? '–' : manwon(n))

  if (error) return <p className="ei-note red">실행 단가를 불러오지 못했습니다. 잠시 뒤 다시 열어 보세요.</p>
  return (
    <div className="ei">
      <dl className="ei-totals" aria-label="내부용 합계">
        <div><dt>매출</dt><dd>{manwon(t.revenue)}</dd></div>
        <div><dt>원가</dt><dd>{t.margin == null ? '–' : manwon(t.cost)}</dd></div>
        <div><dt>이윤</dt><dd className={t.margin != null && t.margin < 0 ? 'red' : ''}>{dash(t.margin)}</dd></div>
        <div><dt>이윤율</dt><dd className={t.rate != null && t.rate < 0 ? 'red' : ''}>{rateText(t.rate)}</dd></div>
      </dl>
      <p className="ei-note">
        매출은 견적 줄 금액(직접 공사비)의 합 · 원가는 수량 × 실행 단가(승인된 것 중 가장 싼 곳).
        {t.unknown > 0 && <> 실행 단가가 없는 {t.unknown}줄은 '–'로 두고 이윤 · 이윤율 계산에서 뺐습니다(그 줄을 뺀 매출 {manwon(t.knownRevenue)}).</>}
        {t.negative > 0 && <span className="red"> 이윤이 0 아래인 줄 {t.negative}개.</span>}
        {cut && <> 실행 단가가 많아 일부만 견주었습니다.</>}
        {loading && <> 실행 단가를 읽는 중…</>}
      </p>
      <div className="ei-wrap">
        <table className="ei-table">
          <colgroup><col className="k-sec" /><col /><col className="k-qty" /><col className="k-won" /><col className="k-won" /><col className="k-won" /><col className="k-won" /><col className="k-rate" /></colgroup>
          <thead><tr><th>{groupLabel}</th><th>품목</th><th>수량</th><th>단가</th><th>금액</th><th>원가</th><th>이윤</th><th>이윤율</th></tr></thead>
          <tbody>{groups.flatMap(g => {
            const ms = g.rows.map(l => byId.get(l.id))
            const rev = ms.reduce((s, m) => s + (m?.revenue ?? 0), 0)
            const known = ms.filter(m => m?.margin != null)
            const cost = known.reduce((s, m) => s + (m!.cost ?? 0), 0)
            const margin = known.length ? known.reduce((s, m) => s + (m!.margin ?? 0), 0) : null
            const knownRev = known.reduce((s, m) => s + (m!.revenue ?? 0), 0)
            const rate = margin != null && knownRev > 0 ? margin / knownRev : null
            return [
              ...g.rows.map((l, i) => {
                const m = byId.get(l.id)
                const neg = m?.margin != null && m.margin < 0
                const vendor = vname(m?.vendor_id ?? null)
                return (
                  <tr key={l.id} className={neg ? 'ei-neg' : ''}>
                    <td className="ei-sec" data-l={groupLabel}>{i === 0 ? g.name : ''}</td>
                    <td className="ei-item">
                      <b>{l.item}</b>
                      {l.spec && <span>{l.spec}</span>}
                      {vendor && <span>업체 · {vendor}</span>}
                      {l.note && <span>메모 · {l.note}</span>}
                    </td>
                    <td className="n" data-l="수량">{l.qty.toLocaleString('ko-KR')} {l.unit}</td>
                    <td className="n" data-l="단가">{dash(l.unit_price)}</td>
                    <td className="n" data-l="금액">{dash(m?.revenue ?? null)}</td>
                    <td className="n" data-l="원가">{dash(m?.cost ?? null)}</td>
                    <td className={`n${neg ? ' red' : ''}`} data-l="이윤">{dash(m?.margin ?? null)}</td>
                    <td className={`n${neg ? ' red' : ''}`} data-l="이윤율">{rateText(m?.rate)}</td>
                  </tr>)
              }),
              <tr key={`${g.key}-sum`} className="ei-sub">
                <td colSpan={4} className="ei-sublabel">{g.name} 소계{filtered ? ' (찾은 줄만)' : ''}</td>
                <td className="n" data-l="금액">{manwon(rev)}</td>
                <td className="n" data-l="원가">{margin == null ? '–' : manwon(cost)}</td>
                <td className={`n${margin != null && margin < 0 ? ' red' : ''}`} data-l="이윤">{dash(margin)}</td>
                <td className={`n${rate != null && rate < 0 ? ' red' : ''}`} data-l="이윤율">{rateText(rate)}</td>
              </tr>,
            ]
          })}</tbody>
          <tfoot><tr className="ei-total">
            <td colSpan={4} className="ei-sublabel">합계{filtered ? ' (전체 줄)' : ''}</td>
            <td className="n" data-l="매출">{manwon(t.revenue)}</td>
            <td className="n" data-l="원가">{t.margin == null ? '–' : manwon(t.cost)}</td>
            <td className={`n${t.margin != null && t.margin < 0 ? ' red' : ''}`} data-l="이윤">{dash(t.margin)}</td>
            <td className={`n${t.rate != null && t.rate < 0 ? ' red' : ''}`} data-l="이윤율">{rateText(t.rate)}</td>
          </tr></tfoot>
        </table>
      </div>
    </div>
  )
}
