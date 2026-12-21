// 프로젝트 마감 점검 (2026-12-20 대표 '제안 모두 실행해' — 완료 15곳 중 6곳에 안 끝난 수금 줄이 남고 '참고할 점'은 0곳이었음).
// 상태를 '완료'로 바꾸거나 종료일이 지나면 받을 돈 · 줄 돈 · 계산서 · 남은 할 일 · 준공 사진 · 참고할 점을 한 칸에서 확인.
// 이미 있는 자료로 계산만 한다 · AI 없음.

export interface ClosePayment {
  direction: string
  status: string
  amount: number
  is_estimate?: boolean
  tax_invoice?: string | null
  contract_type?: string | null
  card_paid?: boolean
  category?: string | null
  payee?: string | null
}
export interface CloseTask { title: string; status: string; due_date: string | null; completed_at: string | null }
export interface CloseFile { name: string; path: string | null; mime_type: string | null }
export interface CloseLog { log_date: string; content: string; user_id: string | null }
export interface CloseProject {
  code?: string | null
  status: string
  start_date: string | null
  end_date: string | null
  lessons?: string | null
  drive_url?: string | null
  closeout_at?: string | null
}

export type CloseState = 'ok' | 'todo' | 'na'
export type CloseId = 'receive' | 'pay' | 'invoice' | 'tasks' | 'photos' | 'lessons'
export interface CloseItem {
  id: CloseId
  label: string
  state: CloseState
  text: string
  /** 금액이 있는 항목(받을 돈 · 줄 돈)의 합계 — 화면이 숫자와 콤마로 보여 줌 */
  amount?: number
}

const OPEN = (s: string) => s !== '완료' && s !== '취소'
const real = (p: ClosePayment) => !p.is_estimate

/** 점검 칸을 보일 때: 완료인데 아직 마감 확인 전('done') · 진행 중인데 종료일이 지남('ended') */
export function closeoutDue(p: CloseProject, today: string): 'done' | 'ended' | null {
  if (p.closeout_at) return null
  if (p.code && /^[A-Z]{2}0000$/.test(p.code)) return null // 경영업무(연번 0000)는 끝나는 프로젝트가 아님
  if (p.status === '완료') return 'done'
  if (p.status === '진행' && p.end_date && p.end_date < today) return 'ended'
  return null
}

/** 준공 사진: 경로에 '준공'이 든 폴더의 사진 · 영상 (맥에서 만든 풀어쓴 한글 이름도 맞춤) */
export function finishPhotos(files: readonly CloseFile[]): number {
  return files.filter(f => {
    const path = (f.path ?? '').normalize('NFC')
    const media = /^(image|video)\//.test(f.mime_type ?? '') || /\.(jpe?g|png|heic|webp|gif|mp4|mov)$/i.test(f.name)
    return media && path.includes('준공')
  }).length
}

export function closeoutItems(input: { project: CloseProject; payments: readonly ClosePayment[]; tasks: readonly CloseTask[]; files: readonly CloseFile[] }): CloseItem[] {
  const { project, tasks, files } = input
  const pays = input.payments.filter(real)
  const sum = (rows: ClosePayment[]) => rows.reduce((a, r) => a + (Number(r.amount) || 0), 0)

  const recvAll = pays.filter(p => p.direction === '수금' && p.status !== '취소')
  const recvOpen = recvAll.filter(p => OPEN(p.status))
  const payAll = pays.filter(p => p.direction === '지급' && p.status !== '취소')
  const payOpen = payAll.filter(p => OPEN(p.status))

  // 계산서: 매출은 발행 안 한 것, 매입은 지급은 끝났는데 못 받은 것 (카드 결제 · 계산서 계약이 아닌 것은 제외)
  const notIssued = recvAll.filter(p => p.tax_invoice === '미발행').length
  const notReceived = payAll.filter(p => p.status === '완료' && !p.card_paid && (p.contract_type === '세금계산서' || p.contract_type === '계산서') && p.tax_invoice === '미발행').length

  const openTasks = tasks.filter(t => t.status !== '완료').length
  const photos = finishPhotos(files)
  const hasLessons = !!(project.lessons ?? '').trim()

  return [
    {
      id: 'receive', label: '받을 돈',
      state: !recvAll.length ? 'na' : recvOpen.length ? 'todo' : 'ok',
      text: !recvAll.length ? '수금 줄이 없습니다' : recvOpen.length ? `아직 안 들어온 수금 ${recvOpen.length}건` : '모두 받았습니다',
      amount: recvOpen.length ? sum(recvOpen) : undefined,
    },
    {
      id: 'pay', label: '줄 돈',
      state: !payAll.length ? 'na' : payOpen.length ? 'todo' : 'ok',
      text: !payAll.length ? '지급 줄이 없습니다' : payOpen.length ? `아직 안 준 결제 ${payOpen.length}건` : '모두 지급했습니다',
      amount: payOpen.length ? sum(payOpen) : undefined,
    },
    {
      id: 'invoice', label: '계산서',
      state: !recvAll.length && !payAll.length ? 'na' : notIssued || notReceived ? 'todo' : 'ok',
      text: !recvAll.length && !payAll.length ? '결제 기록이 없습니다'
        : notIssued || notReceived ? [notIssued ? `발행 안 한 매출 ${notIssued}건` : '', notReceived ? `못 받은 매입 ${notReceived}건` : ''].filter(Boolean).join(' · ')
        : '빠진 계산서가 없습니다',
    },
    {
      id: 'tasks', label: '남은 할 일',
      state: !tasks.length ? 'na' : openTasks ? 'todo' : 'ok',
      text: !tasks.length ? '할 일 기록이 없습니다' : openTasks ? `끝나지 않은 할 일 ${openTasks}건` : '모두 끝났습니다',
    },
    {
      id: 'photos', label: '준공 사진',
      state: !project.drive_url ? 'na' : photos ? 'ok' : 'todo',
      text: !project.drive_url ? '드라이브 폴더가 연결되지 않았습니다' : photos ? `준공 사진 폴더에 ${photos}개` : '준공 사진 폴더에 사진이 없습니다',
    },
    {
      id: 'lessons', label: '참고할 점',
      state: hasLessons ? 'ok' : 'todo',
      text: hasLessons ? '적어 두었습니다' : '아직 없습니다 — 아래에서 초안을 채워 고쳐 주세요',
    },
  ]
}

export const closeoutLeft = (items: readonly CloseItem[]) => items.filter(i => i.state === 'todo').length

const SKIP_CATEGORY = /^(노무비|운영비|자재 구매|광고주)$/
const SKIP_PAYEE = /^(기타|발주처)$/
const dot = (d: string) => d.slice(0, 10).replace(/-/g, '.')
const dayNum = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86_400_000

/**
 * '참고할 점' 초안: 기간 · 함께 한 업체 · 일정 지킨 정도 · 업무 일지에서 눈여겨볼 기록을 자료에서 채우고, 좋았던 점 · 바꿀 점은 사람이 적게 비워 둠.
 * 금액은 넣지 않는다(끝난 프로젝트 카드는 팀원 모두가 봄) — 금액이 적힌 일지 줄도 뺌.
 */
const WATCH = /문제|지연|변경|재시공|재작업|추가|클레임|하자|누락|파손|수정 요청|민원|사고|늦어/
const MONEY = /\d{1,3}(,\d{3})+|\d+\s*(만\s*)?원/
export function lessonsDraft(input: { project: CloseProject; payments: readonly ClosePayment[]; tasks: readonly CloseTask[]; logs?: readonly CloseLog[]; nameOf?: (id: string) => string }): string {
  const { project, tasks } = input
  const out: string[] = []
  if (project.start_date) {
    const days = project.end_date ? Math.round(dayNum(project.end_date) - dayNum(project.start_date)) + 1 : null
    out.push('■ 기간', `· ${dot(project.start_date)}${project.end_date ? ` ~ ${dot(project.end_date)}` : ''}${days && days > 0 ? ` (${days}일)` : ''}`)
  }
  const byCat = new Map<string, Map<string, number>>()
  for (const p of input.payments) {
    if (p.direction !== '지급' || p.status === '취소' || p.is_estimate) continue
    const cat = (p.category ?? '').trim(); const who = (p.payee ?? '').trim()
    if (!cat || !who || SKIP_CATEGORY.test(cat) || SKIP_PAYEE.test(who)) continue
    const m = byCat.get(cat) ?? new Map<string, number>()
    m.set(who, (m.get(who) ?? 0) + 1)
    byCat.set(cat, m)
  }
  if (byCat.size) {
    out.push('■ 함께 한 업체')
    for (const [cat, m] of [...byCat].slice(0, 8)) out.push(`· ${cat}: ${[...m].sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]).join(' · ')}`)
  }
  const done = tasks.filter(t => t.status === '완료')
  if (tasks.length) {
    const late = done
      .filter(t => t.due_date && t.completed_at && t.completed_at.slice(0, 10) > t.due_date)
      .map(t => ({ title: t.title, days: Math.round(dayNum(t.completed_at!.slice(0, 10)) - dayNum(t.due_date!)) }))
      .sort((a, b) => b.days - a.days)
    out.push('■ 일정', `· 끝낸 할 일 ${done.length}건${late.length ? ` · 그중 기한을 넘겨 끝낸 일 ${late.length}건` : ' · 기한을 넘긴 일 없음'}`)
    for (const l of late.slice(0, 3)) out.push(`· 늦어진 일: ${l.title} (${l.days}일)`)
  }
  const logs = [...(input.logs ?? [])].filter(l => l.content.trim()).sort((x, y) => x.log_date.localeCompare(y.log_date))
  if (logs.length) {
    const who = [...new Set(logs.map(l => l.user_id).filter((x): x is string => !!x))].map(id => input.nameOf?.(id) ?? '').filter(Boolean)
    const first = logs[0].log_date, last = logs[logs.length - 1].log_date
    out.push('■ 업무 일지', `· 기록 ${logs.length}건 (${dot(first).slice(5)}${last !== first ? ` ~ ${dot(last).slice(5)}` : ''})${who.length ? ` · 적은 사람 ${who.slice(0, 5).join(' · ')}` : ''}`)
    const seen = new Set<string>()
    const watch = logs.filter(l => WATCH.test(l.content) && !MONEY.test(l.content)).filter(l => { const k = l.content.trim().slice(0, 40); if (seen.has(k)) return false; seen.add(k); return true })
    for (const l of watch.slice(-4)) {
      const line = l.content.trim().split('\n')[0]
      out.push(`· 눈여겨볼 기록 ${dot(l.log_date).slice(5)}: ${line.length > 80 ? `${line.slice(0, 79)}…` : line}`)
    }
  }
  out.push('■ 좋았던 점', '· ', '■ 다음에 바꿀 점', '· ')
  return out.join('\n').slice(0, 2000)
}
