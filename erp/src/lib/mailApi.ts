// 메일 보내기 통신 (2026-12-31 · 20261231233000_mail_send.sql · 함수 mail-send) — 메일 쓰기 창이나 메일 칸이 처음 부를 때만 불러옴
//  보내기는 사람이 확인 화면에서 누른 것만 · 답을 못 받으면 '보냈다' · '못 보냈다'로 짐작하지 않고 보관함의 상태를 다시 읽음
import type { SupabaseClient } from '@supabase/supabase-js'
import type { DriveIndexFile } from './types'
import { MAIL_FROM, canAttach, type MailCompany, type MailDraft, type MailFile, type MailFileCheck, type MailOut, type MailResult, type SaveMark } from './mailRules'

export type MailOf = { projectId: string } | { clientId: string } | 'mine'

export interface MailSendApi {
  /** 내 임시 저장 (보내지 못한 것 포함 · 최근 것부터) */
  listMailDrafts(): Promise<MailOut[]>
  /** 보낸 메일 가운데 손볼 것 (확인 필요 · 보내지 못함 · 오래 보내는 중) — 이 프로젝트 · 이 거래처, 'mine' 은 어디서 썼든 내가 보낸 것 가운데 갔는지 모르는 것 */
  listMailOutbox(of: MailOf): Promise<MailOut[]>
  getMailDraft(id: string): Promise<MailOut | null>
  /** 다른 창에서 고쳤으면(rev) 거절 · 새 메일은 화면이 정한 번호와 rev 0 (답이 끊겨 다시 저장해도 한 통) */
  saveMailDraft(id: string, rev: number, d: MailDraft, mark: SaveMark): Promise<{ id: string; rev: number }>
  dropMailDraft(id: string): Promise<void>
  checkMailFiles(projectId: string | null, files: Pick<MailFile, 'src' | 'id'>[]): Promise<MailFileCheck[]>
  /** 이미 메일을 주고받았거나 연락처에 있는 주소만 돌려줌 */
  mailKnown(addrs: string[]): Promise<string[]>
  /** 사람이 확인 화면에서 누른 뒤에만 부름 · 던지지 않고 늘 결과를 돌려줌 */
  sendMail(id: string, rev: number, seen: string[]): Promise<MailResult>
  /** 회사 메일함의 보낸 메일에서 찾아봄 (다시 보내지 않음) */
  checkSentMail(id: string): Promise<MailResult>
  /** 답장 받을 사람 (모두에게 답장 · 우리 주소 제외) */
  mailReplyTo(mailId: string): Promise<{ to: string[]; cc: string[]; subject: string }>
  getMailSigns(): Promise<Partial<Record<MailCompany, string>>>
  saveMailSign(company: MailCompany, body: string): Promise<void>
  /** 프로젝트 드라이브에서 최근 고친 문서 (사진 · 영상은 찾기로) */
  recentMailFiles(projectId: string): Promise<DriveIndexFile[]>
}

const STATE: Record<string, MailResult['status']> = { sent: 'sent', 보냄: 'sent', rejected: 'rejected', '보내지 못함': 'rejected', unknown: 'unknown', '확인 필요': 'unknown', '보내는 중': 'unknown' }

export function createSupabaseMailApi(sb: SupabaseClient): MailSendApi {
  const got = <T>({ data, error }: { data: unknown; error: { message: string } | null }): T => {
    if (error) throw new Error(error.message)
    return data as T
  }
  const uid = async () => {
    const id = (await sb.auth.getSession()).data.session?.user.id
    if (!id) throw new Error('로그인이 풀렸습니다. 다시 로그인해 주세요.')
    return id
  }
  const call = async (body: Record<string, unknown>): Promise<{ data?: Record<string, unknown>; refused?: string; lost?: boolean; said?: string }> => {
    const { data, error } = await sb.functions.invoke('mail-send', { body })
    if (!error) return data && typeof data === 'object' ? { data: data as Record<string, unknown> } : { lost: true }
    const res = (error as { context?: Response }).context
    const said = (await res?.json?.().catch(() => null)) as Record<string, unknown> | null | undefined
    if (said && STATE[String(said.status)]) return { data: said }
    // 함수가 한국어로 말한 까닭은 5xx 여도 그대로 보여 줌 (보낸 결과를 정하는 데는 쓰지 않음)
    const why = typeof said?.error === 'string' && /[가-힣]/.test(said.error) ? said.error : undefined
    return res && res.status >= 400 && res.status < 500 && why ? { refused: why } : { lost: true, said: why }
  }
  const row = async (id: string) => got<MailOut | null>(await sb.from('mail_outbox').select('*').eq('id', id).maybeSingle())
  /** 함수의 답 → 결과. 답이 끊겼으면 보관함 상태로: 아직 '작성 중'이어도 보내기 요청이 뒤늦게 닿을 수 있으니,
   *  저장 번호를 하나 올려(늦은 요청은 번호가 달라 거절됨) 막은 뒤에만 '보내지 않았다'고 말함 */
  const result = async (id: string, r: Awaited<ReturnType<typeof call>>, rev?: number): Promise<MailResult> => {
    const st = STATE[String(r.data?.status)]
    const said = r.data?.error ?? r.data?.message
    if (st && st !== 'rejected') return { status: st, error: said ? String(said) : undefined }
    // '못 보냄'은 보관함으로 한 번 더 확인 — 다른 창에서 먼저 보낸 메일에 '다시 보내기'가 뜨지 않게
    const now = await row(id).catch(() => null)
    if (now?.status === '보냄') return { status: 'sent' }
    if (now?.status === '보내는 중' || now?.status === '확인 필요') return { status: 'unknown', error: said ? String(said) : r.refused }
    if (st) return { status: st, error: said ? String(said) : '보내지 못했습니다.' }
    if (r.refused && (now?.status === '작성 중' || now?.status === '보내지 못함')) return { status: 'rejected', error: r.refused }
    if (now?.status === '보내지 못함') return { status: 'rejected', error: now.error ?? '보내지 못했습니다.' }
    if (now?.status === '작성 중') {
      const said = r.data ? '나가지 않은 메일입니다. 이어서 쓰고 다시 보낼 수 있습니다.' : r.said ?? '서버에 닿지 못해 보내지 않았습니다. 연결을 확인하고 다시 눌러 주세요.'
      if (rev != null && now.rev !== rev) return { status: 'rejected', error: said } // 이미 번호가 달라 늦은 요청이 지나가지 못함
      try {
        return { status: 'rejected', error: said, rev: got<{ rev: number }>(await sb.rpc('mail_draft_save', { p_id: id, p_rev: now.rev, p: {} })).rev }
      } catch { /* 막지 못했으면 모름 */ }
    }
    return { status: 'unknown', error: r.refused ?? r.said }
  }
  return {
    async listMailDrafts() {
      return got<MailOut[]>(await sb.from('mail_outbox').select('*').eq('author_id', await uid()).in('status', ['작성 중', '보내지 못함']).order('updated_at', { ascending: false }).limit(40))
    },
    async listMailOutbox(of) {
      const q = sb.from('mail_outbox').select('*').in('status', of === 'mine' ? ['확인 필요', '보내는 중'] : ['확인 필요', '보내지 못함', '보내는 중']).order('updated_at', { ascending: false }).limit(20)
      return got<MailOut[]>(await (of === 'mine' ? q.eq('author_id', await uid()) : 'projectId' in of ? q.eq('project_id', of.projectId) : q.eq('client_id', of.clientId)))
    },
    getMailDraft: row,
    async saveMailDraft(id, rev, d, mark) {
      return got<{ id: string; rev: number }>(await sb.rpc('mail_draft_save', { p_id: id, p_rev: rev, p: { ...d, save_win: mark.win, save_seq: mark.seq } }))
    },
    async dropMailDraft(id) {
      got(await sb.rpc('mail_draft_drop', { p_id: id }))
    },
    async checkMailFiles(projectId, files) {
      return files.length ? got<MailFileCheck[]>(await sb.rpc('mail_files_check', { p_project: projectId, p_files: files })) ?? [] : []
    },
    async mailKnown(addrs) {
      return addrs.length ? got<string[]>(await sb.rpc('mail_known', { p_addrs: addrs })) ?? [] : []
    },
    async sendMail(id, rev, seen) {
      return result(id, await call({ action: 'send', id, rev, seen, from: MAIL_FROM }).catch(() => ({ lost: true })), rev)
    },
    async checkSentMail(id) {
      return result(id, await call({ action: 'check', id }).catch(() => ({ lost: true })))
    },
    async mailReplyTo(mailId) {
      const r = await call({ action: 'reply', mail_id: mailId })
      const d = r.data as { to?: string[]; cc?: string[]; subject?: string } | undefined
      if (!d?.to) throw new Error(r.refused ?? r.said ?? '답장 받을 사람을 읽지 못했습니다.')
      return { to: d.to, cc: d.cc ?? [], subject: d.subject ?? '' }
    },
    async getMailSigns() {
      const rows = got<{ company: MailCompany; body: string }[]>(await sb.from('mail_signs').select('company,body').eq('profile_id', await uid()))
      return Object.fromEntries(rows.map(r => [r.company, r.body]))
    },
    async saveMailSign(company, body) {
      got(await sb.from('mail_signs').upsert({ profile_id: await uid(), company, body }))
    },
    async recentMailFiles(projectId) {
      const rows = got<DriveIndexFile[]>(await sb.from('drive_index').select('id,project_id,name,mime_type,parent_id,path,url,icon_url,size,modified_at,modified_by').eq('project_id', projectId).neq('mime_type', 'application/vnd.google-apps.folder').not('mime_type', 'like', 'image/%').not('mime_type', 'like', 'video/%').order('modified_at', { ascending: false, nullsFirst: false }).limit(40))
      return rows.filter(f => canAttach(f.mime_type))
    },
  }
}
