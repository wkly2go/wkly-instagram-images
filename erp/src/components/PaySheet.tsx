// 현장 결제 대장 · 한 줄 입력 (대표 지시 2026-10-31 "프로젝트의 업체 기입하는 것들은 한 줄로 변경해, 첨부한 구글 시트를 참조해")
//   구글 시트 '00.현장 결제 대장' 과 같은 순서: 결제요청일 · 공사구분 · 항목 · 업체명 · 단계 · 계약형태 · 은행 · 계좌 · 예금주
//   · 결제금액 · 부가세 · 공급가 · 상태 · 지급예정일 · 지급일 · 세금계산서 · 비고
//   - 칸에 바로 적고 칸에서 나가면 저장, 공급가는 자동 · 2026-12-17 옆으로 밀지 않고 칸 폭에 맞춰 한 결제를 2 · 3 · 7 · 11줄로 (Payments.css .psg)
//   - 맨 아래 빈 줄에 적고 Enter(또는 [추가]) → 새 결제. 업체명을 적으면 예전 계좌 · 계약형태 · 공사구분을 채움
//   - 계약형태가 세금계산서면 결제금액의 1/11 을 부가세로 자동
import { commaInput } from '../lib/moneyInput'
import { useMemo, useState } from 'react'
import { MoreHorizontal, Plus } from 'lucide-react'
import { useAction, useApp } from '../lib/app'
import { todayKey } from '../lib/date'
import { categoryForDirection, isOverdue, supply, withSalesCategory } from '../lib/finance'
import { payeeMemory } from '../lib/payeeMemory'
import { CONTRACT_TYPES, contractLabel, PAYMENT_STATUSES, TAX_INVOICE_STATES, type Payment } from '../lib/types'

const order = (p: Payment) => p.requested_date ?? p.due_date ?? p.paid_date ?? p.created_at.slice(0, 10)
const money = (n: number | null | undefined) => (n ? n.toLocaleString('ko-KR') : '')
const parseMoney = (s: string) => {
  const neg = /^\s*-/.test(s)
  const n = Number(s.replace(/[^\d]/g, '')) || 0
  return neg ? -n : n
}
const autoVat = (amount: number, type: Payment['contract_type']) => (type === '세금계산서' ? Math.round(amount / 11) : 0)

/** 글 칸 높이를 글에 맞춤 (field-sizing 을 모르는 브라우저용 · CSS 가 되면 그대로) */
const fit = (el: HTMLTextAreaElement | null) => {
  if (!el || CSS.supports?.('field-sizing', 'content')) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

type Patch = Partial<Payment>

/** 같은 업체의 가장 최근 결제에서 계좌 · 계약형태 · 공사구분 (이름이 조금 달라도 · lib/finance payeeMemory) */
const remember = (all: Payment[], payee: string): Patch => payeeMemory(all, payee)

export function PaySheet({ rows, all, projectId, sel, setSel, onOpen }: { rows: Payment[]; all: Payment[]; projectId: string; sel: Set<string>; setSel: (s: Set<string>) => void; onOpen: (p: Payment) => void }) {
  const { api } = useApp()
  const { busy, run } = useAction()
  const today = todayKey()
  const list = useMemo(() => [...rows].sort((a, b) => order(a).localeCompare(order(b)) || a.created_at.localeCompare(b.created_at)), [rows])
  const categories = useMemo(() => withSalesCategory([...new Set(all.map(p => p.category).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, 'ko'))), [all])
  const payees = useMemo(() => [...new Set(all.map(p => p.payee?.trim()).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, 'ko')), [all])

  const save = (p: Payment, patch: Patch) => {
    const changed = Object.entries(patch).some(([k, v]) => (p as unknown as Record<string, unknown>)[k] !== v)
    if (changed) void run(() => api.savePayment({ id: p.id, ...patch }))
  }

  const blank = (): Patch => ({ direction: '지급', requested_date: today, status: '예정', tax_invoice: '미발행', amount: 0, vat: 0 })
  const [draft, setDraft] = useState<Patch>(blank)
  const setD = (patch: Patch) => setDraft(d => ({ ...d, ...patch }))
  const add = async () => {
    const title = draft.title?.trim() || draft.payee?.trim() || ''
    if (!title || !draft.amount) return
    const ok = await run(
      () =>
        api.savePayment({
          ...draft,
          category: draft.direction === '수금' ? categoryForDirection('수금', draft.category) : draft.category ?? null,
          project_id: projectId,
          title,
          payee: draft.payee?.trim() || null,
          tax_invoice: draft.contract_type && draft.contract_type !== '세금계산서' && draft.contract_type !== '계산서' ? '해당 없음' : draft.tax_invoice ?? '미발행',
        }),
      '한 줄 추가했습니다.',
    )
    if (ok) setDraft(blank())
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      ;(e.target as HTMLElement).blur()
      void add()
    }
  }

  const allIds = list.map(p => p.id)
  const sum = (f: (p: Payment) => number) => list.filter(p => p.status !== '취소' && !p.is_estimate).reduce((n, p) => n + f(p), 0)

  return (
    <div className="psg-wrap">
      <datalist id="ps-cat">
        {categories.map(c => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <datalist id="ps-payee">
        {payees.map(c => (
          <option key={c} value={c} />
        ))}
      </datalist>
      {/* 2026-12-17 옆으로 미는 스크롤 금지: 한 결제를 칸 폭에 맞춰 2줄(넓음) · 3줄 · 7줄 · 11줄로 나눠 놓음 — 칸 이름 줄도 같은 자리 */}
      <div className="psg" role="table" aria-label="현장 결제 대장">
        <div className="psg-row psg-head" role="row">
          <span className="psg-c a-ck" role="columnheader">
            <input type="checkbox" aria-label="모두 선택" checked={sel.size > 0 && allIds.every(id => sel.has(id))} onChange={e => setSel(e.target.checked ? new Set(allIds) : new Set())} />
          </span>
          {FIELDS.map(f => (
            <span key={f.key} className={`psg-c a-${f.key}${f.num ? ' num' : ''}`} role="columnheader">
              {f.label}
            </span>
          ))}
          <span className="psg-c a-more" role="columnheader" />
        </div>
        {list.map(p => (
          <Row key={`${p.id}:${p.updated_at}`} p={p} late={isOverdue(p, today)} checked={sel.has(p.id)} onCheck={on => {
            const n = new Set(sel)
            if (on) n.add(p.id)
            else n.delete(p.id)
            setSel(n)
          }} save={patch => save(p, patch)} remember={name => remember(all, name)} onOpen={() => onOpen(p)} />
        ))}
        {/* 새 줄 */}
        <div className="psg-row ps-new" role="row">
          <span className="psg-c a-ck" role="cell">
            <Plus size={12} aria-hidden />
          </span>
          <Cell f="req"><input className="ps-in" type="date" value={draft.requested_date ?? ''} onChange={e => setD({ requested_date: e.target.value || null })} aria-label="결제요청일" /></Cell>
          <Cell f="dir">
            <select className="ps-in" value={draft.direction} onChange={e => setD({ direction: e.target.value as Payment['direction'], category: categoryForDirection(e.target.value, draft.category) })} aria-label="구분">
              <option>지급</option>
              <option>수금</option>
            </select>
          </Cell>
          <Cell f="cat"><input className="ps-in" list="ps-cat" value={draft.category ?? ''} onChange={e => setD({ category: e.target.value || null })} onKeyDown={onKey} placeholder="공사구분" aria-label="공사구분" /></Cell>
          <Cell f="title"><textarea rows={1} className="ps-in ps-grow" ref={fit} onInput={e => fit(e.currentTarget)} value={draft.title ?? ''} onChange={e => setD({ title: e.target.value })} onKeyDown={onKey} placeholder="항목 (세부 내용)" aria-label="항목" /></Cell>
          <Cell f="payee">
            <input
              className="ps-in"
              list="ps-payee"
              value={draft.payee ?? ''}
              onChange={e => setD({ payee: e.target.value })}
              onBlur={e => {
                const r = remember(all, e.target.value)
                setDraft(d => {
                  const n: Patch = { ...r, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v != null && v !== '')), payee: e.target.value }
                  return { ...n, vat: d.vat || autoVat(n.amount ?? 0, n.contract_type ?? null) }
                })
              }}
              onKeyDown={onKey}
              placeholder="업체명 · 성명"
              aria-label="업체명"
            />
          </Cell>
          <Cell f="stage"><input className="ps-in" value={draft.stage ?? ''} onChange={e => setD({ stage: e.target.value || null })} onKeyDown={onKey} placeholder="계약금…" aria-label="단계" /></Cell>
          <Cell f="ctype">
            <select className="ps-in" value={draft.contract_type ?? ''} onChange={e => {
              const t = (e.target.value || null) as Payment['contract_type']
              setD({ contract_type: t, vat: autoVat(draft.amount ?? 0, t) })
            }} aria-label="계약형태">
              <option value="">–</option>
              {CONTRACT_TYPES.map(t => <option key={t} value={t}>{contractLabel(t)}</option>)}
            </select>
          </Cell>
          <Cell f="bank"><input className="ps-in" value={draft.bank_name ?? ''} onChange={e => setD({ bank_name: e.target.value || null })} onKeyDown={onKey} aria-label="은행" /></Cell>
          <Cell f="acct"><input className="ps-in mono" value={draft.account_no ?? ''} onChange={e => setD({ account_no: e.target.value || null })} onKeyDown={onKey} aria-label="계좌번호" /></Cell>
          <Cell f="holder"><input className="ps-in" value={draft.account_holder ?? ''} onChange={e => setD({ account_holder: e.target.value || null })} onKeyDown={onKey} aria-label="예금주" /></Cell>
          <Cell f="amt"><input className="ps-in num" inputMode="numeric" value={money(draft.amount)} onChange={e => {
            const amount = parseMoney(e.target.value)
            setD({ amount, vat: autoVat(amount, draft.contract_type ?? null) })
          }} onKeyDown={onKey} placeholder="0" aria-label="결제금액" /></Cell>
          <Cell f="vat"><input className="ps-in num" inputMode="numeric" value={money(draft.vat)} onChange={e => setD({ vat: parseMoney(e.target.value) })} onKeyDown={onKey} aria-label="부가세" /></Cell>
          <Cell f="sup"><span className="ps-calc">{money((draft.amount ?? 0) - (draft.vat ?? 0))}</span></Cell>
          <Cell f="status">
            <select className="ps-in" value={draft.status} onChange={e => setD({ status: e.target.value as Payment['status'] })} aria-label="상태">
              {PAYMENT_STATUSES.map(s => <option key={s}>{s}</option>)}
            </select>
          </Cell>
          <Cell f="due"><input className="ps-in" type="date" value={draft.due_date ?? ''} onChange={e => setD({ due_date: e.target.value || null })} aria-label="지급예정일" title="비워 두면 차주 월요일" /></Cell>
          <Cell f="paid"><input className="ps-in" type="date" value={draft.paid_date ?? ''} onChange={e => setD({ paid_date: e.target.value || null })} aria-label="지급일" /></Cell>
          <Cell f="tax">
            <select className="ps-in" value={draft.tax_invoice} onChange={e => setD({ tax_invoice: e.target.value as Payment['tax_invoice'] })} aria-label="세금계산서">
              {TAX_INVOICE_STATES.map(s => <option key={s}>{s}</option>)}
            </select>
          </Cell>
          <Cell f="memo"><textarea rows={1} className="ps-in ps-grow" ref={fit} onInput={e => fit(e.currentTarget)} value={draft.memo ?? ''} onChange={e => setD({ memo: e.target.value || null })} onKeyDown={onKey} aria-label="비고" /></Cell>
          <span className="psg-c a-more" role="cell">
            <button type="button" className="icon-btn xs" disabled={busy || !(draft.title?.trim() || draft.payee?.trim()) || !draft.amount} onClick={() => void add()} aria-label="한 줄 추가" title="추가 (Enter)">
              <Plus size={13} />
            </button>
          </span>
        </div>
      </div>
      <div className="psg-foot">
        <span className="t-cap">{list.length}건 · 칸에 바로 적으면 저장됩니다 · 맨 아래 줄에 적고 Enter = 새 결제 (취소 · 예상 비용은 합계 제외)</span>
        <span className="psg-sum">
          <span>결제금액 <b className="mono">{money(sum(p => p.amount)) || '0'}</b></span>
          <span>부가세 <b className="mono">{money(sum(p => p.vat)) || '0'}</b></span>
          <span>공급가 <b className="mono">{money(sum(supply)) || '0'}</b></span>
        </span>
      </div>
    </div>
  )
}

/** 칸 순서 = 구글 시트 '00.현장 결제 대장' 순서 (Tab 으로 옮겨 다니는 순서도 이것) */
const FIELDS: { key: string; label: string; num?: boolean }[] = [
  { key: 'req', label: '결제요청일' },
  { key: 'dir', label: '구분' },
  { key: 'cat', label: '공사구분' },
  { key: 'title', label: '항목' },
  { key: 'payee', label: '업체명' },
  { key: 'stage', label: '단계' },
  { key: 'ctype', label: '계약형태' },
  { key: 'bank', label: '은행' },
  { key: 'acct', label: '계좌번호' },
  { key: 'holder', label: '예금주' },
  { key: 'amt', label: '결제금액', num: true },
  { key: 'vat', label: '부가세', num: true },
  { key: 'sup', label: '공급가', num: true },
  { key: 'status', label: '상태' },
  { key: 'due', label: '지급예정일' },
  { key: 'paid', label: '지급일' },
  { key: 'tax', label: '세금계산서' },
  { key: 'memo', label: '비고' },
]
const LABEL = Object.fromEntries(FIELDS.map(f => [f.key, f.label]))

/** 한 칸: 좁은 칸(이름 줄이 숨는 배치)에서는 칸 안에 작은 이름표를 보여 줌 */
function Cell({ f, children }: { f: string; children: React.ReactNode }) {
  return (
    <span className={`psg-c a-${f}`} role="cell">
      <span className="psg-l" aria-hidden>
        {LABEL[f]}
      </span>
      {children}
    </span>
  )
}

function Row({ p, late, checked, onCheck, save, remember, onOpen }: { p: Payment; late: boolean; checked: boolean; onCheck: (on: boolean) => void; save: (patch: Patch) => void; remember: (payee: string) => Patch; onOpen: () => void }) {
  const text = (k: keyof Payment, cls = '', label = '', extra?: Record<string, unknown>) => (
    <input
      className={`ps-in ${cls}`}
      defaultValue={(p[k] as string | null) ?? ''}
      title={(p[k] as string | null) ?? undefined}
      onBlur={e => {
        const v = e.target.value.trim()
        if (k === 'title' && !v) return void (e.target.value = p.title)
        save({ [k]: v || null } as Patch)
      }}
      onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      aria-label={label}
      {...extra}
    />
  )
  /** 긴 글(항목 · 비고)은 칸 안에서 줄을 바꿔 다 보이게 — Enter 는 줄 바꿈 대신 저장 */
  const area = (k: 'title' | 'memo', label: string) => (
    <textarea
      rows={1}
      className="ps-in ps-grow"
      ref={fit}
      onInput={e => fit(e.currentTarget)}
      defaultValue={p[k] ?? ''}
      onBlur={e => {
        const v = e.target.value.trim()
        if (k === 'title' && !v) return void (e.target.value = p.title)
        save({ [k]: v || null } as Patch)
      }}
      onKeyDown={e => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        ;(e.target as HTMLTextAreaElement).blur()
      }}
      aria-label={label}
    />
  )
  const date = (k: 'requested_date' | 'due_date' | 'paid_date', label: string) => (
    <input className="ps-in" type="date" defaultValue={p[k] ?? ''} onBlur={e => save({ [k]: e.target.value || null } as Patch)} aria-label={label} />
  )
  return (
    <div className={`psg-row${checked ? ' sel' : ''}${p.status === '취소' || p.is_estimate ? ' muted' : ''}${p.status === '완료' ? ' done' : ''}`} role="row">
      <span className="psg-c a-ck" role="cell">
        <input type="checkbox" aria-label={`${p.title} 선택`} checked={checked} onChange={e => onCheck(e.target.checked)} />
      </span>
      <Cell f="req">{date('requested_date', '결제요청일')}</Cell>
      <Cell f="dir">
        <select className="ps-in" defaultValue={p.direction} onChange={e => save({ direction: e.target.value as Payment['direction'], category: categoryForDirection(e.target.value, p.category) })} aria-label="구분">
          <option>지급</option>
          <option>수금</option>
        </select>
      </Cell>
      <Cell f="cat">{text('category', '', '공사구분', { list: 'ps-cat' })}</Cell>
      <Cell f="title">{area('title', '항목')}</Cell>
      <Cell f="payee">
        {/* 이미 적힌 업체 이름은 길어도 다 보이게 줄 바꿈 칸 (새 줄은 예전 이름 고르기가 되는 칸) */}
        <textarea
          rows={1}
          className="ps-in ps-grow"
          ref={fit}
          onInput={e => fit(e.currentTarget)}
          defaultValue={p.payee ?? ''}
          onBlur={e => {
            const v = e.target.value.trim()
            if (v === (p.payee ?? '')) return
            // 업체를 바꾸면 그 업체의 계좌가 비어 있을 때만 예전 계좌로 채움
            const r = remember(v)
            save({ payee: v || null, ...(p.account_no ? {} : { bank_name: r.bank_name ?? null, account_no: r.account_no ?? null, account_holder: r.account_holder ?? null }) })
          }}
          onKeyDown={e => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            ;(e.target as HTMLTextAreaElement).blur()
          }}
          aria-label="업체명"
        />
      </Cell>
      <Cell f="stage">{text('stage', '', '단계')}</Cell>
      <Cell f="ctype">
        <select className="ps-in" defaultValue={p.contract_type ?? ''} onChange={e => {
          const t = (e.target.value || null) as Payment['contract_type']
          save({ contract_type: t, vat: autoVat(p.amount, t) })
        }} aria-label="계약형태">
          <option value="">–</option>
          {CONTRACT_TYPES.map(t => <option key={t} value={t}>{contractLabel(t)}</option>)}
        </select>
      </Cell>
      <Cell f="bank">{text('bank_name', '', '은행')}</Cell>
      <Cell f="acct">{text('account_no', 'mono', '계좌번호')}</Cell>
      <Cell f="holder">{text('account_holder', '', '예금주')}</Cell>
      <Cell f="amt">
        <input className={`ps-in num ${p.amount < 0 ? 'red' : ''}`} inputMode="numeric" data-minus="1" onInput={commaInput} defaultValue={p.amount.toLocaleString('ko-KR')} onBlur={e => {
          const amount = parseMoney(e.target.value)
          if (amount === p.amount) return
          // 부가세가 1/11 로 맞춰져 있던 줄은 같이 바꿈
          const wasAuto = p.vat === Math.round(p.amount / 11) || p.contract_type === '세금계산서'
          save({ amount, ...(wasAuto && p.vat ? { vat: Math.round(amount / 11) } : {}) })
        }} onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label="결제금액" />
      </Cell>
      <Cell f="vat">
        <input className="ps-in num" inputMode="numeric" onInput={commaInput} defaultValue={money(p.vat)} onBlur={e => save({ vat: parseMoney(e.target.value) })} onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label="부가세" />
      </Cell>
      <Cell f="sup"><span className="ps-calc">{money(supply(p))}</span></Cell>
      <Cell f="status">
        <select className={`ps-in ${late ? 'late' : ''}`} defaultValue={p.status} onChange={e => {
          const status = e.target.value as Payment['status']
          save({ status, ...(status === '완료' && !p.paid_date ? { paid_date: todayKey() } : {}) })
        }} aria-label="상태" title={late ? '지급예정일이 지났습니다' : undefined}>
          {PAYMENT_STATUSES.map(s => <option key={s}>{s}</option>)}
        </select>
      </Cell>
      <Cell f="due">{date('due_date', '지급예정일')}</Cell>
      <Cell f="paid">{date('paid_date', '지급일')}</Cell>
      <Cell f="tax">
        <select className="ps-in" defaultValue={p.tax_invoice} onChange={e => save({ tax_invoice: e.target.value as Payment['tax_invoice'] })} aria-label="세금계산서">
          {TAX_INVOICE_STATES.map(s => <option key={s}>{s}</option>)}
        </select>
      </Cell>
      <Cell f="memo">{area('memo', '비고')}</Cell>
      <span className="psg-c a-more" role="cell">
        <button type="button" className="icon-btn xs" onClick={onOpen} aria-label="자세히 · 대지급 · 예상 비용" title="자세히 (대지급 · 예상 비용 · 삭제)">
          <MoreHorizontal size={13} />
        </button>
      </span>
    </div>
  )
}
