// 프로그램 구독 자동 갱신 (2026-12-25 대표 '프로그램 구독을 항상 업데이트하고' · DB 20261225170000_company_subs_sync)
//  - 매일 08:40 예약(x-sync-key) · 관리자의 '지금 확인'도 같은 길(private.company_subs_sync_tick)
//  - 회사 지메일의 결제 · 갱신 · 해지 메일만 찾아 읽고, 읽은 사실을 DB 함수 company_sub_events_put 에 넘긴다(구독 표를 바꾸는 규칙은 그 함수에만)
//  - 읽기만: 메일을 보내거나 지우거나 라벨을 바꾸지 않는다. 메일 본문 · 카드 번호는 저장하지 않는다
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { extractText, getDocumentProxy } from 'npm:unpdf@1.4.0'
import { dedupe, dedupeKey, htmlToText, parseMail, receiptOnly, type Mail, type SubEvent } from './parse.ts'

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me'
const KNOWN = ['supabase.com', 'figma.com', 'openai.com', 'trimble.com', 'chaos.com', 'vaiv.kr', 'kcp.co.kr', 'payments-noreply@google.com', 'workspace-noreply@google.com']
const MAX_MAILS = 400

class Known extends Error {}
async function secret(name: string): Promise<string | null> {
  const { data } = await sb.rpc('gdrive_secret_get', { p_name: name })
  return typeof data === 'string' && data ? data : null
}
async function accessToken(): Promise<string> {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle()
  const [sec, refresh] = await Promise.all([secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_DRIVE_REFRESH_TOKEN')])
  if (typeof data?.value !== 'string' || !sec || !refresh) throw new Known('회사 구글 계정이 아직 연결되지 않았습니다.')
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: data.value, client_secret: sec, refresh_token: refresh, grant_type: 'refresh_token' }) })
  const b = await r.json().catch(() => ({})) as { access_token?: string }
  if (!r.ok || !b.access_token) throw new Known('회사 구글 연결이 끊겼습니다. 드라이브 설정에서 다시 연결해 주세요.')
  return b.access_token
}
interface Part { filename?: string; mimeType?: string; body?: { data?: string; attachmentId?: string }; parts?: Part[] }
interface Msg { id: string; internalDate?: string; payload?: Part & { headers?: { name: string; value: string }[] } }
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const wait = (ms: number) => new Promise(ok => setTimeout(ok, ms))
const flat = (p: Part | undefined): Part[] => (p ? [p, ...(p.parts ?? []).flatMap(flat)] : [])

async function read(token: string, days: number): Promise<{ events: SubEvent[]; mails: number; missed: number }> {
  const get = async <T>(path: string): Promise<T | null> => {
    for (let turn = 0; ; turn++) {
      const r = await fetch(`${GMAIL}/${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) })
      if (r.ok) return await r.json() as T
      if (r.status === 404) return null // 찾은 뒤 지워진 메일
      // 403 은 권한이 없을 때와 잠깐 너무 많이 물었을 때가 같은 번호라 까닭을 보고 가른다
      const why = String((await r.json().catch(() => null) as { error?: { errors?: { reason?: string }[] } } | null)?.error?.errors?.[0]?.reason ?? '').replace(/[^\w]/g, '').slice(0, 40)
      if ((r.status === 429 || r.status >= 500 || /ratelimit|quota/i.test(why)) && turn < 4) { await wait(2000 * 2 ** turn); continue }
      console.error('subs-sync gmail', r.status, why)
      if (r.status === 401 || r.status === 403) throw new Known(/ratelimit|quota/i.test(why) ? '지메일이 잠시 막았습니다. 조금 뒤 다시 확인해 주세요.' : '지메일 읽기 권한이 없습니다. 드라이브 설정에서 다시 연결해 주세요.')
      throw new Error(`gmail ${r.status}`)
    }
  }
  const search = async (q: string) => {
    const ids: string[] = []
    let page = ''
    do {
      const b = await get<{ messages?: { id: string }[]; nextPageToken?: string }>(`messages?maxResults=100&q=${encodeURIComponent(`newer_than:${days}d ${q}`)}${page && `&pageToken=${page}`}`)
      ids.push(...(b?.messages ?? []).map(x => x.id)); page = b?.nextPageToken ?? ''
    } while (page && ids.length < MAX_MAILS)
    if (page) throw new Known('한 번에 읽을 메일이 너무 많습니다.')
    return ids
  }
  const [known, found, receipts] = await Promise.all([
    search(`{${KNOWN.map(k => `from:${k}`).join(' ')}}`),
    search('-from:thewklyn.com -from:resend.dev -from:github.com -from:anthropic.com -category:promotions subject:{구독 멤버십 정기결제 "정기 결제" "자동 결제" 이용권 subscription membership}'),
    search('from:anthropic.com subject:receipt'),
  ])
  const base = (m: Msg) => {
    const h = (n: string) => m.payload?.headers?.find(x => x.name.toLowerCase() === n)?.value ?? ''
    return { id: m.id, from: h('from'), subject: h('subject'), day: new Date(Number(m.internalDate) + 9 * 3600_000).toISOString().slice(0, 10), trusted: /d(?:kim|marc)=pass/i.test(h('authentication-results')) }
  }
  const events: SubEvent[] = []
  let missed = 0
  const each = async (ids: string[], one: (id: string) => Promise<void>) => {
    // 지메일은 1분에 읽는 양이 정해져 있어 다섯 통씩 1.2초 간격으로 (회사 메일 가져오기와 같은 계정을 나눠 씀)
    for (let i = 0; i < ids.length; i += 5) {
      await Promise.all([wait(1200), ...ids.slice(i, i + 5).map(id => one(id).catch(e => { if (e instanceof Known) throw e; missed++; console.error('subs-sync mail', e instanceof Error ? e.name : 'error') }))])
    }
  }
  const ids = [...new Set([...known, ...found])]
  await each(ids, async id => {
    const m = await get<Msg>(`messages/${id}?format=full`)
    if (!m) return
    const parts = flat(m.payload), body = (type: string) => parts.filter(p => p.mimeType === type && !p.filename && p.body?.data).map(p => new TextDecoder().decode(bytes(p.body!.data!))).join('\n')
    const mail: Mail = { ...base(m), text: htmlToText(body('text/html')) || body('text/plain') }
    if (/payments-noreply@google\.com/i.test(mail.from) && /workspace/i.test(mail.subject)) {
      const pdf = parts.find(p => /\.pdf$/i.test(p.filename ?? '') && p.body?.attachmentId)
      const file = pdf && await get<{ data?: string }>(`messages/${id}/attachments/${pdf.body!.attachmentId}`)
      if (file?.data) mail.pdf = (await extractText(await getDocumentProxy(bytes(file.data)), { mergePages: true })).text
    }
    events.push(...parseMail(mail))
  })
  // 클로드 영수증은 제목 · 날짜만 받는다(본문을 받지 않음)
  await each(receipts, async id => {
    const m = await get<Msg>(`messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Authentication-Results`)
    if (m) events.push(...receiptOnly(base(m)))
  })
  return { events: dedupe(events), mails: ids.length + receipts.length, missed }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  const key = await secret('GDRIVE_SYNC_KEY')
  if (!key || req.headers.get('x-sync-key') !== key) return json({ error: 'forbidden' }, 403)
  const b = await req.json().catch(() => ({})) as { days?: number; quiet?: boolean }
  const days = Math.min(400, Math.max(1, Math.round(Number(b.days) || 21)))
  const info: Record<string, unknown> = { at: new Date().toISOString() }
  try {
    const got = await read(await accessToken(), days)
    const { data, error } = await sb.rpc('company_sub_events_put', { p_events: got.events.map(e => ({ ...e, dedupe: dedupeKey(e) })), p_quiet: b.quiet === true })
    if (error) throw new Error(`put ${error.code}`)
    Object.assign(info, { ok: true, mails: got.mails, missed: got.missed, ...(data as object) })
  } catch (e) {
    console.error('subs-sync', e instanceof Error ? e.message : 'error')
    Object.assign(info, { ok: false, error: e instanceof Known ? e.message : '메일을 확인하지 못했습니다.' })
  }
  await sb.from('app_settings').upsert({ key: 'company_subs_sync', value: info, updated_at: new Date().toISOString() }, { onConflict: 'key' })
  return json(info, info.ok ? 200 : 500)
})
