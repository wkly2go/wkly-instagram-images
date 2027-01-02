// 이전 기록은 기존 접근 권한으로만 조회한다.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AiAsk } from './aiTeam'
import type { AiTalk } from './aiTalk'
import { ApiError } from './api'

export interface AiTeamApi {
  listAiAsks(): Promise<AiAsk[]>
  listAiTalks(): Promise<AiTalk[]>
}

export function createSupabaseAiTeamApi(sb: SupabaseClient): AiTeamApi {
  return {
    async listAiAsks() {
      const { data, error } = await sb.from('ai_team_requests').select('id, created_at, kind, question, providers, status, answers, merged, error, usd, done_at').order('created_at', { ascending: false }).limit(20)
      if (error) throw new ApiError(error.message)
      return data as AiAsk[]
    },
    async listAiTalks() {
      const { data, error } = await sb.from('ai_talks').select('id, created_at, goal, track, providers, seats, stages, status, turns, reports, error, lease_until, done_at').order('created_at', { ascending: false }).limit(20)
      if (error) throw new ApiError(error.message)
      return data as AiTalk[]
    },
  }
}

export function createDemoAiTeamApi(): AiTeamApi {
  return { listAiAsks: async () => [], listAiTalks: async () => [] }
}
