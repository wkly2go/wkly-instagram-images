import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError, type Api } from '../api'
import type { PostMedia } from '../contentReview'
import { parseNewsPlan, type NewsEvent } from './newsSchedule'
import type { Article, Decision, Draft, Head, NewsLog, Package, Progress } from './newsDesk'
import type { StoryDoc } from './story'

export interface NewsApi {
  list(): Promise<{ events: NewsEvent[]; articles: Head[] }>
  get(id: string): Promise<{ article: Article; log: NewsLog[] }>
  saveEvent(e: NewsEvent): Promise<NewsEvent>
  create(story: string, doc: StoryDoc | null, event: NewsEvent | null): Promise<string>
  change(a: Head, action: Decision, data: Draft | (Draft & Package) | { note: string; independent: boolean }): Promise<void>
  status(id: string): Promise<Progress>
  release(a: Head): Promise<void>
  confirm(id: string, url: string): Promise<void>
  retry(id: string, service: PostMedia): Promise<void>
  hold(id: string, reason: string): Promise<void>
  resume(id: string): Promise<void>
  follow(id: string, kind: string, note: string): Promise<void>
}
export function createNewsApi(sb: SupabaseClient): NewsApi {
  const ok = <T>(r: { error: { message: string } | null; data: unknown }): T => {
    if (r.error) throw new ApiError(r.error.message)
    return r.data as T
  }
  const rpc = async <T = void>(name: string, data: Record<string, unknown>) => ok<T>(await sb.rpc('news_' + name, data))
  return {
    async list() {
      if (!await rpc<boolean>('member', {})) throw new ApiError('취재 기록은 제작 담당자와 검수자만 볼 수 있습니다.')
      const [a, e] = await Promise.all([
        sb.from('news_articles').select('id,story_id,title,status,revision,created_by,updated_by,updated_at,publish_at').order('updated_at', { ascending: false }).limit(500),
        sb.from('news_events').select('*').order('starts_at', { ascending: false }).limit(1000),
      ])
      return { articles: ok<Head[]>(a), events: ok<NewsEvent[]>(e) }
    },
    async get(id) {
      const [a, logs] = await Promise.all([
        sb.from('news_articles').select('*').eq('id', id).single(),
        sb.from('news_log').select('id,revision,actor,action,note,at').eq('article_id', id).order('id', { ascending: false }).limit(100),
      ])
      return { article: ok<Article>(a), log: ok<NewsLog[]>(logs) }
    },
    saveEvent: e => rpc('save_event', { p_event: e }),
    create: (story, doc, event) => rpc('create', { p_story: story, p_doc: doc, p_event: event }),
    change: (a, action, data) => rpc('change', { p_id: a.id, p_revision: a.revision, p_action: action, p_data: data }),
    status: id => rpc('status', { p_id: id }),
    release: a => rpc('release', { p_id: a.id, p_revision: a.revision }),
    confirm: (id, url) => rpc('confirm_home', { p_id: id, p_url: url }),
    retry: (id, service) => rpc('retry', { p_id: id, p_service: service }),
    hold: (id, reason) => rpc('hold', { p_id: id, p_reason: reason }),
    resume: id => rpc('resume', { p_id: id }),
    follow: (id, kind, note) => rpc('followup', { p_id: id, p_kind: kind, p_note: note }),
  }
}

// 원문은 회사 자료실에만 둔다. 이미 저장한 개별 일정이 계획안보다 우선한다.
export async function readPlan(api: Api) {
  const plan = (await api.listCompanyDocs()).filter(d => d.company === '더위클리' && d.category === '기획서' &&
    d.kind === '자료' && d.file_name === 'WKLY-90Days.pdf' && d.mime === 'application/pdf').sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  // 편집안이 잠긴 폴더에 있으면 팀원에게는 따로 남겨 둔 일정 글만 온다 (lib/planBox.ts)
  const box = await api.planBox()
  if (!plan) {
    const kept = await box.news()
    if (kept) return parseNewsPlan(kept)
    throw new ApiError('자료실에 편집안이 등록되면 제안 일정을 함께 표시합니다.')
  }
  const url = await api.companyDocUrl(plan)
  const { openPdf } = await import('../../components/PdfPages')
  const task = await openPdf(url, plan.file_size, () => { void task.destroy() })
  try {
    const pdf = await task.promise
    const meta = await pdf.getMetadata()
    return parseNewsPlan(String((meta.info as { Keywords?: string }).Keywords ?? ''))
  } finally { await task.destroy() }
}
