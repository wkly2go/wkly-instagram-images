// 메일 쓰기 창 여는 곳 (2026-12-31 '인트라넷에서 메일 보내기') — 어느 화면에서나 openCompose({...}) 한 번.
//  첫 화면 묶음에 드는 파일이라 작게 둠 · 창 자체(components/MailCompose.tsx)는 처음 열 때 불러옴
import type { MailCompany, MailFileRef } from './mailRules'

export interface ComposeOpts {
  projectId?: string | null
  clientId?: string | null
  company?: MailCompany
  /** 받는 사람 (비우면 프로젝트에 연결한 담당자) · 답장이면 회사 메일함에서 읽기 전까지 보일 주소 */
  to?: string[]
  cc?: string[]
  subject?: string
  body?: string
  files?: MailFileRef[]
  /** 답장할 메일 (mail_index id) */
  replyMail?: string | null
  /** 임시 저장한 메일 이어서 쓰기 */
  draftId?: string | null
  /** 처음 고를 글 틀 (lib/mailRules.ts STARTERS 의 key) */
  start?: string
}

let now: { n: number; opts: ComposeOpts } | null = null
let n = 0
const listeners = new Set<() => void>()
const set = (v: typeof now) => {
  now = v
  listeners.forEach(l => l())
}
export const openCompose = (opts: ComposeOpts) => set({ n: ++n, opts })
export const closeCompose = () => set(null)
export const composeNow = () => now
export const onCompose = (cb: () => void) => {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}
