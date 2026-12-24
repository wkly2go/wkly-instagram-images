// 콘텐츠 제작실 통신 (DB 20261222170000_content_studio · 광고 만들기와 켜기는 서버 함수 ad-autopilot)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { SpendResult } from '../adAutopilotApi'
import { adDays } from './ads'
import type { ContentAd, ContentAdDraft } from './ads'
import { demoTrash } from './trashApi'
import type { Layer } from './layers'
import { emptyDoc, weekOf, type Adjust, type SeriesKey, type StudioDoc, type StudioItem, type StudioPhoto } from './model'

export type StudioRow = Omit<StudioItem, 'created_at' | 'updated_by'>
/** 고치는 동안 서버가 남긴 이전 모양 */
export interface StudioVersion { id: number; title: string; doc: StudioItem['doc']; saved_at: string; saved_by: string | null }
export type StudioSave = Pick<StudioItem, 'id' | 'revision' | 'series' | 'title' | 'week' | 'doc'>
export interface StudioApi {
  studioWeek(week: string): Promise<StudioRow[]>
  /** 제안서 목록: 최근에 고친 것부터. doc 에는 표지 장만 들어 있음(가볍게) */
  studioProposals(): Promise<StudioRow[]>
  studioItem(id: string): Promise<StudioRow | null>
  /** 이 검수 항목을 만든 제작 항목 */
  studioOfReview(review: string): Promise<string | null>
  /** 새 저장 번호를 돌려줌. 그사이 남이 고쳤으면 오류 */
  saveStudio(x: StudioSave): Promise<number>
  removeStudio(id: string): Promise<void>
  /** 이전 버전, 최근 것부터 */
  studioVersions(id: string): Promise<StudioVersion[]>
  /** 검수함에 올린 뒤 이어 두기 */
  linkStudio(id: string, review: string): Promise<void>
  studioPhotos(ids: string[]): Promise<StudioPhoto[]>
  /** 사진함: 제작실에 올린 사진을 최근 것부터 12장씩 */
  studioLibrary(from: number): Promise<StudioPhoto[]>
  /** work = 화면에서 쓰는 줄인 사본 · orig = 드라이브로 갈 원본 */
  addStudioPhoto(item: string, work: Blob, orig: File): Promise<StudioPhoto>
  studioPhotoFile(photo: StudioPhoto): Promise<Blob>
  contentAds(): Promise<ContentAd[]>
  saveContentAd(id: string, review: string, draft: ContentAdDraft): Promise<void>
  requestContentAd(id: string): Promise<void>
  returnContentAd(id: string, note: string): Promise<void>
  removeContentAd(id: string): Promise<void>
  /** 관리자: 메타에 멈춤으로 만들기 */
  createContentAd(id: string): Promise<void>
  /** 대표: 켜기. 처음에는 승인할 금액(confirm)만 돌아오고, 그 총액으로 다시 불러야 켜짐 */
  launchContentAd(id: string, approvedTotal?: number): Promise<SpendResult>
  /** 끄기는 팀원 누구나 바로 */
  pauseContentAd(id: string): Promise<void>
  /** 메타에서 성과 받기 (10분에 한 번) */
  refreshContentAds(): Promise<number>
}

const COLS = 'id,series,title,week,doc,revision,review_id,created_by,updated_at'
const AD_COLS = 'id,review_id,source,goal,landing_url,headline,body,cta,area,gender,age_min,age_max,start_date,end_date,daily_budget,status,note,error,meta_campaign_id,meta_ad_id,stats,stats_at,created_by,updated_at'
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }

const coverDoc = (d: Pick<StudioDoc, 'pages' | 'free' | 'info' | 'photos' | 'adjust'>): StudioDoc => ({ classic: true, size: 'a4', lead: '', caption: null, pages: d.pages.slice(0, 1), free: d.free?.slice(0, 1), info: d.info, photos: d.photos, adjust: d.adjust })

export function createSupabaseStudioApi(sb: SupabaseClient): StudioApi {
  const ok = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new ApiError(r.error.message); return r.data }
  const call = async (action: string, id?: string, total?: number): Promise<{ updated?: number } & SpendResult> => {
    const { data, error } = await sb.functions.invoke('ad-autopilot', { body: { action, id, approved_total: total } })
    if (error) {
      const j = await (error as { context?: Response }).context?.json().catch(() => null)
      throw new ApiError(j?.error ?? '광고 서버에 닿지 못했습니다. 잠시 뒤 다시 해 주세요.')
    }
    if (data?.error) throw new ApiError(data.error)
    return data
  }
  return {
    async studioWeek(week) { return (ok(await sb.from('studio_items').select(COLS).eq('week', week).neq('series', 'proposal').is('removed_at', null).order('created_at')) ?? []) as unknown as StudioRow[] },
    async studioProposals() {
      const rows = (ok(await sb.from('studio_items').select('id,series,title,week,revision,review_id,created_by,updated_at,cover:doc->pages->0,free:doc->free->0,info:doc->info,photos:doc->photos,adjust:doc->adjust').eq('series', 'proposal').is('removed_at', null).order('updated_at', { ascending: false }).limit(200)) ?? []) as unknown as (Omit<StudioRow, 'doc'> & { cover: string[]; free: Layer[] | null; info: string[]; photos: Record<string, string>; adjust: Record<string, Adjust> })[]
      return rows.map(({ cover, free, info, photos, adjust, ...r }) => ({ ...r, doc: coverDoc({ pages: [cover], free: [free], info, photos, adjust }) }))
    },
    async studioItem(id) { return ok(await sb.from('studio_items').select(COLS).eq('id', id).is('removed_at', null).maybeSingle()) as unknown as StudioRow | null },
    async studioOfReview(review) { return (ok(await sb.from('studio_items').select('id').eq('review_id', review).is('removed_at', null).maybeSingle()) as { id: string } | null)?.id ?? null },
    async saveStudio(x) { return ok(await sb.rpc('studio_item_save', { p_id: x.id, p_revision: x.revision, p_series: x.series, p_title: x.title, p_week: x.week, p_doc: x.doc })) as number },
    async removeStudio(id) { ok(await sb.rpc('studio_item_remove', { p_id: id })) },
    async studioVersions(id) { return (ok(await sb.from('studio_versions').select('id,title,doc,saved_at,saved_by').eq('item_id', id).order('id', { ascending: false }).limit(40)) ?? []) as unknown as StudioVersion[] },
    async linkStudio(id, review) { ok(await sb.rpc('studio_item_sent', { p_id: id, p_review: review })) },
    async studioPhotos(ids) { return ids.length ? (ok(await sb.from('studio_photos').select('id,item_id,name,path').in('id', ids)) ?? []) as StudioPhoto[] : [] },
    async studioLibrary(from) { return (ok(await sb.from('studio_photos').select('id,item_id,name,path').order('created_at', { ascending: false }).order('id').range(from, from + 11)) ?? []) as StudioPhoto[] },
    async addStudioPhoto(item, work, orig) {
      const id = crypto.randomUUID()
      const path = `${item}/${id}.jpg`, first = `${item}/${id}-orig.${EXT[orig.type]}`
      const box = sb.storage.from('studio-photos')
      ok(await box.upload(first, orig, { contentType: orig.type }))
      ok(await box.upload(path, work, { contentType: 'image/jpeg' }))
      ok(await sb.rpc('studio_photo_add', { p_id: id, p_item: item, p_name: orig.name, p_path: path, p_orig: first }))
      return { id, item_id: item, name: orig.name, path }
    },
    async studioPhotoFile(p) { const r = await sb.storage.from('studio-photos').download(p.path); if (!r.data) throw new ApiError(`사진을 불러오지 못했습니다: ${p.name}`); return r.data },
    async contentAds() { return (ok(await sb.from('content_ads').select(AD_COLS).neq('status', '내림').order('updated_at', { ascending: false }).limit(200)) ?? []) as unknown as ContentAd[] },
    async saveContentAd(id, review, draft) { ok(await sb.rpc('content_ad_save', { p_id: id, p_review: review, p: draft })) },
    async requestContentAd(id) { ok(await sb.rpc('content_ad_request', { p_id: id })) },
    async returnContentAd(id, note) { ok(await sb.rpc('content_ad_return', { p_id: id, p_note: note })) },
    async removeContentAd(id) { ok(await sb.rpc('content_ad_remove', { p_id: id })) },
    async createContentAd(id) { await call('content_create', id) },
    async launchContentAd(id, total) { return call('content_launch', id, total) },
    async pauseContentAd(id) { await call('content_pause', id) },
    async refreshContentAds() { return (await call('content_stats')).updated ?? 0 },
  }
}

/** 체험 모드 — 메모리에서만. 광고는 메타에 닿지 않음 */
export function createDemoStudioApi(me: () => { id: string; role: string }): StudioApi {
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
    async studioWeek(week) { return structuredClone(all().filter(x => x.week === week && x.series !== 'proposal')) },
    async studioProposals() { return structuredClone(all().filter(x => x.series === 'proposal').map(x => ({ ...x, doc: coverDoc(x.doc) })).sort((a, b) => b.updated_at.localeCompare(a.updated_at))) },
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
