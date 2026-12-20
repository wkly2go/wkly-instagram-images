// 서버 밖 감시용 /health (2026-12-20 대표 '제안 모두 실행해' — 제안 9번)
// 깃허브 예약 감시(uptime.yml)는 깃허브가 붐비면 몇 시간씩 건너뛰어(12/19~20 실제 3시간 간격) 무료 외부 감시 서비스가 5분마다 이 주소를 부르게 한다.
// 로그인 서버(auth/v1/health)와 DB 를 거치는 호출(monitor_ping · p_source 'health' — 대표 확인 목록이 외부 감시가 도는지 봄) 둘 다 되면 200 'ok', 하나라도 안 되면 503.
// 주소 · 공개 키는 화면에 이미 들어 있는 공개 값(erp/.env.production 과 같아야 함 — 시험이 확인). 비밀 값은 쓰지 않는다.

export const PUBLIC_SUPABASE_URL = 'https://hophgcpszenrvchvbkav.supabase.co'
export const PUBLIC_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhvcGhnY3BzemVucnZjaHZia2F2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE4Mjk5MzgsImV4cCI6MjEwNzQwNTkzOH0.PN42_knCXZUcbAV7tCnGAtpp_0lMSuf9NgYVBxgDOwI'

export interface HealthResult { ok: boolean; auth: number; db: number; ms: number }

/** 깃허브 감시와 같은 판정: 로그인 200 · DB 200/204 (404 = 함수만 없음 · DB 는 응답) */
export const healthOk = (auth: number, db: number) => auth === 200 && (db === 200 || db === 204 || db === 404)

export function healthBody(r: HealthResult): string {
  return r.ok ? `ok ${r.ms}ms` : `down auth=${r.auth} db=${r.db} ${r.ms}ms`
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>

async function status(fetcher: Fetch, url: string, init: RequestInit, timeoutMs: number): Promise<number> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const res = await fetcher(url, { ...init, signal: ctl.signal })
    return res.status
  } catch {
    return 0
  } finally {
    clearTimeout(t)
  }
}

export async function checkHealth(fetcher: Fetch = fetch, timeoutMs = 8000, now: () => number = Date.now): Promise<HealthResult> {
  const t0 = now()
  const head = { apikey: PUBLIC_SUPABASE_ANON_KEY }
  const [auth, db] = await Promise.all([
    status(fetcher, `${PUBLIC_SUPABASE_URL}/auth/v1/health`, { headers: head }, timeoutMs),
    status(fetcher, `${PUBLIC_SUPABASE_URL}/rest/v1/rpc/monitor_ping`, { method: 'POST', headers: { ...head, Authorization: `Bearer ${PUBLIC_SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' }, body: '{"p_source":"health"}' }, timeoutMs),
  ])
  return { ok: healthOk(auth, db), auth, db, ms: now() - t0 }
}
