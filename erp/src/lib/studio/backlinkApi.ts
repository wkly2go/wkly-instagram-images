// 백링크 기사 통신 (DB 20261225220000_backlink_articles · 서버 함수 backlink-writer)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { Check, Fact, LinkState, Outlet } from '../../../supabase/functions/backlink-writer/rules.ts'

export type OutletState = '신청 전' | '신청함' | '활동' | '쉼' | '유료라 멈춤'
export const OUTLET_STATES: OutletState[] = ['신청 전', '신청함', '활동', '쉼', '유료라 멈춤']
export interface BacklinkOutlet extends Outlet { sort: number; state: OutletState; state_at: string; apply_url: string; apply_note: string; before_post: string }
export interface BacklinkRule { id: string; sort: number; part: string; title: string; body: string; how: '글쓰기 지침' | '자동 검사' | '사람 확인'; source_name: string; source_url: string; checked_on: string; active: boolean }
export type BacklinkStatus = '쓰는 중' | '확인 대기' | '고칠 것' | '승인' | '게시함' | '내림' | '실패'
export interface BacklinkArticle {
  id: string; outlet: Outlet['key']; status: BacklinkStatus; lang: Outlet['lang']; area: string; sources: Pick<Fact, 'url' | 'title' | 'end'>[]; link_url: string
  title: string; body: string; korean: string; checks: Check[]; request: string; error: string | null
  /** 없으면 자동 */ created_by: string | null; approved_by: string | null; approved_at: string | null; posted_url: string | null; posted_at: string | null
  link_state: LinkState | null; link_checked_at: string | null; created_at: string; updated_at: string
}
export interface BacklinkState { on: boolean; may: boolean; info: { ran_at: string; stop: string | null } | null }
export interface BacklinkApi {
  backlinkState(): Promise<BacklinkState | null>
  listBacklinks(): Promise<BacklinkArticle[]>
  listBacklinkOutlets(): Promise<BacklinkOutlet[]>
  listBacklinkRules(): Promise<BacklinkRule[]>
  /** 관리자만 */
  switchBacklinks(on: boolean): Promise<void>
  /** 새 글을 쓰기 시작하고 그 번호를 돌려준다. 다 쓰는 데 1~3분 */
  writeBacklink(outlet: string): Promise<string>
  reviseBacklink(id: string, note: string): Promise<void>
  saveBacklink(id: string, d: { title: string; body: string; korean: string }): Promise<void>
  approveBacklink(id: string): Promise<void>
  postBacklink(id: string, url: string): Promise<LinkState>
  lookBacklink(id: string): Promise<LinkState>
  dropBacklink(id: string): Promise<void>
  setBacklinkOutlet(key: string, state: OutletState): Promise<void>
  addBacklinkRule(title: string, body: string): Promise<void>
  setBacklinkRule(id: string, active: boolean): Promise<void>
}
/** 먼저 볼 것부터 */
export const sortBacklinks = (list: BacklinkArticle[]) => {
  const rank: Record<BacklinkStatus, number> = { '확인 대기': 0, '고칠 것': 1, 승인: 2, '쓰는 중': 3, 실패: 4, 게시함: 5, 내림: 6 }
  return [...list].sort((a, b) => rank[a.status] - rank[b.status] || b.created_at.localeCompare(a.created_at))
}

export function createSupabaseBacklinkApi(sb: SupabaseClient): BacklinkApi {
  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(e.message) }
  const call = async <T = unknown>(body: Record<string, unknown>): Promise<T> => {
    const { data, error } = await sb.functions.invoke('backlink-writer', { body })
    if (!error) return data as T
    const said = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null | undefined
    throw new ApiError(said?.error ?? '연결하지 못했습니다. 잠시 뒤 다시 해 주세요.')
  }
  return {
    async backlinkState() { const r = await sb.rpc('backlink_desk'); fail(r.error); return r.data as BacklinkState | null },
    async listBacklinks() {
      const r = await sb.from('backlink_articles').select('id,outlet,status,lang,area,sources,link_url,title,body,korean,checks,request,error,created_by,approved_by,approved_at,posted_url,posted_at,link_state,link_checked_at,created_at,updated_at').order('created_at', { ascending: false }).limit(120)
      fail(r.error); return (r.data ?? []) as BacklinkArticle[]
    },
    async listBacklinkOutlets() { const r = await sb.from('backlink_outlets').select('*').order('sort'); fail(r.error); return (r.data ?? []) as BacklinkOutlet[] },
    async listBacklinkRules() { const r = await sb.from('backlink_rules').select('*').order('sort').order('created_at'); fail(r.error); return (r.data ?? []) as BacklinkRule[] },
    async switchBacklinks(on) { fail((await sb.rpc('backlink_switch', { p_on: on })).error) },
    async writeBacklink(outlet) { return (await call<{ id: string }>({ action: 'write', outlet })).id },
    async reviseBacklink(id, note) { await call({ action: 'revise', id, note }) },
    async saveBacklink(id, d) { await call({ action: 'save', id, ...d }) },
    async approveBacklink(id) { await call({ action: 'approve', id }) },
    async postBacklink(id, url) { return (await call<{ state: LinkState }>({ action: 'posted', id, url })).state },
    async lookBacklink(id) { return (await call<{ state: LinkState }>({ action: 'look', id })).state },
    async dropBacklink(id) { await call({ action: 'drop', id }) },
    async setBacklinkOutlet(key, state) { fail((await sb.rpc('backlink_outlet_state', { p_key: key, p_state: state })).error) },
    async addBacklinkRule(title, body) { fail((await sb.rpc('backlink_rule_add', { p_title: title, p_body: body })).error) },
    async setBacklinkRule(id, active) { fail((await sb.rpc('backlink_rule_active', { p_id: id, p_active: active })).error) },
  }
}
