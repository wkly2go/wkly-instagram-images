// 회사 자료실 › 보안 문서 (2027-01-01 대표 '승인받은 사람만 별도의 비밀번호를 입력해야 열람할 수 있게') — 규칙은 DB 20270101160000_secure_docs.sql
//  - 비밀번호를 화면 · 저장소 · 기록에 남기지 않는다. 파일은 주소를 만들지 않고 받아서 화면 안에서만 연다
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import { MAX_FILE, docPath, type CompanyDoc, type CompanyName } from './companyRules'

export interface SecureState { allowed: boolean; owner?: boolean; ready?: boolean; /** 열린 시간이 남은 초 */ left?: number; /** 여러 번 틀려 쉬는 초 */ wait?: number; /** 비밀번호를 정한 때 (관리자에게만) */ set_at?: string | null }
export interface SecureDoc { id: string; title: string; note: string; company: CompanyName; file_name: string; file_size: number; mime: string; created_by: string; created_at: string; /** 고치고 지울 수 있는가 */ mine: boolean }
export interface SecureInput { title: string; note: string; company: CompanyName }
export interface SecureLog { id: number; at: string; user_id: string; what: string; title: string }
export interface SecureApi {
  state(): Promise<SecureState>; unlock(pass: string): Promise<SecureState>; lock(): Promise<void>
  setPassword(next: string, now: string): Promise<'정함' | '틀림' | '쉼'>
  people(): Promise<string[]>; allow(user: string, on: boolean): Promise<void>; log(before?: number): Promise<SecureLog[]>
  list(): Promise<SecureDoc[]>; add(file: File, v: SecureInput): Promise<void>; edit(id: string, v: SecureInput): Promise<void>; remove(id: string): Promise<void>
  file(id: string, what: '보기' | '내려받기'): Promise<Blob>
}
/** 목록 · 보기 창은 회사 자료의 부품을 그대로 쓴다 */
export const asDoc = (d: SecureDoc): CompanyDoc => ({ ...d, kind: '자료', category: '보안 문서', file_path: d.id, admin_only: true })
/** 서버가 잠겼거나 승인이 없다고 답했는가 — 화면도 바로 닫는다 */
export const isLocked = (e: unknown) => e instanceof Error && /^(잠겨 있습니다|승인받은 사람만)/.test(e.message)
export const leftText = (sec: number) => (sec >= 60 ? `${Math.ceil(sec / 60)}분 남음` : `${Math.max(0, sec)}초 남음`)

export function createSecureApi(sb: SupabaseClient, me: string): SecureApi {
  const rpc = async <T>(fn: string, args: Record<string, unknown> = {}) => {
    const r = await sb.rpc(fn, args)
    if (r.error) throw new ApiError(r.error.message)
    return r.data as T
  }
  const box = () => sb.storage.from('secure-files'), state = () => rpc<SecureState>('secure_docs_state')
  return {
    // 비밀번호를 넣은 결과는 서버가 바로 답하지 않는다(틀린 횟수를 되돌리는 길을 막으려고) — 상태를 따로 묻는다
    state, async unlock(p) { await rpc('secure_docs_unlock', { p_pass: p }); return state() }, lock: () => rpc('secure_docs_lock'),
    async setPassword(next, now) {
      const was = (await state()).set_at ?? null
      await rpc('secure_docs_password', { p_new: next, p_now: now || null })
      const s = await state()
      return (s.set_at ?? null) !== was ? '정함' : s.wait ? '쉼' : '틀림'
    },
    people: async () => (await rpc<string[] | null>('secure_docs_people')) ?? [], allow: (u, on) => rpc('secure_docs_allow', { p_user: u, p_on: on }), log: before => rpc('secure_docs_log', { p_before: before ?? null }),
    list: () => rpc('secure_docs_list'),
    async add(file, v) {
      if (file.size > MAX_FILE) throw new ApiError('파일 하나는 50MB 까지 올릴 수 있습니다.')
      const path = `${me}/${docPath(true, file.name).split('/')[1]}`
      const up = await box().upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false })
      if (up.error) throw new ApiError('파일을 올리지 못했습니다. 잠겼으면 다시 연 뒤 올려 주세요.')
      try { await rpc('secure_doc_add', { p_path: path, p_title: v.title.trim() || file.name, p_note: v.note, p_company: v.company, p_file_name: file.name, p_mime: file.type || '' }) }
      catch (e) { await box().remove([path]).catch(() => undefined); throw e }
    },
    edit: (id, v) => rpc('secure_doc_edit', { p_id: id, p_title: v.title, p_note: v.note, p_company: v.company }),
    async remove(id) {
      const r = await box().remove([await rpc<string>('secure_doc_get', { p_id: id, p_what: '지우기' })])
      if (r.error) throw new ApiError('파일을 지우지 못했습니다.')
      await rpc('secure_doc_remove', { p_id: id })
    },
    async file(id, what) {
      const r = await box().download(await rpc<string>('secure_doc_get', { p_id: id, p_what: what }))
      if (r.error || !r.data) throw new ApiError('파일을 받지 못했습니다.')
      return r.data
    },
  }
}

/** 체험 모드: 운영에서는 승인 안 됨(탭이 안 보임). 화면 확인은 개발 서버 VITE_COMPANY_HARNESS=1 — 비밀번호는 시험 값 */
export function createDemoSecureApi(): SecureApi {
  const none = async (): Promise<never> => { throw new ApiError('보안 문서는 운영 계정에서만 씁니다.') }
  if (!(import.meta.env?.DEV && import.meta.env?.VITE_COMPANY_HARNESS === '1')) return { state: async () => ({ allowed: false }), unlock: none, lock: async () => undefined, setPassword: none, people: none, allow: none, log: none, list: none, add: none, edit: none, remove: none, file: none }
  let pass = '', until = 0, bad = 0, wait = 0
  const allowed = new Set<string>(), log: SecureLog[] = [], docs: SecureDoc[] = [], files = new Map<string, Blob>()
  const note = (what: string, title = '') => log.unshift({ id: log.length + 1, at: new Date().toISOString(), user_id: 'demo', what, title })
  const sec = (t: number) => Math.max(0, Math.ceil((t - Date.now()) / 1000))
  const state = (): SecureState => ({ allowed: true, owner: true, ready: !!pass, left: sec(until), wait: sec(wait) })
  const save = (f: Blob, name: string, v: SecureInput) => { const id = crypto.randomUUID(); files.set(id, f); docs.unshift({ ...v, title: v.title || name, id, file_name: name, file_size: f.size, mime: f.type, created_by: '', created_at: new Date().toISOString(), mine: true }); note('올림', v.title || name) }
  return {
    state: async () => state(), lock: async () => { until = 0 },
    async unlock(p) {
      if (sec(wait)) return state()
      if (p === pass) { until = Date.now() + 1200_000; bad = 0; note('잠금 풂'); return state() }
      note('비밀번호 틀림'); if (++bad >= 5) { bad = 0; wait = Date.now() + 900_000 }
      return state()
    },
    async setPassword(next, now) { if (pass && !now) throw new ApiError('로그아웃한 뒤 다시 로그인하고, 10분 안에 여기서 정해 주세요.'); if (pass && now !== pass) return '틀림'; pass = next; until = 0; note('비밀번호 정함'); return '정함' },
    people: async () => [...allowed], allow: async (u, on) => { if (on) allowed.add(u); else allowed.delete(u) }, log: async before => (before ? [] : [...log]), list: async () => [...docs],
    add: async (f, v) => save(f, f.name, v), edit: async (id, v) => { Object.assign(docs.find(d => d.id === id)!, v) }, remove: async id => { docs.splice(docs.findIndex(d => d.id === id), 1) },
    file: async (id, what) => { note(what, docs.find(d => d.id === id)?.title); return files.get(id)! },
  }
}
