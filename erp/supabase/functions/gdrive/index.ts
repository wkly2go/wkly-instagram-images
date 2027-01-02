// 회사 구글 드라이브 연동 (대표 지시 2026-10-21)
//  - "구글 계정은 회사 계정을 모두 공유" → 관리자가 한 번 회사 계정을 연결하면 서버가 그 계정으로 폴더를 만듦 (PC 프로그램 · 웹 모두)
//  - "현재 구글 드라이브에 있는 자료는 절대 수정 · 삭제하면 안 되고, #2026 을 만들어서 저장"
//    → 내 드라이브 최상위 '#연도' / '#PROJECT_연도'(아트리어) · '#WKLY_연도'(더위클리 · 내부 리서치) / '연번_프로젝트 이름'
//    → 인트라넷이 만든 그 폴더들만 이름 · 위치를 고침. 그 밖의 폴더 · 파일은 읽기만 (삭제 기능 없음)
//    → 예외(2026-11-01): 수신방 맨 위에 넣은 파일만 수신방 안 분류 폴더로 옮김 · 프로젝트 폴더 파일은 바로가기만 만듦
//  - 2026-10-31 "#2026 폴더 제거하고 내용물은 기존 폴더에 저장해"
//    → 새 폴더는 내 드라이브 최상위의 기존 '#PROJECT_연도' · '#WKLY_연도' · '#RESEARCH_연도' 안에 '연번 이름' 으로 만듦 (#연도 상위 폴더 없음)
//    → 드라이브가 기준: 기존 폴더 이름은 인트라넷이 바꾸지 않고, 드라이브 이름을 인트라넷이 따라감
//  actions
//   - status            : 연결 여부 (팀원 누구나)
//   - connect {code}    : 관리자 · 구글 로그인 코드(팝업, redirect 'postmessage') → 갱신 토큰을 Vault 에 보관
//   - ensure {project_id}: 팀원 · 프로젝트 폴더 만들기 · 맞추기 (새로 만들면 샘플 폴더와 같은 하위 구성 · 양식 사본)
//   - ensure_all        : 관리자 · 모든 프로젝트
//   - token             : 팀원 · 회사 계정 드라이브 접근 토큰(1시간) → 인트라넷 탐색기가 개인 구글 로그인 없이 회사 드라이브를 다룸
//                         ("구글 계정은 회사 계정을 모두 공유" 결정에 따름 · 갱신 토큰 · 비밀번호는 서버에만)
//   - sync              : 5분 예약(x-sync-key) · 관리자 · 프로젝트 폴더 안 파일 목록을 drive_index 에 맞춤 (드라이브는 읽기만)
//                         처음 · 하루 한 번은 전체 훑기, 그 사이엔 changes API 로 바뀐 것만
//                         + 새로 넣은 자료를 수신방에 분류 · 정리 (fileInbox · 고르는 규칙은 DB 함수 drive_inbox_next)
//                         + 새로 넣은 우리 견적서 · 계약서 · 제안서를 차수 기록에 (registerDocs · 2026-12-31)
//                         + 드라이브에만 있는 '연번 이름' 프로젝트 폴더를 인트라넷 프로젝트로 (importFolders · 2026-11-25)
//  필요한 값: app_settings.google_oauth_client_id (관리자 등록) · Vault GOOGLE_CLIENT_SECRET (대표가 직접 등록)
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { GROUP_DIVISION, archiveName, categoryOf, folderYear, followFolder, gatherReady, groupName, groupWas, groupYears, holdingName, holdingStatus, importable, moveCompany, movePlace, renumbered, parseProjectFolder, rollsOver, type Gather, type Seen } from './folders.ts'
import { SCAN_MAX_DEPTH, followMoves, missedBefore, tooBig, walkFolders, type FolderSpot } from './scan.ts'
import { autoVersionOf, docDay, isOtherProject } from '../drive-upload/docVersion.ts'
import { folderKey } from '../drive-upload/submitDocs.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const URL_ = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })

const FOLDER = 'application/vnd.google-apps.folder'
const YEAR_RE = /^#\d{4}$/
const ROOT_RE = /^#(PROJECT|ARTERIOR|WKLY|RESEARCH)_\d{4}$/
const DRIVE = 'https://www.googleapis.com/drive/v3'

class NotConnected extends Error {}

async function secret(name: string): Promise<string | null> {
  const { data } = await sb.rpc('gdrive_secret_get', { p_name: name })
  return typeof data === 'string' && data ? data : null
}
async function clientId(): Promise<string | null> {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle()
  return typeof data?.value === 'string' ? data.value : null
}

let cached: { token: string; exp: number } | null = null
// 브라우저에 넘기는 토큰은 드라이브 권한만 (회사 계정의 지메일 읽기 · 보내기 권한은 서버 안에만 둠 · 2026-11-17 보안 점검)
const BROWSER_SCOPE = 'https://www.googleapis.com/auth/drive'
let browserCached: { token: string; exp: number } | null = null
async function browserToken(): Promise<{ token: string; exp: number }> {
  if (browserCached && browserCached.exp > Date.now() + 60_000) return browserCached
  const [id, sec, refresh] = await Promise.all([clientId(), secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_DRIVE_REFRESH_TOKEN')])
  if (!id || !sec || !refresh) throw new NotConnected('회사 구글 계정이 아직 연결되지 않았습니다.')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: sec, refresh_token: refresh, grant_type: 'refresh_token', scope: BROWSER_SCOPE }),
  })
  const body = await r.json()
  if (!r.ok || !body.access_token) throw new NotConnected(`구글 연결이 만료됐습니다. 관리자가 다시 연결해 주세요. (${body.error ?? r.status})`)
  // 좁힌 권한이 실제로 지메일을 빼고 왔는지 확인 — 아니면 넘기지 않음
  const granted = String(body.scope ?? '')
  if (/gmail/.test(granted)) throw new Error('드라이브 전용 권한을 받지 못해 토큰을 넘기지 않았습니다.')
  browserCached = { token: body.access_token, exp: Date.now() + (body.expires_in ?? 3600) * 1000 }
  return browserCached
}

async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token
  const [id, sec, refresh] = await Promise.all([clientId(), secret('GOOGLE_CLIENT_SECRET'), secret('GOOGLE_DRIVE_REFRESH_TOKEN')])
  if (!id || !sec || !refresh) throw new NotConnected('회사 구글 계정이 아직 연결되지 않았습니다.')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: sec, refresh_token: refresh, grant_type: 'refresh_token' }),
  })
  const body = await r.json()
  if (!r.ok || !body.access_token) throw new NotConnected(`구글 연결이 만료됐습니다. 관리자가 다시 연결해 주세요. (${body.error ?? r.status})`)
  cached = { token: body.access_token, exp: Date.now() + (body.expires_in ?? 3600) * 1000 }
  return cached.token
}

async function drive<T>(path: string, init?: RequestInit): Promise<T> {
  const t = await accessToken()
  // 요청 하나가 멈춰 5분 동기화 전체가 150초 제한에 끊기지 않게 30초에서 끊음 (2026-12-17)
  const r = await fetch(`${DRIVE}/${path}`, { ...init, signal: init?.signal ?? AbortSignal.timeout(30_000), headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${t}` } })
  if (!r.ok) throw new Error(`드라이브 오류 ${r.status}: ${(await r.text()).slice(0, 200)}`)
  return (await r.json()) as T
}

interface Meta { id: string; name: string; parents?: string[]; trashed?: boolean }
interface Proj { id: string; name: string; code: string | null; division: string | null; start_date: string | null; created_at: string; drive_url: string | null }

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
const groupOf = groupName
const divisionOf = (p: { division?: string | null; code: string | null }) => p.division ?? p.code?.slice(0, 2) ?? 'AR'
const folderName = (p: Proj) => (p.code ? `${p.code} ${p.name}` : p.name).replace(/[\\/]/g, '·').trim()
const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`
const idOf = (url: string) => url.match(/\/folders\/([A-Za-z0-9_-]{10,})/)?.[1] ?? url.match(/[?&]id=([A-Za-z0-9_-]{10,})/)?.[1] ?? null
const meta = (id: string) => drive<Meta>(`files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=id,name,parents,trashed`)

async function find(name: string, parent: string): Promise<Meta | null> {
  const q = `name = '${esc(name)}' and mimeType = '${FOLDER}' and trashed = false and '${parent}' in parents`
  const r = await drive<{ files?: Meta[] }>(`files?${new URLSearchParams({ q, fields: 'files(id,name,parents)', pageSize: '5' })}`)
  if (r.files?.[0] || parent === 'root' || !/[가-힣]/.test(name)) return r.files?.[0] ?? null
  // 맥에서 만든 폴더는 한글이 풀어쓴 꼴이라 이름이 같아도 위에서 못 찾음 → 목록을 받아 견줌 (2026-12-31)
  return (await kids(parent)).find(f => f.mimeType === FOLDER && folderKey(f.name) === folderKey(name)) ?? null
}
async function create(name: string, parent: string): Promise<Meta> {
  return drive<Meta>('files?fields=id,name,parents', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) })
}
/** 찾고 없으면 만들기만 (기존 폴더는 그대로) */
async function ensure(name: string, parent: string): Promise<string> {
  return ((await find(name, parent)) ?? (await create(name, parent))).id
}
/** 연도 묶음 찾기: 내 드라이브 맨 위, 없으면 '#연도_보관' 안 (지난 해 묶음은 그리로 모음 · 2027-01-01) */
async function findGroup(division: string, year: number): Promise<Meta | null> {
  const top = await find(groupOf(division, year), 'root')
  if (top) return top
  const was = groupWas(division, year), old = was ? await find(was, 'root') : null
  if (old) {
    // 이름만 바꿈 — 못 바꿔도(권한 · 잠깐 막힘) 그 폴더를 그대로 씀
    const name = groupOf(division, year)
    const ok = await drive(`files/${encodeURIComponent(old.id)}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) }).then(() => true).catch(() => false)
    return ok ? { ...old, name } : old
  }
  const box = await find(archiveName(year), 'root')
  return box ? find(groupOf(division, year), box.id) : null
}
async function groupFolder(p: Proj): Promise<string> {
  const division = divisionOf(p), year = folderYear(p.code)
  return (await findGroup(division, year))?.id ?? (await create(groupOf(division, year), 'root')).id
}
/** 예전에 인트라넷이 만든 폴더인지 (부모 #그룹_연도, 그 부모 #연도) → 부모 메타 · 이런 폴더만 기존 그룹 폴더로 옮김 */
async function managedParent(f: Meta): Promise<Meta | null> {
  if (!f.parents?.[0]) return null
  const parent = await meta(f.parents[0]).catch(() => null)
  if (!parent || !ROOT_RE.test(parent.name) || !parent.parents?.[0]) return null
  const top = await meta(parent.parents[0]).catch(() => null)
  return top && YEAR_RE.test(top.name) ? parent : null
}

async function syncProject(p: Proj): Promise<{ url: string; action: 'created' | 'linked' | 'renamed' | 'moved' | 'ok' }> {
  // 운영 칸(연번 끝 0000, 예: AR0000 경영업무)은 폴더를 만들지 않음 (대표 지시 2026-10-31 "만드는 자료가 없으면 모두 삭제해")
  if (!p.drive_url && p.code && /^[A-Z]{2}0000$/.test(p.code)) return { url: '', action: 'ok' }
  const want = folderName(p)
  const existing = p.drive_url ? idOf(p.drive_url) : null
  if (existing) {
    const f = await meta(existing).catch(() => null)
    const parent = f && !f.trashed ? await managedParent(f) : null
    if (!f || f.trashed || !parent) return { url: p.drive_url!, action: 'ok' } // 기존 드라이브 자료 · 볼 수 없는 폴더: 그대로
    const group = await groupFolder(p)
    const moving = parent.id !== group
    if (!moving && f.name === want) return { url: folderUrl(f.id), action: 'ok' }
    const qs = new URLSearchParams({ fields: 'id', ...(moving ? { addParents: group, removeParents: parent.id } : {}) })
    await drive(`files/${encodeURIComponent(f.id)}?${qs}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f.name !== want ? { name: want } : {}) })
    return { url: folderUrl(f.id), action: moving ? 'moved' : 'renamed' }
  }
  const group = await groupFolder(p)
  if (p.code) {
    // 지난해 묶음에 이미 있는 같은 연번도 찾음 (해가 바뀐 뒤 빈 폴더를 또 만들지 않게)
    const last = await findGroup(divisionOf(p), folderYear(p.code) - 1)
    const q = `name contains '${esc(p.code)}' and mimeType = '${FOLDER}' and trashed = false and (${[group, last?.id].filter(Boolean).map(id => `'${id}' in parents`).join(' or ')})`
    const r = await drive<{ files?: Meta[] }>(`files?${new URLSearchParams({ q, fields: 'files(id,name)', pageSize: '5' })}`)
    const same = r.files?.find(f => new RegExp(`(^|[\\s_-])${p.code!.replace(/-/g, '\\-')}([\\s_]|$)`).test(f.name))
    if (same) return { url: folderUrl(same.id), action: 'linked' }
  }
  return { url: folderUrl((await create(want, group)).id), action: 'created' }
}
/**
 * 새 프로젝트 폴더를 샘플 폴더와 같은 구성으로 (대표 지시 2026-11-16 '샘플 폴더와 같은 구성으로 만들어')
 *  - 샘플: app_settings 'drive_project_template'(폴더 id) · 없으면 'AR0000 샘플 폴더'
 *  - 위에서부터 한 층씩: 그 층의 폴더를 먼저 모두 만들고 파일 사본을 넣은 뒤 아래 층으로 (6단계 · 폴더 300 · 파일 300)
 *  - 이미 있는 이름은 건너뜀 → 시간이 모자라 끊겨도 다음 예약 실행이 이어서 채움 (app_settings 'drive_template_pending')
 *  - 샘플 폴더 자체는 읽기만 · 방금 만든 프로젝트 폴더에만 씀
 *  - 넣은 사본은 drive_index 에 '예전 파일'로 먼저 적어 수신방 새 자료로 올라가지 않게 함
 */
const TEMPLATE_DEFAULT = '1CfWhonQkGenxrpoEKJLJ9rakhWnrOwVN'
const PENDING_KEY = 'drive_template_pending'
interface Pending { project: string; folder: string; at: string }
type Kid = { id: string; name: string; mimeType: string }
async function kids(parent: string): Promise<Kid[]> {
  const out: Kid[] = []
  let pageToken: string | undefined
  do {
    const r = await drive<{ nextPageToken?: string; files?: Kid[] }>(`files?${new URLSearchParams({ q: `'${parent}' in parents and trashed = false`, fields: 'nextPageToken,files(id,name,mimeType)', pageSize: '200', orderBy: 'name', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', ...(pageToken ? { pageToken } : {}) })}`)
    out.push(...(r.files ?? []))
    pageToken = r.nextPageToken
  } while (pageToken && out.length < 600)
  return out
}
async function cloneTemplate(project: string, target: string, deadline: number): Promise<{ folders: number; files: number; done: boolean }> {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'drive_project_template').maybeSingle()
  const src = (typeof data?.value === 'string' && idOf(data.value)) || (typeof data?.value === 'string' && /^[A-Za-z0-9_-]{10,}$/.test(data.value) ? data.value : TEMPLATE_DEFAULT)
  const out = { folders: 0, files: 0, done: true }
  if (src === target) return out
  const now = new Date().toISOString()
  let seenFolders = 0
  let seenFiles = 0
  let level: [string, string][] = [[src, target]]
  for (let depth = 1; depth <= 6 && level.length; depth++) {
    const next: [string, string][] = []
    for (const [from, to] of level) {
      if (Date.now() > deadline) return { ...out, done: false }
      const [want, have] = await Promise.all([kids(from), kids(to)])
      const norm = (x: string) => x.normalize('NFC')
      const byName = new Map(have.map(h => [norm(h.name), h]))
      // 폴더 먼저
      for (const f of want.filter(x => x.mimeType === FOLDER)) {
        if (seenFolders >= 300) break
        if (Date.now() > deadline) return { ...out, done: false }
        const had = byName.get(norm(f.name))
        seenFolders++
        const id = had && had.mimeType === FOLDER ? had.id : (await create(f.name, to)).id
        if (!had) out.folders++
        next.push([f.id, id])
      }
      for (const f of want.filter(x => x.mimeType !== FOLDER && x.mimeType !== 'application/vnd.google-apps.shortcut')) {
        // 이미 있는 것은 한도에 세지 않음 (이어 채울 때 한도가 먼저 차서 아래 층이 빠지던 것 · 2026-11-17)
        if (byName.has(norm(f.name))) continue
        // 한 번에 300개까지 · 남은 것은 다음 예약 실행이 이어서
        if (seenFiles >= 300) { out.done = false; break }
        seenFiles++
        if (Date.now() > deadline) return { ...out, done: false }
        const made = await drive<{ id: string }>(`files/${encodeURIComponent(f.id)}/copy?supportsAllDrives=true&fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: f.name, parents: [to] }) }).catch(() => null)
        // 복사 실패(요청 한도 등)는 '다 채움'으로 치지 않음 → 다음 예약 실행이 다시 시도 (3일까지)
        if (!made) { out.done = false; continue }
        out.files++
        await sb.from('drive_index').upsert({ id: made.id, project_id: project, name: f.name, mime_type: f.mimeType, parent_id: to, synced_at: now, first_seen_at: '2000-01-01T00:00:00Z' }, { onConflict: 'id', ignoreDuplicates: true })
      }
    }
    level = next
  }
  return out
}
async function readPending(): Promise<Pending[]> {
  const { data } = await sb.from('app_settings').select('value').eq('key', PENDING_KEY).maybeSingle()
  return Array.isArray(data?.value) ? (data.value as Pending[]) : []
}
async function writePending(list: Pending[]) {
  await sb.from('app_settings').upsert({ key: PENDING_KEY, value: list, updated_at: new Date().toISOString() })
}
/** 샘플 구성 채우기 · 다 못 채우면 이어 할 목록에 남김 (3일 지나면 그만둠) */
async function fillTemplate(project: string, folder: string, deadline: number) {
  const r = await cloneTemplate(project, folder, deadline).catch(() => ({ folders: 0, files: 0, done: false }))
  const rest = (await readPending()).filter(x => x.folder !== folder)
  const before = (await readPending()).find(x => x.folder === folder)
  if (!r.done && Date.now() - Date.parse(before?.at ?? new Date().toISOString()) < 3 * 86400_000) rest.push({ project, folder, at: before?.at ?? new Date().toISOString() })
  await writePending(rest)
  return r
}
async function syncAndSave(p: Proj, deadline = Date.now() + 50_000) {
  const r = await syncProject(p)
  if (r.url && r.url !== p.drive_url) await sb.from('projects').update({ drive_url: r.url }).eq('id', p.id)
  if (r.action === 'created') {
    const id = idOf(r.url)
    const template = id ? await fillTemplate(p.id, id, deadline) : null
    return { ...r, template }
  }
  return r
}
const PROJ_COLS = 'id,name,code,division,start_date,created_at,drive_url'
/** 폴더 주소가 없는 새 프로젝트(이 기능을 넣은 2026-11-16 뒤 · 만든 지 2분~3일)에 폴더를 만들어 줌 — 예전 프로젝트는 건드리지 않음 · 2분은 화면에서 만들 때와 겹치지 않게 */
const AUTO_FOLDER_FROM = '2026-11-16T00:00:00Z'
async function ensureNewProjects(deadline = Date.now() + 40_000): Promise<number> {
  const since = new Date(Math.max(Date.parse(AUTO_FOLDER_FROM), Date.now() - 3 * 86400_000)).toISOString()
  const { data } = await sb.from('projects').select(PROJ_COLS).is('drive_url', null).gte('created_at', since).lte('created_at', new Date(Date.now() - 2 * 60_000).toISOString()).order('created_at').limit(3)
  let n = 0
  for (const p of (data ?? []) as Proj[]) {
    const r = await syncAndSave(p, deadline).catch(() => null)
    if (r?.url) n++
  }
  // 덜 채운 샘플 구성 이어서 (오래 기다린 것부터 하나)
  const next = (await readPending()).sort((a, b) => a.at.localeCompare(b.at))[0]
  if (next && Date.now() < deadline - 5_000) await fillTemplate(next.project, next.folder, deadline)
  return n
}

/**
 * 드라이브 폴더 → 인트라넷 프로젝트 자동 가져오기 (대표 지시 2026-11-25 '드라이브 폴더 자동으로 인트라넷에 넣는 기능 만들어')
 *  - 내 드라이브 맨 위 '#PROJECT_연도' · '#WKLY_연도' · '#RESEARCH_연도' 바로 아래 'AR2611-15 이름' 꼴 폴더 → 상태 '문의'
 *    그 안의 보관 폴더 'AR0000 NIC' → 'NIC' · 'AR0000 …완료…' → '완료' · 'AR0000 …진행대기' → '보류'
 *    (올해 묶음 · 지난해 묶음은 지난달부터의 연번만 새로 가져옴)
 *  - 이미 어느 프로젝트에 연결된 폴더 · 이미 있는 연번은 건너뜀 (연번이 같고 폴더 주소가 비어 있으면 그 폴더를 연결만)
 *  - 연결된 폴더를 사람이 드라이브에서 옮기거나 이름을 바꾸면 인트라넷 상태 · 이름이 따라감 (followFolder · 2026-12-29 · 지난해 묶음도)
 *    지난번에 본 이름 · 자리는 app_settings 'drive_folder_place'
 *  - 인트라넷에서 지운 프로젝트의 폴더(app_settings 'drive_folder_ignore')는 넣어 보지도 않음 (2026-12-30 · DB 가 5분마다 거절하던 것)
 *  - 인트라넷에서 회사를 바꾸면 그 회사의 묶음으로(moveCompany · 2027-01-02), 상태를 바꾸면 보관 폴더 · 묶음 바로 아래로 옮김 (movePlace) · 해가 바뀌면 끝나지 않은 프로젝트를 새해 묶음으로 한 번 옮김
 *    (rollsOver · app_settings 'drive_year_roll') — 2027-01-01 대표 '2026년 완료 못한 프로젝트를 2027년으로 … 인트라넷과 완벽한 연동'
 *  - 옮기는 것은 연결된 프로젝트 폴더의 자리뿐(이름 · 내용 그대로 · 지우지 않음) · 한 번에 10개 · 가져오거나 바뀌면 대표에게 알림 한 통
 *  - 기록 app_settings 'drive_folder_import' (최근 50건)
 */
async function placeFolder(division: string, year: number, place: string): Promise<string> {
  const group = (await findGroup(division, year))?.id ?? await ensure(groupOf(division, year), 'root')
  if (!place) return group
  const held = (await kids(group)).find(k => k.mimeType === FOLDER && holdingStatus(k.name) === place)
  return held?.id ?? (await create(holdingName(division, place), group)).id
}
const moveFolder = (id: string, from: string, to: string) =>
  drive(`files/${encodeURIComponent(id)}?${new URLSearchParams({ addParents: to, removeParents: from, fields: 'id' })}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' })

/**
 * 지난 해 세 묶음을 '#연도_보관' 하나로 모음 (2027-01-01 대표 '2026년 자료들은 모두 모아서' · 카드 '이 구조로 진행')
 *  - app_settings 'drive_year_archive' 에 적힌 해만, 한 번만 · 폴더의 자리만 옮김(이름 · 내용 · id 그대로 · 지우지 않음)
 *  - 하나라도 못 옮기면 마친 것으로 적지 않고 다음 회차(5분 뒤)가 이어서 함
 */
async function gatherYear(): Promise<number> {
  const { data: row } = await sb.from('app_settings').select('value').eq('key', 'drive_year_archive').maybeSingle()
  const g = row?.value as Gather | null
  if (!g || g.done || !(Date.parse(g.after ?? '') <= Date.now())) return 0
  const count = async (q: PromiseLike<{ count: number | null; error: unknown }>) => { const r = await q; return r.error ? null : r.count }
  const head = { count: 'exact' as const, head: true }
  const [slots, posts, jobs] = await Promise.all([
    g.slots?.length ? count(sb.from('auto_slots').select('id', head).in('id', g.slots).in('status', ['승인', '올리는 중'])) : 0,
    count(sb.from('reel_posts').select('id', head).in('status', ['준비', '올리는 중'])),
    count(sb.from('video_edit_jobs').select('id', head).is('removed_at', null).in('status', ['대기', '편집 중'])),
  ])
  if (!gatherReady(g, Date.now(), { slots, posts, jobs })) return 0
  const year = Number(g.year)
  const box = await ensure(archiveName(year), 'root')
  const moved: { id: string; name: string; from: string }[] = []
  for (const division of Object.values(GROUP_DIVISION)) {
    const f = await find(groupOf(division, year), 'root')
    if (!f?.parents?.[0]) continue
    await moveFolder(f.id, f.parents[0], box)
    moved.push({ id: f.id, name: f.name, from: f.parents[0] })
  }
  const inside = (await kids(box)).filter(k => k.mimeType === FOLDER).map(k => k.name)
  const all = Object.values(GROUP_DIVISION).every(d => inside.includes(groupOf(d, year)))
  const at = new Date().toISOString()
  const before = (g as { moved?: unknown[] }).moved ?? []
  await sb.from('app_settings').upsert({ key: 'drive_year_archive', value: { ...g, box, moved: [...before, ...moved], ...(all ? { done: at } : {}) }, updated_at: at })
  if (all) {
    const { data: ceo } = await sb.from('profiles').select('id').eq('title', '대표').eq('active', true).limit(1).maybeSingle()
    if (ceo?.id) await sb.from('notifications').insert({ user_id: ceo.id, kind: '시스템', title: `${year}년 드라이브 자료를 ${archiveName(year)} 폴더로 모았습니다`, body: '폴더의 자리만 옮겼고 지운 것은 없습니다.', link: '/drive' })
  }
  return moved.length
}

async function importFolders(deadline: number): Promise<number> {
  const [{ data: rows, error: rowsBad }, { data: placeRow, error: placeBad }, { data: ignoreRow }, { data: rollRow, error: rollBad }] = await Promise.all([
    sb.from('projects').select('id,code,old_code,name,status,division,drive_url'),
    sb.from('app_settings').select('value').eq('key', 'drive_folder_place').maybeSingle(),
    sb.from('app_settings').select('value').eq('key', 'drive_folder_ignore').maybeSingle(),
    sb.from('app_settings').select('value').eq('key', 'drive_year_roll').maybeSingle(),
  ])
  if (rowsBad || placeBad || rollBad) return 0
  const projects = (rows ?? []) as { id: string; code: string | null; old_code?: string | null; name: string; status: string; division: string | null; drive_url: string | null }[]
  const byFolder = new Map<string, typeof projects>()
  for (const p of projects) {
    const id = p.drive_url ? idOf(p.drive_url) : null
    if (id && !/^[A-Z]{2}0000$/.test(p.code ?? '')) byFolder.set(id, [...(byFolder.get(id) ?? []), p])
  }
  const linked = new Set(projects.map(p => (p.drive_url ? idOf(p.drive_url) : null)).filter(Boolean) as string[])
  // 예전 번호의 폴더도 같은 프로젝트로 (새 프로젝트로 또 가져오지 않게)
  const byCode = new Map(projects.flatMap(p => [p.old_code, p.code].filter(Boolean).map(c => [c!, p] as const)))
  const ignored = new Set((ignoreRow?.value as { ids?: string[] } | null)?.ids ?? [])
  const seen: Record<string, Seen> = { ...((placeRow?.value as { folders?: Record<string, Seen> } | null)?.folders ?? {}) }
  let seenChanged = false
  const kst = new Date(Date.now() + 9 * 3600_000)
  const year = kst.getUTCFullYear()
  const made: { code: string; name: string; status: string }[] = []
  const fixed: string[] = []
  const moved: { code: string; name: string; status?: string; from?: string; was?: string; ask?: boolean }[] = []
  // 해마다 한 번: 지난해 묶음에 남은 끝나지 않은 프로젝트를 올해 묶음으로 (다 옮긴 해는 다시 보지 않음 — 사람이 되돌려 놓은 것을 또 옮기지 않게)
  const rolling = Number((rollRow?.value as { year?: number } | null)?.year ?? 0) < year
  let rollLeft = false
  let looked = 0
  let moves = 0
  const rolled: string[] = []
  const placed: { code: string; name: string; to: string }[] = []
  const folderKids = async (parent: string) =>
    (await drive<{ files?: Meta[] }>(`files?${new URLSearchParams({ q: `'${parent}' in parents and mimeType = '${FOLDER}' and trashed = false`, fields: 'files(id,name)', pageSize: '300' })}`)).files ?? []
  for (const y of groupYears(projects.map(p => p.code))) {
    for (const [group, division] of Object.entries(GROUP_DIVISION)) {
      if (Date.now() > deadline) break
      const root = await findGroup(division, y).catch(() => undefined)
      const counted = y <= year // 다음 해 묶음은 해마다 한 번 옮기는 일의 여섯 묶음에 세지 않음
      if (root === null && counted) looked++
      if (!root) continue
      const top = await folderKids(root.id).catch(() => null)
      if (!top) continue
      if (counted) looked++
      const cand: { f: Meta; status: string; place: string; at: string }[] = top.map(f => ({ f, status: '문의', place: '', at: root.id }))
      const held = top.map(h => ({ h, st: holdingStatus(h.name) })).filter(x => x.st)
      for (const { st, at, kids } of await Promise.all(held.map(async ({ h, st }) => ({ st: st!, at: h.id, kids: await folderKids(h.id).catch(() => { rollLeft = true; return [] as Meta[] }) }))))
        for (const f of kids) cand.push({ f, status: st, place: st, at })
      for (const { f, status, place, at } of cand) {
        if (Date.now() > deadline) { rollLeft = true; break }
        const mine = byFolder.get(f.id)
        if (mine) {
          const status = mine[0].status, company = divisionOf(mine[0]), prev = seen[f.id]
          const now: Seen = { n: f.name, s: place, t: status, d: company }
          // 한 폴더를 두 프로젝트가 같이 쓰면 상태와 회사가 같을 때만 옮김
          const one = mine.every(p => p.status === status && divisionOf(p) === company)
          const to = one ? movePlace(prev, now, status) : null
          const roll = rolling && y < year && one && rollsOver(status, to ?? place) && (!prev || prev.s === place)
          const other = one && moveCompany(prev, company, division)
          if (to !== null || roll || other) {
            if (moves >= 10) { rollLeft = true; continue }
            moves++
            try {
              // 회사를 바꾼 때만 그 회사 묶음으로 — 사람이 다른 묶음에 둔 폴더는 상태 · 해가 바뀌어도 그 묶음 안에서
              const dest = other ? company : division
              await moveFolder(f.id, at, await placeFolder(dest, roll ? year : y, to ?? place))
              seen[f.id] = { ...now, n: prev?.n ?? f.name, s: to ?? prev?.s ?? place } // 이름 · 자리도 함께 바뀌었으면 다음 회차에 따라감
              seenChanged = true
              if (roll) rolled.push(`${mine[0].code ?? ''} ${mine[0].name}`)
              placed.push({ code: mine[0].code ?? '', name: mine[0].name, to: `${groupOf(other ? company : division, roll ? year : y)}${(to ?? place) ? ` › ${to ?? place}` : ''}` })
            } catch (e) {
              rollLeft = true
              console.error('폴더 옮기기 실패', mine[0].code, (e as Error).message)
            }
            continue
          }
          const title = mine.length === 1 ? renumbered(f.name, mine[0].code, mine[0].old_code) : null
          if (title && moves < 10) {
            moves++
            try {
              await drive(`files/${encodeURIComponent(f.id)}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: title }) })
              now.n = title
              placed.push({ code: mine[0].code ?? '', name: mine[0].name, to: title })
            } catch (e) {
              console.error('폴더 번호 바꾸기 실패', mine[0].code, (e as Error).message)
            }
          }
          if (prev && prev.n === now.n && prev.s === now.s && prev.t === now.t && prev.d === now.d) continue
          let bad = false
          for (const p of mine) {
            const to = followFolder(prev, now, p)
            const patch = { ...(to.status ? { status: to.status } : {}), ...(to.name ? { name: to.name } : {}) }
            if (Object.keys(patch).length) {
              // 그 사이 사람이 바꾼 값은 덮지 않음
              const { error } = await sb.from('projects').update(patch).eq('id', p.id).eq('status', p.status).eq('name', p.name)
              if (error) { bad = true; continue }
            }
            if (to.status) now.t = to.status
            if (to.status || to.name || to.ask) moved.push({ code: p.code ?? '', name: to.name ?? p.name, ...(to.status ? { status: to.status, from: p.status } : {}), ...(to.name ? { was: p.name } : {}), ...(to.ask ? { ask: true, from: p.status } : {}) })
          }
          if (!bad) { seen[f.id] = now; seenChanged = true } // 실패한 것은 다음 회차에 다시
          continue
        }
        if (linked.has(f.id) || made.length >= 10) continue
        const pick = parseProjectFolder(f.name, division)
        if (!pick || !importable(pick.code, y, { year, month: kst.getUTCMonth() + 1 })) continue
        const same = byCode.get(pick.code)
        if (same) {
          if (!same.drive_url) {
            await sb.from('projects').update({ drive_url: folderUrl(f.id) }).eq('id', same.id).is('drive_url', null)
            linked.add(f.id)
            fixed.push(pick.code)
          }
          continue
        }
        if (ignored.has(f.id)) continue
        const { error } = await sb.from('projects').insert({
          code: pick.code, name: pick.name, division: pick.division, category: categoryOf(pick.name), status,
          drive_url: folderUrl(f.id), description: '드라이브 폴더에서 자동으로 가져옴',
        })
        if (error) continue
        linked.add(f.id)
        byCode.set(pick.code, { id: '', code: pick.code, name: pick.name, status, division: pick.division, drive_url: folderUrl(f.id) })
        made.push({ code: pick.code, name: pick.name, status })
      }
    }
  }
  if (seenChanged) {
    const at = new Date().toISOString()
    await sb.from('app_settings').upsert({ key: 'drive_folder_place', value: { folders: seen, at }, updated_at: at })
  }
  // 여섯 묶음(올해 · 지난해 × 셋)을 모두 끝까지 봤을 때만 올해 몫을 마친 것으로
  if (rolling && !rollLeft && looked === 6) {
    const at = new Date().toISOString()
    await sb.from('app_settings').upsert({ key: 'drive_year_roll', value: { year, at }, updated_at: at })
  }
  if (made.length || fixed.length || moved.length || placed.length) {
    const now = new Date().toISOString()
    const { data: prev } = await sb.from('app_settings').select('value').eq('key', 'drive_folder_import').maybeSingle()
    const log = [...made.map(m => ({ ...m, at: now })), ...fixed.map(code => ({ code, linked: true, at: now })), ...moved.map(m => ({ ...m, followed: true, at: now })), ...placed.map(m => ({ ...m, placed: true, at: now })), ...(((prev?.value as { items?: unknown[] } | null)?.items) ?? [])].slice(0, 50)
    await sb.from('app_settings').upsert({ key: 'drive_folder_import', value: { items: log, at: now }, updated_at: now })
  }
  if (made.length || moved.length || rolled.length) {
    const { data: ceo } = await sb.from('profiles').select('id').eq('title', '대표').eq('active', true).limit(1).maybeSingle()
    if (ceo?.id && made.length)
      await sb.from('notifications').insert({
        user_id: ceo.id, kind: '시스템', title: `드라이브에서 새 프로젝트 ${made.length}건을 가져왔습니다`,
        body: `${made.map(m => `${m.code} ${m.name} (${m.status})`).join('\n')}\n담당자를 정해 주세요.`, link: '/projects',
      })
    if (ceo?.id && rolled.length)
      await sb.from('notifications').insert({
        user_id: ceo.id, kind: '시스템', title: `끝나지 않은 프로젝트 ${rolled.length}건을 ${year}년 폴더로 옮겼습니다`, body: rolled.join('\n'), link: '/projects',
      })
    if (ceo?.id && moved.length)
      await sb.from('notifications').insert({
        user_id: ceo.id, kind: '시스템', title: `드라이브 폴더가 바뀐 프로젝트 ${moved.length}건을 맞췄습니다`,
        body: moved.map(m => `${m.code} ${m.name}: ${[m.status ? `${m.from} → ${m.status}` : '', m.was ? '이름 바꿈' : '', m.ask ? `'${m.from}' 폴더에서 나왔습니다. 상태를 정해 주세요` : ''].filter(Boolean).join(' · ')}`).join('\n'), link: '/projects',
      })
  }
  return made.length
}

// ---------------------------------------------------------------- 파일 목록 동기화 (읽기만)
interface DFile {
  id: string
  name: string
  mimeType?: string
  parents?: string[]
  trashed?: boolean
  webViewLink?: string
  iconLink?: string
  size?: string
  modifiedTime?: string
  createdTime?: string
  lastModifyingUser?: { displayName?: string }
}
const F_FIELDS = 'id,name,mimeType,parents,trashed,webViewLink,iconLink,size,modifiedTime,lastModifyingUser(displayName)'
interface Row { id: string; project_id: string; name: string; mime_type: string | null; parent_id: string | null; path: string | null; url: string | null; icon_url: string | null; size: number | null; modified_at: string | null; modified_by: string | null; synced_at: string; first_seen_at?: string }
const toRow = (f: DFile, project: string, path: string, now: string): Row => ({
  id: f.id,
  project_id: project,
  name: f.name,
  mime_type: f.mimeType ?? null,
  parent_id: f.parents?.[0] ?? null,
  path: path || null,
  url: f.webViewLink ?? null,
  icon_url: f.iconLink ?? null,
  size: f.size ? Number(f.size) : null,
  modified_at: f.modifiedTime ?? null,
  modified_by: f.lastModifyingUser?.displayName ?? null,
  synced_at: now,
})

async function upsertRows(rows: Row[]) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await sb.from('drive_index').upsert(rows.slice(i, i + 500))
    if (error) throw new Error(`목록 저장 실패: ${error.message}`)
  }
}

/** 프로젝트 폴더 전체 훑기: 하위 폴더까지 (깊이 · 개수 제한) → 없어진 파일은 목록에서 뺌 */
/** old = 처음 연결된 폴더: 그 안 기존 파일은 '새로 넣은 자료'가 아님 (수신방 정리 대상에서 뺌) */
/** base = 프로젝트 안의 하위 폴더 하나만 훑을 때 그 폴더의 경로 (이때는 없어진 파일을 빼지 않음) */
async function scanProject(projectId: string, folderId: string, now: string, old = false, deadline = Infinity, base?: string): Promise<number> {
  const list = (parents: string[], pageToken?: string) => {
    const qs = new URLSearchParams({ q: `(${parents.map(p => `'${p}' in parents`).join(' or ')}) and trashed = false`, fields: `nextPageToken,files(${F_FIELDS},createdTime)`, pageSize: '1000', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', ...(pageToken ? { pageToken } : {}) })
    return drive<{ nextPageToken?: string; files?: (DFile & { createdTime?: string })[] }>(`files?${qs}`)
  }
  const r = await walkFolders(folderId, FOLDER, list, { late: () => Date.now() > deadline })
  // 이미 목록에 있던 파일 — 처음 보는 것 가운데 오래전에 만든 파일은 '새로 넣은 자료'가 아님
  const had = new Set<string>()
  if (base !== undefined) {
    const ids = r.found.map(x => x.file.id)
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await sb.from('drive_index').select('id').in('id', ids.slice(i, i + 200))
      if (error) throw new Error(`목록 읽기 실패: ${error.message}`)
      for (const x of (data ?? []) as { id: string }[]) had.add(x.id)
    }
  }
  for (let from = 0; !old && base === undefined; from += 1000) {
    const { data, error } = await sb.from('drive_index').select('id').eq('project_id', projectId).order('id').range(from, from + 999)
    if (error) throw new Error(`목록 읽기 실패: ${error.message}`)
    for (const x of (data ?? []) as { id: string }[]) had.add(x.id)
    if ((data ?? []).length < 1000) break
  }
  const past: Row[] = []
  const rows: Row[] = []
  for (const { file, path } of r.found) {
    const row = toRow(file, projectId, [base, path].filter(Boolean).join('/'), now)
    if (old || (!had.has(file.id) && missedBefore(file.createdTime, now))) past.push({ ...row, first_seen_at: '2000-01-01T00:00:00Z' })
    else rows.push(row)
  }
  // 칸이 다른 줄을 한 번에 넣으면 빠진 칸이 빈 값이 되므로 따로 저장
  await upsertRows(past)
  await upsertRows(rows)
  // 전체 훑기에서 처음 본 새 파일도 차수 기록에 (바뀐 것 목록을 건너뛴 회차에 넣은 것) — 못 적은 것은 화면의 '지난 자료도 차수로 정리'에 남음
  if (!old) await registerDocs(rows.filter(r => !had.has(r.id)), deadline).catch(() => false)
  // 시간이 다 됨: 본 것만 저장하고 다음 회차에 이 폴더를 처음부터 다시 (없어진 파일 정리는 다 훑었을 때만)
  if (r.timedOut) return -1
  // 이번에 못 본 파일 = 지워졌거나 밖으로 옮겨짐 → 목록에서만 뺌 (드라이브는 건드리지 않음)
  if (r.complete && base === undefined) await sb.from('drive_index').delete().eq('project_id', projectId).lt('synced_at', now)
  return r.found.length
}

/**
 * 드라이브 폴더에 바로 넣은 우리 견적서 · 계약서 · 제안서 → 차수 기록(project_documents)에 한 줄 (2026-12-31 '올리면 차수까지')
 *  - 최근 하루에 처음 본 파일만 (예전 파일 · 인트라넷에서 올린 것은 first_seen_at 이 2000년 · 올린 것은 화면이 적음)
 *  - 같은 파일 · 같은 차수의 다른 형식은 DB 가 한 줄로 묶음 · 여기서 실패해도 목록 동기화는 그대로
 *  → 다 적었으면 true · 시간이 다 됐거나 잠깐 막힌 것이 있으면 false (부른 쪽이 이 쪽을 다음 회차에 다시 봄 · 다시 넣어도 한 줄)
 */
async function registerDocs(rows: Row[], deadline: number): Promise<boolean> {
  const found = rows.flatMap(f => {
    const v = autoVersionOf(f.path, f.name, f.mime_type)
    return v && f.url ? [{ f, v }] : []
  })
  if (!found.length) return true
  const { data, error: bad } = await sb.from('drive_index').select('id').in('id', found.map(x => x.f.id)).gte('first_seen_at', new Date(Date.now() - 86400_000).toISOString())
  if (bad) return false
  const fresh = new Set(((data ?? []) as { id: string }[]).map(x => x.id))
  if (!fresh.size) return true
  const codes = new Map((await projectsInfo()).map(p => [p.id, p]))
  let done = true
  for (const { f, v } of found) {
    if (!fresh.has(f.id) || isOtherProject(f.name, codes.get(f.project_id)?.code, codes.get(f.project_id)?.old_code)) continue
    if (Date.now() > deadline) return false
    const { error } = await sb.rpc('project_document_add', {
      p: { project_id: f.project_id, kind: v.kind, title: v.title, version: v.version, doc_date: docDay(f.path, f.name, f.modified_at), url: f.url, drive_id: f.id, file_name: f.name, source: '드라이브' },
    })
    // 값이 맞지 않아 거절된 것(22 · 23 · 지워진 프로젝트)은 다시 해도 같으니 넘어감 · 나머지(연결 끊김 등)는 다시
    if (error && !/^(22|23|P0002)/.test(error.code ?? '')) done = false
  }
  return done
}
/** 차수로 적다 막힌 쪽을 다시 보는 횟수 (5분마다 · 한 시간) — 계속 막혀도 목록 동기화가 멈추지 않게 */
const DOC_TRIES = 12

/** scan = 아직 다 훑지 못한 프로젝트 폴더 (하루 한 번 전체 훑기 · 새로 연결된 폴더) — 여러 회차에 나눠 이어서 훑음 (2026-12-17) */
/** sub = 프로젝트 폴더가 아니라 그 안으로 통째로 들어온 하위 폴더 하나 (2027-01-02) */
interface ScanItem { f: string; old?: boolean; sub?: boolean; tries?: number }
const SUB_MAX = 50
interface SyncState { token?: string; full_at?: string; folders?: string[]; scan?: ScanItem[]; /** 차수로 적지 못해 같은 쪽을 다시 본 횟수 */ doc_tries?: number }
async function readState(): Promise<SyncState> {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'gdrive_sync').maybeSingle()
  return (data?.value as SyncState | null) ?? {}
}
async function writeState(v: SyncState & { synced_at: string; files?: number; changed?: number; left?: number }) {
  await sb.from('app_settings').upsert({ key: 'gdrive_sync', value: v, updated_at: new Date().toISOString() })
}

/**
 * 프로젝트 폴더 안 파일 목록 → drive_index (드라이브는 읽기만)
 *  2026-12-17 고침: 5분 동기화가 앞 단계에 시간을 쓰고 이 단계에서 150초 제한에 끊기면 아무것도 저장되지 않아
 *  다음 회차가 같은 일을 처음부터 다시 하며 계속 끊겼음(15:29~ 매 회차 시간 초과) →
 *   ① deadline 까지만 일하고 ② 바뀐 것(changes)은 쪽마다 · 폴더 훑기는 폴더마다 진행을 저장하고
 *   ③ 하루 한 번 전체 훑기도 폴더 목록(scan)을 저장해 여러 회차에 나눠 이어서 훑음
 */
async function syncAll(force: boolean, deadline = Date.now() + 110_000): Promise<{ mode: 'full' | 'changes'; files: number; changed: number; left: number }> {
  const now = new Date().toISOString()
  const { data } = await sb.from('projects').select('id,drive_url').not('drive_url', 'is', null)
  const folders = new Map<string, string>() // 드라이브 폴더 id → 프로젝트 id
  for (const p of (data ?? []) as { id: string; drive_url: string }[]) {
    const id = idOf(p.drive_url)
    if (id) folders.set(id, p.id)
  }
  let state = await readState()
  let files = 0
  let changed = 0
  const save = async (patch: Partial<SyncState>) => {
    state = { ...state, ...patch }
    await writeState({ ...state, synced_at: now, files, changed, left: state.scan?.length ?? 0 })
  }
  const known = new Set(state.folders ?? [])
  const fullDue = force || !state.token || !state.full_at || Date.now() - new Date(state.full_at).getTime() > 24 * 3600_000
  let mode: 'full' | 'changes' = 'changes'
  if (fullDue) {
    // 시작 표시를 먼저 받아 두면 훑는 동안 바뀐 것도 다음 번에 잡힘 · 훑을 폴더 목록도 먼저 저장 (끊겨도 이어서)
    const start = await drive<{ startPageToken: string }>('changes/startPageToken?supportsAllDrives=true')
    await save({ token: start.startPageToken, full_at: now, folders: [...folders.keys()], scan: [...folders.keys()].map(f => ({ f, old: !known.has(f) })) })
    // 연결이 끊긴 프로젝트(폴더 주소가 바뀌거나 지워짐)의 예전 목록 정리
    const keep = [...folders.values()]
    if (keep.length) await sb.from('drive_index').delete().not('project_id', 'in', `(${keep.join(',')})`)
    mode = 'full'
  } else {
    // 새로 연결된 프로젝트 폴더는 전체 훑기 목록 맨 앞으로 (그 안의 기존 파일은 '새로 넣은 자료'가 아님)
    const fresh = [...folders.keys()].filter(f => !known.has(f))
    const queued = new Set((state.scan ?? []).map(x => x.f))
    if (fresh.length) await save({ folders: [...known, ...fresh].filter(f => folders.has(f)), scan: [...fresh.filter(f => !queued.has(f)).map(f => ({ f, old: true })), ...(state.scan ?? [])] })
  }

  // ① 바뀐 것만: 각 파일의 부모를 거슬러 올라가 어느 프로젝트 폴더 안인지 찾음 · 쪽(200개)마다 저장
  const where = new Map<string, { project: string; path: string } | null>()
  const fresh = new Map<string, DFile>() // 이 쪽에서 바뀐 폴더 — 목록에 적힌 예전 자리보다 먼저
  const resetWhere = () => {
    where.clear()
    for (const [f, p] of folders) where.set(f, { project: p, path: '' })
  }
  resetWhere()
  const locate = async (parent: string | undefined, depth = 0): Promise<{ project: string; path: string } | null> => {
    if (!parent || depth > SCAN_MAX_DEPTH) return null
    if (where.has(parent)) return where.get(parent)!
    const just = fresh.get(parent)
    if (just) {
      const up = await locate(just.parents?.[0], depth + 1)
      const v = up ? { project: up.project, path: up.path ? `${up.path}/${just.name}` : just.name } : null
      where.set(parent, v)
      return v
    }
    const hit = await sb.from('drive_index').select('project_id,path,name,mime_type').eq('id', parent).maybeSingle()
    if (hit.data && hit.data.mime_type === FOLDER) {
      const v = { project: hit.data.project_id as string, path: [hit.data.path, hit.data.name].filter(Boolean).join('/') }
      where.set(parent, v)
      return v
    }
    const m = await drive<DFile>(`files/${encodeURIComponent(parent)}?supportsAllDrives=true&fields=id,name,parents`).catch(() => null)
    const up = m ? await locate(m.parents?.[0], depth + 1) : null
    const v = up && m ? { project: up.project, path: up.path ? `${up.path}/${m.name}` : m.name } : null
    where.set(parent, v)
    return v
  }
  /** 이 쪽의 폴더 변경을 그 안의 줄에 · 시간이 다 됐으면 false */
  const moveUnder = async (changes: { fileId: string; removed?: boolean; file?: DFile }[]): Promise<boolean> => {
    const ids = [...new Set(changes.map(c => c.fileId))].filter(id => !folders.has(id))
    const was = new Map<string, FolderSpot>()
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await sb.from('drive_index').select('id,project_id,path,name').eq('mime_type', FOLDER).in('id', ids.slice(i, i + 200))
      if (error) throw new Error(`목록 읽기 실패: ${error.message}`)
      for (const x of (data ?? []) as (FolderSpot & { id: string })[]) was.set(x.id, x)
    }
    const under = async (p: { p_folder: string; p_project?: string; p_path?: string }) => {
      const { data: n, error } = await sb.rpc('drive_index_under', p)
      // 멈추지 않음: 여기서 던지면 5분마다 같은 쪽에서 계속 멈춤 — 안 고친 줄은 하루 한 번 훑기가 고침
      if (error) return console.error('폴더 안 목록 고치기 실패', p.p_folder, error.message)
      changed += Number(n ?? 0)
    }
    const { came, done } = await followMoves({
      ids, fresh, was, now, locate, late: () => Date.now() > deadline,
      move: async (f, at, path) => {
        await under({ p_folder: f.id, p_project: at.project, p_path: path })
        await upsertRows([toRow(f, at.project, at.path, now)]) // 안의 줄을 고친 뒤에 — 끊겨도 다음 회차가 다시 고침
        resetWhere()
      },
      drop: id => under({ p_folder: id }),
    })
    if (!done) return false
    const queued = new Set((state.scan ?? []).map(x => x.f))
    const add = came.filter(id => !queued.has(id)).slice(0, Math.max(0, SUB_MAX - (state.scan ?? []).filter(x => x.sub).length))
    if (add.length) await save({ scan: [...(state.scan ?? []), ...add.map(f => ({ f, sub: true }))] })
    return true
  }
  if (!fullDue) {
    let token = state.token!
    for (let guard = 0; guard < 30; guard++) {
      if (Date.now() > deadline) break
      const qs = new URLSearchParams({ pageToken: token, fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${F_FIELDS},createdTime))`, pageSize: '200', includeRemoved: 'true', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })
      const r = await drive<{ nextPageToken?: string; newStartPageToken?: string; changes?: { fileId: string; removed?: boolean; file?: DFile }[] }>(`changes?${qs}`)
      // 옮기거나 이름을 바꾸거나 뺀 폴더 먼저: 그 안의 줄도 함께 고침 (구글은 폴더 하나만 알려 줌) — 못 고치면 이 쪽을 다음 회차에 다시
      fresh.clear()
      for (const c of r.changes ?? []) if (!c.removed && c.file && !c.file.trashed && c.file.mimeType === FOLDER && !folders.has(c.fileId)) fresh.set(c.fileId, c.file)
      if (!(await moveUnder(r.changes ?? []))) break
      // 이 쪽 파일들의 부모 폴더를 먼저 8개씩 나란히 찾아 둠 (2026-12-17 · 한 파일씩 거슬러 올라가면 밀린 날 한 회차에 100개 남짓밖에 못 봄)
      const parents = [...new Set((r.changes ?? []).map(c => c.file?.parents?.[0]).filter((x): x is string => !!x && !where.has(x)))]
      for (let i = 0; i < parents.length && Date.now() < deadline; i += 8) await Promise.all(parents.slice(i, i + 8).map(id => locate(id).catch(() => null)))
      const rows: Row[] = []
      const gone: string[] = []
      let cut = false
      for (const c of r.changes ?? []) {
        if (Date.now() > deadline) {
          cut = true
          break
        }
        // 프로젝트 폴더 자체의 이름 · 자리는 importFolders 가 맡음
        if (!c.removed && c.file && !c.file.trashed && folders.has(c.fileId)) continue
        if (c.removed || !c.file || c.file.trashed) {
          gone.push(c.fileId)
          continue
        }
        const at = await locate(c.file.parents?.[0])
        if (at) {
          rows.push(toRow(c.file, at.project, at.path, now))
          // 폴더가 새로 들어왔으면 그 안 파일 위치도 바로 알 수 있게
          if (c.file.mimeType === FOLDER) where.set(c.file.id, { project: at.project, path: at.path ? `${at.path}/${c.file.name}` : c.file.name })
        } else gone.push(c.fileId) // 프로젝트 폴더 밖으로 옮겨짐
      }
      await upsertRows(rows)
      const noted = await registerDocs(rows, deadline).catch(() => false)
      for (let i = 0; i < gone.length; i += 200) await sb.from('drive_index').delete().in('id', gone.slice(i, i + 200))
      changed += rows.length + gone.length
      // 쪽을 다 본 때만 다음 쪽으로 (중간에 끊기면 이 쪽을 다음 회차에 다시 — 같은 줄을 다시 써도 결과는 같음)
      if (cut) break
      if (!noted && (state.doc_tries ?? 0) < DOC_TRIES) {
        await save({ doc_tries: (state.doc_tries ?? 0) + 1 })
        break
      }
      const next = r.newStartPageToken ?? r.nextPageToken
      if (next && next !== token) {
        token = next
        await save({ token, doc_tries: 0 })
      }
      if (r.newStartPageToken || !r.nextPageToken) break
    }
  }

  // ② 다 못 훑은 프로젝트 폴더 이어서 (폴더마다 저장 · 세 번 끊기면 다음 전체 훑기 때로 미룸)
  while ((state.scan?.length ?? 0) > 0 && Date.now() < deadline - 3_000) {
    const [head, ...rest] = state.scan!
    const spot = head.sub ? ((await sb.from('drive_index').select('project_id,path,name').eq('id', head.f).maybeSingle()).data as FolderSpot | null) : null
    const project = head.sub ? spot?.project_id : folders.get(head.f)
    // 파일이 너무 많은 폴더는 한 회차의 처리 한도(2초)를 넘겨 함수째 멈춤 → 바뀐 것(①)만 따라감. 처음 연결한 폴더는 한 번은 훑음
    const big = !!project && !head.old && !head.sub && tooBig((await sb.from('drive_index').select('id', { count: 'exact', head: true }).eq('project_id', project)).count)
    if (project && !big) {
      // 훑는 도중에 함수가 멈추면 아래 기록이 안 남으니 횟수를 먼저 적음 (안 적으면 같은 폴더에서 끝없이 멈춤 · 2027-01-02)
      if ((head.tries ?? 0) >= 3) { await save({ scan: rest }); continue }
      head.tries = (head.tries ?? 0) + 1
      await save({ scan: [head, ...rest] })
      const n = await scanProject(project, head.f, now, !!head.old, deadline, spot ? [spot.path, spot.name].filter(Boolean).join('/') : undefined).catch(() => -1)
      if (n < 0) {
        if (head.tries >= 3) await save({ scan: rest })
        break
      }
      files += n
    }
    await save({ scan: rest })
  }
  await save({})
  return { mode, files, changed, left: state.scan?.length ?? 0 }
}

// ---------------------------------------------------------------- 드라이브에 넣은 자료 → 수신방 (대표 지시 2026-11-01)
//  날짜별 폴더 (대표 지시 2026-11-01 "날짜별로 폴더를 만들어서 저장"): 수신방/<YYMMDD>/<연번 프로젝트>/<분류> · 못 찾으면 수신방/<YYMMDD>/미분류
//  ① 프로젝트 폴더에 새로 넣은 파일 → 수신방/<YYMMDD>/<연번 프로젝트>/<분류> 에 바로가기 (원본은 그대로)
//  ② 수신방 맨 위에 바로 넣은 파일 → 이름으로 프로젝트 · 거래처를 찾아 수신방/<YYMMDD>/<연번 프로젝트>/<분류> 로 옮김 (못 찾으면 미분류)
const SHORTCUT = 'application/vnd.google-apps.shortcut'
const clean = (s: string, n = 80) => s.replace(/[\\/:*?"<>|\r\n\t]+/g, '·').replace(/\s+/g, ' ').trim().slice(0, n) || '이름 없음'
const kindOf = (raw: string, mime: string | null): string => {
  const name = raw.normalize('NFC')
  if (/세금\s?계산서|tax\s?invoice/i.test(name)) return '세금계산서'
  if (/계약서|계약|약정|agreement|contract/i.test(name)) return '계약서'
  if (/견적|quotation|estimate|quote|실행\s?율|실행\s?내역/i.test(name)) return '견적서'
  if (/도면|평면|입면|단면|상세도|\.(dwg|dxf)$/i.test(name)) return '도면'
  if (/일정|스케줄|schedule|공정표/i.test(name)) return '일정표'
  if ((mime ?? '').startsWith('image/') || (mime ?? '').startsWith('video/')) return '사진'
  return '첨부'
}
const fcache = new Map<string, string>()
async function sub(name: string, parent: string): Promise<string> {
  const k = `${parent}/${name}`
  if (!fcache.has(k)) fcache.set(k, await ensure(name, parent))
  return fcache.get(k)!
}
async function inboxRoot(): Promise<string> {
  const { data } = await sb.from('app_settings').select('value').eq('key', 'mail_inbox_folder').maybeSingle()
  if (typeof data?.value === 'string' && data.value) return data.value
  const id = await ensure('수신방', 'root')
  await sb.from('app_settings').upsert({ key: 'mail_inbox_folder', value: id, updated_at: new Date().toISOString() })
  return id
}
interface PInfo { id: string; code: string | null; old_code?: string | null; name: string; client_id: string | null; client: string | null; drive_url: string | null }
let pinfo: PInfo[] | null = null
async function projectsInfo(): Promise<PInfo[]> {
  if (pinfo) return pinfo
  const { data } = await sb.from('projects').select('id,code,old_code,name,client_id,drive_url,clients(name)')
  pinfo = ((data ?? []) as unknown as (Omit<PInfo, 'client'> & { clients: { name: string } | null })[]).map(p => ({ ...p, client: p.clients?.name ?? null }))
  return pinfo
}
const projFolderName = (p: PInfo) => clean(p.code ? `${p.code} ${p.name}` : p.name, 70)
/** 파일 이름으로 프로젝트 찾기: 연번 → 프로젝트 이름 → 거래처 이름 (하나만 맞을 때) */
async function guessProject(raw: string): Promise<PInfo | null> {
  const ps = await projectsInfo()
  const name = raw.normalize('NFC')
  const norm = (s: string) => s.normalize('NFC').replace(/\s|_|-|·/g, '').toLowerCase()
  const n = norm(name)
  const code = name.match(/[A-Z]{2}\d{4}(-\d{1,3})?/)?.[0]
  if (code) {
    const hit = ps.filter(p => p.code === code || p.old_code === code)
    if (hit.length === 1) return hit[0]
  }
  const byName = ps.filter(p => norm(p.name).length >= 4 && n.includes(norm(p.name)))
  if (byName.length === 1) return byName[0]
  const words = ps.filter(p => p.name.normalize('NFC').split(/\s+/).some(w => w.length >= 3 && n.includes(norm(w))))
  if (words.length === 1) return words[0]
  const byClient = ps.filter(p => p.client && norm(p.client).length >= 2 && n.includes(norm(p.client.normalize('NFC').replace(/㈜|\(주\)|주식회사/g, ''))))
  return byClient.length === 1 ? byClient[0] : null
}
async function projectInbox(p: PInfo): Promise<string | null> {
  const root = p.drive_url ? idOf(p.drive_url) : null
  if (!root) return null
  const talk = await find('01.협의자료', root).catch(() => null)
  return talk ? sub('01.수신', talk.id).catch(() => null) : null
}
async function shortcutTo(target: string, name: string, parent: string) {
  await drive('files?fields=id&supportsAllDrives=true', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: SHORTCUT, parents: [parent], shortcutDetails: { targetId: target } }) })
}
const today6 = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(2, 10).replace(/-/g, '')

async function fileInbox(deadline: number): Promise<{ filed: number; sorted: number }> {
  const root = await inboxRoot()
  let filed = 0
  let sorted = 0
  // ② 수신방 맨 위에 넣은 파일 → 분리해서 옮김
  const top = await drive<{ files?: DFile[] }>(`files?${new URLSearchParams({ q: `'${root}' in parents and trashed = false and mimeType != '${FOLDER}' and mimeType != '${SHORTCUT}'`, fields: `files(${F_FIELDS})`, pageSize: '50' })}`).catch(() => ({ files: [] as DFile[] }))
  for (const f of top.files ?? []) {
    if (Date.now() > deadline) break
    const p = await guessProject(f.name)
    const kind = kindOf(f.name, f.mimeType ?? null)
    const dest = p ? await sub(kind, await sub(projFolderName(p), await sub(today6(), root))) : await sub('미분류', await sub(today6(), root))
    await drive(`files/${encodeURIComponent(f.id)}?addParents=${dest}&removeParents=${root}&supportsAllDrives=true&fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    if (p) {
      const inbox = await projectInbox(p)
      if (inbox) await shortcutTo(f.id, `${today6()}_${f.name}`, inbox).catch(() => undefined)
      await sb.from('mail_files').upsert(
        { source: 'drive', source_file_id: f.id, name: f.name, mime: f.mimeType ?? null, size: f.size ? Number(f.size) : null, kind, vendor: p.client ?? '거래처 미정', client_id: p.client_id, project_ids: [p.id], drive_file_id: f.id, drive_url: f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view`, folder_id: dest, sent_at: f.modifiedTime ?? new Date().toISOString() },
        { onConflict: 'source_file_id', ignoreDuplicates: true },
      )
    }
    sorted++
  }
  // ① 프로젝트 폴더에 새로 넣은 파일 → 수신방에 바로가기
  //    고르는 규칙은 DB 함수 하나 (2026-12-31): 최근 3일에 처음 본 문서 가운데 아직 정리하지 않은 것만 새것부터 ·
  //    01.수신 자리 · 참고 · 레퍼런스 폴더(2026-11-04 662개가 올라온 일) · 다른 프로젝트에서 복사한 사본(2026-11-01) · 사진 · 영상은 뺌
  //    (예전에는 11/1 부터 오래된 순 200개만 봐서, 빼는 파일로 200칸이 차자 새 파일이 하나도 정리되지 않았음)
  type Fresh = { id: string; project_id: string; name: string; mime_type: string | null; path: string | null; url: string | null; size: number | null; modified_at: string | null; first_seen_at: string }
  const { data: fresh, error: freshBad } = await sb.rpc('drive_inbox_next', { p_limit: 40 })
  if (freshBad) throw new Error(`수신방 목록 읽기 실패: ${freshBad.message}`)
  const ps = await projectsInfo()
  const rows = (fresh ?? []) as Fresh[]
  for (const f of rows) {
    if (Date.now() > deadline) break
    const p = ps.find(x => x.id === f.project_id)
    if (!p) continue
    const kind = kindOf(f.name, f.mime_type)
    const vendor = clean(p.client ?? '거래처 미정', 60)
    const day = new Date(Date.parse(f.first_seen_at) + 9 * 3600_000).toISOString().slice(2, 10).replace(/-/g, '')
    const dest = await sub(kind, await sub(projFolderName(p), await sub(day, root)))
    // 기록을 먼저 남기고(한 번만) 바로가기 → 같은 파일에 바로가기가 두 번 생기지 않게
    const { data: ins, error } = await sb.from('mail_files').upsert(
      { source: 'drive', source_file_id: f.id, name: f.name, mime: f.mime_type, size: f.size, kind, vendor, client_id: p.client_id, project_ids: [p.id], drive_file_id: f.id, drive_url: f.url ?? `https://drive.google.com/file/d/${f.id}/view`, folder_id: dest, sent_at: f.modified_at ?? new Date().toISOString() },
      { onConflict: 'source_file_id', ignoreDuplicates: true },
    ).select('id')
    if (error || !ins?.length) continue
    await shortcutTo(f.id, f.name, dest).catch(() => undefined)
    filed++
  }
  return { filed, sorted }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  // 5분 예약 실행 (DB cron → x-sync-key)
  const syncKey = req.headers.get('x-sync-key')
  if (syncKey) {
    const want = await secret('GDRIVE_SYNC_KEY')
    if (!want || syncKey !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
    try {
      // 한 회차는 95초 안에서 (2026-12-17 매 회차 시간 초과로 아무것도 저장되지 않던 것 고침) — 예약(pg_net)이 120초까지만
      // 기다리므로 그 안에 답함 · 못 한 일은 진행을 저장해 두었다가 다음 회차(5분 뒤)가 이어서 함
      const until = Date.now() + 95_000
      // 화면 밖에서 만든 새 프로젝트(AI 비서 등)도 폴더를 자동으로 (대표 지시 2026-11-16) — 폴더 주소가 아직 없는 새 프로젝트만, 한 번에 3개
      const made = await ensureNewProjects(Math.min(Date.now() + 20_000, until)).catch(() => 0)
      // 드라이브에만 있는 프로젝트 폴더 → 인트라넷 프로젝트로 (대표 지시 2026-11-25) · 목록 동기화 전에 넣어 같은 실행에서 파일 목록까지
      const imported = await importFolders(Math.min(Date.now() + 18_000, until)).catch(() => 0)
      const gathered = await gatherYear().catch(e => ({ error: e instanceof Error ? e.message : '지난 해 묶음 모으기 실패' }))
      // 목록 동기화(진행을 그때그때 저장) → 남은 시간에 수신방 정리 (이번에 찾은 새 파일까지)
      const r = await syncAll(false, until - 20_000)
      const inbox = await fileInbox(Math.min(Date.now() + 30_000, until)).catch(e => ({ error: e instanceof Error ? e.message : '수신방 정리 실패' }))
      return json({ ...r, inbox, made, imported, gathered })
    } catch (e) {
      if (e instanceof NotConnected) return json({ error: e.message, not_connected: true }, 409)
      return json({ error: e instanceof Error ? e.message : '동기화 실패' }, 500)
    }
  }
  const authorization = req.headers.get('Authorization') ?? ''
  if (!authorization.startsWith('Bearer ')) return json({ error: '로그인이 필요합니다.' }, 401)
  const caller = createClient(URL_, ANON, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } })
  const [{ data: member }, { data: admin }] = await Promise.all([caller.rpc('is_active_member'), caller.rpc('is_admin')])
  if (member !== true) return json({ error: '팀원만 쓸 수 있습니다.' }, 403)
  const body = (await req.json().catch(() => ({}))) as { action?: string; code?: string; project_id?: string; full?: boolean }

  try {
    if (body.action === 'status') {
      const [id, sec, refresh, acct, sync] = await Promise.all([
        clientId(),
        secret('GOOGLE_CLIENT_SECRET'),
        secret('GOOGLE_DRIVE_REFRESH_TOKEN'),
        sb.from('app_settings').select('value').eq('key', 'google_drive_account').maybeSingle(),
        sb.from('app_settings').select('value').eq('key', 'gdrive_sync').maybeSingle(),
      ])
      const st = (sync.data?.value ?? null) as { synced_at?: string; full_at?: string } | null
      return json({ clientId: !!id, secret: !!sec, connected: !!refresh, account: (acct.data?.value as { email?: string } | null)?.email ?? null, syncedAt: st?.synced_at ?? null, fullAt: st?.full_at ?? null })
    }
    if (body.action === 'connect') {
      if (admin !== true) return json({ error: '관리자만 연결할 수 있습니다.' }, 403)
      const [id, sec] = await Promise.all([clientId(), secret('GOOGLE_CLIENT_SECRET')])
      if (!id) return json({ error: "먼저 '구글 로그인 연결'에 OAuth 클라이언트 ID를 등록해 주세요." }, 400)
      if (!sec) return json({ error: 'Supabase › Vault 에 GOOGLE_CLIENT_SECRET (OAuth 클라이언트 보안 비밀번호)을 먼저 넣어 주세요.' }, 400)
      if (!body.code) return json({ error: '구글 로그인 코드가 없습니다.' }, 400)
      const r = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code: body.code, client_id: id, client_secret: sec, redirect_uri: 'postmessage', grant_type: 'authorization_code' }),
      })
      const tok = await r.json()
      if (!r.ok) return json({ error: `구글 연결 실패: ${tok.error_description ?? tok.error ?? r.status}` }, 400)
      if (!tok.refresh_token) return json({ error: '구글이 갱신 토큰을 주지 않았습니다. 구글 계정 › 보안 › 서드파티 앱 접근에서 이 앱을 지운 뒤 다시 연결해 주세요.' }, 400)
      const { error } = await sb.rpc('gdrive_secret_set', { p_name: 'GOOGLE_DRIVE_REFRESH_TOKEN', p_value: tok.refresh_token })
      if (error) return json({ error: `저장 실패: ${error.message}` }, 500)
      cached = { token: tok.access_token, exp: Date.now() + (tok.expires_in ?? 3600) * 1000 }
      const about = await drive<{ user?: { emailAddress?: string } }>('about?fields=user(emailAddress)').catch(() => null)
      const email = about?.user?.emailAddress ?? null
      await sb.from('app_settings').upsert({ key: 'google_drive_account', value: { email, connected_at: new Date().toISOString() }, updated_at: new Date().toISOString() })
      return json({ ok: true, account: email })
    }
    if (body.action === 'personal_connect') {
      // 대표 개인 구글 계정 (2026-12-20) — 회사 연결과 따로 · 열쇠는 금고 'PA_<id>' · 비서가 주인과의 1:1 에서만 읽음
      if (admin !== true) return json({ error: '관리자만 개인 계정을 넣을 수 있습니다.' }, 403)
      const [id, sec] = await Promise.all([clientId(), secret('GOOGLE_CLIENT_SECRET')])
      if (!id || !sec) return json({ error: '회사 구글 로그인 연결 설정이 먼저 필요합니다.' }, 400)
      if (!body.code) return json({ error: '구글 로그인 코드가 없습니다.' }, 400)
      const { data: who } = await caller.auth.getUser()
      if (!who?.user?.id) return json({ error: '로그인이 필요합니다.' }, 401)
      const r = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ code: body.code, client_id: id, client_secret: sec, redirect_uri: 'postmessage', grant_type: 'authorization_code' }),
      })
      const tok = await r.json()
      if (!r.ok) return json({ error: `구글 연결 실패: ${tok.error_description ?? tok.error ?? r.status}` }, 400)
      if (!tok.refresh_token) return json({ error: '구글이 갱신 토큰을 주지 않았습니다. 그 계정의 구글 계정 › 보안 › 타사 앱에서 이 앱을 지운 뒤 다시 넣어 주세요.' }, 400)
      const ui = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tok.access_token}` } }).then(x => x.ok ? x.json() : null).catch(() => null) as { email?: string } | null
      const email = ui?.email ?? null
      if (!email) return json({ error: '구글 계정 메일 주소를 읽지 못했습니다. 다시 시도해 주세요.' }, 400)
      const { data: paId, error } = await sb.rpc('personal_account_save', { p_owner: who.user.id, p_provider: 'google', p_email: email, p_label: null, p_secret: tok.refresh_token, p_scopes: String(tok.scope ?? '') })
      if (error) return json({ error: `저장 실패: ${error.message}` }, 500)
      return json({ ok: true, id: paId, account: email })
    }
    if (body.action === 'ensure') {
      if (!body.project_id) return json({ error: 'project_id 가 없습니다.' }, 400)
      const { data: p } = await sb.from('projects').select(PROJ_COLS).eq('id', body.project_id).maybeSingle()
      if (!p) return json({ error: '프로젝트를 찾지 못했습니다.' }, 404)
      return json(await syncAndSave(p as Proj))
    }
    if (body.action === 'token') {
      const t = await browserToken()
      return json({ token: t.token, expires_at: t.exp })
    }
    if (body.action === 'sync') {
      if (admin !== true) return json({ error: '관리자만 할 수 있습니다.' }, 403)
      // 수신방 정리를 먼저 (짧게) → 그다음 목록 동기화 (오래 걸릴 수 있음)
      const inbox = await fileInbox(Date.now() + 25_000).catch(e => ({ error: e instanceof Error ? e.message : '수신방 정리 실패' }))
      const r = await syncAll(body.full === true, Date.now() + 85_000)
      return json({ ...r, inbox })
    }
    if (body.action === 'ensure_all') {
      if (admin !== true) return json({ error: '관리자만 할 수 있습니다.' }, 403)
      const { data } = await sb.from('projects').select(PROJ_COLS).order('code')
      const out = { made: 0, fixed: 0, fail: [] as string[] }
      for (const p of (data ?? []) as Proj[]) {
        try {
          const r = await syncAndSave(p)
          if (r.action === 'created' || r.action === 'linked') out.made++
          else if (r.action !== 'ok') out.fixed++
        } catch (e) {
          out.fail.push(`${p.code ?? ''} ${p.name}: ${e instanceof Error ? e.message : '오류'}`)
        }
      }
      return json(out)
    }
    return json({ error: '알 수 없는 작업입니다.' }, 400)
  } catch (e) {
    if (e instanceof NotConnected) return json({ error: e.message, not_connected: true }, 409)
    return json({ error: e instanceof Error ? e.message : '드라이브 작업 실패' }, 500)
  }
})
