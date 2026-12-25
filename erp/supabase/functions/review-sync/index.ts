// 콘텐츠 검수함 ↔ 드라이브 (2026-12-22 · 화면 /review · DB 20261222160000_content_reviews)
//  ① 화면에서 올린 원본 · 수정 요청서 → 드라이브에 새 파일로   ② 드라이브 '올리기'에 새로 놓인 폴더 · 고친 버전 → 검수함으로   ③ 다 쓴 미리보기 사본 지우기
//  ④ 콘텐츠 제작실에서 올린 원본 사진 → 드라이브 '제작 원본 사진/<제목>' (보관함에는 줄인 작업 사본만 남김 · 20261222170000_content_studio)
//  ⑤ 드랍한 지 일주일이 지난 게시물 지우기 (2026-12-24 대표 '드랍된 게시물은 별도로 표시하고 일주일지나면 삭제해' · 20261225020000_studio_posts_drops)
//     제작실이 만든 완성본 · 표지 · 화면에서 올린 폴더만 드라이브 휴지통으로(완전히 지우지 않음). 촬영 원본 · 제작 원본 사진 · 사람이 드라이브에 넣은 폴더는 건드리지 않는다
//  - 부르는 곳: 10분마다 예약(x-sync-key = GDRIVE_SYNC_KEY) · 화면에서 올리거나 '지금 확인'을 누른 팀원(로그인)
//  - ⑤ 말고는 드라이브에 새 폴더 · 새 파일만 만든다(기존 파일을 고치거나 지우지 않음). 보관함(review-files)은 미리보기 사본일 뿐
//  - verify_jwt false 로 배포 (예약 호출은 로그인이 없음 — 아래에서 직접 확인)
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { byName, captionFile, DROP, fileName, folderName, isMedia, isVersionDir, kindOf, MAX_BYTES, mediaExt, nfc, OUTPUT_DIR, outputNames, PHOTOS, requestName, requestText, ROOT, settled, type DriveFile } from './rules.ts'

const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const FOLDER = 'application/vnd.google-apps.folder'
const LIST = { supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' }
const BUDGET_MS = 100_000
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200)

async function secret(name: string): Promise<string | null> {
  const { data } = await sb.rpc('gdrive_secret_get', { p_name: name })
  return typeof data === 'string' && data ? data : null
}
async function setting(key: string): Promise<unknown> {
  const { data } = await sb.from('app_settings').select('value').eq('key', key).maybeSingle()
  return data?.value
}
async function accessToken(): Promise<string> {
  const [id, sec, refresh] = await Promise.all([setting('google_oauth_client_id'), secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_DRIVE_REFRESH_TOKEN')])
  if (typeof id !== 'string' || !sec || !refresh) throw new Error('회사 구글 계정이 연결되지 않았습니다.')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: sec, refresh_token: refresh, grant_type: 'refresh_token' }),
  })
  const b = await r.json()
  if (!r.ok || !b.access_token) throw new Error(`구글 연결 만료 (${b.error ?? r.status})`)
  return b.access_token as string
}
async function gd<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`https://www.googleapis.com/drive/v3/${path}`, { ...init, headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}` } })
  if (!r.ok) throw new Error(`드라이브 오류 ${r.status}`)
  return (await r.json()) as T
}
async function inside(token: string, parent: string): Promise<DriveFile[]> {
  const out: DriveFile[] = []
  let page: string | undefined
  do {
    const r = await gd<{ files?: DriveFile[]; nextPageToken?: string }>(token, `files?${new URLSearchParams({ q: `'${esc(parent)}' in parents and trashed = false`, fields: 'nextPageToken,files(id,name,mimeType,size,createdTime,modifiedTime)', pageSize: '1000', ...LIST, ...(page ? { pageToken: page } : {}) })}`)
    out.push(...(r.files ?? []))
    page = r.nextPageToken
  } while (page)
  return out
}
const mkdir = async (token: string, name: string, parent: string) =>
  (await gd<{ id: string }>(token, 'files?fields=id&supportsAllDrives=true', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) })).id
async function child(token: string, name: string, parent: string): Promise<string> {
  const hit = (await inside(token, parent)).find(f => f.mimeType === FOLDER && nfc(f.name) === nfc(name))
  return hit?.id ?? await mkdir(token, name, parent)
}
/** '콘텐츠 검수함 (인트라넷)/올리기' — 처음 한 번 만들고 기억. 맨 위 정리(drive-tidy)가 옮기지 않게 그대로 둘 목록에도 넣음 */
async function dropFolder(token: string): Promise<string> {
  const known = await setting('content_review_folder')
  if (typeof known === 'string' && known) return known
  const q = `name = '${esc(ROOT)}' and mimeType = '${FOLDER}' and trashed = false and 'root' in parents`
  const found = await gd<{ files?: { id: string }[] }>(token, `files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1' })}`)
  const root = found.files?.[0]?.id ?? await mkdir(token, ROOT, 'root')
  const drop = await child(token, DROP, root)
  const keep = await setting('drive_root_keep') as { ids?: string[]; names?: string[] } | null
  if (keep && Array.isArray(keep.ids) && !keep.ids.includes(root))
    await sb.from('app_settings').update({ value: { ...keep, ids: [...keep.ids, root], names: [...(keep.names ?? []), ROOT] }, updated_at: new Date().toISOString() }).eq('key', 'drive_root_keep')
  await sb.from('app_settings').upsert({ key: 'content_review_folder', value: drop, updated_at: new Date().toISOString() })
  return drop
}

/** 새 파일 올리기 — 큰 영상도 메모리에 두 벌 두지 않게 8MB 씩 나눠 보냄 */
async function put(token: string, parent: string, name: string, mime: string, blob: Blob): Promise<string> {
  const start = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(blob.size) },
    body: JSON.stringify({ name, parents: [parent] }),
  })
  const to = start.headers.get('Location')
  await start.body?.cancel()
  if (!start.ok || !to) throw new Error(`드라이브 올리기 실패 ${start.status}`)
  const STEP = 8 * 1024 * 1024
  for (let at = 0; ; at += STEP) {
    const end = Math.min(at + STEP, blob.size)
    const r = await fetch(to, { method: 'PUT', headers: { 'Content-Range': `bytes ${at}-${end - 1}/${blob.size}` }, body: blob.slice(at, end) })
    if (r.status === 308 && end < blob.size) { await r.body?.cancel(); continue }
    if (!r.ok) throw new Error(`드라이브 올리기 실패 ${r.status}`)
    return ((await r.json()) as { id: string }).id
  }
}

interface PushFile { id: string; review_id: string; version: number; sort: number; name: string; mime: string; path: string; title: string; caption: string; folder: string | null; created_at: string }
interface PushNote { id: number; version: number; body: string; folder: string; title: string; notes: { body: string; at_sec: number | null; file: string | null }[] }

/** ① 인트라넷 → 드라이브 */
async function push(token: string, drop: string, late: () => boolean, errors: string[]): Promise<number> {
  const { data, error } = await sb.rpc('content_review_claim')
  if (error) throw new Error(error.message)
  const { files, notes } = data as { files: PushFile[]; notes: PushNote[] }
  const made = new Map<string, string>()
  const dirs = new Map<string, string>()
  let done = 0
  for (const f of files) {
    if (late()) break
    try {
      let folder = f.folder ?? made.get(f.review_id)
      if (!folder) {
        folder = await mkdir(token, folderName(f.title, f.created_at), drop)
        // 파일을 넣기 전에 먼저 적어 둠 — ② 가 이 폴더를 새 항목으로 다시 올리지 않게
        const { data: mine } = await sb.from('content_reviews').update({ drive_folder_id: folder }).eq('id', f.review_id).is('drive_folder_id', null).select('id')
        if (!mine?.length) {
          const { data: now } = await sb.from('content_reviews').select('drive_folder_id').eq('id', f.review_id).single()
          if (!now?.drive_folder_id) throw new Error('드라이브 폴더를 적지 못했습니다.')
          folder = now.drive_folder_id as string
        }
        made.set(f.review_id, folder)
      }
      const key = `${folder}|${f.version}`
      if (!dirs.has(key)) {
        const dir = f.version === 1 ? folder : await child(token, `v${f.version}`, folder)
        dirs.set(key, dir)
        if (f.caption && f.sort === 1) await put(token, dir, '글.txt', 'text/plain', new Blob([f.caption], { type: 'text/plain' }))
      }
      const { data: blob, error: e } = await sb.storage.from('review-files').download(f.path)
      if (e || !blob) throw new Error('보관함 파일을 받지 못했습니다.')
      const id = await put(token, dirs.get(key)!, fileName(f.sort, f.name), f.mime, blob)
      const { error: saved } = await sb.from('content_review_files').update({ drive_file_id: id }).eq('id', f.id)
      if (saved) throw new Error(saved.message)
      done++
    } catch (e) { errors.push(`${f.title}: ${msg(e)}`) }
  }
  for (const n of notes) {
    if (late()) break
    try {
      const id = await put(token, n.folder, requestName(n.version, n.id), 'text/plain', new Blob([requestText(n)], { type: 'text/plain' }))
      const { error: saved } = await sb.from('content_review_notes').update({ drive_file_id: id }).eq('id', n.id)
      if (saved) throw new Error(saved.message)
      done++
    } catch (e) { errors.push(`${n.title}: ${msg(e)}`) }
  }
  return done
}

interface StudioPhoto { id: string; item_id: string; name: string; mime: string; path: string; title: string; folder: string | null; created_at: string }
/** ④ 제작실 · 팝업 원본 사진 → 드라이브. 옮긴 것이 확인된 뒤에만 보관함 원본을 지움 */
async function pushPhotos(kind: 'studio' | 'popup', token: string, drop: string, late: () => boolean, errors: string[]): Promise<number> {
  const { data, error } = await sb.rpc(`${kind}_photo_claim`)
  if (error) throw new Error(error.message)
  const list = data as StudioPhoto[]
  const made = new Map<string, string>()
  let base: string | null = null
  let done = 0
  for (const f of list) {
    if (late()) break
    try {
      let folder = f.folder ?? made.get(f.item_id)
      if (!folder) {
        base ??= await child(token, PHOTOS, (await gd<{ parents: string[] }>(token, `files/${drop}?fields=parents&supportsAllDrives=true`)).parents[0])
        folder = await mkdir(token, folderName(f.title, f.created_at), base)
        const { error: e } = await sb.from(kind === 'popup' ? 'popups' : 'studio_items').update({ drive_folder_id: folder }).eq('id', f.item_id)
        if (e) throw new Error(e.message)
        made.set(f.item_id, folder)
      }
      const { data: blob, error: e } = await sb.storage.from('studio-photos').download(f.path)
      if (e || !blob) throw new Error('보관함 사진을 받지 못했습니다.')
      const id = await put(token, folder, f.name, f.mime, blob)
      const { error: saved } = await sb.from(`${kind}_photos`).update({ drive_file_id: id, orig_path: null }).eq('id', f.id)
      if (saved) throw new Error(saved.message)
      await sb.storage.from('studio-photos').remove([f.path])
      done++
    } catch (e) { errors.push(`${f.title}: ${msg(e)}`) }
  }
  return done
}

/** 드라이브 파일 하나를 미리보기 사본으로. 100MB 를 넘으면 사본 없이 드라이브 링크만 */
async function preview(token: string, f: DriveFile, path: string): Promise<string | null> {
  if (Number(f.size) > MAX_BYTES) return null
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${f.id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } })
  if (!r.ok) throw new Error(`드라이브 받기 실패 ${r.status}`)
  const { error } = await sb.storage.from('review-files').upload(path, await r.blob(), { contentType: f.mimeType })
  if (error) throw new Error(error.message)
  return path
}
async function take(token: string, r: { id: string; folder: string; version: number; title: string }, list: DriveFile[], known: Set<string>): Promise<boolean> {
  const all = byName(list.filter(isMedia)).slice(0, 20)
  const rows = []
  for (const [i, f] of all.entries()) {
    if (known.has(f.id)) continue
    const path = await preview(token, f, `${r.id}/v${r.version}/${crypto.randomUUID()}.${mediaExt(f.mimeType)}`)
    rows.push({ sort: i + 1, name: nfc(f.name), mime: f.mimeType, size: Number(f.size), path, drive_file_id: f.id })
  }
  if (!rows.length) return false
  const cap = captionFile(list)
  let caption = ''
  if (cap && Number(cap.size ?? 0) < 60_000) {
    const t = await fetch(`https://www.googleapis.com/drive/v3/files/${cap.id}?alt=media&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } })
    if (t.ok) caption = nfc((await t.text()).replace(/^\uFEFF/, ''))
  }
  const { error } = await sb.rpc('content_review_import', { p_id: r.id, p_folder: r.folder, p_version: r.version, p_title: nfc(r.title).trim() || '제목 없음', p_kind: kindOf(all), p_caption: caption, p_files: rows })
  if (error) throw new Error(error.message)
  return true
}

interface Known { id: string; title: string; status: string; version: number; drive_folder_id: string; files: { drive_file_id: string | null; version: number }[] }
/** ② 드라이브 → 인트라넷 */
async function pull(token: string, drop: string, late: () => boolean, errors: string[]): Promise<number> {
  const dirs = (await inside(token, drop)).filter(f => f.mimeType === FOLDER)
  const known = new Map<string, Known>()
  for (let i = 0; i < dirs.length; i += 100) {
    const { data, error } = await sb.from('content_reviews').select('id,title,status,version,drive_folder_id,files:content_review_files(drive_file_id,version)').in('drive_folder_id', dirs.slice(i, i + 100).map(d => d.id))
    if (error) throw new Error(error.message)
    for (const r of (data ?? []) as unknown as Known[]) known.set(r.drive_folder_id, r)
  }
  let done = 0
  // 새로 놓인 것부터
  for (const d of dirs.sort((a, b) => (b.createdTime ?? '').localeCompare(a.createdTime ?? ''))) {
    if (late()) break
    const r = known.get(d.id)
    if (r && !['검수 대기', '수정 요청'].includes(r.status)) continue
    try {
      const top = await inside(token, d.id)
      if (!r) {
        if (settled(top, Date.now()) && await take(token, { id: crypto.randomUUID(), folder: d.id, version: 1, title: d.name }, top, new Set())) done++
        continue
      }
      const has = new Set(r.files.map(f => f.drive_file_id).filter((x): x is string => !!x))
      const next = top.find(f => f.mimeType === FOLDER && isVersionDir(f.name, r.version + 1))
      if (next) {
        const list = await inside(token, next.id)
        if (settled(list, Date.now()) && await take(token, { id: r.id, folder: d.id, version: r.version + 1, title: r.title }, list, has)) { done++; continue }
      }
      // 늦게 온 파일 이어 붙이기 — 화면에서 올려 아직 드라이브로 보내는 중인 버전은 건드리지 않음
      if (r.status === '검수 대기' && r.files.filter(f => f.version === r.version).every(f => f.drive_file_id)) {
        const at = r.version === 1 ? top : await (async () => { const v = top.find(f => f.mimeType === FOLDER && isVersionDir(f.name, r.version)); return v ? await inside(token, v.id) : [] })()
        if (at.some(f => isMedia(f) && !has.has(f.id)) && settled(at, Date.now()) && await take(token, { id: r.id, folder: d.id, version: r.version, title: r.title }, at, has)) done++
      }
    } catch (e) { errors.push(`${nfc(d.name)}: ${msg(e)}`) }
  }
  return done
}

/** ③ 다 쓴 미리보기 사본 지우기 (원본은 드라이브에 그대로) */
async function sweep(): Promise<number> {
  const { data } = await sb.rpc('content_review_stale')
  const paths = (data ?? []) as string[]
  if (!paths.length) return 0
  const { error } = await sb.storage.from('review-files').remove(paths)
  if (error) return 0
  await sb.from('content_review_files').update({ path: null }).in('path', paths).not('drive_file_id', 'is', null)
  return paths.length
}

interface Due { kind: string; id: string; title: string; bucket: string | null; paths: string[]; result: string | null; folder: string | null }
/** 드라이브 휴지통으로. 이미 없거나 우리 권한이 아니면 그대로 두고 사유만 남김 (그 밖의 오류는 다음 차례에 다시) */
async function toTrash(token: string, id: string): Promise<string> {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=id`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{"trashed":true}' })
  await r.body?.cancel()
  if (r.ok) return '휴지통'
  if (r.status === 404 || r.status === 403) return `남김 ${r.status}`
  throw new Error(`드라이브 휴지통 오류 ${r.status}`)
}
/** 편집본 폴더 안의 그 이름 하나만. 같은 이름이 여럿이면 고르지 않음 */
async function output(token: string, name: string): Promise<string | null> {
  const q = `(name = '${esc(name)}' or name = '${esc(name.normalize('NFD'))}') and trashed = false`
  const { files = [] } = await gd<{ files?: { id: string; parents?: string[] }[] }>(token, `files?${new URLSearchParams({ q, fields: 'files(id,parents)', pageSize: '5', ...LIST })}`)
  if (files.length !== 1 || !files[0].parents?.[0]) return null
  const dir = await gd<{ name: string }>(token, `files/${files[0].parents[0]}?fields=name&supportsAllDrives=true`)
  return nfc(dir.name) === OUTPUT_DIR ? files[0].id : null
}
/** ⑤ 드랍한 지 일주일이 지난 것 */
async function purge(token: string, drop: string, late: () => boolean, errors: string[]): Promise<number> {
  const { data, error } = await sb.rpc('content_drop_due')
  if (error) throw new Error(error.message)
  let done = 0
  for (const x of data as Due[]) {
    if (late()) break
    try {
      const drive: Record<string, string> = {}
      for (const name of outputNames(x.result) ?? []) { const id = await output(token, name); if (id) drive[id] = await toTrash(token, id) }
      if (x.folder) {
        // '올리기' 바로 아래 폴더일 때만
        const at = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(x.folder)}?fields=parents&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } })
        if (!at.ok && at.status !== 404) throw new Error(`드라이브 오류 ${at.status}`)
        if (at.ok && ((await at.json()) as { parents?: string[] }).parents?.includes(drop)) drive[x.folder] = await toTrash(token, x.folder)
      }
      if (x.bucket && x.paths.length) { const { error: e } = await sb.storage.from(x.bucket).remove(x.paths); if (e) throw new Error(e.message) }
      const { error: e } = await sb.rpc('content_drop_done', { p_kind: x.kind, p_id: x.id, p_detail: { result: x.result, drive } })
      if (e) throw new Error(e.message)
      done++
    } catch (e) { errors.push(`${x.title}: ${msg(e)}`) }
  }
  return done
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 만 됩니다.' }, 405)
  const sync = req.headers.get('x-sync-key')
  const key = sync ? await secret('GDRIVE_SYNC_KEY') : null
  if (!key || sync !== key) {
    const authorization = req.headers.get('Authorization') ?? ''
    if (!authorization.startsWith('Bearer ')) return json({ error: '로그인이 필요합니다.' }, 401)
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } })
    const { data: member } = await caller.rpc('is_active_member')
    if (member !== true) return json({ error: '팀원만 쓸 수 있습니다.' }, 403)
  }
  const started = Date.now()
  const late = () => Date.now() - started > BUDGET_MS
  const errors: string[] = []
  try {
    const token = await accessToken()
    const drop = await dropFolder(token)
    const sent = await push(token, drop, late, errors)
    const photos = await pushPhotos('studio', token, drop, late, errors) + (late() ? 0 : await pushPhotos('popup', token, drop, late, errors))
    const added = await pull(token, drop, late, errors)
    const swept = late() ? 0 : await sweep()
    const purged = late() ? 0 : await purge(token, drop, late, errors)
    return json({ ok: true, sent, photos, added, swept, purged, folder: drop, errors })
  } catch (e) {
    return json({ error: msg(e), errors }, 500)
  }
})
