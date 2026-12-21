// 누적 내역 목록 (2026-12-13 대표 지시 '쿠팡의 구매내역은 업체 하나에 리스트 누적되는 업데이트형 · 노무비도 동일한 구조')
//  묶음 한 줄을 펼치면 나오는 표: 날짜 · (이름) · 내용 · (계약형태) · 금액 · 지급 체크 · 영수증 — 칸에서 벗어나면 저장, 맨 아래 빈 줄에 적고 Enter 로 추가
//  줄 하나 = 결제(payments) 한 건. 지우기는 '취소' 상태로(자료는 남음).
import './VendorListPanel.css'
import { useRef, useState } from 'react'
import { Plus, Upload, X } from 'lucide-react'
import { useAction, useApp } from '../lib/app'
import { manwon, todayKey } from '../lib/date'
import { commaInput } from '../lib/moneyInput'
import { NET_STAGE, NET_STORE_NAMES, lineDate, lineDraft, netStoreName, type ListDef, type ListGroup } from '../lib/vendorList'
import { LABOR_TYPES, type Payment } from '../lib/types'
import { openLink } from './WebSearch'
import { LaborPanel } from './LaborPanel'

const parseMoney = (s: string) => Number(s.replace(/[^\d]/g, '')) || 0
const money = (n: number) => (n ? n.toLocaleString('ko-KR') : '')
const blurOnEnter = (e: React.KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()

/** 줄의 구매처: 목록에 있는 이름이면 그 이름(쿠팡(주) → 쿠팡), 아니면 적힌 이름 그대로 */
const storeOf = (p: Payment) => { const raw = (p.payee ?? '').trim(); return NET_STORE_NAMES.includes(raw) ? raw : /[·,및&]/.test(raw) ? raw : netStoreName(raw) ?? (raw || '기타') }

type Props = Parameters<typeof ListPanel>[0]

/** 노무비 묶음은 근로자사업소득 양식(공제 자동 계산) · 나머지는 날짜 · 내용 · 금액 목록 */
export function VendorListPanel(props: Props) {
  return props.group.category === '노무비' ? <LaborPanel group={props.group} projectId={props.projectId} onOpen={props.onOpen} /> : <ListPanel {...props} />
}

function ListPanel({ group, projectId, onOpen, pickProof, proofUp, pickReceipts, receiptBusy, drop, dropOn }: {
  group: ListGroup
  projectId: string
  onOpen: (p: Payment) => void
  /** 이 줄에 영수증 · 증빙 파일 붙이기 (파일 고르기 창을 엶) */
  pickProof: (p: Payment, label: string) => void
  proofUp: { id: string; ratio: number } | null
  /** 영수증 여러 장 → 읽어서 줄 자동 기입 */
  pickReceipts: (g: ListDef) => void
  receiptBusy: string | null
  /** 영수증 · 구매 리스트를 이 목록에 끌어다 놓기 (VendorSheet 가 넘김) */
  drop?: Pick<React.HTMLAttributes<HTMLDivElement>, 'onDragOver' | 'onDragLeave' | 'onDrop'>
  dropOn?: boolean
}) {
  const { api } = useApp()
  const { busy, run } = useAction()
  const byCat = group.kind === 'category'
  // 인터넷 구매: 줄마다 구매처(쿠팡 · 네이버 …)를 고름 — 고른 구매처는 다음 줄에도 그대로
  const net = group.kind === 'net'
  const labor = group.category === '노무비'
  const [d, setD] = useState({ date: todayKey(), payee: net ? NET_STORE_NAMES[0] : '', title: '', amount: '' })
  const first = useRef<HTMLInputElement>(null)
  const save = (p: Payment, patch: Partial<Payment>, ok?: string) => void run(() => api.savePayment({ id: p.id, ...patch }), ok)
  const add = () => {
    const amount = parseMoney(d.amount)
    if (!amount || (byCat && !d.payee.trim() && !d.title.trim())) return
    void run(() => api.savePayment(lineDraft(group, { date: d.date || todayKey(), payee: d.payee, title: d.title, amount }, projectId)), `${group.name}에 한 줄 넣었습니다.`).then(ok => {
      if (!ok) return
      setD(x => ({ ...x, payee: net ? x.payee : '', title: '', amount: '' }))
      first.current?.focus()
    })
  }
  const enter = (e: React.KeyboardEvent) => e.key === 'Enter' && add()
  const left = group.total - group.paid
  const cols = 6 + (byCat || net ? 1 : 0) + (labor ? 1 : 0)
  return (
    <div className={`vl${dropOn ? ' vl-drop' : ''}`} {...drop} onClick={e => e.stopPropagation()}>
      <div className="vl-head">
        <b>{group.name}{labor ? ' 지급' : net ? '' : ' 구매'} 내역</b>
        <span className="vl-meta">{group.lines.length}건</span>
        <span className="grow" />
        <button type="button" className="vs-up" disabled={!!receiptBusy} title="영수증(사진 · PDF) · 구매 리스트(엑셀 · CSV)를 고르거나 이 목록에 끌어다 놓으면 날짜 · 금액 · 내용을 읽어 줄을 자동으로 넣고, 파일은 프로젝트 드라이브에 저장합니다 (여러 개 가능)" onClick={() => pickReceipts(group)}>
          <Upload size={11} /> 영수증 · 구매 리스트 올리기 (끌어다 놓기)
        </button>
      </div>
      {receiptBusy && <p className="vl-busy" role="status">{receiptBusy}</p>}
      <table className="vl-table">
        <thead>
          <tr>
            <th className="vl-c-date">날짜</th>
            {byCat && <th className="vl-c-who">{labor ? '이름' : '사용처'}</th>}
            {net && <th className="vl-c-who">구매처</th>}
            <th>내용</th>
            {labor && <th className="vl-c-type">계약형태</th>}
            <th className="num vl-c-amt">금액</th>
            <th className="vl-c-chk">지급</th>
            <th className="vl-c-proof">영수증</th>
            <th className="vl-c-x" />
          </tr>
        </thead>
        <tbody>
          {group.lines.map(p => {
            const paid = p.status === '완료' || !!p.paid_date
            const up = proofUp?.id === p.id
            return (
              <tr key={`${p.id}:${p.updated_at}`} className={paid ? 'is-paid' : ''}>
                <td className="vl-c-date">
                  <input className="vl-in" type="date" defaultValue={lineDate(p)} aria-label="날짜"
                    onBlur={e => {
                      const v = e.target.value
                      if (!v || v === lineDate(p)) return
                      save(p, paid ? { paid_date: v, requested_date: v } : { requested_date: v })
                    }} />
                </td>
                {byCat && (
                  <td className="vl-c-who">
                    <input className="vl-in" list="vs-payee" defaultValue={p.payee ?? ''} aria-label={labor ? '이름' : '사용처'} onKeyDown={blurOnEnter}
                      onBlur={e => e.target.value.trim() && e.target.value.trim() !== (p.payee ?? '') && save(p, { payee: e.target.value.trim() })} />
                  </td>
                )}
                {net && (
                  <td className="vl-c-who">
                    <select className="vl-in" defaultValue={storeOf(p)} aria-label="구매처" title={p.payee ?? undefined}
                      onChange={e => save(p, { payee: e.target.value, ...(netStoreName(e.target.value) ? {} : { stage: NET_STAGE }) })}>
                      {[...new Set([...NET_STORE_NAMES, storeOf(p)])].map(n => <option key={n}>{n}</option>)}
                    </select>
                  </td>
                )}
                <td>
                  <input className="vl-in" defaultValue={p.title} aria-label="내용" title={p.memo ?? undefined} onKeyDown={blurOnEnter}
                    onBlur={e => e.target.value.trim() && e.target.value.trim() !== p.title && save(p, { title: e.target.value.trim() })} />
                </td>
                {labor && (
                  <td className="vl-c-type">
                    <select className="vl-in" defaultValue={p.contract_type ?? ''} aria-label="계약형태" onChange={e => save(p, { contract_type: (e.target.value || null) as Payment['contract_type'] })}>
                      <option value="">–</option>
                      {[...new Set([...LABOR_TYPES, '세금계산서', ...(p.contract_type ? [p.contract_type] : [])])].map(t => <option key={t}>{t}</option>)}
                    </select>
                  </td>
                )}
                <td className="num vl-c-amt">
                  <input className="vl-in num" inputMode="numeric" data-minus="1" onInput={commaInput} defaultValue={p.amount.toLocaleString('ko-KR')} aria-label="금액" onKeyDown={blurOnEnter}
                    onBlur={e => {
                      const neg = /^\s*[-−]/.test(e.target.value)
                      const n = parseMoney(e.target.value) * (neg ? -1 : 1)
                      if (!n || n === p.amount) return void (e.target.value = p.amount.toLocaleString('ko-KR'))
                      save(p, { amount: n, ...(p.vat ? { vat: Math.round(n / 11) } : {}) })
                    }} />
                </td>
                <td className="vl-c-chk">
                  <input type="checkbox" checked={paid} disabled={busy} aria-label={`${p.payee ?? group.name} ${p.title} 지급 완료`} title={paid ? `지급 ${p.paid_date ?? ''} · 체크를 풀면 예정으로` : '지급했으면 체크'}
                    onChange={e => save(p, e.target.checked ? { paid_date: p.paid_date ?? todayKey(), status: '완료' } : { paid_date: null, status: '예정' })} />
                </td>
                <td className="vl-c-proof">
                  <span className={`vs-chk${p.proof_url ? ' on' : ''}`}>
                    <label title={p.proof_url ? `영수증 있음${p.proof_name ? ` — ${p.proof_name}` : ''}` : '영수증이 아직 없습니다 — 올리면 체크됩니다'}>
                      <input type="checkbox" checked={!!p.proof_url} disabled={proofUp != null} aria-label={`${p.title} 영수증 ${p.proof_url ? '있음' : '없음'}`}
                        onChange={() => (p.proof_url ? openLink(p.proof_url) : pickProof(p, `${p.payee ?? group.name} ${p.title} 영수증`))} />
                    </label>
                    {p.proof_url ? (
                      <button type="button" className="vs-est" onClick={() => openLink(p.proof_url!)}>열기</button>
                    ) : (
                      <button type="button" className="vs-up" disabled={proofUp != null} onClick={() => pickProof(p, `${p.payee ?? group.name} ${p.title} 영수증`)}>
                        {up ? `${Math.round(proofUp.ratio * 100)}%` : '올리기'}
                      </button>
                    )}
                  </span>
                </td>
                <td className="vl-c-x">
                  <button type="button" className="vl-more" title="계좌 · 부가세 · 메모 등 자세히 고치기" onClick={() => onOpen(p)}>자세히</button>
                  <button type="button" className="vl-del" disabled={busy} title="이 줄 지우기 (취소 상태로 남김)" aria-label={`${p.title} 지우기`}
                    onClick={() => window.confirm(`${p.payee ?? group.name} · ${p.title} (${money(p.amount)})를 지울까요?`) && save(p, { status: '취소', memo: [p.memo, '누적 내역에서 지움'].filter(Boolean).join(' · ') }, '줄을 지웠습니다.')}>
                    <X size={12} />
                  </button>
                </td>
              </tr>
            )
          })}
          <tr className="vl-new">
            <td className="vl-c-date"><input className="vl-in" type="date" value={d.date} onChange={e => setD({ ...d, date: e.target.value })} aria-label="새 줄 날짜" /></td>
            {byCat && <td className="vl-c-who"><input ref={first} className="vl-in" list="vs-payee" value={d.payee} onChange={e => setD({ ...d, payee: e.target.value })} onKeyDown={enter} placeholder={labor ? '이름' : '사용처'} aria-label={labor ? '새 줄 이름' : '새 줄 사용처'} /></td>}
            {net && (
              <td className="vl-c-who">
                <select className="vl-in" value={d.payee} onChange={e => setD({ ...d, payee: e.target.value })} aria-label="새 줄 구매처">
                  {NET_STORE_NAMES.map(n => <option key={n}>{n}</option>)}
                </select>
              </td>
            )}
            <td><input ref={byCat ? undefined : first} className="vl-in" value={d.title} onChange={e => setD({ ...d, title: e.target.value })} onKeyDown={enter} placeholder={labor ? '작업 내용 (예: 설치 목공 1일)' : '품목 (예: 케이블 타이)'} aria-label="새 줄 내용" /></td>
            {labor && <td className="vl-c-type"><span className="vl-hint">일용근로</span></td>}
            <td className="num vl-c-amt"><input className="vl-in num" inputMode="numeric" value={d.amount ? parseMoney(d.amount).toLocaleString('ko-KR') : ''} onChange={e => setD({ ...d, amount: e.target.value })} onKeyDown={enter} placeholder="0" aria-label="새 줄 금액" /></td>
            <td colSpan={3} className="vl-c-add">
              <button type="button" className="vs-up" disabled={busy || !parseMoney(d.amount)} onClick={add}><Plus size={11} /> 줄 추가</button>
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={cols - 4}>합계 <span className="vl-meta">{group.lines.length}건</span></td>
            <td className="num vl-c-amt"><b className="vs-money">{manwon(group.total) || '0'}</b></td>
            <td colSpan={3} className="vl-left">{left > 0 ? <>미지급 <b>{manwon(left)}</b></> : group.lines.length ? '모두 지급' : ''}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
