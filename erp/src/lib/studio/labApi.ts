// 분석실 통신 (DB 20270102060000_studio_lab · 서버 함수 studio-lab · 계산 supabase/functions/studio-lab/rules.ts)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import { todayKey } from '../date'
import { addDay, mondayOf, SOURCES, weekOf, type Hot, type LabDay, type LabPost, type LabRow, type LabRule } from '../../../supabase/functions/studio-lab/rules'

export interface LabApi {
  /** 최근 분석부터 열두 주 */
  labWeeks(): Promise<LabRow[]>
  /** 분석실이나 조사가 낸 제작 규칙. 사람이 반영한 것과 기다리는 것 */
  labRules(): Promise<Rule[]>
  labNow(week: string): Promise<{ proposed: number }>
  labResearch(week: string): Promise<void>
}
/** lab 이 비었으면 저절로 다시 재지 못하는 규칙 (조사에서 나온 것) */
export type Rule = Omit<LabRule, 'lab'> & { lab: LabRule['lab'] | null; url: string | null }

export function createSupabaseLabApi(sb: SupabaseClient): LabApi {
  const ok = <T,>(r: { data: unknown; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return (r.data ?? []) as T }
  const call = async <T,>(body: Record<string, unknown>): Promise<T> => {
    const { data, error } = await sb.functions.invoke('studio-lab', { body })
    const d = (data ?? await (error?.context as Response | undefined)?.json?.().catch(() => null)) as (T & { error?: string }) | null
    if (error || !d || d.error) throw new ApiError(d?.error ?? '처리하지 못했습니다. 잠시 뒤 다시 눌러 주세요.')
    return d
  }
  return {
    async labWeeks() { return ok<LabRow[]>(await sb.from('lab_weeks').select('week,made_at,result,hot,sources,news,research').order('week', { ascending: false }).limit(12)) },
    async labRules() { return ok<Rule[]>(await sb.from('content_improvements').select('id,title,why,url,status,decided_at,day,lab').eq('action', '제작 규칙').in('status', ['제안', '반영']).order('day', { ascending: false }).limit(40)) },
    async labNow(week) { return await call({ action: 'now', week }) },
    async labResearch(week) { await call({ action: 'research', week }) },
  }
}

/** 체험 모드: 지어낸 영상으로 진짜 계산을 그대로 돌려 보여 준다 */
export function createDemoLabApi(rules: () => Rule[] = () => []): LabApi {
  const today = todayKey(), week = addDay(mondayOf(today), -7)
  const post = (n: number, media: LabPost['media'], day: number, open: string, views: number, more: Partial<LabPost> = {}): LabPost => ({
    ref: `${media}:demo${n}`, media, url: media === 'youtube' ? `https://www.youtube.com/?demo-sent=${n}` : media === 'tiktok' ? `https://www.tiktok.com/?demo-sent=${n}` : `https://www.instagram.com/?demo-sent=${n}`,
    title: `[예시] ${open}`, at: `${addDay(week, day - 2)}T06:00:00Z`, open: `[예시] ${open}`, caption: '', series: '', sec: 28, views, reach: null, likes: null, comments: null, saves: null, shares: null, watch: null, skip: null, subs: null, ...more,
  })
  const lines: [string, number][] = [['시험동 팝업 세 곳을 걸어서 돌려면, 어떤 순서가 좋을까요?', 1480], ['시험동 팝업 네 곳, 하루에 어떻게 볼까요?', 1310], ['예약 없이 들어가는 팝업 다섯 곳입니다.', 1190], ['시험동 팝업 두 곳을 이어 걷는 순서입니다.', 1240], ['시험동에 커다란 곰이 나타났습니다.', 410], ['광장에 빨간 천막이 들어섰습니다.', 360], ['건물 지붕에 고래가 올라탔습니다.', 440], ['골목에 편의점이 차려졌습니다.', 520], ['시험 브랜드가 새로 낸 향을 맡아 봤습니다.', 690]]
  const posts = lines.flatMap(([t, v], i) => [post(i, 'instagram', i % 7, t, v, { saves: v > 1000 ? 6 : 1, shares: v > 1000 ? 5 : 0, watch: v > 1000 ? 6.8 : 3.4, skip: v > 1000 ? 61.5 : 82.3 }), post(i + 20, 'youtube', i % 7, t, Math.round(v / 2.2), { watch: 12, subs: v > 1000 ? 1 : 0 }), ...(i < 5 ? [post(i + 40, 'tiktok', i, t, 90 + i * 8, { watch: 3 })] : [])])
    .concat(lines.slice(0, 5).map(([t, v], i) => post(i + 60, 'instagram', i - 7, t, Math.round(v * 0.8), { saves: 2, shares: 2, watch: 4.1 })))
  const days: LabDay[] = [{ day: addDay(week, -1), media: 'instagram', metric: 'followers', value: 11893 }, { day: addDay(week, 6), media: 'instagram', metric: 'followers', value: 11921 }, { day: addDay(week, 3), media: 'instagram', metric: 'follows', value: 52 }, { day: addDay(week, 3), media: 'instagram', metric: 'unfollows', value: 24 }, { day: addDay(week, -1), media: 'youtube', metric: 'subscribers', value: 8 }, { day: addDay(week, 6), media: 'youtube', metric: 'subscribers', value: 11 }]
  const hot: Hot[] = ['[예시] 이번 주 꼭 가야 할 팝업 5곳', '[예시] 시험동 팝업 오픈런 현장', '[예시] 무료 굿즈 주는 팝업 3곳', '[예시] 팝업에서 직접 만들어 본 키링', '[예시] 주말 팝업 어디 갈까요?', '[예시] 시험 캐릭터 팝업 둘러보기'].map((title, i) => ({ id: `demo${i}`, title, channel: '[예시] 시험 채널', views: 182000 - i * 27000, likes: 2100 - i * 300, sec: 24 + i * 5, at: `${addDay(today, -i - 1)}T03:00:00Z`, traits: i % 2 ? ['place'] : ['many', 'number'] }))
  let research: LabRow['research'] = null
  return {
    async labWeeks() {
      const result = weekOf(week, posts, days, rules().flatMap(r => (r.lab ? [{ ...r, lab: r.lab }] : [])))
      return [{ week, made_at: new Date().toISOString(), result, hot, sources: SOURCES.map(s => ({ key: s.key, seen: today })), news: [{ from: '유튜브 공식 블로그', title: '[예시] New ways to grow with Shorts', url: 'https://blog.youtube/?demo-sent', day: addDay(today, -4) }], research }]
    },
    async labRules() { return rules() },
    async labNow() { return { proposed: 0 } },
    async labResearch() { research = { state: '끝', at: new Date().toISOString(), note: '', items: [{ rule: '[예시] 첫 문장에서 얻는 것을 바로 말하기', fact: '[예시] 첫 문장에서 얻는 것을 말한 영상의 시청이 길었습니다.', goal: '팔로워', url: 'https://example.com/?demo-sent', outlet: '[예시] 시험 매체', date: today, quote: '[예시]' }] } },
  }
}
