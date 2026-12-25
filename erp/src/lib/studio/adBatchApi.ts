// 다음 주 광고 소재 묶음 (DB 20261226010000_ad_batches · 함수 ad-creative-week)
import type { SupabaseClient } from '@supabase/supabase-js'
import { nextMonday } from '../../../supabase/functions/ad-creative-week/week.ts'
import { ApiError } from '../api'

export interface AdBatchItem { id: string; sort: number; channel: 'instagram' | 'google' | 'naver'; title: string; description: string; body: string; lines: string[]; landing: string; why: string; picked: boolean; photo: { title: string; image_url: string } | null }
export interface AdBatch { id: string; week_on: string; status: '쓰는 중' | '승인 대기' | '승인' | '돌려보냄' | '실패'; error: string | null; decided_at: string | null; decide_note: string; items: AdBatchItem[] }
export interface AdBatchDesk { on: boolean; may: boolean }
export interface AdBatchApi {
  adBatchDesk(): Promise<AdBatchDesk | null>
  /** 최근 묶음부터 */
  adBatches(): Promise<AdBatch[]>
  /** 관리자만. 다음 주 묶음을 지금 만든다 (1분 안팎) */
  makeAdBatch(): Promise<void>
  /** 관리자만. 본 소재가 그대로일 때만 정해진다 */
  decideAdBatch(b: AdBatch, approve: boolean, picks: string[], note: string): Promise<void>
  switchAdBatch(on: boolean): Promise<void>
}

export function createSupabaseAdBatchApi(sb: SupabaseClient): AdBatchApi {
  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(e.message) }
  return {
    async adBatchDesk() { const r = await sb.rpc('ad_batch_desk'); fail(r.error); return r.data as AdBatchDesk | null },
    async adBatches() {
      const r = await sb.from('ad_batches').select('id,week_on,status,error,decided_at,decide_note,items:ad_batch_items(id,sort,channel,title,description,body,lines,landing,why,picked,photo:ad_photos(title,image_url))').order('week_on', { ascending: false }).limit(8)
      fail(r.error)
      return ((r.data ?? []) as unknown as AdBatch[]).map(b => ({ ...b, items: [...b.items].sort((x, y) => x.sort - y.sort) }))
    },
    async makeAdBatch() {
      const { error } = await sb.functions.invoke('ad-creative-week', { body: { action: 'make' } })
      if (!error) return
      const said = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null | undefined
      throw new ApiError(said?.error ?? '연결하지 못했습니다. 잠시 뒤 다시 해 주세요.')
    },
    async decideAdBatch(b, approve, picks, note) { fail((await sb.rpc('ad_batch_decide', { p_id: b.id, p_approve: approve, p_seen: b.items.map(i => i.id), p_picks: picks, p_note: note })).error) },
    async switchAdBatch(on) { fail((await sb.rpc('ad_batch_switch', { p_on: on })).error) },
  }
}

export function createDemoAdBatchApi(): AdBatchApi {
  const pic = (tone: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 50 50"><path fill="${tone}" d="M0 0h50v50H0z"/><path fill="#fff" d="M8 20h34v22H8z"/></svg>`)}`
  const item = (sort: number, channel: AdBatchItem['channel'], title: string, description: string, tone: string, more: Partial<AdBatchItem> = {}): AdBatchItem => ({ id: `demo-ab${sort}`, sort, channel, title, description, body: '', lines: [], landing: 'https://www.thewklyn.com/space', why: '공간을 고르는 기준을 먼저 보여 줍니다.', picked: false, photo: { title: '[예시] 대관 공간', image_url: pic(tone) }, ...more })
  let on = true, list: AdBatch[] = [{
    id: 'demo-ab', week_on: nextMonday(), status: '승인 대기', error: null, decided_at: null, decide_note: '',
    items: [
      item(1, 'instagram', '팝업 공간, 도면과 상권을 함께 보세요', '대관 공간과 상권 분석을 한곳에', '#c4c8d0', { lines: ['팝업 열 공간', '상권까지 보고 고르기'], body: '더위클리는 대관 공간마다 도면과 위치, 상권 분석을 함께 정리합니다. 대관만 문의하셔도 됩니다.' }),
      item(2, 'instagram', '팝업 기획부터 운영까지 함께 상담하세요', '기획, 디자인, 시공, 운영 문의', '#b3b8c2', { lines: ['팝업 준비', '어디서 시작할까요'], body: '공간을 정하기 전부터 운영까지 더위클리와 상담하실 수 있습니다.', landing: 'https://www.thewklyn.com/inquiry' }),
      item(3, 'google', '팝업 대관, 상권 분석까지', '공간마다 도면과 위치, 상권 분석을 함께 비교해 보세요.', '#d9dce1'),
      item(4, 'google', '팝업 담당자 인터뷰', '팝업을 연 브랜드 담당자의 준비 과정과 운영 이야기를 읽어 보세요.', '#c4c8d0', { landing: 'https://www.thewklyn.com/interview' }),
      item(5, 'naver', '팝업 공간 비교하기', '공간마다 도면과 위치, 상권 분석을 함께 비교해 보세요.', '#b3b8c2'),
      item(6, 'naver', '팝업 기획 운영 상담', '기획과 디자인, 시공, 운영까지 한 번에 문의하실 수 있습니다.', '#d9dce1', { landing: 'https://www.thewklyn.com/inquiry' }),
    ],
  }]
  return {
    async adBatchDesk() { return { on, may: true } },
    async adBatches() { return structuredClone(list) },
    async makeAdBatch() { throw new ApiError('체험 모드에서는 새로 만들지 않습니다.') },
    async decideAdBatch(b, approve, picks, note) { list = list.map(x => (x.id === b.id ? { ...x, status: approve ? '승인' : '돌려보냄', decide_note: note, decided_at: new Date().toISOString(), items: x.items.map(i => ({ ...i, picked: approve && picks.includes(i.id) })) } : x)) },
    async switchAdBatch(v) { on = v },
  }
}
