// 콘텐츠 제작실 체험 모드 자료 (studioApi.ts 가 처음 쓸 때 불러옴)
import { ApiError } from '../api'
import { adDays, type ContentAd } from './ads'
import { emptyDoc, weekOf, type SeriesKey, type StudioPhoto } from './model'
import type { StudioApi, StudioRow, StudioVersion } from './studioApi'
import { demoTrash } from './trashApi'

/** 체험 모드 — 메모리에서만. 광고는 메타에 닿지 않음 */
export function createStudioDemo(me: () => { id: string; role: string }): StudioApi {
  const files = new Map<string, Blob>(), photos: StudioPhoto[] = []
  const now = () => new Date().toISOString()
  let items: StudioRow[] | null = null
  let ads: ContentAd[] | null = null
  const kept = new Map<string, StudioVersion[]>()
  const all = () => {
    if (items) return items
    const row = (id: string, series: SeriesKey, title: string, review_id: string | null = null): StudioRow => ({ id, series, title, week: weekOf(), doc: emptyDoc(series), revision: 1, review_id, created_by: null, updated_at: now() })
    const talk = row('demo-interview', 'interview', 'What’s 인터뷰 오브제 위크')
    talk.doc.pages[0] = ['커버', 's0', '오브제 위크', '현장 인터뷰', '오래 머무는 자리는 어디일까?', '예시 문구입니다. 입구부터 마지막 진열대까지 함께 걸었습니다.']
    talk.doc.pages[1] = ['현장', 's1', '오브제 위크 성수', '12.20 – 12.31', '예시 문구입니다. 세 구역으로 나뉜 공간을 차례로 돌았습니다.']
    const tour = row('demo-tour', 'tour', '팝업 순례 성수 여의도 홍대', 'demo-1')
    return (items = [talk, tour])
  }
  const get = (id: string) => { const r = all().find(x => x.id === id); if (!r) throw new ApiError('지운 콘텐츠입니다.'); return r }
  const allAds = () => ads ??= [{
    id: 'demo-ad', review_id: 'demo-4', source: '새 광고', goal: '트래픽', landing_url: 'https://example.com/', headline: '[예시] 주말 플리마켓', body: '이번 주말, 성수에서 만나요.', cta: '더 알아보기', area: '성수', gender: '모두', age_min: 20, age_max: 45,
    start_date: weekOf(), end_date: new Date(Date.now() + 6 * 86400_000).toISOString().slice(0, 10), daily_budget: 10_000, status: '멈춤', note: '', error: null, meta_campaign_id: null, meta_ad_id: null, stats: null, stats_at: null, created_by: null, updated_at: now(),
  }]
  const ad = (id: string) => { const a = allAds().find(x => x.id === id); if (!a) throw new ApiError('광고를 찾지 못했습니다.'); return a }
  const patch = (id: string, v: Partial<ContentAd>) => { Object.assign(ad(id), v, { updated_at: now() }) }
  const admin = () => { if (me().role !== 'admin') throw new ApiError('관리자만 할 수 있습니다.') }
  return {
    async studioWeek(week) { return structuredClone(all().filter(x => x.week === week)) },
    async studioAll() { return structuredClone([...all()].reverse()) },
    async studioItem(id) { return structuredClone(all().find(x => x.id === id) ?? null) },
    async studioOfReview(review) { return all().find(x => x.review_id === review)?.id ?? null },
    async saveStudio(x) {
      if (!x.title.trim()) throw new ApiError('제목을 적어 주세요.')
      if (!x.revision) { all().push({ ...structuredClone(x), revision: 1, review_id: null, created_by: me().id, updated_at: now() }); return 1 }
      const r = get(x.id)
      if (r.revision !== x.revision) throw new ApiError('그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.')
      const old = kept.get(r.id) ?? []
      if (JSON.stringify(r.doc) !== JSON.stringify(x.doc) && !(old[0] && Date.now() - old[0].id < 600_000)) kept.set(r.id, [{ id: Date.now(), title: r.title, doc: structuredClone(r.doc), saved_at: r.updated_at, saved_by: me().id }, ...old].slice(0, 40))
      Object.assign(r, structuredClone(x), { revision: x.revision + 1, updated_at: now() })
      return r.revision
    },
    async removeStudio(id) { const r = get(id); items = all().filter(x => x.id !== id); demoTrash('studio', id, r.title, () => { all().push(r) }) },
    async studioVersions(id) { return structuredClone(kept.get(id) ?? []) },
    async linkStudio(id, review) { get(id).review_id = review },
    async studioPhotos(ids) { return photos.filter(p => ids.includes(p.id)) },
    async studioLibrary(from) { return [...photos].reverse().slice(from, from + 12) },
    async addStudioPhoto(item, work, orig) { const id = crypto.randomUUID(), p = { id, item_id: item, name: orig.name, path: id }; files.set(id, work); photos.push(p); return p },
    async studioPhotoFile(p) { return files.get(p.path)! },
    async addStudioFilm(item, file) { const path = `${item}/${crypto.randomUUID()}.mp4`; files.set(path, file); return path },
    async studioFilm(path) { const f = files.get(path); if (!f) throw new Error('넣어 둔 영상을 불러오지 못했습니다.'); return f },
    async contentAds() { return structuredClone(allAds().filter(a => a.status !== '내림')) },
    async saveContentAd(id, review, draft) {
      const a = allAds().find(x => x.id === id)
      if (a) Object.assign(a, draft, { status: '준비', updated_at: now() })
      else allAds().unshift({ ...draft, id, review_id: review, status: '준비', note: '', error: null, meta_campaign_id: null, meta_ad_id: null, stats: null, stats_at: null, created_by: me().id, updated_at: now() })
    },
    async requestContentAd(id) { patch(id, { status: '승인 요청', note: '' }) },
    async returnContentAd(id, note) { admin(); patch(id, { status: '준비', note }) },
    async removeContentAd(id) { const was = ad(id).status; patch(id, { status: '내림' }); demoTrash('ad', id, ad(id).headline, () => patch(id, { status: was === '승인 요청' ? '준비' : was })) },
    async createContentAd(id) { admin(); patch(id, { status: '멈춤' }) },
    async launchContentAd(id, total) {
      admin()
      const a = ad(id), today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10), start = a.start_date! > today ? a.start_date! : today
      const q = { daily: a.daily_budget!, start, end: a.end_date!, total: a.daily_budget! * adDays({ start_date: start, end_date: a.end_date }) }
      if (total !== q.total) return { ok: false, confirm: q }
      patch(id, { status: '켜짐' })
      return { ok: true }
    },
    async pauseContentAd(id) { patch(id, { status: '멈춤' }) },
    async refreshContentAds() { return 0 },
  }
}
