// 회사 자료실 (2026-11-29 대표 '프로그램 구독정보 와 회사 자료, 양식을 저장 페이지를 만들어')
//  - 프로그램 구독: 관리자만 (요금 · 결제일 · 계정). 비밀번호는 넣지 않는다
//  - 회사 자료 · 양식: 파일은 비공개 보관함 company-files (team/ = 팀원 모두 · admin/ = 관리자만)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'

export const COMPANIES = ['공통', '아트리어', '더위클리'] as const
export type CompanyName = typeof COMPANIES[number]
export const CYCLES = ['월', '연', '기타'] as const
export const DOC_KINDS = ['자료', '양식'] as const
export type DocKind = typeof DOC_KINDS[number]
/** 분류 고르기에 먼저 보이는 이름 (직접 적어도 됨) */
export const DOC_CATEGORIES: Record<DocKind, string[]> = {
  자료: ['사업자등록증', '통장 사본', '회사 소개서', '포트폴리오', '인증 · 확인서', '로고 · 브랜드', '계약서', '기타'],
  양식: ['견적서', '계약서', '제안서', '발주서', '보고서', '인사 · 근태', '공문 · 메일', '기타'],
}
export const MAX_FILE = 50 * 1024 * 1024

export interface CompanySub {
  id: string; name: string; company: CompanyName; plan: string; amount: number; currency: 'KRW' | 'USD'; cycle: typeof CYCLES[number]
  renew_on: string | null; account: string; pay_with: string; used_by: string; url: string; memo: string; active: boolean; updated_at: string
}
export type CompanySubInput = Omit<CompanySub, 'id' | 'updated_at'>
export interface CompanyDoc {
  id: string; kind: DocKind; category: string; company: CompanyName; title: string; note: string
  file_path: string; file_name: string; file_size: number; mime: string; admin_only: boolean; created_by: string | null; created_at: string
}
export interface CompanyDocInput { kind: DocKind; category: string; company: CompanyName; title: string; note: string; admin_only: boolean }

export interface CompanyApi {
  listCompanySubs(): Promise<CompanySub[]>
  saveCompanySub(id: string | null, v: CompanySubInput): Promise<void>
  listCompanyDocs(): Promise<CompanyDoc[]>
  addCompanyDoc(file: File, v: CompanyDocInput): Promise<void>
  updateCompanyDoc(id: string, v: Pick<CompanyDocInput, 'kind' | 'category' | 'company' | 'title' | 'note'>): Promise<void>
  deleteCompanyDoc(doc: CompanyDoc): Promise<void>
  companyDocBlob(doc: CompanyDoc): Promise<Blob>
}

/** 오늘부터 갱신일까지 남은 날 (지났으면 음수) */
export function daysLeft(renewOn: string | null, today: string): number | null {
  if (!renewOn) return null
  return Math.round((Date.parse(`${renewOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000)
}
/** 한 달 기준 합계 — 통화별로 따로 (환율로 섞지 않음). 연 구독은 12로 나눔, '기타'는 빼고 건수만 */
export function monthlyTotals(subs: readonly CompanySub[]): { KRW: number; USD: number; yearlyKRW: number; yearlyUSD: number; active: number; other: number } {
  const t = { KRW: 0, USD: 0, yearlyKRW: 0, yearlyUSD: 0, active: 0, other: 0 }
  for (const s of subs) {
    if (!s.active) continue
    t.active++
    if (s.cycle === '기타') { t.other++; continue }
    const month = s.cycle === '연' ? s.amount / 12 : s.amount
    t[s.currency] += month
    t[s.currency === 'KRW' ? 'yearlyKRW' : 'yearlyUSD'] += month * 12
  }
  return t
}
export const money = (n: number, currency: 'KRW' | 'USD') =>
  currency === 'KRW' ? `${Math.round(n).toLocaleString('ko-KR')}원` : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const fileSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`)
/** 보관함 경로: 한글 이름은 넣지 않고 확장자만 남김 */
export function docPath(adminOnly: boolean, fileName: string, rand = Math.random().toString(36).slice(2, 10), at = Date.now()): string {
  const ext = (/\.([A-Za-z0-9]{1,8})$/.exec(fileName)?.[1] ?? 'bin').toLowerCase()
  return `${adminOnly ? 'admin' : 'team'}/${at}-${rand}.${ext}`
}
/** 넣기 전 확인 — 문제가 있으면 그 이유 */
export function subProblem(v: CompanySubInput): string | null {
  if (!v.name.trim()) return '프로그램 이름을 적어 주세요.'
  if (!Number.isFinite(v.amount) || v.amount < 0) return '금액을 숫자로 적어 주세요.'
  if (/비밀번호|password|passwd|pw\s*[:=]/i.test(`${v.account} ${v.memo}`)) return '비밀번호는 적지 않습니다. 계정(아이디)만 적어 주세요.'
  if (/\b(?:\d[ -]?){13,16}\b/.test(`${v.pay_with} ${v.memo}`)) return '카드 번호 전체는 적지 않습니다. 끝 네 자리만 적어 주세요.'
  return null
}
export function docsFilter(docs: readonly CompanyDoc[], f: { kind: DocKind | '전체'; company: CompanyName | '전체'; q: string }): CompanyDoc[] {
  const q = f.q.trim().toLowerCase()
  return docs.filter(d => (f.kind === '전체' || d.kind === f.kind) && (f.company === '전체' || d.company === f.company)
    && (!q || `${d.title} ${d.category} ${d.file_name} ${d.note}`.toLowerCase().includes(q)))
}

export function createSupabaseCompanyApi(sb: SupabaseClient): CompanyApi {
  const ok = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return r.data }
  const bucket = () => sb.storage.from('company-files')
  return {
    async listCompanySubs() { return (ok(await sb.from('company_subscriptions').select('*').order('active', { ascending: false }).order('renew_on', { ascending: true, nullsFirst: false }).order('name')) as CompanySub[] | null ?? []).map(s => ({ ...s, amount: Number(s.amount) })) },
    async saveCompanySub(id, v) {
      const bad = subProblem(v)
      if (bad) throw new ApiError(bad)
      const row = { ...v, name: v.name.trim(), renew_on: v.renew_on || null, updated_at: new Date().toISOString() }
      ok(id ? await sb.from('company_subscriptions').update(row).eq('id', id) : await sb.from('company_subscriptions').insert(row))
    },
    async listCompanyDocs() { return (ok(await sb.from('company_docs').select('*').order('kind').order('category').order('created_at', { ascending: false })) as CompanyDoc[] | null) ?? [] },
    async addCompanyDoc(file, v) {
      if (file.size > MAX_FILE) throw new ApiError('파일 하나는 50MB 까지 올릴 수 있습니다.')
      const path = docPath(v.admin_only, file.name)
      const up = await bucket().upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false })
      if (up.error) throw new ApiError(up.error.message)
      const ins = await sb.from('company_docs').insert({ ...v, title: v.title.trim() || file.name, file_path: path, file_name: file.name, file_size: file.size, mime: file.type || '' })
      if (ins.error) { await bucket().remove([path]).catch(() => undefined); throw new ApiError(ins.error.message) }
    },
    async updateCompanyDoc(id, v) { ok(await sb.from('company_docs').update({ ...v, title: v.title.trim(), updated_at: new Date().toISOString() }).eq('id', id)) },
    async deleteCompanyDoc(doc) {
      ok(await sb.from('company_docs').delete().eq('id', doc.id))
      await bucket().remove([doc.file_path]).catch(() => undefined)
    },
    async companyDocBlob(doc) {
      const r = await bucket().download(doc.file_path)
      if (r.error || !r.data) throw new ApiError('파일을 받지 못했습니다.')
      return r.data
    },
  }
}

/** 체험 모드: 자료 없음. 화면 확인은 개발 서버 VITE_COMPANY_HARNESS=1 (지어낸 [시험] 자료 · 배포 묶음에는 없음) */
export function createDemoCompanyApi(): CompanyApi {
  const none = async (): Promise<never> => { throw new ApiError('회사 자료실은 운영 계정에서만 저장할 수 있습니다.') }
  if (import.meta.env?.DEV && import.meta.env?.VITE_COMPANY_HARNESS === '1') {
    const at = '2026-11-20T03:00:00Z'
    const sub = (name: string, company: CompanyName, plan: string, amount: number, currency: 'KRW' | 'USD', cycle: CompanySub['cycle'], renew_on: string | null, used_by: string, active = true): CompanySub =>
      ({ id: name, name, company, plan, amount, currency, cycle, renew_on, account: 'sample@example.com', pay_with: '법인카드 끝 0000', used_by, url: '', memo: '', active, updated_at: at })
    const doc = (title: string, kind: DocKind, category: string, company: CompanyName, file: string, size: number, admin_only = false): CompanyDoc =>
      ({ id: title, kind, category, company, title, note: '', file_path: `${admin_only ? 'admin' : 'team'}/x`, file_name: file, file_size: size, mime: '', admin_only, created_by: null, created_at: at })
    const subs = [sub('[시험] 디자인 도구', '아트리어', '팀 3명', 45, 'USD', '월', '2026-12-02', '디자인팀'), sub('[시험] 문서 · 메일', '공통', '비즈니스 6명', 86400, 'KRW', '월', '2026-12-10', '모두'),
      sub('[시험] 도메인', '더위클리', '1년', 33000, 'KRW', '연', '2027-03-15', '대표'), sub('[시험] 예전 일정 도구', '공통', '기본', 12000, 'KRW', '월', null, '–', false)]
    const docs = [doc('[시험] 사업자등록증', '자료', '사업자등록증', '아트리어', 'sample.pdf', 210000, true), doc('[시험] 회사 소개서 2026', '자료', '회사 소개서', '더위클리', 'sample.pdf', 5400000),
      doc('[시험] 견적서 양식', '양식', '견적서', '아트리어', 'sample.xlsx', 48000), doc('[시험] 용역 계약서 양식', '양식', '계약서', '공통', 'sample.docx', 36000)]
    return { async listCompanySubs() { return subs }, saveCompanySub: none, async listCompanyDocs() { return docs }, addCompanyDoc: none, updateCompanyDoc: none, deleteCompanyDoc: none, companyDocBlob: none }
  }
  return { async listCompanySubs() { return [] }, saveCompanySub: none, async listCompanyDocs() { return [] }, addCompanyDoc: none, updateCompanyDoc: none, deleteCompanyDoc: none, companyDocBlob: none }
}
