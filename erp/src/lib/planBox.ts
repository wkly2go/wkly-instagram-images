// 회사 자료실 › 사업계획서 폴더 잠금 (2027-01-02 대표 '사업계획서를 보안폴더로 만들어 … 직원들은 별도의 승인을 받아 1회용 비번을 받아서 접근하고') — 규칙은 DB 20270102010000_plan_folder_lock.sql
//  - 잠금 · 승인 · 번호 · 열린 시간 · 기록은 모두 서버가 확인한다. 번호는 승인한 화면에 한 번 보일 뿐 저장소 · 기록 · 알림에 남기지 않는다
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'

export type AskStatus = '대기' | '승인' | '거절' | '거둠' | '취소'
export interface PlanState {
  allowed: boolean; owner?: boolean; /** 관리자: 기다리는 신청 수 */ waiting?: number
  status?: AskStatus | null; at?: string | null; reason?: string | null; /** 아직 쓰지 않은 번호의 기한 */ code_until?: string | null
  /** 열린 시간이 남은 초 */ left?: number; fails?: number; /** 여러 번 틀려 쉬는 초 */ wait?: number
}
export interface PlanAsk { id: string; user_id: string; reason: string; at: string; status: AskStatus; docs: string[]; decided_at: string | null; code_until: string | null; used_at: string | null; left: number }
export interface PlanDoc { id: string; title: string; /** 쪽수 (null = 파일이 바뀌어 다시 승인해야 함) */ n: number | null }
export interface PlanLog { id: number; at: string; user_id: string; what: string; title: string }
export interface PlanPages { dir: string; n: number; ratio: number }
export interface PlanBoxApi {
  state(): Promise<PlanState>; ask(reason: string): Promise<void>; cancel(): Promise<void>; open(code: string): Promise<PlanState>
  docs(): Promise<PlanDoc[]>; view(doc: string): Promise<PlanPages>; page(dir: string, n: number): Promise<Blob>; note(what: '캡처 키 누름' | '인쇄 누름', doc: string): Promise<void>
  asks(): Promise<PlanAsk[]>; decide(id: string, ok: boolean, docs?: string[]): Promise<string | null>; revoke(id: string): Promise<void>; log(before?: number): Promise<PlanLog[]>
  /** 팀원에게 보일 쪽 그림 (관리자) */
  pages(): Promise<{ doc_id: string; source_path: string }[]>; putPage(dir: string, n: number, jpg: Blob): Promise<void>; savePages(doc: string, source: string, p: PlanPages): Promise<void>; sweep(): Promise<void>
  /** 팀 공개로 올라와 있던 파일을 관리자만 읽는 자리로 */
  seal(doc: { id: string; file_path: string }, to: string): Promise<void>
  /** 편집안의 제안 일정 글만 (제작실 일정 화면) */
  news(): Promise<string | null>; saveNews(text: string): Promise<void>
}

export function createPlanBoxApi(sb: SupabaseClient): PlanBoxApi {
  const rpc = async <T>(fn: string, args: Record<string, unknown> = {}) => {
    const r = await sb.rpc('planbox_' + fn, args)
    if (r.error) throw new ApiError(r.error.message)
    return r.data as T
  }
  const box = () => sb.storage.from('secure-files'), state = () => rpc<PlanState>('state'), at = (dir: string, n: number) => `pages/${dir}/${n}.jpg`
  return {
    // 번호를 넣은 결과는 서버가 바로 답하지 않는다(틀린 횟수를 되돌리는 길을 막으려고) — 상태를 따로 묻는다
    state, async open(p_code) { await rpc('open', { p_code }); return state() },
    ask: p_reason => rpc('ask', { p_reason }), cancel: () => rpc('cancel'), docs: () => rpc('docs'), view: p_doc => rpc('view', { p_doc }), note: (p_what, p_doc) => rpc('note', { p_what, p_doc }),
    async page(dir, n) {
      const r = await box().download(at(dir, n), {}, { cache: 'no-store' })
      if (r.error || !r.data) throw new ApiError('쪽을 불러오지 못했습니다.')
      return r.data
    },
    asks: () => rpc('asks'), decide: (p_id, p_ok, p_docs = []) => rpc('decide', { p_id, p_ok, p_docs }), revoke: p_id => rpc('revoke', { p_id }), log: before => rpc('log', { p_before: before ?? null }),
    pages: () => rpc('pages'),
    async putPage(dir, n, jpg) { const r = await box().upload(at(dir, n), jpg, { contentType: 'image/jpeg', cacheControl: '0', upsert: false }); if (r.error) throw new ApiError('보여 줄 그림을 올리지 못했습니다. 다시 눌러 주세요.') },
    savePages: (p_doc, p_source, p) => rpc('pages_save', { p_doc, p_source, p_dir: p.dir, p_n: p.n, p_ratio: p.ratio }),
    async sweep() { const old = await rpc<string[] | null>('pages_stale'); if (old?.length) await box().remove(old) },
    async seal(doc, to) {
      const files = sb.storage.from('company-files'), f = await files.download(doc.file_path)
      if (f.error || !f.data) throw new ApiError('파일을 받지 못했습니다.')
      const up = await files.upload(to, f.data, { contentType: f.data.type || 'application/octet-stream', upsert: false })
      if (up.error) throw new ApiError(up.error.message)
      // 그 사이 파일이 바뀌었으면 손대지 않는다. 드라이브에 있던 사본은 지우지 않고 그대로 둔다
      const r = await sb.from('company_docs').update({ admin_only: true, file_path: to, drive_file_id: null, drive_url: null, updated_at: new Date().toISOString() }).eq('id', doc.id).eq('file_path', doc.file_path).select('id')
      if (r.error || !r.data?.length) { await files.remove([to]).catch(() => undefined); throw new ApiError(r.error?.message ?? '그 사이 자료가 바뀌었습니다.') }
      const gone = await files.remove([doc.file_path])
      if (gone.error) throw new ApiError('예전 파일을 지우지 못했습니다.')
    },
    news: () => rpc('news'), saveNews: p_text => rpc('news_save', { p_text }),
  }
}

/** 체험 모드: 운영에서는 아무 일도 하지 않음. 화면 확인은 개발 서버 VITE_COMPANY_HARNESS=1 (지어낸 [시험] 그림 · 상태는 이 탭에만) */
export function createDemoPlanBoxApi(owner: boolean): PlanBoxApi {
  const none = async (): Promise<never> => { throw new ApiError('사업계획서 열람은 운영 계정에서만 됩니다.') }
  if (!(import.meta.env?.DEV && import.meta.env?.VITE_COMPANY_HARNESS === '1')) return { state: async () => ({ allowed: false }), ask: none, cancel: none, open: none, docs: none, view: none, page: none, note: none, asks: none, decide: none, revoke: none, log: none, pages: none, putPage: none, savePages: none, sweep: none, seal: none, news: async () => null, saveNews: none }
  const KEY = 'wkly-plan-demo', BOSS = '00000000-0000-4000-8000-000000000001', STAFF = '00000000-0000-4000-8000-000000000002', iso = (ms = 0) => new Date(Date.now() + ms).toISOString()
  interface Box { asks: (PlanAsk & { code?: string; until?: number })[]; log: PlanLog[]; bad: number; titles: Record<string, string> }
  const get = (): Box => JSON.parse(sessionStorage.getItem(KEY) ?? 'null') ?? { asks: [], log: [], bad: 0, titles: {} }
  const put = (f: (b: Box) => void) => { const b = get(); f(b); sessionStorage.setItem(KEY, JSON.stringify(b)) }
  const log = (b: Box, what: string, title = '') => b.log.unshift({ id: b.log.length + 1, at: iso(), user_id: owner ? BOSS : STAFF, what, title })
  const sec = (t?: number) => Math.max(0, Math.ceil(((t ?? 0) - Date.now()) / 1000)), mine = (b: Box) => b.asks[0]
  const state = async (): Promise<PlanState> => {
    const b = get(), a = mine(b)
    return owner ? { allowed: true, owner, waiting: b.asks.filter(x => x.status === '대기').length } : { allowed: true, owner, status: a?.status, at: a?.at, reason: a?.reason, code_until: a?.code_until, left: sec(a?.until), fails: b.bad, wait: 0 }
  }
  return {
    state, cancel: async () => put(b => { mine(b).status = '취소' }),
    ask: async reason => put(b => { b.asks.unshift({ id: crypto.randomUUID(), user_id: STAFF, reason, at: iso(), status: '대기', docs: [], decided_at: null, code_until: null, used_at: null, left: 0 }); log(b, '열람 신청') }),
    async open(code) { put(b => { const a = mine(b); if (a?.code && a.code === code.replace(/\D/g, '')) { a.code = undefined; a.code_until = null; a.used_at = iso(); a.until = Date.now() + 3600_000; b.bad = 0; log(b, '비밀번호로 열기') } else { b.bad++; log(b, '비밀번호 틀림') } }); return state() },
    docs: async () => { const b = get(); return mine(b).docs.map((id, i) => ({ id, title: b.titles[id] ?? id, n: 12 + i })) },
    view: async id => { put(b => log(b, '보기', b.titles[id] ?? id)); return { dir: 'x', n: 12, ratio: 0.5625 } },
    async page(_, n) {
      const c = document.createElement('canvas'), g = c.getContext('2d')!
      c.width = 1400; c.height = 788; g.fillStyle = '#fff'; g.fillRect(0, 0, 1400, 788); g.fillStyle = '#333'; g.font = '700 60px sans-serif'; g.fillText(`[시험] 지어낸 ${n}쪽`, 90, 170); g.fillStyle = '#ddd'; for (let i = 0; i < 6; i++) g.fillRect(90, 260 + i * 70, 1220 - i * 110, 30)
      return new Promise(ok => c.toBlob(x => ok(x!), 'image/jpeg'))
    },
    note: async what => put(b => log(b, what)), asks: async () => get().asks.filter(a => a.status !== '취소').map(a => ({ ...a, left: sec(a.until) })),
    async decide(id, ok, docs = []) {
      const code = ok ? String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e8).padStart(8, '0') : undefined
      put(b => { Object.assign(b.asks.find(a => a.id === id)!, { status: ok ? '승인' : '거절', docs, decided_at: iso(), code, code_until: ok ? iso(86400_000) : null, used_at: null, until: 0 }); log(b, ok ? '열람 승인' : '신청 돌려보냄') })
      return code ?? null
    },
    revoke: async id => put(b => { Object.assign(b.asks.find(a => a.id === id)!, { status: '거둠', code: undefined, code_until: null, until: 0 }); log(b, '승인 거둠') }), log: async before => (before ? [] : get().log),
    pages: async () => [], putPage: async () => undefined, savePages: async id => put(b => { b.titles[id] = id }), sweep: async () => undefined, seal: none, news: async () => null, saveNews: async () => undefined,
  }
}
