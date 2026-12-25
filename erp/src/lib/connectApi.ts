// 외부 연결 (DB 20261225110000_connect_hub · 서버 함수 connect) — 클로드의 커넥터처럼 주소 하나로 그 사이트의 로그인 창을 열어 연결
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'

export interface Connection { id: string; url: string; name: string; tools: { name: string; title: string; read: boolean }[]; error: string | null; checked_at: string }
export interface ConnectApi {
  /** 관리자만 */
  listConnections(): Promise<Connection[]>
  /** 관리자만 · 로그인 주소를 돌려준다. 로그인이 필요 없는 곳이면 바로 연결하고 null */
  startConnection(url: string, name: string): Promise<string | null>
  checkConnection(id: string): Promise<void>
  removeConnection(id: string): Promise<void>
}

export function createSupabaseConnectApi(sb: SupabaseClient): ConnectApi {
  const call = async <T>(body: Record<string, unknown>) => {
    const { data, error } = await sb.functions.invoke('connect', { body })
    if (!error) return data as T
    const said = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null | undefined
    throw new ApiError(said?.error ?? '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.')
  }
  return {
    async listConnections() {
      const { data, error } = await sb.from('connections').select('id, url, name, tools, error, checked_at').order('name')
      if (error) throw new ApiError(error.message)
      return data as Connection[]
    },
    async startConnection(url, name) { return (await call<{ login?: string }>({ action: 'start', url, name })).login ?? null },
    async checkConnection(id) { await call({ action: 'check', id }) },
    async removeConnection(id) { await call({ action: 'remove', id }) },
  }
}

/** 체험 모드 — 아무 곳에도 연결하지 않는다 */
export function createDemoConnectApi(): ConnectApi {
  let rows: Connection[] = []
  return {
    async listConnections() { return structuredClone(rows) },
    async startConnection(url, name) {
      if (!/^https:\/\/[^/]+\.[^/]+/.test(url)) throw new ApiError('https로 시작하는 공개 주소만 연결할 수 있습니다.')
      rows = [...rows.filter(r => r.url !== url), { id: url, url, name: name || new URL(url).hostname, tools: [{ name: 'list', title: '목록 보기', read: true }], error: null, checked_at: new Date().toISOString() }]
      return null
    },
    async checkConnection() { /* 체험 모드 */ },
    async removeConnection(id) { rows = rows.filter(r => r.id !== id) },
  }
}
