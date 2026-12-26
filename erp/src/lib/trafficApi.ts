// 방문 · 검색 통계 연결 (DB 20261225050000_traffic_metrics · 서버 함수 traffic-sync)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'

export interface TrafficResult { ok: boolean; rows: number; last: string | null; error?: string; /** 사람이 열어 켤 주소 */ fix?: string }
export type TrafficInfo = { ran_at: string } & Partial<Record<'home' | 'ga4' | 'gsc' | 'ga4_art' | 'gsc_art' | 'bing' | 'youtube' | 'meta_ad' | 'chatgpt_ad', TrafficResult>>
export interface TrafficStatus { google: boolean; bing: boolean; chatgpt: boolean; info: TrafficInfo | null }

export interface TrafficApi {
  trafficStatus(): Promise<TrafficStatus | null>
  /** 관리자만 · 구글 로그인 창에서 받은 1회용 코드로 애널리틱스와 서치 콘솔을 연결(읽기만)하고 바로 한 번 받는다 */
  connectAnalytics(code: string): Promise<TrafficInfo>
  /** 관리자만 · 금고에만 저장 */
  saveBingKey(value: string): Promise<void>
  /** 관리자만 · 금고에만 저장. 성과를 읽기만 한다 */
  saveChatgptAdsKey(value: string): Promise<void>
  /** 관리자만 · 지금 다시 받기. 결과가 적힐 때까지 기다린다 */
  refreshTraffic(): Promise<void>
}

export function createSupabaseTrafficApi(sb: SupabaseClient): TrafficApi {
  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(e.message) }
  const status = async () => { const r = await sb.rpc('traffic_status'); fail(r.error); return r.data as TrafficStatus | null }
  return {
    trafficStatus: status,
    async connectAnalytics(code) {
      const { data, error } = await sb.functions.invoke('traffic-sync', { body: { action: 'connect', code } })
      if (!error) return data as TrafficInfo
      const said = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null | undefined
      throw new ApiError(said?.error ?? '연결하지 못했습니다. 잠시 뒤 다시 해 주세요.')
    },
    async saveBingKey(v) { fail((await sb.rpc('bing_key_set', { p_value: v })).error) },
    async saveChatgptAdsKey(v) { fail((await sb.rpc('chatgpt_ads_key_set', { p_value: v })).error) },
    async refreshTraffic() {
      const before = (await status())?.info?.ran_at
      fail((await sb.rpc('traffic_refresh')).error)
      for (let i = 0; i < 15; i++) {
        await new Promise(r => setTimeout(r, 2000))
        if ((await status())?.info?.ran_at !== before) return
      }
      throw new ApiError('아직 받는 중입니다. 잠시 뒤 화면을 다시 열어 주세요.')
    },
  }
}

/** 체험 모드 — 아무 곳에도 연결하지 않는다 */
export function createDemoTrafficApi(): TrafficApi {
  const s: TrafficStatus = { google: false, bing: false, chatgpt: false, info: null }
  const run = () => {
    const ok = { ok: true, rows: 1, last: '2026-12-23' }
    s.info = { ran_at: new Date().toISOString(), ...(s.google ? { ga4: ok, gsc: ok, gsc_art: ok, ga4_art: { ok: false, rows: 0, last: null, error: '아트리어 애널리틱스를 볼 권한이 없습니다. 아트리어 구글 애널리틱스의 관리 › 속성 액세스 관리에서 회사 구글 계정을 뷰어로 추가한 뒤 다시 확인을 눌러 주세요.', fix: 'https://analytics.google.com/analytics/web/' } } : {}), ...(s.bing ? { bing: ok } : {}), ...(s.chatgpt ? { chatgpt_ad: ok } : {}) }
    return s.info
  }
  return {
    async trafficStatus() { return structuredClone(s) },
    async connectAnalytics() { s.google = true; return run() },
    async saveBingKey(v) { s.bing = !!v.trim() },
    async saveChatgptAdsKey(v) { s.chatgpt = !!v.trim() },
    async refreshTraffic() { run() },
  }
}
