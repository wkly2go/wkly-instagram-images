// 포트폴리오 자동 업데이트 부르기 · 화면 확인용 [시험] 자료 (첫 화면 묶음에 넣지 않게 누를 때 불러옴)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import type { State } from '../../supabase/functions/portfolio-update/rules'

export async function call<T>(sb: SupabaseClient, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.functions.invoke('portfolio-update', { body })
  if (!error) return data as T
  const why = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null
  throw new ApiError(why?.error ?? '포트폴리오 업데이트에 연결하지 못했습니다.')
}

const now: State = {
  link_until: '2027-03-27T00:00:00Z', job: null,
  posts: [2026, 2025, 2025, 2024].map((y, n) => ({
    idx: 100 - n, title: `[시험] 현장 ${n + 1} 러닝 트랙과 미디어월이 있는 플래그십 스토어`, url: 'https://www.thewklyn.com/popup-portfolio/', state: '후보', note: n === 1 ? '더위클리의 시선은 42자까지입니다. (지금 48자)' : '',
    info: { period: `${y}.07`, place: '서울 이태원', thumb: '/favicon.svg' }, draft_state: n < 2 ? '준비' : '',
    draft: n < 2 ? { en: 'SAMPLE', ko: '[시험] 플래그십 스토어', cat: 5, meta: '디자인 기획·시공 / 서울 이태원 / 2026', p: ['시험 글입니다. '.repeat(18).trim(), '시험 글입니다. '.repeat(18).trim()], why: '러닝 트랙을 계단까지 이어 다섯 층을 한 동선으로 묶는다.', how: [['바닥', '육상 트랙을 모티브로 한 그래픽'], ['벽', '역대 시계를 매립한 히스토리월'], ['집기', '충전 기능을 결합한 진열대']],
      all: Array.from({ length: 12 }, (_, i) => `/favicon.svg?${i}`), photos: Array.from({ length: 6 }, (_, i) => `/favicon.svg?${i}`) } : null,
  })),
}
export function sample(body: Record<string, unknown>): State {
  if (body.action === 'build') now.job = { id: '1', status: '만드는 중', items: (body.idxs as number[]).map(idx => ({ idx, ko: '[시험] 플래그십 스토어' })), step: '3개 중 1개를 만들었습니다', error: '', result: {}, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
  return structuredClone(now)
}
