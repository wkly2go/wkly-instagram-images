// 네이버 메일 → 인트라넷 메일 기록 (2026-11-30 대표 지시 '네이버 이메일을 더위클리 계정으로 자동으로 불러오고싶어' → '개발해')
// - 10분마다(x-sync-key · cron naver_mail_sync) 네이버 메일함(IMAP · imap.naver.com:993)을 읽어 mail_index 에 넣는다.
//   제목 · 보낸 사람 · 받는 사람 · 날짜 · 미리보기 200자 · 첨부 이름만 (본문 · 첨부 파일은 저장하지 않음).
// - 새 메일 먼저, 남는 시간에 예전 메일을 최근 것부터 거슬러 올라감(since 날짜까지) — 메일함마다 진행 위치를 기억.
// - 휴지통 · 스팸 · 임시보관함은 읽지 않음 · 관리자가 고른 메일함도 건너뜀(app_settings naver_mail_sync.skip).
// - 메일 id 는 Message-ID 기반('naver:…')이라 메일함을 옮겨도 두 번 들어가지 않음. 네이버 메일함은 읽기만(EXAMINE) — 읽음 표시도 안 바꿈.
// - 열쇠: 금고 NAVER_MAIL_USER · NAVER_MAIL_APP_PASSWORD(네이버 2단계 인증의 애플리케이션 비밀번호 · 관리자가 화면에서 넣음).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { Imap, loginId, quote, retryAt } from './imap.ts'
import {
  type Val, cleanRow, decodeWords, fetchMap, imapDate, internalDate, isSentFolder, mailboxName, mailId, parseAddress,
  parseHeaders, previewPart, skipFolder, snippet, threadId, walkStructure,
} from './mime.ts'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined

const URL_ = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const BATCH = 40            // mails per FETCH
const NEW_PER_RUN = 200     // new mails per folder per run
const BACK_PER_RUN = 200    // older mails per run (all folders together)
const BUDGET_MS = 110_000

interface FolderState { v?: string; hi?: number; lo?: number; done?: boolean; name?: string; count?: number }
interface SyncState {
  since?: string; skip?: string[]; folders?: Record<string, FolderState>; list?: { raw: string; name: string; skipped: boolean; sent: boolean }[]
  account?: string; synced_at?: string; ok_at?: string; error?: string | null; fetched?: number; saved?: number; running_until?: string; total?: number
  retry_at?: string // 로그인이 거절된 뒤 예약이 쉬는 때까지
}

async function secret(name: string): Promise<string | null> {
  const fn = name.startsWith('NAVER_MAIL_') ? 'naver_mail_secret_get' : 'gdrive_secret_get'
  const { data } = await sb.rpc(fn, { p_name: name })
  return typeof data === 'string' && data ? data : null
}
async function readState(): Promise<SyncState> {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'naver_mail_sync').maybeSingle()
  return (data?.value && typeof data.value === 'object' ? data.value : {}) as SyncState
}
async function writeState(st: SyncState) {
  // keep skip/since that an admin may have changed while we ran
  const cur = await readState()
  const merged = { ...st, skip: cur.skip ?? st.skip ?? [], since: cur.since ?? st.since }
  await sb.from('app_settings').upsert({ key: 'naver_mail_sync', value: merged, updated_at: new Date().toISOString() })
}

async function connect(user: string, pass: string): Promise<Imap> {
  const conn = await Deno.connectTls({ hostname: 'imap.naver.com', port: 993 })
  const imap = new Imap(conn)
  await imap.greeting()
  await imap.cmd(`LOGIN ${quote(loginId(user))} ${quote(pass)}`, true)
  return imap
}

async function listFolders(imap: Imap, skip: string[]) {
  const rs = await imap.cmd('LIST "" "*"')
  const out: { raw: string; name: string; flags: string[]; skipped: boolean; sent: boolean }[] = []
  for (const r of rs) {
    if (String(r.data[0]).toUpperCase() !== 'LIST') continue
    const flags = (Array.isArray(r.data[1]) ? r.data[1] : []).map(String)
    const raw = String(r.data[3] ?? '')
    if (!raw) continue
    const sys = skipFolder(flags, raw)
    out.push({ raw, name: mailboxName(raw), flags, skipped: sys || skip.includes(raw), sent: isSentFolder(flags, raw) })
  }
  return out
}

async function uidSearch(imap: Imap, criteria: string): Promise<number[]> {
  const rs = await imap.cmd(`UID SEARCH ${criteria}`)
  const out: number[] = []
  for (const r of rs) if (String(r.data[0]).toUpperCase() === 'SEARCH') for (const x of r.data.slice(1)) { const n = Number(x); if (n > 0) out.push(n) }
  return out.sort((a, b) => a - b)
}

const HEAD = 'BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE MESSAGE-ID IN-REPLY-TO REFERENCES)]'

/** read headers + structure + preview for some UIDs of the selected folder → mail_index rows */
async function readMails(imap: Imap, uids: number[], folder: { raw: string; name: string; sent: boolean }, uidv: string) {
  const rows: Record<string, unknown>[] = []
  const rs = await imap.cmd(`UID FETCH ${uids.join(',')} (UID INTERNALDATE BODYSTRUCTURE ${HEAD})`)
  const items: { uid: number; m: Record<string, Val> }[] = []
  for (const r of rs) {
    if (String(r.data[1]).toUpperCase() !== 'FETCH') continue
    const m = fetchMap(r.data[2] ?? null)
    const uid = Number(m.UID)
    if (uid > 0) items.push({ uid, m })
  }
  for (const { uid, m } of items) {
    const headKey = Object.keys(m).find(k => k.startsWith('BODY[HEADER'))
    const h = parseHeaders(String(headKey ? m[headKey] ?? '' : ''))
    const parts = walkStructure(m.BODYSTRUCTURE ?? null)
    const att = parts.filter(p => p.attachment && p.name).map(p => p.name as string)
    let snip = ''
    const pp = previewPart(parts)
    if (pp) {
      try {
        const br = await imap.cmd(`UID FETCH ${uid} (BODY.PEEK[${pp.path}]<0.3000>)`)
        const fm = br.map(r => fetchMap(r.data[2] ?? null)).find(x => Object.keys(x).some(k => k.startsWith('BODY[')))
        const k = fm && Object.keys(fm).find(x => x.startsWith('BODY['))
        if (fm && k) snip = snippet(String(fm[k] ?? ''), pp)
      } catch { /* preview is optional */ }
    }
    const from = parseAddress(h['from'])
    const to = parseAddress(h['to'])
    const fallback = `${folder.raw}:${uidv}:${uid}`
    const row: Record<string, unknown> = {
      id: mailId(h, fallback), thread_id: threadId(h, fallback),
      from_name: from.name, from_addr: from.email, to_addr: to.email,
      subject: h['subject'] ? decodeWords(h['subject']).slice(0, 500) : null,
      snippet: snip || null,
      sent_at: internalDate(String(m.INTERNALDATE ?? '')) ?? (h['date'] && !Number.isNaN(Date.parse(h['date'])) ? new Date(h['date']).toISOString() : null),
      labels: ['NAVER', `NAVER:${folder.name}`.slice(0, 80), ...(folder.sent ? ['SENT'] : [])],
      has_attachment: att.length > 0, attachments: att.slice(0, 30),
      synced_at: new Date().toISOString(),
      files_done_at: new Date().toISOString(), // the Gmail attachment saver must not pick these up (they are not Gmail ids)
    }
    for (const k of Object.keys(row)) row[k] = cleanRow(row[k])
    rows.push(row)
  }
  return rows
}

async function save(rows: Record<string, unknown>[]): Promise<number> {
  if (!rows.length) return 0
  // same mail in two folders (or seen twice) → one row
  const uniq = [...new Map(rows.map(r => [r.id as string, r])).values()]
  const { data: have } = await sb.from('mail_index').select('id').in('id', uniq.map(r => r.id as string))
  const seen = new Set((have ?? []).map(x => x.id as string))
  const fresh = uniq.filter(r => !seen.has(r.id as string))
  if (!fresh.length) return 0
  const { error } = await sb.from('mail_index').upsert(fresh, { onConflict: 'id', ignoreDuplicates: true })
  if (!error) return fresh.length
  // 한 통이 잘못돼 묶음이 거절됐으면 한 통씩 — 그래도 모두 안 되면 DB 쪽 문제이니 멈춰 다음 예약에 다시
  let ok = 0
  for (const r of fresh) {
    const one = await sb.from('mail_index').upsert([r], { onConflict: 'id', ignoreDuplicates: true })
    if (one.error) console.warn('naver-mail 건너뜀', r.id, one.error.message); else ok++
  }
  if (!ok) throw new Error('메일 기록 저장 실패: ' + error.message)
  return ok
}

async function run(manual = false): Promise<SyncState> {
  const st = await readState()
  if (st.running_until && Date.parse(st.running_until) > Date.now()) return st
  if (!manual && st.retry_at && Date.parse(st.retry_at) > Date.now()) return st
  const [user, pass] = await Promise.all([secret('NAVER_MAIL_USER'), secret('NAVER_MAIL_APP_PASSWORD')])
  if (!user || !pass) { st.error = '네이버 메일 계정이 아직 연결되지 않았습니다.'; return st }
  const t0 = Date.now()
  st.running_until = new Date(t0 + BUDGET_MS + 20_000).toISOString()
  await writeState(st)
  const since = st.since ?? '2025-01-01'
  st.folders ??= {}
  let fetched = 0, saved = 0
  let imap: Imap | null = null
  try {
    imap = await connect(user, pass)
    const list = await listFolders(imap, st.skip ?? [])
    st.list = list.map(f => ({ raw: f.raw, name: f.name, skipped: f.skipped, sent: f.sent }))
    st.account = user
    await writeState(st) // 메일을 넣기 전에 적어야 '우리 주소'(private.mail_box)로 보고 상대를 제대로 찾음
    const live = list.filter(f => !f.skipped)
    // 1) new mail in every folder
    const opened: Record<string, { v: string; next: number }> = {}
    for (const f of live) {
      if (Date.now() - t0 > BUDGET_MS) break
      const rs = await imap.cmd(`EXAMINE ${quote(f.raw)}`)
      const v = rs.map(r => r.raw.match(/UIDVALIDITY (\d+)/i)?.[1]).find(Boolean) ?? '0'
      const next = Number(rs.map(r => r.raw.match(/UIDNEXT (\d+)/i)?.[1]).find(Boolean) ?? 0)
      const exists = Number(rs.map(r => r.raw.match(/^\* (\d+) EXISTS/i)?.[1]).find(Boolean) ?? 0)
      opened[f.raw] = { v, next }
      let fs = st.folders[f.raw]
      if (!fs || fs.v !== v) {
        // first time (or the server renumbered the folder): new mail = from now on, older mail = backfill from the top
        const top = next > 0 ? next - 1 : (await uidSearch(imap, 'ALL')).at(-1) ?? 0
        fs = { v, hi: top, lo: top + 1, done: false }
        st.folders[f.raw] = fs
      }
      fs.name = f.name; fs.count = exists
      if (exists === 0) { fs.done = true; continue }
      const fresh = (await uidSearch(imap, `UID ${(fs.hi ?? 0) + 1}:*`)).filter(u => u > (fs.hi ?? 0)).slice(0, NEW_PER_RUN)
      for (let i = 0; i < fresh.length && Date.now() - t0 < BUDGET_MS; i += BATCH) {
        const part = fresh.slice(i, i + BATCH)
        const rows = await readMails(imap, part, f, v)
        fetched += rows.length; saved += await save(rows)
        fs.hi = Math.max(fs.hi ?? 0, ...part)
      }
    }
    // 2) older mail, most recent first, until `since`
    let back = 0
    for (const f of live) {
      const fs = st.folders[f.raw]
      if (!fs || fs.done || !opened[f.raw]) continue
      if (Date.now() - t0 > BUDGET_MS || back >= BACK_PER_RUN) break
      await imap.cmd(`EXAMINE ${quote(f.raw)}`)
      const lo = fs.lo ?? 1
      const older = lo > 1 ? await uidSearch(imap, `UID 1:${lo - 1} SINCE ${imapDate(since)}`) : []
      const take = older.filter(u => u < lo).slice(-Math.max(0, BACK_PER_RUN - back)).reverse()
      if (!take.length) { fs.done = true; continue }
      for (let i = 0; i < take.length && Date.now() - t0 < BUDGET_MS; i += BATCH) {
        const part = take.slice(i, i + BATCH)
        const rows = await readMails(imap, part, f, fs.v ?? '0')
        fetched += rows.length; saved += await save(rows)
        back += part.length
        fs.lo = Math.min(fs.lo ?? Infinity, ...part)
      }
    }
    try { await imap.cmd('LOGOUT') } catch { /* ignore */ }
    st.error = null
    st.retry_at = undefined
    st.ok_at = new Date().toISOString()
  } catch (e) {
    st.error = (e instanceof Error ? e.message : String(e)).replace(pass, '***').slice(0, 300)
    st.retry_at = retryAt(st.error, Date.now())
  } finally {
    imap?.close()
    st.synced_at = new Date().toISOString()
    st.fetched = fetched; st.saved = saved
    st.total = (st.total ?? 0) + saved
    st.running_until = undefined
    await writeState(st)
    if (manual) console.log('naver-mail manual run', fetched, saved)
  }
  return st
}

/** connection check only: log in, list folders, log out (nothing saved except the folder list) */
async function test(user: string, pass: string) {
  const imap = await connect(user, pass)
  try {
    const st = await readState()
    const list = await listFolders(imap, st.skip ?? [])
    try { await imap.cmd('LOGOUT') } catch { /* ignore */ }
    return list.map(f => ({ raw: f.raw, name: f.name, skipped: f.skipped, sent: f.sent }))
  } finally { imap.close() }
}

const later = (p: Promise<unknown>) => { if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(p); else void p }

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const syncKey = req.headers.get('x-sync-key')
    if (syncKey) {
      const want = await secret('GDRIVE_SYNC_KEY')
      if (!want || syncKey !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      later(run().catch(e => console.error('naver-mail', e)))
      return json({ started: true }, 202)
    }
    const authorization = req.headers.get('Authorization') ?? ''
    if (!authorization.startsWith('Bearer ')) return json({ error: '로그인이 필요합니다.' }, 401)
    const caller = createClient(URL_, ANON, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } })
    const { data: admin } = await caller.rpc('is_admin')
    if (admin !== true) return json({ error: '관리자만 쓸 수 있습니다.' }, 403)
    const body = (await req.json().catch(() => ({}))) as { action?: string; user?: string; pass?: string; label?: string }
    if (body.action === 'personal_add') {
      // 대표 개인 네이버 메일 (2026-12-20) — 로그인만 확인하고 금고 'PA_<id>' 에 넣음 · 메일은 가져오지 않음(비서가 1:1 에서만 읽음)
      const { data: who } = await caller.auth.getUser()
      if (!who?.user?.id) return json({ error: '로그인이 필요합니다.' }, 401)
      let user = String(body.user ?? '').trim().toLowerCase()
      const pass = String(body.pass ?? '').trim()
      if (!/^[a-z0-9._-]{3,40}(@naver\.com)?$/.test(user)) return json({ ok: false, error: '네이버 아이디(또는 아이디@naver.com)를 확인해 주세요.' })
      if (pass.length < 8 || pass.length > 64 || /\s/.test(pass)) return json({ ok: false, error: '애플리케이션 비밀번호 형식을 확인해 주세요.' })
      if (!user.includes('@')) user += '@naver.com'
      try {
        const imap = await connect(user, pass)
        try { await imap.cmd('LOGOUT') } catch { /* ignore */ }
        imap.close()
      } catch (e) {
        const msg = (e instanceof Error ? e.message : String(e)).replace(pass, '***')
        return json({ ok: false, error: `네이버 로그인 실패: ${msg} — 네이버 메일 › 환경설정 › POP3/IMAP 사용함, 2단계 인증의 애플리케이션 비밀번호인지 확인해 주세요.` })
      }
      const { data: id, error } = await sb.rpc('personal_account_save', { p_owner: who.user.id, p_provider: 'naver', p_email: user, p_label: (body.label ?? '').slice(0, 30) || null, p_secret: pass, p_scopes: 'imap-read' })
      if (error) return json({ ok: false, error: error.message })
      return json({ ok: true, id, account: user })
    }
    if (body.action === 'test') {
      const [user, pass] = await Promise.all([secret('NAVER_MAIL_USER'), secret('NAVER_MAIL_APP_PASSWORD')])
      if (!user || !pass) return json({ ok: false, error: '아이디와 애플리케이션 비밀번호를 먼저 넣어 주세요.' })
      try {
        const folders = await test(user, pass)
        const st = await readState()
        await writeState({ ...st, list: folders, account: user, error: null, retry_at: undefined })
        return json({ ok: true, folders })
      } catch (e) {
        const msg = (e instanceof Error ? e.message : String(e)).replace(pass, '***').slice(0, 300)
        await writeState({ ...(await readState()), error: msg, retry_at: retryAt(msg, Date.now()) }) // 화면의 '상태'에도 남김
        return json({ ok: false, error: msg })
      }
    }
    if (body.action === 'run') {
      later(run(true).catch(e => console.error('naver-mail', e)))
      return json({ started: true }, 202)
    }
    return json({ error: '알 수 없는 요청입니다.' }, 400)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500)
  }
})
