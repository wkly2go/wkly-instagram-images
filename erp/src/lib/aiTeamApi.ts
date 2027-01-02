// 여러 회사 AI 함께 묻기 (DB 20270101060000_ai_team · 서버 함수 ai-team) — 2027-01-01 대표 '모든 ai들이 협업할 수 있는 구조를 만들어'
import type { SupabaseClient } from '@supabase/supabase-js'
import { settle, type AiAsk, type AiMember, type Kind, type Provider, type Turn } from './aiTeam'
import { demoTalk, seatsFor, type AiTalk, type Fit, type Talker, type TalkGate, type TalkMark, type Track } from './aiTalk'
import { ApiError } from './api'

export interface AiTeamApi {
  /** 모두 관리자만 */
  aiMembers(): Promise<AiMember[]>
  connectAi(provider: Provider, key: string): Promise<void>
  /** ChatGPT: 제작실에 등록해 둔 열쇠를 같이 쓰기 */
  shareAiKey(): Promise<void>
  removeAiKey(provider: Provider): Promise<AiMember[]>
  setAiMember(provider: Provider, v: { use?: boolean; limit?: number }): Promise<AiMember[]>
  askAis(v: { question: string; kind: Kind; providers: Provider[] }): Promise<string>
  listAiAsks(): Promise<AiAsk[]>
  removeAiAsk(id: string): Promise<void>
  /** 함께 만들기 (DB 20270102150000_ai_talk): 두 AI 가 맡은 일을 이어받아 한 결과물을 만든다 */
  aiTalkGates(): Promise<TalkGate[]>
  aiTalkFit(): Promise<Fit>
  startAiTalk(v: { goal: string; track: Track; providers: Talker[]; lead: Talker; stages: number }): Promise<string>
  /** 서버가 '이어 가기'로 넘긴 것을 잇는다. 다른 곳이 잇고 있으면 아무 일도 하지 않는다 */
  nextAiTalk(id: string): Promise<void>
  stopAiTalk(id: string): Promise<void>
  listAiTalks(): Promise<AiTalk[]>
  removeAiTalk(id: string): Promise<void>
  /** 그 차례가 도움이 됐는지. null 이면 평가를 지운다 */
  markAiTalk(id: string, seq: number, good: boolean | null): Promise<void>
  /** 보이는 작업에 남긴 내 평가 */
  aiTalkMarks(ids: string[]): Promise<TalkMark[]>
}

export function createSupabaseAiTeamApi(sb: SupabaseClient): AiTeamApi {
  const rpc = async <T>(fn: string, args: Record<string, unknown> = {}) => {
    const { data, error } = await sb.rpc(fn, args)
    if (error) throw new ApiError(error.message)
    return data as T
  }
  const call = async <T>(body: Record<string, unknown>) => {
    const { data, error } = await sb.functions.invoke('ai-team', { body })
    if (!error) return data as T
    const said = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null | undefined
    throw new ApiError(said?.error ?? '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.')
  }
  return {
    aiMembers: () => rpc('ai_team_status'),
    async connectAi(provider, key) { await call({ action: 'connect', provider, key }) },
    async shareAiKey() { await call({ action: 'share', provider: 'openai' }) },
    removeAiKey: provider => rpc('ai_team_key_off', { p_provider: provider }),
    setAiMember: (provider, v) => rpc('ai_team_set', { p_provider: provider, p_use: v.use ?? null, p_limit: v.limit ?? null }),
    askAis: async v => (await call<{ id: string }>({ action: 'ask', ...v })).id,
    async listAiAsks() {
      const { data, error } = await sb.from('ai_team_requests').select('id, created_at, kind, question, providers, status, answers, merged, error, usd, done_at').order('created_at', { ascending: false }).limit(20)
      if (error) throw new ApiError(error.message)
      return (data as AiAsk[]).map(a => settle(a))
    },
    async removeAiAsk(id) {
      const { error } = await sb.from('ai_team_requests').delete().eq('id', id)
      if (error) throw new ApiError(error.message)
    },
    aiTalkGates: () => rpc('ai_talk_status'),
    aiTalkFit: () => rpc('ai_talk_fit'),
    startAiTalk: async v => (await call<{ id: string }>({ action: 'talk', ...v })).id,
    async nextAiTalk(id) { await call({ action: 'talk_next', id }) },
    async stopAiTalk(id) { await rpc('ai_talk_stop', { p_id: id }) },
    async listAiTalks() {
      const { data, error } = await sb.from('ai_talks').select('id, created_at, goal, track, providers, seats, stages, status, turns, reports, error, lease_until, done_at').order('created_at', { ascending: false }).limit(20)
      if (error) throw new ApiError(error.message)
      return data as AiTalk[]
    },
    async removeAiTalk(id) {
      const { error } = await sb.from('ai_talks').delete().eq('id', id)
      if (error) throw new ApiError(error.message)
    },
    async markAiTalk(id, seq, good) { await rpc('ai_talk_mark', { p_id: id, p_seq: seq, p_good: good }) },
    async aiTalkMarks(ids) {
      if (!ids.length) return []
      const { data, error } = await sb.from('ai_talk_marks').select('talk_id, seq, good').in('talk_id', ids)
      if (error) throw new ApiError(error.message)
      return data as TalkMark[]
    },
  }
}

/** 체험 모드 — 아무 곳에도 묻지 않고 예시만 */
export function createDemoAiTeamApi(): AiTeamApi {
  const say = (provider: Provider, model: string, first: string, second: string): Turn => ({ provider, model, first, second })
  let members: AiMember[] = [
    { provider: 'claude', model: 'claude-sonnet-5-6', key: false, shared: false, free: false, ready: true, use: true, limit: null, spent: 0.42, error: null, set_at: null },
    { provider: 'openai', model: 'gpt-6.2-sol', key: true, shared: false, free: false, ready: true, use: true, limit: 5, spent: 0.31, error: null, set_at: new Date().toISOString() },
    { provider: 'google', model: 'gemini-3.8-flash', key: true, shared: false, free: false, ready: true, use: true, limit: 5, spent: 0.18, error: null, set_at: new Date().toISOString() },
    { provider: 'meta', model: 'Llama 4 Scout', key: false, shared: false, free: true, ready: true, use: true, limit: 5, spent: 0, error: null, set_at: null },
    { provider: 'xai', model: 'grok-4.3', key: false, shared: false, free: false, ready: false, use: true, limit: 5, spent: 0, error: null, set_at: null },
  ]
  const sample = (v: { question: string; kind: Kind; providers: Provider[] }, id: string): AiAsk => {
    const answers = [
      say('claude', 'claude-sonnet-5-6', '[예시] 평일은 오후 5시부터 여는 편이 낫습니다.\n퇴근길 방문이 낮 방문보다 많은 상권이기 때문입니다.', '[예시] 주말까지 늦게 열 까닭은 없습니다. 평일만 늦추는 쪽으로 고칩니다.'),
      say('openai', 'gpt-6.2-sol', '[예시] 주말은 오전 11시, 평일은 오후 4시를 권합니다.\n준비 시간을 한 시간 두세요.', '[예시] 평일 5시 안의 근거가 더 분명합니다. 다만 첫 주는 4시로 시험해 볼 만합니다.'),
      say('google', 'gemini-3.8-flash', '[예시] 먼저 이틀 동안 시간대별 방문자를 세어 보고 정하는 편이 안전합니다.', '[예시] 세어 본 뒤 정하자는 생각은 그대로입니다.'),
      say('meta', 'Llama 4 Scout', '[예시] 평일과 주말의 여는 시간을 나누는 것이 좋습니다.', '[예시] 다른 답과 같은 생각입니다.'),
    ].filter(t => v.providers.includes(t.provider))
    return { id, created_at: new Date().toISOString(), kind: v.kind, question: v.question, providers: v.providers, status: '완료', answers, error: null, usd: 0.0412, done_at: new Date().toISOString(),
      merged: { by: answers[0]?.provider ?? 'claude', answer: '[예시] 평일은 오후 5시, 주말은 오전 11시에 여는 것을 권합니다.\n첫 주 이틀은 오후 4시에도 열어 시간대별 방문자를 세어 봅니다.\n그 결과로 둘째 주 시간을 정합니다.', agree: ['평일과 주말의 여는 시간을 나눈다'], differ: ['평일 시작: Claude는 오후 5시, ChatGPT는 오후 4시', 'Gemini는 세어 본 뒤에 정하자고 함'], check: ['건물의 평일 야간 운영 가능 시간'] } }
  }
  let asks: AiAsk[] = [sample({ question: '[예시] 성수 팝업의 평일 여는 시간을 몇 시로 하면 좋을까요?', kind: 'opinion', providers: ['claude', 'openai', 'google', 'meta'] }, 'demo-ask')]
  let talks: AiTalk[] = [demoTalk()]
  const fit: Fit = [{ provider: 'claude', step: 'shape', good: 4, all: 5 }, { provider: 'openai', step: 'shape', good: 2, all: 5 }, { provider: 'claude', step: 'make', good: 2, all: 4 }, { provider: 'openai', step: 'make', good: 3, all: 4 }]
  let marks: TalkMark[] = [{ talk_id: 'demo-talk', seq: 0, good: true }, { talk_id: 'demo-talk', seq: 1, good: true }]
  const edit = (p: Provider, v: Partial<AiMember>) => { members = members.map(m => (m.provider === p ? { ...m, ...v } : m)); return structuredClone(members) }
  return {
    async aiMembers() { return structuredClone(members) },
    async connectAi(provider) { edit(provider, { key: true, ready: true, free: false, set_at: new Date().toISOString() }) },
    async shareAiKey() { edit('openai', { shared: true, ready: true }) },
    async removeAiKey(provider) { return edit(provider, { key: false, shared: false, free: provider === 'meta', ready: provider === 'meta' }) },
    async setAiMember(provider, v) { return edit(provider, v) },
    async askAis(v) { const id = `demo-${Date.now()}`; asks = [sample(v, id), ...asks]; return id },
    async listAiAsks() { return structuredClone(asks) },
    async removeAiAsk(id) { asks = asks.filter(a => a.id !== id) },
    async aiTalkGates() { return [{ provider: 'claude', model: '예시', route: '지급 크레딧', why: null }, { provider: 'openai', model: '예시', route: '지급 크레딧', why: null }, { provider: 'meta', model: 'Llama 4 Scout', route: '무료', why: null }] },
    async aiTalkFit() { return structuredClone(fit) },
    async startAiTalk(v) { const id = `demo-${Date.now()}`; talks = [demoTalk({ ...v, seats: seatsFor(v.providers, v.lead, fit), stages: 1 }, id), ...talks]; return id },
    async nextAiTalk() { /* 체험 모드는 바로 끝난 예시만 */ },
    async stopAiTalk() { /* 체험 모드에는 도는 것이 없다 */ },
    async listAiTalks() { return structuredClone(talks) },
    async removeAiTalk(id) { talks = talks.filter(t => t.id !== id) },
    async markAiTalk(id, seq, good) { marks = [...marks.filter(m => m.talk_id !== id || m.seq !== seq), ...(good === null ? [] : [{ talk_id: id, seq, good }])] },
    async aiTalkMarks(ids) { return structuredClone(marks.filter(m => ids.includes(m.talk_id))) },
  }
}
