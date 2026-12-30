// 인트라넷이 받은 파일 → 회사 드라이브 자동 저장 (2026-12-26 · '구글 드라이브와 인트라넷은 무조건 연동'의 남은 곳)
//  ① 브랜드가 서면 인터뷰지에 올린 자료 → 회사 자료실 (인트라넷)/더위클리/자료/인터뷰 자료/<브랜드>
//  ② 사람이 위클리 보드에 넣은 사진 → <프로젝트 폴더>/01.협의자료/위클리 보드/<보드 이름> (피그마에서 온 그림 · 미리보기는 빼고)
//  ③ 회사 자료실에 올렸는데 드라이브 사본이 없는 자료(2026-12-29 · '관리자만 보기'는 빼고) → 회사 자료실 (인트라넷)/<회사>/<구분>/<분류>
//  ④ 프로젝트에 붙은 메일의 첨부 가운데 그 폴더에 아직 없는 것(2026-12-30 · 메일이 나중에 붙어도) → <프로젝트 폴더>/01.협의자료/01.수신
//  ⑤ 하루 한 번만 더위클리/자료/기획서/WKLY-90Days.pdf를 읽어 비공개 회사 자료실에 등록
//  - 10분마다 예약(private.drive_auto_save_tick — 할 일이 있을 때만 부름) · x-sync-key = GDRIVE_SYNC_KEY
//  - 새 폴더 · 새 파일만 만든다(기존 파일을 고치거나 지우지 않음) · 이미 올린 것은 파일에 붙인 표시로 찾아 기록만
//  - 한 번에 다섯 개씩 · 90초 안에서만
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { digest, pullPlan } from './plan.ts'
import { boardNameOf, boardPlaceOf, chunksOf, clean, docPlaceOf, folderKey, MAIL_PLACE, mailSrcOf, nameOf, placeOf, rootOf, type BoardRow, type DocRow, type MailRow, type Row } from './rules.ts'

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

/** 하위 폴더 찾기(맥의 풀어쓴 한글 이름 · 빈칸 차이도 같게 봄) · 없으면 만듦 */
async function child(token: string, name: string, parent: string): Promise<string> {
  const q = `name = '${esc(name)}' and mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`
  const hit = await gd<{ files?: { id: string }[] }>(token, `files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1', ...LIST })}`)
  if (hit.files?.[0]) return hit.files[0].id
  const all = await gd<{ files?: { id: string; name: string }[] }>(token, `files?${new URLSearchParams({ q: `mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`, fields: 'files(id,name)', pageSize: '200', ...LIST })}`)
  const same = all.files?.find(f => folderKey(f.name) === folderKey(name))
  if (same) return same.id
  return (await gd<{ id: string }>(token, 'files?fields=id&supportsAllDrives=true', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) })).id
}

async function upload(token: string, folder: string, name: string, mime: string, src: string, bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const boundary = `wkly${crypto.randomUUID().replace(/-/g, '')}`
  const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [folder], appProperties: { wklySource: src } })}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`
  const body = new Blob([head, bytes, `\r\n--${boundary}--`])
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  })
  if (!r.ok) throw new Error(`올리기 실패 ${r.status}: ${(await r.text()).slice(0, 120)}`)
  return ((await r.json()) as { id: string }).id
}

/** 큰 파일 — 보관함에서 조각씩 받아 이어 올리기로 (통째로 메모리에 받지 않음) */
async function uploadChunks(token: string, folder: string, name: string, mime: string, src: string, url: string, size: number): Promise<string> {
  const s = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) },
    body: JSON.stringify({ name, parents: [folder], appProperties: { wklySource: src } }),
  })
  const to = s.headers.get('location')
  if (!s.ok || !to) throw new Error(`올리기 준비 실패 ${s.status}`)
  await s.body?.cancel()
  for (const c of chunksOf(size)) {
    const part = await fetch(url, { headers: { Range: `bytes=${c.from}-${c.to}` } })
    if (!part.ok) throw new Error(`보관함 파일을 받지 못했습니다 (${part.status})`)
    const bytes = new Uint8Array(await part.arrayBuffer())
    if (bytes.length !== c.to - c.from + 1) throw new Error('보관함 파일 크기가 기록과 다릅니다.')
    const r = await fetch(to, { method: 'PUT', headers: { 'Content-Range': `bytes ${c.from}-${c.to}/${size}` }, body: bytes })
    if (r.status === 308) { await r.body?.cancel(); continue }
    if (!r.ok) throw new Error(`올리기 실패 ${r.status}`)
    return ((await r.json()) as { id: string }).id
  }
  throw new Error('올리기가 끝나지 않았습니다.')
}

// 수신 실패 때문에 기존 세 발신 작업을 중단하지 않는다.
async function claimPlan(): Promise<string | null> {
  try {
    const { data, error } = await sb.rpc('wkly_plan_claim')
    if (error) throw error
    return typeof data === 'string' && data ? data : null
  } catch {
    console.warn('기획서 수신 예약을 확인하지 못했습니다.')
    return null
  }
}

async function notePlan(status: string) {
  try {
    const { error } = await sb.from('app_settings').update({ value: status }).eq('key', 'wkly_plan_poll')
    if (error) throw error
  } catch { console.warn('기획서 수신 결과를 기록하지 못했습니다.') }
}

async function receivePlan(root: string, token: string) {
  return await pullPlan(root, token, {
    async register(id, hash, size) {
      const { data, error } = await sb.rpc('wkly_plan_register', {
        p_root: root, p_file: id, p_hash: hash ?? null, p_size: size ?? null,
      })
      if (error || !['present', 'imported', 'ready'].includes(data)) throw new Error('기획서 등록 실패')
      return data
    },
    async put(path, bytes, hash) {
      const store = sb.storage.from('company-files')
      const { error } = await store.upload(path, bytes, { contentType: 'application/pdf', upsert: false })
      if (!error) return
      // 이전 실행에서 사본만 생겼다면 내용이 같은 경우에만 이어서 등록한다.
      const existing = await store.download(path)
      if (existing.error || existing.data.size !== bytes.byteLength ||
          await digest(new Uint8Array(await existing.data.arrayBuffer())) !== hash) throw new Error('기획서 사본 저장 실패')
    },
  })
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST 만 됩니다.' }, 405)
  const key = await secret('GDRIVE_SYNC_KEY')
  if (!key || req.headers.get('x-sync-key') !== key) return json({ error: 'forbidden' }, 403)
  const started = Date.now()
  const [iv, bd, cd, mf] = await Promise.all([sb.rpc('interview_files_drive_queue', { p_limit: 5 }), sb.rpc('board_images_drive_queue', { p_limit: 5 }), sb.rpc('company_docs_drive_queue', { p_limit: 2 }), sb.rpc('mail_files_drive_queue', { p_limit: 5 })])
  const bad = iv.error ?? bd.error ?? cd.error ?? mf.error
  if (bad) return json({ error: bad.message }, 500)
  const files = (iv.data ?? []) as Row[], images = (bd.data ?? []) as BoardRow[], docs = (cd.data ?? []) as DocRow[], mails = (mf.data ?? []) as MailRow[]
  const outbound = files.length || images.length || docs.length || mails.length
  let planRoot = outbound ? null : await claimPlan()
  if (!outbound && !planRoot) return json({ ok: true, done: 0 })
  let token: string
  try {
    token = await accessToken()
  } catch (e) {
    if (planRoot) await notePlan('auth_failed')
    return json({ error: e instanceof Error ? e.message : String(e) }, 500)
  }
  const folders = new Map<string, string>()
  const folderOf = async (root: string, place: string[]) => {
    const k = [root, ...place].join('/')
    if (!folders.has(k)) {
      let at = root
      for (const name of place) at = await child(token, name, at)
      folders.set(k, at)
    }
    return folders.get(k)!
  }
  const uploaded = async (src: string) => {
    const q = `appProperties has { key='wklySource' and value='${esc(src)}' } and trashed = false`
    return (await gd<{ files?: { id: string }[] }>(token, `files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1', ...LIST })}`)).files?.[0]?.id ?? null
  }
  /** 표시(src)가 붙은 파일이 이미 있으면 그것 · 없으면 보관함에서 받아 올림 */
  const copy = async (o: { src: string; bucket: string; path: string; folder: string; name: string; mime: string }) => {
    const had = await uploaded(o.src)
    if (had) return had
    const { data, error } = await sb.storage.from(o.bucket).download(o.path)
    if (error || !data) throw new Error('보관함 파일을 받지 못했습니다.')
    return await upload(token, o.folder, o.name, o.mime, o.src, new Uint8Array(await data.arrayBuffer()))
  }
  const late = () => Date.now() - started > 90_000
  const why = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300)
  let done = 0, failed = 0
  const count = (bad: unknown) => { if (bad) failed++; else done++ }

  const companyRoot = async () => {
    const { data } = await sb.from('app_settings').select('value').eq('key', 'company_drive_folder').maybeSingle()
    if (typeof data?.value !== 'string' || !data.value) throw new Error('회사 자료실 폴더가 아직 없습니다.')
    return data.value
  }

  for (const row of files) {
    if (late()) break
    const at = new Date().toISOString()
    let patch: Record<string, unknown>
    try {
      const id = await copy({ src: `iv:${row.id}`, bucket: 'interview-files', path: row.path, folder: await folderOf(await companyRoot(), placeOf(row)), name: nameOf(row), mime: row.mime || 'application/octet-stream' })
      patch = { drive_file_id: id, drive_url: `https://drive.google.com/file/d/${id}/view`, drive_tries: 0, drive_error: null, drive_at: at }
    } catch (e) {
      patch = { drive_tries: row.tries + 1, drive_error: why(e), drive_at: at }
    }
    const { error } = await sb.from('sales_interview_files').update(patch).eq('id', row.id)
    count(error || patch.drive_error)
  }

  for (const row of images) {
    if (late()) break
    const rec: Record<string, unknown> = { path: row.path, board_id: row.board_id, project_id: row.project_id, updated_at: new Date().toISOString() }
    try {
      const root = rootOf(row.drive_url)
      if (!root) throw new Error('프로젝트 드라이브 폴더가 없습니다.')
      const place = boardPlaceOf(row), folder = await folderOf(root, place), name = boardNameOf(row)
      const id = await copy({ src: `bd:${row.key}`, bucket: 'project-boards', path: row.path, folder, name, mime: row.mime || 'image/png' })
      // 우리가 올린 것 — 드라이브 자동 분류가 수신 자료로 다시 올리지 않게 먼저 적어 둠
      const { error } = await sb.from('drive_index').upsert({ id, project_id: row.project_id, name, mime_type: row.mime, parent_id: folder, path: place.join('/'), url: `https://drive.google.com/file/d/${id}/view`, synced_at: rec.updated_at, first_seen_at: '2000-01-01T00:00:00Z' }, { onConflict: 'id' })
      if (error) throw new Error(`기록 실패: ${error.message}`)
      Object.assign(rec, { file_id: id, tries: 0, last_error: null })
    } catch (e) {
      Object.assign(rec, { tries: row.tries + 1, last_error: why(e) })
    }
    const { error } = await sb.from('board_image_drive').upsert(rec, { onConflict: 'path' })
    count(error || rec.last_error)
  }

  for (const row of docs) {
    if (late()) break
    const at = new Date().toISOString()
    let patch: Record<string, unknown>
    try {
      const src = `cd:${row.path}`
      let id = await uploaded(src)
      if (!id) {
        const { data, error } = await sb.storage.from('company-files').createSignedUrl(row.path, 600)
        if (error || !data) throw new Error('보관함 파일을 열지 못했습니다.')
        id = await uploadChunks(token, await folderOf(await companyRoot(), docPlaceOf(row)), clean(row.name, 180) || '자료', row.mime || 'application/octet-stream', src, data.signedUrl, row.size)
      }
      patch = { drive_file_id: id, drive_url: `https://drive.google.com/file/d/${id}/view`, drive_tries: 0, drive_error: null, drive_at: at }
    } catch (e) {
      patch = { drive_tries: row.tries + 1, drive_error: why(e), drive_at: at }
    }
    // 그 사이 파일을 바꿨거나 화면이 먼저 저장했으면 덮지 않음
    const { error } = await sb.from('company_docs').update(patch).eq('id', row.id).eq('file_path', row.path).is('drive_file_id', null)
    count(error || patch.drive_error)
  }

  for (const row of mails) {
    if (late()) break
    const rec: Record<string, unknown> = { mail_file_id: row.id, project_id: row.project_id, updated_at: new Date().toISOString() }
    try {
      const root = rootOf(row.drive_url)
      if (!root) throw new Error('프로젝트 드라이브 폴더가 없습니다.')
      const folder = await folderOf(root, MAIL_PLACE), src = mailSrcOf(row)
      // 수신방에 있는 원본은 그대로 두고 사본만 만듦 (옮기거나 고치지 않음)
      const id = await uploaded(src) ?? (await gd<{ id: string }>(token, `files/${encodeURIComponent(row.file_id)}/copy?fields=id&supportsAllDrives=true`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: row.name, parents: [folder], appProperties: { wklySource: src } }),
      })).id
      // 우리가 넣은 것 — 드라이브 자동 분류가 받은 자료로 다시 올리지 않게 '예전 파일'로 적음
      const { error } = await sb.from('drive_index').upsert({ id, project_id: row.project_id, name: row.name, mime_type: row.mime, parent_id: folder, path: MAIL_PLACE.join('/'), url: `https://drive.google.com/file/d/${id}/view`, synced_at: rec.updated_at, first_seen_at: '2000-01-01T00:00:00Z' }, { onConflict: 'id' })
      if (error) throw new Error(`기록 실패: ${error.message}`)
      Object.assign(rec, { file_id: id, tries: 0, last_error: null })
    } catch (e) {
      Object.assign(rec, { tries: row.tries + 1, last_error: why(e) })
    }
    const { error } = await sb.from('mail_file_drive').upsert(rec, { onConflict: 'mail_file_id,project_id' })
    count(error || rec.last_error)
  }
  if (outbound && Date.now() - started < 60000) planRoot = await claimPlan()
  let plan: string | undefined
  if (planRoot) {
    try {
      plan = await receivePlan(planRoot, token)
      if (plan === 'imported') done++
    } catch {
      plan = 'failed'
      failed++
    }
    await notePlan(plan)
  }
  return json({ ok: true, done, failed, plan })
})
