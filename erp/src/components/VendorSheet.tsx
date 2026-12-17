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
import { inclFromSupply, supplyFromIncl, vendorContract } from '../lib/vendorContract'
import { balanceAutoOk, balanceBasis, basisOf, pctAmount, pctOf, typedFor } from '../lib/stagePercent'
import { loadVendorSort, nextSort, saveVendorSort, softBreaks, sortVendors, type VendorSort } from '../lib/vendorSort'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Copy, FileText, Plus, Upload, X } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import type { ProjectDoc } from '../lib/api'
import { saveOrderList } from '../lib/orderListFile'
import { uploadLarge } from '../lib/gdrive'
import { clientEstimates, docLabel, vendorDocName, vendorEstimates } from '../lib/vendorDocs'
import { manwon, todayKey } from '../lib/date'
import { commaInput } from '../lib/moneyInput'
import { BASE_LISTS, NET_LIST, lineDate, lineDraft, listForStore, netStoreName, sameLine, splitLists, type ListDef, type ListGroup } from '../lib/vendorList'
import { RECEIPT_ACCEPT, parseReceipt, receiptLines } from '../lib/receiptRead'
import { PURCHASE_LIST_ACCEPT, PURCHASE_LIST_FILE, purchaseLinesFromFile, purchaseStore } from '../lib/purchaseList'
import { VendorListPanel } from './VendorListPanel'
import { SALES_CATEGORY, categoryForDirection, isDone, withSalesCategory } from '../lib/finance'
import { payeeKey, payeeMemory } from '../lib/payeeMemory'
import { CONTRACT_TYPES, type BudgetLine, type Payment, type ProjectFinance } from '../lib/types'
import { Button } from './ui'
import { openVendor } from './RightSchedule'
import { openLink, showPanel } from './WebSearch'
import { TaxInfo } from './TaxInfo'

type Patch = Partial<Payment>
const money = (n: number | null | undefined) => (n ? n.toLocaleString('ko-KR') : '')
/** 인터넷 구매 묶음의 구매처별 건수 — '쿠팡 2 · 네이버 1' (많은 순 · 세 곳까지) */
function storeMix(g: ListGroup): string {
  const n = new Map<string, number>()
  for (const p of g.lines) { const k = netStoreName(p.payee) ?? (p.payee ?? '').trim() ?? '기타'; n.set(k || '기타', (n.get(k || '기타') ?? 0) + 1) }
  const top = [...n.entries()].sort((a, b) => b[1] - a[1])
  return top.slice(0, 3).map(([k, c]) => `${k} ${c}`).join(' · ') + (top.length > 3 ? ` 외 ${top.length - 3}곳` : '')
}
const parseMoney = (s: string) => Number(s.replace(/[^\d]/g, '')) || 0
/** 끌어다 놓아 읽을 수 있는 파일: 영수증(사진 · PDF) · 구매 리스트(엑셀 · CSV) */
const dropReadable = (f: File) => PURCHASE_LIST_FILE.test(f.name) || /\.(pdf|jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i.test(f.name) || f.type.startsWith('image/') || f.type === 'application/pdf'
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
  // 업체 견적서 (2026-12-03 대표 지시 '업체 견적 바로 볼 수 있도록 만들어'): 업체 줄의 '견적' 버튼으로 바로 열기 · 펼친 칸에서 올리기
  const [docTick, setDocTick] = useState(0)
  const { data: docs } = useAsync(() => api.listProjectDocs(projectId).catch(() => [] as ProjectDoc[]), [projectId, version, docTick], [] as ProjectDoc[])
  const estPick = useRef<HTMLInputElement>(null)
  const estFor = useRef<string | null>(null)
  const [estUp, setEstUp] = useState<{ payee: string; ratio: number } | null>(null)
  /** 발주처(매출) 줄에서 올리는 견적서 = 우리가 낸 견적서 (업체 이름표 없이 · 견적 금액으로 발주 리스트에) */
  const clientRow = useRef(false)
  const uploadVendorEstimate = async (payee: string | null, file: File | undefined) => {
    if (!payee || !file || estUp) return
    const ours = clientRow.current
    clientRow.current = false
    try {
      setEstUp({ payee, ratio: 0 })
      const mime = file.type || 'application/octet-stream'
      const s = await api.inboxUploadStart(projectId, { name: file.name, mime, size: file.size })
      const g = await uploadLarge('', file, s.folder_id, async () => s.url, r => setEstUp({ payee, ratio: r }))
      if (!g.id) throw new Error('올린 뒤 파일 정보를 받지 못했습니다.')
      await api.inboxUploadDone(projectId, { file_id: g.id, folder_id: s.folder_id, kind: s.kind, name: file.name })
      const docId = await api.addProjectDoc({ project_id: projectId, kind: '견적서', name: ours ? file.name : vendorDocName(payee, file.name), url: g.webViewLink ?? `https://drive.google.com/file/d/${g.id}/view` })
      // 업체 견적서의 품목 줄 = 실행 원가 · 발주처는 그 업체 → 현장 발주 리스트에 넣음 (2026-12-03) · 우리 견적서는 견적 금액으로
      const note = await saveOrderList(api, projectId, docId, file, ours ? null : payee, toast)
      setDocTick(t => t + 1)
      bump()
      toast(`${payee} 견적서를 올렸습니다.${note}`)
    } catch (e) {
      toast(e instanceof Error ? e.message : '견적서를 올리지 못했습니다.')
    } finally {
      setEstUp(null)
    }
  }
  // 증빙 파일 (세금계산서 · 영수증) — 결제 한 건에 드라이브 주소(payments.proof_url) · 2026-12-13 대표 '견적서 계산서는 체크박스로 만들고
  //  아직 자료를 올리기 전이면 올리는 버튼을 달아'. 계산서 파일을 올리면 그 결제의 계산서도 체크됨.
  const proofPick = useRef<HTMLInputElement>(null)
  const proofFor = useRef<{ id: string; label: string; tax: boolean } | null>(null)
  const [proofUp, setProofUp] = useState<{ id: string; ratio: number } | null>(null)
  const uploadProof = async (target: { id: string; label: string; tax: boolean } | null, file: File | undefined) => {
    if (!target || !file || proofUp) return
    try {
      setProofUp({ id: target.id, ratio: 0 })
      const mime = file.type || 'application/octet-stream'
      const s = await api.inboxUploadStart(projectId, { name: file.name, mime, size: file.size })
      const g = await uploadLarge('', file, s.folder_id, async () => s.url, r => setProofUp({ id: target.id, ratio: r }))
      if (!g.id) throw new Error('올린 뒤 파일 정보를 받지 못했습니다.')
      await api.inboxUploadDone(projectId, { file_id: g.id, folder_id: s.folder_id, kind: s.kind, name: file.name })
      const cur = payments.find(p => p.id === target.id)
      await api.savePayment({
        id: target.id,
        proof_url: g.webViewLink ?? `https://drive.google.com/file/d/${g.id}/view`,
        proof_name: file.name,
        ...(target.tax ? { tax_invoice: '발행' as const, tax_invoice_date: cur?.tax_invoice_date ?? todayKey() } : {}),
      })
      bump()
      toast(`${target.label} 파일을 올렸습니다.${target.tax ? ' 계산서도 체크했습니다.' : ''}`)
    } catch (e) {
      toast(e instanceof Error ? e.message : '파일을 올리지 못했습니다.')
    } finally {
      setProofUp(null)
    }
  }
  // 영수증 → 자동 기입 (2026-12-13 대표 '쿠팡 및 운영비 등은 영수증 첨부하면 자동으로 기입되도록'): 사진 · PDF 를 이 브라우저에서 읽어
  //  날짜 · 금액 · 가게 · 품목을 찾고(lib/receiptRead · AI 없음), 파일은 프로젝트 드라이브(수신방)에 올린 뒤 결제 한 줄을 만듦.
  //  target 이 없으면 가게 이름으로 고름(쿠팡 → 쿠팡, 그 밖 → 운영비). 금액을 못 읽은 파일 · 이미 있는 줄은 넣지 않고 알려 줌.
  const receiptPick = useRef<HTMLInputElement>(null)
  const receiptFor = useRef<ListDef | null>(null)
  const [receiptBusy, setReceiptBusy] = useState<string | null>(null)
  // 끌어다 놓기 (2026-12-13 대표 '영수증이나 구매리스트 끌어다 놓기 할 수 있게 만들어'): 묶음 줄 · 펼친 목록에 놓으면 그 묶음에, 표의 다른 곳 · 아래 단추 줄에 놓으면 알아서 고름
  //  읽을 수 있는 것 = 영수증(사진 · PDF) + 구매 리스트(엑셀 · CSV). 업체 줄의 통장사본 · 견적서 칸은 자기 자리에서 먼저 받음(거기서 멈춤)
  const [dropAt, setDropAt] = useState<string | null>(null)
  // 업체 줄 · 업체 고치기 칸에 놓은 것은 넣지 않음(통장사본 · 견적서 칸이 따로 있어 잘못 들어가지 않게) — 안내만
  const onVendorRow = (e: React.DragEvent) => {
    const row = (e.target as Element).closest?.('tr.vs-row, tr.vs-edit')
    return !!row && !row.classList.contains('vs-list') && !row.querySelector('.vl')
  }
  const dropProps = (key: string, target: ListDef | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (![...e.dataTransfer.types].includes('Files')) return
      e.preventDefault()
      e.stopPropagation()
      const at = !target && onVendorRow(e) ? null : key
      e.dataTransfer.dropEffect = at ? 'copy' : 'none'
      if (dropAt !== at) setDropAt(at)
    },
    onDragLeave: (e: React.DragEvent) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
      setDropAt(d => (d === key ? null : d))
    },
    onDrop: (e: React.DragEvent) => {
      if (!e.dataTransfer.files.length) return
      e.preventDefault()
      e.stopPropagation()
      setDropAt(null)
      if (!target && onVendorRow(e)) return toast('업체 줄에는 통장사본 · 견적서 칸에 놓아 주세요. 영수증 · 구매 리스트는 인터넷 구매 · 노무비 · 운영비 줄이나 표 아래 빈 곳에 놓습니다.')
      const dropped = [...e.dataTransfer.files]
      const ok = dropped.filter(dropReadable)
      if (!ok.length) return toast('영수증(사진 · PDF)이나 구매 리스트(엑셀 · CSV)를 놓아 주세요.')
      if (ok.length < dropped.length) toast(`읽을 수 없는 형식 ${dropped.length - ok.length}개는 건너뜁니다.`)
      void enterReceipts(ok, target)
    },
  })
  const enterReceipts = async (files: File[], target: ListDef | null) => {
    setDropAt(null)
    if (!files.length || receiptBusy) return
    const list = files.slice(0, 20)
    const made: { key: string; date: string; amount: number; payee: string }[] = []
    const listMade: { key: string; date: string; amount: number; title: string }[] = []
    let listLines = 0
    const done: string[] = []
    const skipped: string[] = []
    try {
      for (const [i, file] of list.entries()) {
        const at = `파일 ${i + 1}/${list.length}`
        setReceiptBusy(`${at} 읽는 중 — ${file.name}`)
        try {
          if (PURCHASE_LIST_FILE.test(file.name)) {
            // 구매 리스트(엑셀 · CSV): 줄마다 결제 한 건 — 묶음을 안 골랐으면 인터넷 구매로
            const rows = await purchaseLinesFromFile(file, todayKey())
            if (!rows.length) {
              skipped.push(`${file.name}: 날짜와 금액이 있는 줄을 찾지 못했습니다`)
              continue
            }
            const g = target ?? NET_LIST
            const have = groups.find(x => x.key === g.key)?.lines ?? []
            const same = (a: string, b: string) => a.replace(/\s/g, '') === b.replace(/\s/g, '')
            const fresh = rows
              .map(r => ({ ...r, payee: g.kind === 'store' ? g.name : purchaseStore(r, file.name) ?? (g.kind === 'net' ? '기타' : g.name) }))
              .filter(r => !have.some(p => lineDate(p) === r.date && p.amount === r.amount && same(p.title, r.title)) && !listMade.some(m => m.key === g.key && m.date === r.date && m.amount === r.amount && same(m.title, r.title)))
            if (!fresh.length) {
              skipped.push(`${file.name}: ${rows.length}줄 모두 이미 들어 있습니다`)
              continue
            }
            // 원본 파일은 프로젝트 드라이브(수신방)에 남김 — 줄의 영수증 칸은 채우지 않음(영수증이 아니라 목록이므로)
            setReceiptBusy(`${at} 드라이브에 저장 중 — ${file.name}`)
            const s = await api.inboxUploadStart(projectId, { name: file.name, mime: file.type || 'application/octet-stream', size: file.size })
            const up = await uploadLarge('', file, s.folder_id, async () => s.url)
            if (up.id) await api.inboxUploadDone(projectId, { file_id: up.id, folder_id: s.folder_id, kind: s.kind, name: file.name })
            let put = 0
            for (let k = 0; k < fresh.length; k += 5) {
              setReceiptBusy(`${at} 줄 넣는 중 ${Math.min(k + 5, fresh.length)}/${fresh.length} — ${file.name}`)
              const got = await Promise.allSettled(fresh.slice(k, k + 5).map(r =>
                api.savePayment({ ...lineDraft(g, { date: r.date, payee: r.payee, title: r.title, amount: r.amount, paid: g.category === '노무비' ? undefined : true }, projectId), memo: `구매 리스트 자동 기입 · ${file.name}` }),
              ))
              got.forEach((x, j) => x.status === 'fulfilled' && (put++, listMade.push({ key: g.key, date: fresh[k + j].date, amount: fresh[k + j].amount, title: fresh[k + j].title })))
            }
            listLines += put
            if (put < fresh.length) skipped.push(`${file.name}: ${fresh.length - put}줄은 저장하지 못했습니다`)
            if (rows.length > fresh.length) skipped.push(`${file.name}: 이미 있는 ${rows.length - fresh.length}줄은 건너뜀`)
            if (put) {
              setExtraLists(x => (x.some(e => e.key === g.key) ? x : [...x, g]))
              setOpenKey(`list:${g.key}`)
            }
            continue
          }
          const r = parseReceipt(await receiptLines(file, m => setReceiptBusy(`${at} ${m}`)), todayKey())
          if (!r) {
            skipped.push(`${file.name}: 금액을 읽지 못했습니다`)
            continue
          }
          const g = target ?? listForStore(r.store)
          const date = r.date ?? todayKey()
          const payee = g.kind === 'store' ? g.name : g.kind === 'net' ? netStoreName(r.store) ?? r.store ?? '기타' : r.store ?? g.name
          const who = g.kind === 'store' ? null : payee
          const have = groups.find(x => x.key === g.key)?.lines ?? []
          if (sameLine(have, { date, amount: r.total, payee: who }) || made.some(m => m.key === g.key && m.date === date && m.amount === r.total && (!who || m.payee === payee))) {
            skipped.push(`${file.name}: 같은 날 · 같은 금액 줄이 이미 있습니다`)
            continue
          }
          setReceiptBusy(`${at} 드라이브에 저장 중 — ${file.name}`)
          const s = await api.inboxUploadStart(projectId, { name: file.name, mime: file.type || 'application/octet-stream', size: file.size })
          const up = await uploadLarge('', file, s.folder_id, async () => s.url)
          if (!up.id) throw new Error('올린 뒤 파일 정보를 받지 못했습니다.')
          await api.inboxUploadDone(projectId, { file_id: up.id, folder_id: s.folder_id, kind: s.kind, name: file.name })
          await api.savePayment({
            ...lineDraft(g, { date, payee, title: r.title, amount: r.total, vat: r.vat, paid: true }, projectId),
            proof_url: up.webViewLink ?? `https://drive.google.com/file/d/${up.id}/view`,
            proof_name: file.name,
            memo: `영수증 자동 기입${r.sure && r.date ? '' : ` · 확인 필요(${[r.date ? '' : '날짜', r.sure ? '' : '금액'].filter(Boolean).join(' · ')})`}`,
          })
          made.push({ key: g.key, date, amount: r.total, payee })
          done.push(`${payee} ${manwon(r.total)}`)
          setExtraLists(x => (x.some(e => e.key === g.key) ? x : [...x, g]))
          setOpenKey(`list:${g.key}`)
        } catch (e) {
          skipped.push(`${file.name}: ${e instanceof Error ? e.message : '읽지 못했습니다'}`)
        }
      }
      if (done.length || listLines) bump()
      toast([
        listLines ? `구매 리스트에서 ${listLines}줄을 넣었습니다.` : '',
        done.length ? `영수증 ${done.length}장을 넣었습니다 — ${done.slice(0, 3).join(', ')}${done.length > 3 ? ` 외 ${done.length - 3}건` : ''}. 글자 인식이라 금액 · 날짜를 한 번 확인해 주세요.` : '',
        skipped.length ? `확인할 것 ${skipped.length}건 — ${skipped.slice(0, 2).join(' / ')}${skipped.length > 2 ? ' …' : ''}` : '',
      ].filter(Boolean).join(' '))
    } finally {
      setReceiptBusy(null)
    }
  }
  const pickReceipts = (g: ListDef | null) => ((receiptFor.current = g), receiptPick.current?.click())
  const openList = (g: ListDef) => {
    setExtraLists(x => (x.some(e => e.key === g.key) ? x : [...x, g]))
    setOpenKey(`list:${g.key}`)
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

  // 누적 내역 (2026-12-13 대표 '쿠팡의 구매내역은 업체 하나에 리스트 누적되는 업데이트형 · 공사 부분은 자재 구매 · 노무비도 동일한 구조'):
  //  쿠팡 · 노무비 · 운영비는 선금/중도금/잔금 칸 대신 한 줄(묶음)로 보이고, 펼치면 날짜별 목록 (lib/vendorList.ts · VendorListPanel)
  const [extraLists, setExtraLists] = useState<ListDef[]>([])
  const split = useMemo(() => splitLists(payments, [NET_LIST, ...extraLists], monthly), [payments, extraLists, monthly])
  const groups = split.groups
  const vendors = useMemo<Vendor[]>(() => {
    const map = new Map<string, Payment[]>()
    for (const p of split.staged) {
      if (p.is_estimate) continue
      const name = p.payee?.trim() || (p.direction === '수금' ? '발주처' : p.title)
      const k = `${p.direction}|${norm(name)}`
      map.set(k, [...(map.get(k) ?? []), p])
    }
    const out: Vendor[] = []
    const usedLines = new Set<string>()
    // 발주처(매출)가 여러 곳이면 프로젝트 전체 계약을 줄마다 되풀이하지 않음 (lib/vendorContract.ts)
    const salesVendors = [...map.keys()].filter(k => k.startsWith('수금|')).length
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
        contract: vendorContract({ dir, salesVendors, projectContract: finance?.contract_amount, lineContract: line?.contract_amount, items: liveItems }),
        paid: liveItems.filter(isDone).reduce((n, p) => n + (dir === '수금' ? p.amount - (p.vat ?? 0) : p.amount), 0),
      })
    }
    // 계약만 있고 아직 결제가 없는 업체
    // 결제가 누적 내역 묶음(인터넷 구매 · 노무비 · 운영비)으로 들어간 업체의 계약 줄은 따로 세우지 않음
    //  — 2026-12-13 오류 확인: 묶음으로 옮긴 뒤 '결제 없는 계약' 줄이 하나 더 생겨 잔금이 계약만큼 남아 보였음
    const inLists = new Set(split.groups.flatMap(g => g.lines.map(p => payeeKey(p.payee ?? ''))))
    for (const l of lines) {
      if (!l.payee || usedLines.has(l.id) || inLists.has(payeeKey(l.payee))) continue
      out.push({ key: `line|${l.id}`, dir: '지급', payee: l.payee, category: l.category, title: l.item ?? l.category, contractType: null, bank: null, account: null, holder: null, invoice: null, items: [], line: l, mids: [], months: {}, contract: l.contract_amount != null ? inclFromSupply(l.contract_amount) : null, paid: 0 })
    }
    // 발주처(매출) 줄은 기본으로 둠 (2026-12-02 대표 '발주처와 계약관계와 입출금에 관한 내용이 기본 값으로') — 수금 결제가 아직 없어도
    //  발주처 이름 · 매출 계약 금액 · 선금/중도금/잔금 입금 칸이 보이고, 칸에 금액을 넣으면 그때 결제 한 줄이 생김. 경영업무(월별)는 제외
    if (!monthly && !out.some(v => v.dir === '수금'))
      out.push({ key: 'default|수금', dir: '수금', payee: client?.name?.trim() || '발주처', category: SALES_CATEGORY, title: '매출', contractType: '세금계산서', bank: null, account: null, holder: null, invoice: null, items: [], line: undefined, mids: [], months: {}, contract: finance?.contract_amount ?? null, paid: 0 })
    return out.sort((a, b) => (a.dir === b.dir ? (a.category ?? '').localeCompare(b.category ?? '', 'ko') || a.payee.localeCompare(b.payee, 'ko') : a.dir === '수금' ? -1 : 1))
  }, [split, lines, finance, monthly, client?.name])

  const midCols = Math.max(1, ...vendors.map(v => v.mids.length))
  // 중도금은 마지막 차수만 보이고 나머지는 접어 둠 (2026-12-11 대표 '선금과 잔금만 고정하고 중도금은 최종만 노출하고 접어놔')
  const [midsOpen, setMidsOpen] = useState(false)
  const stages: { key: string; label: string; short?: string }[] = monthly
    ? Array.from({ length: 12 }, (_, i) => ({ key: monthKey(year, i + 1), label: monthStage(monthKey(year, i + 1)), short: `${i + 1}월` }))
    : midsOpen
      ? [{ key: 'pre', label: '선금' }, ...Array.from({ length: midCols }, (_, i) => ({ key: `mid${i}`, label: `중도금 ${i + 1}차` })), { key: 'bal', label: '잔금' }]
      : [{ key: 'pre', label: '선금' }, { key: 'midLast', label: '중도금' }, { key: 'bal', label: '잔금' }]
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
  const pick = (v: Vendor, k: string) => (monthly ? v.months[k] : k === 'pre' ? v.pre : k === 'bal' ? v.bal : k === 'midLast' ? v.mids[v.mids.length - 1] : v.mids[Number(k.slice(3))])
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

  const categories = useMemo(() => withSalesCategory([...new Set([...all.map(p => p.category), ...lines.map(l => l.category), ...BASE_LISTS.map(b => b.category)].filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, 'ko'))), [all, lines])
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
      const toSupply = (n: number) => (v.dir === '수금' ? n : supplyFromIncl(n))
      const patch = { ...patchIncl, ...(patchIncl.contract_amount !== undefined ? { contract_amount: patchIncl.contract_amount == null ? null : toSupply(patchIncl.contract_amount) } : {}) }
      if (v.dir === '수금' && patch.contract_amount !== undefined) {
        await api.saveFinance({ project_id: projectId, contract_amount: patch.contract_amount, budget_cost: finance?.budget_cost ?? null, target_margin: finance?.target_margin ?? null, memo: finance?.memo ?? null })
      } else if (v.line) await api.saveBudgetLine({ id: v.line.id, ...patch })
      else await api.saveBudgetLine({ project_id: projectId, category: v.category || '미분류', payee: v.payee, item: v.title, budget_amount: 0, sort_order: lines.length + 1, contract_amount: patch.contract_amount ?? null, memo: patch.memo ?? null })
      // 계약을 고치면 잔금도 다시 (계약 칸에 보이는 숫자 기준)
      if (patchIncl.contract_amount !== undefined && (v.pre || v.mids.length || v.bal)) await balanceSync(v, { contract: patchIncl.contract_amount })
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
      const stageMoney = patch.amount !== undefined || patch.mode !== undefined
      void run(async () => {
        await api.savePayment({ id: cur.id, ...p })
        if (stageMoney && cur.id !== v.bal?.id) await balanceSync(v, { curId: cur.id, basis: p.status === '취소' ? 0 : basisOf(v.dir, { amount: p.amount ?? cur.amount, vat: p.vat ?? cur.vat }) })
      })
      return
    }
    if (!patch.amount) return
    const mode = patch.mode ?? vatDefault(v)
    const split = vatFromInput(patch.amount, mode)
    void run(
      async () => {
        const saved = await api.savePayment(newStagePayment(v, label, split))
        if (saved?.id) rememberMode(saved.id, mode)
        if (label !== '잔금') await balanceSync(v, { basis: basisOf(v.dir, split) })
      },
      `${v.payee} ${label}을(를) 넣었습니다.`,
    )
  }
  /** 새 단계 결제 한 줄 (업체 정보는 그 업체의 기존 결제에서) */
  const newStagePayment = (v: Vendor, label: string, split: { amount: number; vat: number }): Patch => {
    const base = v.items.find(live) ?? v.items[0]
    return {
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
    }
  }
  /** 계약이 실제로 정해진 업체인지 — 결제 합계로 계약을 대신하는 업체는 잔금 자동 계산을 하지 않음 */
  const salesCount = vendors.filter(x => x.dir === '수금').length
  const contractFixed = (v: Vendor) => (v.dir === '수금' ? salesCount <= 1 && !!finance?.contract_amount : v.line?.contract_amount != null)
  /** 잔금 자동 계산 (2026-12-17 대표 '자동으로 잔금이 계산되는 방식으로'): 잔금 = 계약 − 선금 − 중도금.
   *  선금 · 중도금 · 계약을 고친 사람이 누를 때만 돎(화면을 여는 것만으로는 결제를 바꾸지 않음) · 결제 끝난 잔금은 그대로 */
  const balanceSync = async (v: Vendor, o: { contract?: number | null; curId?: string; basis?: number }) => {
    if (monthly) return
    const contract = o.contract !== undefined ? o.contract : v.contract
    const bal = v.bal
    const fixed = o.contract !== undefined ? (v.dir === '수금' ? salesCount <= 1 : true) : contractFixed(v)
    if (!balanceAutoOk({ contractFixed: fixed, contract, balDone: !!bal && isDone(bal) }) || !contract) return
    const others = [v.pre, ...v.mids].filter((p): p is Payment => !!p).map(p => (p.id === o.curId ? (o.basis ?? 0) : basisOf(v.dir, p)))
    if (o.basis !== undefined && !o.curId) others.push(o.basis)
    const want = balanceBasis(contract, others)
    if (bal ? basisOf(v.dir, bal) === want : want === 0) return
    const mode = bal ? modeOfCur(bal) : vatPick[`${v.key}|bal`] ?? vatDefault(v)
    const split = vatFromInput(typedFor(v.dir, want, mode), mode)
    if (bal && !split.amount) await api.savePayment({ id: bal.id, status: '취소', memo: [bal.memo, '잔금 자동 계산 0원'].filter(Boolean).join(' · ') })
    else if (bal) await api.savePayment({ id: bal.id, ...split })
    else {
      const saved = await api.savePayment(newStagePayment(v, '잔금', split))
      if (saved?.id) rememberMode(saved.id, mode)
    }
    toast(`${v.payee} 잔금을 계약 − 선금 − 중도금으로 다시 계산했습니다.`)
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
        const l = await api.saveBudgetLine({ project_id: projectId, category: d.category.trim() || '미분류', payee, item: d.title.trim() || null, budget_amount: 0, sort_order: lines.length + 1, contract_amount: contract ? supplyFromIncl(contract) : null, memo: d.memo.trim() || null })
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
  //   - 표는 읽기용 한 줄(화면 폭에 맞춤, 가로 스크롤 없음): 구분 · 업체 · 항목 · 계약금 · 단계별 금액(결제 ✓ · 계산서 ●) · 비고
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
  const hasTax = (cur: Payment) => cur.tax_invoice === '발행' || cur.tax_invoice === '미발행'
  /** 계산서 발행 · 받음 = 체크박스 (2026-12-13 대표 '견적서 계산서는 체크박스로') · 파일이 아직 없으면 '올리기', 있으면 '열기'
   *  — 좁은 표는 단계 칸 안(올리기는 아이콘만), 넓은 표는 '세금계산서' 열 */
  const taxBtn = (v: Vendor, label: string, cur: Payment, prefix?: string) => {
    if (!hasTax(cur)) return null
    const yes = v.dir === '수금' ? '발행' : '받음'
    const on = cur.tax_invoice === '발행'
    const name = prefix == null ? '계산서' : prefix
    const up = proofUp?.id === cur.id
    return (
      <span key={cur.id} className={`vs-chk vs-tax${on ? ' on' : isDone(cur) ? ' miss' : ''}`} onClick={e => e.stopPropagation()}>
        <label title={on ? `${label} 계산서 ${yes}${cur.tax_invoice_date ? ` ${cur.tax_invoice_date}` : ''} · 체크를 풀면 표시를 지움` : `${label} 계산서 ${v.dir === '수금' ? '아직 발행 안 함' : '아직 못 받음'} · ${v.dir === '수금' ? '발행했으면' : '받았으면'} 체크`}>
          <input type="checkbox" checked={on} disabled={busy}
            aria-label={`${v.payee} ${label} 계산서 ${yes}`}
            onChange={e => {
              const next = e.target.checked
              void run(() => api.savePayment({ id: cur.id, tax_invoice: next ? '발행' : '미발행', tax_invoice_date: next ? cur.tax_invoice_date ?? todayKey() : null }), next ? `${v.payee} ${label} 계산서 ${yes}으로 표시했습니다.` : '계산서 표시를 지웠습니다.')
            }} />
          {name ? <span>{name}</span> : null}
        </label>
        {cur.proof_url ? (
          <button type="button" className="vs-est" title={`계산서 파일 열기${cur.proof_name ? ` — ${cur.proof_name}` : ''}`} onClick={() => openLink(cur.proof_url!)}>
            {prefix == null ? <FileText size={11} /> : '열기'}
          </button>
        ) : (
          <button type="button" className="vs-up" disabled={proofUp != null} title={`${label} 계산서 파일 올리기 (PDF · 사진) — 올리면 체크됩니다`} aria-label={`${v.payee} ${label} 계산서 파일 올리기`}
            onClick={() => ((proofFor.current = { id: cur.id, label: `${v.payee} ${label} 계산서`, tax: true }), proofPick.current?.click())}>
            {up ? `${Math.round(proofUp.ratio * 100)}%` : prefix == null ? <Upload size={11} /> : '올리기'}
          </button>
        )}
      </span>
    )
  }
  /** 카드결제 = 체크박스 (2026-12-13 대표 '카드결제 항목도 만들어') — 결제 한 건마다. 카드로 낸 건은 계산서 '해당 없음', 체크를 풀면 계산서 계약은 '미발행'으로 */
  const cardBtn = (v: Vendor, label: string, cur: Payment, prefix?: string) => {
    const on = !!cur.card_paid
    const billed = !v.contractType || v.contractType === '세금계산서' || v.contractType === '계산서'
    return (
      <span key={cur.id} className={`vs-chk vs-card${on ? ' on' : ''}${prefix == null ? ' vs-tax' : ''}`} onClick={e => e.stopPropagation()}>
        <label title={on ? `${label} 카드결제 · 체크를 풀면 표시를 지움` : `${label} 카드로 ${v.dir === '수금' ? '받았으면' : '결제했으면'} 체크`}>
          <input type="checkbox" checked={on} disabled={busy} aria-label={`${v.payee} ${label} 카드결제`}
            onChange={e => {
              const next = e.target.checked
              const tax = next ? (cur.tax_invoice === '미발행' ? { tax_invoice: '해당 없음' as const } : {}) : cur.tax_invoice === '해당 없음' && billed ? { tax_invoice: '미발행' as const } : {}
              void run(() => api.savePayment({ id: cur.id, card_paid: next, ...tax }), next ? `${v.payee} ${label} 카드결제로 표시했습니다.` : '카드결제 표시를 지웠습니다.')
            }} />
          <span>{prefix == null ? '카드' : prefix}</span>
        </label>
      </span>
    )
  }
  const stageSum = (v: Vendor, label: string, cur: Payment | undefined, withTax = true) =>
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
          {withTax && taxBtn(v, label, cur)}
          {withTax && cardBtn(v, label, cur)}
        </span>
        <label className={`vs-pay${isDone(cur) ? ' on' : ''}`} onClick={e => e.stopPropagation()} title={isDone(cur) ? '완료 표시 지우기' : `${v.dir === '수금' ? '입금' : '지급'}했으면 체크 → 처리 완료`}>
          <input type="checkbox" checked={isDone(cur)} disabled={busy} onChange={e => togglePaid(v, label, cur, e.target.checked)} aria-label={`${v.payee} ${label} ${v.dir === '수금' ? '입금' : '지급'} 완료`} />
        </label>
      </span>
    )
  // ── 칸 머리로 분류 (2026-12-13 대표 '견적서와 세금계산서 열을 만들어 · 모든 항목을 열을 만들어서 분류가능하게')
  const [sort, setSort] = useState<VendorSort | null>(() => loadVendorSort())
  const sortBy = (key: string) => {
    const n = nextSort(sort, key)
    saveVendorSort(n)
    setSort(n)
  }
  const vendorNames = vendors.filter(x => x.dir !== '수금').map(x => x.payee)
  const estOf = (v: Vendor) => (v.dir === '수금' ? clientEstimates(docs, vendorNames) : vendorEstimates(docs, v.payee))
  /** 계산서가 필요한 결제 (단계 순서) */
  const taxItems = (v: Vendor) =>
    (monthly
      ? Object.keys(v.months).sort().map(k => ({ label: monthStage(k), cur: v.months[k] as Payment | undefined }))
      : [{ label: '선금', cur: v.pre }, ...v.mids.map((cur, i) => ({ label: v.mids.length > 1 ? `중도${i + 1}` : '중도', cur: cur as Payment | undefined })), { label: '잔금', cur: v.bal }]
    ).filter((x): x is { label: string; cur: Payment } => !!x.cur && live(x.cur) && hasTax(x.cur))
  const cardItems = (v: Vendor) =>
    [{ label: '선금', cur: v.pre }, ...v.mids.map((cur, i) => ({ label: v.mids.length > 1 ? `중도${i + 1}` : '중도', cur: cur as Payment | undefined })), { label: '잔금', cur: v.bal }]
      .filter((x): x is { label: string; cur: Payment } => !!x.cur && live(x.cur))
  const shown = sortVendors(
    vendors,
    v => {
      const tax = taxItems(v)
      return {
        dir: v.dir,
        payee: v.payee,
        category: v.category ?? '',
        title: v.title !== v.payee ? v.title ?? '' : '',
        ctype: v.contractType ?? '',
        bank: [v.bank, v.account].filter(Boolean).join(' '),
        est: estOf(v).length,
        taxMissing: tax.filter(x => x.cur.tax_invoice !== '발행').length,
        taxTotal: tax.length,
        cardCount: monthly ? 0 : cardItems(v).filter(x => x.cur.card_paid).length,
        contract: v.contract,
        remain: v.contract ? Math.max(0, v.contract - v.paid) : null,
        stage: Object.fromEntries(
          stages.map(st => {
            const cur = pick(v, st.key)
            return [st.key, cur ? { rank: isDone(cur) ? 3 : isLate(cur) ? 0 : isToday(cur) ? 1 : 2, date: (isDone(cur) ? cur.paid_date : cur.due_date) ?? '' } : undefined]
          }),
        ),
      }
    },
    sort,
  )
  // 칸 폭이 넉넉하면 항목마다 열 하나 (구분 · 업체 · 공사구분 · 항목 · 계약형태 · 계좌 · 견적서 · 세금계산서 · 계약금 · 단계),
  // 모자라면 예전처럼 업체 칸에 모아 둠 — 옆으로 밀지 않음
  const boxRef = useRef<HTMLDivElement>(null)
  const [boxW, setBoxW] = useState(0)
  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return
    setBoxW(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // 금액 글자 폭 어림 (숫자 8.6px · 쉼표 4.6px) — 금액이 칸보다 넓어 옆 칸과 겹치지 않게 칸 폭을 금액에 맞춤
  const moneyW = (n: number) => [...(manwon(n) || '0')].reduce((w, ch) => w + (ch === ',' ? 4.6 : 8.6), 0)
  const stageAmounts = (k: string) => {
    const by = (dir: Payment['direction']) => (k === 'midLast' ? vendors.filter(v => v.dir === dir).flatMap(v => v.mids) : vendors.filter(v => v.dir === dir).map(v => pick(v, k))).filter((p): p is Payment => !!p)
    const rows = vendors.map(v => pick(v, k)).filter((p): p is Payment => !!p).map(p => p.amount)
    return { rows, totals: (['지급', '수금'] as const).map(d => by(d).reduce((n, p) => n + p.amount, 0)).filter(Boolean) }
  }
  const stageW = (k: string) => {
    const { rows, totals } = stageAmounts(k)
    return rows.length ? Math.max(116, Math.ceil(Math.max(...rows.map(moneyW), ...totals.map(moneyW))) + 12) : 48
  }
  const contractW = Math.max(132, 36 + Math.ceil(Math.max(0, ...vendors.map(v => moneyW(v.contract ?? 0)), ...groups.map(g => moneyW(g.total) + 14))) + 12)
  const WIDE_COLS = [42, 104, 86, 74, 88, 138, 86, 120, 62, contractW] // 견적서 · 세금계산서 칸 = 체크 칸 + '올리기' 단추가 들어갈 폭 · 카드결제 칸 = 체크 칸 + 단계 이름
  const wideNeed = WIDE_COLS.reduce((a, b) => a + b, 0) + stages.reduce((a, st) => a + stageW(st.key), 0) + 18
  const wide = !monthly && boxW >= wideNeed * 0.96
  const span = (wide ? 11 : 4) + stages.length
  const sortTh = (key: string, label: string, cls = '', extra?: React.ReactNode) => (
    <th key={key} className={cls || undefined} aria-sort={sort?.key === key ? (sort.desc ? 'descending' : 'ascending') : undefined}>
      {sortBtn(key, label)}
      {extra}
    </th>
  )
  const sortBtn = (key: string, label: string) => (
    <button type="button" className={`vs-sort${sort?.key === key ? ' on' : ''}`} onClick={() => sortBy(key)} title={`${label} 기준으로 분류 · 다시 누르면 거꾸로 · 한 번 더 누르면 기본 순서`}>
      {label}
      {sort?.key === key && <i aria-hidden="true">{sort.desc ? '▼' : '▲'}</i>}
    </button>
  )
  const accText = (v: Vendor) => [v.bank, v.account, v.holder ? `예금주 ${v.holder}` : null].filter(Boolean).join(' · ')
  const holderShown = (v: Vendor) => (v.holder && !norm(v.holder).includes(norm(v.payee)) && !norm(v.payee).includes(norm(v.holder)) ? v.holder : null)
  const copyAcc = (e: React.MouseEvent, v: Vendor) => {
    e.stopPropagation()
    void navigator.clipboard?.writeText(v.account!.replace(/[^\d-]/g, '')).then(
      () => toast(`${v.payee} 계좌번호를 복사했습니다.`),
      () => toast(v.account!),
    )
  }
  const field = (label: string, node: React.ReactNode, wide = false) => (
    <label className={`vf-field${wide ? ' wide' : ''}`}>
      <span>{label}</span>
      {node}
    </label>
  )
  return (
    <div className={`vendor-list${dropAt === 'all' ? ' vs-drop-all' : ''}`} {...dropProps('all', null)}>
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
      <input ref={proofPick} type="file" hidden accept=".pdf,image/*,.heic,.heif,.xls,.xlsx,.xml,.zip" onChange={e => (void uploadProof(proofFor.current, e.target.files?.[0]), (e.target.value = ''))} />
      <input ref={receiptPick} type="file" hidden multiple accept={`${RECEIPT_ACCEPT},${PURCHASE_LIST_ACCEPT}`} onChange={e => (void enterReceipts([...(e.target.files ?? [])], receiptFor.current), (e.target.value = ''))} />
      <input ref={estPick} type="file" hidden accept=".pdf,image/*,.heic,.heif,.doc,.docx,.hwp,.hwpx,.xls,.xlsx,.xlsm,.xlsb,.ods,.csv,.tsv,.txt,.zip" onChange={e => (void uploadVendorEstimate(estFor.current, e.target.files?.[0]), (e.target.value = ''))} />
      <div className="vendor-scroll" ref={boxRef}>
      {/* 옆으로 밀지 않음 (2026-12-11 대표 '스크롤로 이동하는 형태는 만들지마 · 항상 전체가 한 페이지에') — 칸 폭은 비율, 좁으면 칸 안에서 줄 바꿈 */}
      <table className={`vendor-sum${stages.length > 6 ? ' vs-dense' : stages.length <= 3 ? ' vs-s3' : ''}${wide ? ' vs-wide' : ''}`}>
        <colgroup>
          {(() => {
            const w = wide ? [...WIDE_COLS, ...stages.map(st => stageW(st.key)), 18] : [56, 340, 200, ...stages.map(st => (vendors.some(v => pick(v, st.key)) ? 176 : 64)), 24] // 결제가 하나도 없는 단계 칸은 좁게 (여백 최소화)
            const sum = w.reduce((a, b) => a + b, 0)
            return w.map((x, k) => <col key={k} style={{ width: `${((x / sum) * 100).toFixed(3)}%` }} />)
          })()}
        </colgroup>
        <thead>
          <tr>
            {sortTh('dir', '구분')}
            {wide ? (
              <>
                {sortTh('payee', '업체')}
                {sortTh('category', '공사구분')}
                {sortTh('title', '항목')}
                {sortTh('ctype', '계약형태')}
                {sortTh('account', '계좌')}
                {sortTh('est', '견적서')}
                {sortTh('tax', '세금계산서')}
                {sortTh('card', '카드결제')}
              </>
            ) : (
              <th>
                {sortBtn('payee', '업체')} · {sortBtn('category', '항목')}
              </th>
            )}
            <th className="num">
              {sortBtn('contract', '계약')} · {sortBtn('remain', '잔금')}
            </th>
            {stages.map(s => (
              <th key={s.key} className="num" aria-sort={sort?.key === `stage:${s.key}` ? (sort.desc ? 'descending' : 'ascending') : undefined}>
                {sortBtn(`stage:${s.key}`, s.short ?? s.label)}
                {!monthly && midCols > 1 && (s.key === 'midLast' || s.key === 'mid0') && (
                  <button type="button" className="vs-midfold" onClick={() => setMidsOpen(o => !o)} title={midsOpen ? '중도금을 마지막 차수만 보이게 접기' : `중도금 ${midCols}차까지 모두 펼치기`}>
                    {midsOpen ? '접기' : wide ? '펼치기' : `최종만 · 펼치기`}
                  </button>
                )}
              </th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {shown.map(v => {
            const rate = v.contract ? Math.round((v.paid / v.contract) * 100) : null
            const open = openKey === v.key
            const rowKey = `${v.key}:${v.items.map(p => p.updated_at).join()}:${v.line?.updated_at ?? ''}`
            const est = estOf(v)
            const bb = bankbooks[payeeKey(v.payee)]
            const kind = [...new Set([v.category, v.title !== v.payee ? v.title : null, v.contractType].filter(Boolean))].join(' · ')
            const tax = wide ? taxItems(v) : []
            const card = wide ? cardItems(v) : []
            return (
              <Fragment key={rowKey}>
                <tr className={`vs-row ${v.dir === '수금' ? 'vs-in' : 'vs-out'}${open ? ' open' : ''}${rate != null && rate >= 100 ? ' vs-settled' : ''}`} onClick={() => setOpenKey(open ? null : v.key)}>
                  <td>
                    <span className={`vs-dir ${v.dir === '수금' ? 'in' : 'out'}`}>{v.dir === '수금' ? '매출' : '매입'}</span>
                  </td>
                  {wide ? (
                    <>
                      <td className="vs-c-name">
                        <button type="button" className="vs-name-link" onClick={e => (e.stopPropagation(), showPanel(), openVendor({ name: v.payee, clientId: v.items.find(live)?.client_id ?? null }))} title={`${v.payee} 상세 (오른쪽 칸)`}>
                          {v.payee}
                        </button>
                        {rate != null && rate >= 100 && <b className="vs-alldone">완료</b>}
                      </td>
                      <td className="vs-c-txt" title={v.category ?? undefined}>{v.category ? <span className="vs-clamp">{softBreaks(v.category)}</span> : <span className="vs-empty">–</span>}</td>
                      <td className="vs-c-txt" title={v.title !== v.payee ? v.title : undefined}>{v.title && v.title !== v.payee ? <span className="vs-clamp">{softBreaks(v.title)}</span> : <span className="vs-empty">–</span>}</td>
                      <td className="vs-c-txt">{v.contractType ? softBreaks(v.contractType) : <span className="vs-empty">–</span>}</td>
                      <td className="vs-c-acc">
                        {v.account || bb ? (
                          <>
                            <span className="vs-bank">
                              {[v.bank, holderShown(v) ? `(${holderShown(v)})` : null].filter(Boolean).join(' ')}
                              {bb && (
                                <button type="button" className="vs-est" title={`통장사본 열기 — ${docLabel(bb.name ?? '통장사본')}`} onClick={e => (e.stopPropagation(), openLink(bb.url))}>
                                  통장
                                </button>
                              )}
                            </span>
                            {v.account && (
                              <button type="button" className="vs-acc" title={`${accText(v)} — 누르면 계좌번호 복사`} onClick={e => copyAcc(e, v)}>
                                {v.account}
                              </button>
                            )}
                          </>
                        ) : (
                          <span className="vs-empty">–</span>
                        )}
                      </td>
                      <td className="vs-c-est">
                        <span className={`vs-chk${est[0] ? ' on' : ''}`} onClick={e => e.stopPropagation()}>
                          <label title={est[0] ? `견적서 있음 — ${docLabel(est[0].name)}${est.length > 1 ? ` 외 ${est.length - 1}개` : ''}` : `${v.payee} 견적서가 아직 없습니다 — 올리면 체크됩니다`}>
                            <input type="checkbox" checked={!!est[0]} disabled={estUp != null} aria-label={`${v.payee} 견적서 ${est[0] ? '있음' : '없음'}`}
                              onChange={() => (est[0] ? openLink(est[0].url) : ((clientRow.current = v.dir === '수금'), (estFor.current = v.payee), estPick.current?.click()))} />
                          </label>
                          {est[0] ? (
                            <button type="button" className="vs-est" title={`견적서 열기 — ${docLabel(est[0].name)}${est.length > 1 ? ` (외 ${est.length - 1}개는 줄을 펼치면 보임)` : ''}`} onClick={() => openLink(est[0].url)}>
                              열기{est.length > 1 ? ` ${est.length}` : ''}
                            </button>
                          ) : (
                            <button type="button" className="vs-up" disabled={estUp != null} title={`${v.payee} 견적서 올리기 — 누르면 파일을 고름`} onClick={() => ((clientRow.current = v.dir === '수금'), (estFor.current = v.payee), estPick.current?.click())}>
                              {estUp?.payee === v.payee ? `${Math.round(estUp.ratio * 100)}%` : '올리기'}
                            </button>
                          )}
                        </span>
                      </td>
                      <td className="vs-c-tax">
                        {tax.length ? (
                          tax.map(x => taxBtn(v, x.label, x.cur, tax.length > 1 ? x.label : ''))
                        ) : v.contractType && v.contractType !== '세금계산서' && v.contractType !== '계산서' ? (
                          <span className="vs-none-tax">해당 없음</span>
                        ) : (
                          <span className="vs-empty">–</span>
                        )}
                      </td>
                      <td className="vs-c-tax vs-c-card">
                        {card.length ? card.map(x => cardBtn(v, x.label, x.cur, x.label)) : <span className="vs-empty">–</span>}
                      </td>
                    </>
                  ) : (
                  <td className="vs-who">
                    {/* 2026-12-12 '간결하게 · 가로 세로 정렬': line 1 = name + kind (same words shown once), line 2 = account + papers */}
                    <span className="vs-l1">
                      <button type="button" className="vs-name-link" onClick={e => (e.stopPropagation(), showPanel(), openVendor({ name: v.payee, clientId: v.items.find(live)?.client_id ?? null }))} title={`${v.payee} 상세 (오른쪽 칸)`}>
                        {v.payee}
                      </button>
                      {rate != null && rate >= 100 && <b className="vs-alldone">완료</b>}
                      <em className="vs-kind" title={kind}>{kind}</em>
                    </span>
                    {(v.account || bankbooks[payeeKey(v.payee)] || est[0]) && (
                      <span className="vs-l2">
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
                    )}
                  </td>
                  )}
                  <td className="num">{v.contract ? (
                    <div className="vs-contract">
                      <span title={v.dir === '수금' ? '부가세 별도(공급가)' : '부가세 포함'}>계약 <b className="vs-money">{manwon(v.contract)}</b></span>
                      <span className={`vs-remain${v.contract - v.paid > 0 ? '' : ' zero'}`}>잔금 <b className="vs-money">{manwon(Math.max(0, v.contract - v.paid)) || '0'}</b></span>
                    </div>
                  ) : <span className="vs-empty">–</span>}</td>
                  {stages.map(s => {
                    const cur = pick(v, s.key)
                    const st = !cur ? '' : isDone(cur) ? ' st-done' : isToday(cur) ? ' st-today' : isLate(cur) ? ' st-late' : ' st-plan'
                    return (
                      <td key={s.key} className={`num${st}`}>
                        {s.key === 'midLast' && v.mids.length > 1 && <em className="vs-midn">{v.mids.length}차 · 앞 {v.mids.length - 1}건 접음</em>}
                        {stageSum(v, s.key === 'midLast' ? `중도금 ${v.mids.length}차` : s.label, cur, !wide)}
                      </td>
                    )
                  })}
                  <td className="vs-caret">{open ? '▴' : '▾'}</td>
                </tr>
                {open && (
                  <tr className={`vs-edit ${v.dir === '수금' ? 'vs-in' : 'vs-out'}`}>
                    <td colSpan={span}>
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
                          {field('계약금', <input className="input num" inputMode="numeric" onInput={commaInput} defaultValue={money(v.contract)} onBlur={e => { const n = parseMoney(e.target.value) || null; if (n !== v.contract) saveContract(v, { contract_amount: n }) }} onKeyDown={blurOnEnter} />)}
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
                              if ([...e.dataTransfer.types].includes('Files')) (e.preventDefault(), e.stopPropagation(), dropAt && setDropAt(null))
                            }}
                            onDrop={e => {
                              e.preventDefault()
                              e.stopPropagation()
                              setDropAt(null)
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
                              if ([...e.dataTransfer.types].includes('Files')) (e.preventDefault(), e.stopPropagation(), dropAt && setDropAt(null))
                            }}
                            onDrop={e => {
                              e.preventDefault()
                              e.stopPropagation()
                              setDropAt(null)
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
                                    onInput={commaInput}
                                    defaultValue={money(cur ? vatInputValue(cur.amount, cur.vat ?? 0, mode) : 0)}
                                    onBlur={e => saveStage(v, s.label, cur, { amount: parseMoney(e.target.value), mode: cur ? undefined : mode })}
                                    onKeyDown={blurOnEnter}
                                    title={mode === '별도' ? '공급가를 넣으세요 · 부가세 10% 를 더해 합계로 저장합니다' : mode === '포함' ? "주고받는 금액을 넣으세요 · 공급가 = 금액 ÷ 1.1 로 나눠 저장합니다" : '주고받는 금액을 넣으세요 · 부가세 없이 저장합니다'}
                                  />,
                                )}
                                {/* 계약 대비 비율 (2026-12-17 대표 '계약금 퍼센트를 만들면 자동으로 기입') — 선금 · 중도금은 % 를 넣으면 금액이 채워지고, 잔금은 계약 − 선금 − 중도금 */}
                                {!monthly && v.contract ? (
                                  s.key === 'bal' ? (
                                    <div className="vf-pct-auto t-cap">
                                      <span>계약의 {pctOf(v.contract, basisOf(v.dir, cur)) ?? 0}% · 잔금 = 계약 − 선금 − 중도금</span>
                                      {contractFixed(v) && !(cur && isDone(cur)) && (() => {
                                        const want = balanceBasis(v.contract!, [v.pre, ...v.mids].map(x => basisOf(v.dir, x)))
                                        return basisOf(v.dir, cur) === want ? <b className="vf-pct-ok">자동 계산과 같음</b> : (
                                          <button type="button" className="link-btn" disabled={busy} onClick={() => void run(() => balanceSync(v, {}))} title="계약 − 선금 − 중도금으로 잔금을 다시 넣습니다">
                                            자동 계산 {manwon(typedFor(v.dir, want, mode)) || '0'}원으로 맞추기
                                          </button>
                                        )
                                      })()}
                                    </div>
                                  ) : (
                                    field(
                                      '계약의 %',
                                      <input
                                        key={`pct-${cur?.id ?? 'new'}-${cur?.amount ?? 0}-${cur?.vat ?? 0}-${v.contract}`}
                                        className="input num vf-pct"
                                        inputMode="decimal"
                                        placeholder="예: 30"
                                        defaultValue={pctOf(v.contract, basisOf(v.dir, cur)) ?? ''}
                                        aria-label={`${s.label} 계약 대비 비율`}
                                        title={`계약 ${manwon(v.contract)}원의 몇 % 인지 넣으면 금액을 채우고 잔금을 다시 계산합니다`}
                                        onBlur={e => {
                                          const raw = e.target.value.replace(/[^\d.]/g, '')
                                          if (!raw) return
                                          const pct = Number(raw)
                                          if (pct === pctOf(v.contract, basisOf(v.dir, cur))) return
                                          const basis = pctAmount(v.contract!, pct)
                                          if (basis == null) { toast('비율은 0보다 크고 100 이하로 넣어 주세요.'); return }
                                          saveStage(v, s.label, cur, { amount: typedFor(v.dir, basis, mode), mode: cur ? undefined : mode })
                                        }}
                                        onKeyDown={blurOnEnter}
                                      />,
                                    )
                                  )
                                ) : null}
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
                                      onInput={commaInput}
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
          {groups.map(g => {
            const key = `list:${g.key}`
            const open = openKey === key
            const left = g.total - g.paid
            const types = [...new Set(g.lines.map(p => p.contract_type).filter(Boolean))]
            const count = `${g.lines.length}건`
            const stores = g.kind === 'net' ? storeMix(g) : ''
            return (
              <Fragment key={key}>
                <tr className={`vs-row vs-out vs-list${open ? ' open' : ''}${g.total > 0 && left <= 0 ? ' vs-settled' : ''}${dropAt === key ? ' vs-drop' : ''}`} {...dropProps(key, g)} onClick={() => setOpenKey(open ? null : key)}>
                  <td>
                    <span className="vs-dir out">매입</span>
                  </td>
                  {wide ? (
                    <>
                      <td className="vs-c-name"><b className="vs-list-name">{g.name}</b></td>
                      <td>{g.category}</td>
                      <td title={stores || undefined}>{count}{stores && <em className="vs-list-mix">{stores}</em>}</td>
                      <td>{types.length === 1 ? types[0] : types.length ? '여러 가지' : <span className="vs-empty">–</span>}</td>
                      <td><span className="vs-empty">–</span></td>
                      <td className="vs-c-est"><span className="vs-empty">–</span></td>
                      <td className="vs-c-tax">{g.lines.length ? <span className="vs-none-tax" title="영수증이 붙은 줄 / 전체 줄">영수증 {g.proofs}/{g.lines.length}</span> : <span className="vs-empty">–</span>}</td>
                      <td className="vs-c-tax vs-c-card"><span className="vs-empty">–</span></td>
                    </>
                  ) : (
                    <td className="vs-who">
                      <span className="vs-l1">
                        <b className="vs-list-name">{g.name}</b>
                        <em className="vs-kind">{[g.category !== g.name ? g.category : null, count, stores || null, g.lines.length ? `영수증 ${g.proofs}/${g.lines.length}` : null].filter(Boolean).join(' · ')}</em>
                      </span>
                    </td>
                  )}
                  <td className="num">{g.lines.length ? (
                    <div className="vs-contract">
                      <span title="이 묶음의 모든 줄 합계">합계 <b className="vs-money">{manwon(g.total)}</b></span>
                      <span className={`vs-remain${left > 0 ? '' : ' zero'}`}>미지급 <b className="vs-money">{manwon(Math.max(0, left)) || '0'}</b></span>
                    </div>
                  ) : <span className="vs-empty">–</span>}</td>
                  <td colSpan={stages.length} className="vs-list-sum">
                    <span className="vs-list-line">
                      <span className="vs-list-last">{g.last ? `최근 ${g.last.slice(5).replace('-', '.')}` : '아직 줄이 없습니다'}</span>
                      <button type="button" className="vs-up" onClick={e => (e.stopPropagation(), setOpenKey(key))}>줄 추가</button>
                      <button type="button" className="vs-up" disabled={!!receiptBusy} title="영수증(사진 · PDF) · 구매 리스트(엑셀 · CSV)를 고르거나 이 줄에 끌어다 놓으면 읽어서 줄을 자동으로 넣습니다" onClick={e => (e.stopPropagation(), pickReceipts(g))}>영수증 · 리스트</button>
                    </span>
                  </td>
                  <td className="vs-caret">{open ? '▴' : '▾'}</td>
                </tr>
                {open && (
                  <tr className="vs-edit vs-out">
                    <td colSpan={span}>
                      <VendorListPanel group={g} projectId={projectId} onOpen={onOpen} proofUp={proofUp} receiptBusy={receiptBusy} pickReceipts={pickReceipts} drop={dropProps(key, g)} dropOn={dropAt === key}
                        pickProof={(p, label) => ((proofFor.current = { id: p.id, label, tax: false }), proofPick.current?.click())} />
                    </td>
                  </tr>
                )}
              </Fragment>
            )
          })}
          {vendors.length === 0 && groups.length === 0 && (
            <tr>
              <td colSpan={span} className="vs-none">
                아직 업체가 없습니다. 아래 「+ 업체 추가」로 넣어 주세요.
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          {/* 합계 줄 (대표 지시 2026-11-06 "여기에 합계 금액"): 단계 칸마다 합계와 완료 · 남은 금액.
              매출 합계 줄은 뺌 (2026-12-13 대표 '매출합계는 삭제해' — 다시 넣지 말 것 · 발주처 줄에 계약 · 잔금이 이미 있음) → 매입 합계만 */}
          {(['지급'] as Payment['direction'][]).map(dir => {
            const vs = vendors.filter(v => v.dir === dir)
            const gs = dir === '지급' ? groups.filter(g => g.lines.length) : []
            if (!vs.length && !gs.length) return null
            const stageTotal = (k: string) => {
              const list = (k === 'midLast' ? vs.flatMap(v => v.mids) : vs.map(v => pick(v, k))).filter((p): p is Payment => !!p)
              return { all: list.reduce((n, p) => n + p.amount, 0), done: list.filter(isDone).reduce((n, p) => n + p.amount, 0) }
            }
            const totals = stages.map(st => stageTotal(st.key))
            // 누적 내역(쿠팡 · 노무비 · 운영비)은 단계 칸이 없으므로 전체 합계에만 더함
            const all = totals.reduce((n, t) => n + t.all, 0) + gs.reduce((n, g) => n + g.total, 0)
            const done = totals.reduce((n, t) => n + t.done, 0) + gs.reduce((n, g) => n + g.paid, 0)
            const contract = vs.reduce((n, v) => n + (v.contract ?? 0), 0)
            return (
              <tr key={dir} className={`vs-total ${dir === '수금' ? 'vs-in' : 'vs-out'}`}>
                <td colSpan={wide ? 8 : 2}>
                  <b>{dir === '지급' ? '매입 합계' : '매출 합계'}</b>
                  <span className="t-cap"> {vs.length + gs.length}곳 · 총 {manwon(all) || '0'}</span>
                </td>
                {/* 계약 · 잔금 · 지급(수금) · 미결제(미수)를 한 칸에 이름 | 금액 두 줄로 — 좁은 화면에서도 금액 끝자리가 잘리지 않게 (2026-12-11) */}
                <td className="mono" colSpan={wide ? 2 : 1}>
                  <dl className="vs-sum">
                    {contract ? <><dt>계약</dt><dd><b className="vs-money">{manwon(contract)}</b></dd></> : null}
                    {contract ? <><dt>잔금</dt><dd><b className="vs-money">{manwon(Math.max(0, contract - vs.reduce((n, v) => n + (v.contract ? Math.min(v.paid, v.contract) : 0), 0))) || '0'}</b></dd></> : null}
                    <dt className="vs-done">{dir === '지급' ? '지급' : '수금'}</dt><dd className="vs-done"><b className="vs-money">{manwon(done) || '0'}</b></dd>
                    {all - done > 0 ? <><dt className="vs-total-left">{dir === '지급' ? '미결제' : '미수'}</dt><dd className="vs-total-left"><b className="vs-money">{manwon(all - done)}</b></dd></> : null}
                  </dl>
                </td>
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
        <div className={`vs-adds${dropAt === 'all' ? ' vs-drop' : ''}`}>
          <button type="button" className="vs-add" onClick={() => setAdding(true)}>
            <Plus size={13} /> 업체 추가
          </button>
          {/* 누적 내역 묶음 열기 · 영수증 자동 기입 (2026-12-13) */}
          {BASE_LISTS.filter(b => b.kind !== 'net').map(b => (
            <button key={b.key} type="button" className="vs-add" title={`${b.name} — 한 줄에 날짜별 목록이 쌓입니다 (공사구분 ${b.category})`} onClick={() => openList(b)}>
              <Plus size={13} /> {b.name}
            </button>
          ))}
          <button type="button" className="vs-add" disabled={!!receiptBusy} title="영수증(사진 · PDF) · 구매 리스트(엑셀 · CSV)를 고르거나 표에 끌어다 놓으면 자동으로 넣습니다 — 영수증은 가게 이름으로 인터넷 구매 · 운영비를 고르고, 구매 리스트는 인터넷 구매에 넣습니다. 묶음 줄에 놓으면 그 묶음으로 들어갑니다" onClick={() => pickReceipts(null)}>
            <Upload size={13} /> 영수증 · 구매 리스트 올리기 (끌어다 놓기)
          </button>
          {receiptBusy && <span className="t-cap" role="status">{receiptBusy}</span>}
        </div>
      )}
    </div>
  )
}

