import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bot, Briefcase, Building2, FileText, FolderKanban, Globe, Hash, HardDrive, ListTodo, Search, User, LayoutGrid, PenLine } from 'lucide-react'
import { useApp } from '../lib/app'
import { useRouter } from '../lib/router'
import { boardHitLink, type BoardHit } from '../lib/boardExtraApi'
import type { AgentInstruction, ChatRoomSummary, Client, Contact, DriveIndexFile, Project, ResearchSummary, Task } from '../lib/types'
import { useOpenDoc } from './DriveFiles'
import { TABS } from './Shell'
import { useMyAgents } from './AgentDesk'
import { runWebSearch } from './WebSearch'
import { nfc, searchScore } from '../lib/nfc'
import { Linkify } from './ui'
import { match as ruleFor } from '../../supabase/functions/agent-chat/quick.ts'
import { ASK_AI, isRuleAnswer, withoutNote } from '../../supabase/functions/agent-chat/ruleNote.ts'
import './AskAi.css'

/**
 * 전체 검색 · 빠른 이동 (Ctrl+K · ⌘K) — 슬랙 '빠른 전환' 참고 (2026-10-22)
 *  - 사람 · 채팅방 · 프로젝트(연번) · 거래처 · 연락처 · 할 일 · 자료 · 메뉴를 한 칸에서 찾고 Enter 로 이동
 *  - 한글 초성으로도 찾음 (예: ㅎㄴ → 한남)
 *  - 띄어 쓴 낱말은 모두 맞는 것을 찾음 ('오브제 견적') · 드라이브 파일은 서버가 전체에서 찾음 (2026-12-31 · lib/nfc.ts searchScore)
 *  - 상단 입력칸 하나로 통합 (2026-10-23): 인트라넷 찾기 + 'AI 총괄에게 묻기' + '구글 · 인터넷 검색'
 *    Enter = 맨 위 결과 · Ctrl+Enter = AI 에게 · Shift+Enter = 인터넷 검색
 *  - AI 에게 지시하면 창을 옮기지 않고 이 검색창 안에서 바로 답을 보여 줌 (대표 지시 2026-10-28)
 */
type Hit = { key: string; group: string; icon: typeof Search; label: string; sub?: string; to: string; score: number; /** 주소 대신 할 일 (드라이브 파일 열기) */ run?: () => void }

let openSet: ((v: boolean) => void) | null = null
let initialQ = ''
export const openCommandPalette = (q = '') => {
  initialQ = q
  openSet?.(true)
}

export function CommandPalette() {
  const { api, profiles, me, bump } = useApp()
  const { navigate } = useRouter()
  const openDoc = useOpenDoc()
  // 팀원은 자기 팀 AI 팀장, 대표는 총괄 (대표 지시 2026-10-28)
  const agents = useMyAgents()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const [data, setData] = useState<{ projects: Project[]; clients: Client[]; contacts: Contact[]; rooms: ChatRoomSummary[]; tasks: Task[]; research: ResearchSummary[] } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  // 검색창 안 AI 답변: 보낸 지시 id → 답이 오면 그 자리에서 보여 줌
  const [ai, setAi] = useState<{ id: string | null; agent: string; name: string; text: string; row?: AgentInstruction; error?: string } | null>(null)
  openSet = setOpen
  const aiDone = !!ai?.row && ai.row.status !== '대기' && ai.row.status !== '진행 중'

  useEffect(() => {
    if (!open || !ai?.id || aiDone) return
    const id = ai.id
    let active = true
    let inFlight = false
    const load = async () => {
      if (!active || inFlight || document.visibilityState !== 'visible') return
      inFlight = true
      try {
        const list = await api.listAgentInstructions(id)
        const row = list.find(i => i.id === id)
        if (active && row) setAi(a => (a && a.id === id ? { ...a, row } : a))
      } catch {
        // 잠깐 끊긴 연결은 다음 실시간 알림이나 주기 조회에서 다시 확인한다.
      } finally {
        inFlight = false
      }
    }
    const off = api.subscribeChanges(['agent_instructions'], load)
    // 열린 검색창에서 답변을 기다리는 동안만 해당 지시 한 건을 확인한다.
    // 다른 탭을 보다가 돌아오면 바로 갱신하고, 중복 요청은 합친다.
    document.addEventListener('visibilitychange', load)
    void load()
    const t = window.setInterval(load, 4000)
    return () => {
      active = false
      off()
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', load)
    }
  }, [api, open, ai?.id, aiDone])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(v => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    if (!open) return
    setQ(initialQ)
    initialQ = ''
    setAi(null)
    setSel(0)
    window.setTimeout(() => input.current?.focus(), 20)
    // 열 때마다 최신으로 (가벼운 목록만)
    void Promise.all([
      api.listProjects().catch(() => []),
      api.listClients().catch(() => []),
      api.listContacts().catch(() => []),
      api.listRooms().catch(() => []),
      api.listTasks().catch(() => []),
      api.listResearch().catch(() => []),
    ]).then(([projects, clients, contacts, rooms, tasks, research]) => setData({ projects, clients, contacts, rooms, tasks, research }))
  }, [open, api])

  // 위클리 보드: 보드 이름 · 보드 안의 글 · 노트 글은 서버에서 찾음
  const [boardHits, setBoardHits] = useState<BoardHit[]>([])
  // 프로젝트 폴더 파일도 서버에서 (파일이 19만 개라 목록을 받아 두고 찾으면 오래된 것이 빠짐 · 2026-12-31)
  const [driveHits, setDriveHits] = useState<{ q: string; rows: DriveIndexFile[] }>({ q: '', rows: [] })
  useEffect(() => {
    const k = q.trim()
    if (!open || k.length < 2) { setBoardHits([]); setDriveHits({ q: '', rows: [] }); return }
    let on = true
    const t = window.setTimeout(() => {
      void api.searchBoards(k).then(h => on && setBoardHits(h), () => on && setBoardHits([]))
      void api.searchDrive(k).then(rows => on && setDriveHits({ q: k, rows }), () => on && setDriveHits({ q: k, rows: [] }))
    }, 250)
    return () => { on = false; window.clearTimeout(t) }
  }, [q, open, api])

  const hits = useMemo(() => {
    const k = q.trim()
    const out: Hit[] = []
    /** names = 그 줄의 이름들 · more = 낱말이 둘 이상일 때 함께 보는 거래처 · 프로젝트 이름 */
    const find = (h: Omit<Hit, 'score'>, names: (string | null | undefined)[], more: (string | null | undefined)[] = []) => {
      const s = searchScore(names, k, more)
      if (s > 0) out.push({ ...h, score: s })
    }
    const add = (h: Omit<Hit, 'score'>, ...names: (string | null | undefined)[]) => find(h, names)
    const clientOf = (id: string | null | undefined) => data?.clients.find(x => x.id === id)?.name
    const projectOf = (id: string | null | undefined) => data?.projects.find(x => x.id === id)
    TABS.filter(t => !t.admin || me.role === 'admin').forEach(t => add({ key: `m${t.key}`, group: '메뉴', icon: LayoutGrid, label: t.label, to: t.path }, t.label, ...(t.keywords ?? [])))
    // 다른 탭 안으로 옮긴 메뉴
    add({ key: 'm-clients', group: '메뉴', icon: LayoutGrid, label: '거래처 · 연락처', sub: '프로젝트', to: '/clients' }, '거래처', '연락처')
    add({ key: 'm-library', group: '메뉴', icon: LayoutGrid, label: '자료실', sub: '보고서 결제', to: '/library' }, '자료실', '리서치')
    if (k) {
      profiles.filter(p => p.active && p.id !== me.id).forEach(p => add({ key: `u${p.id}`, group: '사람', icon: User, label: p.name, sub: [p.title, p.is_agent ? 'AI' : null].filter(Boolean).join(' · '), to: `/chat?dm=${p.id}` }, p.name, p.title))
      data?.rooms.filter(r => !r.members?.length).forEach(r => add({ key: `r${r.id}`, group: '채팅방', icon: Hash, label: r.name, to: `/chat?room=${r.id}` }, r.name))
      data?.projects.forEach(p => find({ key: `p${p.id}`, group: '프로젝트', icon: FolderKanban, label: p.name, sub: [p.code, p.status, p.location].filter(Boolean).join(' · '), to: `/projects?id=${p.id}` }, [p.name, p.code, p.old_code, p.location], [clientOf(p.client_id), p.status]))
      data?.clients.forEach(c => add({ key: `c${c.id}`, group: '거래처', icon: Building2, label: c.name, sub: c.category, to: `/clients?id=${c.id}` }, c.name))
      data?.contacts.forEach(c => find({ key: `ct${c.id}`, group: '연락처', icon: Briefcase, label: c.name, sub: [c.title, clientOf(c.client_id), c.email].filter(Boolean).join(' · '), to: `/clients?view=people&pid=${c.id}` }, [c.name, c.email, c.phone], [clientOf(c.client_id), c.title]))
      data?.tasks.filter(t => t.status !== '완료').forEach(t => find({ key: `t${t.id}`, group: '할 일', icon: ListTodo, label: t.title, sub: [t.due_date, profiles.find(p => p.id === t.assignee_id)?.name].filter(Boolean).join(' · '), to: t.project_id ? `/projects?id=${t.project_id}` : '/projects?view=mine' }, [t.title], [projectOf(t.project_id)?.name, clientOf(projectOf(t.project_id)?.client_id)]))
      // 프로젝트 폴더 파일 (드라이브 자동 동기화 목록)
      // 치는 사이(0.25초)에는 앞 글자로 찾은 것 가운데 이름이 맞는 것만
      for (const f of driveHits.rows) {
        const p = projectOf(f.project_id), s = searchScore([f.name], k, [f.path, p?.name, p?.code, clientOf(p?.client_id)]) || (driveHits.q === k ? 1 : 0)
        if (f.url && s > 0) out.push({ key: `g${f.id}`, group: '드라이브', icon: HardDrive, label: nfc(f.name), sub: [p?.name, nfc(f.path)].filter(Boolean).join(' / '), to: `/projects?id=${f.project_id}`, run: () => openDoc(f.url!), score: s })
      }
      data?.research.forEach(r => find({ key: `d${r.id}`, group: '자료', icon: FileText, label: r.title, sub: [r.kind, r.brand_name].filter(Boolean).join(' · '), to: `/library?id=${r.id}` }, [r.title, r.brand_name], [r.kind]))
    }
    if (k) for (const b of boardHits) out.push({ key: `b${b.kind}${b.id}`, group: '위클리 보드', icon: PenLine, label: b.title, sub: [b.sub, b.snippet].filter(Boolean).join(' · '), to: boardHitLink(b), score: Math.max(searchScore([b.title], k), 0.5) })
    // 찾는 게 없어도 바로 할 수 있는 일: AI 에게 묻기 · 인터넷 검색 (맨 아래, 결과가 없으면 맨 위)
    const raw = q.trim()
    const acts: Hit[] = []
    if (raw)
      agents.forEach((agent, i) =>
        acts.push({ key: i === 0 ? 'act-ai' : `act-ai-${agent.id}`, group: 'AI', icon: Bot, label: `${agent.name}에게 묻기 · 지시`, sub: raw, to: '', score: 0.2, run: () => void askAi(agent.id, agent.name, raw) }),
      )
    // 인트라넷이 AI 없이 바로 답하는 물음이면 맨 위에 (답은 이 창 안에서 봄)
    if (raw && ruleFor(raw)) out.push({ key: 'act-ai-rule', group: '바로 답', icon: ListTodo, label: '인트라넷에서 바로 답 보기', sub: raw, to: '', score: 9, run: () => void askMine(raw) })
    if (raw) acts.push({ key: 'act-web', group: '인터넷', icon: Globe, label: '구글 · 인터넷 검색', sub: raw, to: '', score: 0.1, run: () => runWebSearch(raw) })
    const order = ['메뉴', '사람', '채팅방', '프로젝트', '거래처', '연락처', '할 일', '위클리 보드', '자료', '드라이브', 'AI', '인터넷']
    return [...out.sort((a, b) => b.score - a.score || order.indexOf(a.group) - order.indexOf(b.group)).slice(0, k ? 40 : 12), ...acts]
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, data, boardHits, driveHits, profiles, me, agents])

  useEffect(() => setSel(0), [q])
  // 화살표로 고르면 고른 줄이 늘 보이게
  const listRef = useRef<HTMLDivElement>(null)
  const keyMove = useRef(false)
  useEffect(() => {
    if (!keyMove.current) return
    keyMove.current = false
    listRef.current?.querySelector('.cmdk-item.on')?.scrollIntoView({ block: 'nearest' })
  }, [sel])
  async function askAi(id: string, name: string, text: string) {
    setAi({ id: null, agent: id, name, text })
    setQ('')
    try {
      const insId = await api.instructAgent(id, text)
      bump()
      setAi(a => (a && a.text === text ? { ...a, id: insId } : a))
    } catch (e) {
      setAi(a => (a && a.text === text ? { ...a, error: e instanceof Error ? e.message : '보내지 못했습니다.' } : a))
    }
    window.setTimeout(() => input.current?.focus(), 20)
  }
  async function askMine(text: string) {
    setAi({ id: null, agent: '', name: '내 비서', text })
    setQ('')
    try {
      await askAi((await api.openMyAssistant()).agent_id, '내 비서', text)
    } catch (e) {
      setAi({ id: null, agent: '', name: '내 비서', text, error: e instanceof Error ? e.message : '보내지 못했습니다.' })
    }
  }
  if (!open) return null
  const go = (h: Hit | undefined) => {
    if (!h) return
    // AI 에게: 창을 닫지 않고 아래에 답을 보여 줌
    if (h.key.startsWith('act-ai')) return h.run?.()
    setOpen(false)
    if (h.run) h.run()
    else navigate(h.to)
  }
  return createPortal(
    <div className="scrim cmdk-scrim" onMouseDown={e => e.target === e.currentTarget && setOpen(false)}>
      <div className="cmdk" role="dialog" aria-label="전체 검색 · 빠른 이동">
        <label className="cmdk-input">
          <Search size={16} aria-hidden="true" />
          <input
            ref={input}
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'ArrowDown') (e.preventDefault(), (keyMove.current = true), setSel(s => Math.min(hits.length - 1, s + 1)))
              else if (e.key === 'ArrowUp') (e.preventDefault(), (keyMove.current = true), setSel(s => Math.max(0, s - 1)))
              else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                // 답을 보는 중이면 Enter 는 이어서 묻기
                if (ai && aiDone && !e.ctrlKey && !e.metaKey) go(hits.find(h => h.key === 'act-ai-rule') ?? hits.find(h => h.key.startsWith('act-ai') && h.label.startsWith(ai.name)) ?? hits.find(h => h.key === 'act-ai'))
                else if (e.ctrlKey || e.metaKey) go(hits.find(h => h.key === 'act-ai'))
                else if (e.shiftKey) go(hits.find(h => h.key === 'act-web'))
                else go(hits[sel])
              }
              else if (e.key === 'Escape') setOpen(false)
            }}
            placeholder={ai ? `${ai.name}에게 이어서 묻기 (Enter) · 찾기` : '사람 · 프로젝트 · 파일 찾기, AI 에게 묻기, 인터넷 검색 (초성도 됨)'}
            aria-label="전체 검색"
          />
          <kbd>Esc</kbd>
        </label>
        {ai && !q.trim() ? (
          <div className="cmdk-ai" aria-live="polite">
            <div className="cmdk-ai-q">
              <Bot size={15} aria-hidden="true" />
              <span className="grow">{ai.text}</span>
              <span className="cmdk-group">{ai.name}</span>
            </div>
            <div className="cmdk-ai-a pre">
              {ai.error ? (
                <span className="t-red">{ai.error}</span>
              ) : ai.row?.response ? (
                <>
                  <Linkify text={withoutNote(ai.row.response)} />
                  {isRuleAnswer(ai.row.response) && <div><button type="button" className="ask-ai" onClick={() => void askAi(ai.agent, ai.name, ASK_AI + ai.text)}>AI에게 묻기</button></div>}
                </>
              ) : (
                <span className="cmdk-ai-wait">{ai.name}이(가) 처리하는 중…</span>
              )}
            </div>
            <div className="cmdk-ai-foot">
              <span className="grow">{aiDone ? '이어서 물어보려면 위에 입력 후 Enter' : '닫아도 처리는 계속되고, 답은 알림으로도 옵니다.'}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setOpen(false), navigate('/?agent=1'))}>
                지시 기록
              </button>
            </div>
          </div>
        ) : (
        <div className="cmdk-list" role="listbox" ref={listRef}>
          {hits.length === 0 && <div className="cmdk-empty">{data ? '찾는 결과가 없습니다.' : '불러오는 중…'}</div>}
          {hits.map((h, i) => (
            <button key={h.key} type="button" role="option" aria-selected={i === sel} className={`cmdk-item${i === sel ? ' on' : ''}`} onMouseMove={e => { if (e.movementX || e.movementY) setSel(i) }} onClick={() => go(h)}>
              <h.icon size={15} aria-hidden="true" />
              <span className="cmdk-text">
                <span className="cmdk-label">{h.label}</span>
                {h.sub && <span className="cmdk-sub">{h.sub}</span>}
              </span>
              <span className="cmdk-group">{h.group}</span>
            </button>
          ))}
        </div>
        )}
        <div className="cmdk-foot">↑↓ 고르기 · Enter 이동 · Ctrl+Enter AI 에게 (여기서 바로 답) · Shift+Enter 인터넷 검색 · ? 단축키</div>
      </div>
    </div>,
    document.body,
  )
}
