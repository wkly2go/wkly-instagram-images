// 브랜드가 서면 인터뷰지에 올린 자료 → 회사 드라이브 자동 저장 (2026-12-26 · '구글 드라이브와 인트라넷은 무조건 연동')
// 회사 자료실 (인트라넷)/더위클리/자료/인터뷰 자료/<브랜드>/<YYMMDD>_<이름>
//  - 10분마다 예약(private.interview_files_drive_tick — 할 일이 있을 때만 부름) · x-sync-key = GDRIVE_SYNC_KEY
//  - 새 폴더 · 새 파일만 만든다(기존 파일을 고치거나 지우지 않음) · 이미 올린 것은 파일에 붙인 표시로 찾아 기록만
//  - 한 번에 5개 · 90초 안에서만
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { nameOf, placeOf, type Row } from './rules.ts'

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const FOLDER = 'application/vnd.google-apps.folder'
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
const LIST = { supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' }

async function secret(name: string): Promise<string | null> {
  const { data } = await sb.rpc('gdrive_secret_get', { p_name: name })
  return typeof data === 'string' && data ? data : null
}
async function accessToken(): Promise<string> {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle()
  const [sec, refresh] = await Promise.all([secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_DRIVE_REFRESH_TOKEN')])
  if (typeof data?.value !== 'string' || !sec || !refresh) throw new Error('회사 구글 계정이 연결되지 않았습니다.')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: data.value, client_secret: sec, refresh_token: refresh, grant_type: 'refresh_token' }),
  })
  const b = await r.json()
  if (!r.ok || !b.access_token) throw new Error(`구글 연결 만료 (${b.error ?? r.status})`)
  return b.access_token as string
}
async function gd<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`https://www.googleapis.com/drive/v3/${path}`, { ...init, headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}` } })
  if (!r.ok) throw new Error(`드라이브 오류 ${r.status}: ${(await r.text()).slice(0, 120)}`)
  return (await r.json()) as T
}

/** 하위 폴더 찾기(맥의 풀어쓴 한글 이름도 같게 봄) · 없으면 만듦 */
async function child(token: string, name: string, parent: string): Promise<string> {
  const q = `name = '${esc(name)}' and mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`
  const hit = await gd<{ files?: { id: string }[] }>(token, `files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1', ...LIST })}`)
  if (hit.files?.[0]) return hit.files[0].id
  const all = await gd<{ files?: { id: string; name: string }[] }>(token, `files?${new URLSearchParams({ q: `mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`, fields: 'files(id,name)', pageSize: '200', ...LIST })}`)
  const same = all.files?.find(f => f.name.normalize('NFC') === name.normalize('NFC'))
  if (same) return same.id
  return (await gd<{ id: string }>(token, 'files?fields=id&supportsAllDrives=true', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) })).id
}

async function upload(token: string, folder: string, name: string, mime: string, src: string, bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const boundary = `wkly${crypto.randomUUID().replace(/-/g, '')}`
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folder], appProperties: { wklyInterviewFile: src } })}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`
  const body = new Blob([head, bytes, `\r\n--${boundary}--`])
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })
  if (!r.ok) throw new Error(`올리기 실패 ${r.status}: ${(await r.text()).slice(0, 120)}`)
  return ((await r.json()) as { id: string }).id
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST 만 됩니다.' }, 405)
  const key = await secret('GDRIVE_SYNC_KEY')
  if (!key || req.headers.get('x-sync-key') !== key) return json({ error: 'forbidden' }, 403)
  const started = Date.now()
  const { data: queue, error } = await sb.rpc('interview_files_drive_queue', { p_limit: 5 })
  if (error) return json({ error: error.message }, 500)
  const rows = (queue ?? []) as Row[]
  if (!rows.length) return json({ ok: true, done: 0 })
  let token: string, root: string
  try {
    token = await accessToken()
    const { data } = await sb.from('app_settings').select('value').eq('key', 'company_drive_folder').maybeSingle()
    if (typeof data?.value !== 'string' || !data.value) throw new Error('회사 자료실 폴더가 아직 없습니다.')
    root = data.value
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500)
  }
  const folders = new Map<string, string>()
  let done = 0, failed = 0
  for (const row of rows) {
    if (Date.now() - started > 90_000) break
    let patch: Record<string, unknown>
    try {
      const place = placeOf(row), k = place.join('/')
      if (!folders.has(k)) {
        let at = root
        for (const name of place) at = await child(token, name, at)
        folders.set(k, at)
      }
      const q = `appProperties has { key='wklyInterviewFile' and value='${esc(row.id)}' } and trashed = false`
      const had = await gd<{ files?: { id: string }[] }>(token, `files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1', ...LIST })}`)
      let id = had.files?.[0]?.id
      if (!id) {
        const { data, error } = await sb.storage.from('interview-files').download(row.path)
        if (error || !data) throw new Error('보관함 파일을 받지 못했습니다.')
        id = await upload(token, folders.get(k)!, nameOf(row), row.mime || 'application/octet-stream', row.id, new Uint8Array(await data.arrayBuffer()))
      }
      patch = { drive_file_id: id, drive_url: `https://drive.google.com/file/d/${id}/view`, drive_tries: 0, drive_error: null, drive_at: new Date().toISOString() }
    } catch (e) {
      patch = { drive_tries: row.tries + 1, drive_error: (e instanceof Error ? e.message : String(e)).slice(0, 300), drive_at: new Date().toISOString() }
    }
    const { error: w } = await sb.from('sales_interview_files').update(patch).eq('id', row.id)
    if (w || patch.drive_error) failed++
    else done++
  }
  return json({ ok: true, done, failed })
})
