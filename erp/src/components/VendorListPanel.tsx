// 누적 내역 목록 (2026-12-13 대표 지시 '쿠팡의 구매내역은 업체 하나에 리스트 누적되는 업데이트형 · 노무비도 동일한 구조')
//  묶음 한 줄을 펼치면 나오는 표: 날짜 · (이름) · 내용 · (계약형태) · 계좌 · 금액 · 지급 체크 · 영수증 — 칸에서 벗어나면 저장, 맨 아래 빈 줄에 적고 Enter 로 추가
//  줄 하나 = 결제(payments) 한 건. 지우기는 '취소' 상태로(자료는 남음).
//  계좌 (2026-12-18 대표 '계좌번호 외부에서 확인가능하게'): '자세히'를 열지 않아도 줄마다 번호 / 은행 · (예금주) · 번호를 누르면 복사 ·
//   없으면 '넣기'(자세히 창의 은행 칸으로). 칸이 넉넉하면 열 하나, 좁으면 이름 칸 아래에 접어 넣고(접힌 사본 vl-fold), 휴대폰은 줄마다 카드 — VendorListPanel.css
import './VendorListPanel.css'
import { useRef, useState } from 'react'
import { Plus, Upload, X } from 'lucide-react'
import { useAction, useApp } from '../lib/app'
import { manwon, todayKey } from '../lib/date'
import { commaInput } from '../lib/moneyInput'
import { NET_STAGE, NET_STORE_NAMES, accountView, lineDate, lineDraft, netStoreName, type ListDef, type ListGroup } from '../lib/vendorList'
import { payeeKey } from '../lib/payeeMemory'
import { docLabel } from '../lib/vendorDocs'
import { LABOR_TYPES, contractLabel, type Payment } from '../lib/types'
import { openLink } from './WebSearch'
import { LaborPanel } from './LaborPanel'

const parseMoney = (s: string) => Number(s.replace(/[^\d]/g, '')) || 0
const money = (n: number) => (n ? n.toLocaleString('ko-KR') : '')
const blurOnEnter = (e: React.KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()

/** 줄의 구매처: 목록에 있는 이름이면 그 이름(쿠팡(주) → 쿠팡), 아니면 적힌 이름 그대로 */
const storeOf = (p: Payment) => { const raw = (p.payee ?? '').trim(); return NET_STORE_NAMES.includes(raw) ? raw : /[·,및&]/.test(raw) ? raw : netStoreName(raw) ?? (raw || '기타') }

type Props = Parameters<typeof ListPanel>[0]

/** 노무비 묶음은 근로자사업소득 양식(공제 자동 계산 · 2026-12-21) · 나머지는 날짜 · 내용 · 금액 목록 */
export function VendorListPanel(props: Props) {
  return props.group.category === '노무비' ? <LaborPanel group={props.group} projectId={props.projectId} onOpen={props.onOpen} bankbooks={props.bankbooks} /> : <ListPanel {...props} />
}

function ListPanel({ group, projectId, onOpen, pickProof, proofUp, pickReceipts, receiptBusy, drop, dropOn, bankbooks }: {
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
  /** 업체 기억의 통장사본 (업체 이름 키 → 드라이브 주소) — 있으면 계좌 옆 '통장' */
  bankbooks?: Record<string, { url: string; name: string | null }>
}) {
  const { api, toast } = useApp()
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
  const who = byCat || net
  const cols = 7 + (who ? 1 : 0) + (labor ? 1 : 0)
  /** '넣기': 자세히 창(결제 입력 PaymentForm)을 열고 은행 칸으로 바로 — 창이 그려질 때까지 몇 프레임 기다림 */
  const addAccount = (p: Payment) => {
    onOpen(p)
    let tries = 0
    const go = () => {
      const bank = document.querySelector<HTMLInputElement>('[role="dialog"] input[aria-label="은행"]')
      if (bank) return bank.focus()
      if (++tries < 30) requestAnimationFrame(go)
    }
    requestAnimationFrame(go)
  }
  /** 계좌: 번호 한 줄(끊지 않음 · 누르면 복사 · 줄의 다른 값과 같은 높이) + 은행 · (예금주) 한 줄 · fold = 이름 칸 아래 접힌 사본 */
  const account = (p: Payment, fold = false) => {
    const a = accountView(p)
    if (!a) {
      // 열(머리 '계좌')에서는 '카드' · '– 넣기', 머리가 없는 휴대폰 카드에서는 '카드 결제' · '계좌 넣기' (vl-acc-word · vl-acc-dash 를 CSS 가 바꿈)
      if (p.contract_type === '카드') return fold ? null : <span className="vl-acc-none" title="카드로 낸 줄 — 이체할 계좌가 없습니다">카드<span className="vl-acc-word"> 결제</span></span>
      return (
        <span className="vl-acc-none">
          {!fold && <span className="vs-empty vl-acc-dash">–</span>}
          <button type="button" className="vl-acc-add" onClick={() => addAccount(p)} title="계좌가 아직 없습니다 — 자세히 창의 은행 · 계좌번호 · 예금주 칸으로 바로 갑니다 (한 번 적으면 같은 업체 · 사람의 다음 줄에는 저절로 채워짐)">
            {fold ? '계좌 넣기' : <><span className="vl-acc-word">계좌 </span>넣기</>}
          </button>
        </span>
      )
    }
    const bb = bankbooks?.[payeeKey(p.payee)]
    const name = p.payee || group.name
    return (
      <span className="vl-acct">
        <button type="button" className="vl-acc" title={`${a.title} — 누르면 계좌번호 복사`} aria-label={`${name} 계좌번호 ${a.no} 복사`}
          onClick={() => {
            const done = navigator.clipboard?.writeText(a.copy)
            if (!done) return toast(`${name} 계좌: ${a.title}`)
            void done.then(() => toast(`${name} 계좌번호를 복사했습니다.`), () => toast(`${name} 계좌: ${a.title}`))
          }}>
          {a.no}
        </button>
        {(a.line || bb) && (
          <span className="vl-bank">
            {a.line && <span className="vl-bank-t" title={a.title}>{a.line}</span>}
            {bb && (
              <button type="button" className="vs-est" title={`통장사본 열기 — ${docLabel(bb.name ?? '통장사본')}`} onClick={() => openLink(bb.url)}>
                통장
              </button>
            )}
          </span>
        )}
      </span>
    )
  }
  const fold = (p: Payment) => {
    const node = account(p, true)
    return node && <span className="vl-fold">{node}</span>
  }
  return (
    <div className={`vl${labor ? ' vl-labor' : ''}${who ? '' : ' vl-nowho'}${dropOn ? ' vl-drop' : ''}`} {...drop} onClick={e => e.stopPropagation()}>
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
            <th className="vl-c-what">내용</th>
            {labor && <th className="vl-c-type">계약형태</th>}
            <th className="vl-c-acc">계좌</th>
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
                    {fold(p)}
                  </td>
                )}
                {net && (
                  <td className="vl-c-who">
                    <select className="vl-in" defaultValue={storeOf(p)} aria-label="구매처" title={p.payee ?? undefined}
                      onChange={e => save(p, { payee: e.target.value, ...(netStoreName(e.target.value) ? {} : { stage: NET_STAGE }) })}>
                      {[...new Set([...NET_STORE_NAMES, storeOf(p)])].map(n => <option key={n}>{n}</option>)}
                    </select>
                    {fold(p)}
                  </td>
                )}
                <td className="vl-c-what">
                  <input className="vl-in" defaultValue={p.title} aria-label="내용" title={p.memo ?? undefined} onKeyDown={blurOnEnter}
                    onBlur={e => e.target.value.trim() && e.target.value.trim() !== p.title && save(p, { title: e.target.value.trim() })} />
                  {!who && fold(p)}
                </td>
                {labor && (
                  <td className="vl-c-type">
                    <select className="vl-in" defaultValue={p.contract_type ?? ''} aria-label="계약형태" onChange={e => save(p, { contract_type: (e.target.value || null) as Payment['contract_type'] })}>
                      <option value="">–</option>
                      {[...new Set([...LABOR_TYPES, '세금계산서', ...(p.contract_type ? [p.contract_type] : [])])].map(t => <option key={t} value={t}>{contractLabel(t)}</option>)}
                    </select>
                  </td>
                )}
                <td className="vl-c-acc">{account(p)}</td>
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
            <td className="vl-c-what"><input ref={byCat ? undefined : first} className="vl-in" value={d.title} onChange={e => setD({ ...d, title: e.target.value })} onKeyDown={enter} placeholder={labor ? '작업 내용 (예: 설치 목공 1일)' : '품목 (예: 케이블 타이)'} aria-label="새 줄 내용" /></td>
            {labor && <td className="vl-c-type"><span className="vl-hint">일용근로</span></td>}
            <td className="vl-c-acc" />
            <td className="num vl-c-amt"><input className="vl-in num" inputMode="numeric" value={d.amount ? parseMoney(d.amount).toLocaleString('ko-KR') : ''} onChange={e => setD({ ...d, amount: e.target.value })} onKeyDown={enter} placeholder="0" aria-label="새 줄 금액" /></td>
            <td colSpan={3} className="vl-c-add">
              <button type="button" className="vs-up" disabled={busy || !parseMoney(d.amount)} onClick={add}><Plus size={11} /> 줄 추가</button>
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={cols - 5}>합계 <span className="vl-meta">{group.lines.length}건</span></td>
            <td className="vl-c-acc" />
            <td className="num vl-c-amt"><b className="vs-money">{manwon(group.total) || '0'}</b></td>
            <td colSpan={3} className="vl-left">{left > 0 ? <>미지급 <b>{manwon(left)}</b></> : group.lines.length ? '모두 지급' : ''}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
