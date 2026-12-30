// 제작실 '배포하기' (2026-12-24 대표 '이트라넷에 배포하기 버튼도 만들어') — 채널마다 올릴 글. 화면(ReelPublish)과 서버 함수(reel-publish)가 같이 쓴다
export type Service = 'instagram' | 'youtube' | 'tiktok'
export type PostStatus = '준비' | '올리는 중' | '예약' | '올림' | '실패' | '확인 필요'
export interface ReelPost { id: string; review_id: string; version: number; service: Service; account: string; status: PostStatus; url: string | null; error: string | null; due_at: string | null; created_at: string }
export interface Channel { service: Service; id: string; name: string; problem?: string; /** 고칠 수 있는 곳 */ fix?: string; /** Buffer 를 거치지 않고 유튜브에 바로 */ direct?: boolean; /** 오늘 한도를 다 써서 예약되는 시각 (ISO) */ at?: string }
export interface PublishLinks { buffer: boolean; youtube: boolean }

/** 배포 전에 사람이 누르는 확인 (2026-12-30) */
export const FACES = '모든 방문객 얼굴이 가려졌는지 영상을 보고 확인했습니다'
interface FacesJob { look?: { manual?: boolean } | null; plan?: unknown; finished_at?: string | null; faces_ok_at?: string | null }
/** 얼굴을 사람이 확인해야 하는 릴스인가: 직접 쓴 것이거나 맥이 '얼굴을 다시 확인하지 못했다'고 적은 것 (DB reel_faces_open 과 같은 규칙 · 함께 고칠 것) */
export function facesOpen(j: FacesJob): boolean {
  const plan = j.plan as { voice_note?: string; research_note?: string } | null | undefined
  if (j.look?.manual !== true && !`${plan?.voice_note ?? ''} ${plan?.research_note ?? ''}`.includes('방문객 얼굴이 남았는지 다시 확인하지 못했습니다')) return false
  return !j.faces_ok_at || (!!j.finished_at && j.faces_ok_at < j.finished_at)
}

export const SERVICES: Service[] = ['instagram', 'youtube', 'tiktok']
export const SERVICE_NAME: Record<Service, string> = { instagram: '인스타그램', youtube: '유튜브 쇼츠', tiktok: '틱톡' }
/** 올릴 수 있는 영상 크기 (인스타그램 릴스 300MB) */
export const PUBLISH_MAX = 300 * 1024 * 1024
/** 피드 사진 한 장의 크기 (인스타그램) */
export const IMAGE_MAX = 8 * 1024 * 1024
/** 해시태그 수: 유튜브는 3개까지, 나머지는 5개까지 */
const TAGS: Record<Service, number> = { instagram: 5, youtube: 3, tiktok: 5 }
const LIMIT: Record<Service, number> = { instagram: 2200, youtube: 5000, tiktok: 2200 }
const TAG = /#[^\s#]+/g

const squash = (s: string) => s.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim()

/** 채널에 올라갈 글 그대로: 해시태그는 맨 뒤로 모아 채널마다 정해 둔 수만 남긴다 */
export function bodyFor(service: Service, caption: string): string {
  const tags = [...new Set(caption.match(TAG) ?? [])].slice(0, TAGS[service])
  const text = squash(caption.replace(TAG, ''))
  return [text, tags.join(' ')].filter(Boolean).join('\n\n')
}

/** 올리기 전에 막을 것 (없으면 null) */
export function publishProblem(caption: string, title: string, services: Service[]): string | null {
  if (!services.length) return '올릴 채널을 하나 이상 골라 주세요.'
  if (!caption.replace(TAG, '').trim()) return '게시 글을 적어 주세요.'
  const long = services.find(s => [...bodyFor(s, caption)].length > LIMIT[s])
  if (long) return `${SERVICE_NAME[long]} 글은 ${LIMIT[long].toLocaleString()}자까지입니다.`
  if (services.includes('youtube')) {
    if (!title.trim()) return '유튜브 제목을 적어 주세요.'
    if ([...title.trim()].length > 100) return '유튜브 제목은 100자까지입니다.'
    if (/[<>]/.test(title + caption)) return '유튜브 글에는 < 와 > 를 쓸 수 없습니다.'
  }
  return null
}

/** 피드의 영상 장 하나 */
export const CLIP_MAX = 40 * 1024 * 1024
/** '배포하기'로 올릴 수 있는 채널. 영상 하나짜리 릴스는 세 채널, 1~20장 피드(사진, 영상은 한 장까지)는 인스타그램 (서버 reel_publish_begin 과 같은 규칙) */
export function publishTo(kind: string, files: { mime: string }[]): Service[] {
  if (kind === '릴스') return files.length === 1 && files[0].mime === 'video/mp4' ? SERVICES : []
  const clips = files.filter(f => f.mime === 'video/mp4').length, pics = files.filter(f => f.mime === 'image/jpeg' || f.mime === 'image/png').length
  return kind === '피드' && pics > 0 && clips <= 1 && pics + clips === files.length && files.length <= 20 ? ['instagram'] : []
}

/** 검색에 걸리게 하는 동네 해시태그. 글에 적힌 동네만 */
export const areaTag = (text: string) => { const a = text.match(/성수|여의도|홍대|잠실|한남|강남|용산|연남|명동|북촌/)?.[0]; return a ? `${a}팝업` : '' }

interface PlanLike {
  title?: string; title_caption?: string; place?: string; series?: string
  blocks?: { role?: string; label?: string; about?: string; say?: string; source?: string; card?: { kind: string; steps?: { label: string }[]; open?: string; until?: string; hours?: string; book?: string }; facts?: [string, string][] }[]
  cover?: { name?: string }; covers?: { style?: string; name?: string }[]
}
const day = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일` : '')

/** 지시서에서 게시 글과 유튜브 제목을 뽑는다. 사람이 이미 확인한 멘트와 이름만 쓰고 새 말을 지어내지 않는다 */
export function draftPost(plan: PlanLike | null | undefined, title: string): { caption: string; title: string } {
  const blocks = plan?.blocks ?? [], of = (role: string) => blocks.find(b => b.role === role)
  const brand = of('brand'), close = of('close'), when = blocks.find(b => b.card?.kind === 'when')?.card
  const name = (plan?.covers?.find(c => c.style === 'item')?.name || plan?.cover?.name || title).trim()
  const dates = [day(when?.open), when?.until ? `${day(when.until)}까지` : ''].filter(Boolean).join('부터 ')
  // ROUTE: 걷는 순서. 음식을 제공받았으면 글의 첫 줄에 밝힌다
  const walk = plan?.series === 'route' ? blocks.flatMap(b => b.card?.steps?.map(s => s.label) ?? []) : [], paid = walk.length ? blocks.find(b => b.source?.includes('제공받아'))?.source : ''
  if (walk.length) return { title: `${name} | 팝업 코스`.slice(0, 100), caption: squash([paid, of('open')?.say, walk.map((w, i) => `${i + 1}. ${w}`).join('\n'), close?.say, ['팝업스토어', '더위클리', '팝업추천', '주말나들이'].map(t => `#${t}`).join(' ')].filter(Boolean).join('\n\n')) }
  const items = blocks.filter(b => b.role === 'space' && !b.card && b.label).map(b => b.label)
  const rows = [
    [of('open')?.say, [brand?.label, brand?.about].filter(Boolean).join(', ')].filter(Boolean).join('\n'),
    [dates && `기간: ${dates}`, when?.hours && `운영: ${when.hours}`, when?.book && `방문: ${when.book}`, ...(close?.facts ?? []).filter(f => f[1]).map(f => `${f[0]}: ${f[1]}`), items.length > 0 && `볼거리: ${items.join(', ')}`].filter(Boolean).join('\n'),
    close?.say ?? '',
    [...new Set([name, areaTag(blocks.map(b => b.say ?? '').join(' ')), '팝업스토어', '더위클리', '팝업추천'].map(t => `#${t.replace(/[^0-9A-Za-z가-힣_]/g, '')}`).filter(t => t.length > 1))].join(' '),
  ]
  const ask = [plan?.title ?? plan?.title_caption, plan?.place].filter(Boolean).join(' ')
  return { caption: squash(rows.filter(Boolean).join('\n\n')), title: [ask, name].filter(Boolean).filter((t, i, a) => !i || !a[0].includes(t)).join(' | ').slice(0, 100) || title.slice(0, 100) }
}

/** 채널마다 가장 나중 기록 */
export const lastPosts = (posts: ReelPost[]) => SERVICES.flatMap(s => posts.filter(p => p.service === s).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 1))
/** 결과를 기다리는 것. 예약은 그 시각이 지나야 결과를 받아 온다 */
export const busyPost = (p: ReelPost, now = Date.now()) => p.status === '준비' || p.status === '올리는 중' || (p.status === '예약' && !!p.due_at && Date.parse(p.due_at) <= now)

/** 하루 한도를 넘을 때 볼 시각: 다음 날부터 이레 동안 한국 시간 낮 12시 */
export const laterSlots = (now: Date) => Array.from({ length: 7 }, (_, i) => {
  const kst = new Date(now.getTime() + 9 * 3600_000 + (i + 1) * 86_400_000).toISOString().slice(0, 10)
  return new Date(`${kst}T12:00:00+09:00`).toISOString()
})
/** '12월 25일 12:00' (한국 시간) */
export const slotText = (iso: string) => { const k = new Date(Date.parse(iso) + 9 * 3600_000).toISOString(); return `${Number(k.slice(5, 7))}월 ${Number(k.slice(8, 10))}일 ${k.slice(11, 16)}` }
