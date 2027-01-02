// 취재 자료 올리기 · 큰 파일 이어 올리기 주소 만들기 (대표 지시 2026-10-31 "인트라넷에 취재 자료 구분없이 올리기")
//  - 브라우저는 구글 이어 올리기 주소(Location)를 읽을 수 없어서, 서버가 회사 계정으로 주소를 만들어 건넴
//  - 요청 Origin 을 그대로 붙여 만들면 그 주소로 브라우저가 바로 PUT 할 수 있음 (CORS)
//  - 팀원만 · 취재 자료 폴더(app_settings.field_upload_folder) 아래 '<촬영 폴더>/원본' 에만 만들 수 있음
//  - 2026-11-01 "여기로 자료 끌어다 놓으면 자동으로 수신방에 분류 저장" (프로젝트 › 구글 드라이브 자료)
//    mode 'inbox'      : 수신방/<YYMMDD>/<연번 프로젝트>/<분류> 폴더를 찾거나 만들고 그곳 이어 올리기 주소
//    mode 'inbox_done' : 올린 파일을 수신방 기록(mail_files)에 남기고 프로젝트 01.협의자료/01.수신 에 바로가기
//  - 2026-12-13 "폰으로 촬영한 현장사진을 구글드라이브 현장사진폴더에 자동 저장" · "구글드라이브와 인트라넷은 무조건 연동"
//    mode 'site'       : 프로젝트 드라이브 폴더 / 03.현장일보 / 01.현장사진 / <YYMMDD>_현장사진 을 찾거나 만들고 그곳 이어 올리기 주소
//                        (사진 · 영상만 · 새 폴더 · 새 파일만 만들고 기존 자료는 건드리지 않음)
//  - 2026-12-13 회사 자료실 (드라이브 연동 규칙)
//    mode 'company'    : '회사 자료실 (인트라넷)'/<회사>/<구분>/<분류> 폴더를 찾거나 만들고 그곳 이어 올리기 주소
//                        (팀원 모두가 보는 자료만 · 새 폴더 · 새 파일만 · '관리자만 보기' 파일은 화면이 부르지 않음)
//  - 2026-12-17 제출 · 계약 자료 (대표 '우리가 제출하고 계약하는 자료를 모아 두는 곳을 따로 · 구글드라이브와 연동') · 자리 규칙 submitDocs.ts
//    mode 'docs'       : 프로젝트 폴더 / 01.협의자료 / 04.계약서 (계약서) · 02.발신 / <YYYYMMDD> - <종류> (최종 견적서 · 입찰제안서 · 디자인 시안 · 기타 제출)
//                        를 찾거나 만들고 그곳 이어 올리기 주소 (빈칸 · 풀어쓴 한글이 달라도 같은 폴더로 봄)
//    mode 'docs_done'  : 올린 파일이 그 프로젝트 폴더 01.협의자료 안인지 확인하고 드라이브 색인에 '예전 파일'로 적음
//                        (화면에 바로 보이고 · 5분 동기화가 우리 팀이 낸 자료를 수신방 '수신 자료'로 올리지 않게)
//  - 2026-12-21 회의 녹음 (대표 '회의록 작성을 위한 저장 기능과 녹음 기능' · 화이트보드 '회의 녹음')
//    mode 'meeting'    : 프로젝트 폴더 / 01.협의자료 / 03.회의록 / <YYMMDD>_회의 를 찾거나 만들고 그곳 이어 올리기 주소
//                        (녹음 · 받아쓴 글만 · 새 폴더 · 새 파일만) · 올린 뒤 기록은 'docs_done' 그대로(03.회의록 도 받음)
//  - 2027-01-02 프로젝트 화면의 폴더 칸 (대표 '폴더 내부 구조도 인트라넷과 연동되게 만들어') · 자리 규칙 projectFolders.ts
//    mode 'folder'     : 프로젝트 폴더 / 표준 자리(slot) 를 찾거나 만들고 그곳 이어 올리기 주소 (번호만 다른 폴더가 있으면 그 폴더) · 올린 뒤 'docs_done' + slot
import { inSlot, pickDir, putSlot } from './projectFolders.ts'
import { canonical } from '../field-photos-move/rules.ts'
import { CONTRACT_DIR, MEETING_DIR, SENT_DIR, SUBMIT_KINDS, TALK_DIR, folderKey, kstDay, meetingDirs, meetingFileOk, submitDirs, type SubmitKind } from './submitDocs.ts'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const ORIGINS = /^(https:\/\/([a-z0-9-]+\.)?wkly-erp\.pages\.dev|http:\/\/localhost(:\d+)?|app:\/\/.*|file:\/\/.*)$/

async function secret(name: string): Promise<string | null> {
  const { data } = await sb.rpc('gdrive_secret_get', { p_name: name })
  return typeof data === 'string' && data ? data : null
}
async function setting(key: string): Promise<string | null> {
  const { data } = await sb.from('app_settings').select('value').eq('key', key).maybeSingle()
  return typeof data?.value === 'string' ? data.value : null
}
async function accessToken(): Promise<string> {
  const [id, sec, refresh] = await Promise.all([setting('google_oauth_client_id'), secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_DRIVE_REFRESH_TOKEN')])
  if (!id || !sec || !refresh) throw new Error('회사 구글 계정이 아직 연결되지 않았습니다.')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: sec, refresh_token: refresh, grant_type: 'refresh_token' }),
  })
  const body = await r.json()
  if (!r.ok || !body.access_token) throw new Error(`구글 연결이 만료됐습니다. (${body.error ?? r.status})`)
  return body.access_token as string
}
async function parentOf(token: string, id: string): Promise<{ name: string; parent: string | null } | null> {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=name,parents,trashed&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } })
  if (!r.ok) return null
  const f = (await r.json()) as { name: string; parents?: string[]; trashed?: boolean }
  return f.trashed ? null : { name: f.name, parent: f.parents?.[0] ?? null }
}

const FOLDER = 'application/vnd.google-apps.folder'
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
const clean = (s: string, n = 80) => s.replace(/[\\/:*?"<>|\r\n\t]+/g, '·').replace(/\s+/g, ' ').trim().slice(0, n) || '이름 없음'
const KINDS = ['계약서', '견적서', '세금계산서', '도면', '일정표', '사진', '첨부']
const kindOf = (name: string, mime: string): string => {
  if (/세금\s?계산서|tax\s?invoice/i.test(name)) return '세금계산서'
  if (/계약서|계약|약정|agreement|contract/i.test(name)) return '계약서'
  if (/견적|quotation|estimate|quote|실행\s?율|실행\s?내역/i.test(name)) return '견적서'
  if (/도면|평면|입면|단면|상세도|\.(dwg|dxf)$/i.test(name)) return '도면'
  if (/일정|스케줄|schedule|공정표/i.test(name)) return '일정표'
  if (mime.startsWith('image/') || mime.startsWith('video/')) return '사진'
  return '첨부'
}
async function gd<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`https://www.googleapis.com/drive/v3/${path}`, { ...init, headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${token}` } })
  if (!r.ok) throw new Error(`드라이브 오류 ${r.status}`)
  return (await r.json()) as T
}
async function ensure(token: string, name: string, parent: string, create = true): Promise<string | null> {
  const q = `name = '${esc(name)}' and mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`
  const r = await gd<{ files?: { id: string }[] }>(token, `files?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1' })}`)
  if (r.files?.[0]) return r.files[0].id
  if (!create) return null
  return (await gd<{ id: string }>(token, 'files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) })).id
}
/** 하위 폴더 찾기 — 맥에서 만든 폴더는 한글이 풀어쓴 형태(NFD)라 이름 검색에 안 걸려서 훑어서 비교, 없으면 만듦 */
async function child(token: string, name: string, parent: string): Promise<string> {
  const hit = await ensure(token, name, parent, false)
  if (hit) return hit
  const all = await gd<{ files?: { id: string; name: string }[] }>(token, `files?${new URLSearchParams({ q: `mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`, fields: 'files(id,name)', pageSize: '200', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
  const same = all.files?.find(f => f.name.normalize('NFC') === name.normalize('NFC'))
  if (same) return same.id
  const made = (await gd<{ id: string }>(token, 'files?fields=id&supportsAllDrives=true', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) })).id
  // 2026-12-13: 두 휴대폰이 같은 순간에 그날 첫 장을 올리면 같은 이름 폴더가 둘 생김 → 먼저 생긴 것 하나만 쓰고, 방금 만든 빈 폴더는 휴지통으로
  try {
    await new Promise(r => setTimeout(r, 500))
    const list = await gd<{ files?: { id: string; name: string; createdTime?: string }[] }>(token, `files?${new URLSearchParams({ q: `mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`, fields: 'files(id,name,createdTime)', pageSize: '200', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
    const first = canonical(list.files ?? [], name)
    if (!first || first === made) return made
    const inside = await gd<{ files?: { id: string }[] }>(token, `files?${new URLSearchParams({ q: `'${made}' in parents and trashed = false`, fields: 'files(id)', pageSize: '1', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
    if (!inside.files?.length) await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(made)}?supportsAllDrives=true`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) }).catch(() => undefined)
    return first
  } catch {
    return made
  }
}
/** 같은 프로젝트 · 같은 날 폴더는 한 번만 찾음 (함수가 살아 있는 동안) */
const siteFolderMemo = new Map<string, { id: string; at: number }>()
async function siteFolder(token: string, root: string, day: string): Promise<string> {
  const key = `${root}|${day}`
  const m = siteFolderMemo.get(key)
  if (m && Date.now() - m.at < 10 * 60_000) return m.id
  const daily = await child(token, '03.현장일보', root)
  const pics = await child(token, '01.현장사진', daily)
  const id = await child(token, `${day}_현장사진`, pics)
  siteFolderMemo.set(key, { id, at: Date.now() })
  return id
}
/** 하위 폴더 찾기 (빈칸 · 풀어쓴 한글 · 대소문자 무시 · 같은 이름이 둘이면 먼저 생긴 것) — 없으면 child() 로 만듦 */
async function childLoose(token: string, name: string, parent: string): Promise<{ id: string; name: string }> {
  const all = await gd<{ files?: { id: string; name: string }[] }>(token, `files?${new URLSearchParams({ q: `mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`, fields: 'files(id,name)', orderBy: 'createdTime', pageSize: '200', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
  const key = folderKey(name)
  const same = (all.files ?? []).find(f => folderKey(f.name) === key)
  if (same) return same
  return { id: await child(token, name, parent), name }
}
/** 표준 자리의 폴더 (번호만 다른 폴더가 있으면 그것) — 없으면 만듦 */
async function childSlot(token: string, name: string, parent: string): Promise<{ id: string; name: string }> {
  const all = await gd<{ files?: { id: string; name: string }[] }>(token, `files?${new URLSearchParams({ q: `mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`, fields: 'files(id,name)', orderBy: 'createdTime', pageSize: '200', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })}`)
  return pickDir(all.files ?? [], name) ?? { id: await child(token, name, parent), name }
}
const rootOf = (p: { drive_url: string | null }) => p.drive_url?.match(/\/folders\/([A-Za-z0-9_-]{10,})/)?.[1] ?? null
async function inboxRoot(token: string): Promise<string> {
  const id = await setting('mail_inbox_folder')
  if (id) return id
  const made = (await ensure(token, '수신방', 'root'))!
  await sb.from('app_settings').upsert({ key: 'mail_inbox_folder', value: made, updated_at: new Date().toISOString() })
  return made
}
const COMPANY_ROOT = '회사 자료실 (인트라넷)'
const COMPANIES = ['공통', '아트리어', '더위클리']
const DOC_KINDS = ['자료', '양식']
/** 회사 자료실 맨 위 폴더 — 처음 한 번 만들고 기억. 내 드라이브 맨 위 정리(drive-tidy)가 '자료정리'로 옮기지 않게 그대로 둘 목록에 넣음 */
async function companyRoot(token: string): Promise<string> {
  const id = await setting('company_drive_folder')
  if (id) return id
  const made = (await ensure(token, COMPANY_ROOT, 'root'))!
  await sb.from('app_settings').upsert({ key: 'company_drive_folder', value: made, updated_at: new Date().toISOString() })
  const { data } = await sb.from('app_settings').select('value').eq('key', 'drive_root_keep').maybeSingle()
  const keep = data?.value as { ids?: string[]; names?: string[] } | null
  if (keep && Array.isArray(keep.ids) && !keep.ids.includes(made))
    await sb.from('app_settings').update({ value: { ...keep, ids: [...keep.ids, made], names: [...(keep.names ?? []), COMPANY_ROOT] }, updated_at: new Date().toISOString() }).eq('key', 'drive_root_keep')
  return made
}
interface P { id: string; code: string | null; name: string; client_id: string | null; drive_url: string | null; clients: { name: string } | null }
async function project(id: string): Promise<P | null> {
  const { data } = await sb.from('projects').select('id,code,name,client_id,drive_url,clients(name)').eq('id', id).maybeSingle()
  return (data as unknown as P) ?? null
}
async function session(token: string, origin: string, b: { name: string; mime?: string; size: number }, parent: string): Promise<string | null> {
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,mimeType,webViewLink', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': b.mime || 'application/octet-stream',
      'X-Upload-Content-Length': String(b.size),
      ...(origin ? { Origin: origin } : {}),
    },
    body: JSON.stringify({ name: b.name.slice(0, 250), parents: [parent] }),
  })
  return r.ok ? r.headers.get('Location') : null
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const authorization = req.headers.get('Authorization') ?? ''
  if (!authorization.startsWith('Bearer ')) return json({ error: '로그인이 필요합니다.' }, 401)
  const caller = createClient(URL_, ANON, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } })
  const { data: member } = await caller.rpc('is_active_member')
  if (member !== true) return json({ error: '팀원만 쓸 수 있습니다.' }, 403)
  const b = (await req.json().catch(() => ({}))) as { company?: string; doc_kind?: string; category?: string; mode?: string; day?: string; project_id?: string; file_id?: string; folder_id?: string; kind?: string; doc?: string; name?: string; mime?: string; size?: number; parent?: string; origin?: string; slot?: string }
  const origin = b.origin && ORIGINS.test(b.origin) ? b.origin : req.headers.get('Origin') ?? ''
  // ── 회사 자료실 (팀원 모두가 보는 자료 · 양식)
  if (b.mode === 'company') {
    try {
      if (!b.name || typeof b.size !== 'number') return json({ error: '파일 정보가 없습니다.' }, 400)
      if (!COMPANIES.includes(b.company ?? '') || !DOC_KINDS.includes(b.doc_kind ?? '')) return json({ error: '회사 · 구분이 맞지 않습니다.' }, 400)
      const token = await accessToken()
      const root = await companyRoot(token)
      const co = await child(token, b.company!, root)
      const kd = await child(token, b.doc_kind!, co)
      const cat = clean(b.category ?? '', 60)
      const folder = b.category?.trim() ? await child(token, cat, kd) : kd
      const url = await session(token, origin, { name: b.name, mime: b.mime, size: b.size }, folder)
      if (!url) return json({ error: '올리기 주소를 받지 못했습니다.' }, 502)
      return json({ url, folder_id: folder })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : '회사 자료실 폴더 준비 실패' }, 500)
    }
  }
  // ── 제출 · 계약 자료 → 프로젝트 드라이브 01.협의자료 의 정해진 자리
  if (b.mode === 'docs') {
    try {
      const kind = b.doc as SubmitKind
      if (!b.project_id || !b.name || typeof b.size !== 'number' || !SUBMIT_KINDS.includes(kind)) return json({ error: '파일 정보가 없습니다.' }, 400)
      const p = await project(b.project_id)
      if (!p) return json({ error: '프로젝트를 찾지 못했습니다.' }, 404)
      const root = rootOf(p)
      if (!root) return json({ error: 'no_folder' }, 409)
      const day = /^\d{8}$/.test(b.day ?? '') ? b.day! : kstDay()
      const token = await accessToken()
      let at = root
      const names: string[] = []
      for (const n of submitDirs(kind, day)) {
        const f = await childLoose(token, n, at)
        at = f.id
        names.push(f.name)
      }
      const url = await session(token, origin, { name: b.name, mime: b.mime, size: b.size }, at)
      if (!url) return json({ error: '올리기 주소를 받지 못했습니다.' }, 502)
      return json({ url, folder_id: at, path: names.join('/') })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : '제출 · 계약 자료 폴더 준비 실패' }, 500)
    }
  }
  // ── 프로젝트 화면의 폴더 칸 → 그 표준 폴더
  if (b.mode === 'folder') {
    try {
      const slot = putSlot(b.slot)
      if (!b.project_id || !b.name || typeof b.size !== 'number' || !slot) return json({ error: '파일 정보가 없습니다.' }, 400)
      const p = await project(b.project_id)
      if (!p) return json({ error: '프로젝트를 찾지 못했습니다.' }, 404)
      const root = rootOf(p)
      if (!root) return json({ error: 'no_folder' }, 409)
      const token = await accessToken()
      let at = root
      const names: string[] = []
      for (const n of slot.dirs) {
        const f = await childSlot(token, n, at)
        at = f.id
        names.push(f.name)
      }
      const url = await session(token, origin, { name: b.name, mime: b.mime, size: b.size }, at)
      if (!url) return json({ error: '올리기 주소를 받지 못했습니다.' }, 502)
      return json({ url, folder_id: at, path: names.join('/') })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : '폴더 준비 실패' }, 500)
    }
  }
  // ── 회의 녹음 · 받아쓴 글 → 프로젝트 드라이브 01.협의자료/03.회의록/<YYMMDD>_회의
  if (b.mode === 'meeting') {
    try {
      if (!b.project_id || !b.name || typeof b.size !== 'number') return json({ error: '파일 정보가 없습니다.' }, 400)
      if (!meetingFileOk(b.mime ?? '')) return json({ error: '녹음 · 받아쓴 글만 올릴 수 있습니다.' }, 400)
      const p = await project(b.project_id)
      if (!p) return json({ error: '프로젝트를 찾지 못했습니다.' }, 404)
      const root = rootOf(p)
      if (!root) return json({ error: 'no_folder' }, 409)
      const day = /^\d{8}$/.test(b.day ?? '') ? b.day! : kstDay()
      const token = await accessToken()
      let at = root
      const names: string[] = []
      for (const n of meetingDirs(day)) {
        const f = await childLoose(token, n, at)
        at = f.id
        names.push(f.name)
      }
      const url = await session(token, origin, { name: b.name, mime: b.mime, size: b.size }, at)
      if (!url) return json({ error: '올리기 주소를 받지 못했습니다.' }, 502)
      return json({ url, folder_id: at, path: names.join('/') })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : '회의록 폴더 준비 실패' }, 500)
    }
  }
  if (b.mode === 'docs_done') {
    try {
      if (!b.project_id || !b.file_id || !b.folder_id) return json({ error: '올린 파일 정보가 없습니다.' }, 400)
      const p = await project(b.project_id)
      const root = p ? rootOf(p) : null
      if (!p || !root) return json({ error: '프로젝트 폴더를 찾지 못했습니다.' }, 404)
      const token = await accessToken()
      const f = await gd<{ id: string; name: string; mimeType?: string; size?: string; webViewLink?: string; iconLink?: string; modifiedTime?: string; parents?: string[]; lastModifyingUser?: { displayName?: string } }>(
        token,
        `files/${encodeURIComponent(b.file_id)}?fields=id,name,mimeType,size,webViewLink,iconLink,modifiedTime,parents,lastModifyingUser(displayName)&supportsAllDrives=true`,
      )
      if (!f.parents?.includes(b.folder_id)) return json({ error: '그 폴더에 올린 파일이 아닙니다.' }, 403)
      // 올린 폴더에서 위로 올라가며 이름을 모음 → 프로젝트 폴더에 닿아야 하고 그 아래 첫 폴더가 01.협의자료 · 둘째가 04.계약서 / 02.발신
      const names: string[] = []
      let cur: string | null = b.folder_id
      for (let i = 0; i < 4 && cur && cur !== root; i++) {
        const up = await parentOf(token, cur)
        if (!up) break
        names.unshift(up.name)
        cur = up.parent
      }
      const keys = names.map(folderKey)
      const slot = b.slot ? putSlot(b.slot) : null
      if (b.slot ? cur !== root || !slot || !inSlot(slot, names) : cur !== root || keys[0] !== folderKey(TALK_DIR) || (keys[1] !== folderKey(CONTRACT_DIR) && keys[1] !== folderKey(SENT_DIR) && keys[1] !== folderKey(MEETING_DIR)))
        return json({ error: b.slot ? '그 폴더에 올린 파일이 아닙니다.' : '제출 · 계약 자료 자리에 올린 파일이 아닙니다.' }, 403)
      const now = new Date().toISOString()
      const row = {
        id: f.id,
        project_id: p.id,
        name: f.name,
        mime_type: f.mimeType ?? null,
        parent_id: b.folder_id,
        path: names.join('/'),
        url: f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view`,
        icon_url: f.iconLink ?? null,
        size: f.size ? Number(f.size) : null,
        modified_at: f.modifiedTime ?? now,
        modified_by: f.lastModifyingUser?.displayName ?? null,
        synced_at: now,
        first_seen_at: '2000-01-01T00:00:00Z',
      }
      const { error } = await sb.from('drive_index').upsert(row, { onConflict: 'id' })
      if (error) return json({ error: `기록 실패: ${error.message}` }, 500)
      const { first_seen_at: _old, synced_at: _at, ...file } = row
      return json({ ok: true, file })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : '제출 · 계약 자료 기록 실패' }, 500)
    }
  }
  // ── 휴대폰 현장 사진 · 영상 → 프로젝트 드라이브의 현장사진 폴더
  if (b.mode === 'site') {
    try {
      if (!b.project_id || !b.name || typeof b.size !== 'number') return json({ error: '파일 정보가 없습니다.' }, 400)
      if (!/^(image|video)\//.test(b.mime ?? '')) return json({ error: '사진 · 영상만 올릴 수 있습니다.' }, 400)
      const p = await project(b.project_id)
      if (!p) return json({ error: '프로젝트를 찾지 못했습니다.' }, 404)
      const root = p.drive_url?.match(/\/folders\/([A-Za-z0-9_-]{10,})/)?.[1] ?? null
      if (!root) return json({ error: 'no_folder' }, 409)
      const day = /^\d{6}$/.test(b.day ?? '') ? b.day! : new Date(Date.now() + 9 * 3600_000).toISOString().slice(2, 10).replace(/-/g, '')
      const token = await accessToken()
      const folder = await siteFolder(token, root, day)
      const url = await session(token, origin, { name: b.name, mime: b.mime, size: b.size }, folder)
      if (!url) return json({ error: '올리기 주소를 받지 못했습니다.' }, 502)
      return json({ url, folder_id: folder, folder_name: `${day}_현장사진` })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : '현장사진 폴더 준비 실패' }, 500)
    }
  }
  // ── 수신방에 분류 저장 (프로젝트 화면에 끌어다 놓기)
  if (b.mode === 'inbox' || b.mode === 'inbox_done') {
    try {
      if (!b.project_id || !b.name) return json({ error: '파일 정보가 없습니다.' }, 400)
      const p = await project(b.project_id)
      if (!p) return json({ error: '프로젝트를 찾지 못했습니다.' }, 404)
      const token = await accessToken()
      const vendor = clean(p.clients?.name ?? '거래처 미정', 60)
      if (b.mode === 'inbox') {
        if (typeof b.size !== 'number') return json({ error: '파일 크기가 없습니다.' }, 400)
        const kind = kindOf(b.name, b.mime ?? '')
        const root = await inboxRoot(token)
        // 날짜별 폴더 (2026-11-01 "날짜별로 폴더를 만들어서 저장"): 수신방/<YYMMDD>/<연번 프로젝트>/<분류>
        const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(2, 10).replace(/-/g, '')
        const df = (await ensure(token, day, root))!
        const pf = (await ensure(token, clean(p.code ? `${p.code} ${p.name}` : p.name, 70), df))!
        const folder = (await ensure(token, kind, pf))!
        const url = await session(token, origin, { name: b.name, mime: b.mime, size: b.size }, folder)
        if (!url) return json({ error: '올리기 주소를 받지 못했습니다.' }, 502)
        return json({ url, folder_id: folder, kind, vendor })
      }
      // inbox_done
      if (!b.file_id || !b.folder_id || !KINDS.includes(b.kind ?? '')) return json({ error: '올린 파일 정보가 없습니다.' }, 400)
      const f = await gd<{ id: string; name: string; mimeType?: string; size?: string; webViewLink?: string; parents?: string[] }>(token, `files/${encodeURIComponent(b.file_id)}?fields=id,name,mimeType,size,webViewLink,parents&supportsAllDrives=true`)
      if (!f.parents?.includes(b.folder_id)) return json({ error: '수신방에 올린 파일이 아닙니다.' }, 403)
      const root = p.drive_url?.match(/\/folders\/([A-Za-z0-9_-]{10,})/)?.[1] ?? null
      const talk = root ? await ensure(token, '01.협의자료', root, false).catch(() => null) : null
      const inbox = talk ? await ensure(token, '01.수신', talk).catch(() => null) : null
      const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(2, 10).replace(/-/g, '')
      if (inbox) await gd(token, 'files?fields=id&supportsAllDrives=true', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: `${day}_${f.name}`, mimeType: 'application/vnd.google-apps.shortcut', parents: [inbox], shortcutDetails: { targetId: f.id } }) }).catch(() => undefined)
      const { error } = await sb.from('mail_files').upsert(
        { source: 'drive', source_file_id: f.id, name: f.name, mime: f.mimeType ?? null, size: f.size ? Number(f.size) : null, kind: b.kind, vendor, client_id: p.client_id, project_ids: [p.id], drive_file_id: f.id, drive_url: f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view`, folder_id: b.folder_id, sent_at: new Date().toISOString() },
        { onConflict: 'source_file_id', ignoreDuplicates: true },
      )
      if (error) return json({ error: `기록 실패: ${error.message}` }, 500)
      return json({ ok: true, shortcut: !!inbox })
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : '수신방 저장 실패' }, 500)
    }
  }
  if (!b.name || !b.parent || typeof b.size !== 'number') return json({ error: '파일 정보가 없습니다.' }, 400)
  try {
    const token = await accessToken()
    // 올릴 곳이 '취재 자료 폴더 / <촬영 폴더> / 원본' 인지 확인
    const root = await setting('field_upload_folder')
    const orig = await parentOf(token, b.parent)
    const shoot = orig?.parent ? await parentOf(token, orig.parent) : null
    if (!root || !orig || orig.name !== '원본' || !shoot || shoot.parent !== root) return json({ error: '취재 자료 폴더에만 올릴 수 있습니다.' }, 403)
    const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,mimeType', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': b.mime || 'application/octet-stream',
        'X-Upload-Content-Length': String(b.size),
        ...(origin ? { Origin: origin } : {}),
      },
      body: JSON.stringify({ name: b.name.slice(0, 250), parents: [b.parent] }),
    })
    const loc = r.headers.get('Location')
    if (!r.ok || !loc) return json({ error: `올리기 주소를 받지 못했습니다 (${r.status})` }, 502)
    return json({ url: loc })
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : '올리기 준비 실패' }, 500)
  }
})
