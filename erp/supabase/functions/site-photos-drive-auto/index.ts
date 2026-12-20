// 현장 실측 사진 → 프로젝트 드라이브 자동 저장 (2026-12-20 대표 '현장 실측 사진 드라이브 자동 저장 진행해')
// <프로젝트 폴더>/03.현장일보/01.현장사진/<YYMMDD>_실측사진/{원본, 치수선}
//  - 10분마다 예약(private.site_photos_drive_tick — 할 일이 있을 때만 부름) · x-sync-key = GDRIVE_SYNC_KEY
//  - 원본: 보관함(site-photos) 파일을 그대로 · 치수선: 화면이 그려 둔 그림(site_photo_marked)
//  - 드라이브에는 새 폴더 · 새 파일만 만든다(기존 파일을 고치거나 지우지 않음). 같은 내용(md5)이 이미 그 폴더에 있으면 올리지 않고 기록만
//  - 한 번에 8장 · 100초 안에서만
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { crypto } from 'jsr:@std/crypto@1.0.5'
import { baseName, dayFolder, extOf, findSame, planFor, reviseTail, rootOf, type QueueRow } from './rules.ts'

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

type DFile = { id: string; name: string; md5Checksum?: string }
async function filesIn(token: string, folder: string): Promise<DFile[]> {
  const out: DFile[] = []
  let page: string | undefined
  do {
    const r = await gd<{ files?: DFile[]; nextPageToken?: string }>(token, `files?${new URLSearchParams({ q: `'${folder}' in parents and trashed = false and mimeType != '${FOLDER}'`, fields: 'nextPageToken,files(id,name,md5Checksum)', pageSize: '1000', ...LIST, ...(page ? { pageToken: page } : {}) })}`)
    out.push(...(r.files ?? []))
    page = r.nextPageToken
  } while (page)
  return out
}

async function upload(token: string, folder: string, name: string, mime: string, bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const boundary = `wkly${crypto.randomUUID().replace(/-/g, '')}`
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folder] })}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`
  const body = new Blob([head, bytes, `\r\n--${boundary}--`])
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })
  if (!r.ok) throw new Error(`올리기 실패 ${r.status}: ${(await r.text()).slice(0, 120)}`)
  return ((await r.json()) as { id: string }).id
}

async function download(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const { data, error } = await sb.storage.from('site-photos').download(path)
  if (error || !data) throw new Error(`보관함 파일을 받지 못했습니다 (${path.split('/').pop()})`)
  return new Uint8Array(await data.arrayBuffer())
}
const md5 = async (bytes: Uint8Array<ArrayBuffer>) => Array.from(new Uint8Array(await crypto.subtle.digest('MD5', bytes)), b => b.toString(16).padStart(2, '0')).join('')

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST 만 됩니다.' }, 405)
  const key = await secret('GDRIVE_SYNC_KEY')
  if (!key || req.headers.get('x-sync-key') !== key) return json({ error: 'forbidden' }, 403)
  const started = Date.now()
  const { data: queue, error } = await sb.rpc('site_photos_drive_queue', { p_limit: 8 })
  if (error) return json({ error: error.message }, 500)
  const rows = (queue ?? []) as QueueRow[]
  if (!rows.length) return json({ ok: true, done: 0 })
  let token: string
  try {
    token = await accessToken()
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500)
  }
  // 한 번 부를 때 같은 폴더는 한 번만 찾고 · 파일 목록도 한 번만 읽음
  const folders = new Map<string, string>()
  const listed = new Map<string, DFile[]>()
  const folderOf = async (root: string, created: string, sub?: '원본' | '치수선') => {
    const k = `${root}|${dayFolder(created)}|${sub ?? ''}`
    if (!folders.has(k)) {
      const daily = await child(token, '03.현장일보', root)
      const pics = await child(token, '01.현장사진', daily)
      const day = await child(token, dayFolder(created), pics)
      folders.set(`${root}|${dayFolder(created)}|`, day)
      if (sub) folders.set(k, await child(token, sub, day))
    }
    return folders.get(k)!
  }
  const filesOf = async (folder: string) => {
    if (!listed.has(folder)) listed.set(folder, await filesIn(token, folder))
    return listed.get(folder)!
  }
  const result: { id: string; orig?: string; marked?: string; error?: string }[] = []
  for (const row of rows) {
    if (Date.now() - started > 100_000) break
    const plan = planFor(row)
    const root = rootOf(row.drive_url)
    const rec: Record<string, unknown> = { photo_id: row.id, updated_at: new Date().toISOString() }
    try {
      if (!root) throw new Error('프로젝트 드라이브 폴더가 없습니다.')
      const base = baseName(row)
      let origName = plan.moved ? null : row.orig_name
      let origId = plan.moved ? null : row.orig_file_id
      let adoptedLegacy = false
      if (plan.orig) {
        const folder = await folderOf(root, row.created_at, '원본')
        const bytes = await download(row.path)
        const sum = await md5(bytes)
        const files = await filesOf(folder)
        const hit = findSame(files, sum)
        const { ext, mime } = extOf(row.path)
        origName = hit?.name ?? `${base}.${ext}`
        origId = hit?.id ?? (await upload(token, folder, origName, mime, bytes))
        if (!hit) files.push({ id: origId, name: origName, md5Checksum: sum })
        adoptedLegacy = !!hit && hit.name !== `${base}.${ext}`
      }
      let markedId = plan.moved ? null : row.marked_file_id
      let markedMarks = plan.moved ? null : row.marked_marks
      // 11/13 손으로 올린 사진: 치수선 폴더에 원본과 같은 이름이 있으면 그 파일이 치수선 (지금 치수 그대로로 봄)
      if (adoptedLegacy && origName && !markedId && row.marks.length) {
        const mFolder = await folderOf(root, row.created_at, '치수선')
        const legacy = (await filesOf(mFolder)).find(f => f.name.normalize('NFC') === origName!.normalize('NFC'))
        if (legacy) {
          markedId = legacy.id
          markedMarks = row.marks
        }
      }
      if (plan.marked && row.marked_path && !(markedId && JSON.stringify(markedMarks) === JSON.stringify(row.marked_render_marks))) {
        const folder = await folderOf(root, row.created_at, '치수선')
        const bytes = await download(row.marked_path)
        const files = await filesOf(folder)
        const sum = await md5(bytes)
        const hit = findSame(files, sum)
        const name = `${base}${plan.revise && markedId ? reviseTail(row.rendered_at!) : ''}.jpg`
        markedId = hit?.id ?? (await upload(token, folder, name, 'image/jpeg', bytes))
        if (!hit) files.push({ id: markedId, name, md5Checksum: sum })
        markedMarks = row.marked_render_marks
      }
      Object.assign(rec, {
        project_id: row.project_id,
        folder_id: folders.get(`${root}|${dayFolder(row.created_at)}|`) ?? row.folder_id,
        orig_file_id: origId,
        orig_name: origName,
        marked_file_id: markedId,
        marked_marks: markedMarks,
        tries: 0,
        last_error: null,
        copied_at: new Date().toISOString(),
      })
      result.push({ id: row.id, orig: origId ?? undefined, marked: markedId ?? undefined })
    } catch (e) {
      const msg = (e instanceof Error ? e.message : String(e)).slice(0, 300)
      Object.assign(rec, { tries: row.tries + 1, last_error: msg })
      result.push({ id: row.id, error: msg })
    }
    const { error: wErr } = await sb.from('site_photo_drive').upsert(rec, { onConflict: 'photo_id' })
    if (wErr) result.push({ id: row.id, error: `기록 실패: ${wErr.message}` })
  }
  return json({ ok: true, done: result.filter(r => !r.error).length, failed: result.filter(r => r.error).length, result })
})
