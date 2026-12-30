// 체험 자료는 해당 체험 세션 메모리에만 둔다. 발행 요청을 보내거나 성공으로 표시하지 않는다.
import { ApiError } from '../api'
import type { StoryApi } from './storyApi'
import type { NewsEvent } from './newsSchedule'
import { type Article, type NewsLog, emptyBrief } from './newsDesk'
import type { NewsApi } from './newsApi'
export function demoNews(stories: StoryApi, me: () => string): NewsApi {
  const events = new Map<string, NewsEvent>(), articles = new Map<string, Article>(), logs = new Map<string, NewsLog[]>()
  const at = () => new Date().toISOString()
  const conflict = () => { throw new ApiError('자료가 변경됐습니다. 새로 불러와 주세요.') }
  const off = async (): Promise<never> => { throw new ApiError('체험 화면에서는 실제 승인·발행을 할 수 없습니다.') }
  const log = (a: Article, action: string) => {
    const list = logs.get(a.id) ?? []
    logs.set(a.id, [{ id: list.length + 1, at: at(), actor: me(), action, revision: a.revision, note: '' }, ...list])
  }
  const saveEvent = async (e: NewsEvent) => {
    if (events.get(e.id)?.updated_at !== e.updated_at) return conflict()
    const next = { ...e, updated_at: at() }
    events.set(e.id, next)
    return structuredClone(next)
  }
  return {
    async list() { return structuredClone({ articles: [...articles.values()].reverse(), events: [...events.values()] }) },
    async get(id) { const article = articles.get(id); if (!article) return conflict(); return structuredClone({ article, log: logs.get(id) ?? [] }) },
    saveEvent,
    async create(story, doc, e) {
      if ([...articles.values()].some(a => a.story_id === story) || (e && (e.article_id || e.status === 'cancelled' || events.get(e.id)?.updated_at !== e.updated_at))) return conflict()
      if (doc) await stories.saveStory(story, 0, null, doc)
      const s = await stories.story(story)
      if (!s) return conflict()
      const id = crypto.randomUUID()
      const a: Article = { id, story_id: s.id, title: s.doc.title || '제목 없는 기사', revision: 1, created_by: me(), updated_by: me(), updated_at: at(), status: 'draft',
        visits: [], brief: emptyBrief, publish_at: null, rights_until: null, social: [], approved_at: null, approved_by: null, home_version: null, home_review_id: null, story_doc: null, home_post: null }
      if (e) await saveEvent({ ...e, article_id: id })
      articles.set(id, a); log(a, '기사 등록'); return id
    },
    async change(head, action, data) {
      const a = articles.get(head.id)
      if (!a || head.revision !== a.revision) return conflict()
      if (!('brief' in data) || (action !== 'submit' && action !== 'save') || a.status !== 'draft') return off()
      const doc = await stories.story(a.story_id)
      Object.assign(a, structuredClone(data), { status: action === 'submit' ? 'review' : 'draft', title: doc?.doc.title || a.title, revision: a.revision + 1, updated_at: at() })
      log(a, action === 'submit' ? '검수 요청' : '취재 저장')
    },
    status: async () => ({ channels: [], confirmed_at: null }), release: off, confirm: off, retry: off, hold: off, resume: off, follow: off,
  }
}
