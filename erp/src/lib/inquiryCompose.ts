// 홈페이지 문의에 답장 쓰기 창을 채워 엶
import type { Api } from './api'
import { openCompose } from './mailCompose'
import type { Profile } from './types'

export async function openInquiryReply(api: Pick<Api, 'inquiryBrief'>, inquiryId: string, _me: Pick<Profile, 'id' | 'name' | 'title'>): Promise<void> {
  const q = await api.inquiryBrief(inquiryId)
  openCompose({ projectId: q.project_id, company: q.site, to: q.email ? [q.email] : [], ...(q.reply_mail ? { replyMail: q.reply_mail } : {}) })
}
