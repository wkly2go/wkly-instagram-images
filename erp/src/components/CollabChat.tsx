// 외부 협업방 대화 — 팀원 쪽 (프로젝트 화면의 외부 협업방 · 위클리 보드 옆 칸이 같이 씀 · 2026-12-31)
//  - 접속 중인 외부인 · 읽음 표시 · 내가 읽은 곳 적기(화면에 보일 때만 · 12초마다) · 쓰던 글은 방마다 기억(collabDraft)
import { ArrowUp, Download, Eye, Paperclip, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useApp } from '../lib/app'
import { putResumable } from '../lib/collabGuest'
import { addDraftFiles, draftOf, editDraft, watchDrafts } from '../lib/collabDraft'
import type { CollabBoardRoom } from '../lib/collabApi'
import { guestOnline, onReturn, READ_BEAT, readMark, whileWatching } from '../lib/collabStaff'
import { officeKind, openOffice } from '../lib/office'
import type { CollabFileRef, CollabGuest, CollabMessage, CollabRoom } from '../lib/types'
import { ask } from './Ask'
import './CollabChat.css'

const kst = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString()
export const sizeLabel = (n: number | null) => (n == null ? '' : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`)
/** 접속 · 읽음은 실시간 표가 아니라 대화를 보는 동안만 다시 읽음 (실시간이 끊겨 놓친 글도 이때 함께) */
const GUEST_POLL_MS = 20_000

/** 접속 중 표시 (점 + 글자 · 회색) */
export function OnlineDot() {
  return <span className="cl-live"><i aria-hidden="true" />접속 중</span>
}

/** 방마다 안 읽은 외부인 글 수 — on 이 참일 때만. 못 읽었으면 앞의 수를 그대로 둠 */
export function useCollabUnread(on: boolean): { unread: Record<string, number>; reload: () => void } {
  const { api, version } = useApp()
  const [unread, setUnread] = useState<Record<string, number>>({})
  const reload = useCallback(() => { void api.collabUnread().then(setUnread, () => undefined) }, [api])
  useEffect(() => {
    if (!on) return setUnread({})
    reload()
    const stop = api.subscribeChanges(['collab_messages'], reload), back = onReturn(reload)
    return () => { stop(); back() }
  }, [api, on, reload, version])
  return { unread, reload }
}

/** 이 보드를 공유한 방. 아직 모르면 null — 못 읽은 것을 '공유 안 함'으로 보지 않음(마지막으로 안 것을 두고 다시 읽음) */
export function useBoardRooms(id: string): { rooms: CollabBoardRoom[] | null; reload: () => void } {
  const { api, version } = useApp()
  const [got, setGot] = useState<{ id: string; rooms: CollabBoardRoom[] } | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true, timer = 0
    const read = (wait: number) => void api.listBoardRooms(id).then(
      rooms => { if (alive) setGot({ id, rooms }) },
      () => { if (alive) timer = window.setTimeout(() => read(Math.min(wait * 2, 60_000)), wait) },
    )
    read(3_000)
    return () => { alive = false; window.clearTimeout(timer) }
  }, [api, id, version, tick])
  return { rooms: got?.id === id ? got.rooms : null, reload: useCallback(() => setTick(t => t + 1), []) }
}

/** fill: 보드 옆 칸처럼 정해진 높이를 꽉 채움 */
export function CollabChat({ room, guests: given, fill = false, onRead, onGuests }: { room: CollabRoom; guests?: CollabGuest[]; fill?: boolean; onRead?: () => void; onGuests?: (g: CollabGuest[]) => void }) {
  const { api, me, profileName, toast } = useApp()
  const [msgs, setMsgs] = useState<CollabMessage[]>([])
  const draft = `${me.id}:${room.id}`
  const { text, files } = useSyncExternalStore(watchDrafts, () => draftOf(draft))
  const area = useRef<HTMLTextAreaElement>(null)
  const [sending, setSending] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const pick = useRef<HTMLInputElement>(null)
  const [guests, setGuests] = useState<CollabGuest[]>(given ?? [])
  const [seen, setSeen] = useState(false)
  const marked = useRef(0)
  const stuck = useRef(true)
  const byGuest = useMemo(() => new Map(guests.map(g => [g.id, g])), [guests])
  const online = guests.filter(g => guestOnline(g))
  const read = readMark(msgs, guests)
  useEffect(() => { if (given) setGuests(given) }, [given])
  const tell = useRef(onGuests)
  tell.current = onGuests
  const loadGuests = useCallback(() => { void api.listCollabGuests(room.id).then(g => { setGuests(g); tell.current?.(g) }, () => undefined) }, [api, room.id])
  const load = useCallback(async () => {
    try {
      setMsgs(await api.listCollabMessages(room.id))
    } catch {
      /* 다음 확인 때 다시 */
    }
  }, [api, room.id])
  // 글이 길어지면 쓰는 칸도 늘어남 (남아 있던 글을 다시 열 때도)
  useLayoutEffect(() => {
    const t = area.current
    if (!t) return
    t.style.height = 'auto'
    t.style.height = `${Math.min(t.scrollHeight + t.offsetHeight - t.clientHeight, 120)}px`
  }, [text])
  // 대화 칸이 화면에 보이는 동안만: 외부인 접속 · 읽음을 다시 읽고, 마지막 글까지 읽었다고 적음
  useEffect(() => {
    const el = list.current
    if (!el || typeof IntersectionObserver === 'undefined') return setSeen(true)
    const io = new IntersectionObserver(e => setSeen(e.some(x => x.isIntersecting)))
    io.observe(el)
    return () => io.disconnect()
  }, [])
  useEffect(() => {
    if (!seen) return
    const catchUp = () => { loadGuests(); void load() }
    const stop = whileWatching(catchUp, GUEST_POLL_MS), back = onReturn(catchUp)
    return () => { stop(); back() }
  }, [seen, loadGuests, load])
  const last = msgs.length ? msgs[msgs.length - 1].id : 0
  // 새 글이 없어도(글이 하나도 없어도) 되풀이해 적음 — 서버가 '지금 보고 있음'을 이것으로 알고 휴대폰을 울리지 않음
  useEffect(() => {
    if (!seen) return
    return whileWatching(() => {
      const fresh = last > marked.current
      marked.current = Math.max(marked.current, last)
      void api.markCollabRead(room.id, me.id, last).then(() => { if (fresh) onRead?.() }, () => { if (fresh) marked.current = 0 })
    }, READ_BEAT)
  }, [api, seen, last, room.id, me.id]) // onRead 는 부르는 쪽에서 매번 새로 만들어도 다시 적지 않게 뺌
  useEffect(() => {
    void load()
    return api.subscribeChanges(['collab_messages'], () => void load(), `room_id=eq.${room.id}`)
  }, [api, load, room.id])
  useEffect(() => {
    const el = list.current
    // 맨 아래를 보고 있을 때(또는 내가 방금 쓴 글)만 따라 내려감 — 앞의 대화를 읽는 중에는 그대로
    if (el && (stuck.current || msgs[msgs.length - 1]?.user_id === me.id)) el.scrollTop = el.scrollHeight
  }, [msgs.length, read?.id, online.length])

  const upload = async (picked: File[]) => {
    for (const { file, set: at } of addDraftFiles(draft, picked)) {
      try {
        const url = await api.collabUploadStart(room.id, { name: file.name, mime: file.type || 'application/octet-stream', size: file.size })
        const id = await putResumable(url, file, ratio => at({ ratio }))
        at({ ratio: 1, ref: await api.collabUploaded(room.id, id) })
      } catch (e) {
        at({ error: e instanceof Error ? e.message : '올리지 못했습니다.' })
      }
    }
  }
  const ready = files.filter(f => f.ref).map(f => f.ref!)
  const uploading = files.some(f => !f.ref && !f.error)
  const send = async () => {
    if ((!text.trim() && !ready.length) || sending || uploading) return
    setSending(true)
    try {
      const m = await api.postCollabMessage(room.id, text, ready)
      setMsgs(x => (x.some(y => y.id === m.id) ? x : [...x, m]))
      editDraft(draft, d => ({ text: d.text === text ? '' : d.text, files: d.files.filter(f => !files.some(x => x.n === f.n)) }))
    } catch (e) {
      toast(e instanceof Error ? e.message : '보내지 못했습니다.')
    } finally {
      setSending(false)
    }
  }
  const hide = async (m: CollabMessage) => {
    if (!(await ask('이 메시지를 지울까요? 외부인 화면에서도 지워집니다.'))) return
    try {
      await api.hideCollabMessage(m.id)
      void load()
    } catch (e) {
      toast(e instanceof Error ? e.message : '지우지 못했습니다.')
    }
  }
  const open = async (f: CollabFileRef, inline: boolean) => {
    if (inline && officeKind(f.name, f.mime) && openOffice({ name: f.name, file: async () => { const r = await fetch(await api.collabFileUrl(room.id, f.id, false)); if (!r.ok) throw new Error('파일을 받지 못했습니다.'); return r.blob() } })) return
    const w = inline ? window.open('', '_blank') : null
    if (w) w.opener = null
    try {
      const url = await api.collabFileUrl(room.id, f.id, inline)
      if (w) w.location.href = url
      else window.location.href = url
    } catch (e) {
      w?.close()
      toast(e instanceof Error ? e.message : '파일을 열지 못했습니다.')
    }
  }
  let lastDay = ''
  return (
    <div className={`cl-chat${fill ? ' fill' : ''}`}>
      {guests.some(g => !g.revoked_at) && (
        <p className="cl-online" role="status">
          {online.length ? online.map(g => <span key={g.id} className="cl-online-one"><b>{g.name}</b> <OnlineDot /></span>) : '지금 접속한 외부인이 없습니다.'}
        </p>
      )}
      <div className="cl-msgs" ref={list} onScroll={e => { const t = e.currentTarget; stuck.current = t.scrollHeight - t.scrollTop - t.clientHeight < 60 }}>
        {!msgs.length && <div className="cl-quiet">아직 대화가 없습니다. 여기 쓴 글은 외부인에게 보입니다. 내부 이야기와 금액은 적지 마세요.</div>}
        {msgs.map(m => {
          const day = kst(m.created_at).slice(0, 10)
          const sep = day !== lastDay
          lastDay = day
          const g = m.guest_id ? byGuest.get(m.guest_id) : null
          const mine = m.user_id === me.id
          return (
            <div key={m.id}>
              {sep && <div className="cl-day">{day.replace(/-/g, '.')}</div>}
              <div className={`cl-msg${m.guest_id ? ' guest' : ''}${mine ? ' mine' : ''}`}>
                <div className="cl-who">
                  <b>{g ? g.name : profileName(m.user_id)}</b>
                  {g ? <span className="cl-ext">외부 · {g.org ?? g.role}</span> : null}
                  <time>{kst(m.created_at).slice(11, 16)}</time>
                  {mine && !m.deleted_at && (
                    <button type="button" className="cl-x" aria-label="지우기" onClick={() => void hide(m)}>
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
                <div className={`cl-body${m.deleted_at ? ' gone' : ''}`}>{m.deleted_at ? '삭제된 메시지' : m.body}</div>
                {!m.deleted_at && m.files.length > 0 && (
                  <div className="cl-files">
                    {m.files.map(f => (
                      <span key={f.id} className="cl-file">
                        <Paperclip size={12} />
                        <button type="button" className="cl-name cl-ell" onClick={() => void open(f, true)} title={`${f.name} 열기`}>{f.name}</button>
                        <span className="t-cap">{sizeLabel(f.size)}</span>
                        <button type="button" onClick={() => void open(f, true)} aria-label="보기">
                          <Eye size={12} />
                        </button>
                        <button type="button" onClick={() => void open(f, false)} aria-label="받기">
                          <Download size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {read?.id === m.id && <div className="cl-read">읽음 · {read.names.join(', ')}</div>}
              </div>
            </div>
          )
        })}
      </div>
      {room.closed_at ? (
        <div className="cl-quiet">닫힌 방입니다. 방 설정에서 다시 열 수 있습니다.</div>
      ) : (
        <div className="cl-compose">
          {files.length > 0 && (
            <div className="cl-pending">
              {files.map(f => (
                <span key={f.n} className={`cl-pend${f.error ? ' bad' : ''}`} title={f.error ?? ''}>
                  {f.file.name}
                  {f.error ? ' · 실패' : f.ref ? '' : ` · ${Math.round(f.ratio * 100)}%`}
                  <button type="button" aria-label="빼기" onClick={() => editDraft(draft, d => ({ ...d, files: d.files.filter(x => x.n !== f.n) }))}>
                    <X size={11} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="cl-compose-row">
            {room.drive_folder_id && (
              <>
                <button type="button" className="cl-icon" aria-label="파일 붙이기" onClick={() => pick.current?.click()}>
                  <Paperclip size={14} />
                </button>
                <input
                  ref={pick}
                  type="file"
                  multiple
                  hidden
                  onChange={e => {
                    const picked = [...(e.target.files ?? [])]
                    e.target.value = ''
                    if (picked.length) void upload(picked.slice(0, 10))
                  }}
                />
              </>
            )}
            <textarea
              ref={area}
              className="textarea"
              rows={1}
              value={text}
              maxLength={4000}
              placeholder="외부인에게 보이는 글"
              aria-label="외부인에게 보이는 글"
              title="Enter 보내기 · Shift+Enter 줄바꿈"
              onChange={e => { const v = e.target.value; editDraft(draft, d => ({ ...d, text: v })) }}
              onPaste={e => {
                const picked = [...e.clipboardData.files]
                if (!picked.length) return
                e.preventDefault()
                if (room.drive_folder_id) void upload(picked.slice(0, 10))
                else toast('이 방은 파일을 주고받을 수 없습니다. 프로젝트에 드라이브 폴더를 먼저 연결해 주세요.')
              }}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void send()
                }
              }}
            />
            <button type="button" className="cl-send" aria-label="보내기" disabled={sending || uploading || (!text.trim() && !ready.length)} onClick={() => void send()}>
              <ArrowUp size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
