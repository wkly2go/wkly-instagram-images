// 회사 자료실 (2026-11-29 대표 '프로그램 구독정보 와 회사 자료, 양식을 저장 페이지를 만들어')
//  - 프로그램 구독: 관리자만 (요금 · 결제일 · 계정). 비밀번호는 넣지 않는다
//  - 회사 자료 · 양식: 파일은 비공개 보관함 company-files (team/ = 팀원 모두 · admin/ = 관리자만)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'

import { MAX_FILE, docPath, subProblem, type CompanyDoc, type CompanyDocInput, type CompanyName, type CompanySub, type CompanySubInput, type DocKind } from './companyRules'
export { COMPANIES, CYCLES, DOC_KINDS, DOC_CATEGORIES, MAX_FILE, daysLeft, monthlyTotals, money, fileSize, docPath, subProblem, docsFilter } from './companyRules'
export type { CompanyName, DocKind, CompanySub, CompanySubInput, CompanyDoc, CompanyDocInput } from './companyRules'

export interface CompanyApi {
  listCompanySubs(): Promise<CompanySub[]>
  saveCompanySub(id: string | null, v: CompanySubInput): Promise<void>
  listCompanyDocs(): Promise<CompanyDoc[]>
  addCompanyDoc(file: File, v: CompanyDocInput): Promise<void>
  updateCompanyDoc(id: string, v: Pick<CompanyDocInput, 'kind' | 'category' | 'company' | 'title' | 'note'>): Promise<void>
  deleteCompanyDoc(doc: CompanyDoc): Promise<void>
  companyDocBlob(doc: CompanyDoc): Promise<Blob>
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
      ({ id: name, name, company, plan, amount, currency, cycle, renew_on, account: 'sample@example.com', pay_with: '법인카드 끝 0000', used_by, url: '', memo: name.includes('문서') ? '[시험] 긴 메모 — 연 결제로 바꾸면 할인 · 좌석 수는 분기마다 확인 · 담당자가 바뀌면 관리자 계정도 옮길 것 · 영수증은 매달 5일 메일로 옴' : '', active, updated_at: at })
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
