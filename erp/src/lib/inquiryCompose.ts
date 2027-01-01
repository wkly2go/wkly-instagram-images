// 홈페이지 문의에 답장 쓰기 창을 채워 엶 — 누를 때 불러옴 (글 규칙은 lib/inquiryReply.ts)
import type { Api } from './api'
import { inquiryMail } from './inquiryReply'
import { openCompose } from './mailCompose'
import type { Profile } from './types'

export async function openInquiryReply(api: Pick<Api, 'inquiryBrief'>, inquiryId: string, me: Pick<Profile, 'id' | 'name' | 'title'>): Promise<void> {
  const q = await api.inquiryBrief(inquiryId)
  if (!q.email) throw new Error('이 문의에는 메일 주소가 없습니다. 전화로 연락해 주세요.')
  // 답장이면 제목은 메일 쓰기 창이 받은 메일의 것으로 바꿈
  openCompose({ projectId: q.project_id, company: q.site, to: [q.email], ...inquiryMail(q, me), replyMail: q.reply_mail })
}
