// 게시물 현황 통신 (DB 20261225040000_content_metrics)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import { addDays, todayKey, toDateKey } from './date'
import type { PostMedia } from './contentReview'
import type { TrafficRow } from './traffic'
import { createDemoLabApi, type LabApi, type Rule } from './studio/labApi'
import { postRef, type ChannelMetric, type ContentReport, type Improvement, type PerfDay, type PostPerf } from './contentPerf'

export interface ContentPerfApi {
  /** 게시물마다 날짜별로 잰 숫자 (days 일 안에 올린 것) */
  postPerformance(days: number): Promise<PostPerf[]>
  channelMetrics(days: number): Promise<ChannelMetric[]>
  contentReports(): Promise<ContentReport[]>
  /** 정하지 않은 것 모두와 요즘 정한 것 */
  improvements(): Promise<Improvement[]>
  improve(id: string, to: Improvement['status']): Promise<void>
  /** 홈페이지 유입 · 검색 · 유튜브 유입 경로 (DB 20261225050000_traffic_metrics) */
  trafficMetrics(days: number): Promise<TrafficRow[]>
}

export function createSupabaseContentPerfApi(sb: SupabaseClient): ContentPerfApi {
  const ok = <T,>(r: { data: unknown; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return (r.data ?? []) as T }
  return {
    async postPerformance(days) { return ok<PostPerf[]>(await sb.rpc('post_performance', { p_days: days })) },
    async channelMetrics(days) { return ok<ChannelMetric[]>(await sb.from('channel_metrics').select('day,media,metric,value').gte('day', addDays(todayKey(), -days)).order('day').limit(900)).map(x => ({ ...x, value: Number(x.value) })) },
    async contentReports() { return ok<ContentReport[]>(await sb.from('content_reports').select('day,good,bad,next,body').order('day', { ascending: false }).limit(30)) },
    async improvements() { return ok<Improvement[]>(await sb.from('content_improvements').select('id,day,title,why,action,url,status,task_id,decided_at,decider:profiles!decided_by(name)').order('day', { ascending: false }).order('created_at').limit(60)) },
    async improve(id, to) { ok(await sb.rpc('content_improve', { p_id: id, p_to: to })) },
    async trafficMetrics(days) {
      // 검색어까지 있어 1,000줄을 넘을 수 있으니 나눠 받음
      const out: TrafficRow[] = []
      for (let at = 0; ; at += 1000) {
        const part = ok<TrafficRow[]>(await sb.from('traffic_metrics').select('day,source,dim,name,metrics').gte('day', addDays(todayKey(), -days)).in('dim', ['total', 'portal', 'channel', 'query', 'source', 'lang']).order('day').order('source').order('dim').order('name').range(at, at + 999))
        out.push(...part)
        if (part.length < 1000) return out
      }
    },
  }
}

export function createDemoContentPerfApi(): ContentPerfApi & LabApi {
  const today = todayKey(), ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
  const post = (media: PostMedia, url: string, title: string, hours: number, views: (number | null)[], rest: Partial<PerfDay> = {}): PostPerf => ({
    ref: postRef(url)!, media, url, title, published_at: ago(hours),
    days: views.map((v, i) => { const d = addDays(today, i + 1 - views.length); return { d, at: `${d}T00:35:00Z`, views: v, ad_views: null, reach: null, likes: null, comments: null, saves: null, shares: null, watch: null, ...(i === views.length - 1 ? rest : {}) } }),
  })
  const tips: Improvement[] = [
    { id: 'demo-i1', title: '[예시] 첫 3초에 장소와 얻는 것을 먼저 말하기', why: '[예시] 다섯 편이 첫 화면에서 68%에서 86% 넘어갔습니다.', action: '첫 3초 규칙', url: null },
    { id: 'demo-i2', title: '[예시] 릴스는 두 시간 넘게 사이를 두고 한 편씩 올리기', why: '[예시] 3분 사이에 올린 다섯 편의 조회가 334를 넘지 못했습니다.', action: '할 일', url: null },
    { id: 'demo-i3', title: '[예시] 유튜브 댓글의 위치 질문에 답글 달기', why: '[예시] 답글이 아직 없습니다.', action: '할 일', url: 'https://www.youtube.com/?demo-sent' },
  ].map(x => ({ ...x, day: today, status: '제안', task_id: null, decided_at: null, decider: null }) as Improvement)
  // 분석실이 낸 것도 같은 목록에 (반영과 넘기기가 한 길)
  const lab = [
    { id: 'demo-l1', title: '[예시] 첫 문장에서 몇 곳을 어떤 순서로 볼지 바로 말하기', why: '[예시] 인스타그램 이틀 조회의 가운데 값: 여러 곳을 묶거나 순서를 알려 주는 영상 4편은 그 주 평소의 1.8배, 아닌 것 5편은 0.6배. 뚜렷한 차이입니다. 소재 차이가 섞여 있어 다음 주 영상으로 확인합니다.', action: '제작 규칙', url: 'https://www.instagram.com/?demo-sent=0', lab: { key: 'many', want: true, media: 'instagram', measure: 'views', base: 690 } },
    { id: 'demo-l2', title: "[예시] '나타났습니다' 대신 그곳에서 할 수 있는 것을 첫 문장에 쓰기", why: "[예시] 인스타그램 이틀 조회의 가운데 값: 첫 문장이 '나타났습니다' 꼴인 영상 4편은 그 주 평소의 0.6배, 아닌 것 5편은 1.7배. 아직 약한 신호라 우연일 수 있습니다. 다음 주 영상으로 시험합니다.", action: '제작 규칙', url: null, lab: { key: 'appear', want: false, media: 'instagram', measure: 'views', base: 690 } },
  ].map(x => ({ ...x, day: today, status: '제안', task_id: null, decided_at: null, decider: null }) as unknown as Improvement & { lab: Rule['lab'] })
  tips.push(...lab)
  return {
    ...createDemoLabApi(() => lab.filter(x => x.status !== '넘김').map(({ id, title, why, url, status, decided_at, day, lab: mark }) => ({ id, title, why, url, status, decided_at, day, lab: mark }))),
    async improvements() { return structuredClone(tips) },
    async improve(id, to) { const t = tips.find(x => x.id === id)!; t.status = to; t.task_id = to === '반영' && t.action === '할 일' ? 'demo-task' : null; t.decided_at = to === '제안' ? null : new Date().toISOString(); t.decider = to === '제안' ? null : { name: '대표' } },
    async postPerformance() {
      return [
        // 주소는 검수함 예시(demo-sent)와 같아 배포 기록과 한 줄로 이어짐
        post('instagram', 'https://www.instagram.com/theweekly_magazine/?demo-sent', '[예시] 한남 팝업 릴스', 78, [2100, 4180, 9310, 12604], { ad_views: 1112, reach: 9021, likes: 150, comments: 0, saves: 13, shares: 50, watch: 19.18 }),
        post('youtube', 'https://www.youtube.com/?demo-sent', '[예시] 한남 팝업 쇼츠', 77, [210, 640, 1020, 1211], { likes: 7, comments: 3 }),
        post('tiktok', 'https://www.tiktok.com/?demo-sent', '[예시] 한남 팝업', 29, [519], { likes: 8, comments: 1, shares: 0, watch: 14.9 }),
        post('instagram', 'https://www.instagram.com/p/DEMO0002/', '[예시] 이번 주말에 들를 만한 연말 마켓을 모았습니다. 운영 시간은 공지를 확인해 주세요', 75, [180, 260, 322, 338], { reach: 300, likes: 2, comments: 0, saves: 0, shares: 0 }),
        post('instagram', 'https://www.instagram.com/p/DEMO0003/', 'TREND NOW [예시] 소원을 적는 스크린: 종이 대신 화면에 뜨는 새해 소원', 5, [48], { likes: 0, saves: 0, shares: 0 }),
        ...[1, 2, 3, 4, 5].map(n => post('instagram', `https://www.instagram.com/p/DEMO001${n}/`, `[예시] 시험 브랜드 ${n} 브랜드 인터뷰`, 20 + n * 20, [200 * n, 1230 * n], { likes: n, saves: 1, shares: 0 })),
        post('instagram', 'https://www.instagram.com/p/DEMO0020/', '[예시] 성수역 도보 5분, 층고 4.2m 홀을 품은 공간이 있다고요?', 60, [410], { likes: 6, saves: 4, shares: 1 }),
      ]
    },
    async channelMetrics() {
      const m = (n: number, media: ChannelMetric['media'], metric: string, value: number): ChannelMetric => ({ day: addDays(today, -n), media, metric, value })
      return [m(1, 'instagram', 'followers', 11893), m(0, 'instagram', 'followers', 11906), m(1, 'youtube', 'subscribers', 6), m(0, 'youtube', 'subscribers', 6), m(2, 'pinterest', 'impressions', 84), m(1, 'pinterest', 'impressions', 112), m(2, 'homepage', 'active_users', 871), m(1, 'homepage', 'active_users', 933)]
    },
    async contentReports() {
      return [
        { day: today, good: '[예시] 한남 팝업 릴스가 하루 만에 조회 12,604회를 넘었습니다. 끝까지 본 사람이 많고 공유가 50건입니다.', bad: '[예시] 크리스마스 릴스 다섯 편은 평균 3초 안에 넘겼습니다.', next: '[예시] 첫 화면에 제품이나 사람을 크게 두고, 제목은 질문으로 시작합니다.', body: '' },
        { day: toDateKey(ago(26)), good: '[예시] 트렌드 글의 저장이 늘었습니다.', bad: '[예시] 유튜브는 조회가 100회를 넘지 못했습니다.', next: '[예시] 유튜브 제목에 장소 이름을 넣습니다.', body: '' },
      ]
    },
    async trafficMetrics() {
      const two = (n: number, source: TrafficRow['source'], dim: string, name: string, now: TrafficRow['metrics'], before: TrafficRow['metrics']): TrafficRow[] => [{ day: addDays(today, -n), source, dim, name, metrics: now }, { day: addDays(today, -n - 1), source, dim, name, metrics: before }]
      const visit = (dim: string, name: string, now: number, before: number) => two(1, 'home', dim, name, { visitors: now, views: now * 2 }, { visitors: before, views: before * 2 })
      const search = (source: 'gsc' | 'bing', dim: string, name: string, clicks: number, impressions: number, position: number) => two(3, source, dim, name, { clicks, impressions, position }, { clicks: Math.max(0, clicks - 3), impressions: impressions - 40, position: position + 0.4 })
      // 일일 보고의 7일 막대에 쓰는 앞쪽 날들
      const past = (source: TrafficRow['source'], metric: string, from: number, values: number[]) => values.map((v, i): TrafficRow => ({ day: addDays(today, -from - i), source, dim: 'total', name: '전체', metrics: { [metric]: v } }))
      return [
        ...past('ga4', 'visitors', 3, [902, 846, 790, 815, 760]), ...past('gsc', 'clicks', 5, [55, 63, 49, 52, 47]), ...past('gsc_art', 'clicks', 3, [4, 2, 0, 3, 8, 4, 5]),
        ...two(1, 'ga4', 'total', '전체', { visitors: 933 }, { visitors: 871 }), ...visit('portal', '네이버', 214, 190), ...visit('portal', '구글', 168, 175), ...visit('portal', '다음', 12, 9), ...visit('portal', '빙', 7, 7),
        ...visit('channel', 'SNS', 121, 84), ...visit('channel', 'AI 답변', 18, 15), ...visit('channel', '광고', 9, 14), ...visit('channel', '직접 방문', 340, 322),
        ...search('gsc', 'total', '', 61, 2840, 14.2), ...search('gsc', 'query', '[예시] 성수 팝업', 14, 610, 8.1), ...search('gsc', 'query', '[예시] 12월 팝업 일정', 9, 420, 6.4), ...search('gsc', 'query', '[예시] 팝업 대관', 4, 120, 11.8), ...search('gsc', 'lang', '[예시] 중국어 번체', 18, 278, 5.7), ...search('bing', 'total', '', 5, 210, 9.3),
        ...two(2, 'youtube', 'source', '쇼츠 피드', { views: 902 }, { views: 511 }), ...two(2, 'youtube', 'source', '유튜브 검색', { views: 44 }, { views: 40 }),
      ]
    },
  }
}
