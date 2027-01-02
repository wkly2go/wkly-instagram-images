import { taskProjects } from './ProjectOptions'
import { isOpenProject } from '../lib/types'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Plus, Search, X } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import { friendlyError } from '../lib/api'
import { todayKey } from '../lib/date'
import { openGmail } from '../lib/links'
import { DIVISIONS, LOG_KINDS, projectBrand, type Client, type Division, type LogKind, type Project, type WorkLog } from '../lib/types'

// 프로젝트 목록 구분 순서: 더위클리 → 아트리어 → 공통 회사운영업무
const DIVISION_ORDER: Division[] = ['TW', 'AR', 'RS']
import { Button, Chip, Field, Modal } from './ui'

interface LogDraft {
  kind: LogKind
  content: string
  counterpart: string
  subject: string
  clientId: string
  projectId: string
  minutes: string
}

const empty = (kind: LogKind = '업무', clientId = '', projectId = ''): LogDraft => ({ kind, content: '', counterpart: '', subject: '', clientId, projectId, minutes: '' })

export const isMail = (k: LogKind) => k === '메일 발신' || k === '메일 수신'

function useLookups() {
  const { api, version } = useApp()
  return useAsync<{ clients: Client[]; projects: Project[] }>(
    async () => {
      const [clients, projects] = await Promise.all([api.listClients(), api.listProjects()])
      return { clients, projects }
    },
    [version],
    { clients: [], projects: [] },
  ).data
}

/** 기록 저장 + (선택) Gmail 작성창 / 메일 발송 승인 요청 */
function useSubmit(date: string | undefined, onDone: () => void, /** 저장한 뒤 · 화면을 새로 읽기 전에 (할 일 완료처럼 함께 바꿀 것) */ after?: (saved: WorkLog) => Promise<string | void>) {
  const { api, bump, toast } = useApp()
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const submit = async (d: LogDraft, mode: 'log' | 'gmail' | 'approval') => {
    if (sending.current) return // Enter 를 두 번 눌러도 한 번만
    const content = d.content.trim() || d.subject.trim()
    if (!content) {
      toast('무엇을 했는지 적어 주세요.')
      return
    }
    // 팝업 차단을 피하려면 클릭 직후 바로 열어야 함
    if (mode === 'gmail') openGmail({ to: d.counterpart, subject: d.subject, body: d.content })
    sending.current = true
    setBusy(true)
    try {
      if (mode === 'approval') {
        await api.createApproval({
          kind: '메일 발송',
          title: d.subject.trim() || content.slice(0, 40),
          content: null,
          target_id: d.clientId || null,
          payload: { to: d.counterpart.trim(), subject: d.subject.trim(), body: d.content.trim() },
        })
        toast('메일 발송 승인을 요청했습니다.')
      } else {
        const saved = await api.saveWorkLog({
          log_date: date ?? todayKey(),
          kind: d.kind,
          content,
          email_counterpart: isMail(d.kind) ? d.counterpart.trim() || null : null,
          email_subject: isMail(d.kind) ? d.subject.trim() || null : null,
          client_id: d.clientId || null,
          project_id: d.projectId || null,
          minutes: d.minutes ? Math.max(0, parseInt(d.minutes, 10) || 0) : null,
        })
        // 일지는 이미 적혔으니, 함께 바꾸는 일이 실패해도 글을 남겨 두 번 적게 하지 않는다
        let more: string | void
        try {
          more = await after?.(saved)
        } catch (e) {
          more = `일지만 적었습니다. 할 일은 바꾸지 못했습니다: ${friendlyError(e)}`
        }
        toast(more || '기록했습니다.')
      }
      bump()
      onDone()
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      sending.current = false
      setBusy(false)
    }
  }
  return { busy, submit }
}

// ---------------------------------------------------------------------
// 검색해서 고르는 칸 (거래처 · 프로젝트)
// ---------------------------------------------------------------------
interface PickItem {
  id: string
  label: string
  sub?: string
  /** 보이지 않지만 찾아지는 말 (예전 번호) */
  find?: string
  group?: string
  /** 묶음 안 작은 구분 (예: 더위클리 · 아트리어 · 공통 회사운영업무) */
  section?: { key: string; label: string; color: string; order: number }
}

const norm = (s: string) => s.toLowerCase().replace(/[\s·.,()[\]'"‘’“”_-]/g, '')

export function SearchPick({ items, value, onChange, placeholder, label, groups, onCreate }: { items: PickItem[]; value: string; onChange: (id: string) => void; placeholder: string; label: string; groups?: string[]; /** 찾는 게 없을 때 새로 만들기 (새 id 를 돌려줌) */ onCreate?: (name: string) => Promise<string | null> }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const [creating, setCreating] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // 목록은 화면 안에서 공간이 넓은 쪽(위 · 아래)으로 펼치고, 높이도 남은 공간에 맞춤 (2026-10-29 "아래로 잘리는 문제")
  const [place, setPlace] = useState<{ up: boolean; max: number }>({ up: false, max: 300 })
  useLayoutEffect(() => {
    if (!open || !box.current) return
    const fit = () => {
      const r = box.current!.getBoundingClientRect()
      const below = window.innerHeight - r.bottom - 12
      const above = r.top - 12
      const up = below < 240 && above > below
      setPlace({ up, max: Math.max(140, Math.min(320, up ? above : below)) })
    }
    fit()
    window.addEventListener('resize', fit)
    window.addEventListener('scroll', fit, true)
    return () => {
      window.removeEventListener('resize', fit)
      window.removeEventListener('scroll', fit, true)
    }
  }, [open])
  const selected = items.find(i => i.id === value)
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  }, [open])
  const list = useMemo(() => {
    const k = norm(q)
    const hit = k ? items.filter(i => norm(i.label).includes(k) || (i.sub && norm(i.sub).includes(k)) || (i.find && norm(i.find).includes(k))) : items
    const order = groups ?? []
    return [...hit].sort((a, b) => order.indexOf(a.group ?? '') - order.indexOf(b.group ?? '') || (a.section?.order ?? 0) - (b.section?.order ?? 0))
  }, [items, q, groups])
  // 묶음 접기: 검색 중이 아니면 완료 · 보류 묶음은 접어 둠
  const [userFold, setUserFold] = useState<Record<string, boolean>>({})
  const folded = useMemo(() => {
    const f = new Set<string>()
    for (const g of groups ?? []) {
      const def = !q.trim() && (g === '완료' || g === '보류')
      if (userFold[g] ?? def) f.add(g)
    }
    return f
  }, [groups, userFold, q])
  const toggle = (g: string) => setUserFold(m => ({ ...m, [g]: !folded.has(g) }))
  const groupCount = useMemo(() => {
    const m = new Map<string, number>()
    for (const it of list) m.set(it.group ?? '', (m.get(it.group ?? '') ?? 0) + 1)
    return m
  }, [list])
  // 접힌 묶음은 머리만 남김
  const shown = useMemo(() => list.filter((it, i) => !folded.has(it.group ?? '') || i === 0 || list[i - 1].group !== it.group), [list, folded])
  const pick = (id: string) => {
    onChange(id)
    setQ('')
    setOpen(false)
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setHi(h => Math.min(h + 1, shown.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHi(h => Math.max(h - 1, 0))
    } else if (e.key === 'Enter' && open && shown[hi] && !folded.has(shown[hi].group ?? '')) {
      e.preventDefault()
      pick(shown[hi].id)
    } else if (e.key === 'Escape') setOpen(false)
  }
  return (
    <div className="pick" ref={box}>
      {selected && !open ? (
        <button type="button" className="pick-chosen" onClick={() => setOpen(true)} title={`${label} 바꾸기`}>
          <span className="truncate">{selected.label}</span>
          <span
            className="pick-x"
            role="button"
            aria-label={`${label} 지우기`}
            onClick={e => {
              e.stopPropagation()
              onChange('')
            }}
          >
            <X size={12} />
          </span>
        </button>
      ) : (
        <label className="pick-input">
          <Search size={13} aria-hidden="true" />
          <input
            className="input"
            value={q}
            placeholder={placeholder}
            autoFocus={open && !!selected}
            onFocus={() => setOpen(true)}
            onChange={e => {
              setQ(e.target.value)
              setHi(0)
              setOpen(true)
            }}
            onKeyDown={onKey}
            aria-label={`${label} 검색`}
          />
        </label>
      )}
      {open && (
        <div className="pick-list" role="listbox" aria-label={label} style={place.up ? { top: 'auto', bottom: 'calc(100% + 4px)', maxHeight: place.max } : { bottom: 'auto', top: 'calc(100% + 4px)', maxHeight: place.max }}>
          {list.length === 0 && <div className="pick-empty">{q.trim() ? `'${q}' 검색 결과가 없습니다.` : `등록된 ${label}이(가) 없습니다.`}</div>}
          {onCreate && q.trim() && !items.some(i => norm(i.label) === norm(q)) && (
            <button
              type="button"
              className="pick-item pick-create"
              disabled={creating}
              onMouseDown={e => e.preventDefault()}
              onClick={async () => {
                setCreating(true)
                try {
                  const id = await onCreate(q.trim())
                  if (id) pick(id)
                } finally {
                  setCreating(false)
                }
              }}
            >
              <Plus size={13} aria-hidden="true" />
              <span className="truncate grow">'{q.trim()}' 새 {label}(으)로 추가</span>
            </button>
          )}
          {shown.slice(0, 80).map((it, i) => {
            const head = it.group && (i === 0 || shown[i - 1].group !== it.group)
            const g = it.group ?? ''
            return (
              <div key={it.id}>
                {head && (
                  // 묶음 머리: 이름 · 개수 · 접기 (완료 · 보류는 처음에 접힘)
                  <button type="button" className={`pick-group g${(groups ?? []).indexOf(g)}`} onMouseDown={e => e.preventDefault()} onClick={() => toggle(g)} aria-expanded={!folded.has(g)}>
                    <span>{folded.has(g) ? '▸' : '▾'}</span>
                    <span className="grow">{g}</span>
                    <span className="pick-count">{groupCount.get(g) ?? 0}</span>
                  </button>
                )}
                {!folded.has(g) && it.section && (head || shown[i - 1].section?.key !== it.section.key) && (
                  <div className="pick-section" style={{ borderColor: it.section.color, color: it.section.color }}>
                    {it.section.label}
                    <span className="pick-count">{shown.filter(x => x.group === it.group && x.section?.key === it.section!.key).length}</span>
                  </div>
                )}
                {!folded.has(g) && (
                  <button
                    type="button"
                    role="option"
                    aria-selected={it.id === value}
                    className={`pick-item ${i === hi ? 'hi' : ''} ${it.id === value ? 'on' : ''}`}
                    onMouseEnter={() => setHi(i)}
                    onClick={() => pick(it.id)}
                  >
                    {it.section && <i className="pick-dot" style={{ background: it.section.color }} aria-hidden="true" />}
                    <span className="truncate grow">{it.label}</span>
                    {it.sub && <span className="t-cap truncate">{it.sub}</span>}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** 프로젝트 묶음: 진행 중(진행 · 기획) · NIC(계약 전) · 보류 · 완료 */
const PROJECT_GROUPS = ['진행 중', 'NIC · 계약 전', '완료', '보류']
const projectGroup = (p: Project) => (isOpenProject(p) ? '진행 중' : p.status === 'NIC' ? 'NIC · 계약 전' : p.status)

/** 업무 내용에서 프로젝트 · 거래처 찾기: 이름이 통째로 들어 있거나, 이름의 주요 단어가 들어 있으면 연결 */
export function guessLinks(text: string, projects: Project[], clients: Client[]): { projectId?: string; clientId?: string } {
  const t = norm(text)
  if (t.length < 2) return {}
  const words = (name: string) => name.split(/[\s·.,()[\]'"‘’“”_/-]+/).map(norm).filter(w => w.length >= 2)
  const score = (name: string) => {
    const n = norm(name)
    if (n.length >= 2 && t.includes(n)) return 100 + n.length
    const ws = words(name)
    const hit = ws.filter(w => t.includes(w))
    // 긴 단어 하나(3자 이상) 또는 단어 두 개 이상이 맞을 때만
    if (hit.length >= 2) return 50 + hit.join('').length
    if (hit.length === 1 && hit[0].length >= 3) return 20 + hit[0].length
    return 0
  }
  const live = projects.filter(p => p.status !== '완료' && p.status !== 'NIC')
  let best: { p: Project; s: number } | null = null
  for (const p of live) {
    const s = score(p.name)
    if (s > 0 && (!best || s > best.s)) best = { p, s }
  }
  let client: Client | null = null
  let cs = 0
  for (const c of clients) {
    const s = score(c.name)
    if (s > cs) {
      cs = s
      client = c
    }
  }
  if (best) return { projectId: best.p.id, clientId: best.p.client_id ?? client?.id }
  if (client) {
    const theirs = live.filter(p => p.client_id === client!.id)
    return { clientId: client.id, projectId: theirs.length === 1 ? theirs[0].id : undefined }
  }
  return {}
}

/** 프로젝트 검색해서 고르기 (업무 일지 · 개인 업무의 할 일 쓰기가 같이 씀) */
export function ProjectPick({ projects, clients = [], value, onChange }: { projects: Project[]; clients?: Client[]; value: string; onChange: (id: string) => void }) {
  return (
    <SearchPick
      label="프로젝트"
      placeholder="프로젝트 검색"
      value={value}
      groups={PROJECT_GROUPS}
      onChange={onChange}
      items={taskProjects(projects, value).map(p => {
        const dv = projectBrand(p)
        const client = clients.find(c => c.id === p.client_id)?.name
        return { id: p.id, label: p.name, sub: [p.code, client].filter(Boolean).join(' · ') || undefined, group: projectGroup(p), section: { key: dv, label: DIVISIONS[dv].full, color: DIVISIONS[dv].color, order: DIVISION_ORDER.indexOf(dv) } }
      })}
    />
  )
}

function Selects({ d, set, clients, projects }: { d: LogDraft; set: (p: Partial<LogDraft>) => void; clients: Client[]; projects: Project[] }) {
  const { api, toast, bump } = useApp()
  const addClient = async (name: string) => {
    try {
      const c = await api.saveClient({ name, category: '클라이언트' })
      bump()
      toast(`'${name}' 거래처를 추가했습니다.`)
      return c.id
    } catch (e) {
      toast(friendlyError(e))
      return null
    }
  }
  return (
    <>
      <SearchPick
        label="거래처"
        placeholder="거래처 검색"
        value={d.clientId}
        onChange={id => set({ clientId: id })}
        onCreate={addClient}
        items={clients.map(c => ({ id: c.id, label: c.name, sub: c.category }))}
      />
      <ProjectPick
        projects={projects}
        clients={clients}
        value={d.projectId}
        onChange={id => {
          const p = projects.find(x => x.id === id)
          // 프로젝트를 고르면 그 거래처도 함께
          set({ projectId: id, ...(p?.client_id && !d.clientId ? { clientId: p.client_id } : {}) })
        }}
      />
    </>
  )
}

/** 업무 내용을 쓰는 동안 프로젝트 · 거래처를 자동으로 연결 (직접 고르면 그대로 둠) */
function useAutoLink(d: LogDraft, set: (p: Partial<LogDraft>) => void, projects: Project[], clients: Client[]) {
  const manual = useRef({ project: false, client: false })
  const [auto, setAuto] = useState<{ project: boolean; client: boolean }>({ project: false, client: false })
  useEffect(() => {
    const id = window.setTimeout(() => {
      const g = guessLinks(`${d.content} ${d.subject}`, projects, clients)
      const patch: Partial<LogDraft> = {}
      const next = { ...auto }
      if (!manual.current.project && g.projectId && g.projectId !== d.projectId) {
        patch.projectId = g.projectId
        next.project = true
      }
      if (!manual.current.client && g.clientId && g.clientId !== d.clientId) {
        patch.clientId = g.clientId
        next.client = true
      }
      if (Object.keys(patch).length) {
        set(patch)
        setAuto(next)
      }
    }, 350)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.content, d.subject, projects, clients])
  // 사람이 고르면 자동 연결을 멈춤
  const setManual = (p: Partial<LogDraft>) => {
    if ('projectId' in p) manual.current.project = true
    if ('clientId' in p) manual.current.client = true
    setAuto({ project: false, client: false })
    set(p)
  }
  const reset = () => {
    manual.current = { project: false, client: false }
    setAuto({ project: false, client: false })
  }
  return { setManual, reset, auto: auto.project || auto.client }
}

/** 업무 일지 화면 하단: 채팅처럼 쓰는 입력줄 */
export function LogComposer({ date, initialClientId = '', initialText = '', hint, onText, after, note }: {
  /** 없으면 적는 순간의 오늘 */
  date?: string
  initialClientId?: string
  /** 할 일로 쓰다가 넘어온 글 */
  initialText?: string
  /** 빈 칸 둘째 줄에 흐리게 보일 안내 */
  hint?: string
  onText?: (text: string) => void
  after?: (saved: WorkLog) => Promise<string | void>
  /** 입력 칸 아래 한 줄 */
  note?: ReactNode
}) {
  const { clients, projects } = useLookups()
  const [d, setD] = useState<LogDraft>(() => ({ ...empty('업무', initialClientId), content: initialText }))
  const set = (p: Partial<LogDraft>) => {
    setD(prev => ({ ...prev, ...p }))
    if (p.content !== undefined) onText?.(p.content)
  }
  const link = useAutoLink(d, set, projects, clients)
  const { busy, submit } = useSubmit(date, () => {
    setD(prev => empty(prev.kind))
    onText?.('')
    link.reset()
  }, after)
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit(d, 'log')
    }
  }
  return (
    // ① 내용 ② 종류 · 분 · 거래처 · 프로젝트 · 기록 한 줄 (2027-01-01 대표 '아이콘의 위치를 옮겨서 화면 구성을 깔끔하게' — 개인 업무의 할 일 쓰기와 같은 차례)
    <div className="col gap-6 log-composer">
      {isMail(d.kind) && (
        <div className="row wrap">
          <input className="input grow" placeholder={d.kind === '메일 발신' ? '받는 사람 이메일' : '보낸 사람 이메일'} value={d.counterpart} onChange={e => set({ counterpart: e.target.value })} />
          <input className="input grow" placeholder="메일 제목" value={d.subject} onChange={e => set({ subject: e.target.value })} />
        </div>
      )}
      <textarea
        className="textarea log-text"
        rows={2}
        placeholder={hint ? `무엇을 했나요? (Enter 기록)\n${hint}` : '무엇을 했나요? (Enter 기록)'}
        value={d.content}
        onChange={e => set({ content: e.target.value })}
        onKeyDown={onKey}
        aria-label="기록 내용"
      />
      <div className="log-bar">
        <select className="select log-kind" value={d.kind} onChange={e => set({ kind: e.target.value as LogKind })} aria-label="기록 종류">
          {LOG_KINDS.map(k => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </select>
        <input className="input log-min" inputMode="numeric" placeholder="분" value={d.minutes} onChange={e => set({ minutes: e.target.value.replace(/\D/g, '') })} aria-label="소요 시간(분)" title="걸린 시간(분)" />
        <Selects d={d} set={link.setManual} clients={clients} projects={projects} />
        {d.kind === '메일 발신' && (
          <Button kind="outline" size="sm" disabled={busy} onClick={() => submit(d, 'gmail')} title="Gmail 작성창을 열고 기록도 남깁니다">
            Gmail
          </Button>
        )}
        <Button size="sm" disabled={busy || !d.content.trim()} onClick={() => submit(d, 'log')}>
          기록
        </Button>
      </div>
      {link.auto && (d.projectId || d.clientId) && <span className="auto-link t-cap">업무 내용으로 자동 연결했습니다. 다르면 위에서 바꾸세요.</span>}
      {note}
    </div>
  )
}

/** 빠른 기록 창(PiP·팝업)용 세로 폼 */
export function QuickLogForm() {
  const { clients, projects } = useLookups()
  const [d, setD] = useState<LogDraft>(() => empty())
  const set = (p: Partial<LogDraft>) => setD(prev => ({ ...prev, ...p }))
  const link = useAutoLink(d, set, projects, clients)
  const { busy, submit } = useSubmit(undefined, () => {
    setD(prev => empty(prev.kind))
    link.reset()
  })
  return (
    <div className="col gap-10">
      <div className="chips" role="group" aria-label="기록 종류">
        {LOG_KINDS.slice(0, 5).map(k => (
          <Chip key={k} active={d.kind === k} onClick={() => set({ kind: k })}>
            {k}
          </Chip>
        ))}
      </div>
      {isMail(d.kind) && (
        <>
          <Field label={d.kind === '메일 발신' ? '받는 사람' : '보낸 사람'}>
            <input className="input" value={d.counterpart} onChange={e => set({ counterpart: e.target.value })} placeholder="name@example.com" />
          </Field>
          <Field label="제목">
            <input className="input" value={d.subject} onChange={e => set({ subject: e.target.value })} />
          </Field>
        </>
      )}
      <Field label={isMail(d.kind) ? '내용 메모' : '무엇을 했나요?'}>
        <textarea
          className="textarea"
          rows={3}
          value={d.content}
          onChange={e => set({ content: e.target.value })}
          onKeyDown={e => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(d, 'log')
          }}
          placeholder="Ctrl+Enter 로 바로 기록"
        />
      </Field>
      <div className="row">
        <Selects d={d} set={link.setManual} clients={clients} projects={projects} />
      </div>
      {link.auto && (d.projectId || d.clientId) && <span className="auto-link t-cap">업무 내용으로 자동 연결했습니다.</span>}
      <div className="row">
        <input className="input" style={{ width: 90 }} inputMode="numeric" placeholder="소요(분)" value={d.minutes} onChange={e => set({ minutes: e.target.value.replace(/\D/g, '') })} aria-label="소요 시간(분)" />
        <span className="grow" />
      </div>
      <div className="row">
        {d.kind === '메일 발신' && (
          <>
            <Button kind="outline" className="grow" disabled={busy} onClick={() => submit(d, 'gmail')}>
              Gmail로 작성
            </Button>
            <Button kind="yellow" className="grow" disabled={busy} onClick={() => submit(d, 'approval')}>
              승인 요청
            </Button>
          </>
        )}
        <Button className="grow" disabled={busy} onClick={() => submit(d, 'log')}>
          기록
        </Button>
      </div>
    </div>
  )
}

/** 업무 기록 고치기 (쓴 사람 · 관리자) */
export function LogEdit({ l, onClose }: { l: WorkLog; onClose: () => void }) {
  const { api } = useApp()
  const { busy, run } = useAction()
  const [content, setContent] = useState(l.content)
  const [minutes, setMinutes] = useState(l.minutes ? String(l.minutes) : "")
  const save = async () => {
    if (!content.trim()) return
    const ok = await run(() => api.saveWorkLog({ id: l.id, content: content.trim(), minutes: minutes ? Number(minutes) : null }), "고쳤습니다.")
    if (ok) onClose()
  }
  return (
    <Modal
      title="업무 기록 수정"
      onClose={onClose}
      actions={
        <>
          <Button kind="ghost" onClick={onClose}>
            취소
          </Button>
          <Button disabled={busy || !content.trim()} onClick={save}>
            저장
          </Button>
        </>
      }
    >
      <Field label="내용">
        <textarea className="textarea" rows={5} value={content} onChange={(e) => setContent(e.target.value)} />
      </Field>
      <Field label="걸린 시간 (분)">
        <input className="input" type="number" min={0} value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </Field>
    </Modal>
  )
}
