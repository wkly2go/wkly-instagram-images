// 현장 작업일지 · 건별 기입 → 일별 보고서 (대표 지시 2026-10-31 "건별 기입한 걸 일별로 묶어서 보고서 형태로 변환하는 구조로")
//   - 한 줄 기입: 날짜 · 구분(작업 · 인원 · 자재 입고 · 자재 출고 · 반품 · 특이사항) · 공종/품목 · 수량 · 금액 · 협력사 · 내용 → [기록]
//     · 작업 / 인원 / 특이사항 → 그날 작업일지(site_logs)에 한 건씩 더함 (그날 장이 없으면 자동으로 만듦)
//     · 자재 입고 · 출고 · 반품 → 자재 입출고(material_moves) 한 건 (입고 · 반품은 협력업체 관리 지급에 자동 등록)
//     · 경비 · 구매(2026-12-03 대표 지시 '구매물품 · 운영비 · 교통비 등 모든 항목 기입') → 분류 · 내용 · 금액 · 증빙 · 쓴 사람을 적으면
//       그 프로젝트의 지급(payments · 메모 '[현장 경비]' · 결제 완료)으로 저장 → 협력업체 관리 · 프로젝트 비용에 바로 잡힘
//   - 아래 목록은 날짜별로 묶임, 누르면 그 줄 아래로 그날 보고서(작업일지 형태)가 펼쳐짐 · 인쇄 · 결재
import { useMemo, useState } from 'react'
import { Printer, X } from 'lucide-react'
import { useAction, useApp } from '../lib/app'
import { shortDate, todayKey, weekday } from '../lib/date'
import { EVIDENCE_KINDS, SITE_SIGNERS, SITE_TRADES, evidenceHasVat, type Client, type EvidenceKind, type MaterialMove, type Payment, type Project, type SiteLabor, type SiteLog, type SiteSigner } from '../lib/types'
import { Button } from './ui'

export const ENTRY_KINDS = ['작업', '인원', '입고', '출고', '반품', '경비', '특이사항'] as const
/** 경비 · 구매 분류 (지급의 공사 구분으로 저장) */
export const SITE_EXPENSE_KINDS = ['구매물품', '소모품', '운영비', '교통비', '주차 · 통행료', '유류비', '식대', '숙박비', '운반 · 택배비', '장비 · 공구 대여', '인쇄 · 출력', '폐기물 처리', '기타 경비'] as const
/** 작업일지에서 적은 경비 표시 (지급 메모 맨 앞) */
export const SITE_EXPENSE_TAG = '[현장 경비]'
export const isSiteExpense = (p: Pick<Payment, 'memo' | 'direction'>) => p.direction === '지급' && (p.memo ?? '').startsWith(SITE_EXPENSE_TAG)
type EntryKind = (typeof ENTRY_KINDS)[number]
const KIND_LABEL: Record<EntryKind, string> = { 작업: '작업 내용', 인원: '투입 인원', 입고: '자재 입고', 출고: '자재 출고', 반품: '자재 반품', 경비: '경비 · 구매', 특이사항: '특이사항' }
const won = (n: number) => (n ? Math.round(n).toLocaleString('ko-KR') : '-')
const num = (v: string) => Math.max(0, Number(v.replace(/[^\d.]/g, '')) || 0)
const groupOf = (trade: string) => SITE_TRADES.find(t => t[1] === trade.trim())?.[0] ?? '기타'
const contractOf = (trade: string) => SITE_TRADES.find(t => t[1] === trade.trim())?.[2] ?? ''

/** 한 줄 기입 */
export function SiteEntryBar({ project, logs, clients, moves }: { project: Project; logs: SiteLog[]; clients: Client[]; moves: MaterialMove[] }) {
  const { api } = useApp()
  const { busy, run } = useAction()
  const blank = { date: todayKey(), kind: '작업' as EntryKind, what: '', spec: '', qty: '', night: '', price: '', vendor: '', text: '', evidence: '세금계산서' as EvidenceKind, cat: SITE_EXPENSE_KINDS[0] as string, amount: '', by: '' }
  const [f, setF] = useState(blank)
  const isMat = f.kind === '입고' || f.kind === '출고' || f.kind === '반품'
  const trades = useMemo(() => [...new Set([...SITE_TRADES.map(t => t[1]), ...logs.flatMap(l => l.labor.map(x => x.trade))])], [logs])
  const items = useMemo(() => [...new Set(moves.map(m => m.name))], [moves])
  const vendors = useMemo(() => [...new Set([...clients.map(c => c.name), ...logs.flatMap(l => l.labor.map(x => x.vendor).filter(Boolean)), ...moves.map(m => m.supplier ?? '').filter(Boolean)])], [clients, logs, moves])

  /** 그날 장을 찾거나 만듦 */
  const dayLog = async (date: string): Promise<SiteLog> => {
    const exist = logs.find(l => l.log_date === date)
    if (exist) return exist
    const prev = [...logs].sort((a, b) => b.log_date.localeCompare(a.log_date))[0]
    return api.saveSiteLog({ project_id: project.id, log_date: date, weather: null, site_manager: prev?.site_manager ?? null, staff: prev?.staff ?? null, labor: [], materials: [], today_work: null, next_work: null, photos: [], events: null, signs: {} })
  }
  const isExp = f.kind === '경비'
  const ready = isExp ? !!f.text.trim() && num(f.amount) > 0 : isMat ? !!f.what.trim() && num(f.qty) > 0 : f.kind === '인원' ? !!f.what.trim() && num(f.qty) + num(f.night) > 0 : !!f.text.trim()

  const save = async () => {
    if (!ready) return
    const ok = await run(async () => {
      if (isMat) {
        await dayLog(f.date) // 그날 보고서 줄이 생기도록
        const client = clients.find(c => c.name === f.vendor.trim())
        await api.saveMaterialMove({
          project_id: project.id,
          kind: f.kind as '입고' | '출고' | '반품',
          material_id: null,
          name: f.what.trim(),
          spec: f.spec.trim() || null,
          unit: null,
          qty: num(f.qty),
          unit_price: f.kind === '출고' ? 0 : num(f.price),
          supplier: f.vendor.trim() || null,
          client_id: client?.id ?? null,
          evidence: f.kind === '출고' ? '현금' : f.evidence,
          invoice_received: false,
          paid: false,
          received_on: f.date,
        })
        return
      }
      const log = await dayLog(f.date)
      if (isExp) {
        // 실제 쓴 금액(부가세 포함)을 지급 한 건으로 · 이미 쓴 돈이므로 결제 완료
        const amount = Math.round(num(f.amount))
        const type = f.evidence === '세금계산서' || f.evidence === '카드' || f.evidence === '현금영수증' ? f.evidence : '기타'
        await api.savePayment({
          project_id: project.id,
          direction: '지급',
          payee: f.vendor.trim() || f.cat,
          client_id: clients.find(c => c.name === f.vendor.trim())?.id ?? null,
          category: f.cat,
          title: f.text.trim(),
          contract_type: type,
          amount,
          vat: evidenceHasVat(f.evidence) ? Math.round(amount / 11) : 0,
          stage: '일시불',
          requested_date: f.date,
          due_date: f.date,
          paid_date: f.date,
          status: '완료',
          tax_invoice: f.evidence === '세금계산서' ? '미발행' : '해당 없음',
          advance_by: f.by.trim() || null,
          memo: `${SITE_EXPENSE_TAG} ${f.evidence}${f.by.trim() ? ` · 쓴 사람 ${f.by.trim()}` : ''}`,
        })
        return
      }
      if (f.kind === '특이사항') {
        await api.saveSiteLog({ id: log.id, events: [log.events, f.text.trim()].filter(Boolean).join('\n') })
        return
      }
      const trade = f.what.trim()
      if (f.kind === '작업' && !trade) {
        await api.saveSiteLog({ id: log.id, today_work: [log.today_work, f.text.trim()].filter(Boolean).join('\n') })
        return
      }
      const labor: SiteLabor[] = [...log.labor]
      const i = labor.findIndex(l => l.trade === trade && (!f.vendor.trim() || !l.vendor || l.vendor === f.vendor.trim()))
      const cur = i >= 0 ? labor[i] : { group: groupOf(trade), trade, contract: contractOf(trade), day: 0, night: 0, vendor: '', note: '' }
      const next: SiteLabor = {
        ...cur,
        day: (cur.day || 0) + (f.kind === '인원' ? num(f.qty) : 0),
        night: (cur.night || 0) + (f.kind === '인원' ? num(f.night) : 0),
        vendor: f.vendor.trim() || cur.vendor,
        note: f.text.trim() ? [cur.note, f.text.trim()].filter(Boolean).join(' · ') : cur.note,
      }
      if (i >= 0) labor[i] = next
      else labor.push(next)
      await api.saveSiteLog({ id: log.id, labor })
    }, `${shortDate(f.date)} ${KIND_LABEL[f.kind]}을(를) 기록했습니다.`)
    if (ok) setF(s => ({ ...blank, date: s.date, kind: s.kind, vendor: s.kind === '인원' || isMat ? s.vendor : '', evidence: s.evidence, cat: s.cat, by: s.by }))
  }
  const enter = (e: React.KeyboardEvent) => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.preventDefault(), void save())

  return (
    <div className="site-entry">
      <datalist id="se-trade">{trades.map(t => <option key={t} value={t} />)}</datalist>
      <datalist id="se-item">{items.map(t => <option key={t} value={t} />)}</datalist>
      <datalist id="se-vendor">{vendors.map(t => <option key={t} value={t} />)}</datalist>
      <input className="input se-date" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value || todayKey() })} aria-label="날짜" />
      <div className="seg" role="radiogroup" aria-label="구분">
        {ENTRY_KINDS.map(k => (
          <button key={k} type="button" role="radio" aria-checked={f.kind === k} className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k })}>
            {k === '입고' || k === '출고' ? `자재 ${k}` : k === '경비' ? '경비 · 구매' : k}
          </button>
        ))}
      </div>
      {isExp && (
        <>
          <select className="select se-m" value={f.cat} onChange={e => setF({ ...f, cat: e.target.value })} aria-label="경비 분류">
            {SITE_EXPENSE_KINDS.map(k => <option key={k}>{k}</option>)}
          </select>
          <input className="input se-text" value={f.text} onChange={e => setF({ ...f, text: e.target.value })} onKeyDown={enter} placeholder="내용 (무엇을 샀는지 · 어디에 썼는지)" aria-label="내용" />
          <input className="input se-m" inputMode="numeric" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} onKeyDown={enter} placeholder="금액 (실제 쓴 돈)" aria-label="금액" />
          <select className="select se-n" value={f.evidence} onChange={e => setF({ ...f, evidence: e.target.value as EvidenceKind })} aria-label="증빙">
            {EVIDENCE_KINDS.map(k => <option key={k}>{k}</option>)}
          </select>
          <input className="input se-m" list="se-vendor" value={f.vendor} onChange={e => setF({ ...f, vendor: e.target.value })} onKeyDown={enter} placeholder="사용처 (선택)" aria-label="사용처" />
          <input className="input se-n" value={f.by} onChange={e => setF({ ...f, by: e.target.value })} onKeyDown={enter} placeholder="쓴 사람" aria-label="쓴 사람 (먼저 결제한 사람)" title="직원이 먼저 결제했으면 이름 · 나중에 정산" />
        </>
      )}
      {f.kind !== '특이사항' && !isExp && (
        <input className="input se-what" list={isMat ? 'se-item' : 'se-trade'} value={f.what} onChange={e => setF({ ...f, what: e.target.value })} onKeyDown={enter} placeholder={isMat ? '품목' : f.kind === '작업' ? '공종 (선택)' : '공종'} aria-label={isMat ? '품목' : '공종'} />
      )}
      {isMat && <input className="input se-n" value={f.spec} onChange={e => setF({ ...f, spec: e.target.value })} onKeyDown={enter} placeholder="규격" aria-label="규격" />}
      {(isMat || f.kind === '인원') && (
        <input className="input se-n" inputMode="numeric" value={f.qty} onChange={e => setF({ ...f, qty: e.target.value })} onKeyDown={enter} placeholder={isMat ? '수량' : '주간 인원'} aria-label={isMat ? '수량' : '주간 인원'} />
      )}
      {f.kind === '인원' && <input className="input se-n" inputMode="numeric" value={f.night} onChange={e => setF({ ...f, night: e.target.value })} onKeyDown={enter} placeholder="야간" aria-label="야간 인원" />}
      {(f.kind === '입고' || f.kind === '반품') && (
        <>
          <input className="input se-m" inputMode="numeric" value={f.price} onChange={e => setF({ ...f, price: e.target.value })} onKeyDown={enter} placeholder="단가 (공급가)" aria-label="단가" />
          <select className="select se-n" value={f.evidence} onChange={e => setF({ ...f, evidence: e.target.value as EvidenceKind })} aria-label="증빙">
            {EVIDENCE_KINDS.map(k => <option key={k}>{k}</option>)}
          </select>
        </>
      )}
      {f.kind !== '특이사항' && f.kind !== '작업' && !isExp && <input className="input se-m" list="se-vendor" value={f.vendor} onChange={e => setF({ ...f, vendor: e.target.value })} onKeyDown={enter} placeholder="협력사" aria-label="협력사" />}
      {!isMat && !isExp && <input className="input se-text" value={f.text} onChange={e => setF({ ...f, text: e.target.value })} onKeyDown={enter} placeholder={f.kind === '특이사항' ? '특이사항 · 이벤트' : f.kind === '인원' ? '작업 내용 (선택)' : '오늘 한 작업'} aria-label="내용" />}
      <Button size="sm" disabled={busy || !ready} onClick={() => void save()}>
        기록
      </Button>
      {isExp && num(f.amount) > 0 && <span className="t-cap se-sum">{won(num(f.amount))}원 · 이 프로젝트의 지급(결제 완료)으로 저장 → 협력업체 관리 · 프로젝트 비용에 포함</span>}
      {(f.kind === '입고' || f.kind === '반품') && num(f.qty) * num(f.price) > 0 && (
        <span className="t-cap se-sum">
          {won(num(f.qty) * num(f.price))}원{evidenceHasVat(f.evidence) ? ' + 부가세' : ''} · 협력업체 관리 지급에 자동 등록
        </span>
      )}
    </div>
  )
}

/** 그날 보고서 (작업일지 형태, 읽기 전용 · 건마다 지우기) */
export function DayReport({ project, log, moves, expenses = [], onEdit }: { project: Project; log: SiteLog; moves: MaterialMove[]; expenses?: Payment[]; onEdit: () => void }) {
  const { api, me, profileName } = useApp()
  const { busy, run } = useAction()
  const labor = log.labor.filter(l => (l.day || 0) + (l.night || 0) > 0 || l.note?.trim())
  const mats = moves.filter(m => m.received_on === log.log_date && m.status !== '취소')
  const exps = expenses.filter(p => p.paid_date === log.log_date && p.status !== '취소')
  const legacy = log.materials.filter(m => m.item.trim() && (m.amount || m.qty))
  const crew = labor.reduce((n, l) => n + (l.day || 0) + (l.night || 0), 0)
  const matIn = mats.filter(m => m.kind === '입고').reduce((n, m) => n + m.qty * m.unit_price, 0) - mats.filter(m => m.kind === '반품').reduce((n, m) => n + m.qty * m.unit_price, 0)
  const dropLabor = (l: SiteLabor) => run(() => api.saveSiteLog({ id: log.id, labor: log.labor.filter(x => x !== l) }), '그 줄을 뺐습니다.')
  const dropLine = (field: 'today_work' | 'events', i: number) => {
    const lines = (log[field] ?? '').split('\n')
    lines.splice(i, 1)
    void run(() => api.saveSiteLog({ id: log.id, [field]: lines.join('\n').trim() || null }), '그 줄을 뺐습니다.')
  }
  const sign = (k: SiteSigner) => {
    const cur = log.signs[k]
    if (k === '대표' && me.role !== 'admin') return
    if (cur && cur.by !== me.id && me.role !== 'admin') return
    const signs = { ...log.signs }
    if (cur) delete signs[k]
    else signs[k] = { by: me.id, at: new Date().toISOString() }
    void run(() => api.saveSiteLog({ id: log.id, signs }), cur ? `${k} 결재를 취소했습니다.` : `${k} 결재했습니다.`)
  }
  return (
    <div className="day-report">
      <div className="dr-bar no-print">
        <b className="grow">
          {shortDate(log.log_date)} ({weekday(log.log_date)}) 작업 보고 · 인원 {crew}명 · 자재 {won(matIn)}원
        </b>
        <Button kind="ghost" size="sm" onClick={onEdit} title="날씨 · 현장소장 · 사진 · 익일 공정 등 양식 전체 고치기">
          양식으로 고치기
        </Button>
        <Button kind="outline" size="sm" onClick={() => window.print()}>
          <Printer size={12} /> 인쇄
        </Button>
      </div>
      <h3 className="sitelog-title">작 업 일 지</h3>
      <div className="dr-head">
        <dl className="kv">
          <dt>현장</dt>
          <dd>{[project.code, project.name].filter(Boolean).join(' ')}</dd>
          <dt>일자</dt>
          <dd>
            {log.log_date} ({weekday(log.log_date)}){log.weather ? ` · ${log.weather}` : ''}
          </dd>
          <dt>현장소장</dt>
          <dd>{log.site_manager || '-'}</dd>
        </dl>
        <div className="dr-signs">
          {SITE_SIGNERS.map(k => (
            <button key={k} type="button" className={`site-sign${log.signs[k] ? ' on' : ''}`} onClick={() => sign(k)} disabled={busy || (k === '대표' && me.role !== 'admin')}>
              <span>{k}</span>
              <b>{log.signs[k] ? profileName(log.signs[k]!.by) : ''}</b>
            </button>
          ))}
        </div>
      </div>

      <div className="site-sec">가. 금일 작업 · 투입 인원</div>
      {labor.length === 0 && !log.today_work ? (
        <span className="t-cap">기록 없음</span>
      ) : (
        <table className="site-table dr-table">
          <thead>
            <tr>
              <th>공종</th>
              <th>작업 내용</th>
              <th className="n">주간</th>
              <th className="n">야간</th>
              <th>협력사</th>
              <th className="no-print" />
            </tr>
          </thead>
          <tbody>
            {labor.map((l, i) => (
              <tr key={i}>
                <td className="strong">{l.trade}</td>
                <td>{l.note || '-'}</td>
                <td className="n">{l.day || '-'}</td>
                <td className="n">{l.night || '-'}</td>
                <td>{l.vendor || '-'}</td>
                <td className="no-print">
                  <button type="button" className="icon-btn xs" aria-label="빼기" disabled={busy} onClick={() => void dropLabor(l)}>
                    <X size={11} />
                  </button>
                </td>
              </tr>
            ))}
            {(log.today_work ?? '').split('\n').filter(Boolean).map((t, i) => (
              <tr key={`w${i}`}>
                <td className="t-cap">공통</td>
                <td colSpan={4}>{t}</td>
                <td className="no-print">
                  <button type="button" className="icon-btn xs" aria-label="빼기" disabled={busy} onClick={() => dropLine('today_work', i)}>
                    <X size={11} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th colSpan={2}>합계</th>
              <td className="n">{labor.reduce((n, l) => n + (l.day || 0), 0)}</td>
              <td className="n">{labor.reduce((n, l) => n + (l.night || 0), 0)}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      )}

      <div className="site-sec">나. 자재 입출고</div>
      {mats.length === 0 && legacy.length === 0 ? (
        <span className="t-cap">기록 없음</span>
      ) : (
        <table className="site-table dr-table">
          <thead>
            <tr>
              <th>구분</th>
              <th>품목</th>
              <th>규격</th>
              <th className="n">수량</th>
              <th className="n">금액 (공급가)</th>
              <th>협력사</th>
              <th className="no-print" />
            </tr>
          </thead>
          <tbody>
            {mats.map(m => (
              <tr key={m.id}>
                <td>{m.kind}</td>
                <td className="strong">{m.name}</td>
                <td>{m.spec || '-'}</td>
                <td className="n">{m.qty.toLocaleString('ko-KR')}</td>
                <td className="n">{m.kind === '출고' ? '-' : `${m.kind === '반품' ? '−' : ''}${won(m.qty * m.unit_price)}`}</td>
                <td>{m.supplier || '-'}</td>
                <td className="no-print">
                  <button type="button" className="icon-btn xs" aria-label="취소" disabled={busy} onClick={() => void run(() => api.saveMaterialMove({ id: m.id, status: '취소' }), '취소했습니다. 연결된 지급도 취소됩니다.')}>
                    <X size={11} />
                  </button>
                </td>
              </tr>
            ))}
            {legacy.map((m, i) => (
              <tr key={`l${i}`}>
                <td>지급</td>
                <td className="strong">{m.item}</td>
                <td>{m.spec || '-'}</td>
                <td className="n">{m.qty || '-'}</td>
                <td className="n">{won(m.amount)}</td>
                <td>{m.vendor || '-'}</td>
                <td className="no-print" />
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="site-sec">
        다. 경비 · 구매 <span className="t-cap">합계 {won(exps.reduce((n, p) => n + p.amount, 0))}원 (부가세 포함)</span>
      </div>
      {exps.length === 0 ? (
        <span className="t-cap">기록 없음</span>
      ) : (
        <table className="site-table">
          <thead>
            <tr>
              <th>분류</th>
              <th>내용</th>
              <th>사용처</th>
              <th>증빙</th>
              <th>쓴 사람</th>
              <th className="n">금액</th>
              <th className="no-print" />
            </tr>
          </thead>
          <tbody>
            {exps.map(p => (
              <tr key={p.id}>
                <td>{p.category || '-'}</td>
                <td className="strong">{p.title}</td>
                <td>{p.payee && p.payee !== p.category ? p.payee : '-'}</td>
                <td>{(p.memo ?? '').replace(SITE_EXPENSE_TAG, '').split(' · ')[0].trim() || '-'}</td>
                <td>{p.advance_by || '-'}</td>
                <td className="n">{won(p.amount)}</td>
                <td className="no-print">
                  <button type="button" className="icon-btn xs" aria-label="지우기" disabled={busy} onClick={() => window.confirm(`'${p.title}' ${won(p.amount)}원 경비를 지울까요? 지급 기록도 함께 지워집니다.`) && void run(() => api.deletePayment(p.id), '경비를 지웠습니다.')}>
                    <X size={11} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="site-sec">라. 특이사항</div>
      {(log.events ?? '').split('\n').filter(Boolean).length === 0 ? (
        <span className="t-cap">없음</span>
      ) : (
        <ul className="dr-events">
          {(log.events ?? '').split('\n').filter(Boolean).map((t, i) => (
            <li key={i}>
              {t}
              <button type="button" className="icon-btn xs no-print" aria-label="빼기" disabled={busy} onClick={() => dropLine('events', i)}>
                <X size={11} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {log.next_work && (
        <>
          <div className="site-sec">라. 익일 공정</div>
          <p className="pre">{log.next_work}</p>
        </>
      )}
    </div>
  )
}
