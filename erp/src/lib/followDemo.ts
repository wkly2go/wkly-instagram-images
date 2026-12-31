// 체험 모드: 보낸 견적 · 문의 답장 · 마감 · 준공 현장 — 서버 규칙(20261231239000 · 20261231240000)과 같은 모양 · 자료는 모두 지어낸 [시험]
import type { CloseFacts, DoneSite, FollowApi, InquiryBrief, QuoteFollow } from './followApi'
import type { CollabRoom, DriveIndexFile, DrawingPin, InquiryThread, MailItem, Project, WebInquiry } from './types'
import type { ProjectDocument } from './'

export interface FollowDemoDeps {
  me: () => string
  projects: () => Project[]
  saveProject: (p: Partial<Project> & { id?: string }) => Promise<Project>
  drive: (projectId: string) => Promise<DriveIndexFile[]>
  docs: (projectId: string) => ProjectDocument[]
  pins: () => DrawingPin[]
  rooms: (projectId: string) => Promise<CollabRoom[]>
  mails: () => MailItem[]
}
const HOUR = 3_600_000
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString()
const OPEN = ['문의', '제안 · 견적', '견적 제출']

/** 지어낸 문의 세 건: 새 문의 · 고객이 다시 물음 · 회신 대기 */
export const DEMO_INQUIRIES: WebInquiry[] = [
  { id: 'demo-inq', site: 'TW', site_name: '더위클리', kind: '문의', category: '팝업스토어 대행 문의', org_type: '브랜드', submitted_at: ago(3), brand: '[시험] 새벽상점', title: '인터뷰 광고 문의', detail: '이름: 김새벽\n목적: 신제품 출시 팝업\n기간·오픈: 3월 초 2주\n메모: 성수 쪽을 보고 있습니다.', email: 'hello@dawn-shop.example', phone: '010-0000-0000', newsletter: false, utm_source: null, utm_campaign: null, is_ad: false, status: '신규', memo: null, project_id: null },
  { id: 'demo-inq-2', site: 'AR', site_name: '아트리어', kind: '문의', category: '쇼룸', org_type: '기업', submitted_at: ago(60), brand: '[시험] 온결가구', title: '공간 문의', detail: '쇼룸 리뉴얼을 준비하고 있습니다. 면적은 40평입니다.', email: 'space@ongyeol.example', phone: null, newsletter: false, utm_source: null, utm_campaign: null, is_ad: false, status: '응대 완료', memo: null, project_id: null },
  { id: 'demo-inq-3', site: 'TW', site_name: '더위클리', kind: '문의', category: '공간 대관 문의', org_type: '브랜드', submitted_at: ago(110), brand: '[시험] 모아잡화', title: '인터뷰 광고 문의', detail: '4월 첫째 주 대관 가능한 공간이 있을까요?', email: 'moa@moa-goods.example', phone: null, newsletter: false, utm_source: null, utm_campaign: null, is_ad: false, status: '응대 완료', memo: null, project_id: null },
]
const thread = (inquiry_id: string, p: Partial<InquiryThread>): InquiryThread => ({ inquiry_id, state: '미응대', thread_id: null, first_out_at: null, last_out_at: null, last_in_at: null, last_in_subject: null, last_in_snippet: null, in_count: 0, out_count: 0, quote_asked: false, unread: false, alerted_at: null, updated_at: ago(0.1), ...p })
export const DEMO_THREADS: InquiryThread[] = [
  thread('demo-inq-2', { state: '우리 답 필요', thread_id: 'demo-t2', first_out_at: ago(50), last_out_at: ago(50), last_in_at: ago(20), last_in_subject: 'Re: [시험] 쇼룸 문의', last_in_snippet: '다음 주에 통화 가능하실까요?', in_count: 1, out_count: 1, unread: true }),
  thread('demo-inq-3', { state: '회신 대기', thread_id: 'demo-t3', first_out_at: ago(98), last_out_at: ago(98), in_count: 0, out_count: 1 }),
]
const sentTo = (mails: MailItem[], email: string | null) => !!email && mails.some(m => (m.to_addr ?? '').toLowerCase().includes(email.toLowerCase()))
/** 이번에 답장을 보낸 문의는 '응대 완료 · 회신 대기'로 */
export function demoInquiryRows(mails: MailItem[]): { list: WebInquiry[]; threads: InquiryThread[] } {
  const done = new Set(DEMO_INQUIRIES.filter(q => sentTo(mails, q.email)).map(q => q.id))
  return {
    list: DEMO_INQUIRIES.map(q => (done.has(q.id) ? { ...q, status: '응대 완료' } : { ...q })),
    threads: DEMO_INQUIRIES.flatMap(q => {
      const t = DEMO_THREADS.find(x => x.inquiry_id === q.id)
      return done.has(q.id) ? [{ ...(t ?? thread(q.id, { thread_id: `demo-${q.id}`, first_out_at: ago(0) })), state: '회신 대기' as const, last_out_at: ago(0), out_count: (t?.out_count ?? 0) + 1 }] : t ? [t] : []
    }),
  }
}

/** 제안 · 견적 단계의 첫 프로젝트에 여드레 전에 보낸 견적이 있는 것으로 */
export function demoQuote(d: Pick<FollowDemoDeps, 'projects' | 'mails'>): { project: Project; quote: QuoteFollow } | null {
  const p = d.projects().find(x => x.status === '제안 · 견적') ?? d.projects().find(x => x.status === '문의')
  if (!p) return null
  const again = d.mails().find(m => m.project_ids?.includes(p.id) && /확인 부탁|견적|제안/.test(m.subject ?? ''))
  return { project: p, quote: { kind: '견적서', sent_at: ago(8 * 24), last_at: again?.sent_at ?? ago(8 * 24), mail_id: null, who: '[시험] 정민지', answered: false } }
}

export function createFollowDemo(d: FollowDemoDeps): FollowApi {
  const off = new Set<string>()
  const project = (id: string) => { const p = d.projects().find(x => x.id === id); if (!p) throw new Error('없는 프로젝트입니다.'); return p }
  const brief = (id: string): WebInquiry => { const q = DEMO_INQUIRIES.find(x => x.id === id); if (!q) throw new Error('없는 문의입니다.'); return q }
  return {
    async projectQuoteFollow(id) {
      const q = demoQuote(d)
      return q && q.project.id === id && OPEN.includes(q.project.status) ? q.quote : null
    },
    async saveDeal(id, result, reason, note) {
      const p = project(id)
      await d.saveProject({ id, status: result === '수주' ? (p.status === '완료' ? p.status : '진행') : 'NIC' } as Partial<Project>)
      await d.saveProject({ id, deal_result: result, deal_reason: reason?.trim() || null, deal_note: note?.trim() || null, deal_at: new Date().toISOString() } as Partial<Project>)
    },
    async inquiryBrief(id): Promise<InquiryBrief> {
      const q = brief(id)
      const t = demoInquiryRows(d.mails()).threads.find(x => x.inquiry_id === id)
      return { id, site: q.site, brand: q.brand, email: q.email, person: q.detail?.match(/^이름: (.+)$/m)?.[1] ?? null, category: q.category, detail: q.detail, fields: id === 'demo-inq-2' ? { '공간 유형': '쇼룸', '희망 시기': '미정' } : {}, submitted_at: q.submitted_at, project_id: q.project_id ?? null, project_name: d.projects().find(p => p.id === q.project_id)?.name ?? null, state: t?.state ?? '미응대', last_out_at: t?.last_out_at ?? null, reply_mail: null }
    },
    async inquiryProject(id) {
      const q = brief(id)
      if (q.project_id) return q.project_id
      const p = await d.saveProject({ name: `${q.brand} · ${q.category}`, division: q.site, status: '문의', owner_id: d.me(), description: q.detail } as Partial<Project>)
      q.project_id = p.id
      return p.id
    },
    async closeoutFacts(id): Promise<CloseFacts> {
      const files = (await d.drive(id)).filter(f => f.project_id === id && f.path && !/(참고|레퍼런스|reference)/i.test(`${f.path}/${f.name}`))
      const media = files.filter(f => /^(image|video)\//.test(f.mime_type ?? ''))
      return {
        photos: media.filter(f => /준공/.test(f.path!)).length, site: media.filter(f => /현장|시공/.test(f.path!)).length,
        contract: !!project(id).contract_file_url || d.docs(id).some(x => x.kind === '계약서' && x.status !== '폐기') || files.some(f => /(^|\/)04\.\s*계약서(\/|$)/.test(f.path!)),
        pins: d.pins().filter(x => x.project_id === id && x.status === '열림').length,
        rooms: (await d.rooms(id)).filter(r => !r.closed_at).map(r => ({ id: r.id, title: r.title })),
      }
    },
    async doneSites(): Promise<DoneSite[]> {
      return ([
        { id: 'demo-site-1', name: '[시험] 밀크티 브랜드 성수 팝업', category: '팝업', scope: '팝업스토어 설계와 시공', start: '2026-10-02', end: '2026-10-28', place: '서울 성동구', photos: 24, folder: null },
        { id: 'demo-site-2', name: '[시험] 문구 브랜드 연말 전시', category: '팝업', scope: '전시 연출', start: '2026-11-20', end: '2026-12-14', place: '서울 마포구', photos: 11, folder: null },
      ] as DoneSite[]).filter(s => !off.has(s.id))
    },
    async skipDoneSite(id, on) { if (on) off.add(id); else off.delete(id) },
  }
}
