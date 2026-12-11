// 협력업체 관리 (대표 지시 2026-10-31 "결제 대장은 협력업체 관리로 변경")
//   업체 1곳 = 1줄: 매입/매출 · 공사구분 · 업체명 · 항목 · 계약형태 · 은행명 · 계좌번호 · 예금주 · 계약금
//   · 결제 금액(선금 · 중도금 n차 · 잔금 — 칸마다 금액 · 결제일자, 중도금은 [+]로 칸 추가 · 결제 요청일은 2026-10-31 지시로 뺌)
//   · 계산서 발행 여부 · 비고
//   저장 위치: 단계마다 결제(payments) 한 건 (stage = 선금 / 중도금 n차 / 잔금), 계약금 · 비고는 업체 계약 줄(budget_lines)
//   매출(수금)의 계약금은 프로젝트 계약(project_finances)
//   노란 칸에 바로 적으면 저장 · 결제일자를 넣으면 그 단계는 완료 · 금액을 지우면 그 단계는 취소(지우지 않음)
//   입금 예정일 (2026-11-06): 단계마다 금액과 결제일 사이 · 결제(payments)의 기존 예정일 칸(due_date)에 저장 · 위 요약 줄의 'MM.DD 예정' 과 같은 값
import './VendorSheet.css'
import { byMonth, monthKey, monthStage, shiftDate, shiftMonth } from '../lib/monthlyPay'
import { VAT_MODES, loadVatModes, saveVatMode, vatFromInput, vatInputValue, vatModeOf, vatSwitch, type VatMode } from '../lib/vatMode'
import { midRenames, sortMids } from '../lib/midOrder'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Copy, FileText, Plus, Upload, X } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import type { ProjectDoc } from '../lib/api'
import { saveOrderList } from '../lib/orderListFile'
import { uploadLarge } from '../lib/gdrive'
import { clientEstimates, docLabel, vendorDocName, vendorEstimates } from '../lib/vendorDocs'
import { manwon, todayKey } from '../lib/date'
import { SALES_CATEGORY, categoryForDirection, isDone, withSalesCategory } from '../lib/finance'
import { payeeKey, payeeMemory } from '../lib/payeeMemory'
import { CONTRACT_TYPES, type BudgetLine, type Payment, type ProjectFinance } from '../lib/types'
import { Button } from './ui'
import { openVendor } from './RightSchedule'
import { openLink, showPanel } from './WebSearch'
import { TaxInfo } from './TaxInfo'

type Patch = Partial<Payment>
const money = (n: number | null | undefined) => (n ? n.toLocaleString('ko-KR') : '')
const parseMoney = (s: string) => Number(s.replace(/[^\d]/g, '')) || 0
const norm = (s: string) => s.replace(/\s|㈜|\(주\)|주식회사/g, '').toLowerCase()
const order = (p: Payment) => p.requested_date ?? p.due_date ?? p.paid_date ?? p.created_at.slice(0, 10)
const vatOf = (amount: number, type: Payment['contract_type'], prev?: Payment) => (prev ? (prev.vat ? Math.round(amount / 11) : 0) : type === '세금계산서' ? Math.round(amount / 11) : 0)
const live = (p: Payment) => p.status !== '취소' && !p.is_estimate
const supplyOf = (p?: Payment) => (p ? p.amount - (p.vat ?? 0) : 0)

interface Vendor {
  key: string
  dir: Payment['direction']
  payee: string
  category: string | null
  title: string
  contractType: Payment['contract_type']
  bank: string | null
  account: string | null
  holder: string | null
  invoice: Payment['tax_invoice'] | '일부' | null
  items: Payment[]
  line: BudgetLine | undefined
  pre?: Payment
  mids: Payment[]
  bal?: Payment
  /** 경영업무(월별) 보기: 'YYYY-MM' → 그 달 결제 */
  months: Record<string, Payment>
  contract: number | null
  paid: number
}

/** 단계 글로 칸 정하기: 선금(계약금) · 중도금 n차 · 잔금(일시불), 글이 없으면 순서대로 채움 */
function slot(items: Payment[]) {
  // 환불 · 차감(마이너스)은 단계 칸에 넣지 않음 (결제 건별 보기에서)
  const list = items.filter(p => live(p) && p.amount > 0).sort((a, b) => order(a).localeCompare(order(b)) || a.created_at.localeCompare(b.created_at))
  let pre: Payment | undefined, bal: Payment | undefined
  const mids: { n: number; p: Payment }[] = []
  const rest: Payment[] = []
  for (const p of list) {
    const t = p.stage ?? ''
    const mid = /중도금\s*(\d+)?/.exec(t)
    if (/선금|계약금/.test(t) && !pre) pre = p
    else if (/잔금|일시불/.test(t) && !bal) bal = p
    else if (mid) mids.push({ n: Number(mid[1] ?? 1), p })
    else rest.push(p)
  }
  for (const p of rest) {
    if (!pre) pre = p
    else mids.push({ n: 99, p })
  }
  // 중도금 차수는 입금 일정 순 (2026-12-11 대표 지시) — 날짜 없는 것은 뒤로
  return { pre, mids: sortMids(mids.sort((a, b) => a.n - b.n).map(m => m.p)), bal }
}

export function VendorSheet({ projectId, payments, all, lines, finance, onOpen, monthly = false, client }: { projectId: string; payments: Payment[]; all: Payment[]; lines: BudgetLine[]; finance: ProjectFinance | undefined; onOpen: (p: Payment) => void; monthly?: boolean; client?: { id: string; name: string } | null }) {
  const { api, toast, version, bump } = useApp()
  const { busy, run } = useAction()
  const scrollRef = useRef<HTMLDivElement>(null)
  // 업체 견적서 (2026-12-03 대표 지시 '업체 견적 바로 볼 수 있도록 만들어'): 업체 줄의 '견적' 버튼으로 바로 열기 · 펼친 칸에서 올리기
  const [docTick, setDocTick] = useState(0)
  const { data: docs } = useAsync(() => api.listProjectDocs(projectId).catch(() => [] as ProjectDoc[]), [projectId, version, docTick], [] as ProjectDoc[])
  const estPick = useRef<HTMLInputElement>(null)
  const estFor = useRef<string | null>(null)
  const [estUp, setEstUp] = useState<{ payee: string; ratio: number } | null>(null)
  const uploadVendorEstimate = async (payee: string | null, file: File | undefined) => {
    if (!payee || !file || estUp) return
    try {
      setEstUp({ payee, ratio: 0 })
      const mime = file.type || 'application/octet-stream'
      const s = await api.inboxUploadStart(projectId, { name: file.name, mime, size: file.size })
      const g = await uploadLarge('', file, s.folder_id, async () => s.url, r => setEstUp({ payee, ratio: r }))
      if (!g.id) throw new Error('올린 뒤 파일 정보를 받지 못했습니다.')
      await api.inboxUploadDone(projectId, { file_id: g.id, folder_id: s.folder_id, kind: s.kind, name: file.name })
      const docId = await api.addProjectDoc({ project_id: projectId, kind: '견적서', name: vendorDocName(payee, file.name), url: g.webViewLink ?? `https://drive.google.com/file/d/${g.id}/view` })
      // 업체 견적서의 품목 줄 = 실행 원가 · 발주처는 그 업체 → 현장 발주 리스트에 넣음 (2026-12-03)
      const note = await saveOrderList(api, projectId, docId, file, payee, toast)
      setDocTick(t => t + 1)
      bump()
      toast(`${payee} 견적서를 올렸습니다.${note}`)
    } catch (e) {
      toast(e instanceof Error ? e.message : '견적서를 올리지 못했습니다.')
    } finally {
      setEstUp(null)
    }
  }
  // 통장사본 (2026-12-10 대표 '이미지칼라 통장사본 인트라넷에 넣어'): 업체 기억(payee_book)에 드라이브 파일 주소 — 모든 프로젝트의 그 업체 줄에서 '통장'으로 열림
  const { data: bankbooks } = useAsync(() => api.listPayeeBankbooks().catch(() => ({}) as Record<string, { url: string; name: string | null }>), [version, docTick], {} as Record<string, { url: string; name: string | null }>)
  const bbPick = useRef<HTMLInputElement>(null)
  const bbFor = useRef<string | null>(null)
  const [bbUp, setBbUp] = useState<{ payee: string; ratio: number } | null>(null)
  const uploadBankbook = async (payee: string | null, file: File | undefined) => {
    if (!payee || !file || bbUp) return
    try {
      setBbUp({ payee, ratio: 0 })
      const mime = file.type || 'application/octet-stream'
      const s = await api.inboxUploadStart(projectId, { name: file.name, mime, size: file.size })
      const g = await uploadLarge('', file, s.folder_id, async () => s.url, r => setBbUp({ payee, ratio: r }))
      if (!g.id) throw new Error('올린 뒤 파일 정보를 받지 못했습니다.')
      await api.inboxUploadDone(projectId, { file_id: g.id, folder_id: s.folder_id, kind: s.kind, name: file.name })
      await api.setPayeeBankbook(payee, g.webViewLink ?? `https://drive.google.com/file/d/${g.id}/view`, vendorDocName(payee, file.name))
      setDocTick(t => t + 1)
      toast(`${payee} 통장사본을 넣었습니다. 모든 프로젝트의 이 업체 줄에서 '통장'으로 열립니다.`)
    } catch (e) {
      toast(e instanceof Error ? e.message : '통장사본을 올리지 못했습니다.')
    } finally {
      setBbUp(null)
    }
  }
  const today = todayKey()
  // 업체마다 따로 더한 빈 중도금 칸 수 (2026-12-01 대표 '불필요한 중도금 삭제하게' — 예전엔 한 업체에서 칸을 더하면 모든 업체 카드에 빈 칸이 생김)
  const [extraMid, setExtraMid] = useState<Record<string, number>>({})
  const [year, setYear] = useState(() => Number(todayKey().slice(0, 4)))
  // 아직 금액이 없는 단계 카드의 '부가세 포함' 고른 값 (금액을 넣을 때 씀)
  const [vatPick, setVatPick] = useState<Record<string, VatMode>>({})
  // 저장된 결제의 '포함 / 별도' 고른 값 (자료는 같고 금액 칸에 보이는 숫자만 다름 · 이 브라우저에 기억)
  const [vatSaved, setVatSaved] = useState<Record<string, VatMode>>(() => loadVatModes())
  /** 부가세 기본: 매출(우리가 계산서 발행)이거나 세금계산서 계약이면 포함 */
  const vatDefault = (v: Vendor): VatMode => (v.dir === '수금' || v.contractType === '세금계산서' ? '포함' : '없음')
  const modeOfCur = (cur: Payment) => vatModeOf(cur.vat ?? 0, vatSaved[cur.id])
  const rememberMode = (id: string, mode: VatMode) => {
    saveVatMode(id, mode)
    setVatSaved(m => ({ ...m, [id]: mode }))
  }

  const vendors = useMemo<Vendor[]>(() => {
    const map = new Map<string, Payment[]>()
    for (const p of payments) {
      if (p.is_estimate) continue
      const name = p.payee?.trim() || (p.direction === '수금' ? '발주처' : p.title)
      const k = `${p.direction}|${norm(name)}`
      map.set(k, [...(map.get(k) ?? []), p])
    }
    const out: Vendor[] = []
    const usedLines = new Set<string>()
    for (const [key, items] of map) {
      const first = items.find(live) ?? items[0]
      const dir = first.direction
      const name = first.payee?.trim() || (dir === '수금' ? '발주처' : first.title)
      const line = dir === '지급' ? lines.find(l => l.payee && norm(l.payee) === norm(name)) : undefined
      if (line) usedLines.add(line.id)
      const liveItems = items.filter(live)
      const withAcc = [...liveItems].reverse().find(p => p.account_no)
      const inv = [...new Set(liveItems.map(p => p.tax_invoice))]
      const s = slot(items)
      out.push({
        key,
        dir,
        payee: name,
        category: line?.category ?? first.category,
        title: first.title,
        contractType: first.contract_type,
        bank: withAcc?.bank_name ?? null,
        account: withAcc?.account_no ?? null,
        holder: withAcc?.account_holder ?? null,
        invoice: inv.length === 1 ? inv[0] : inv.length ? '일부' : null,
        items,
        line,
        ...s,
        months: byMonth(items, live),
        // 매출은 부가세 별도(공급가) · 매입은 부가세 포함으로 보여 주고 받음 (저장은 공급가) — 2026-11-02
        contract: dir === '수금' ? (finance?.contract_amount ?? null) : line?.contract_amount != null ? Math.round(line.contract_amount * 1.1) : null,
        paid: liveItems.filter(isDone).reduce((n, p) => n + (dir === '수금' ? p.amount - (p.vat ?? 0) : p.amount), 0),
      })
    }
    // 계약만 있고 아직 결제가 없는 업체
    for (const l of lines) {
      if (!l.payee || usedLines.has(l.id)) continue
      out.push({ key: `line|${l.id}`, dir: '지급', payee: l.payee, category: l.category, title: l.item ?? l.category, contractType: null, bank: null, account: null, holder: null, invoice: null, items: [], line: l, mids: [], months: {}, contract: l.contract_amount != null ? Math.round(l.contract_amount * 1.1) : null, paid: 0 })
    }
    // 발주처(매출) 줄은 기본으로 둠 (2026-12-02 대표 '발주처와 계약관계와 입출금에 관한 내용이 기본 값으로') — 수금 결제가 아직 없어도
    //  발주처 이름 · 매출 계약 금액 · 선금/중도금/잔금 입금 칸이 보이고, 칸에 금액을 넣으면 그때 결제 한 줄이 생김. 경영업무(월별)는 제외
    if (!monthly && !out.some(v => v.dir === '수금'))
      out.push({ key: 'default|수금', dir: '수금', payee: client?.name?.trim() || '발주처', category: SALES_CATEGORY, title: '매출', contractType: '세금계산서', bank: null, account: null, holder: null, invoice: null, items: [], line: undefined, mids: [], months: {}, contract: finance?.contract_amount ?? null, paid: 0 })
    return out.sort((a, b) => (a.dir === b.dir ? (a.category ?? '').localeCompare(b.category ?? '', 'ko') || a.payee.localeCompare(b.payee, 'ko') : a.dir === '수금' ? -1 : 1))
  }, [payments, lines, finance, monthly, client?.name])

  const midCols = Math.max(1, ...vendors.map(v => v.mids.length))
  const stages: { key: string; label: string; short?: string }[] = monthly
    ? Array.from({ length: 12 }, (_, i) => ({ key: monthKey(year, i + 1), label: monthStage(monthKey(year, i + 1)), short: `${i + 1}월` }))
    : [{ key: 'pre', label: '선금' }, ...Array.from({ length: midCols }, (_, i) => ({ key: `mid${i}`, label: `중도금 ${i + 1}차` })), { key: 'bal', label: '잔금' }]
  // 중도금 단계 글('중도금 n차')을 입금 일정 순서에 맞춰 고쳐 적음 — 결제 대장 등 다른 화면에서도 같은 차수로 보이게 (같은 것은 한 번만)
  const renamed = useRef(new Set<string>())
  useEffect(() => {
    if (monthly) return
    const todo = vendors.flatMap(v => midRenames(v.mids)).filter(x => !renamed.current.has(`${x.id}|${x.stage}`))
    if (!todo.length) return
    todo.forEach(x => renamed.current.add(`${x.id}|${x.stage}`))
    void Promise.all(todo.map(x => api.savePayment({ id: x.id, stage: x.stage })))
      .then(() => bump())
      .catch(() => undefined)
  }, [vendors, monthly, api, bump])
  /** 업체 카드의 칸: 그 업체에 실제로 있는 중도금 수(없으면 1) + 그 업체에서 더한 빈 칸 */
  const stagesOf = (v: Vendor) =>
    monthly ? stages : [{ key: 'pre', label: '선금' }, ...Array.from({ length: Math.max(1, v.mids.length) + (extraMid[v.key] ?? 0) }, (_, i) => ({ key: `mid${i}`, label: `중도금 ${i + 1}차` })), { key: 'bal', label: '잔금' }]
  /** 중도금 칸 지우기: 빈 칸은 그냥 치우고, 결제가 있으면 확인 뒤 그 결제를 지움 */
  const dropMid = (v: Vendor, idx: number) => {
    const cur = v.mids[idx]
    if (!cur) {
      setExtraMid(m => ({ ...m, [v.key]: Math.max(0, (m[v.key] ?? 0) - 1) }))
      return
    }
    if (!window.confirm(`${v.payee} · 중도금 ${idx + 1}차 (${money(cur.amount)}원)를 지울까요? 되돌릴 수 없습니다.`)) return
    void run(() => api.deletePayment(cur.id))
  }
  const pick = (v: Vendor, k: string) => (monthly ? v.months[k] : k === 'pre' ? v.pre : k === 'bal' ? v.bal : v.mids[Number(k.slice(3))])
  /** 월별 칸의 새 결제 요청일: 이번 달이면 오늘, 아니면 그달 1일 */
  const stageDate = (label: string) => {
    const m = /(\d{4})년 (\d{1,2})월/.exec(label)
    if (!m) return today
    const k = monthKey(Number(m[1]), Number(m[2]))
    return k === today.slice(0, 7) ? today : `${k}-01`
  }
  /** 지난달과 같게 넣기 (정기 입출금) */
  const copyPrev = (v: Vendor, key: string) => {
    const prev = v.months[shiftMonth(key, -1)]
    if (!prev) return
    void run(
      async () => {
        const saved = await api.savePayment({
          project_id: projectId,
          direction: prev.direction,
          payee: prev.payee,
          client_id: prev.client_id ?? null,
          category: prev.category,
          title: prev.title,
          contract_type: prev.contract_type,
          bank_name: prev.bank_name,
          account_no: prev.account_no,
          account_holder: prev.account_holder,
          amount: prev.amount,
          vat: prev.vat ?? 0,
          stage: monthStage(key),
          requested_date: stageDate(monthStage(key)),
          due_date: prev.due_date ? shiftDate(prev.due_date, 1) : null,
          status: '예정',
          tax_invoice: prev.tax_invoice === '발행' ? '미발행' : prev.tax_invoice,
          budget_line_id: prev.budget_line_id ?? null,
        })
        if (saved?.id && vatSaved[prev.id]) rememberMode(saved.id, vatSaved[prev.id])
      },
      `${v.payee} ${monthStage(key)}을(를) 지난달과 같게 넣었습니다.`,
    )
  }

  const categories = useMemo(() => withSalesCategory([...new Set([...all.map(p => p.category), ...lines.map(l => l.category)].filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, 'ko'))), [all, lines])
  const payees = useMemo(() => [...new Set(all.map(p => p.payee?.trim()).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, 'ko')), [all])

  /** 업체 공통 칸 (구분 · 공사구분 · 업체명 · 항목 · 계약형태 · 계좌 · 계산서) → 그 업체의 모든 결제에 */
  const saveVendor = (v: Vendor, patch: Patch) => {
    const ids = v.items.filter(live).map(p => p.id)
    void run(async () => {
      if (ids.length) await api.updatePayments(ids, patch)
      if (v.line && (patch.payee !== undefined || patch.category !== undefined)) await api.saveBudgetLine({ id: v.line.id, ...(patch.payee !== undefined ? { payee: patch.payee } : {}), ...(patch.category !== undefined ? { category: patch.category || '미분류' } : {}) })
    })
  }
  /** 계약금 · 비고: 매입은 업체 계약 줄, 매출은 프로젝트 계약 */
  const saveContract = (v: Vendor, patchIncl: { contract_amount?: number | null; memo?: string | null }) =>
    void run(async () => {
      // 매출은 화면 = 공급가 그대로, 매입은 화면 부가세 포함 → 저장 공급가(÷1.1)
      const toSupply = (n: number) => (v.dir === '수금' ? n : Math.round(n / 1.1))
      const patch = { ...patchIncl, ...(patchIncl.contract_amount !== undefined ? { contract_amount: patchIncl.contract_amount == null ? null : toSupply(patchIncl.contract_amount) } : {}) }
      if (v.dir === '수금' && patch.contract_amount !== undefined) {
        await api.saveFinance({ project_id: projectId, contract_amount: patch.contract_amount, budget_cost: finance?.budget_cost ?? null, target_margin: finance?.target_margin ?? null, memo: finance?.memo ?? null })
        return
      }
      if (v.line) await api.saveBudgetLine({ id: v.line.id, ...patch })
      else await api.saveBudgetLine({ project_id: projectId, category: v.category || '미분류', payee: v.payee, item: v.title, budget_amount: 0, sort_order: lines.length + 1, contract_amount: patch.contract_amount ?? null, memo: patch.memo ?? null })
    })
  /** 단계 칸: 있으면 고치고, 없으면 금액을 넣을 때 새 결제 */
  const saveStage = (v: Vendor, label: string, cur: Payment | undefined, patch: { amount?: number; mode?: VatMode; requested_date?: string | null; due_date?: string | null; paid_date?: string | null }) => {
    if (cur) {
      const p: Patch = {}
      if (patch.amount !== undefined || patch.mode !== undefined) {
        const from = modeOfCur(cur)
        const to = patch.mode ?? from
        const next = patch.amount !== undefined ? vatFromInput(patch.amount, to) : vatSwitch(cur.amount, cur.vat ?? 0, from, to)
        if (patch.mode) rememberMode(cur.id, to)
        if (next.amount === cur.amount && next.vat === (cur.vat ?? 0)) return
        if (!next.amount) Object.assign(p, { status: '취소', memo: [cur.memo, '협력업체 관리에서 금액 지움'].filter(Boolean).join(' · ') })
        else Object.assign(p, next)
      }
      if (patch.requested_date !== undefined) {
        if (patch.requested_date === cur.requested_date) return
        p.requested_date = patch.requested_date
      }
      if (patch.due_date !== undefined) {
        if (patch.due_date === cur.due_date) return
        p.due_date = patch.due_date
      }
      if (patch.paid_date !== undefined) {
        if (patch.paid_date === cur.paid_date) return
        Object.assign(p, { paid_date: patch.paid_date, status: patch.paid_date ? '완료' : cur.status === '완료' ? '예정' : cur.status })
      }
      void run(() => api.savePayment({ id: cur.id, ...p }))
      return
    }
    if (!patch.amount) return
    const base = v.items.find(live) ?? v.items[0]
    const mode = patch.mode ?? vatDefault(v)
    const split = vatFromInput(patch.amount, mode)
    void run(
      async () => {
        const saved = await api.savePayment({
          project_id: projectId,
          direction: v.dir,
          payee: v.payee,
          client_id: base?.client_id ?? (v.dir === '수금' ? (client?.id ?? null) : null),
          category: v.category,
          title: v.title || v.payee,
          contract_type: v.contractType,
          bank_name: v.bank,
          account_no: v.account,
          account_holder: v.holder,
          amount: split.amount,
          vat: split.vat,
          stage: label,
          requested_date: monthly ? stageDate(label) : today,
          status: '예정',
          tax_invoice: v.contractType && v.contractType !== '세금계산서' && v.contractType !== '계산서' ? '해당 없음' : '미발행',
          budget_line_id: v.line?.id ?? null,
        })
        if (saved?.id) rememberMode(saved.id, mode)
      },
      `${v.payee} ${label}을(를) 넣었습니다.`,
    )
  }

  // 새 업체 줄
  const blank = { dir: '지급' as Payment['direction'], category: '', payee: '', title: '', contractType: '' as string, bank: '', account: '', holder: '', contract: '', pre: '', preReq: today, invoice: '미발행' as Payment['tax_invoice'], memo: '' }
  const [d, setD] = useState(blank)
  const remember = (name: string) => {
    const m = payeeMemory(all, name)
    setD(x => ({ ...x, bank: x.bank || m.bank_name || '', account: x.account || m.account_no || '', holder: x.holder || m.account_holder || '', contractType: x.contractType || m.contract_type || '', category: x.category || m.category || '' }))
  }
  const add = async () => {
    const payee = d.payee.trim()
    const amount = parseMoney(d.pre)
    const contract = parseMoney(d.contract)
    if (!payee || (!amount && !contract && !d.memo.trim())) return
    if (d.dir === '수금' && !amount) return
    const ok = await run(async () => {
      let lineId: string | null = null
      if (d.dir === '지급' && (contract || d.memo.trim())) {
        const l = await api.saveBudgetLine({ project_id: projectId, category: d.category.trim() || '미분류', payee, item: d.title.trim() || null, budget_amount: 0, sort_order: lines.length + 1, contract_amount: contract ? Math.round(contract / 1.1) : null, memo: d.memo.trim() || null })
        lineId = l.id
      }
      if (amount) {
        const type = (d.contractType || null) as Payment['contract_type']
        await api.savePayment({
          project_id: projectId,
          direction: d.dir,
          payee,
          category: d.dir === '수금' ? categoryForDirection('수금', d.category) : d.category.trim() || null,
          title: d.title.trim() || payee,
          contract_type: type,
          bank_name: d.bank.trim() || null,
          account_no: d.account.trim() || null,
          account_holder: d.holder.trim() || null,
          amount,
          vat: vatOf(amount, type),
          stage: monthly ? monthStage(today.slice(0, 7)) : '선금',
          requested_date: d.preReq || today,
          status: '예정',
          tax_invoice: d.contractType && d.contractType !== '세금계산서' && d.contractType !== '계산서' ? '해당 없음' : '미발행',
          budget_line_id: lineId,
          memo: d.dir === '수금' ? d.memo.trim() || null : null,
        })
      }
    }, `${payee}을(를) 협력업체에 넣었습니다.`)
    if (ok) setD(blank)
  }
  const enter = (e: React.KeyboardEvent) => e.key === 'Enter' && (e.preventDefault(), (e.target as HTMLElement).blur(), void add())
  const blurOnEnter = (e: React.KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()


  // 한 화면에 (대표 지시 2026-10-31 "한 화면에서 관리, 결제 요청일 삭제, 자재 입출고처럼 한눈에")
  //   업체 1곳 = 한 줄 · 흰 바탕 (대표 지시 2026-10-31 "세부 내용은 한 줄로, 백색으로") — 칸 안에 두 값을 나란히
  // 요약 줄 + 펼침 입력 (대표 지시 2026-11-01 "협력업체 기입란 반응형에서 다른 방법으로")
  //   - 표는 읽기용 한 줄(화면 폭에 맞춤, 가로 스크롤 없음): 구분 · 업체 · 항목 · 계약금 · 진행 · 단계별 금액(결제 ✓ · 계산서 ●) · 비고
  //   - 줄을 누르면 바로 아래로 입력 폼이 펼쳐짐: 업체 정보 · 계좌 · 계약금 · 단계별(금액 · 결제일 · 계산서)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // 금일 지급 건은 붉은 색 · 지급하면 체크 박스로 처리 완료 (대표 지시 2026-11-06)
  const isToday = (cur: Payment) => !isDone(cur) && cur.due_date === todayKey()
  const isLate = (cur: Payment) => !isDone(cur) && !!cur.due_date && cur.due_date < todayKey()
  const togglePaid = (v: Vendor, label: string, cur: Payment, on: boolean) => {
    if (on) void run(() => api.savePayment({ id: cur.id, paid_date: todayKey(), status: '완료' }), `${v.payee} ${label} ${v.dir === '수금' ? '입금' : '지급'} 완료로 처리했습니다.`)
    else void run(() => api.savePayment({ id: cur.id, paid_date: null, status: '예정' }), `${v.payee} ${label} 완료 표시를 지웠습니다.`)
  }
  const stageSum = (v: Vendor, label: string, cur: Payment | undefined) =>
    !cur ? (
      <span className="vs-empty">–</span>
    ) : (
      <span className="vs-cell">
        <span className={`vs-amt${isDone(cur) ? ' done' : isToday(cur) ? ' today' : isLate(cur) ? ' late' : ''}`} title={[cur.stage, cur.paid_date ? `결제 ${cur.paid_date}` : '미결제', cur.tax_invoice === '발행' ? '계산서 발행' : cur.tax_invoice === '미발행' ? '계산서 미발행' : ''].filter(Boolean).join(' · ')}>
          <b className="vs-money">{manwon(cur.amount)}</b>
          <em className="vs-day">
            {isDone(cur)
              ? (cur.paid_date ?? '').slice(5).replace('-', '.')
              : isToday(cur)
                ? `오늘 ${v.dir === '수금' ? '입금' : '지급'}`
                : isLate(cur)
                  ? `연체 ${cur.due_date!.slice(5).replace('-', '.')}`
                  : cur.due_date
                    ? `${cur.due_date.slice(5).replace('-', '.')} 예정`
                    : '예정'}
          </em>
          {(cur.tax_invoice === '발행' || cur.tax_invoice === '미발행') && (
            <button type="button" className={`vs-tax${cur.tax_invoice === '발행' ? ' on' : isDone(cur) ? ' miss' : ''}`} disabled={busy}
              title={cur.tax_invoice === '발행' ? `계산서 ${v.dir === '수금' ? '발행' : '받음'}${cur.tax_invoice_date ? ` ${cur.tax_invoice_date}` : ''} · 누르면 표시를 지움` : `계산서 ${v.dir === '수금' ? '미발행' : '아직 못 받음'} · ${v.dir === '수금' ? '발행' : '받았으'}면 누르세요`}
              onClick={e => {
                e.stopPropagation()
                const on = cur.tax_invoice !== '발행'
                void run(() => api.savePayment({ id: cur.id, tax_invoice: on ? '발행' : '미발행', tax_invoice_date: on ? cur.tax_invoice_date ?? todayKey() : null }), on ? `${v.payee} ${label} 계산서 ${v.dir === '수금' ? '발행' : '받음'}으로 표시했습니다.` : '계산서 표시를 지웠습니다.')
              }}>
              {cur.tax_invoice === '발행' ? `계산서 ${v.dir === '수금' ? '발행' : '받음'}` : `계산서 ${v.dir === '수금' ? '미발행' : '미수취'}`}
            </button>
          )}
        </span>
        <label className={`vs-pay${isDone(cur) ? ' on' : ''}`} onClick={e => e.stopPropagation()} title={isDone(cur) ? '완료 표시 지우기' : `${v.dir === '수금' ? '입금' : '지급'}했으면 체크 → 처리 완료`}>
          <input type="checkbox" checked={isDone(cur)} disabled={busy} onChange={e => togglePaid(v, label, cur, e.target.checked)} aria-label={`${v.payee} ${label} ${v.dir === '수금' ? '입금' : '지급'} 완료`} />
        </label>
      </span>
    )
  const field = (label: string, node: React.ReactNode, wide = false) => (
    <label className={`vf-field${wide ? ' wide' : ''}`}>
      <span>{label}</span>
      {node}
    </label>
  )
  return (
    <div className="vendor-list">
      <datalist id="vs-cat">
        {categories.map(c => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <datalist id="vs-payee">
        {payees.map(c => (
          <option key={c} value={c} />
        ))}
      </datalist>
      {/* 숫자가 겹치지 않게 (대표 지시 2026-11-27 '숫자가 겹치는거 절대 금지 · 가로 세로 선') — 단계 칸은 120px 아래로 줄이지 않고, 넘치면 가로로 밀어 봄 */}
      {monthly && (
        <div className="vs-year">
          <button type="button" className="icon-btn" onClick={() => setYear(y => y - 1)} title="지난해" aria-label="지난해">‹</button>
          <b>{year}년</b>
          <button type="button" className="icon-btn" onClick={() => setYear(y => y + 1)} title="다음 해" aria-label="다음 해">›</button>
          <span className="t-cap">경영업무는 매달 정기 입출금이라 월별 칸으로 봅니다 · 빈 달은 '지난달과 같게'로 채웁니다</span>
        </div>
      )}
      <input ref={bbPick} type="file" hidden accept=".pdf,image/*,.heic,.heif" onChange={e => (void uploadBankbook(bbFor.current, e.target.files?.[0]), (e.target.value = ''))} />
      <input ref={estPick} type="file" hidden accept=".pdf,image/*,.heic,.heif,.doc,.docx,.hwp,.hwpx,.xls,.xlsx,.xlsm,.xlsb,.ods,.csv,.tsv,.txt,.zip" onChange={e => (void uploadVendorEstimate(estFor.current, e.target.files?.[0]), (e.target.value = ''))} />
      <div className="vendor-scroll" ref={scrollRef}>
      <table className="vendor-sum" style={{ minWidth: 64 + 300 + 210 + 160 + stages.length * 160 + 28 }}>
        <colgroup>
          <col style={{ width: 64 }} />
          <col style={{ width: 300 }} />
          {/* 계약 · 잔금이 한 줄에 다 보이는 폭 (2026-12-03 대표 지시 '글자 가독가능하게') */}
          <col style={{ width: 210 }} />
          <col style={{ width: 160 }} />
          {stages.map(s => (
            <col key={s.key} style={{ width: 160 }} />
          ))}
          <col style={{ width: 28 }} />
        </colgroup>
        <thead>
          <tr>
            <th>구분</th>
            <th>업체 · 항목</th>
            <th className="num">계약금</th>
            <th>진행</th>
            {stages.map(s => (
              <th key={s.key} className="num">
                {s.short ?? s.label}
              </th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {vendors.map(v => {
            const rate = v.contract ? Math.round((v.paid / v.contract) * 100) : null
            const open = openKey === v.key
            const rowKey = `${v.key}:${v.items.map(p => p.updated_at).join()}:${v.line?.updated_at ?? ''}`
            const est = v.dir === '수금' ? clientEstimates(docs, vendors.filter(x => x.dir !== '수금').map(x => x.payee)) : vendorEstimates(docs, v.payee)
            return (
              <Fragment key={rowKey}>
                <tr className={`vs-row${open ? ' open' : ''}`} onClick={() => setOpenKey(open ? null : v.key)}>
                  <td>
                    <span className={`vs-dir ${v.dir === '수금' ? 'in' : 'out'}`}>{v.dir === '수금' ? '매출' : '매입'}</span>
                  </td>
                  <td className="vs-who">
                    <span className="vs-name-row">
                      <button type="button" className="vs-name-link" onClick={e => (e.stopPropagation(), showPanel(), openVendor({ name: v.payee, clientId: v.items.find(live)?.client_id ?? null }))} title={`${v.payee} 상세 (오른쪽 칸)`}>
                        {v.payee}
                      </button>
                      {/* 계좌번호 바로 보기 · 누르면 복사 (대표 지시 2026-11-06 "계좌번호도 외부에 노출" → 업체 이름 같은 줄 오른쪽) */}
                      {v.account && (
                        <button
                          type="button"
                          className="vs-acc"
                          title={`${[v.bank, v.account, v.holder ? `예금주 ${v.holder}` : null].filter(Boolean).join(' · ')} — 누르면 계좌번호 복사`}
                          onClick={e => {
                            e.stopPropagation()
                            void navigator.clipboard?.writeText(v.account!.replace(/[^\d-]/g, '')).then(
                              () => toast(`${v.payee} 계좌번호를 복사했습니다.`),
                              () => toast(v.account!),
                            )
                          }}
                        >
                          {/* 예금주는 업체 이름과 다를 때만 (같으면 마우스를 올리면 보임) */}
                          {[v.bank, v.account, v.holder && !norm(v.holder).includes(norm(v.payee)) && !norm(v.payee).includes(norm(v.holder)) ? `(${v.holder})` : null].filter(Boolean).join(' ')}
                          <Copy size={11} />
                        </button>
                      )}
                      {bankbooks[payeeKey(v.payee)] && (
                        <button type="button" className="vs-est" title={`통장사본 열기 — ${docLabel(bankbooks[payeeKey(v.payee)].name ?? '통장사본')}`} onClick={e => (e.stopPropagation(), openLink(bankbooks[payeeKey(v.payee)].url))}>
                          <FileText size={11} /> 통장
                        </button>
                      )}
                      {est[0] && (
                        <button type="button" className="vs-est" title={`견적서 열기 — ${docLabel(est[0].name)}${est.length > 1 ? ` (외 ${est.length - 1}개는 줄을 펼치면 보임)` : ''}`} onClick={e => (e.stopPropagation(), openLink(est[0].url))}>
                          <FileText size={11} /> 견적{est.length > 1 ? ` ${est.length}` : ''}
                        </button>
                      )}
                    </span>
                    <span className="t-cap">
                      {rate != null && rate >= 100 && <b className="vs-alldone">완료</b>}
                      {[v.category, v.title !== v.payee ? v.title : null, v.contractType].filter(Boolean).join(' · ')}
                    </span>
                  </td>
                  <td className="num">{v.contract ? (
                    <div className="vs-contract">
                      <span>계약 <b className="vs-money">{manwon(v.contract)}</b></span>
                      <span className={`vs-remain${v.contract - v.paid > 0 ? '' : ' zero'}`}>잔금 <b className="vs-money">{manwon(Math.max(0, v.contract - v.paid)) || '0'}</b></span>
                    </div>
                  ) : <span className="vs-empty">–</span>}</td>
                  <td>
                    <span className="vs-prog" title={rate != null ? `${rate}% ${v.dir === '수금' ? '수금' : '지급'}` : ''}>
                      <i style={{ width: `${Math.min(100, rate ?? 0)}%` }} />
                    </span>
                    <span className="t-cap mono">{rate != null ? `${rate}%` : v.paid ? manwon(v.paid) : '–'}</span>
                  </td>
                  {stages.map(s => {
                    const cur = pick(v, s.key)
                    const st = !cur ? '' : isDone(cur) ? ' st-done' : isToday(cur) ? ' st-today' : isLate(cur) ? ' st-late' : ' st-plan'
                    return (
                      <td key={s.key} className={`num${st}`}>
                        {stageSum(v, s.label, cur)}
                      </td>
                    )
                  })}
                  <td className="vs-caret">{open ? '▴' : '▾'}</td>
                </tr>
                {open && (
                  <tr className="vs-edit">
                    <td colSpan={5 + stages.length}>
                      <div className="vf">
                        <div className="vf-grid">
                          {field(
                            '구분',
                            <select className="input" defaultValue={v.dir} onChange={e => saveVendor(v, { direction: e.target.value as Payment['direction'], category: categoryForDirection(e.target.value, v.category) })} disabled={!v.items.length}>
                              <option value="지급">매입</option>
                              <option value="수금">매출</option>
                            </select>,
                          )}
                          {field('공사구분', <input className="input" list="vs-cat" defaultValue={v.category ?? ''} onBlur={e => e.target.value.trim() !== (v.category ?? '') && saveVendor(v, { category: e.target.value.trim() || null })} onKeyDown={blurOnEnter} />)}
                          {field('업체명', <input className="input" list="vs-payee" defaultValue={v.payee} onBlur={e => e.target.value.trim() && e.target.value.trim() !== v.payee && saveVendor(v, { payee: e.target.value.trim() })} onKeyDown={blurOnEnter} />)}
                          {field('항목', <input className="input" defaultValue={v.title} onBlur={e => e.target.value.trim() && e.target.value.trim() !== v.title && saveVendor(v, { title: e.target.value.trim() })} onKeyDown={blurOnEnter} />, true)}
                          {field(
                            '계약형태',
                            <select className="input" defaultValue={v.contractType ?? ''} onChange={e => saveVendor(v, { contract_type: (e.target.value || null) as Payment['contract_type'] })} disabled={!v.items.length}>
                              <option value="">선택</option>
                              {CONTRACT_TYPES.map(t => (
                                <option key={t}>{t}</option>
                              ))}
                            </select>,
                          )}
                          {field('계약금', <input className="input num" inputMode="numeric" defaultValue={money(v.contract)} onBlur={e => { const n = parseMoney(e.target.value) || null; if (n !== v.contract) saveContract(v, { contract_amount: n }) }} onKeyDown={blurOnEnter} />)}
                          {field('은행', <input className="input" defaultValue={v.bank ?? ''} onBlur={e => e.target.value.trim() !== (v.bank ?? '') && saveVendor(v, { bank_name: e.target.value.trim() || null })} onKeyDown={blurOnEnter} />)}
                          {field('계좌번호', <input className="input mono" defaultValue={v.account ?? ''} onBlur={e => e.target.value.trim() !== (v.account ?? '') && saveVendor(v, { account_no: e.target.value.trim() || null })} onKeyDown={blurOnEnter} />)}
                          {field('예금주', <input className="input" defaultValue={v.holder ?? ''} onBlur={e => e.target.value.trim() !== (v.holder ?? '') && saveVendor(v, { account_holder: e.target.value.trim() || null })} onKeyDown={blurOnEnter} />)}
                          {field(
                            '비고',
                            <input
                              className="input"
                              defaultValue={(v.dir === '수금' ? v.items.find(live)?.memo : v.line?.memo) ?? ''}
                              onBlur={e => {
                                const t = e.target.value.trim() || null
                                if (v.dir === '수금') {
                                  const first = v.items.find(live)
                                  if (first && t !== first.memo) void run(() => api.savePayment({ id: first.id, memo: t }))
                                } else if (t !== (v.line?.memo ?? null)) saveContract(v, { memo: t })
                              }}
                              onKeyDown={blurOnEnter}
                            />,
                            true,
                          )}
                        </div>
                        {v.dir === '수금' && <TaxInfo projectId={projectId} payee={v.payee} vendorNames={vendors.filter(x => x.dir !== '수금').map(x => x.payee)} />}
                        {v.dir !== '수금' && (
                          <div
                            className="vf-est"
                            onDragOver={e => {
                              if ([...e.dataTransfer.types].includes('Files')) e.preventDefault()
                            }}
                            onDrop={e => {
                              e.preventDefault()
                              void uploadBankbook(v.payee, e.dataTransfer.files[0])
                            }}
                          >
                            <b>통장사본</b>
                            {bankbooks[payeeKey(v.payee)] ? (
                              <button type="button" className="link-btn" onClick={() => openLink(bankbooks[payeeKey(v.payee)].url)} title="열기 · 모든 프로젝트의 이 업체에 같이 쓰임">
                                <FileText size={13} /> {docLabel(bankbooks[payeeKey(v.payee)].name ?? '통장사본')}
                              </button>
                            ) : (
                              <span className="t-cap">아직 없습니다 · 한 번 올리면 모든 프로젝트의 이 업체 줄에서 '통장'으로 열립니다</span>
                            )}
                            <button type="button" className="btn btn-outline btn-sm" disabled={bbUp != null} onClick={() => ((bbFor.current = v.payee), bbPick.current?.click())}>
                              <Upload size={12} /> {bbUp?.payee === v.payee ? `올리는 중 ${Math.round(bbUp.ratio * 100)}%` : bankbooks[payeeKey(v.payee)] ? '바꾸기' : '통장사본 올리기 (끌어다 놓기)'}
                            </button>
                          </div>
                        )}
                        {v.dir !== '수금' && (
                          <div
                            className="vf-est"
                            onDragOver={e => {
                              if ([...e.dataTransfer.types].includes('Files')) e.preventDefault()
                            }}
                            onDrop={e => {
                              e.preventDefault()
                              void uploadVendorEstimate(v.payee, e.dataTransfer.files[0])
                            }}
                          >
                            <b>견적서</b>
                            {est.length === 0 && <span className="t-cap">아직 없습니다 · 올리면 업체 줄의 '견적' 버튼으로 바로 열립니다</span>}
                            {est.map(d => (
                              <button key={d.id} type="button" className="link-btn" onClick={() => openLink(d.url)} title={`열기 · ${d.created_at.slice(0, 10)}`}>
                                <FileText size={13} /> {docLabel(d.name)}
                              </button>
                            ))}
                            <button type="button" className="btn btn-outline btn-sm" disabled={estUp != null} onClick={() => ((estFor.current = v.payee), estPick.current?.click())}>
                              <Upload size={12} /> {estUp?.payee === v.payee ? `올리는 중 ${Math.round(estUp.ratio * 100)}%` : '견적서 올리기 (끌어다 놓기)'}
                            </button>
                          </div>
                        )}
                        <div className="vf-stages">
                          {stagesOf(v).map(s => {
                            const cur = pick(v, s.key)
                            const mode = cur ? modeOfCur(cur) : vatPick[`${v.key}|${s.key}`] ?? vatDefault(v)
                            return (
                              <div key={`${s.key}|${s.key.startsWith('mid') ? cur?.id ?? '' : ''}`} className={`vf-stage${cur && isDone(cur) ? ' done' : ''}`}>
                                <b>
                                  {s.label}
                                  {cur && isDone(cur) && <span className="vf-done">결제 완료</span>}
                                  {!monthly && s.key.startsWith('mid') && (cur || Number(s.key.slice(3)) > 0) && (
                                    <button type="button" className="icon-btn sm" style={{ float: 'right', width: 22, height: 22, minHeight: 22, padding: 0 }} onClick={() => dropMid(v, Number(s.key.slice(3)))} title={cur ? '이 중도금 지우기 (결제도 지워짐)' : '빈 중도금 칸 지우기'} aria-label={`${s.label} 지우기`}>
                                      <X size={12} />
                                    </button>
                                  )}
                                </b>
                                {field(
                                  '금액',
                                  <input
                                    key={`${cur?.id ?? 'new'}-${cur?.amount ?? 0}-${cur?.vat ?? 0}-${mode}`}
                                    className="input num"
                                    inputMode="numeric"
                                    defaultValue={money(cur ? vatInputValue(cur.amount, cur.vat ?? 0, mode) : 0)}
                                    onBlur={e => saveStage(v, s.label, cur, { amount: parseMoney(e.target.value), mode: cur ? undefined : mode })}
                                    onKeyDown={blurOnEnter}
                                    title={mode === '별도' ? '공급가를 넣으세요 · 부가세 10% 를 더해 합계로 저장합니다' : mode === '포함' ? "주고받는 금액을 넣으세요 · 공급가 = 금액 ÷ 1.1 로 나눠 저장합니다" : '주고받는 금액을 넣으세요 · 부가세 없이 저장합니다'}
                                  />,
                                )}
                                <select
                                  className="input vs-vat-mode"
                                  value={mode}
                                  aria-label={`${s.label} 부가세`}
                                  onChange={e => {
                                    const to = e.target.value as VatMode
                                    if (cur) saveStage(v, s.label, cur, { mode: to })
                                    else setVatPick(m => ({ ...m, [`${v.key}|${s.key}`]: to }))
                                  }}
                                >
                                  {VAT_MODES.map(o => (
                                    <option key={o.mode} value={o.mode}>
                                      {o.label}
                                    </option>
                                  ))}
                                </select>
                                {/* 모든 매입 · 매출 단계에 부가세 항목 (2026-12-03 대표 지시 '모든 매입매출에는 부가세항목을 넣어')
                                    공급가 · 부가세 · 합계를 늘 보여 주고, 부가세는 계산서 금액과 다르면 직접 고칠 수 있음 (합계는 그대로 · 공급가가 바뀜) */}
                                <div className="vf-vat">
                                  <label className="vf-field">
                                    <span>공급가</span>
                                    <input className="input num" value={cur ? money(supplyOf(cur)) : ''} readOnly tabIndex={-1} placeholder="–" aria-label={`${s.label} 공급가`} />
                                  </label>
                                  <label className="vf-field">
                                    <span>부가세</span>
                                    <input
                                      key={`${cur?.id ?? 'new'}-${cur?.amount ?? 0}-${cur?.vat ?? 0}`}
                                      className="input num"
                                      inputMode="numeric"
                                      defaultValue={cur ? money(cur.vat ?? 0) || '0' : ''}
                                      disabled={!cur}
                                      placeholder="–"
                                      aria-label={`${s.label} 부가세`}
                                      title={cur ? '자동 계산 · 계산서의 부가세와 다르면 직접 고치세요 (합계는 그대로)' : '금액을 먼저 넣어 주세요'}
                                      onBlur={e => {
                                        if (!cur) return
                                        const n = parseMoney(e.target.value)
                                        if (n === (cur.vat ?? 0)) return
                                        if (n < 0 || n >= cur.amount) {
                                          toast('부가세는 0 이상이고 합계보다 작아야 합니다.')
                                          e.target.value = money(cur.vat ?? 0) || '0'
                                          return
                                        }
                                        void run(() => api.savePayment({ id: cur.id, vat: n }), `${v.payee} ${s.label} 부가세를 고쳤습니다.`)
                                      }}
                                      onKeyDown={blurOnEnter}
                                    />
                                  </label>
                                  <label className="vf-field">
                                    <span>합계</span>
                                    <input className="input num" value={cur ? money(cur.amount) : ''} readOnly tabIndex={-1} placeholder="–" aria-label={`${s.label} 합계`} style={{ fontWeight: 700 }} />
                                  </label>
                                </div>
                                {monthly && !cur && v.months[shiftMonth(s.key, -1)] && (
                                  <button type="button" className="link-btn t-cap vs-copy-prev" onClick={() => copyPrev(v, s.key)} disabled={busy}>
                                    지난달과 같게 {money(v.months[shiftMonth(s.key, -1)].amount)}원
                                  </button>
                                )}
                                {field('입금 예정일', <input className="input" type="date" defaultValue={cur?.due_date ?? ''} disabled={!cur} onChange={e => cur && saveStage(v, s.label, cur, { due_date: e.target.value || null })} title={cur ? '입금(지급) 예정일 · 날짜를 고르면 바로 저장' : '금액을 먼저 넣어 주세요'} aria-label={`${s.label} 입금 예정일`} />)}
                                {field('결제일', <input className="input" type="date" defaultValue={cur?.paid_date ?? ''} disabled={!cur} onChange={e => cur && saveStage(v, s.label, cur, { paid_date: e.target.value || null })} title={cur ? '넣으면 결제 완료' : '금액을 먼저 넣어 주세요'} />)}
                                <label className={`vs-inv${cur ? '' : ' off'}`}>
                                  <input type="checkbox" defaultChecked={cur?.tax_invoice === '발행'} disabled={!cur} onChange={e => cur && void run(() => api.savePayment({ id: cur.id, tax_invoice: e.target.checked ? '발행' : '미발행', tax_invoice_date: e.target.checked ? cur.tax_invoice_date ?? todayKey() : null }), e.target.checked ? `${v.payee} ${s.label} 계산서 ${v.dir === '수금' ? '발행' : '받음'}으로 표시했습니다.` : '계산서 표시를 지웠습니다.')} />
                                  계산서 {v.dir === '수금' ? '발행' : '받음'}
                                </label>
                                {field('메모', <textarea className="input" rows={2} defaultValue={cur?.memo ?? ''} disabled={!cur} placeholder={cur ? '메모' : '금액을 넣으면 적을 수 있습니다'} style={{ resize: 'vertical', minHeight: 44, fontFamily: 'inherit' }} onBlur={e => { const m = e.target.value.trim() || null; if (cur && m !== (cur.memo ?? null)) void run(() => api.savePayment({ id: cur.id, memo: m })) }} />)}
                              </div>
                            )
                          })}
                          {!monthly && (
                            <button type="button" className="vf-addmid" onClick={() => setExtraMid(m => ({ ...m, [v.key]: (m[v.key] ?? 0) + 1 }))}>
                              <Plus size={12} /> 중도금
                            </button>
                          )}
                        </div>
                        <div className="vf-foot">
                          <span className="t-cap">자동 저장</span>
                          {v.items.length > 0 && (
                            <button type="button" className="link-btn t-cap" onClick={() => onOpen(v.items.find(live) ?? v.items[0])}>
                              대지급 · 예상 비용 · 삭제 ›
                            </button>
                          )}
                          <Button kind="outline" size="sm" onClick={() => setOpenKey(null)}>
                            접기
                          </Button>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
          {vendors.length === 0 && (
            <tr>
              <td colSpan={5 + stages.length} className="vs-none">
                아직 업체가 없습니다. 아래 「+ 업체 추가」로 넣어 주세요.
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          {/* 합계 줄 (대표 지시 2026-11-06 "여기에 합계 금액"): 매입 · 매출 따로, 단계 칸마다 합계와 완료 · 남은 금액 */}
          {(['지급', '수금'] as const).map(dir => {
            const vs = vendors.filter(v => v.dir === dir)
            if (!vs.length) return null
            const stageTotal = (k: string) => {
              const list = vs.map(v => pick(v, k)).filter((p): p is Payment => !!p)
              return { all: list.reduce((n, p) => n + p.amount, 0), done: list.filter(isDone).reduce((n, p) => n + p.amount, 0) }
            }
            const totals = stages.map(st => stageTotal(st.key))
            const all = totals.reduce((n, t) => n + t.all, 0)
            const done = totals.reduce((n, t) => n + t.done, 0)
            const contract = vs.reduce((n, v) => n + (v.contract ?? 0), 0)
            return (
              <tr key={dir} className="vs-total">
                <td colSpan={2}>
                  <b>{dir === '지급' ? '매입 합계' : '매출 합계'}</b>
                  <span className="t-cap"> {vs.length}곳 · 총 {manwon(all) || '0'}</span>
                </td>
                <td className="num mono">{contract ? (
                  <div className="vs-split vs-split-l">
                    <span>계약 <b className="vs-money">{manwon(contract)}</b></span>
                    <span className="t-cap">잔금 <b className="vs-money">{manwon(Math.max(0, contract - vs.reduce((n, v) => n + (v.contract ? Math.min(v.paid, v.contract) : 0), 0))) || '0'}</b></span>
                  </div>
                ) : '–'}</td>
                {/* 지급(완료) · 미결제 따로 (대표 지시 2026-11-06 "미결제는 지급과 별도로 구분") */}
                <td className="t-cap mono"><div className="vs-split vs-split-l">
                  <span className="vs-done">{dir === '지급' ? '지급' : '수금'}{' '}<b className="vs-money">{manwon(done) || '0'}</b></span>
                  {all - done > 0 ? <span className="vs-total-left">{dir === '지급' ? '미결제' : '미수'}{' '}<b className="vs-money">{manwon(all - done)}</b></span> : null}
                </div></td>
                {totals.map((t, i) => (
                  <td key={stages[i].key} className="num">
                    {t.all ? (
                      <span className="vs-amt vs-split">
                        <b className="vs-money">{manwon(t.all)}</b>
                        {t.done ? <em className="vs-done">{dir === '지급' ? '지급' : '수금'}{' '}<b className="vs-money">{manwon(t.done)}</b></em> : null}
                        {t.all > t.done ? <em className="vs-total-left">{dir === '지급' ? '미결제' : '미수'}{' '}<b className="vs-money">{manwon(t.all - t.done)}</b></em> : null}
                      </span>
                    ) : (
                      <span className="vs-empty">–</span>
                    )}
                  </td>
                ))}
                <td />
              </tr>
            )
          })}
        </tfoot>
      </table>
      </div>
      <HScrollSlider target={scrollRef} />
      {adding ? (
        <div className="vf vf-new">
          <div className="vf-grid">
            {field(
              '구분',
              <select className="input" value={d.dir} onChange={e => setD({ ...d, dir: e.target.value as Payment['direction'], category: categoryForDirection(e.target.value, d.category) ?? '' })}>
                <option value="지급">매입</option>
                <option value="수금">매출</option>
              </select>,
            )}
            {field('공사구분', <input className="input" list="vs-cat" value={d.category} onChange={e => setD({ ...d, category: e.target.value })} onKeyDown={enter} />)}
            {field('업체명', <input className="input" list="vs-payee" value={d.payee} onChange={e => { setD({ ...d, payee: e.target.value }); if (payees.includes(e.target.value)) remember(e.target.value) }} onBlur={e => remember(e.target.value)} onKeyDown={enter} autoFocus />)}
            {field('항목', <input className="input" value={d.title} onChange={e => setD({ ...d, title: e.target.value })} onKeyDown={enter} />, true)}
            {field(
              '계약형태',
              <select className="input" value={d.contractType} onChange={e => setD({ ...d, contractType: e.target.value })}>
                <option value="">선택</option>
                {CONTRACT_TYPES.map(t => (
                  <option key={t}>{t}</option>
                ))}
              </select>,
            )}
            {field('계약금', <input className="input num" inputMode="numeric" value={d.contract ? parseMoney(d.contract).toLocaleString('ko-KR') : ''} onChange={e => setD({ ...d, contract: e.target.value })} onKeyDown={enter} disabled={d.dir === '수금'} />)}
            {field(monthly ? '이번 달 금액' : '선금', <input className="input num" inputMode="numeric" value={d.pre ? parseMoney(d.pre).toLocaleString('ko-KR') : ''} onChange={e => setD({ ...d, pre: e.target.value })} onKeyDown={enter} />)}
            {field('은행', <input className="input" value={d.bank} onChange={e => setD({ ...d, bank: e.target.value })} onKeyDown={enter} />)}
            {field('계좌번호', <input className="input mono" value={d.account} onChange={e => setD({ ...d, account: e.target.value })} onKeyDown={enter} />)}
            {field('예금주', <input className="input" value={d.holder} onChange={e => setD({ ...d, holder: e.target.value })} onKeyDown={enter} />)}
            {field('비고', <input className="input" value={d.memo} onChange={e => setD({ ...d, memo: e.target.value })} onKeyDown={enter} />, true)}
          </div>
          <div className="vf-foot">
            <span className="t-cap">업체명과 계약금 · 선금 · 비고 중 하나만 있으면 추가됩니다. 예전에 쓴 업체명이면 계좌가 채워집니다.</span>
            <Button kind="ghost" size="sm" onClick={() => setAdding(false)}>
              취소
            </Button>
            <Button size="sm" disabled={busy || !d.payee.trim() || (!parseMoney(d.pre) && !parseMoney(d.contract) && !d.memo.trim())} onClick={() => void add().then(() => setAdding(false))}>
              추가
            </Button>
          </div>
        </div>
      ) : (
        <button type="button" className="vs-add" onClick={() => setAdding(true)}>
          <Plus size={13} /> 업체 추가
        </button>
      )}
    </div>
  )
}

/** 가로로 넓은 표 아래 붙는 슬라이드 (2026-12-01 대표 '슬라이드를 넣어줘' — 맥은 스크롤 막대가 숨어 있어 오른쪽 칸이 안 보였음) */
function HScrollSlider({ target }: { target: React.RefObject<HTMLDivElement | null> }) {
  const [st, setSt] = useState({ x: 0, max: 0, view: 0 })
  useEffect(() => {
    const el = target.current
    if (!el) return
    const read = () => setSt({ x: el.scrollLeft, max: Math.max(0, el.scrollWidth - el.clientWidth), view: el.clientWidth })
    read()
    el.addEventListener('scroll', read, { passive: true })
    const ro = new ResizeObserver(read)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => { el.removeEventListener('scroll', read); ro.disconnect() }
  }, [target])
  if (st.max < 4) return null
  const go = (x: number) => target.current?.scrollTo({ left: Math.max(0, Math.min(st.max, x)), behavior: 'smooth' })
  return (
    <div style={{ position: 'sticky', bottom: 0, zIndex: 3, display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px', background: 'var(--nm-face)', borderTop: '1px solid var(--fx-stroke)' }}>
      <button type="button" className="icon-btn sm" onClick={() => go(st.x - st.view * 0.8)} disabled={st.x <= 0} title="왼쪽으로" aria-label="표 왼쪽으로"><ChevronLeft size={14} /></button>
      <input type="range" min={0} max={st.max} value={st.x} onChange={e => { const v = Number(e.target.value); if (target.current) target.current.scrollLeft = v }} aria-label="표 가로 위치" style={{ flex: 1, accentColor: 'var(--ink-strong)' }} />
      <button type="button" className="icon-btn sm" onClick={() => go(st.x + st.view * 0.8)} disabled={st.x >= st.max - 1} title="오른쪽으로" aria-label="표 오른쪽으로"><ChevronRight size={14} /></button>
    </div>
  )
}
