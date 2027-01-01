// 회사 자료실 (2026-11-29 대표 '프로그램 구독정보 와 회사 자료, 양식을 저장 페이지를 만들어')
//  - 프로그램 구독: 관리자만 (요금 · 결제일 · 계정). 비밀번호는 넣지 않는다
//  - 회사 자료 · 양식: 파일은 비공개 보관함 company-files (team/ = 팀원 모두 · admin/ = 관리자만)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import { createDemoCompanySubsApi, createSupabaseCompanySubsApi, type CompanySubsApi } from './companySubsApi'

import { todayKey } from './date'
import { endFields, safeSubUrl } from './subLinks'
import { newShareToken, shareTokenHash } from './estimateShare'
import { DOC_SHARE_COLS, isWeb, type DocShare } from './docShare'
import { MAX_FILE, docPath, defaultGroups, driveWanted, isBought, subProblem, type CompanyDoc, type CompanyDocInput, type CompanyName, type CompanySub, type CompanySubInput, type DocGroupRow, type DocKind, type DocTab } from './companyRules'
import type { ArrangeSave } from './docArrange'
export { COMPANIES, CYCLES, DOC_KINDS, DOC_CATEGORIES, MAX_FILE, SUB_GROUPS, daysLeft, isAccountOnly, isBought, money, fileSize, docPath, subGroup, subProblem, subTotal, docsFilter, docsGrouped, defaultGroups, homeGroup, isPlan, looksLikePlan, docsOfTab, groupsOfTab, tabOf, PLAN_CATEGORY, driveWanted } from './companyRules'
export type { CompanyName, DocGroupRow, DocTab, DocKind, SubGroup, CompanySub, CompanySubInput, CompanyDoc, CompanyDocInput } from './companyRules'

export interface CompanyApi extends CompanySubsApi {
  /** 보안 문서 — 승인 · 비밀번호는 서버가 확인 (lib/secureDocs.ts) */
  secureDocs(): Promise<import('./secureDocs').SecureApi>
  listCompanySubs(): Promise<CompanySub[]>
  saveCompanySub(id: string | null, v: CompanySubInput): Promise<void>
  /** 그 회사 화면에서 해지한 뒤 여기에도 적음 (endsOn = 쓸 수 있는 마지막 날 · null = 해지 표시를 되돌림) */
  endCompanySub(id: string, endsOn: string | null): Promise<void>
  listCompanyDocs(): Promise<CompanyDoc[]>
  /** 올림. 돌려주는 값 drive = 드라이브에도 저장했는가 ('skip' = 관리자만 보기라 보관함에만) */
  addCompanyDoc(file: File, v: CompanyDocInput): Promise<{ drive: boolean | 'skip' }>
  /** 드라이브에 아직 없는 자료를 드라이브에도 저장 (올릴 때 실패했던 것 다시) */
  companyDocToDrive(doc: CompanyDoc): Promise<void>
  updateCompanyDoc(id: string, v: Pick<CompanyDocInput, 'kind' | 'category' | 'company' | 'title' | 'note'>): Promise<void>
  /** 이름이나 묶음만 바꿈 (관리자 · 올린 사람). 다른 칸은 보내지 않아 그 사이 바뀐 분류 · 메모를 덮지 않는다 */
  patchCompanyDoc(id: string, v: Partial<Pick<CompanyDoc, 'title' | 'group_id' | 'group_sort'>>): Promise<void>
  /** 묶음 이름과 순서 (두 탭 모두). 팀원에게는 볼 수 있는 자료가 든 묶음만 온다 */
  listDocGroups(): Promise<DocGroupRow[]>
  /** 묶음 정리 저장 (관리자만 · 한 번에) */
  arrangeCompanyDocs(tab: DocTab, s: ArrangeSave): Promise<void>
  /** 파일만 새것으로 (카드 · 공유 링크 · 짝은 그대로). 드라이브에는 새 파일로 저장하고 예전 파일은 남긴다. drive 는 addCompanyDoc 과 같음 */
  replaceCompanyDocFile(doc: CompanyDoc, file: File): Promise<{ drive: boolean | 'skip' }>
  /** 효과 버전의 내려받기 PDF 를 고름 (null = 짝 없음) */
  pairCompanyDoc(webId: string, pdfId: string | null): Promise<void>
  deleteCompanyDoc(doc: CompanyDoc): Promise<void>
  /** 보안 문서로 옮긴 뒤 원본 지우기 — 파일이 정말 지워진 것을 확인한 뒤에만 줄을 지운다 */
  dropCompanyDoc(doc: CompanyDoc): Promise<void>
  companyDocBlob(doc: CompanyDoc): Promise<Blob>
  /** 1시간짜리 주소 — 화면 안에서 보기(필요한 조각만 받음) · download 면 파일로 내려받기 */
  companyDocUrl(doc: CompanyDoc, download?: boolean): Promise<string>
  listDocShares(docId: string): Promise<DocShare[]>
  /** 공유 링크를 만듦. token 은 이때 한 번만 받는다(DB 에는 sha256 만) */
  createDocShare(docId: string, days: number): Promise<{ share: DocShare; token: string }>
  revokeDocShare(id: string): Promise<void>
  /** 포트폴리오 자동 업데이트 (관리자만 · 함수 portfolio-update) */
  portfolioUpdate<T>(body: Record<string, unknown>): Promise<T>
}

export function createSupabaseCompanyApi(sb: SupabaseClient): CompanyApi {
  const ok = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return r.data }
  const bucket = () => sb.storage.from('company-files')
  // 드라이브 '회사 자료실 (인트라넷)/<회사>/<구분>/<분류>' 에 새 파일로 저장하고 표에 주소를 적음 (기존 드라이브 자료는 건드리지 않음)
  const toDrive = async (id: string, file: File, v: Pick<CompanyDocInput, 'company' | 'kind' | 'category'>) => {
    const { uploadLarge } = await import('./gdrive')
    const { data, error } = await sb.functions.invoke('drive-upload', { body: { mode: 'company', company: v.company, doc_kind: v.kind, category: v.category, name: file.name, mime: file.type, size: file.size, origin: window.location.origin } })
    const d = data as { url?: string; folder_id?: string; error?: string } | null
    if (error || !d?.url || !d.folder_id) throw new ApiError(d?.error ?? '드라이브 올리기 준비에 실패했습니다.')
    const g = await uploadLarge('', file, d.folder_id, async () => d.url!)
    ok(await sb.from('company_docs').update({ drive_file_id: g.id, drive_url: `https://drive.google.com/file/d/${g.id}/view` }).eq('id', id))
  }
  return {
    ...createSupabaseCompanySubsApi(sb),
    async listCompanySubs() { return (ok(await sb.from('company_subscriptions').select('*').order('active', { ascending: false }).order('renew_on', { ascending: true, nullsFirst: false }).order('name')) as CompanySub[] | null ?? []).filter(s => !s.merged_into).map(s => ({ ...s, amount: Number(s.amount), last_paid_amount: s.last_paid_amount == null ? null : Number(s.last_paid_amount) })) },
    async saveCompanySub(id, v) {
      const bad = subProblem(v)
      if (bad) throw new ApiError(bad)
      // 자동 갱신이 적는 칸(결제 확인일 등)을 열어 둔 사이의 옛 값으로 덮지 않게, 사람이 고치는 칸만 보냄
      const { company, plan, amount, currency, cycle, account, pay_with, used_by, url, memo, active } = v
      const row = { company, plan, amount, currency, cycle, account, pay_with, used_by, memo, active, name: v.name.trim(), url: safeSubUrl(url) ?? '',
        // 구입한 프로그램은 다음 결제가 없고, 구입한 날만 사람이 적음
        ...(isBought(v) ? { renew_on: null, last_paid_on: v.last_paid_on || null } : { renew_on: v.renew_on || null }), updated_at: new Date().toISOString() }
      ok(id ? await sb.from('company_subscriptions').update(row).eq('id', id) : await sb.from('company_subscriptions').insert(row))
    },
    async endCompanySub(id, endsOn) {
      const row = endsOn ? endFields(endsOn, todayKey()) : { active: true, ends_on: null }
      ok(await sb.from('company_subscriptions').update({ ...row, updated_at: new Date().toISOString() }).eq('id', id))
    },
    async secureDocs() { const { data } = await sb.auth.getSession(); return (await import('./secureDocs')).createSecureApi(sb, data.session?.user.id ?? '') },
    async listCompanyDocs() { return (ok(await sb.from('company_docs').select('*').order('kind').order('category').order('created_at', { ascending: false })) as CompanyDoc[] | null) ?? [] },
    async addCompanyDoc(file, v) {
      if (file.size > MAX_FILE) throw new ApiError('파일 하나는 50MB 까지 올릴 수 있습니다.')
      const path = docPath(v.admin_only, file.name)
      const up = await bucket().upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false })
      if (up.error) throw new ApiError(up.error.message)
      const ins = await sb.from('company_docs').insert({ ...v, title: v.title.trim() || file.name, file_path: path, file_name: file.name, file_size: file.size, mime: file.type || '' }).select('*').single()
      if (ins.error) { await bucket().remove([path]).catch(() => undefined); throw new ApiError(ins.error.message) }
      if (v.admin_only) return { drive: 'skip' }
      const made = ins.data as CompanyDoc
      await (await import('./companyPairs')).pairUp(sb, made)
      // 드라이브 저장이 실패해도 올린 자료는 남김 — 목록의 '드라이브에 저장' 단추로 다시
      return { drive: await toDrive(made.id, file, v).then(() => true, () => false) }
    },
    async companyDocToDrive(doc) {
      if (!driveWanted(doc)) return
      const r = await bucket().download(doc.file_path)
      if (r.error || !r.data) throw new ApiError('파일을 받지 못했습니다.')
      await toDrive(doc.id, new File([r.data], doc.file_name, { type: doc.mime || r.data.type || 'application/octet-stream' }), doc)
    },
    async updateCompanyDoc(id, v) { ok(await sb.from('company_docs').update({ ...v, title: v.title.trim(), updated_at: new Date().toISOString() }).eq('id', id)) },
    async patchCompanyDoc(id, v) {
      const r = ok(await sb.from('company_docs').update({ ...v, updated_at: new Date().toISOString() }).eq('id', id).select('id'))
      if (!r?.length) throw new ApiError('바꾸지 못했습니다. 올린 사람이나 관리자만 바꿀 수 있습니다.')
    },
    async listDocGroups() { return (ok(await sb.from('company_doc_groups').select('id,tab,auto,name,sort').order('sort')) as DocGroupRow[] | null) ?? [] },
    async arrangeCompanyDocs(tab, s) { ok(await sb.rpc('company_docs_arrange', { p_tab: tab, p_groups: s.groups, p_removed: s.removed, p_docs: s.docs })) },
    async replaceCompanyDocFile(doc, file) { return (await import('./companyPairs')).swapFile(sb, doc, file, toDrive) },
    async pairCompanyDoc(webId, pdfId) { ok(await sb.from('company_docs').update({ pdf_doc_id: pdfId, updated_at: new Date().toISOString() }).eq('id', webId)) },
    async deleteCompanyDoc(doc) {
      ok(await sb.from('company_docs').delete().eq('id', doc.id))
      await bucket().remove([doc.file_path]).catch(() => undefined)
    },
    async dropCompanyDoc(doc) {
      const r = await bucket().remove([doc.file_path])
      if (r.error || r.data?.length !== 1) throw new ApiError(`'${doc.title}' 의 예전 파일이 회사 자료에 남았습니다. 회사 자료에서 지워 주세요.`)
      if ((await sb.from('company_docs').delete().eq('id', doc.id)).error) throw new ApiError(`'${doc.title}' 은 옮겼지만 회사 자료에 빈 카드가 남았습니다. 그 카드를 지워 주세요.`)
    },
    async companyDocBlob(doc) {
      const r = await bucket().download(doc.file_path)
      if (r.error || !r.data) throw new ApiError('파일을 받지 못했습니다.')
      return r.data
    },
    async companyDocUrl(doc, download) {
      const r = await bucket().createSignedUrl(doc.file_path, isWeb(doc.file_name) ? 21600 : 3600, download ? { download: doc.file_name } : undefined)
      if (r.error || !r.data) throw new ApiError('파일을 열지 못했습니다.')
      return r.data.signedUrl
    },
    async listDocShares(docId) { return (ok(await sb.from('company_doc_shares').select(DOC_SHARE_COLS).eq('doc_id', docId).order('created_at', { ascending: false }).limit(50)) ?? []) as unknown as DocShare[] },
    async createDocShare(docId, days) {
      const token = newShareToken()
      const share = ok(await sb.from('company_doc_shares').insert({ doc_id: docId, token_hash: await shareTokenHash(token), expires_at: new Date(Date.now() + days * 86400_000).toISOString() }).select(DOC_SHARE_COLS).single()) as unknown as DocShare
      return { share, token }
    },
    async revokeDocShare(id) { ok(await sb.from('company_doc_shares').update({ revoked_at: new Date().toISOString() }).eq('id', id).is('revoked_at', null)) },
    async portfolioUpdate<T>(body: Record<string, unknown>) { return (await import('./portfolioApi')).call<T>(sb, body) },
  }
}

let demoSecure: import('./secureDocs').SecureApi | undefined
const secureDocs = async () => (demoSecure ??= (await import('./secureDocs')).createDemoSecureApi())
/** 체험 모드: 자료 없음. 화면 확인은 개발 서버 VITE_COMPANY_HARNESS=1 (지어낸 [시험] 자료 · 배포 묶음에는 없음) */
export function createDemoCompanyApi(): CompanyApi {
  const none = async (): Promise<never> => { throw new ApiError('회사 자료실은 운영 계정에서만 저장할 수 있습니다.') }
  if (import.meta.env?.DEV && import.meta.env?.VITE_COMPANY_HARNESS === '1') {
    const at = '2026-11-20T03:00:00Z'
    const sub = (name: string, company: CompanyName, plan: string, amount: number, currency: 'KRW' | 'USD', cycle: CompanySub['cycle'], renew_on: string | null, used_by: string, active = true): CompanySub =>
      ({ id: name, name, company, plan, amount, currency, cycle, renew_on, account: 'sample@example.com', pay_with: '법인카드 끝 0000', used_by, url: '', memo: name.includes('문서') ? '[시험] 긴 메모 — 연 결제로 바꾸면 할인 · 좌석 수는 분기마다 확인 · 담당자가 바뀌면 관리자 계정도 옮길 것 · 영수증은 매달 5일 메일로 옴' : '', active, updated_at: at })
    const doc = (title: string, kind: DocKind, category: string, company: CompanyName, file: string, size: number, admin_only = false): CompanyDoc =>
      ({ id: title, kind, category, company, title, note: '', file_path: `${admin_only ? 'admin' : 'team'}/x`, file_name: file, file_size: size, mime: '', admin_only, created_by: null, created_at: at, drive_file_id: file.endsWith('.docx') || admin_only ? null : 'x', drive_url: null })
    const subs: CompanySub[] = [{ ...sub('[시험] 디자인 도구', '아트리어', '팀 3명', 48, 'USD', '월', '2027-01-02', '디자인팀'), last_paid_on: '2026-12-02', last_paid_amount: 48, last_paid_currency: 'USD', renew_source: '계산', url: 'https://example.com' },
      { ...sub('[시험] 글쓰기 도구', '더위클리', '', 0, 'KRW', '연', '2027-08-08', '모두'), check_note: '12.17 영수증 도착 · 금액과 요금제를 확인해 주세요' }, sub('[계정] [시험] 사진 채널', '더위클리', '무료 계정', 0, 'KRW', '기타', null, '마케팅'), sub('[시험] 문서 · 메일', '공통', '비즈니스 6명', 86400, 'KRW', '월', '2026-12-10', '모두'),
      { ...sub('[시험] 주기를 모르는 도구', '아트리어', '', 0, 'KRW', '기타', null, ''), check_note: '결제 주기를 확인해 주세요', last_paid_on: '2026-04-08', last_paid_amount: 50000, last_paid_currency: 'KRW' }, { ...sub('[시험] 영구 라이선스', '아트리어', '영구 · 4석', 2530000, 'KRW', '구입', null, '설계팀'), last_paid_on: '2025-12-02' }, sub('[시험] 쓴 만큼 내는 서버', '더위클리', '', 0, 'KRW', '기타', null, '개발'),
      sub('[시험] 도메인', '더위클리', '1년', 33000, 'KRW', '연', '2027-03-15', '대표'), sub('[시험] 예전 일정 도구', '공통', '기본', 12000, 'KRW', '월', null, '–', false)]
    const pf = (t: string): CompanyDoc => ({ ...doc(`[시험] 포트폴리오 (${t})`, '자료', '포트폴리오', '더위클리', 'sample.pdf', Number(import.meta.env.VITE_COMPANY_PDF_SIZE ?? 0)), note: '총 150장. 팝업 기획·대관·공간 디자인과 브랜드별 공간 연출 사례 119건을 담았습니다.', drive_file_id: 'x' })
    const shares: DocShare[] = []
    const docs = [pf('매거진'), pf('누끼'), pf('사진 전면'), ...(import.meta.env.VITE_COMPANY_WEB ? ['매거진', '누끼', '사진 전면'].map(t => ({ ...pf(t), id: `web-${t}`, file_name: 'sample.web.zip', pdf_doc_id: pf(t).id })) : []), doc('[시험] 사업자등록증', '자료', '사업자등록증', '아트리어', 'sample.pdf', 210000, true), doc('[시험] IR 자료 (벤처투자사용)', '자료', '사업계획서', '공통', 'sample.pdf', 940000, true), doc('[시험] IR 자료 (벤처투자사용) 발표 파일', '자료', '사업계획서', '공통', 'sample.pptx', 710000, true), doc('[시험] 회사 소개서 2026', '자료', '회사 소개서', '더위클리', 'sample.pdf', 5400000),
      doc('[시험] 견적서 양식', '양식', '견적서', '아트리어', 'sample.xlsx', 48000), doc('[시험] 용역 계약서 양식', '양식', '계약서', '공통', 'sample.docx', 36000)]
    let groups: DocGroupRow[] = [...defaultGroups('docs'), ...defaultGroups('forms')].map(g => ({ ...g, id: `${g.tab}-${g.auto}` }))
    return { ...createDemoCompanySubsApi(), secureDocs, async listDocGroups() { return groups },
      async arrangeCompanyDocs(tab, s) {
        groups = [...groups.filter(g => !s.removed.includes(g.id) && !s.groups.some(x => x.id === g.id)), ...s.groups.map(g => ({ ...g, tab, auto: groups.find(x => x.id === g.id)?.auto ?? null }))]
        for (const x of s.docs) { const d = docs.find(y => y.id === x.id); if (d) Object.assign(d, { group_id: x.group_id, group_sort: x.group_sort, ...(x.title ? { title: x.title } : {}) }) }
      },
      async listCompanySubs() { return subs }, saveCompanySub: none, endCompanySub: none, async listCompanyDocs() { return docs }, addCompanyDoc: none, companyDocToDrive: none, updateCompanyDoc: none, async patchCompanyDoc(id, v) { const d = docs.find(x => x.id === id); if (d) Object.assign(d, v) }, replaceCompanyDocFile: none, pairCompanyDoc: none, deleteCompanyDoc: none, dropCompanyDoc: none, companyDocBlob: none,
      async companyDocUrl(d) { return String((isWeb(d.file_name) ? import.meta.env.VITE_COMPANY_WEB : import.meta.env.VITE_COMPANY_PDF) ?? '') }, async listDocShares(id) { return shares.filter(s => s.doc_id === id) },
      async createDocShare(doc_id, days) { const share: DocShare = { id: String(shares.length), doc_id, expires_at: new Date(Date.now() + days * 86400_000).toISOString(), revoked_at: null, created_by: null, created_at: new Date().toISOString(), views: 0, last_viewed_at: null }; shares.unshift(share); return { share, token: newShareToken() } },
      async revokeDocShare(id) { const s = shares.find(x => x.id === id); if (s) s.revoked_at = new Date().toISOString() },
      async portfolioUpdate<T>(body: Record<string, unknown>) { return (await import('./portfolioApi')).sample(body) as T } }
  }
  return { ...createDemoCompanySubsApi(), secureDocs, async listCompanySubs() { return [] }, saveCompanySub: none, endCompanySub: none, async listCompanyDocs() { return [] }, addCompanyDoc: none, companyDocToDrive: none, updateCompanyDoc: none, patchCompanyDoc: none, async listDocGroups() { return [] }, arrangeCompanyDocs: none, portfolioUpdate: none, replaceCompanyDocFile: none, pairCompanyDoc: none, deleteCompanyDoc: none, dropCompanyDoc: none, companyDocBlob: none, companyDocUrl: none, async listDocShares() { return [] }, createDocShare: none, revokeDocShare: none }
}
