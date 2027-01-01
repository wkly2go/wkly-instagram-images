// 내 구글 계정(개인 메일 · 회사 메일)의 캘린더를 인트라넷 달력에서 보기 (2026-12-28 대표 '켈린더에 개인 메일 사용가능하게 만들어')
//   connect {code}   → 고른 구글 계정을 본인 이름으로 저장 (열쇠는 금고 'PA_<id>' · 20261220090000_personal_accounts)
//   gmail {email,url,pass} → 개인 지메일: 일정은 구글 캘린더의 비공개 주소, 메일은 앱 비밀번호(관리자만 · 비서가 1:1 에서만 읽음) (로그인 창이 막히는 계정용 · 2027-01-01 · gcal.ts)
//   events {from,to} → 본인 계정들(구글 · 네이버)의 일정. 저장하지 않고 그때그때 읽어 본인에게만 돌려줌
//   네이버는 메일 연결(naver-mail personal_add)에 쓴 애플리케이션 비밀번호로 캘린더도 읽음 (2027-01-01 · dav.ts)
// 읽기만 한다. 업무 일지 · 팀 달력 · 알림 · 다른 사람에게 옮기는 길을 만들지 말 것. verify_jwt true.
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import ICAL from 'npm:ical.js@2.2.1'
import { checkRange, slim, type GEvent, type MyEvent } from './rules.ts'
import { NAVER_REFUSED, readNaver } from './dav.ts'
import { icsEvents } from './ics.ts'
import { addFeed, appPass, icalOf, keptOf, near, readFeeds, readIcal } from './gcal.ts'
import { naverCheck } from '../agent-chat/personal.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })

interface Account { id: string; provider: string; email: string; label: string | null }
const CAL = 'https://www.googleapis.com/auth/calendar.readonly'
const AGAIN = "'구글 추가'를 눌러 다시 연결해 주세요."
const tokens = new Map<string, { token: string; exp: number }>()

async function client() {
  const [{ data: id }, { data: secret }] = await Promise.all([
    sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle(),
    sb.rpc('gdrive_secret_get', { p_name: 'GOOGLE_CLIENT_SECRET' }),
  ])
  if (typeof id?.value !== 'string' || typeof secret !== 'string' || !secret) throw new Error('회사 구글 로그인 연결 설정이 먼저 필요합니다.')
  return { client_id: id.value, client_secret: secret }
}
const oauth = async (body: Record<string, string>) => {
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body), signal: AbortSignal.timeout(15000) })
  return { ok: r.ok, status: r.status, b: (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string } }
}
async function access(a: Account): Promise<string> {
  const c = tokens.get(a.id)
  if (c && c.exp > Date.now() + 60_000) return c.token
  const { data: refresh } = await sb.rpc('personal_account_secret', { p_id: a.id })
  if (typeof refresh !== 'string' || !refresh || refresh === '-') throw new Error(`연결이 끊겼습니다. ${AGAIN}`)
  const { ok, status, b } = await oauth({ ...(await client()), refresh_token: refresh, grant_type: 'refresh_token' })
  if (!ok || !b.access_token) throw new Error(status >= 500 ? '구글이 잠시 답하지 않습니다.' : `연결이 끊겼습니다. ${AGAIN}`)
  tokens.set(a.id, { token: b.access_token, exp: Date.now() + (b.expires_in ?? 3600) * 1000 })
  return b.access_token
}
async function google<T>(token: string, path: string, id: string): Promise<T> {
  const r = await fetch(`https://www.googleapis.com/calendar/v3/${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) })
  if (r.status === 401 || r.status === 403) tokens.delete(id)
  if (r.status === 401 || r.status === 403) throw new Error(`캘린더를 읽을 권한이 없습니다. ${AGAIN}`)
  if (!r.ok) throw new Error(`구글 캘린더 오류 ${r.status}`)
  return (await r.json()) as T
}
/** events 가 null 이면 이 계정에는 일정이 연결돼 있지 않음 (메일만) */
interface Got { events: MyEvent[] | null; error?: string | null }
async function read(a: Account, from: string, to: string): Promise<Got> {
  const { data: kept } = await sb.rpc('personal_account_secret', { p_id: a.id })
  const app = keptOf(kept)
  if (app) return app.feeds.length ? await readFeeds(app.feeds, ics => icsEvents(ICAL, near(ics, from, to), a.email, from, to, 'https://calendar.google.com/calendar/r')) : { events: null }
  const token = await access(a)
  // 내가 주인인 캘린더만: 공휴일 · 구독한 달력(인트라넷 일정 포함)은 빼서 두 번 보이지 않게
  const { items = [] } = await google<{ items?: { id: string; selected?: boolean; primary?: boolean }[] }>(token, 'users/me/calendarList?minAccessRole=owner&maxResults=50', a.id)
  const mine = items.filter(c => c.primary || c.selected).slice(0, 8)
  const end = new Date(Date.parse(`${to}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10)
  const lists = await Promise.all(mine.map(async c => {
    const all: GEvent[] = []
    let page = ''
    for (let i = 0; i < 4; i++) {
      const q = new URLSearchParams({ timeMin: `${from}T00:00:00+09:00`, timeMax: `${end}T00:00:00+09:00`, singleEvents: 'true', orderBy: 'startTime', maxResults: '250', timeZone: 'Asia/Seoul', ...(page ? { pageToken: page } : {}) })
      const b = await google<{ items?: GEvent[]; nextPageToken?: string }>(token, `calendars/${encodeURIComponent(c.id)}/events?${q}`, a.id)
      all.push(...(b.items ?? []))
      if (!(page = b.nextPageToken ?? '')) break
    }
    return slim(all, a.email)
  }))
  return { events: lists.flat() }
}

async function readNaverCal(a: Account, from: string, to: string): Promise<Got> {
  const { data: pass } = await sb.rpc('personal_account_secret', { p_id: a.id })
  if (typeof pass !== 'string' || !pass || pass === '-') throw new Error('연결이 끊겼습니다. 다시 연결해 주세요.')
  return { events: await readNaver(a.email, pass, from, to, ics => {
    try { return icsEvents(ICAL, ics, a.email, from, to) } catch { console.warn('일정 파일 하나를 읽지 못함'); return [] }
  }) }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  try {
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } })
    const [{ data: who }, { data: active }] = await Promise.all([caller.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer /i, '')), caller.rpc('is_active_member')])
    const me = who?.user?.id
    if (!me || active !== true) return json({ error: '로그인한 팀원만 쓸 수 있습니다.' }, 401)
    const body = (await req.json().catch(() => ({}))) as { action?: string; email?: unknown; pass?: unknown; url?: unknown; code?: unknown; from?: unknown; to?: unknown }

    if (body.action === 'gmail') {
      const feed = body.url ? icalOf(body.url) : null, pass = body.pass ? appPass(body.pass) : null
      if (body.url && !feed) return json({ error: "비공개 주소가 아닙니다. 'iCal 형식의 비공개 주소'를 복사해 주세요." }, 400)
      if (body.pass && !pass) return json({ error: '앱 비밀번호는 영문 16자입니다. 평소 구글 비밀번호가 아니라 구글이 새로 만들어 준 것을 넣어 주세요.' }, 400)
      if (!feed && !pass) return json({ error: '일정 주소나 앱 비밀번호를 넣어 주세요.' }, 400)
      const email = (typeof body.email === 'string' && body.email.trim() ? body.email : feed?.account ?? '').trim().toLowerCase()
      if (!/^[^\s@"\\]+@[^\s@"\\]+\.[^\s@"\\]+$/.test(email)) return json({ error: '지메일 주소를 적어 주세요.' }, 400)
      if (feed && feed.account !== email && !feed.account.endsWith('calendar.google.com')) return json({ error: `이 일정 주소는 ${feed.account} 것입니다. 지메일 주소를 확인해 주세요.` }, 400)
      // 메일은 지금처럼 관리자만 (비서가 관리자와의 1:1 에서만 읽음)
      if (pass && (await caller.rpc('is_admin')).data !== true) return json({ error: '메일 연결은 관리자만 할 수 있습니다. 일정 주소만 넣어 주세요.' }, 403)
      // 앞에 하나만 넣었으면 그것을 남기고 더한다. 앞의 것을 못 읽었으면 지워질 수 있어 저장하지 않음
      const { data: rows, error: listed } = await caller.rpc('my_personal_accounts')
      const had = ((rows ?? []) as Account[]).find(a => a.provider === 'google' && a.email === email)
      const kept = had ? await sb.rpc('personal_account_secret', { p_id: had.id }) : null
      if (listed || kept?.error) return json({ error: '앞에 연결한 내용을 읽지 못해 저장하지 않았습니다. 잠시 뒤 다시 해 주세요.' }, 500)
      const old = keptOf(kept?.data)
      if (typeof kept?.data === 'string' && kept.data && kept.data !== '-' && !old) return json({ error: '이미 로그인으로 연결한 계정입니다. 바꾸려면 먼저 그 계정의 연결을 끊어 주세요.' }, 400)
      // 둘 다 실제로 열리는지 본 뒤에만 저장
      if (feed) await readIcal(feed.url)
      if (pass) try { await naverCheck(email, pass) } catch (e) {
        console.warn('gmail imap', e instanceof Error ? e.message.replaceAll(pass, '***').slice(0, 120) : 'error')
        return json({ error: '구글이 메일 로그인을 받지 않았습니다. 지메일 주소와 앱 비밀번호가 같은 계정 것인지 확인하고, 앱 비밀번호를 새로 만들어 넣어 주세요.' }, 400)
      }
      const { data: id, error } = await sb.rpc('personal_account_save', { p_owner: me, p_provider: 'google', p_email: email, p_label: null, p_secret: JSON.stringify({ feeds: feed ? addFeed(old?.feeds ?? [], feed.url) : old?.feeds ?? [], pass: pass ?? old?.pass }), p_scopes: 'app' })
      if (error) return json({ error: `저장하지 못했습니다: ${error.message}` }, 400)
      tokens.delete(String(id))
      return json({ ok: true, account: email })
    }

    if (body.action === 'connect') {
      if (typeof body.code !== 'string' || !body.code) return json({ error: '구글 로그인 코드가 없습니다.' }, 400)
      const { ok, status, b } = await oauth({ ...(await client()), code: body.code, redirect_uri: 'postmessage', grant_type: 'authorization_code' })
      if (!ok || !b.access_token) return json({ error: `구글 연결 실패: ${b.error_description ?? b.error ?? status}` }, 400)
      if (!(b.scope ?? '').split(' ').includes(CAL)) return json({ error: '구글 창에서 캘린더 보기를 체크하고 다시 연결해 주세요.' }, 400)
      if (!b.refresh_token) return json({ error: '구글이 연결 열쇠를 주지 않았습니다. 그 계정의 구글 계정 › 보안 › 타사 앱에서 이 앱을 지운 뒤 다시 연결해 주세요.' }, 400)
      const u = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${b.access_token}` } }).then(r => (r.ok ? r.json() : null)).catch(() => null) as { email?: string } | null
      if (!u?.email) return json({ error: '구글 계정의 메일 주소를 읽지 못했습니다. 다시 시도해 주세요.' }, 400)
      const { data: id, error } = await sb.rpc('personal_account_save', { p_owner: me, p_provider: 'google', p_email: u.email, p_label: null, p_secret: b.refresh_token, p_scopes: b.scope ?? CAL })
      if (error) return json({ error: `저장하지 못했습니다: ${error.message}` }, 400)
      tokens.delete(String(id))
      return json({ ok: true, account: u.email })
    }

    if (body.action === 'events') {
      const range = checkRange(body.from, body.to)
      if (!range) return json({ error: '기간을 확인해 주세요.' }, 400)
      // 본인 목록(지난번 오류까지) — 네이버가 로그인을 거절한 계정은 다시 연결할 때까지 두드리지 않음
      const { data, error } = await caller.rpc('my_personal_accounts')
      if (error) return json({ error: '연결한 계정을 읽지 못했습니다.' }, 500)
      const accounts = (data ?? []) as (Account & { last_error: string | null })[]
      const errors: { account: string; error: string }[] = []
      const events = (await Promise.all(accounts.map(async a => {
        const naver = a.provider === 'naver'
        if (naver && a.last_error?.startsWith(NAVER_REFUSED)) { errors.push({ account: a.email, error: a.last_error }); return [] }
        try {
          const got = await (naver ? readNaverCal : read)(a, range.from, range.to)
          // 메일만 연결한 계정의 메일 오류를 일정이 지우지 않게
          if (!got.events) return []
          if (got.error) errors.push({ account: a.email, error: got.error })
          await sb.rpc('personal_account_mark', { p_id: a.id, p_error: got.error ?? null })
          return got.events
        } catch (e) {
          const m = e instanceof Error ? e.message : '읽지 못했습니다.'
          errors.push({ account: a.email, error: m })
          await sb.rpc('personal_account_mark', { p_id: a.id, p_error: m })
          return []
        }
      }))).flat()
      return json({ events, errors, accounts: accounts.length })
    }
    return json({ error: '모르는 요청입니다.' }, 400)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : '알 수 없는 오류' }, 500)
  }
})
