// 위클리 보드 '외부인과 공유' (2026-12-31 대표 '인트라넷 외부인 연결 … 위클리보드 공유하고 채팅기능 사용')
//  - BoardShare: 창 하나에서 프로젝트 고르기(없을 때만) → 방 · 권한 → 이름 적고 링크 만들기 → 복사. 들어온 사람 · 새 링크 · 공유 끄기도 여기서
//  - BoardChat: 공유한 보드 옆의 외부 대화 칸 (휴대폰은 아래에서 올라오는 칸) — 프로젝트 화면의 대화와 같은 부품
//  - 외부인에게 보이는 것은 그 보드의 그림과 그 방의 대화뿐. 노트 · 댓글 · 지난 모습은 열지 않음
import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, UserPlus, X } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import type { CollabBoardRoom } from '../lib/collabApi'
import { collabCompany, freshLink, NEW_ROOM_TITLE } from '../lib/collabStaff'
import type { CollabGuest, CollabLink, CollabRoom, Project } from '../lib/types'
import { ask } from './Ask'
import { CollabChat } from './CollabChat'
import { EMPTY_INVITE, GuestLine, InviteFields, LinkBox } from './CollabInvite'
import { ProjectOptions, projectOptionLabel, taskProjects } from './ProjectOptions'
import { Button, Field, Modal } from './ui'
import './BoardShare.css'

export interface ShareBoard { id: string; title: string; project_id: string | null; /** 처음에 고를 방 (보드 옆 대화에서 보던 방) */ room?: string }
const NEW = 'new'
const oops = (e: unknown, or: string) => (e instanceof Error && e.message ? e.message : or)

export function BoardShare({ board, over = false, onClose, onChange, onProject }: { board: ShareBoard; /** 넓게 펼친 보드 위에서 열 때 */ over?: boolean; onClose: () => void; onChange?: () => void; /** 공통 보드를 프로젝트로 옮긴 뒤 */ onProject?: (projectId: string) => void }) {
  const { api, toast } = useApp()
  const [projectId, setProjectId] = useState(board.project_id)
  const projects = useAsync(() => api.listProjects(), [api], [] as Project[])
  const project = projects.data.find(p => p.id === projectId) ?? null
  return (
    <Modal title="외부인과 공유" over={over} onClose={onClose}>
      <div className="bshare">
        <p className="bshare-board"><b>{board.title}</b>{project && <span>{projectOptionLabel(project)}</span>}</p>
        {!projectId ? (
          <PickProject board={board} projects={projects.data} onDone={id => { setProjectId(id); onProject?.(id); onChange?.() }} />
        ) : !project ? (
          <p className="cli-dim" role="status">{projects.loading ? '불러오는 중입니다.' : '프로젝트를 불러오지 못했습니다. 창을 닫고 다시 열어 주세요.'}</p>
        ) : (
          <ShareRoom board={board} project={project} toast={toast} onChange={onChange} />
        )}
      </div>
    </Modal>
  )
}

/** 공통 보드: 외부 협업방이 프로젝트마다 있어 먼저 프로젝트로 옮김 */
function PickProject({ board, projects, onDone }: { board: ShareBoard; projects: Project[]; onDone: (id: string) => void }) {
  const { api, toast } = useApp()
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (!to || busy) return
    setBusy(true)
    try { await api.moveBoardToProject(board.id, to); onDone(to) } catch (e) { toast(oops(e, '옮기지 못했습니다.')); setBusy(false) }
  }
  return (
    <>
      <p className="cli-dim">어느 프로젝트의 외부인인지 먼저 골라 주세요. 이 보드는 고른 프로젝트로 옮겨집니다.</p>
      <Field label="프로젝트">
        <select className="input" value={to} onChange={e => setTo(e.target.value)} aria-label="프로젝트">
          <option value="">프로젝트를 골라 주세요</option>
          <ProjectOptions projects={taskProjects(projects)} />
        </select>
      </Field>
      <div className="cli-row"><Button kind="primary" onClick={() => void go()} disabled={!to || busy}>{busy ? '옮기는 중…' : '이 프로젝트로 옮기고 계속'}</Button></div>
    </>
  )
}

function ShareRoom({ board, project, toast, onChange }: { board: ShareBoard; project: Project; toast: (m: string) => void; onChange?: () => void }) {
  const { api } = useApp()
  const [tick, setTick] = useState(0)
  const { data, loading, error } = useAsync(async () => {
    const [all, shared] = await Promise.all([api.listCollab(project.id), api.listBoardRooms(board.id)])
    return { rooms: all.rooms.filter(r => !r.closed_at), guests: all.guests, shared }
  }, [api, project.id, board.id, tick], { rooms: [] as CollabRoom[], guests: [] as CollabGuest[], shared: [] as CollabBoardRoom[] })
  const [picked, setPicked] = useState<string | null>(board.room ?? null)
  // 고르지 않았으면: 이미 공유한 방 → 첫 방 → 새 방
  const roomId = picked ?? data.shared[0]?.room.id ?? data.rooms[0]?.id ?? NEW
  const room = data.rooms.find(r => r.id === roomId) ?? null
  // 처음 정해진 방에 붙박음 — 공유를 바꾸면 목록 차례가 달라져, 그대로 두면 창이 다른 방으로 넘어감
  useEffect(() => { if (!picked && room) setPicked(room.id) }, [picked, room])
  const share = data.shared.find(s => s.room.id === roomId) ?? null
  const guests = room ? data.guests.filter(g => g.room_id === room.id && !g.revoked_at) : []
  const { data: links } = useAsync(() => (room && guests.length ? api.listCollabLinks(room.id).catch(() => null) : Promise.resolve(null)), [api, room?.id, guests.length, tick], null as CollabLink[] | null)
  const [name, setName] = useState(NEW_ROOM_TITLE)
  const [edit, setEdit] = useState(true)
  const [v, setV] = useState(EMPTY_INVITE)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [made, setMade] = useState<{ guest: string; token: string; room: CollabRoom } | null>(null)
  const canEdit = share ? share.can_edit : edit
  const reload = () => { setTick(t => t + 1); onChange?.() }
  const run = async (job: () => Promise<void>, or: string) => {
    if (busy) return
    setBusy(true)
    try { await job() } catch (e) { toast(oops(e, or)); setTick(t => t + 1) } finally { setBusy(false) }
  }
  /** 방(없으면 만듦)에 이 보드를 공유. 만든 방은 골라 두어, 뒤에서 막혀 다시 눌러도 방이 두 개 생기지 않음 */
  const ready = async (): Promise<CollabRoom> => {
    let r = room
    if (!r) {
      if (!name.trim()) throw new Error('방 이름을 적어 주세요.')
      const got = await api.createCollabRoom(project.id, name.trim())
      r = got.room
      setPicked(r.id)
      if (got.folder_error) toast('방은 만들었지만 드라이브 폴더를 만들지 못해 파일은 아직 주고받을 수 없습니다.')
    }
    if (!share) await api.setCollabBoard(r.id, board.id, true, edit)
    return r
  }
  const invite = () => run(async () => {
    if (!v.name.trim()) throw new Error('이름을 적어 주세요.')
    const r = await ready()
    const got = await api.inviteCollabGuest(r.id, { ...v, name: v.name.trim(), org: v.org.trim() || undefined })
    setMade({ guest: got.guest.name, token: got.token, room: r })
    setV({ ...EMPTY_INVITE, org: v.org, role: v.role, days: v.days })
    setAdding(false)
    reload()
  }, '링크를 만들지 못했습니다.')
  const relink = async (g: CollabGuest) => {
    if (!room) return
    try {
      const wasShared = !!share
      if (!wasShared) await ready()
      const r = await freshLink(api, g)
      setMade({ guest: g.name, token: r.token, room })
      if (r.extended) toast('접속 기간을 30일 늘렸습니다.')
      reload()
    } catch (e) { toast(oops(e, '링크를 만들지 못했습니다.')) }
  }
  const mode = (to: boolean) => {
    if (!share || !room) return setEdit(to)
    void run(async () => { await api.setCollabBoard(room.id, board.id, true, to); toast(to ? '외부인도 함께 고칠 수 있습니다.' : '외부인은 보기만 할 수 있습니다.'); reload() }, '바꾸지 못했습니다.')
  }
  const only = () => run(async () => { await ready(); toast('이 방에 보드를 공유했습니다.'); reload() }, '공유하지 못했습니다.')
  const off = async () => {
    if (!room || !(await ask(`'${board.title}' 보드를 '${room.title}'에서 내릴까요? 외부인 화면에서 바로 사라지고, 대화는 그대로 남습니다.`))) return
    await run(async () => { await api.setCollabBoard(room.id, board.id, false); setMade(null); toast('이 보드 공유를 껐습니다.'); reload() }, '끄지 못했습니다.')
  }
  if (error && !data.rooms.length) return <p className="cli-dim" role="alert">외부 협업방을 불러오지 못했습니다. 창을 닫고 다시 열어 주세요.</p>
  if (loading && !data.rooms.length && !made) return <p className="cli-dim" role="status">불러오는 중입니다.</p>
  const form = !made && (adding || !guests.length || !share)
  return (
    <>
      {made && <LinkBox guest={made.guest} token={made.token} company={collabCompany(made.room, project)} room={made.room.title} board={board.title} />}
      {data.rooms.length > 0 ? (
        <Field label="함께 볼 방">
          <select className="input" value={roomId} disabled={busy} onChange={e => { setPicked(e.target.value); setMade(null); setAdding(false) }} aria-label="함께 볼 방">
            {data.rooms.map(r => <option key={r.id} value={r.id}>{r.title}{data.shared.some(s => s.room.id === r.id) ? ' · 공유 중' : ''}</option>)}
            <option value={NEW}>새 방 만들기</option>
          </select>
        </Field>
      ) : null}
      {!room && (
        <Field label="방 이름 (외부인에게 보임)">
          <input className="input" value={name} maxLength={80} onChange={e => setName(e.target.value)} aria-label="방 이름" />
        </Field>
      )}
      <div className="cli-chips" role="group" aria-label="보드 권한">
        <span>권한</span>
        <button type="button" className={`chip ${canEdit ? 'active' : ''}`} aria-pressed={canEdit} disabled={busy} onClick={() => mode(true)}>함께 고치기</button>
        <button type="button" className={`chip ${canEdit ? '' : 'active'}`} aria-pressed={!canEdit} disabled={busy} onClick={() => mode(false)}>보기만</button>
      </div>
      {guests.length > 0 && (
        <section className="bshare-people" aria-label="이 방의 외부인">
          <p className="bshare-h">{share ? `함께 보는 외부인 ${guests.length}명` : `이 방의 외부인 ${guests.length}명도 이 보드를 보게 됩니다`}</p>
          {guests.map(g => <GuestLine key={g.id} guest={g} links={links} onRelink={relink} />)}
        </section>
      )}
      {form && (
        <section className="bshare-new" aria-label="새로 초대">
          <p className="bshare-h">누구에게 보내나요?</p>
          <InviteFields value={v} onChange={setV} autoFocus={!guests.length} onEnter={() => void invite()} />
        </section>
      )}
      <div className="cli-row bshare-foot">
        {form ? <Button kind="primary" onClick={() => void invite()} disabled={busy}>{busy ? '만드는 중…' : '링크 만들기'}</Button> : <Button kind="outline" onClick={() => { setMade(null); setAdding(true) }}><UserPlus size={13} /> 한 명 더 초대</Button>}
        {room && !share && guests.length > 0 && <Button kind="outline" onClick={() => void only()} disabled={busy}>이 방 사람에게만 공유</Button>}
        {share && <Button kind="ghost" onClick={() => void off()} disabled={busy}>공유 끄기</Button>}
      </div>
      {form && <p className="cli-dim">외부인은 이 보드의 그림과 이 방의 대화만 봅니다. 노트, 댓글, 지난 모습은 보이지 않습니다.</p>}
    </>
  )
}

/** 보드 옆 외부 대화 칸 */
export function BoardChat({ rooms, unread, phone, onRead, onManage, onClose }: { rooms: CollabBoardRoom[]; unread: Record<string, number>; phone: boolean; onRead: () => void; onManage: (roomId: string) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<string | null>(null)
  // 고르기 전에는 안 읽은 글이 있는 방부터 (열 때 한 번)
  const first = useRef((rooms.find(r => unread[r.room.id]) ?? rooms[0])?.room.id)
  const now = rooms.find(r => r.room.id === (picked ?? first.current)) ?? rooms[0]
  const lift = useKeyboardLift(phone)
  if (!now) return null
  return (
    <aside className={`bchat${phone ? ' sheet' : ''}`} style={lift ? { bottom: lift.up, maxHeight: lift.room } : undefined} aria-label="외부 대화" onClick={e => e.stopPropagation()}>
      <div className="bchat-head">
        {rooms.length > 1 ? (
          <span className="bchat-pick">
            <ArrowLeftRight size={13} aria-hidden="true" />
            <select className="input" value={now.room.id} onChange={e => setPicked(e.target.value)} aria-label="외부 협업방 고르기">
              {rooms.map(r => <option key={r.room.id} value={r.room.id}>{r.room.title}{unread[r.room.id] ? ` · 새 글 ${unread[r.room.id]}` : ''}</option>)}
            </select>
          </span>
        ) : <b>{now.room.title}</b>}
        <button type="button" className="cl-mini" onClick={() => onManage(now.room.id)}>공유 관리</button>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="외부 대화 접기" title="외부 대화 접기"><X size={15} /></button>
      </div>
      <CollabChat key={now.room.id} room={now.room} fill onRead={onRead} />
    </aside>
  )
}

/** 휴대폰 자판이 올라온 만큼 칸을 올리고, 남은 높이 안으로 줄임 (아이폰은 화면 높이가 줄지 않아 쓰는 칸이 자판 뒤로, 머리는 화면 위로 숨음) */
function useKeyboardLift(on: boolean): { up: number; room: number } | null {
  const [lift, setLift] = useState<{ up: number; room: number } | null>(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!on || !vv) return setLift(null)
    const fit = () => { const up = Math.round(window.innerHeight - vv.height - vv.offsetTop); setLift(up > 0 ? { up, room: Math.max(160, Math.round(vv.height) - 8) } : null) }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit) }
  }, [on])
  return lift
}
