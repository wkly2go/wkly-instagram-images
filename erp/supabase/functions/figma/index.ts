// 피그잼 · 피그마 연결 서버 함수 (2026-11-20 · DB 20261120180000_project_figma)
//  - 팀원(로그인 · 활성)만: status · link(프로젝트에 보드 연결) · refresh(다시 읽기) · export(프레임을 골라 PDF 한 부)
//    · images(프레임을 PNG 로 · 화이트보드에 불러오기 · 2026-11-27 대표 '화이트보드에 피그마 불러오기')
//    · content(프레임 안 글 · 도형 · 선 · 사진을 수정 가능한 요소로 · 2026-11-27 대표 '모든 컨텐츠를 불러와서 수정할 수 있게')
//    · outline(피그마 주소만으로 프레임 목록 · 2026-11-27 대표 '피그마 링크에 있는 자료를 모두 불러오고') — content 도 주소(url)로 받음 · 프로젝트 연결 없이
//  - 예약(x-sync-key = 금고 GDRIVE_SYNC_KEY): tick — 30분마다 바뀐 보드만 다시 읽음
//    · board_import(같은 열쇠 · 2026-11-30 대표 '이 피그마를 우리 화이트보드에 넣어줘'): 피그마 프레임을 서버가 바로 화이트보드에 넣음
//      (글 · 도형은 고칠 수 있는 요소 · 사진은 보관함 project-boards · 한 번에 8개 · 100초 · 이미 넣은 프레임은 건너뜀)
//  - 피그마는 읽기만 (금고 FIGMA_TOKEN · 개인 접근 토큰 · 읽기 권한). 보드 내용은 바꾸지 않음
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.117.3'
import { PDFDocument } from 'npm:pdf-lib@1.17.1'
import { cleanNodeIds, expandSections, flattenFrame, framesOf, parseFigmaUrl, refusalMessage, textOf, type FlatEl, type FNode } from './parse.ts'
import { fileId, filePath, flatToBoard, elId, type BoardEl, type BoardFile } from './toBoard.ts'

const URL_ = Deno.env.get('SUPABASE_URL')!
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const sb = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } })
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
class Fail extends Error { constructor(msg: string, public status = 400) { super(msg) } }

async function token(): Promise<string> {
  const { data } = await sb.rpc('figma_secret_get')
  if (typeof data !== 'string' || !data) throw new Fail('피그마 읽기 열쇠가 아직 없습니다. 관리자가 관리 › 외부 연결 · 피그마 열쇠에서 넣어 주세요.', 409)
  return data
}
async function figma<T>(tk: string, path: string): Promise<T> {
  const r = await fetch(`https://api.figma.com/v1/${path}`, { headers: { 'X-Figma-Token': tk } })
  if (r.status === 403) throw new Fail(refusalMessage(await r.text().catch(() => '')), 403)
  if (r.status === 404) throw new Fail('피그마 파일을 찾을 수 없습니다. 주소를 확인해 주세요.', 404)
  if (r.status === 429) throw new Fail('피그마 요청이 많아 잠시 막혔습니다. 몇 분 뒤 다시 해 주세요.', 429)
  if (!r.ok) throw new Fail(`피그마 응답 오류 (${r.status})`, 502)
  return await r.json() as T
}

type Row = { id: string; project_id: string; file_key: string; kind: string; last_modified: string | null; thumb_path: string | null }

/** 파일을 읽어 제목 · 프레임 · 글 · 미리보기 그림을 저장 (바뀐 것이 없으면 확인 시각만) */
async function readFile(tk: string, row: Row, force: boolean) {
  const meta = await figma<{ file?: { name?: string; last_touched_at?: string; thumbnail_url?: string } }>(tk, `files/${row.file_key}/meta`).catch(() => null)
  const touched = meta?.file?.last_touched_at ?? null
  if (!force && touched && row.last_modified && Date.parse(touched) <= Date.parse(row.last_modified)) {
    await sb.from('project_figma').update({ checked_at: new Date().toISOString(), sync_error: null }).eq('id', row.id)
    return { changed: false }
  }
  // 큰 파일을 통째로 받으면 서버 메모리가 넘침(2026-11-27 포켓몬 보드 · Memory limit exceeded)
  // → 구조는 얕게(depth) 받아 먼저 저장하고, 글은 프레임 몇 개씩 얕게 나눠 받는다
  const depth = row.kind === 'slides' ? 4 : 2
  const file = await figma<{ name?: string; lastModified?: string; thumbnailUrl?: string; document?: unknown }>(tk, `files/${row.file_key}?geometry=omit&depth=${depth}`)
  let thumb = row.thumb_path
  const tu = file.thumbnailUrl ?? meta?.file?.thumbnail_url
  if (tu) {
    const r = await fetch(tu).catch(() => null)
    if (r?.ok) {
      const path = `${row.id}/thumb.png`
      const up = await sb.storage.from('figma-files').upload(path, new Uint8Array(await r.arrayBuffer()), { contentType: r.headers.get('content-type')?.split(';')[0] || 'image/png', upsert: true })
      if (!up.error) thumb = path
    }
  }
  const top = framesOf(file.document as Parameters<typeof framesOf>[0])
  const frames = expandSections(top, await sectionKids(tk, row.file_key, top.filter(f => f.type === 'SECTION').map(f => f.id)))
  // 둘 중 늦은 시각을 적음 — 피그마의 '마지막으로 만진 시각'(meta)이 파일의 lastModified 보다 늦은 파일은
  // 예약(30분)마다 '바뀜'으로 보여 매번 통째로 다시 읽고 있었음 (2026-12-19 점검)
  const lastModified = [file.lastModified, touched].filter((v): v is string => !!v).sort((x, y) => Date.parse(x) - Date.parse(y)).pop() ?? null
  await sb.from('project_figma').update({
    title: (file.name ?? '').slice(0, 200), frames, thumb_path: thumb, checked_at: new Date().toISOString(), sync_error: null,
  }).eq('id', row.id)
  const content = await textByFrames(tk, row.file_key, top.map(f => f.id))
  // 글까지 다 읽은 뒤에 last_modified 를 적음 → 중간에 멈추면 다음 예약이 다시 읽음
  await sb.from('project_figma').update({ content: content || null, last_modified: lastModified }).eq('id', row.id)
  return { changed: true }
}

/** 섹션 노드를 한 층만 받음 (섹션 안 슬라이드 · 프레임 목록용 · 10개씩) */
async function sectionKids(tk: string, key: string, ids: string[]) {
  const out: Record<string, Parameters<typeof expandSections>[1][string]> = {}
  for (let i = 0; i < Math.min(ids.length, 60); i += 10) {
    const part = ids.slice(i, i + 10)
    const r = await figma<{ nodes?: Record<string, { document?: unknown } | null> }>(tk, `files/${key}/nodes?ids=${encodeURIComponent(part.join(','))}&geometry=omit&depth=1`).catch(() => null)
    for (const id of part) out[id] = r?.nodes?.[id]?.document as Parameters<typeof expandSections>[1][string]
  }
  return out
}

/** 프레임 글을 몇 개씩 얕게 받아 모음 (최대 50,000자 · 25초 안) */
async function textByFrames(tk: string, key: string, ids: string[]) {
  const parts: string[] = []
  let len = 0
  const until = Date.now() + 25_000
  for (let i = 0; i < ids.length && len < 50000 && Date.now() < until; i += 4) {
    const part = ids.slice(i, i + 4)
    const r = await figma<{ nodes?: Record<string, { document?: unknown } | null> }>(tk, `files/${key}/nodes?ids=${encodeURIComponent(part.join(','))}&geometry=omit&depth=4`).catch(() => null)
    for (const id of part) {
      const t = textOf(r?.nodes?.[id]?.document as Parameters<typeof textOf>[0], 50000 - len)
      if (t) { parts.push(t); len += t.length + 1 }
    }
  }
  return parts.join('\n').slice(0, 50000)
}

/** 프레임을 고른 순서대로 PDF 한 부 */
async function exportPdf(tk: string, row: Row, ids: string[], title: string, who: string) {
  if (!ids.length) throw new Fail('PDF 에 넣을 프레임을 골라 주세요.')
  const out = await PDFDocument.create()
  // 한 번에 10개씩 그림 주소 받기
  for (let i = 0; i < ids.length; i += 10) {
    const part = ids.slice(i, i + 10)
    const r = await figma<{ err?: string | null; images?: Record<string, string | null> }>(tk, `images/${row.file_key}?ids=${encodeURIComponent(part.join(','))}&format=pdf`)
    if (r.err) throw new Fail(`피그마가 PDF 를 만들지 못했습니다: ${r.err}`, 502)
    for (const id of part) {
      const u = r.images?.[id]
      if (!u) throw new Fail('일부 프레임을 PDF 로 만들지 못했습니다. 프레임이 지워졌는지 확인해 주세요.', 502)
      const bytes = new Uint8Array(await (await fetch(u)).arrayBuffer())
      const src = await PDFDocument.load(bytes)
      for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p)
    }
  }
  out.setTitle(title)
  out.setProducer('WKLY 인트라넷')
  const pdf = await out.save()
  const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, '')
  const path = `${row.id}/exports/${stamp}-${crypto.randomUUID().slice(0, 6)}.pdf`
  const up = await sb.storage.from('figma-files').upload(path, pdf, { contentType: 'application/pdf' })
  if (up.error) throw new Fail(`PDF 를 보관하지 못했습니다: ${up.error.message}`, 500)
  const ins = await sb.from('figma_exports').insert({ figma_id: row.id, project_id: row.project_id, title, node_ids: ids, pages: out.getPageCount(), path, created_by: who }).select('id').single()
  if (ins.error) throw new Fail(ins.error.message, 500)
  const signed = await sb.storage.from('figma-files').createSignedUrl(path, 600, { download: `${title}.pdf` })
  return { id: ins.data.id, path, pages: out.getPageCount(), url: signed.data?.signedUrl ?? null }
}

/** 프레임을 PNG 로 받아 화면에 넘김 (화이트보드에 붙이기용 · 한 번에 6개 · 긴 변 2,400px 안) */
async function frameImages(tk: string, row: Row, ids: string[]) {
  if (!ids.length) throw new Fail('불러올 프레임을 골라 주세요.')
  const pick = ids.slice(0, 6)
  const { data: rec } = await sb.from('project_figma').select('frames').eq('id', row.id).maybeSingle()
  const frames = ((rec?.frames ?? []) as { id: string; name: string; w: number; h: number }[])
  const out: { id: string; name: string; w: number; h: number; mime: string; data: string }[] = []
  for (const id of pick) {
    const f = frames.find(x => x.id === id)
    const long = Math.max(f?.w ?? 0, f?.h ?? 0)
    const scale = long > 0 ? Math.max(0.1, Math.min(2, 2400 / long)) : 1
    const r = await figma<{ err?: string | null; images?: Record<string, string | null> }>(tk, `images/${row.file_key}?ids=${encodeURIComponent(id)}&format=png&scale=${scale.toFixed(2)}`)
    const u = r.images?.[id]
    if (r.err || !u) throw new Fail('피그마가 그림을 만들지 못했습니다. 프레임이 지워졌는지 확인해 주세요.', 502)
    const bytes = new Uint8Array(await (await fetch(u)).arrayBuffer())
    if (bytes.length > 8 * 1024 * 1024) throw new Fail(`'${f?.name ?? id}' 그림이 너무 큽니다 (8MB 넘음).`, 413)
    let bin = ''
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    out.push({ id, name: f?.name ?? id, w: Math.round((f?.w ?? 0) * scale), h: Math.round((f?.h ?? 0) * scale), mime: 'image/png', data: btoa(bin) })
  }
  return out
}

/** 프레임 안 모든 요소를 화이트보드용으로 (한 번에 3개 · 요소 2,500개 · 그림 60장 · 그림 합계 14MB) */
async function frameContent(tk: string, row: Row, ids: string[]) {
  if (!ids.length) throw new Fail('불러올 프레임을 골라 주세요.')
  const pick = ids.slice(0, 3)
  const frames: { id: string; els: FlatEl[]; truncated: boolean }[] = []
  let budget = 2500
  for (const id of pick) {
    // 프레임 하나씩 받아 바로 평평하게 만들고 원본은 버림 (메모리)
    const r = await fetch(`https://api.figma.com/v1/files/${row.file_key}/nodes?ids=${encodeURIComponent(id)}&geometry=omit`, { headers: { 'X-Figma-Token': tk } })
    if (r.status === 403) throw new Fail(refusalMessage(await r.text().catch(() => '')), 403)
    if (r.status === 429) throw new Fail('피그마 요청이 많아 잠시 막혔습니다. 몇 분 뒤 다시 해 주세요.', 429)
    if (!r.ok) throw new Fail(`피그마 응답 오류 (${r.status})`, 502)
    const len = Number(r.headers.get('content-length') ?? 0)
    if (len > 40 * 1024 * 1024) throw new Fail('이 프레임은 너무 커서 요소로 불러올 수 없습니다. ‘그림 한 장으로’를 써 주세요.', 413)
    let doc: FNode | undefined
    { const j = await r.json() as { nodes?: Record<string, { document?: FNode } | null> }; doc = j.nodes?.[id]?.document }
    if (!doc) continue
    const f = flattenFrame(doc, budget)
    doc = undefined
    budget -= f.els.length
    frames.push({ id, ...f })
    if (budget <= 0) break
  }
  // 그림으로 바꿀 것(아이콘 · 로고 · 사진 칠) — 피그마 images API 로 PNG
  const rasters = frames.flatMap(f => f.els.filter(e => e.kind === 'raster'))
  const images: Record<string, { mime: string; data: string }> = {}
  let total = 0, skipped = 0
  const want = rasters.slice(0, 60)
  skipped += rasters.length - want.length
  // 사진은 JPG(작게) · 아이콘 · 로고는 PNG(투명 배경)
  const groups = [{ fmt: 'jpg', mime: 'image/jpeg', list: want.filter(e => e.photo) }, { fmt: 'png', mime: 'image/png', list: want.filter(e => !e.photo) }]
  for (const g of groups) for (let i = 0; i < g.list.length; i += 20) {
    const part = g.list.slice(i, i + 20)
    const ok = await figma<{ err?: string | null; images?: Record<string, string | null> }>(tk, `images/${row.file_key}?ids=${encodeURIComponent(part.map(p => p.id).join(','))}&format=${g.fmt}&scale=1`).catch(() => null)
    for (const p of part) {
      const u = ok?.images?.[p.id]
      if (!u || total > 14 * 1024 * 1024) { skipped++; continue }
      const res = await fetch(u).catch(() => null)
      if (!res?.ok) { skipped++; continue }
      const bytes = new Uint8Array(await res.arrayBuffer())
      if (bytes.length > 4 * 1024 * 1024) { skipped++; continue }
      total += bytes.length
      let bin = ''
      for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode(...bytes.subarray(k, k + 0x8000))
      images[p.id] = { mime: g.mime, data: btoa(bin) }
    }
  }
  return { frames, images, skipped }
}

/** 피그마 프레임을 서버가 바로 화이트보드에 넣음 (예약 열쇠로만). 좌표 = 피그마 절대 좌표 − (ox, oy) */
async function boardImport(tk: string, body: Record<string, unknown>) {
  const board = String(body.board_id ?? '')
  const stamp = String(body.stamp ?? '').replace(/[^0-9a-z]/gi, '').slice(0, 12)
  const key = typeof body.url === 'string' ? parseFigmaUrl(body.url)?.key : typeof body.file_key === 'string' && /^[0-9a-zA-Z]{22,128}$/.test(body.file_key) ? body.file_key : null
  // loose = 슬라이드 밖에 낱개로 놓인 사진 · 글 · 선 (프레임으로 감싸지 않고 그 요소 자체를 넣음)
  const loose = body.loose === true
  const ids = cleanNodeIds(body.node_ids).slice(0, loose ? 24 : 8)
  if (!/^[0-9a-f-]{36}$/.test(board) || !stamp || !key || !ids.length) throw new Fail('board_id · stamp · url(또는 file_key) · node_ids 가 필요합니다.')
  const ox = Number(body.ox) || 0, oy = Number(body.oy) || 0
  const read = async () => {
    const r = await sb.from('project_boards').select('version,scene').eq('id', board).maybeSingle()
    if (!r.data) throw new Fail('보드를 찾을 수 없습니다.', 404)
    const sc = (r.data.scene ?? {}) as { elements?: BoardEl[]; files?: Record<string, BoardFile>; background?: string }
    return { version: r.data.version as number, elements: Array.isArray(sc.elements) ? sc.elements : [], files: sc.files ?? {}, background: sc.background }
  }
  const have = new Set((await read()).elements.filter(e => !e.isDeleted).map(e => e.id))
  const deadline = Date.now() + 100_000
  const now = Date.now()
  const add: BoardEl[] = [], files: Record<string, BoardFile> = {}
  const done: string[] = [], already: string[] = [], failed: string[] = []
  let missing = 0, truncated = 0
  for (const id of ids) {
    if (!loose && have.has(elId(stamp, id))) { already.push(id); continue }
    if (Date.now() > deadline) break
    const r = await fetch(`https://api.figma.com/v1/files/${key}/nodes?ids=${encodeURIComponent(id)}&geometry=omit`, { headers: { 'X-Figma-Token': tk } })
    if (r.status === 429) throw new Fail('피그마 요청이 많아 잠시 막혔습니다. 몇 분 뒤 다시 해 주세요.', 429)
    if (!r.ok) { failed.push(id); continue }
    let doc: FNode | undefined
    { const j = await r.json() as { nodes?: Record<string, { document?: FNode } | null> }; doc = j.nodes?.[id]?.document }
    if (!doc) { failed.push(id); continue }
    const flat = loose
      ? (f => ({ truncated: f.truncated, els: f.els.filter(e => e.kind !== 'frame').map(e => ({ ...e, frame: undefined })) }))(flattenFrame({ id: `${id}:wrap`, type: 'FRAME', fills: [], absoluteBoundingBox: doc.absoluteBoundingBox, children: [doc] } as FNode, 2500))
      : flattenFrame(doc, 2500)
    doc = undefined
    if (flat.truncated) truncated++
    // 그림(사진 칠은 JPG · 아이콘 · 로고는 PNG)은 받는 대로 보관함에 올리고 버림
    const got = new Set<string>()
    const rasters = flat.els.filter(e => e.kind === 'raster').slice(0, 60)
    for (const g of [{ fmt: 'jpg', mime: 'image/jpeg', list: rasters.filter(e => e.photo) }, { fmt: 'png', mime: 'image/png', list: rasters.filter(e => !e.photo) }]) {
      // 아주 큰 그림(긴 변 4,000px 넘음)은 한 장씩 줄여서 받음 — 원래 크기로는 파일이 너무 커서 못 받음
      const big = (e: FlatEl) => Math.max(e.w, e.h) > 4000
      const parts: { list: FlatEl[]; scale: number }[] = []
      const small = g.list.filter(e => !big(e))
      for (let i = 0; i < small.length; i += 20) parts.push({ list: small.slice(i, i + 20), scale: 1 })
      for (const e of g.list.filter(big)) parts.push({ list: [e], scale: Math.round((4000 / Math.max(e.w, e.h)) * 100) / 100 })
      for (const { list: part, scale } of parts) {
        const ok = await figma<{ images?: Record<string, string | null> }>(tk, `images/${key}?ids=${encodeURIComponent(part.map(p => p.id).join(','))}&format=${g.fmt}&scale=${scale}`).catch(() => null)
        for (const p of part) {
          const u = ok?.images?.[p.id]
          const res = u ? await fetch(u).catch(() => null) : null
          if (!res?.ok) continue
          const bytes = new Uint8Array(await res.arrayBuffer())
          if (bytes.length > 8 * 1024 * 1024) continue
          const fid = fileId(stamp, p.id), path = filePath(board, fid, g.mime)
          const up = await sb.storage.from('project-boards').upload(path, bytes, { contentType: g.mime, upsert: true })
          if (up.error) continue
          got.add(p.id)
          files[fid] = { id: fid, mimeType: g.mime, path, created: now + Object.keys(files).length }
        }
      }
    }
    const made = flatToBoard(flat.els, { ox, oy, stamp, now, has: x => got.has(x) })
    missing += made.missing
    add.push(...made.elements)
    done.push(id)
  }
  let version = 0
  if (add.length) {
    let saved = false
    for (let t = 0; t < 4 && !saved; t++) {
      const cur = await read()
      const keep = new Set(cur.elements.map(e => e.id))
      const scene = { elements: [...cur.elements, ...add.filter(e => !keep.has(e.id))], files: { ...cur.files, ...files }, ...(cur.background ? { background: cur.background } : {}) }
      const up = await sb.from('project_boards').update({ scene, version: cur.version + 1, updated_by: null, guest_editor: '피그마 가져오기', updated_at: new Date().toISOString() }).eq('id', board).eq('version', cur.version).select('version')
      if (up.error) throw new Fail(`보드를 저장하지 못했습니다: ${up.error.message}`, 500)
      if (up.data?.length) { saved = true; version = up.data[0].version as number }
    }
    if (!saved) throw new Fail('다른 사람이 계속 고치는 중이라 저장하지 못했습니다. 다시 해 주세요.', 409)
  }
  const left = ids.filter(id => !done.includes(id) && !already.includes(id) && !failed.includes(id))
  return { done, already, failed, left, added: add.length, images: Object.keys(files).length, missing, truncated, version }
}

async function member(authorization: string | null): Promise<{ id: string; admin: boolean }> {
  if (!authorization) throw new Fail('로그인이 필요합니다.', 401)
  const c: SupabaseClient = createClient(URL_, ANON, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } })
  const { data: { user } } = await c.auth.getUser()
  if (!user) throw new Fail('로그인이 필요합니다.', 401)
  const p = await sb.from('profiles').select('active,role,is_agent').eq('id', user.id).single()
  if (!p.data?.active || p.data.is_agent) throw new Fail('활성 팀원만 쓸 수 있습니다.', 403)
  return { id: user.id, admin: p.data.role === 'admin' }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const body = await req.json().catch(() => ({})) as Record<string, unknown>
    const action = String(body.action ?? '')
    // 예약: 바뀐 보드만 (한 번에 20개 · 50초 안)
    if (action === 'tick') {
      const { data: want } = await sb.rpc('gdrive_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      const tk = await token()
      const { data: rows } = await sb.from('project_figma').select('id,project_id,file_key,kind,last_modified,thumb_path').order('checked_at', { ascending: true, nullsFirst: true }).limit(20)
      const deadline = Date.now() + 50_000
      let changed = 0, failed = 0
      for (const r of (rows ?? []) as Row[]) {
        if (Date.now() > deadline) break
        try { if ((await readFile(tk, r, false)).changed) changed++ } catch (e) {
          failed++
          await sb.from('project_figma').update({ checked_at: new Date().toISOString(), sync_error: e instanceof Error ? e.message.slice(0, 300) : '읽기 실패' }).eq('id', r.id)
          if (e instanceof Fail && e.status === 429) break
        }
      }
      return json({ ok: true, changed, failed })
    }
    if (action === 'board_import') {
      const { data: want } = await sb.rpc('gdrive_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      return json({ ok: true, ...(await boardImport(await token(), body)) })
    }
    const me = await member(req.headers.get('authorization'))
    if (action === 'status') {
      const { data } = await sb.rpc('figma_secret_get')
      return json({ token: typeof data === 'string' && !!data })
    }
    if (action === 'link') {
      const parsed = parseFigmaUrl(String(body.url ?? ''))
      if (!parsed) throw new Fail('피그마 · 피그잼 주소가 아닙니다. 보드에서 ‘링크 복사’한 주소를 넣어 주세요.')
      const projectId = String(body.project_id ?? '')
      const tk = await token()
      const ins = await sb.from('project_figma').upsert({ project_id: projectId, file_key: parsed.key, kind: parsed.kind, url: String(body.url).trim().slice(0, 1000), created_by: me.id }, { onConflict: 'project_id,file_key' })
        .select('id,project_id,file_key,kind,last_modified,thumb_path').single()
      if (ins.error) throw new Fail(ins.error.message)
      try { await readFile(tk, ins.data as Row, true) } catch (e) {
        await sb.from('project_figma').delete().eq('id', ins.data.id)
        throw e
      }
      return json({ ok: true, id: ins.data.id })
    }
    // 화이트보드 ↔ 피그마 연결(2026-12-19): 파일이 마지막으로 바뀐 시각만 가볍게 (한 번에 6개 · 저장하지 않음)
    if (action === 'probe') {
      const keys = [...new Set((Array.isArray(body.keys) ? body.keys : []).map(k => String(k)).filter(k => /^[0-9A-Za-z]{10,60}$/.test(k)))].slice(0, 6)
      const tk = await token()
      const touched: Record<string, string | null> = {}
      for (const k of keys) {
        const meta = await figma<{ file?: { last_touched_at?: string } }>(tk, `files/${k}/meta`).catch(() => null)
        touched[k] = meta?.file?.last_touched_at ?? null
      }
      return json({ ok: true, touched })
    }
    // 주소만으로 (프로젝트에 연결하지 않은 파일도) — 읽기만 · 저장하지 않음
    if (typeof body.url === 'string' && (action === 'outline' || action === 'content')) {
      const parsed = parseFigmaUrl(body.url)
      if (!parsed) throw new Fail('피그마 · 피그잼 주소가 아닙니다. 파일에서 ‘링크 복사’한 주소를 넣어 주세요.')
      const tk = await token()
      if (action === 'content') return json({ ok: true, ...(await frameContent(tk, { file_key: parsed.key } as Row, cleanNodeIds(body.node_ids))) })
      const file = await figma<{ name?: string; lastModified?: string; document?: unknown }>(tk, `files/${parsed.key}?geometry=omit&depth=${parsed.kind === 'slides' ? 4 : 2}`)
      const top = framesOf(file.document as Parameters<typeof framesOf>[0])
      const frames = expandSections(top, await sectionKids(tk, parsed.key, top.filter(f => f.type === 'SECTION').map(f => f.id)))
      return json({ ok: true, key: parsed.key, kind: parsed.kind, title: (file.name ?? '').slice(0, 200), frames, node: parsed.nodeId, modified: file.lastModified ?? null })
    }
    const id = String(body.id ?? '')
    const { data: row } = await sb.from('project_figma').select('id,project_id,file_key,kind,last_modified,thumb_path').eq('id', id).maybeSingle()
    if (!row) throw new Fail('연결된 보드를 찾을 수 없습니다.', 404)
    if (action === 'refresh') return json({ ok: true, ...(await readFile(await token(), row as Row, true)) })
    if (action === 'export') {
      const title = String(body.title ?? '').replace(/[\\/:*?"<>|\n\r]/g, ' ').trim().slice(0, 80) || '제안서'
      return json({ ok: true, ...(await exportPdf(await token(), row as Row, cleanNodeIds(body.node_ids), title, me.id)) })
    }
    if (action === 'images') return json({ ok: true, images: await frameImages(await token(), row as Row, cleanNodeIds(body.node_ids)) })
    if (action === 'content') return json({ ok: true, ...(await frameContent(await token(), row as Row, cleanNodeIds(body.node_ids))) })
    throw new Fail('알 수 없는 요청입니다.')
  } catch (e) {
    const status = e instanceof Fail ? e.status : 500
    return json({ error: e instanceof Error ? e.message : '처리하지 못했습니다.' }, status)
  }
})
