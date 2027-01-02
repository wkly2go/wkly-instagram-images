// 인사 서류 · 보낸 급여명세서 · 교육 기록 → 대표 개인 드라이브 자동 백업 (2027-01-02 대표 '대표 드라이브로')
//  - 10분마다 예약(private.hr_backup_tick · 연결했고 할 일이 있을 때만) · x-sync-key = GDRIVE_SYNC_KEY
//  - 화면(관리자만): status · setup(클라이언트) · connect(구글 로그인 코드) · run
//  - 새 폴더 · 새 파일만 만듦. 고치거나 지우지 않음. 권한은 drive.file 하나라 대표의 다른 자료는 못 읽음
//  - 오류 글에 사람 이름 · 금액 · 열쇠를 넣지 않음
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { fileName, html, PLACE, rootName, SCOPE, sharedAccount, type Row } from './rules.ts'

const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const FOLDER = 'application/vnd.google-apps.folder', GDOC = 'application/vnd.google-apps.document', CHUNK = 8 * 1024 * 1024
interface Link { client_id: string | null; account: string | null; connected_at: string | null; folders: Record<string, string>; ran_at: string | null; last_error: string | null }

const secret = async (p_name: string) => { const { data } = await sb.rpc('hr_backup_secret_get', { p_name }); return typeof data === 'string' && data ? data : null }
const link = async (): Promise<Link> => { const { data, error } = await sb.from('hr_backup_link').select('*').single(); if (error) throw new Error('연결 정보를 읽지 못했습니다.'); return data as Link }
const patch = async (v: Partial<Link>) => { const { error } = await sb.from('hr_backup_link').update(v).eq('one', true); if (error) throw new Error('연결 정보를 저장하지 못했습니다.') }
const form = (v: Record<string, string>) => fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(v) })

async function token(l: Link): Promise<string> {
  const [client_secret, refresh_token] = await Promise.all([secret('HR_BACKUP_CLIENT_SECRET'), secret('HR_BACKUP_REFRESH_TOKEN')])
  if (!l.client_id || !client_secret || !refresh_token) throw new Error('대표 드라이브가 연결되지 않았습니다.')
  const r = await form({ client_id: l.client_id, client_secret, refresh_token, grant_type: 'refresh_token' }), b = await r.json().catch(() => ({}))
  if (!r.ok || !b.access_token) throw new Error(b.error === 'invalid_grant' ? '구글 연결이 끊겼습니다. 다시 연결해 주세요.' : `구글 연결 확인 실패 (${r.status})`)
  return b.access_token
}
async function gd<T>(t: string, path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`https://www.googleapis.com/drive/v3/${path}`, { ...init, headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${t}` } })
  if (!r.ok) { await r.body?.cancel(); throw new Error(`드라이브 오류 ${r.status}`) }
  return await r.json() as T
}
const find = async (t: string, src: string) => (await gd<{ files?: { id: string }[] }>(t, `files?${new URLSearchParams({ q: `appProperties has { key='wklyHr' and value='${src}' } and trashed = false`, fields: 'files(id)', pageSize: '1' })}`)).files?.[0]?.id ?? null
const mkdir = async (t: string, name: string, parent: string | null) => (await gd<{ id: string }>(t, 'files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}) }) })).id
const alive = async (t: string, id: string) => {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=trashed`, { headers: { Authorization: `Bearer ${t}` } })
  if (r.status === 404) { await r.body?.cancel(); return false }
  if (!r.ok) { await r.body?.cancel(); throw new Error(`드라이브 오류 ${r.status}`) }
  return (await r.json()).trashed !== true
}
/** 이어 올리기: 50MB 파일도 통째로 메모리에 두지 않음 */
async function put(t: string, meta: Record<string, unknown>, mime: string, size: number, part: (from: number, to: number) => Promise<Uint8Array<ArrayBuffer>>): Promise<string> {
  const s = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id', { method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) }, body: JSON.stringify(meta) })
  const to = s.headers.get('location'); await s.body?.cancel()
  if (!s.ok || !to) throw new Error(`올리기 준비 실패 ${s.status}`)
  for (let from = 0; from < size; from += CHUNK) {
    const end = Math.min(from + CHUNK, size) - 1, bytes = await part(from, end)
    if (bytes.length !== end - from + 1) throw new Error('보관함 파일 크기가 기록과 다릅니다.')
    const r = await fetch(to, { method: 'PUT', headers: { 'Content-Range': `bytes ${from}-${end}/${size}` }, body: bytes })
    if (r.status === 308) { await r.body?.cancel(); continue }
    if (!r.ok) { await r.body?.cancel(); throw new Error(`올리기 실패 ${r.status}`) }
    return (await r.json() as { id: string }).id
  }
  throw new Error('올리기가 끝나지 않았습니다.')
}

async function run(until: number) {
  const l = await link(), t = await token(l), folders = { ...l.folders }, checked = new Set<string>()
  const folder = async (r: Row) => {
    const root = `${r.company}/${r.year}`, sub = `${root}/${r.kind}`
    for (const [k, name, parent] of [[root, rootName(r.company, r.year), null], [sub, PLACE[r.kind], root]] as [string, string, string | null][]) {
      if (checked.has(k)) continue
      if (!folders[k] || !await alive(t, folders[k])) { folders[k] = await mkdir(t, name, parent ? folders[parent] : null); await patch({ folders }) }
      checked.add(k)
    }
    return folders[sub]
  }
  let done = 0, failed = 0
  while (Date.now() < until) {
    const { data, error } = await sb.rpc('hr_backup_queue', { p_limit: 5 })
    if (error) throw new Error('백업할 것을 읽지 못했습니다.')
    const rows = (data ?? []) as Row[]
    if (!rows.length) break
    let bad = 0
    for (const r of rows) {
      if (Date.now() > until) break
      try {
        let id = await find(t, r.key)
        if (!id) {
          const meta = { name: fileName(r), parents: [await folder(r)], appProperties: { wklyHr: r.key } }
          if (r.kind === 'doc') {
            const signed = await sb.storage.from('hr-files').createSignedUrl(String(r.data.path), 900)
            if (!signed.data) throw new Error('보관함 파일을 찾지 못했습니다.')
            const url = signed.data.signedUrl
            id = await put(t, meta, String(r.data.mime || 'application/octet-stream'), Number(r.data.size), async (a, b) => { const p = await fetch(url, { headers: { Range: `bytes=${a}-${b}` } }); if (!p.ok) { await p.body?.cancel(); throw new Error(`보관함 파일을 받지 못했습니다 (${p.status})`) } return new Uint8Array(await p.arrayBuffer()) })
          } else {
            const bytes = new TextEncoder().encode(html(r))
            id = await put(t, { ...meta, mimeType: GDOC }, 'text/html', bytes.length, (a, b) => Promise.resolve(bytes.slice(a, b + 1)))
          }
        }
        const saved = await sb.from('hr_backups').upsert({ key: r.key, file_id: id, last_error: null, updated_at: new Date().toISOString() })
        if (saved.error) throw new Error('기록 실패')
        done++
      } catch (e) {
        bad++; failed++
        await sb.from('hr_backups').upsert({ key: r.key, tries: r.tries + 1, last_error: (e instanceof Error ? e.message : '실패').slice(0, 200), updated_at: new Date().toISOString() })
      }
    }
    if (bad) break // 같은 것을 한 번에 여러 번 두드리지 않음
  }
  await patch({ ran_at: new Date().toISOString(), last_error: failed ? `${failed}건을 백업하지 못했습니다. 저절로 다시 합니다.` : null })
  return { done, failed }
}
const safeRun = async (ms: number) => { try { return await run(Date.now() + ms) } catch (e) { const m = e instanceof Error ? e.message : '백업 실패'; await patch({ ran_at: new Date().toISOString(), last_error: m }).catch(() => undefined); throw new Error(m) } }

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST 만 됩니다.' }, 405)
  try {
    const given = req.headers.get('x-sync-key')
    if (given) { const key = await secret('GDRIVE_SYNC_KEY'); return key && given === key ? json(await safeRun(90_000)) : json({ error: 'forbidden' }, 403) }
    const Authorization = req.headers.get('Authorization') ?? ''
    if (!Authorization.startsWith('Bearer ')) return json({ error: '로그인이 필요합니다.' }, 401)
    const me = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization } }, auth: { persistSession: false } })
    if ((await me.rpc('is_admin')).data !== true) return json({ error: '관리자만 할 수 있습니다.' }, 403)
    const b = await req.json().catch(() => ({})) as { action?: string; client_id?: string; client_secret?: string; code?: string }
    if (b.action === 'setup') {
      const id = (b.client_id ?? '').trim(), sec = (b.client_secret ?? '').trim()
      if (!/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(id) || sec.length < 10 || sec.length > 200) return json({ error: '클라이언트 ID와 보안 비밀번호를 확인해 주세요.' }, 400)
      const { error } = await sb.rpc('hr_backup_secret_set', { p_name: 'HR_BACKUP_CLIENT_SECRET', p_value: sec })
      if (error) return json({ error: '저장하지 못했습니다.' }, 500)
      await patch({ client_id: id, connected_at: null, account: null })
    } else if (b.action === 'connect') {
      const l = await link(), client_secret = await secret('HR_BACKUP_CLIENT_SECRET')
      if (!l.client_id || !client_secret || !b.code) return json({ error: '구글 연결 준비를 먼저 해 주세요.' }, 400)
      const r = await form({ code: b.code, client_id: l.client_id, client_secret, redirect_uri: 'postmessage', grant_type: 'authorization_code' }), tok = await r.json().catch(() => ({}))
      if (!r.ok || !tok.access_token) return json({ error: `구글 연결에 실패했습니다 (${tok.error ?? r.status})` }, 400)
      if (!String(tok.scope ?? '').split(' ').includes(SCOPE)) return json({ error: '드라이브 권한이 빠졌습니다. 다시 연결할 때 드라이브 항목을 체크해 주세요.' }, 400)
      if (!tok.refresh_token) return json({ error: '구글이 계속 쓰는 연결을 주지 않았습니다. 다시 연결해 주세요.' }, 400)
      const email = (await gd<{ user?: { emailAddress?: string } }>(tok.access_token, 'about?fields=user(emailAddress)')).user?.emailAddress ?? ''
      if (!email || sharedAccount(email)) return json({ error: '회사 계정은 여러 사람이 함께 써서 받지 않습니다. 대표님 개인 계정으로 연결해 주세요.' }, 400)
      const { error } = await sb.rpc('hr_backup_secret_set', { p_name: 'HR_BACKUP_REFRESH_TOKEN', p_value: tok.refresh_token })
      if (error) return json({ error: '저장하지 못했습니다.' }, 500)
      const same = l.account === email
      await patch({ account: email, connected_at: new Date().toISOString(), last_error: null, ...(same ? {} : { folders: {} }) })
    } else if (b.action === 'run') await safeRun(50_000)
    const [l, c] = await Promise.all([link(), sb.rpc('hr_backup_counts')])
    return json({ client_id: l.client_id, account: l.account, connected_at: l.connected_at, ran_at: l.ran_at, last_error: l.last_error, folders: Object.entries(l.folders).filter(([k]) => k.split('/').length === 2).map(([k, id]) => ({ name: k.replace('/', ' '), url: `https://drive.google.com/drive/folders/${id}` })), ...(c.data ?? { done: 0, left: 0, failed: 0 }) })
  } catch (e) { return json({ error: e instanceof Error ? e.message : '백업 실패' }, 500) }
})
