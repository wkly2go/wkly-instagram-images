// 현장 발주 리스트 (2026-12-03 대표 '견적서를 저장하면 표로 자동 저장되도록' · '현장 발주리스트로 만들어')
//  - 견적서(엑셀 · PDF · 한글 · 워드 · 사진 · 압축)를 올리면 품목 줄이 여기 쌓임. 모양은 회사 '실행집행 내역서' 그대로:
//    No · 구분 · 업체명 · 품명 · 규격 · 단위 · 수량 · 견적 단가/금액 · 조정 금액 · 실행 단가/금액 · 이익 · 마진율 · 원가 출처 · 근거 · 발주
//    (2026-12-04 대표: '코드' → '업체명' · '발주처' 칸 삭제 · '조정 금액' = 협의로 조정한 줄 합계 · 넣으면 이익 · 마진율이 이 금액 기준)
//  - 업체명 · 조정 금액 · 실행 단가 · 원가 출처 · 근거는 칸에서 바로 고침(칸에서 나가면 저장) · '발주'를 체크하면 발주한 날이 남음
//  - 초록 줄 = 업체 견적 적용 · 노란 줄 = 가정(견적 없음 · 회신 대기) · 마진율 15% 미만은 빨강
import { Fragment, useMemo, useState } from 'react'
import { ClipboardList, ExternalLink, Plus, X } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { Link } from '../lib/router'
import type { OrderLine, ProjectDoc } from '../lib/api'
import { costAmount, saleAmount, orderSums } from '../lib/orderList'
import './OrderList.css'

const SOURCES = ['업체견적', '업체견적 준용', '업체조사', '가정']
const won = (n: number | null | undefined) => (n == null ? '' : Math.round(n).toLocaleString('ko-KR'))
const pct = (m: number | null) => (m == null ? '' : `${(m * 100).toFixed(1)}%`)

// page = 따로 여는 화면(/order-list?project=) · 프로젝트 화면에서는 한 줄 요약 + '열기'만 (2026-12-05 대표 지시 '별도의 페이지에서 열리게')
export function OrderList({ projectId, tick, docs, page = false }: { projectId: string; tick: number; docs: ProjectDoc[]; page?: boolean }) {
  const { api, toast, version } = useApp()
  const [mine, setMine] = useState(0)
  const { data: rows } = useAsync(() => api.listOrderLines(projectId).catch(() => [] as OrderLine[]), [projectId, version, tick, mine], [] as OrderLine[])
  const open = true
  const [vendor, setVendor] = useState('')
  const vendors = useMemo(() => [...new Set(rows.map(r => r.vendor_name?.trim()).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, 'ko')), [rows])
  const shown = vendor === '미정' ? rows.filter(r => !r.vendor_name?.trim()) : vendor ? rows.filter(r => r.vendor_name?.trim() === vendor) : rows
  const groups = useMemo(() => {
    const out: { section: string; rows: OrderLine[] }[] = []
    for (const r of shown) {
      const s = r.section?.trim() || '구분 없음'
      const last = out[out.length - 1]
      if (last && last.section === s) last.rows.push(r)
      else out.push({ section: s, rows: [r] })
    }
    return out
  }, [shown])
  const total = orderSums(shown)
  const done = shown.filter(r => r.ordered_at).length
  const docName = (id: string | null) => docs.find(d => d.id === id)?.name

  const save = async (r: OrderLine, patch: Partial<OrderLine>) => {
    if (Object.entries(patch).every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v)) return
    try {
      await api.saveOrderLine({ id: r.id, ...patch })
      setMine(t => t + 1)
    } catch (e) {
      toast(e instanceof Error ? e.message : '저장하지 못했습니다.')
    }
  }
  const add = async () => {
    try {
      await api.saveOrderLine({ project_id: projectId, item: '새 품목', sort: rows.length, section: rows[rows.length - 1]?.section ?? null })
      setMine(t => t + 1)
    } catch (e) {
      toast(e instanceof Error ? e.message : '줄을 추가하지 못했습니다.')
    }
  }
  const remove = async (r: OrderLine) => {
    if (!window.confirm(`'${r.item}' 줄을 발주 리스트에서 지울까요?`)) return
    await api.removeOrderLine(r.id).catch(e => toast(e instanceof Error ? e.message : '지우지 못했습니다.'))
    setMine(t => t + 1)
  }
  const text = (r: OrderLine, k: 'item' | 'spec' | 'vendor_name' | 'note' | 'section' | 'code' | 'unit', label: string) => (
    <input className="ol-in" defaultValue={r[k] ?? ''} key={`${r.id}-${k}-${r[k] ?? ''}`} aria-label={`${r.item} ${label}`} title={r[k] ?? ''}
      onBlur={e => void save(r, { [k]: e.target.value.trim() || (k === 'item' ? r.item : null) })} onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
  )
  const number = (r: OrderLine, k: 'qty' | 'est_price' | 'cost_price' | 'adj_amount', label: string) => (
    <input className="ol-in ol-num" inputMode="decimal" defaultValue={r[k] == null ? '' : k === 'qty' ? String(r[k]) : won(r[k])} key={`${r.id}-${k}-${r[k] ?? ''}`} aria-label={`${r.item} ${label}`}
      onBlur={e => {
        const raw = e.target.value.replace(/[,\s원]/g, '')
        const n = raw === '' ? null : Number(raw)
        if (n != null && !(Number.isFinite(n) && n >= 0)) return void toast('숫자만 넣어 주세요.')
        const patch: Partial<OrderLine> = { [k]: n }
        if (k === 'qty' || k === 'est_price') {
          const q = k === 'qty' ? n : r.qty, p = k === 'est_price' ? n : r.est_price
          if (p != null) patch.est_amount = Math.round((q ?? 1) * p)
        }
        void save(r, patch)
      }}
      onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
  )

  const summary = rows.length ? `${rows.length}줄 · 발주 ${rows.filter(r => r.ordered_at).length}/${rows.length}` : '견적서(엑셀 · PDF · 한글 · 워드 · 사진 · 압축 파일)를 올리면 자동으로 만들어집니다'
  if (!page)
    return (
      <section className="order-list ol-brief" aria-label="현장 발주 리스트">
        <Link to={`/order-list?project=${projectId}`} className="ol-open" title="현장 발주 리스트를 따로 넓은 화면에서 열기">
          <ClipboardList size={14} aria-hidden="true" />
          <b>현장 발주 리스트</b>
          <span className="tx-sub">{summary}</span>
          {rows.length > 0 && total.est > 0 && <span className="tx-sub">견적 {won(total.est)}원</span>}
          <span className="ol-open-go">열기 <ExternalLink size={12} aria-hidden="true" /></span>
        </Link>
      </section>
    )
  return (
    <section className="order-list ol-page" aria-label="현장 발주 리스트">
      <div className="ol-head">
        <div className="ol-toggle">
          <ClipboardList size={14} aria-hidden="true" />
          <b>현장 발주 리스트</b>
          <span className="tx-sub">{summary}</span>
        </div>
        {open && rows.length > 0 && (
          <label className="ol-filter">
            <span>업체명</span>
            <select className="ps-in" value={vendor} onChange={e => setVendor(e.target.value)} aria-label="업체명으로 골라 보기">
              <option value="">전체</option>
              {vendors.map(v => <option key={v} value={v}>{v}</option>)}
              <option value="미정">미정</option>
            </select>
          </label>
        )}
        {open && (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void add()} title="직접 한 줄 추가">
            <Plus size={12} /> 줄 추가
          </button>
        )}
      </div>
      {open && rows.length > 0 && (
        <>
          <div className="ol-legend tx-sub">내부 관리용(고객 제출 금지) · 금액은 VAT 별도 · <i className="ol-chip ok" /> 업체 견적 적용 <i className="ol-chip guess" /> 가정(견적 없음 · 회신 대기)</div>
          <div className="ol-scroll">
            <table className="ol-table">
              <thead>
                <tr>
                  <th>No</th><th>구분</th><th>업체명</th><th>견적 품명</th><th>규격 · 사양</th><th>단위</th><th>수량</th><th>견적 단가</th><th>견적 금액</th><th>조정 금액</th><th>실행 단가</th><th>실행 금액</th><th>이익</th><th>마진율</th><th>원가 출처</th><th>근거 · 확인</th><th>발주</th><th aria-label="지우기" />
                </tr>
              </thead>
              <tbody>
                {groups.map((g, gi) => {
                  const sub = orderSums(g.rows)
                  return (
                    <Fragment key={`${g.section}-${gi}`}>
                      <tr className="ol-group">
                        <td />
                        <td colSpan={7}><b>{g.section || '구분 없음'}</b> <span>{g.rows.length}줄</span></td>
                        <td colSpan={10} />
                      </tr>
                      {g.rows.map((r, ri) => {
                        const c = costAmount(r)
                        const sale = saleAmount(r)
                        const profit = sale != null && c != null ? sale - c : null
                        const m = profit != null && sale ? profit / sale : null
                        const tone = r.cost_source?.startsWith('업체견적') ? ' ok' : r.cost_source === '가정' ? ' guess' : ''
                        return (
                          <tr key={r.id} className={`ol-row${tone}${r.ordered_at ? ' done' : ''}`} title={docName(r.doc_id) ? `출처: ${docName(r.doc_id)}` : undefined}>
                            <td className="c">{rows.indexOf(r) + 1}</td>
                            <td className={`w-sec${ri > 0 ? ' same' : ''}`}>{text(r, 'section', '구분')}</td>
                            <td className="w-vendor">{text(r, 'vendor_name', '업체명')}</td>
                            <td className="w-item">{text(r, 'item', '품명')}</td>
                            <td className="w-spec">{text(r, 'spec', '규격')}</td>
                            <td className="w-unit">{text(r, 'unit', '단위')}</td>
                            <td className="w-qty">{number(r, 'qty', '수량')}</td>
                            <td className="w-won">{number(r, 'est_price', '견적 단가')}</td>
                            <td className="n sum">{won(r.est_amount)}</td>
                            <td className="w-won">{number(r, 'adj_amount', '조정 금액')}</td>
                            <td className="w-won">{number(r, 'cost_price', '실행 단가')}</td>
                            <td className="n">{won(c)}</td>
                            <td className="n">{won(profit)}</td>
                            <td className={`n${m != null && m < 0.15 ? ' t-red' : ''}`}>{pct(m)}</td>
                            <td className="w-src">
                              <select className="ol-in" value={r.cost_source ?? ''} onChange={e => void save(r, { cost_source: e.target.value || null })} aria-label={`${r.item} 원가 출처`}>
                                <option value="">—</option>
                                {[...new Set([...SOURCES, ...(r.cost_source ? [r.cost_source] : [])])].map(s => <option key={s} value={s}>{s}</option>)}
                              </select>
                            </td>
                            <td className="w-note">{text(r, 'note', '근거')}</td>
                            <td className="c">
                              <input type="checkbox" checked={!!r.ordered_at} onChange={e => void save(r, { ordered_at: e.target.checked ? new Date().toISOString() : null })} aria-label={`${r.item} 발주함`} title={r.ordered_at ? `발주 ${r.ordered_at.slice(0, 10)}` : '발주하면 체크'} />
                            </td>
                            <td className="c">
                              <button type="button" className="ol-x" onClick={() => void remove(r)} title="이 줄 지우기" aria-label={`${r.item} 줄 지우기`}><X size={12} /></button>
                            </td>
                          </tr>
                        )
                      })}
                      <tr className="ol-sub">
                        <td />
                        <td colSpan={7}>소계 — {g.section}</td>
                        <td className="n">{won(sub.est)}</td><td className="n">{sub.adj !== sub.est ? won(sub.adj) : ''}</td><td /><td className="n">{won(sub.cost)}</td><td className="n">{won(sub.profit)}</td><td className="n">{pct(sub.margin)}</td>
                        <td colSpan={4} />
                      </tr>
                    </Fragment>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="ol-total">
                  <td />
                  <td colSpan={7}>합계{vendor ? ` — ${vendor}` : ''} · {shown.length}줄 · 발주 {done}/{shown.length}</td>
                  <td className="n">{won(total.est)}</td><td className="n">{total.adj !== total.est ? won(total.adj) : ''}</td><td /><td className="n">{won(total.cost)}</td><td className="n">{won(total.profit)}</td><td className="n">{pct(total.margin)}</td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
