// 인사관리 서류 · 급여명세서 · 법정 의무 (DB 20270102190000_hr_desk.sql)
//  서류와 명세서는 비서 · 검색 · 회사 드라이브 · 공유 링크 · 메일에 잇지 않는다(백업은 대표 개인 드라이브로만 · 함수 hr-backup). 명세서를 보내는 것은 관리자가 누를 때만
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import type { Firm, Training } from './hrDuties'
import { HR_COMPANIES, slipProblem, sumOf, type MyPayslip, type PayBody, type Payslip } from './payslip'

export * from './payslip'
export interface HrDoc { id: string; company: string; profile_id: string | null; person: string; kind: string; title: string; starts_on: string | null; ends_on: string | null; note: string; file_path: string; file_name: string; file_size: number; mime: string; created_at: string }
export type HrDocInput = Pick<HrDoc, 'company' | 'profile_id' | 'person' | 'kind' | 'title' | 'starts_on' | 'ends_on' | 'note'>
/** 대표 개인 드라이브 백업 상태 (함수 hr-backup · 열쇠는 돌려주지 않음) */
export interface HrBackup { client_id: string | null; account: string | null; connected_at: string | null; ran_at: string | null; last_error: string | null; folders: { name: string; url: string }[]; done: number; left: number; failed: number }
export type HrBackupAsk = { action: 'status' | 'run' } | { action: 'setup'; client_id: string; client_secret: string } | { action: 'connect'; code: string }
export interface HrDeskApi {
  backup(ask: HrBackupAsk): Promise<HrBackup>
  docs(): Promise<HrDoc[]>; addDoc(file: File, v: HrDocInput): Promise<void>; dropDoc(d: HrDoc): Promise<void>; docUrl(d: HrDoc, download?: boolean): Promise<string>
  slips(): Promise<Payslip[]>; saveSlip(id: string | null, v: PayBody & { profile_id: string }): Promise<string>
  /** seen = 화면에서 본 판의 updated_at. false = 잠긴 계정이라 알림은 가지 않음 */
  sendSlip(id: string, seen: string): Promise<boolean>; fixSlip(id: string): Promise<void>; dropSlip(id: string): Promise<void>
  mySlips(): Promise<MyPayslip[]>; seenSlip(id: string): Promise<void>
  firms(): Promise<Firm[]>; saveFirm(f: Firm): Promise<void>
  trainings(): Promise<Training[]>; addTraining(t: Omit<Training, 'id'>): Promise<void>; dropTraining(id: string): Promise<void>
}

export function createHrDeskApi(sb: SupabaseClient): HrDeskApi {
  const ok = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return r.data }
  const box = () => sb.storage.from('hr-files'), rpc = async <T,>(fn: string, args: Record<string, unknown> = {}) => ok(await sb.rpc(fn, args)) as T
  return {
    async backup(body) {
      const { data, error } = await sb.functions.invoke('hr-backup', { body })
      if (!error) return data as HrBackup
      const said = await ((error as { context?: Response }).context?.json() as Promise<{ error?: string }> | undefined)?.catch(() => null)
      throw new ApiError(said?.error ?? '백업 상태를 확인하지 못했습니다.')
    },
    docs: async () => (ok(await sb.from('hr_docs').select('*').order('created_at', { ascending: false })) ?? []) as HrDoc[],
    async addDoc(file, v) {
      if (file.size > 50 * 1024 * 1024) throw new ApiError('파일 하나는 50MB 까지 올릴 수 있습니다.')
      const ext = /\.[A-Za-z0-9]{1,8}$/.exec(file.name)?.[0].toLowerCase() ?? '', path = `${crypto.randomUUID()}${ext}`
      ok(await box().upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false }))
      const r = await sb.from('hr_docs').insert({ ...v, title: v.title.trim() || file.name, file_path: path, file_name: file.name.normalize('NFC'), file_size: file.size, mime: file.type })
      if (r.error) { await box().remove([path]).catch(() => undefined); throw new ApiError(r.error.message) }
    },
    async dropDoc(d) { ok(await sb.from('hr_docs').delete().eq('id', d.id)); await box().remove([d.file_path]).catch(() => undefined) },
    async docUrl(d, download) { const r = await box().createSignedUrl(d.file_path, 600, download ? { download: d.file_name } : undefined); if (r.error || !r.data) throw new ApiError('파일을 열지 못했습니다.'); return r.data.signedUrl },
    slips: async () => (ok(await sb.from('payslips').select('*').order('month', { ascending: false }).limit(600)) ?? []) as Payslip[],
    saveSlip: (p_id, p) => rpc('payslip_save', { p_id, p }), sendSlip: (p_id, p_seen) => rpc('payslip_send', { p_id, p_seen }), fixSlip: p_id => rpc('payslip_fix', { p_id }), dropSlip: p_id => rpc('payslip_drop', { p_id }),
    mySlips: async () => (await rpc<MyPayslip[] | null>('payslips_mine')) ?? [], seenSlip: p_id => rpc('payslip_seen', { p_id }),
    firms: async () => (ok(await sb.from('hr_firms').select('company,extra,office_only,builder,pension,together')) ?? []) as Firm[],
    async saveFirm(f) { const { company, ...v } = f; ok(await sb.from('hr_firms').update({ ...v, updated_at: new Date().toISOString() }).eq('company', company)); ok(await sb.from('hr_firms').update({ together: f.together }).neq('company', company)) },
    trainings: async () => (ok(await sb.from('hr_trainings').select('id,company,duty,done_on,how,people').order('done_on', { ascending: false }).limit(500)) ?? []) as Training[],
    async addTraining(t) { ok(await sb.from('hr_trainings').insert(t)) }, async dropTraining(id) { ok(await sb.from('hr_trainings').delete().eq('id', id)) },
  }
}

/** 체험 모드: 이 화면을 연 동안만 기억함 */
const mem = { docs: [] as HrDoc[], slips: [] as (Payslip & { sent: MyPayslip | null })[], firms: HR_COMPANIES.map(company => ({ company, extra: 0, office_only: false, builder: false, pension: false, together: false })) as Firm[], trainings: [] as Training[] }
export function createDemoHrDeskApi(me: () => string, nameOf: (id: string) => string): HrDeskApi {
  const at = () => new Date().toISOString(), id = () => crypto.randomUUID(), copy = <T,>(v: T): T => structuredClone(v), slip = (i: string) => { const s = mem.slips.find(x => x.id === i); if (!s) throw new ApiError('없는 명세서입니다.'); return s }
  return {
    async backup(a) { if (a.action === 'setup') throw new ApiError('체험 모드에서는 연결할 수 없습니다.'); return { client_id: null, account: null, connected_at: null, ran_at: null, last_error: null, folders: [], done: 0, left: mem.docs.length + mem.slips.filter(s => s.sent).length + mem.trainings.length, failed: 0 } },
    docs: async () => copy(mem.docs), async addDoc(f, v) { mem.docs.unshift({ ...v, title: v.title || f.name, id: id(), file_path: f.name, file_name: f.name, file_size: f.size, mime: f.type, created_at: at() }) },
    async dropDoc(d) { mem.docs = mem.docs.filter(x => x.id !== d.id) }, docUrl: async () => { throw new ApiError('체험 모드에서는 파일을 열 수 없습니다.') },
    slips: async () => copy(mem.slips),
    async saveSlip(i, v) {
      const bad = slipProblem(v); if (bad) throw new ApiError(bad)
      const gross = sumOf(v.pays), cut = sumOf(v.cuts), body = { ...copy(v), gross, cut, net: gross - cut, updated_at: at() }
      if (i) { Object.assign(slip(i), body); return i }
      if (mem.slips.some(s => s.profile_id === v.profile_id && s.company === v.company && s.month === v.month)) throw new ApiError('그 달 명세서가 이미 있습니다.')
      const n = id(); mem.slips.unshift({ ...body, id: n, status: '작성 중', sent: null, sent_at: null, seen_at: null }); return n
    },
    async sendSlip(i) { const s = slip(i); s.status = '보냄'; s.sent_at = at(); s.seen_at = null; const { company, month, pay_on, from_on, to_on, pays, cuts, note, gross, cut, net } = copy(s); s.sent = { id: i, company, month, pay_on, from_on, to_on, pays, cuts, note, gross, cut, net, name: nameOf(s.profile_id), no: null, birthday: null, sent_at: s.sent_at, again: !!s.sent, seen: false }; return true },
    async fixSlip(i) { slip(i).status = '작성 중' }, async dropSlip(i) { if (slip(i).sent) throw new ApiError('한 번 보낸 명세서는 지울 수 없습니다.'); mem.slips = mem.slips.filter(s => s.id !== i) },
    mySlips: async () => copy(mem.slips.filter(s => s.profile_id === me() && s.sent).map(s => ({ ...s.sent!, seen: !!s.seen_at }))), async seenSlip(i) { slip(i).seen_at ??= at() },
    firms: async () => copy(mem.firms), async saveFirm(f) { mem.firms = mem.firms.map(x => x.company === f.company ? copy(f) : { ...x, together: f.together }) },
    trainings: async () => copy(mem.trainings), async addTraining(t) { mem.trainings.unshift({ ...t, id: id() }) }, async dropTraining(i) { mem.trainings = mem.trainings.filter(t => t.id !== i) },
  }
}
