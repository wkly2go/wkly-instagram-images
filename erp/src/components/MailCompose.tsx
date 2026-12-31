// 메일 쓰기 창 (2026-12-31 '인트라넷에서 메일 보내기') — 쓰기 → 보내기 전 확인 → 5초 → 보냄. 여는 곳은 lib/mailCompose.ts openCompose
//  받는 사람 · 제목 · 인사말 · 서명은 채워 두고, 사람은 고르고 확인만 함. 쓴 것은 저절로 임시 저장
//  나가는 것은 확인 화면에서 사람이 '보내기'를 누른 것만 — 예약 · 저절로 보내는 길을 붙이지 말 것
import { useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { friendlyError } from '../lib/api'
import { useApp, useAsync } from '../lib/app'
import { gmailComposeUrl } from '../lib/links'
import { closeCompose, openCompose, type ComposeOpts } from '../lib/mailCompose'
import { MAIL_FROM, MAIL_NAMES, MAX_FILES, STARTERS, UNDO_SECONDS, defaultSign, fillStarter, fillTemplate, fromName, greet, hhmm, isOwnAddr, mailCompanyOf, mailCompanyOfClient, mailProblem, mmdd, parseAddrs, replySubject, seenKeys, starterOfFile, swapCompany, swapPrefix, uniqueAddrs, withPrefix, type FillCtx, type MailCompany, type MailDraft, type MailFileCheck, type MailFileRef, type MailOut, type MailResult } from '../lib/mailRules'
import { gmailThreadUrl, mailSubjectPrefix, type Client, type Contact, type EmailTemplate, type Project } from '../lib/types'
import { ask } from './Ask'
import { MailAddr, type MailPerson } from './MailAddr'
import { MailCheck, MailSent, type SentState } from './MailCheck'
import { MailFiles } from './MailFiles'
import { MailOutbox } from './MailOutbox'
import { Badge, Button, Modal } from './ui'
import './MailCompose.css'

interface Base { projects: Project[]; clients: Client[]; templates: EmailTemplate[]; signs: Partial<Record<MailCompany, string>>; people: MailPerson[]; first: string | null; draft: MailOut | null }

export default function MailCompose({ opts }: { opts: ComposeOpts }) {
  const { api, profiles } = useApp()
  const { data: base, error } = useAsync(async (): Promise<Base | null> => {
    const soft = <T,>(p: Promise<T>, or: T) => p.catch(() => or)
    const draft = opts.draftId ? await api.getMailDraft(opts.draftId) : null
    if (opts.draftId && !draft) throw new Error('메일을 찾지 못했습니다. 지워졌을 수 있습니다.')
    const pid = draft ? draft.project_id : opts.projectId
    const [projects, clients, contacts, links, found, templates, signs] = await Promise.all([
      api.listProjects(), soft(api.listClients(), [] as Client[]), soft(api.listContacts(), [] as Contact[]),
      pid ? soft(api.listProjectContacts({ projectId: pid }), []) : [], pid ? soft(api.listContactSuggestions(pid), []) : [],
      soft(api.listTemplates(), [] as EmailTemplate[]), soft(api.getMailSigns(), {}),
    ])
    const cid = projects.find(p => p.id === pid)?.client_id ?? (draft ? draft.client_id : opts.clientId)
    const people: MailPerson[] = []
    const put = (email: string | null | undefined, name: string | null, note: string, near: boolean) => {
      const addr = email?.trim().toLowerCase()
      if (addr && !people.some(x => x.addr === addr)) people.push({ addr, name, note, near })
    }
    const firm = (id: string | null) => clients.find(c => c.id === id)?.name
    const person = (c: Contact, near: boolean) => put(c.email, c.name, [c.title, firm(c.client_id)].filter(Boolean).join(' · '), near)
    // 이 프로젝트에 연결한 담당자 → 같은 거래처 담당자 → 메일에서 찾은 사람 → 나머지(찾을 때만)
    const linked = links.map(l => contacts.find(c => c.id === l.contact_id)).filter((c): c is Contact => !!c?.email?.trim())
      .sort((a, b) => Number(!!cid && b.client_id === cid) - Number(!!cid && a.client_id === cid) || Number(b.is_primary) - Number(a.is_primary))
    linked.forEach(c => person(c, true))
    contacts.filter(c => cid && c.client_id === cid).sort((a, b) => Number(b.is_primary) - Number(a.is_primary)).forEach(c => person(c, true))
    found.forEach(f => put(f.email, f.contact_name ?? f.name, '메일에서 찾음', true))
    const own = clients.find(c => c.id === cid)
    if (own) put(own.email, null, `${own.name} 대표 메일`, true)
    contacts.forEach(c => person(c, false))
    clients.forEach(c => put(c.email, c.name, '거래처 대표 메일', false))
    profiles.filter(p => !p.is_agent && p.active !== false).forEach(p => put(p.email, p.name, '우리 팀', false))
    return { projects, clients, templates: templates.filter(t => !t.is_ad), signs, people, // 거래처 사람 먼저, 없으면 비워 둠 (협력사 담당자에게 고객 글이 가지 않게)
      first: (linked.find(c => !cid || c.client_id === cid) ?? contacts.find(c => cid && c.client_id === cid && c.is_primary && c.email?.trim()))?.email?.trim().toLowerCase() ?? null, draft }
  }, [api, opts], null)
  if (!base) return <Modal over wide title="메일 쓰기" onClose={closeCompose}><p className={error ? 'mcp-warn' : 'mcp-hint'} role={error ? 'alert' : 'status'}>{error ?? '받는 사람과 서명을 채우는 중입니다.'}</p></Modal>
  return <Editor opts={opts} base={base} />
}

const saved = (r: MailOut): MailDraft => ({ project_id: r.project_id, client_id: r.client_id, company: r.company, to_addrs: r.to_addrs, cc_addrs: r.cc_addrs, bcc_addrs: r.bcc_addrs, subject: r.subject, body: r.body, sign: r.sign, files: r.files, reply_mail: r.reply_mail })

function Editor({ opts, base }: { opts: ComposeOpts; base: Base }) {
  const { api, me, profiles, toast, bump } = useApp()
  const row = base.draft
  const projectOf = (id: string | null) => base.projects.find(p => p.id === id) ?? null
  const signOf = (c: MailCompany) => signs.current[c] ?? defaultSign(c, me)
  const signs = useRef(base.signs)
  const nameOf = (a: string) => base.people.find(p => p.addr === a)?.name
  // 답장은 제목을 그대로 두어야 같은 대화로 이어짐
  const prefixOf = (x: Pick<MailDraft, 'project_id' | 'reply_mail'>) => { const p = projectOf(x.project_id); return p && !x.reply_mail ? mailSubjectPrefix(p) : '' }
  const ctx = (x: MailDraft): FillCtx => ({
    company: x.company, me, prefix: prefixOf(x), who: x.to_addrs.length === 1 && !isOwnAddr(x.to_addrs[0], profiles) ? nameOf(x.to_addrs[0]) : null,
    brand: base.clients.find(c => c.id === (projectOf(x.project_id)?.client_id ?? x.client_id))?.name,
  })
  /** 지금 고른 글 틀로 채우는 법 · 채워 둔 그대로면 받는 사람이나 회사를 바꿀 때 다시 채움 */
  const fill = useRef<(c: FillCtx) => { subject: string; body: string }>(c => fillStarter(opts.start, c))
  const auto = useRef<{ subject: string | null; body: string | null }>({ subject: null, body: null })
  const [d, setD] = useState<MailDraft>(() => {
    if (row) return saved(row)
    const p = projectOf(opts.projectId ?? null)
    const client = base.clients.find(c => c.id === (p?.client_id ?? opts.clientId))
    const x: MailDraft = {
      project_id: p?.id ?? null, client_id: client?.id ?? null, company: opts.company ?? (p ? mailCompanyOf(p) : mailCompanyOfClient(client, base.projects)),
      to_addrs: [], cc_addrs: [], bcc_addrs: [], subject: '', body: '', sign: '', files: [], reply_mail: opts.replyMail ?? null,
    }
    ;[x.to_addrs, x.cc_addrs] = uniqueAddrs((opts.to ?? (base.first ? [base.first] : [])).map(a => a.trim().toLowerCase()).filter(Boolean), (opts.cc ?? []).map(a => a.trim().toLowerCase()).filter(Boolean))
    x.sign = signOf(x.company)
    const t = fill.current(ctx(x))
    if (x.reply_mail) t.subject = replySubject(opts.subject)
    auto.current = { subject: opts.subject && !x.reply_mail ? null : t.subject, body: opts.body ? null : t.body }
    return { ...x, subject: opts.subject ? (x.reply_mail ? t.subject : withPrefix(prefixOf(x), opts.subject)) : t.subject, body: opts.body ?? t.body }
  })
  const [typing, setTyping] = useState({ to: '', cc: '', bcc: '' })
  const [more, setMore] = useState(() => d.cc_addrs.length + d.bcc_addrs.length > 0)
  const [tpl, setTpl] = useState(opts.start ?? '')
  const [signOpen, setSignOpen] = useState(false)
  const [view, setView] = useState<'edit' | 'check' | 'done'>(() => (row && ['보냄', '확인 필요', '보내는 중'].includes(row.status) ? 'done' : 'edit'))
  const [state, setState] = useState<SentState>(() => (row?.status === '보냄' ? { status: 'sent', thread: row.gmail_thread } : row && row.status !== '작성 중' ? { status: 'unknown', error: row.error ?? undefined } : { status: 'sending' }))
  const [err, setErr] = useState<string | null>(row?.status === '보내지 못함' ? row.error : null)
  const [busy, setBusy] = useState(false)
  const [busyNote, setBusyNote] = useState<string | null>(null)
  const [adding, setAdding] = useState(0)
  const [replying, setReplying] = useState(!!opts.replyMail && !row)
  const [warns, setWarns] = useState<Record<string, string[]>>({})
  const [checks, setChecks] = useState<MailFileCheck[]>([])
  const [changed, setChanged] = useState<string[]>([])
  const [known, setKnown] = useState<string[] | null>(null)
  const [sure, setSure] = useState(false)
  const [ready, setReady] = useState(false)
  const [count, setCount] = useState<number | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(row && row.status !== '보냄' ? row.updated_at : null)
  const [saveErr, setSaveErr] = useState<string | null>(null)
  /** 저장한 것과 이 창의 글이 갈라진 까닭: 다른 창이 고침 · 지워짐 · 이미 보냄 — 어느 글을 쓸지 사람이 고름 */
  const [clash, setClash] = useState<'edited' | 'gone' | 'sent' | null>(null)
  const project = projectOf(d.project_id)

  // ── 고치기 ──
  const latest = useRef(d)
  const touched = useRef({ to: false })
  const apply = (next: MailDraft) => { latest.current = next; setD(next) }
  /** 사람이 고친 것만 임시 저장 (열기만 한 창은 남기지 않음) */
  const change = (patch: Partial<MailDraft>, human = true) => {
    const was = latest.current
    let x = { ...was, ...patch }
    if (!('subject' in patch) && !('body' in patch)) {
      const [a, b] = [ctx(was), ctx(x)]
      const t = fill.current(b)
      if (x.company !== was.company && x.sign === signOf(was.company)) x.sign = signOf(x.company)
      // 채워 둔 그대로면 다시 채우고, 사람이 고쳤으면 앞 표시와 인사말만 맞춤
      x = {
        ...x,
        subject: x.reply_mail ? x.subject : auto.current.subject === x.subject ? t.subject : swapPrefix(x.subject, a.prefix, b.prefix),
        body: auto.current.body === x.body ? t.body : x.body.startsWith(greet(a)) ? greet(b) + x.body.slice(greet(a).length) : x.body,
      }
      // 사람이 고친 글에서도 소개 줄과 서명의 회사 이름은 바꿔 줌
      if (x.company !== was.company) x = { ...x, ...swapCompany(x, was.company, x.company, me.name) }
      if (auto.current.subject === was.subject) auto.current.subject = x.subject
      if (auto.current.body === was.body) auto.current.body = x.body
    }
    apply(x)
    setErr(null)
    if (human) later()
  }
  const useTpl = async (key: string) => {
    const x = latest.current
    const t = base.templates.find(v => `t:${v.id}` === key)
    const make = (c: FillCtx) => (t ? fillTemplate(t, c) : fillStarter(key, c))
    const wrote = (x.body.trim() && x.body !== auto.current.body && x.body.trim() !== greet(ctx(x)).trim()) || (x.subject !== auto.current.subject && x.subject.trim() !== prefixOf(x).trim() && !x.reply_mail)
    if (wrote && !(await ask('쓰던 제목과 본문을 글 틀로 바꿀까요?'))) return
    const f = make(ctx(x))
    if (x.reply_mail) f.subject = x.subject
    fill.current = c => ({ ...make(c), ...(x.reply_mail ? { subject: f.subject } : {}) })
    auto.current = { ...f }
    setTpl(key)
    change(f)
  }

  // ── 임시 저장 (차례대로 하나씩) ──
  //  새 메일의 번호는 이 창이 정함: 저장은 됐는데 답만 끊겼을 때 다시 저장해도 두 통이 되지 않게
  const [win] = useState(() => ({ id: crypto.randomUUID() as string, seq: 0 }))
  const ident = useRef<{ id: string; rev: number }>(row ? { id: row.id, rev: row.rev } : { id: win.id, rev: 0 })
  const dirty = useRef(false)
  const locked = useRef(view === 'done')
  const chain = useRef<Promise<boolean>>(Promise.resolve(true))
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const alive = useRef(true)
  /** 답장 받을 사람 찾기 */
  const asked = useRef<Promise<unknown>>(Promise.resolve())
  const tries = useRef(0)
  const flush = () => {
    clearTimeout(timer.current)
    return (chain.current = chain.current.then(async () => {
      if (!dirty.current || locked.current) return true
      dirty.current = false
      const [to_addrs, cc_addrs, bcc_addrs] = uniqueAddrs(latest.current.to_addrs, latest.current.cc_addrs, latest.current.bcc_addrs)
      try {
        ident.current = await api.saveMailDraft(ident.current.id, ident.current.rev, { ...latest.current, to_addrs, cc_addrs, bcc_addrs }, { win: win.id, seq: ++win.seq })
        tries.current = 0
        if (alive.current) { setSavedAt(new Date().toISOString()); setSaveErr(null); setClash(null) }
        return true
      } catch (e) {
        dirty.current = true
        if (!alive.current) return false
        const why = friendlyError(e), said = e instanceof Error && /[가-힣]/.test(e.message)
        setClash(/다른 창에서 고친/.test(why) ? 'edited' : /지워졌을/.test(why) ? 'gone' : /이미 보냈거나/.test(why) ? 'sent' : null)
        setSaveErr(said ? why : `임시 저장하지 못했습니다. ${/[가-힣]/.test(why) ? why : ''} 저절로 다시 저장합니다.`.replace(/\s+/g, ' '))
        // 연결이 끊긴 것만 저절로 다시 (서버가 까닭을 말한 것은 되풀이해도 같음)
        if (!said) timer.current = setTimeout(() => void flush(), Math.min(60_000, 3000 * 2 ** tries.current++))
        return false
      }
    }))
  }
  const later = () => {
    dirty.current = true
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(), 1500)
  }
  useEffect(() => {
    alive.current = true
    // 창을 그냥 닫아도 마지막에 친 글까지 저장
    return () => { alive.current = false; void flush() }
  }, [])
  const counting = useRef(false)
  counting.current = count != null
  /** 갈라진 글: 이 창의 글로 덮어 저장 (지워졌으면 새 메일로) */
  const keepMine = async () => {
    const r = await api.getMailDraft(ident.current.id).catch(e => { toast(friendlyError(e)); return undefined })
    if (r === undefined) return
    if (r && r.status !== '작성 중' && r.status !== '보내지 못함') return setClash('sent')
    ident.current = r ? { id: r.id, rev: r.rev } : { id: crypto.randomUUID(), rev: 0 }
    dirty.current = true
    setErr(null)
    void flush()
  }
  const drop = async () => {
    if (!(await ask('쓰던 메일을 지울까요?'))) return
    dirty.current = false
    await chain.current // 저장하는 중이면 끝난 뒤에
    clearTimeout(timer.current)
    dirty.current = false
    locked.current = true
    try {
      if (row || win.seq) await api.dropMailDraft(ident.current.id)
    } catch (e) {
      if (!/찾지 못했습니다/.test(friendlyError(e))) { locked.current = false; return toast(friendlyError(e)) }
    }
    toast('쓰던 메일을 지웠습니다.')
    closeCompose()
  }
  const close = async () => {
    if (view === 'done') return closeCompose()
    setCount(null)
    // 답장 받을 사람을 아직 확인하는 중이면 그 결과까지 저장 (짐작한 주소만 남지 않게 · 4초까지)
    if (replying && (dirty.current || win.seq)) {
      setErr('답장 받을 사람까지 저장하는 중입니다.')
      await Promise.race([asked.current, new Promise(ok => setTimeout(ok, 4000))])
    }
    const kept = dirty.current ? await flush() : !!savedAt || win.seq > 0
    if (dirty.current && !(await ask('임시 저장하지 못했습니다. 닫으면 쓴 글이 사라집니다. 그래도 닫을까요?'))) return
    if (kept) toast('쓰던 메일은 임시 저장해 두었습니다.')
    dirty.current = false
    closeCompose()
  }
  const closing = useRef(close)
  closing.current = close
  useEffect(() => {
    // 뒤로 가기(휴대폰)는 화면을 옮기지 않고 이 창만 닫음 — 세는 중이면 멈춰서 아무것도 나가지 않음
    let left = false
    const leave = (e: Event) => {
      // 뒤로 가기는 물을 때 주소가 이미 바뀌어 있음 (단추로 옮기는 것은 아직 그대로)
      if ((e as CustomEvent<{ to?: string }>).detail?.to !== location.pathname + location.search) return
      left = true
      e.preventDefault()
      void closing.current()
    }
    // 주소가 같은 기록으로 돌아가면 화면 쪽은 묻지 않으니 여기서 닫음
    const pop = () => { setTimeout(() => { if (!left) void closing.current(); left = false }) }
    const save = () => { if (dirty.current) void flush() }
    const hide = () => { if (document.visibilityState === 'hidden') save() }
    const unload = (e: BeforeUnloadEvent) => {
      if (!dirty.current && !counting.current) return
      save()
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('popstate', pop)
    window.addEventListener('wkly:before-navigate', leave)
    window.addEventListener('online', save)
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('beforeunload', unload)
    return () => {
      window.removeEventListener('popstate', pop)
      window.removeEventListener('wkly:before-navigate', leave)
      window.removeEventListener('online', save)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('beforeunload', unload)
    }
  }, [])

  // ── 답장 받을 사람 · 처음 붙일 파일 ──
  useEffect(() => {
    if (!replying) return
    asked.current = api.mailReplyTo(opts.replyMail!).then(r => {
      if (!alive.current) return
      if (!touched.current.to) {
        change({ to_addrs: r.to, cc_addrs: r.cc }, false)
        if (r.cc.length) setMore(true)
      }
      if (r.subject && latest.current.subject === auto.current.subject) { auto.current.subject = r.subject; apply({ ...latest.current, subject: r.subject }) }
      // 이미 임시 저장했으면 확인한 주소로 다시 저장
      if (dirty.current || win.seq) later()
    }, e => alive.current && setErr(`${friendlyError(e)} 받는 사람을 확인해 주세요.`)).finally(() => alive.current && setReplying(false))
  }, [])
  const note = (cs: MailFileCheck[]) => setWarns(w => ({ ...w, ...Object.fromEntries(cs.map(c => [c.id, c.warns ?? []])) }))
  const add = async (refs: MailFileRef[], kind?: string, human = true) => {
    const want = refs.filter(r => !latest.current.files.some(f => f.id === r.id))
    if (!want.length) return
    if (latest.current.files.length + want.length > MAX_FILES) return toast(`첨부는 ${MAX_FILES}개까지 붙일 수 있습니다.`)
    setAdding(n => n + 1)
    try {
      const got = await api.checkMailFiles(latest.current.project_id, want.map(r => ({ src: r.src, id: r.id })))
      const good = got.filter(c => c.ok && c.modified_at)
      const lost = want.filter(r => !good.some(c => c.id === r.id))
      // 저절로 옮겨 넣은 지 얼마 안 된 파일은 고친 때를 아직 몰라 서버가 보내지 않음 (드라이브 동기화 5분)
      if (lost.length) toast(got.some(c => c.id === lost[0].id && c.ok) ? `방금 드라이브에 들어온 파일입니다. 5분쯤 뒤에 다시 붙여 주세요: ${lost[0].name}` : `메일에 붙일 수 없는 파일입니다: ${lost[0].name}`)
      if (!good.length || !alive.current) return
      note(good)
      const had = latest.current.files
      const files = [...had, ...good.filter(c => !had.some(f => f.id === c.id)).map(c => ({ src: want.find(r => r.id === c.id)!.src, id: c.id, name: c.name, size: c.size ?? 0, mime: c.mime ?? 'application/octet-stream', modified_at: c.modified_at }))]
      // 아직 아무것도 쓰지 않았으면 붙인 파일에 맞는 글 틀까지 채움
      const x = latest.current
      if (!had.length && !tpl && !x.reply_mail && x.subject === auto.current.subject && x.body === auto.current.body) {
        const key = starterOfFile(good[0].name, kind)
        fill.current = c => fillStarter(key, c)
        setTpl(key)
      }
      change({ files }, human)
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      if (alive.current) setAdding(n => n - 1)
    }
  }
  useEffect(() => {
    if (row) { if (row.files.length && view === 'edit') void api.checkMailFiles(row.project_id, row.files).then(note, () => undefined) }
    else if (opts.files?.length) void add(opts.files, opts.start, false)
  }, [])

  // ── 보내기 ──
  /** 확인 화면이 보여 준 저장 번호 */
  const seenRev = useRef(0)
  const goCheck = async () => {
    // 휴대폰은 단추를 눌러도 입력 칸이 닫히지 않으니, 치다 만 주소를 여기서 이름표로
    const left = { ...typing }
    for (const [k, col] of [['to', 'to_addrs'], ['cc', 'cc_addrs'], ['bcc', 'bcc_addrs']] as const) {
      const { list, bad } = parseAddrs(left[k])
      if (list.length) change({ [col]: [...new Set([...latest.current[col], ...list.map(a => a.addr)])] })
      left[k] = bad.join(', ')
    }
    setTyping(left)
    const x = latest.current
    const rule = { prefix: prefixOf(x), greeting: greet(ctx(x)), typing: left.to || left.cc || left.bcc }
    const no = mailProblem(x, rule)
    if (no) return setErr(no)
    setBusy(true)
    setErr(null)
    try {
      const cs = await api.checkMailFiles(x.project_id, x.files.map(f => ({ src: f.src, id: f.id })))
      const lost = x.files.find(f => !cs.some(c => c.id === f.id && c.ok && c.modified_at))
      if (lost) return setErr(`지금은 붙일 수 없는 파일입니다. 빼거나 다시 붙여 주세요: ${lost.name}`)
      note(cs)
      setChecks(cs)
      const moved: string[] = []
      const files = x.files.map(f => {
        const c = cs.find(v => v.id === f.id)!
        if (Date.parse(c.modified_at!) !== Date.parse(f.modified_at ?? '')) moved.push(f.id)
        return { ...f, name: c.name, size: c.size ?? 0, mime: c.mime ?? f.mime, modified_at: c.modified_at }
      })
      setChanged(moved)
      const next = { ...latest.current, subject: x.subject.trim(), files }
      const big = mailProblem(next, rule)
      apply(next)
      if (big) return setErr(big)
      dirty.current = true
      if (!(await flush())) return setErr('저장하지 못해 보낼 수 없습니다.')
      setKnown(await api.mailKnown([...x.to_addrs, ...x.cc_addrs, ...x.bcc_addrs]).catch(() => null))
      seenRev.current = ident.current.rev
      setSure(false)
      setCount(null)
      setReady(false)
      setView('check')
    } catch (e) {
      setErr(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }
  // 같은 자리를 두 번 눌러 확인 화면을 지나치지 않게 잠깐 뒤에 켬
  useEffect(() => {
    if (view !== 'check') return
    document.querySelector('.inner:has(> .mck)')?.scrollTo(0, 0)
    const t = setTimeout(() => setReady(true), 700)
    return () => clearTimeout(t)
  }, [view])
  // 화면이 바뀌면 누르던 단추가 사라지니 초점을 옮겨 줌 (화면 읽기 · 자판) · 휴대폰은 자판이 올라오지 않게 창에만
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    const box = document.querySelector<HTMLElement>('.dialog:has(.mcp, .mck, .mck-done)')
    const to = count != null ? box?.querySelector<HTMLElement>('.mck-cancel') : view === 'edit' && matchMedia('(pointer: fine)').matches ? area.current : box
    to?.focus({ preventScroll: true })
  }, [view, count != null])
  const settle = async (r: MailResult) => {
    if (r.rev) ident.current = { ...ident.current, rev: r.rev }
    const now = await api.getMailDraft(ident.current.id).catch(() => null)
    bump() // 보냈든 손볼 것이 생겼든 프로젝트의 메일 칸에 바로
    if (!alive.current) return toast(r.status === 'sent' ? '메일을 보냈습니다.' : r.status === 'rejected' ? `메일을 보내지 못했습니다. ${r.error ?? ''}` : '메일을 보냈는지 확인이 필요합니다. ‘메일 쓰기’를 열면 맨 위에서 확인할 수 있습니다.')
    if (r.status !== 'rejected') return setState({ status: r.status, error: r.error, thread: now?.gmail_thread })
    locked.current = false
    if (/다른 창에서 고친/.test(r.error ?? '')) setClash('edited')
    setErr(r.error ?? '보내지 못했습니다.')
    setView('edit')
  }
  const send = async () => {
    // 확인한 뒤에 바뀐 글이 있으면(확인하는 사이에 친 글 · 늦게 끝난 저장) 보내지 않고 돌아감
    await chain.current
    if (!alive.current || !counting.current) return
    setCount(null)
    if (dirty.current || ident.current.rev !== seenRev.current) {
      setErr('확인한 뒤에 글이 바뀌어 보내지 않았습니다. 다시 확인해 주세요.')
      return setView('edit')
    }
    locked.current = true
    setState({ status: 'sending' })
    setView('done')
    // 요청이 서버에 닿기 전에 인트라넷을 끄면 나가지 않으니, 답이 올 때까지 끌 때 한 번 물음 (이 창만 닫아도 유지)
    const stay = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', stay)
    const r = await api.sendMail(ident.current.id, seenRev.current, seenKeys(checks)).finally(() => window.removeEventListener('beforeunload', stay))
    await settle(r)
  }
  useEffect(() => {
    if (count == null) return
    const t = setTimeout(() => (count > 1 ? setCount(count - 1) : void send()), 1000)
    return () => clearTimeout(t)
  }, [count])
  const look = async () => {
    setBusy(true)
    await settle(await api.checkSentMail(ident.current.id))
    if (alive.current) setBusy(false)
  }

  // ── 화면 ──
  const area = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = area.current
    if (!el) return
    const box = el.closest('.inner')
    const y = box?.scrollTop ?? 0
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
    if (box) box.scrollTop = y
  }, [d.body, view])
  const wait = replying ? '답장 받을 사람을 확인하는 중입니다.' : adding ? '첨부를 확인하는 중입니다.' : null
  const used = [...d.to_addrs, ...d.cc_addrs, ...d.bcc_addrs]
  const warned = d.files.some(f => (warns[f.id] ?? []).length)

  if (view === 'done') return (
    <Modal over wide title="메일 보내기" onClose={() => void close()} actions={<>
      {state.status === 'sent' && state.thread && api.mode !== 'demo' && <a className="btn btn-outline" href={gmailThreadUrl(state.thread)} target="_blank" rel="noreferrer" data-external><ExternalLink size={13} /> 지메일에서 보기</a>}
      <Button kind={state.status === 'sent' ? 'primary' : 'outline'} onClick={() => void close()}>닫기</Button>
    </>}>
      <MailSent d={d} state={state} demo={api.mode === 'demo'} onCheck={() => void look()} checking={busy} />
    </Modal>
  )
  if (view === 'check') return (
    <Modal over wide title="보내기 전 확인" onClose={() => void close()} actions={count != null
      ? <><p className="mck-count" role="status"><b>{count}초</b> 뒤에 보냅니다. 아직 나가지 않았습니다.</p><button type="button" className="btn btn-outline mck-cancel" onClick={() => setCount(null)}>취소</button></>
      : <>{warned && !sure && <button type="button" className="link-btn mck-why" onClick={() => { const box = document.querySelector<HTMLInputElement>('.mck-sure input'); box?.closest('label')?.scrollIntoView({ block: 'center' }); box?.focus({ preventScroll: true }) }}>첨부 주의를 확인해 주세요</button>}<Button kind="outline" onClick={() => setView('edit')}>고치기</Button><Button kind="primary" disabled={!ready || (warned && !sure)} onClick={() => setCount(UNDO_SECONDS)}>보내기</Button></>}>
      <MailCheck d={d} prefix={prefixOf(d)} nameOf={nameOf} known={known} warns={warns} changed={changed} sure={sure} setSure={setSure} counting={count != null} />
    </Modal>
  )
  const inDrive = d.files.some(f => f.src === 'drive')
  const mine = base.projects.filter(p => d.client_id && p.client_id === d.client_id)
  const others = base.projects.filter(p => !mine.includes(p) && p.status !== '완료' || p.id === d.project_id && !mine.includes(p))
  const opt = (p: Project) => <option key={p.id} value={p.id}>{[p.code, p.name].filter(Boolean).join(' ')}</option>
  return (
    <Modal over wide title={d.reply_mail ? '답장 쓰기' : '메일 쓰기'} onClose={() => void close()} actions={<>
      {(err || saveErr) && <p className="mcp-err" role="alert">{[...new Set([err, saveErr])].filter(Boolean).join(' ')}
        {(clash === 'edited' || clash === 'gone') && <button type="button" className="link-btn" onClick={() => void keepMine()}>이 창의 글로 저장</button>}
        {(clash === 'edited' || clash === 'sent') && <button type="button" className="link-btn" onClick={() => { dirty.current = false; openCompose({ draftId: ident.current.id }) }}>저장된 글 열기</button>}
      </p>}
      {!d.reply_mail && <a className="mcp-gmail" href={gmailComposeUrl({ to: d.to_addrs.join(','), subject: d.subject, body: d.body.length < 1500 ? [d.body.trimEnd(), d.sign].join('\n\n') : null })} target="_blank" rel="noreferrer" data-external title="지금까지 쓴 글로 지메일 새 메일을 엽니다 (첨부는 지메일에서)">지메일에서 쓰기</a>}
      {/* 주소 칸의 초점이 먼저 빠지면 창이 커져 단추가 달아남 — 치던 주소는 goCheck 가 받음 */}
      <Button kind="primary" disabled={busy || !!busyNote || !!wait} onMouseDown={e => e.preventDefault()} onClick={() => void goCheck()}>{busy ? '확인 중' : '보내기'}</Button>
    </>}>
      {/* 확인하는 동안에는 고치지 못하게 — 본 글과 나가는 글이 달라지지 않게 */}
      <div className="mcp" {...(busy ? { inert: '' } : {})}>
        <MailOutbox />
        <Drafts current={ident.current.id} stop={flush} savedAt={savedAt} onDrop={() => void drop()} />
        {(!opts.projectId || d.project_id !== opts.projectId) && !d.reply_mail && (
          <label className="mcp-row">
            <span className="mcp-l">프로젝트</span>
            <span className="mcp-pj">
              <select className="select" value={d.project_id ?? ''} disabled={inDrive} title={inDrive ? '프로젝트 자료를 붙인 동안은 바꿀 수 없습니다' : '고르면 제목 앞에 표시가 붙어 답장이 이 프로젝트로 모입니다'}
                onChange={e => { const p = projectOf(e.target.value || null); change({ project_id: p?.id ?? null, ...(p ? { client_id: p.client_id ?? d.client_id, company: mailCompanyOf(p) } : {}) }) }}>
                <option value="">프로젝트 없음</option>
                {mine.length > 0 && <optgroup label="이 거래처">{mine.map(opt)}</optgroup>}
                <optgroup label="진행 중">{others.map(opt)}</optgroup>
              </select>
              {inDrive && <span className="mcp-hint">프로젝트 자료를 빼면 바꿀 수 있습니다.</span>}
            </span>
          </label>
        )}
        <MailAddr label="받는 사람" value={d.to_addrs} typing={typing.to} onTyping={s => setTyping(t => ({ ...t, to: s }))} people={base.people} used={used} autoFocus={!d.to_addrs.length}
          onChange={l => { touched.current.to = true; change({ to_addrs: l }) }}>
          {!more && <button type="button" className="link-btn t-cap mcp-more" onClick={() => setMore(true)}>참조</button>}
        </MailAddr>
        {more && <>
          <MailAddr label="참조" value={d.cc_addrs} typing={typing.cc} onTyping={s => setTyping(t => ({ ...t, cc: s }))} people={base.people.map(p => ({ ...p, near: false }))} used={used} onChange={l => { touched.current.to = true; change({ cc_addrs: l }) }} />
          <MailAddr label="숨은 참조" value={d.bcc_addrs} typing={typing.bcc} onTyping={s => setTyping(t => ({ ...t, bcc: s }))} people={base.people.map(p => ({ ...p, near: false }))} used={used} onChange={l => change({ bcc_addrs: l })} />
        </>}
        {replying && <span className="mcp-hint mcp-in" role="status">{wait}</span>}
        <div className="mcp-row">
          <span className="mcp-l">보내는 회사</span>
          <div className="mcp-from">
            <span className="seg" role="radiogroup" aria-label="보내는 회사">
              {(['AR', 'TW'] as const).map(c => <button key={c} type="button" role="radio" aria-checked={d.company === c} className={d.company === c ? 'on' : ''} onClick={() => change({ company: c })}>{c === 'AR' ? '아트리어' : '더위클리'}</button>)}
            </span>
            <span className="mcp-hint">{fromName(d.company, me)} · <span className="mcp-mail">{MAIL_FROM}</span></span>
          </div>
        </div>
        <label className="mcp-row">
          <span className="mcp-l">글 틀</span>
          <select className="select" value={tpl} onChange={e => void useTpl(e.target.value)}>
            <option value="">인사말만</option>
            {STARTERS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            {base.templates.length > 0 && <optgroup label="저장한 메일 틀">{base.templates.map(t => <option key={t.id} value={`t:${t.id}`}>{t.name}</option>)}</optgroup>}
          </select>
        </label>
        <label className="mcp-row">
          <span className="mcp-l">제목</span>
          <input className="input" value={d.subject} maxLength={200} onChange={e => change({ subject: e.target.value })} />
        </label>
        <label className="mcp-row">
          <span className="mcp-l">본문</span>
          <textarea ref={area} className="textarea mcp-body" value={d.body} maxLength={30000} onChange={e => change({ body: e.target.value })} />
        </label>
        <div className="mcp-row">
          <span className="mcp-l">서명</span>
          {signOpen ? (
            <div className="mcp-sign">
              <textarea className="textarea" rows={4} maxLength={1000} value={d.sign} aria-label="서명" onChange={e => change({ sign: e.target.value })} />
              <span className="mcp-sign-b">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => void api.saveMailSign(d.company, d.sign).then(() => { signs.current = { ...signs.current, [d.company]: d.sign }; setSignOpen(false); toast(`${MAIL_NAMES[d.company]} 메일의 서명으로 저장했습니다.`) }, e => toast(friendlyError(e)))}>이 서명 저장</button>
                <button type="button" className="link-btn t-cap" onClick={() => setSignOpen(false)}>접기</button>
              </span>
            </div>
          ) : (
            <span className="mcp-sign-1"><span>{d.sign.trim() ? d.sign.trim().split('\n').join(' · ') : '서명 없음'}</span> <button type="button" className="link-btn t-cap" onClick={() => setSignOpen(true)}>고치기</button></span>
          )}
        </div>
        <MailFiles project={project} company={d.company} files={d.files} warns={warns} busyNote={busyNote} setBusyNote={setBusyNote} onAdd={add} onRemove={id => change({ files: latest.current.files.filter(f => f.id !== id) })} />
      </div>
    </Modal>
  )
}

/** 맨 위 한 줄: 임시 저장한 때 · 쓰다 둔 메일 */
function Drafts({ current, stop, savedAt, onDrop }: { current: string; stop: () => Promise<boolean>; savedAt: string | null; /** 지금 쓰는 메일 지우기 */ onDrop: () => void }) {
  const { api, toast, version } = useApp()
  const { data, reload } = useAsync(() => api.listMailDrafts(), [api, version], [] as MailOut[])
  const [open, setOpen] = useState(false)
  const list = useMemo(() => data.filter(r => r.id !== current), [data, current])
  if (!list.length && !savedAt) return null
  return (
    <div className="mcp-top">
      <span className="mcp-now"><span className="mcp-hint" role="status">{savedAt ? `임시 저장됨 ${hhmm(savedAt)}` : ''}</span>{savedAt && <button type="button" className="link-btn t-cap" onClick={onDrop}>이 메일 지우기</button>}</span>
      {list.length > 0 && <button type="button" className="link-btn t-cap" aria-expanded={open} onClick={() => setOpen(v => !v)}>임시 저장한 메일 {list.length}</button>}
      {open && (
        <ul className="mcp-pick-list mcp-drafts">
          {list.map(r => (
            <li key={r.id}>
              <span className="mcp-pname"><span>{r.subject || '(제목 없음)'}</span><span className="mcp-pnote">{r.status === '보내지 못함' && <Badge tone="yellow">보내지 못함</Badge>}<span>{mmdd(r.updated_at)} {hhmm(r.updated_at)}</span><span>{r.to_addrs[0]}</span></span></span>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => void stop().then(ok => { if (ok) openCompose({ draftId: r.id }) })}>이어서 쓰기</button>
              <button type="button" className="link-btn t-cap" aria-label={`${r.subject || '제목 없는 메일'} 지우기`} onClick={async () => {
                if (!(await ask('임시 저장한 메일을 지울까요?'))) return
                try {
                  await api.dropMailDraft(r.id)
                  reload()
                } catch (e) { toast(friendlyError(e)) }
              }}>지우기</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
