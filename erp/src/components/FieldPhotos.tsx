// 현장 사진 · 영상을 인트라넷 안에서 보기 (2026-12-09 대표 지시 '현장사진 자료 인트라넷에서 확인 가능하게 만들어')
// 휴대폰 '촬영' · 취재 자료 올리기로 드라이브에 들어간 묶음(field_uploads)을 썸네일 격자 → 누르면 크게(앞뒤 넘기기 · 영상 재생 · 내려받기).
// 드라이브 화면으로 보내지 않음. 파일은 회사 계정 서버 열쇠로 이 브라우저에서만 받음(인트라넷에 사본 없음).
// 열 때만 불러옴(lazy) — 첫 화면 묶음에 넣지 말 것.
import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Play, RotateCcw, RotateCw, X } from 'lucide-react'
import { useApp } from '../lib/app'
import { serverDriveToken } from '../lib/gdrive'
import { bundleHit, countLabel, fieldCountLabel, fieldKind, fieldMediaUrl, fieldThumbMetaUrl, needsThumbView, playableType, streamUrl, siteFolders, stepIndex, thumbSized, viewableFiles, dayGroups, type DayGroup, type FieldFile, type SiteFolder } from '../lib/fieldPhotos'
import type { FieldUpload } from '../lib/types'
import { smallJpeg } from '../lib/fieldPreview'
import { DriveDownload } from './DrivePreview'
import './FieldPhotos.css'

function useToken() {
  const { api } = useApp()
  const [token, setToken] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    // the company key lasts about an hour: ask again every few minutes (the cache only calls the server when it is
    // about to run out) so a page left open all day keeps showing photos
    const load = () =>
      void serverDriveToken(() => api.driveAccessToken())
        .catch(() => null)
        .then(t => alive && setToken(old => t ?? old ?? null))
    load()
    const id = setInterval(load, 4 * 60_000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [api])
  return token
}

// 썸네일 정보는 한 번에 4개씩만 (사진이 많은 묶음에서 한꺼번에 부르지 않게)
let running = 0
const waiting: (() => void)[] = []
const thumbCache = new Map<string, string | null>()
async function slot<T>(job: () => Promise<T>): Promise<T> {
  if (running >= 4) await new Promise<void>(r => waiting.push(r))
  running++
  try {
    return await job()
  } finally {
    running--
    waiting.shift()?.()
  }
}

// 원본 → 긴 변 480px 그림 주소 (이 화면이 열려 있는 동안만 메모리에)
const smallCache = new Map<string, string>()
async function makeSmall(id: string, token: string, keep?: (id: string, jpeg: Blob) => Promise<void>): Promise<string | null> {
  try {
    const r = await fetch(fieldMediaUrl(id, '').replace(/&access_token=$/, ''), { headers: { Authorization: `Bearer ${token}` } })
    if (!r.ok) return null
    const b = await smallJpeg(await r.blob())
    if (!b) return null
    // kept in the intranet so the next person (and the next visit) does not download the original again
    void keep?.(id, b).catch(() => undefined)
    return URL.createObjectURL(b)
  } catch {
    return null
  }
}

function Thumb({ file, token, preview, turn, on, onOpen, onTurn }: { file: FieldFile; token: string; preview?: string; turn?: number; on?: boolean; onOpen: () => void; onTurn: (id: string, turn: number) => void }) {
  const { api } = useApp()
  const ref = useRef<HTMLButtonElement>(null)
  const [src, setSrc] = useState<string | null | undefined>(preview ?? thumbCache.get(file.id))
  const [broken, setBroken] = useState(false)
  const kind = fieldKind(file.mime)
  useEffect(() => {
    if (src !== undefined || !ref.current) return
    const el = ref.current
    let alive = true
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return
      io.disconnect()
      void slot(async () => {
        const r = await fetch(fieldThumbMetaUrl(file.id), { headers: { Authorization: `Bearer ${token}` } }).catch(() => null)
        const j = r?.ok ? ((await r.json()) as { thumbnailLink?: string }) : null
        return j?.thumbnailLink ? thumbSized(j.thumbnailLink) : null
      }).then(link => {
        thumbCache.set(file.id, link)
        if (alive) setSrc(link)
      })
    }, { rootMargin: '200px' })
    io.observe(el)
    return () => {
      alive = false
      io.disconnect()
    }
  }, [file.id, token, src])
  // 드라이브 썸네일을 못 받으면(주소가 없거나 그림이 깨짐) 원본을 인증 머리말로 받아 이 브라우저에서 작게 줄여 보여 줌
  const [small, setSmall] = useState<string | null>(smallCache.get(file.id) ?? null)
  const needSmall = kind === 'image' && !small && (src === null || broken) && !needsThumbView(file.mime, file.name)
  useEffect(() => {
    if (!needSmall) return
    let alive = true
    void slot(() => makeSmall(file.id, token, (id, b) => api.saveFieldPreview(id, b))).then(u => {
      if (u) smallCache.set(file.id, u)
      if (alive && u) setSmall(u)
    })
    return () => {
      alive = false
    }
  }, [needSmall, file.id, token, api])
  const shown = !broken && src ? src : small
  return (
    <span className="fp-cell">
    <button ref={ref} type="button" className={`fp-thumb${on ? ' is-on' : ''}`} onClick={onOpen} title={file.name} aria-label={`${file.name} 크게 보기`} aria-current={on || undefined}>
      {shown ? (
        <img className={turn ? `fp-t${turn}` : ''} src={shown} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      ) : (
        <span className="fp-ph t-cap">{src === undefined ? '…' : kind === 'video' ? '영상' : '사진'}</span>
      )}
      {kind === 'video' && (
        <span className="fp-play" aria-hidden>
          <Play size={14} />
        </span>
      )}
    </button>
    {/* 누운 사진은 목록에서 바로 세움 (2026-12-13) — 왼쪽으로 90도씩 */}
    {kind === 'image' && (
      <button type="button" className="fp-turn" onClick={() => onTurn(file.id, ((turn ?? 0) + 270) % 360)} title="왼쪽으로 90도 돌리기 — 모두에게 이 방향으로 보입니다" aria-label={`${file.name} 왼쪽으로 돌리기`}>
        <RotateCcw size={13} />
      </button>
    )}
    </span>
  )
}

// 아이폰 HEIC 는 브라우저가 원본을 못 그려서 드라이브가 만든 큰 썸네일(긴 변 2,400px)로 보여 줌
function BigThumb({ file, token, turn }: { file: FieldFile; token: string; turn?: number }) {
  const [src, setSrc] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    void fetch(fieldThumbMetaUrl(file.id), { headers: { Authorization: `Bearer ${token}` } })
      .then(r => (r.ok ? (r.json() as Promise<{ thumbnailLink?: string }>) : null))
      .catch(() => null)
      .then(j => alive && setSrc(j?.thumbnailLink ? thumbSized(j.thumbnailLink, 2400) : null))
    return () => {
      alive = false
    }
  }, [file.id, token])
  if (src === undefined) return <span className="t-cap">불러오는 중…</span>
  if (!src) return <span className="t-cap">이 사진은 미리보기를 만들지 못했습니다. 내려받아 보세요.</span>
  return <img className={turn ? `fp-t${turn}` : ''} src={src} alt={file.name} referrerPolicy="no-referrer" />
}

// 크게 보기: 원본을 회사 계정 열쇠(머리말)로 받아 이 브라우저 안에서 보여 줌 — 주소에 열쇠를 붙인 <img> 는 드라이브가 거절해 깨진 그림이 떴음(2026-12-11)
// 못 받으면(HEIC · 너무 큰 파일 등) 드라이브가 만든 큰 썸네일로
function FullImage({ file, token, thumbOnly, preview, turn }: { file: FieldFile; token: string; thumbOnly: boolean; preview?: string; turn?: number }) {
  const tc = turn ? ` fp-t${turn}` : ''
  const [src, setSrc] = useState<string | null | undefined>(thumbOnly ? null : undefined)
  useEffect(() => {
    if (thumbOnly) return
    let alive = true
    let made = ''
    void fetch(fieldMediaUrl(file.id, '').replace(/&access_token=$/, ''), { headers: { Authorization: `Bearer ${token}` } })
      .then(r => (r.ok ? r.blob() : null))
      .catch(() => null)
      .then(b => {
        if (!alive) return
        if (!b || !b.size) return setSrc(null)
        made = URL.createObjectURL(b)
        setSrc(made)
      })
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [file.id, token, thumbOnly])
  // the small preview shows at once while the original is on its way
  if (src === undefined) return preview ? <img className={`fp-soft${tc}`} src={preview} alt={file.name} /> : <span className="t-cap">불러오는 중…</span>
  if (!src) return preview && !thumbOnly ? <img className={tc} src={preview} alt={file.name} /> : <BigThumb file={file} token={token} turn={turn} />
  return <img className={tc} src={src} alt={file.name} onError={() => setSrc(null)} />
}

// 영상도 사진처럼 회사 계정 열쇠(머리말)로 받아 이 브라우저 안에서 재생 — 주소에 열쇠를 붙인 <video> 는 드라이브가 거절함
// 다 받은 뒤 재생(받는 동안 진행률) · 너무 큰 파일은 메모리에 못 올려 내려받기 안내
const VIDEO_MAX = 700 * 1024 * 1024
const MEDIA = (id: string) => fieldMediaUrl(id, '').replace(/&access_token=$/, '')

// 서비스 워커에 열쇠를 넘기고 받았다는 답을 기다림 (워커가 이 화면을 맡고 있을 때만)
function giveTokenToWorker(token: string): Promise<boolean> {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker?.controller : null
  if (!sw) return Promise.resolve(false)
  return new Promise(done => {
    const ch = new MessageChannel()
    const t = setTimeout(() => done(false), 1500)
    ch.port1.onmessage = () => (clearTimeout(t), done(true))
    try {
      sw.postMessage({ type: 'drive-token', token }, [ch.port2])
    } catch {
      clearTimeout(t)
      done(false)
    }
  })
}

// 영상: ① 서비스 워커가 열쇠를 붙여 이어 받기(바로 재생 · 큰 파일도 · 넘겨 보기) ② 안 되면 통째로 받아 재생(진행률 · 700MB 까지)
function FullVideo({ file, token }: { file: FieldFile; token: string }) {
  const [mode, setMode] = useState<'wait' | 'stream' | 'blob'>('wait')
  const [src, setSrc] = useState<string | null | undefined>(undefined)
  const [got, setGot] = useState({ done: 0, total: 0 })
  const [why, setWhy] = useState('')
  useEffect(() => {
    let alive = true
    void (async () => {
      const ok = await giveTokenToWorker(token)
      if (!alive) return
      if (!ok) return setMode('blob')
      const meta = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?fields=size&supportsAllDrives=true`, { headers: { Authorization: `Bearer ${token}` } })
        .then(r => (r.ok ? (r.json() as Promise<{ size?: string }>) : null))
        .catch(() => null)
      if (!alive) return
      setSrc(streamUrl(file.id, file.mime, Number(meta?.size ?? 0)))
      setMode('stream')
    })()
    return () => {
      alive = false
    }
  }, [file.id, file.mime, token])
  useEffect(() => {
    if (mode !== 'blob') return
    const ac = new AbortController()
    let made = ''
    setSrc(undefined)
    void (async () => {
      try {
        const r = await fetch(MEDIA(file.id), { headers: { Authorization: `Bearer ${token}` }, signal: ac.signal })
        if (!r.ok || !r.body) throw new Error('영상을 받지 못했습니다.')
        const total = Number(r.headers.get('content-length')) || 0
        if (total > VIDEO_MAX) throw new Error('영상이 너무 커서 여기서 재생할 수 없습니다.')
        const reader = r.body.getReader()
        const parts: BlobPart[] = []
        let done = 0
        let shownAt = 0
        for (;;) {
          const { value, done: end } = await reader.read()
          if (end) break
          parts.push(value)
          done += value.byteLength
          if (done > VIDEO_MAX) throw new Error('영상이 너무 커서 여기서 재생할 수 없습니다.')
          if (done - shownAt > 1024 * 1024) {
            shownAt = done
            setGot({ done, total })
          }
        }
        if (!done) throw new Error('영상을 받지 못했습니다.')
        made = URL.createObjectURL(new Blob(parts, { type: playableType(file.mime) }))
        if (ac.signal.aborted) return URL.revokeObjectURL(made)
        setSrc(made)
      } catch (e) {
        if (ac.signal.aborted) return
        setWhy(e instanceof Error && /영상/.test(e.message) ? e.message : '영상을 받지 못했습니다.')
        setSrc(null)
      }
    })()
    return () => {
      ac.abort()
      if (made) URL.revokeObjectURL(made)
    }
  }, [mode, file.id, file.mime, token])
  if (src === undefined) {
    const mb = (n: number) => `${(n / 1048576).toFixed(n < 10485760 ? 1 : 0)}MB`
    return <span className="t-cap">영상 받는 중… {got.done ? (got.total ? `${Math.round((got.done / got.total) * 100)}% (${mb(got.done)} / ${mb(got.total)})` : mb(got.done)) : ''}</span>
  }
  if (!src) return <span className="t-cap">{why} 위의 내려받기로 받아 보세요.</span>
  return (
    <video
      key={src}
      src={src}
      controls
      autoPlay
      playsInline
      onError={() => {
        if (mode === 'stream') return setMode('blob') // 이어 받기가 안 되면 통째로 받아 한 번 더
        setWhy('이 브라우저가 재생하지 못하는 영상 형식입니다(아이폰 고효율 HEVC 등).')
        setSrc(null)
      }}
    />
  )
}

function Viewer({ files, at, onAt, token, onClose, by, previews, turns, onTurn }: { files: FieldFile[]; at: number; onAt: (i: number) => void; token: string; onClose: () => void; by?: string | null; previews: Record<string, string>; turns: Record<string, number>; onTurn: (id: string, turn: number) => void }) {
  const { profileName } = useApp()
  const i = at
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  const f = files[i]
  const go = useCallback((d: number) => onAt(stepIndex(at, d, files.length)), [onAt, at, files.length])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // 화면 안에 함께 있으므로 글을 적는 중에는 단축키를 먹지 않음
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else if ((e.key === 'r' || e.key === 'R') && f && fieldKind(f.mime) === 'image') onTurn(f.id, ((turns[f.id] ?? 0) + 90) % 360)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [go, onClose, f, turns, onTurn])
  if (!f) return null
  const who = f.by ?? by ? profileName((f.by ?? by)!) : ''
  const heic = fieldKind(f.mime) === 'image' && needsThumbView(f.mime, f.name)
  // 화면 전체를 덮지 않고 지금 화면에서 크게 — 큰 사진은 오른쪽 · 나머지 썸네일은 왼쪽 (2026-12-13 대표 '사진을 클릭하면 오른쪽으로 커지고 나머지는 왼쪽에 배치해')
  return (
    <div className="fp-viewer" ref={box} role="group" aria-label="현장 사진 보기">
      <div className="fp-bar">
        <span className="t-cap grow">
          {i + 1} / {files.length} · {f.name}
          {who ? ` · ${who}` : ''}
        </span>
        {fieldKind(f.mime) === 'image' && (
          <button type="button" className="btn btn-sm" onClick={() => onTurn(f.id, ((turns[f.id] ?? 0) + 270) % 360)} title="사진을 왼쪽으로 90도 돌림 — 모두에게 이 방향으로 보입니다 (원본은 그대로)">
            <RotateCcw size={13} /> 왼쪽
          </button>
        )}
        {fieldKind(f.mime) === 'image' && (
          <button type="button" className="btn btn-sm" onClick={() => onTurn(f.id, ((turns[f.id] ?? 0) + 90) % 360)} title="사진을 오른쪽으로 90도 돌림 — 모두에게 이 방향으로 보입니다 (원본은 그대로)">
            <RotateCw size={13} /> 오른쪽
          </button>
        )}
        <DriveDownload url={`https://drive.google.com/file/d/${f.id}/view`} name={f.name} />
        <button type="button" className="icon-btn" onClick={onClose} title="닫기" aria-label="닫기">
          <X size={16} />
        </button>
      </div>
      <div className="fp-stage">
        {fieldKind(f.mime) === 'video' ? <FullVideo key={f.id} file={f} token={token} /> : <FullImage key={f.id} file={f} token={token} thumbOnly={heic} preview={previews[f.id]} turn={turns[f.id]} />}
      </div>
      {files.length > 1 && (
        <>
          <button type="button" className="fp-nav prev" onClick={e => (e.stopPropagation(), go(-1))} title="앞 사진" aria-label="앞 사진">
            <ChevronLeft size={22} />
          </button>
          <button type="button" className="fp-nav next" onClick={e => (e.stopPropagation(), go(1))} title="다음 사진" aria-label="다음 사진">
            <ChevronRight size={22} />
          </button>
        </>
      )}
    </div>
  )
}

/** 한 번에 펼치는 사진 수 (아래로 내리면 이어서) */
const PAGE = 60

/** 묶음 하나의 사진 · 영상 격자 */
export function FieldPhotoGrid({ upload, list }: { upload?: FieldUpload; list?: FieldFile[] }) {
  const { api } = useApp()
  const token = useToken()
  const [open, setOpen] = useState<number | null>(null)
  const files = list ?? viewableFiles(upload?.files ?? [])
  const ids = files.map(f => f.id).join(',')
  // 사진이 수백 장인 묶음은 앞에서부터 나눠 펼침 (2026-12-28) — 큰 사진을 넘겨 보면 거기까지 따라 펼침
  const [want, setWant] = useState(PAGE)
  // 한 번 펼친 만큼은 닫거나 앞으로 넘겨도 그대로 (다시 접히지 않게)
  if (open !== null && open >= want) setWant(open + 1)
  const need = want
  // 인트라넷에 둔 미리보기와 돌려 놓은 각도를 받은 데까지만 그림 (미리보기가 있는데 드라이브에 다시 묻지 않게)
  const [ready, setReady] = useState<number | null>(null)
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [turns, setTurns] = useState<Record<string, number>>({})
  const asked = useRef(new Set<string>())
  useEffect(() => {
    let alive = true
    const part = (ids ? ids.split(',') : []).slice(0, need)
    const fresh = part.filter(id => !asked.current.has(id))
    void Promise.all([
      fresh.length ? api.fieldPreviewUrls(fresh).catch(() => ({}) as Record<string, string>) : ({} as Record<string, string>),
      fresh.length ? api.fieldTurns(fresh).catch(() => ({}) as Record<string, number>) : ({} as Record<string, number>),
    ]).then(([p, t]) => {
      if (!alive) return
      for (const id of fresh) asked.current.add(id)
      if (fresh.length) {
        setPreviews(m => ({ ...m, ...p }))
        // 받는 사이에 누른 돌리기가 먼저
        setTurns(m => ({ ...t, ...m }))
      }
      setReady(part.length)
    })
    return () => {
      alive = false
    }
  }, [api, ids, need])
  const setTurn = useCallback(
    (id: string, turn: number) => {
      setTurns(m => ({ ...m, [id]: turn }))
      void api.setFieldTurn(id, turn).catch(() => {})
    },
    [api],
  )
  // 왼쪽 썸네일 줄에서 지금 보는 사진이 늘 보이게 (썸네일 칸 안에서만 움직임 — 화면 전체는 안 밀림)
  const gridRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const g = gridRef.current
    const el = open === null ? null : (g?.querySelector('.fp-thumb.is-on') as HTMLElement | null)
    if (!g || !el || g.scrollHeight <= g.clientHeight) return
    const r = el.getBoundingClientRect()
    const gr = g.getBoundingClientRect()
    if (r.top < gr.top) g.scrollTop -= gr.top - r.top + 4
    else if (r.bottom > gr.bottom) g.scrollTop += r.bottom - gr.bottom + 4
  }, [open, ready])
  if (!files.length) return <div className="t-cap">볼 수 있는 사진 · 영상이 없습니다.</div>
  if (token === undefined || ready === null) return <div className="t-cap">불러오는 중…</div>
  if (!token) return <div className="t-cap">회사 구글 계정 연결을 확인하지 못했습니다. 잠시 뒤 다시 열어 주세요.</div>
  const at = open !== null && open < files.length ? open : null
  // 넓은 칸: 왼쪽 썸네일 | 오른쪽 큰 사진 · 좁은 칸(휴대폰): 큰 사진 위 · 썸네일 아래 (FieldPhotos.css .fp-split)
  return (
    <div className="fp-wrap">
      <div className={at !== null ? 'fp-split' : undefined}>
        <div className="fp-grid" ref={gridRef}>
          {files.slice(0, ready).map((f, i) => (
            <Thumb key={f.id} file={f} token={token} preview={previews[f.id]} turn={turns[f.id]} on={at === i} onOpen={() => setOpen(i)} onTurn={setTurn} />
          ))}
          {ready < files.length && <MoreThumbs key={ready} left={files.length - ready} busy={need > ready} onMore={() => setWant(ready + PAGE)} />}
        </div>
        {at !== null && <Viewer files={files} at={at} onAt={setOpen} token={token} by={upload?.uploaded_by} previews={previews} turns={turns} onTurn={setTurn} onClose={() => setOpen(null)} />}
      </div>
    </div>
  )
}

/** 격자 끝: 보이면 저절로 이어서 펼침 (눌러도 됨) */
function MoreThumbs({ left, busy, onMore }: { left: number; busy: boolean; onMore: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const more = useRef(onMore)
  more.current = onMore
  useEffect(() => {
    const el = ref.current
    if (!el || busy) return
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return
      io.disconnect()
      more.current()
    }, { rootMargin: '300px' })
    io.observe(el)
    return () => io.disconnect()
  }, [busy])
  return (
    <button ref={ref} type="button" className="btn btn-sm fp-more" disabled={busy} onClick={onMore}>
      {busy ? '불러오는 중…' : `${left}개 더 보기`}
    </button>
  )
}

/** 드라이브 폴더 하나: 열 때 그 폴더의 사진만 받음 */
function FolderPhotos({ projectId, folder, recorded }: { projectId: string; folder: SiteFolder; recorded: Set<string> }) {
  const { api } = useApp()
  const [files, setFiles] = useState<FieldFile[] | null>(null)
  const [bad, setBad] = useState(false)
  const [again, setAgain] = useState(0)
  useEffect(() => {
    let alive = true
    setBad(false)
    void api
      .listFolderMedia(projectId, folder.id)
      .then(r => alive && setFiles(viewableFiles(r.map(f => ({ id: f.id, name: f.name.normalize('NFC'), mime: f.mime_type ?? '', size: f.size ?? 0 })))))
      .catch(() => alive && setBad(true))
    return () => {
      alive = false
    }
    // 장수가 바뀌면(드라이브에 새로 넣음) 다시 받음
  }, [api, projectId, folder.id, folder.images, folder.videos, again])
  if (bad && !files)
    return (
      <div className="t-cap" role="alert">
        사진을 불러오지 못했습니다.{' '}
        <button type="button" className="btn btn-sm" onClick={() => setAgain(n => n + 1)}>
          다시
        </button>
      </div>
    )
  if (!files) return <div className="t-cap">불러오는 중…</div>
  return <FieldPhotoGrid list={files.filter(f => !recorded.has(f.id))} />
}

/** 처음 보이는 묶음 수 · '더 보기'로 늘리는 수 */
const ROWS = 20
const ROWS_MORE = 50

/** 프로젝트 화면: 이 프로젝트로 찍어 올린 현장 사진 묶음 */
export default function ProjectFieldPhotos({ projectId, always }: { projectId: string; always?: boolean }) {
  const { api, profileName, version } = useApp()
  const [data, setData] = useState<{ days: DayGroup[]; folders: SiteFolder[]; recorded: Set<string>; bad: boolean } | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [rows, setRows] = useState(ROWS)
  const [again, setAgain] = useState(0)
  const first = useRef(true)
  useEffect(() => {
    let alive = true
    void Promise.all([
      api.listFieldUploads(30, projectId).catch(() => null),
      // 프로젝트 드라이브 폴더 안 '현장사진 · 준공사진 · 실측' 폴더 — 장수만 받고 사진은 열 때 (드라이브 색인 · 5분마다 갱신)
      api.listSiteFolders(projectId).catch(() => null),
    ]).then(([u, f]) => {
      if (!alive) return
      // 같은 날은 한 줄 — 올린 폴더가 여럿이어도(취재 자료 폴더 · 프로젝트 현장사진 폴더), 기록에서 빠진 드라이브 파일도 그 날짜로
      const g = dayGroups(u ?? [], siteFolders(f ?? []))
      setData({ days: g.days, folders: g.rest, recorded: new Set((u ?? []).flatMap(r => (r.files ?? []).map(x => x.id))), bad: !u || !f })
      // 처음 한 번만 맨 위 묶음을 펼침 (사람이 접은 것을 다시 펼치지 않게)
      const top = g.days[0] ? g.days[0].day : g.rest[0] ? `d:${g.rest[0].id}` : null
      if (first.current && top) {
        first.current = false
        setShown(top)
      }
    })
    return () => {
      alive = false
    }
  }, [api, projectId, version, again])
  if (!data) return always ? <section className="section fp-sec"><span className="t-cap">불러오는 중…</span></section> : null
  const { days, folders, recorded, bad } = data
  const oops = bad && (
    <div className="t-cap" role="alert">
      현장 사진 일부를 불러오지 못했습니다.{' '}
      <button type="button" className="btn btn-sm" onClick={() => setAgain(n => n + 1)}>
        다시
      </button>
    </div>
  )
  if (!days.length && !folders.length)
    return always || bad ? (
      <section className="section fp-sec">
        {oops || <span className="t-cap">아직 현장 사진이 없습니다. 휴대폰 아래 메뉴 '촬영'으로 찍으면 여기에 모입니다.</span>}
      </section>
    ) : null
  const total = days.reduce((n, d) => n + d.files.length, 0) + folders.reduce((n, f) => n + f.images + f.videos, 0)
  const all = days.length + folders.length
  const words = q.trim()
  const dayHits = words ? days.filter(d => bundleHit(`${d.day} ${d.day.slice(2).replace(/-/g, '.')} ${d.day.replace(/-/g, '')} ${d.place ?? ''} ${d.who.map(profileName).join(' ')}`, words)) : days
  const folderHits = words ? folders.filter(f => bundleHit(`${f.path} ${f.when} ${f.when.slice(2).replace(/-/g, '.')}`, words)) : folders
  const hits = dayHits.length + folderHits.length
  return (
    <section className="section fp-sec" aria-label="현장 사진">
      <div className="section-h">
        <span className="t-bodyb">현장 사진 · 영상</span>
        <span className="t-cap">
          {all.toLocaleString()}묶음 · {total.toLocaleString()}개 · 휴대폰 촬영 · 프로젝트 드라이브 현장 폴더에서 자동
        </span>
      </div>
      {oops}
      {all > ROWS && (
        <div className="fp-find">
          <input
            className="input"
            value={q}
            onChange={e => {
              setQ(e.target.value)
              setRows(ROWS)
            }}
            placeholder="날짜 · 폴더 이름 찾기 (예: 20260430)"
            aria-label="현장 사진 묶음 찾기"
          />
          {words && <span className="t-cap" role="status">{hits ? `${hits.toLocaleString()}묶음 찾음` : '맞는 묶음이 없습니다.'}</span>}
        </div>
      )}
      {dayHits.slice(0, rows).map(d => (
        <div key={d.day} className="fp-group">
          <button type="button" className="fp-head" onClick={() => setShown(s => (s === d.day ? null : d.day))} aria-expanded={shown === d.day}>
            <span className="strong">{d.day.slice(2).replace(/-/g, '.')}</span>
            <span className="t-cap grow">
              {[d.place, d.who.map(profileName).join(' · '), fieldCountLabel(d.files)].filter(Boolean).join(' · ')}
            </span>
            <span className="t-cap">{shown === d.day ? '접기' : '보기'}</span>
          </button>
          {shown === d.day && <FieldPhotoGrid list={d.files} />}
        </div>
      ))}
      {folderHits.slice(0, Math.max(0, rows - dayHits.length)).map(f => {
        const key = `d:${f.id}`
        return (
          <div key={key} className="fp-group">
            <button type="button" className="fp-head" onClick={() => setShown(s => (s === key ? null : key))} aria-expanded={shown === key} title={f.path}>
              <span className="strong">{f.label}</span>
              <span className="t-cap grow">드라이브 · {countLabel(f.images, f.videos)}</span>
              <span className="t-cap">{shown === key ? '접기' : '보기'}</span>
            </button>
            {shown === key && <FolderPhotos projectId={projectId} folder={f} recorded={recorded} />}
          </div>
        )
      })}
      {hits > rows && (
        <button type="button" className="btn btn-sm fp-rows" onClick={() => setRows(n => n + ROWS_MORE)}>
          묶음 더 보기 ({(hits - rows).toLocaleString()} 남음)
        </button>
      )}
    </section>
  )
}
