// 규칙이 알아들은 물음(quick.ts)에 인트라넷 자료로 답하기 (2026-12-30 · AI 를 부르지 않음)
//  - 찾는 일은 비서의 도구(runTool)를 그대로 써서 권한이 똑같다. 여기서는 고르고 적기만 한다.
//  - 못 찾으면 못 찾았다고, 여럿이면 고를 것을 보여 준다. 짐작으로 고르지 않는다. null = 규칙으로는 답할 수 없음(AI 가 이어 받음)
import { explainDeeds, menuKey } from './deeds.ts'
import { GUIDES } from './guides.ts'
import { type Day, DAY_NAME, type Match } from './quick.ts'

export const SITE = 'https://wkly-erp.pages.dev'
export interface AdRow { date: string; platform: string; campaign: string; clicks: number | null; cost: number | null; conversions: number | null }
export interface Look {
  /** 비서 도구 부르기 (요청한 사람의 권한 그대로) */
  run: (name: string, input: Record<string, unknown>) => Promise<unknown>
  today: string
  me: { id: string; name: string }
  admin: boolean
  /** 돈과 구글 캘린더를 볼 수 있는 자리인지 (대표와 비서의 1:1) */
  ceo: boolean
  ads: (from: string, to: string) => Promise<AdRow[]>
  spend: () => Promise<{ spent: number; cap: number } | null>
}
type Row = Record<string, unknown>

const add = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
export function rangeOf(day: Day, today: string): { from: string; to: string } {
  const monday = add(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7))
  const one = (n: number) => ({ from: add(today, n), to: add(today, n) })
  if (day === 'week') return { from: today, to: add(monday, 6) } // 지난 요일은 빼고 오늘부터
  if (day === 'next_week') return { from: add(monday, 7), to: add(monday, 13) }
  if (day === 'seven') return { from: today, to: add(today, 6) }
  return one({ today: 0, tomorrow: 1, after: 2, yesterday: -1 }[day])
}
const md = (v: unknown) => String(v ?? '').slice(5, 10).replace('-', '.')
const num = (n: number) => Math.round(n).toLocaleString('en-US')
const flat = (v: unknown) => String(v ?? '').toLowerCase().replace(/[\s·_()\[\]-]/g, '')
const cut = (v: unknown, n = 44) => { const t = String(v ?? '').replace(/[\[\]\s]+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t }
/** 누르면 열리는 이름 */
const link = (label: string, to: unknown) => (to ? `[${cut(label, 60)}](${String(to).startsWith('/') ? SITE + to : to})` : cut(label, 60))
/** 머리말 한 줄 + 다섯 줄까지 + 화면 링크. 나머지는 '외 n건' */
const list = (head: string, rows: string[], where: string) => [head, ...rows.slice(0, 5).map(r => `· ${r}`), [rows.length > 5 ? `외 ${rows.length - 5}건` : '', where].filter(Boolean).join(' · ')].filter(Boolean).join('\n')
const many = (rows: Row[], limit: number) => `${rows.length}${rows.length >= limit ? '건 이상' : '건'}`

const taskLine = (t: Row, today: string, who = false) => {
  const due = t.due_date ? String(t.due_date) : ''
  return [`${cut(t.title)}`, who ? String(t.assignee ?? '') : '', due ? (due < today ? `${md(due)} 마감 지남` : due === today ? '오늘 마감' : `${md(due)} 마감`) : '마감 없음', t.status === '진행 중' ? '진행 중' : ''].filter(Boolean).join(' · ')
}
const MY = link('내 할 일 열기', '/my')

async function schedule(m: Match, l: Look): Promise<string> {
  const day = m.args.day ?? 'seven'
  const { from, to } = rangeOf(day, l.today)
  const [cal, tasks] = await Promise.all([
    l.ceo ? (l.run('read_calendar', { from, to }) as Promise<{ events?: Row[]; errors?: unknown[] }>).catch(() => ({ events: undefined, errors: [1] })) : Promise.resolve(null),
    l.run('list_tasks', { assignee_id: l.me.id, due_from: from, due_to: to }) as Promise<Row[]>,
  ])
  const oneDay = from === to
  const events = (cal?.events ?? []).map(e => ({ k: `${e.date}${e.time === '종일' ? '' : e.time}`, t: [oneDay ? '' : md(e.date), String(e.time ?? ''), cut(e.title), e.place ? cut(e.place, 20) : ''].filter(Boolean).join(' · ') }))
  const due = (tasks ?? []).map(t => ({ k: `${t.due_date}~`, t: `${oneDay ? '' : `${md(t.due_date)} · `}할 일 · ${cut(t.title)}` }))
  const rows = [...events, ...due].sort((a, b) => (a.k < b.k ? -1 : 1)).map(x => x.t)
  const span = oneDay ? md(from) : `${md(from)} ~ ${md(to)}`
  const unread = !!cal?.errors?.length
  const count = cal ? `일정 ${unread && !events.length ? '확인 안 됨' : `${events.length}건`}, 마감 할 일 ${due.length}건` : `마감 할 일 ${due.length}건`
  const tail = [link('달력 열기', '/projects?view=calendar'), unread ? `구글 캘린더${events.length ? ' 일부' : ''}를 읽지 못했습니다` : '', '개인 업무는 화면에서만 보입니다'].filter(Boolean).join(' · ')
  return list(`${DAY_NAME[day]}(${span}) ${count}입니다.`, rows, tail)
}

async function myTasks(m: Match, l: Look): Promise<string> {
  const all = (await l.run('list_tasks', { assignee_id: l.me.id })) as Row[]
  const day = m.args.day
  const { from, to } = rangeOf(day ?? 'today', l.today)
  const due = (t: Row) => String(t.due_date ?? '')
  const rows = !day ? all
    : day === 'today' ? all.filter(t => t.status === '진행 중' || (due(t) && due(t) <= to) || (t.start_date && String(t.start_date) <= to && due(t) >= from))
    : all.filter(t => (due(t) >= from && due(t) <= to) || (t.start_date && String(t.start_date) <= to && due(t) >= from))
  const late = rows.filter(t => due(t) && due(t) < l.today).length
  const now = rows.filter(t => due(t) === l.today).length
  if (!rows.length) return `${day ? `${DAY_NAME[day]} ` : '남은 '}할 일이 없습니다.\n${MY}`
  const parts = [late ? `지연 ${late}건` : '', now ? `오늘 마감 ${now}건` : ''].filter(Boolean).join(', ')
  return list(`${day ? `${DAY_NAME[day]} 할 일은` : '남은 할 일은'} ${many(rows, 80)}입니다${parts ? ` (${parts})` : ''}.`, rows.map(t => taskLine(t, l.today)), MY)
}

async function late(m: Match, l: Look): Promise<string> {
  const team = m.args.scope === 'team'
  const rows = (await l.run('list_tasks', { ...(team ? {} : { assignee_id: l.me.id }), due_to: add(l.today, -1) })) as Row[]
  if (!rows.length) return `${team ? '팀에 ' : ''}기한이 지난 할 일이 없습니다.`
  if (!team) return list(`기한이 지난 내 할 일은 ${many(rows, 80)}입니다.`, rows.map(t => taskLine(t, l.today)), MY)
  const by = new Map<string, Row[]>()
  for (const t of rows) by.set(String(t.assignee), [...(by.get(String(t.assignee)) ?? []), t])
  const people = [...by].sort((a, b) => b[1].length - a[1].length)
  return list(`기한이 지난 팀 할 일은 ${many(rows, 80)}입니다.`, people.map(([who, ts]) => `${who} ${ts.length}건 · 가장 오래된 것 ${md(ts[0].due_date)} ${cut(ts[0].title, 30)}`), link('업무 화면 열기', '/team?tab=work'))
}

async function approvals(l: Look): Promise<string | null> {
  const b = (await l.run('my_briefing', {})) as { approvals_to_decide?: Row[] | null }
  const rows = b.approvals_to_decide
  if (!rows) return null // 못 읽음
  const where = link('결재 화면 열기', '/approvals')
  return rows.length ? list(`결재할 것은 ${many(rows, 20)}입니다.`, rows.map(a => [String(a.kind ?? ''), cut(a.title), String(a.from ?? '')].filter(Boolean).join(' · ')), where) : `기다리는 결재가 없습니다.\n${where}`
}

/** 하루에 오가는 회사 메일이 50통을 넘어, 비서 도구의 한도(30)보다 넉넉히 읽는다 */
export const MAILS = 300
async function mail(m: Match, l: Look): Promise<string> {
  const { from } = rangeOf(m.args.day ?? 'today', l.today)
  const r = (await l.run('search_mail', { days: from === l.today ? 1 : 2, limit: MAILS })) as { mails?: Row[] }
  const kst = (v: unknown) => new Date(Date.parse(String(v)) + 9 * 3600_000).toISOString()
  // 회사 주소에서 나간 메일은 받은 것이 아님
  const got = (r.mails ?? []).filter(x => kst(x.sent_at).slice(0, 10) === from && !/@thewklyn\.com/i.test(String(x.from_addr ?? '')))
  const name = m.args.day === 'yesterday' ? '어제' : '오늘'
  const full = (r.mails ?? []).length >= MAILS
  if (!got.length) return full ? `${name} 받은 메일을 최근 ${MAILS}통 안에서 찾지 못했습니다.` : `${name} 받은 회사 메일이 없습니다. 메일은 몇 분 늦게 들어올 수 있습니다.`
  return list(`${name} 받은 회사 메일은 ${got.length}통${full ? ' 이상' : ''}입니다.`, got.map(x => `${kst(x.sent_at).slice(11, 16)} · ${cut(x.from_name ?? x.from_addr, 20)} · ${link(cut(x.subject || '(제목 없음)'), x.open)}`), link('메일함 열기', 'https://mail.google.com/mail/u/0/#inbox'))
}

async function project(m: Match, l: Look): Promise<string | null> {
  const want = flat(m.args.name)
  const all = (await l.run('list_projects', { include_done: true })) as Row[]
  const exact = all.filter(p => flat(p.name) === want || flat(p.code) === want)
  const hit = exact.length ? exact : all.filter(p => flat(p.name).includes(want) || (want.length >= 4 && flat(p.code).includes(want)))
  if (!hit.length) return m.sure < 1 ? null : `'${cut(m.args.name)}' 프로젝트를 찾지 못했습니다. 이름을 조금 다르게 적어 주세요.\n${link('프로젝트 목록 열기', '/projects')}`
  if (hit.length > 1) return list(`'${cut(m.args.name)}'에 맞는 프로젝트가 ${hit.length}개입니다. 하나를 골라 주세요.`, hit.map(p => `${link(String(p.name), `/projects?id=${p.id}`)} · ${p.status}`), link('프로젝트 목록 열기', '/projects'))
  const p = hit[0]
  const open = (await l.run('list_tasks', { project_id: p.id })) as Row[]
  const lateN = open.filter(t => t.due_date && String(t.due_date) < l.today).length
  const next = open.find(t => t.due_date && String(t.due_date) >= l.today)
  return [
    `${cut(p.name)}: ${p.status}`,
    `· 기간: ${p.start_date ? md(p.start_date) : '시작일 없음'} ~ ${p.end_date ? md(p.end_date) : '종료일 없음'}`,
    `· 담당: ${p.owner ?? '미정'}${p.client ? ` · 거래처: ${cut(p.client, 24)}` : ''}`,
    `· 남은 할 일: ${many(open, 80)}${lateN ? ` (지연 ${lateN}건)` : ''}`,
    ...(next ? [`· 다음 마감: ${taskLine(next, l.today, true)}`] : []),
    link('프로젝트 열기', `/projects?id=${p.id}`),
  ].join('\n')
}

async function contact(m: Match, l: Look): Promise<string | null> {
  const query = String(m.args.name)
  const [clients, found] = await Promise.all([l.run('search_clients', { query }) as Promise<Row[]>, l.run('intranet_search', { query, kinds: ['contacts'] }) as Promise<{ contacts?: unknown }>])
  if (!Array.isArray(found.contacts)) return null // 못 읽음
  const reach = (r: Row) => [r.phone, r.email].filter(Boolean).join(' · ') || '연락처가 적혀 있지 않음'
  const w = flat(query)
  // 거래처 찾기는 메모까지 보므로 이름에 든 것만 남긴다
  const rows = [
    ...(found.contacts as Row[]).map(c => `${link([c.name, c.title].filter(Boolean).join(' '), `/clients?id=${c.client_id}`)} · ${reach(c)}`),
    ...clients.filter(c => flat(c.name).includes(w)).map(c => `${link(String(c.name), `/clients?id=${c.id}`)} · ${reach(c)}`),
  ]
  return rows.length ? list(`'${cut(query)}' 연락처 ${rows.length}건입니다.`, rows, link('거래처 화면 열기', '/clients')) : `'${cut(query)}' 이름을 거래처와 연락처에서 찾지 못했습니다.\n${link('거래처 화면 열기', '/clients')}`
}

async function find(m: Match, l: Look): Promise<string | null> {
  const name = String(m.args.name)
  const kinds = m.args.kind === 'mail' ? ['mail'] : m.args.kind === 'files' ? ['files'] : ['projects', 'tasks', 'clients', 'files', 'research', 'mail']
  const words = name.split(/\s+/).filter(w => w.length >= 2)
  const longest = [...words].sort((a, b) => b.length - a.length)[0]
  const label: Record<string, string> = { projects: '프로젝트', tasks: '할 일', clients: '거래처', files: '파일', research: '리서치', mail: '메일' }
  let missed = false
  const text = (r: Row) => String(r.name ?? r.title ?? r.subject ?? '')
  for (const query of [...new Set([name, longest].filter(Boolean))]) {
    const got = (await l.run('intranet_search', { query, kinds })) as Row
    const rows: string[] = []
    let n = 0
    for (const k of kinds) {
      if (!Array.isArray(got[k])) { missed = true; continue }
      // 낱말 하나로 넓혀 찾았으면 나머지 낱말도 이름에 있는 것만
      const hit = (got[k] as Row[]).filter(r => query === name || words.every(w => flat(`${text(r)} ${r.folder ?? ''}`).includes(flat(w))))
      n += hit.length
      for (const r of hit.slice(0, kinds.length > 1 ? 2 : 6)) {
        const when = md(r.modified ?? r.sent_at ?? r.due_date ?? '')
        rows.push([kinds.length > 1 ? label[k] : '', link(text(r), k === 'mail' ? null : r.open), k === 'mail' ? cut(r.from_name, 20) : '', when].filter(Boolean).join(' · '))
      }
    }
    if (rows.length) return [`'${cut(name)}'${kinds.length > 1 ? '로' : ` ${label[kinds[0]]}에서`} 찾은 것입니다.`, ...rows.slice(0, 5).map(r => `· ${r}`), n > 5 ? '더 있을 수 있습니다. 낱말을 더 적으면 좁혀집니다.' : ''].filter(Boolean).join('\n')
  }
  if (missed) return null // 못 읽은 것이 있으면 없다고 하지 않는다
  return `'${cut(name)}'${kinds.length > 1 ? '로 찾은 것이' : ` ${label[kinds[0]]}이`} 없습니다. 이름에 든 낱말로 다시 적어 주세요.`
}

const ADMIN_ONLY = '이 내용은 관리자만 볼 수 있습니다.'

async function attendance(l: Look): Promise<string> {
  const all = (await l.run('attendance', {})) as { name: string; status: string; 출근: string | null }[]
  const inn = all.filter(p => p.출근), out = all.filter(p => !p.출근)
  const some = (v: string[]) => (v.length > 12 ? `${v.slice(0, 12).join(', ')} 외 ${v.length - 12}명` : v.join(', ') || '없음')
  return [`오늘 출근은 ${all.length}명 가운데 ${inn.length}명입니다.`, `· 출근: ${some(inn.map(p => `${p.name} ${p.출근}`))}`, `· 기록 없음: ${some(out.map(p => p.name))}`, link('근태 화면 열기', '/team?tab=attendance')].join('\n')
}

async function money(m: Match, l: Look): Promise<string> {
  const recv = m.intent === 'receivable'
  const where = link(recv ? '받을 돈 화면 열기' : '결제 화면 열기', recv ? '/overdue?scope=pay' : '/approvals')
  if (!l.admin) return ADMIN_ONLY
  if (!l.ceo) return `금액은 화면에서 확인해 주세요.\n${where}`
  const view = recv ? 'receivables' : 'payables'
  const cos = m.args.company ? [m.args.company] : (['더위클리', '아트리어'] as const)
  const got = await Promise.all(cos.map(company => l.run('accounting', { view, company }) as Promise<{ total: number; late_total: number; count: number; rows: Row[] }>))
  // 두 회사는 따로 적고 더하지 않는다
  const rows = got.flatMap((g, i) => {
    const top = g.rows.filter(r => Number(r.late_days) > 0)[0]
    return [`· ${cos[i]}: ${num(g.total)} · ${g.count}건 · 예정일 지난 것 ${num(g.late_total)}`, ...(top ? [`· ${cos[i]} 가장 오래된 것: ${cut(top.who ?? top.project ?? top.item, 24)} ${num(Number(top.amount))} (${top.late_days}일 지남)`] : [])]
  })
  return [recv ? '아직 받지 못한 돈입니다.' : '아직 나가지 않은 돈입니다.', ...rows, `부가세 포함 금액이고, 프로젝트가 없는 건은 빠져 있습니다. ${where}`].join('\n')
}

async function ads(m: Match, l: Look): Promise<string> {
  const where = link('광고 화면 열기', '/review?s=ads')
  if (!l.admin) return `광고 숫자는 화면에서 확인해 주세요.\n${where}`
  const day = add(l.today, -1)
  const rows = await l.ads(add(day, -13), day)
  const cos = m.args.company ? [m.args.company] : (['더위클리', '아트리어'] as const)
  const KO: Record<string, string> = { Google: '구글', Meta: '메타', Naver: '네이버' }
  const sum = (v: (number | null)[]) => (v.some(x => x == null) ? null : v.reduce<number>((a, x) => a + Number(x), 0))
  const say = (n: number | null) => (n == null ? '확인 안 됨' : num(n))
  const out: string[] = []
  for (const co of cos) {
    // 회사 나누기는 화면(lib/adWorkspace.ts adCompany)과 같은 규칙
    const own = rows.filter(r => /^(\[아트리어\]|AR_|ARTERIOR_)/.test(r.campaign) === (co === '아트리어'))
    const plats = [...new Set(own.map(r => r.platform))].sort()
    if (!plats.length) { out.push(`· ${co}: 최근 2주 광고 자료 없음`); continue }
    for (const p of plats) {
      const y = own.filter(r => r.platform === p && r.date === day)
      out.push(`· ${co} ${KO[p] ?? p}: ${y.length ? `비용 ${say(sum(y.map(r => r.cost)))} · 클릭 ${say(sum(y.map(r => r.clicks)))} · ${p === 'Google' ? '전환' : '문의'} ${say(sum(y.map(r => r.conversions)))}` : '확인 안 됨'}`)
    }
  }
  return [`어제(${md(day)}) 광고 숫자입니다.`, ...out, where].join('\n')
}

async function aiCost(l: Look): Promise<string | null> {
  if (!l.admin) return ADMIN_ONLY
  const b = await l.spend()
  if (!b || !(b.cap > 0)) return null
  return `이번 달 AI 비용은 ${b.spent.toFixed(1)}달러이고, 한도 ${b.cap.toFixed(0)}달러의 ${Math.round((b.spent / b.cap) * 100)}%입니다.\n${link('AI 팀·비용 열기', '/agents')}`
}

/** 안내 자료의 낱말이 그대로 들어 있고, 남는 말도 그 안내의 제목 · 낱말에 있을 때만 (지우는 법을 물었는데 만드는 법을 알려 주지 않게) */
function howto(m: Match): string | null {
  const q = flat(m.args.name)
  const hit = GUIDES.map(g => {
    const keys = g.keywords.map(flat).filter(k => q.includes(k)).sort((a, b) => b.length - a.length)
    const rest = keys.reduce((t, k) => t.replace(k, ''), q)
    const fits = !rest || /^(쓰|하|보|사용|이용)$/.test(rest) || flat([g.title, ...g.keywords].join(' ')).includes(rest.replace(/드$/, '들').replace(/리$/, '리기'))
    return { g, n: fits ? keys[0]?.length ?? 0 : 0 }
  }).filter(x => x.n >= 2).sort((a, b) => b.n - a.n)
  if (!hit.length || (hit[1] && hit[1].n === hit[0].n)) return null
  const g = hit[0].g
  return [`${g.title}`, ...g.steps.slice(0, 5).map((s, i) => `${i + 1}. ${s}`), link('그 화면 열기', g.path)].join('\n')
}

/** 메뉴 설명과 대신 하는 일. 메뉴 이름이 아니거나 볼 수 없는 메뉴면 null (관리자 메뉴가 있다는 것도 말하지 않음) */
function deeds(m: Match, l: Look): string | null {
  const key = m.args.name ? menuKey(m.args.name) : null
  if (m.args.name && !key) return null
  return explainDeeds(key, { admin: l.admin, ceo: l.ceo })?.replace(/\]\(\//g, `](${SITE}/`) ?? null
}

/** 규칙의 답. null 이거나 오류가 나면 AI 가 이어 받는다 */
export async function runRule(m: Match, l: Look): Promise<string | null> {
  switch (m.intent) {
    case 'schedule': return await schedule(m, l)
    case 'tasks': return await myTasks(m, l)
    case 'late': return await late(m, l)
    case 'approvals': return await approvals(l)
    case 'mail': return await mail(m, l)
    case 'project': return await project(m, l)
    case 'contact': return await contact(m, l)
    case 'find': return await find(m, l)
    case 'attendance': return await attendance(l)
    case 'receivable':
    case 'payable': return await money(m, l)
    case 'ads': return await ads(m, l)
    case 'ai_cost': return await aiCost(l)
    case 'howto': return howto(m)
    case 'deeds': return deeds(m, l)
    default: return null
  }
}
