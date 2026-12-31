// 인트라넷에서 메일 보내기 (2026-12-31 · 묶음 5 · DB 20261231233000_mail_send · verify_jwt true)
//  POST {action:'send', id, rev, seen[]} → {status, error?, gmail_id?, thread_id?}   보내기 (한 번만)
//  POST {action:'check', id}             → {status, error?, gmail_id?}              보냈는지 확인
//  POST {action:'reply', mail_id}        → {to[], cc[], subject}                    답장할 사람
//  판단은 모두 send.ts 에. 여기는 진짜 DB 와 구글을 잇기만 한다.
//  예약 작업 · 트리거 · 비서 · 에이전트가 이 함수를 부르게 만들지 말 것. 브랜드 메일 검수 표를 읽는 코드도 넣지 말 것.
//  주소 · 제목 · 본문 · 열쇠를 기록(console)에 남기지 않는다.
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { handle, type CompanyDoc, type Deps, type MailRow, type OutRow, type Person } from './send.ts'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const must = <T>(r: { data: unknown; error: unknown }): T => { if (r.error) throw new Error('db'); return r.data as T }
const setting = async (key: string) => must<{ value: unknown } | null>(await sb.from('app_settings').select('value').eq('key', key).maybeSingle())?.value
const secret = async (name: string) => { const v = must<unknown>(await sb.rpc('gdrive_secret_get', { p_name: name })); return typeof v === 'string' && v ? v : null }

function deps(authorization: string): Deps {
  // 메일 목록과 보낼 메일은 부른 사람의 권한으로 읽는다(남의 것은 DB 가 막음)
  const caller = createClient(URL_, ANON, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } })
  return {
    fetch: (u, i) => fetch(u, i), now: Date.now, wait: ms => new Promise(ok => setTimeout(ok, ms)),
    user: async token => (await caller.auth.getUser(token)).data.user?.id ?? null,
    person: async id => must<Person | null>(await sb.from('profiles').select('id,name,active,is_agent,role').eq('id', id).maybeSingle()),
    rpc: async (name, args) => { const { data, error } = await sb.rpc(name, args); return { data, error } },
    google: async () => {
      const [id, sec, refresh] = await Promise.all([setting('google_oauth_client_id'), secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_DRIVE_REFRESH_TOKEN')])
      return typeof id === 'string' && id && sec && refresh ? { clientId: id, clientSecret: sec, refreshToken: refresh } : null
    },
    account: async () => { const v = (await setting('google_drive_account')) as { email?: unknown } | null; return typeof v?.email === 'string' ? v.email : null },
    outbox: async id => must<OutRow | null>(await caller.from('mail_outbox').select('*').eq('id', id).maybeSingle()),
    mail: async id => must<MailRow | null>(await caller.from('mail_index').select('id,thread_id,from_addr,to_addr,subject,labels').eq('id', id).maybeSingle()),
    companyDoc: async id => must<CompanyDoc | null>(await sb.from('company_docs').select('file_path,admin_only,updated_at').eq('id', id).maybeSingle()),
    companyUrl: async path => must<{ signedUrl: string }>(await sb.storage.from('company-files').createSignedUrl(path, 120)).signedUrl,
    own: async addrs => (addrs.length ? must<string[]>(await sb.rpc('mail_own_among', { p_addrs: addrs })) : []),
  }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const authorization = req.headers.get('Authorization') ?? ''
  const work = handle(authorization, await req.json().catch(() => null), deps(authorization))
  // 보내는 중에 창을 닫아도 결과를 적는 데까지 마친다
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work)
  const r = await work
  return json(r.body, r.status)
})
