// '자동으로 도는 일' (2026-12-19 · 관리 화면): 예약 작업이 언제 돌고 마지막에 어떻게 끝났는지 한눈에.
// 서버(admin_automation_overview)는 이름 · 예약 글 · 실행 기록만 주고, 사람 말 이름과 묶음은 여기 표 한 곳에서 붙임.
// 새 예약 작업을 만들면 AUTO_CATALOG 에 한 줄 — 없으면 '그 밖' 묶음에 원래 이름으로 보임.

export interface AutoJob {
  name: string
  schedule: string
  active: boolean
  last_status: string | null
  last_start: string | null
  last_ms: number | null
  last_note: string | null
  runs_24h: number
  fails_24h: number
}
export interface AutoStep {
  step: string
  label: string | null
  every_min: number | null
  at_hours: number[] | null
  at_minutes: number[] | null
  at_dow: number | null
  enabled: boolean
  last_ok: string | null
  last_error_at: string | null
  fails: number
  last_ms: number | null
}
export interface AutomationOverview { at: string; jobs: AutoJob[]; steps: AutoStep[]; agents: { n: number; on: number } }

export const AUTO_GROUPS = ['알림 · 근태', '메일 · 드라이브 · 메신저', '영업', '광고 · 마케팅 · 검색', '설계 · 물가', '회계 · 정부지원', 'AI', '바깥 자료', '시스템', '그 밖'] as const
export type AutoGroup = typeof AUTO_GROUPS[number]

/** 예약 작업 이름 → [묶음, 사람 말 이름, 하는 일] */
export const AUTO_CATALOG: Record<string, [AutoGroup, string, string]> = {
  wkly_absent_alert: ['알림 · 근태', '미출근 알림', '출근 기준 30분 뒤 출근 기록이 없는 사람과 관리자에게 (주말 · 공휴일 · 휴가 제외)'],
  approval_stale: ['알림 · 근태', '밀린 결재 다시 알림', '3일 넘게 기다리는 결재 · 휴가 · 외근 신청을 결재할 사람에게 (사흘에 한 번)'],
  doc_confirm_due: ['알림 · 근태', '대표 확인 마감 알림', '견적서 · 제안서 확인 마감 하루 전 · 3시간 전에 확인할 사람에게 · 확정한 뒤 바뀐 파일은 확정을 풂'],
  wkly_daily_digest: ['알림 · 근태', '아침 요약 알림', '오늘 마감 · 기한 지난 할 일, 결제 · 수금 예정'],
  wkly_notify_due_tasks: ['알림 · 근태', '할 일 알람', '알람 시각이 된 할 일을 담당자에게'],
  wkly_saved_reminders: ['알림 · 근태', '맡겨 둔 알림', '비서 · 화면에서 예약해 둔 알림을 시각에 맞춰'],
  wkly_worklog_reminder: ['알림 · 근태', '업무 일지 알림', '출근했는데 오늘 일지가 없는 사람에게'],
  wkly_assistant_evening: ['알림 · 근태', '비서 저녁 정리', '오늘 끝낸 일 · 밀린 일 · 내일 할 일을 비서 대화방에'],
  notification_relay: ['알림 · 근태', '안 읽은 중요 알림 전하기', '20분 넘게 안 읽은 문의 · 결재 · 멘션 · 맡은 일 알림을 그 사람 비서 대화방에 한 줄'],
  notification_morning: ['알림 · 근태', '팀원 아침 알림', '급하지 않은 알림을 평일 아침 한 통으로 (결재 · 멘션 · 문의 · 맡은 할 일은 바로)'],
  rule_morning_brief: ['알림 · 근태', '비서 아침 정리', '평일 08:30 일정 · 마감 · 지연 · 결재 · 새 메일을 비서 대화방에 여섯 줄 안으로 (AI 안 씀)'],
  rule_mail_watch: ['알림 · 근태', '새 메일 확인', '진행 중인 프로젝트에 새 메일이 왔을 때만 관리자에게 (평일 낮 · AI 안 씀)'],
  notifications_expire: ['알림 · 근태', '묵은 알림 정리', '14일 넘게 안 읽은 알림을 읽음으로 (지우지 않음 · 읽음 통계에는 안 셈)'],
  assistant_stale_tasks: ['알림 · 근태', '월요일 밀린 일 정리 글', 'AI 가 만든 할 일이 2주 넘게 그대로면 비서 대화방에 정리 링크 한 줄'],
  wkly_assistant_ensure: ['알림 · 근태', '새 팀원 비서 만들기', '비서가 없는 팀원에게 비서 계정을'],
  wkly_apply_work_plans: ['알림 · 근태', '외근 · 재택 반영', '승인된 오늘의 외근 · 재택 · 현장 직출을 오늘 상태에'],
  wkly_attendance_monthly: ['알림 · 근태', '월 근태 보고', '지난달 근태 요약을 관리자에게'],
  wkly_weekly_report_drafts: ['알림 · 근태', '주간 보고 자동 채움', '이번 주 업무 일지 · 끝낸 일로 주간 보고를 채움 (팀원 알림 없음)'],
  wkly_weekly_report_monday: ['알림 · 근태', '주간 보고 취합본', '지난주 주간 보고를 새로 채우고 취합본을 대표에게'],
  wkly_payments_overdue: ['알림 · 근태', '기한 지난 결제 알림', '지급 · 수금 예정일이 지난 결제'],
  wkly_subscriptions_due: ['알림 · 근태', '구독 결제 예정 알림', '곧 결제되는 구독'],
  company_subscription_tick: ['알림 · 근태', '프로그램 구독 갱신 알림', '갱신 3일 전(연 구독은 14일 전에도) 관리자에게'],
  approval_followups: ['알림 · 근태', '결재 승인 뒤 실행', '대표가 승인한 결재를 올린 AI 에게 곧바로 맡김'],
  pc_commands_sweep: ['알림 · 근태', '비서 PC 명령 정리', '10분 넘게 안 받아 간 PC 명령을 만료로'],

  wkly_gmail_sync: ['메일 · 드라이브 · 메신저', '회사 메일 받기', '지메일 색인 · 첨부 저장 · 프로젝트 자동 연결'],
  naver_mail_sync: ['메일 · 드라이브 · 메신저', '네이버 메일 받기', '네이버 메일 제목 · 보낸 사람 색인'],
  wkly_mail_link_threads: ['메일 · 드라이브 · 메신저', '메일 대화 따라 붙이기', '같은 대화의 메일을 같은 프로젝트에'],
  wkly_gdrive_sync: ['메일 · 드라이브 · 메신저', '드라이브 동기화', '바뀐 파일 색인 · 수신방 분류 · 새 폴더 가져오기'],
  wkly_drive_tidy: ['메일 · 드라이브 · 메신저', '드라이브 맨 위 정리', '맨 위에는 연도 폴더만 두고 나머지는 보관 폴더로'],
  field_photos_move: ['메일 · 드라이브 · 메신저', '현장 사진 제자리로', '임시로 저장된 현장 사진을 프로젝트 현장사진 폴더로'],
  site_photos_drive: ['메일 · 드라이브 · 메신저', '실측 사진 드라이브 저장', '실측 사진 원본 · 치수선 사진을 프로젝트 03.현장일보 › 01.현장사진 › 날짜_실측사진으로'],
  project_covers: ['메일 · 드라이브 · 메신저', '프로젝트 대표 사진', '드라이브 사진에서 프로젝트 카드 사진을 고름'],
  wkly_slack_sync: ['메일 · 드라이브 · 메신저', '슬랙 가져오기', '연결한 채널의 새 글 · 파일'],
  chat_archive_quiet: ['메일 · 드라이브 · 메신저', '조용한 대화방 보관', '30일 글 없는 그룹방을 보관으로'],
  figma_sync: ['메일 · 드라이브 · 메신저', '피그마 보드 읽기', '프로젝트에 연결한 피그마의 바뀐 내용'],
  figma_token_expiry: ['메일 · 드라이브 · 메신저', '피그마 열쇠 만료 알림', '만료 7일 · 1일 전 관리자에게'],

  wkly_sales_pulse: ['영업', '영업 맥박', '영업 단계(아래 목록)를 차례로 실행'],
  bid_notices_close: ['영업', '입찰 공고 마감 처리', '마감 시각이 지난 공고를 마감으로'],

  ad_autopilot: ['광고 · 마케팅 · 검색', '광고 자동 운영', '메타 · 네이버 광고 수치를 받고(꺼져 있어도 수치는 받음) 규칙으로 판단'],
  post_metrics: ['광고 · 마케팅 · 검색', '게시물 숫자 기록', '매일 오전 9시 35분 인스타그램 · 유튜브의 조회 · 반응 · 팔로워'],
  ad_competitors: ['광고 · 마케팅 · 검색', '경쟁사 추적', '경쟁사 블로그 · 유튜브 새 글'],
  seo_questions: ['광고 · 마케팅 · 검색', '검색 질문 순위 재기', '질문 스무 개를 네이버 · 구글 · 빙에서 몇 위인지 (AI 안 씀)'],
  seo_auto_check: ['광고 · 마케팅 · 검색', '검색 노출 자동 점검', '두 홈페이지의 기술 항목 9가지'],
  collab_expire_cut: ['메일 · 드라이브 · 메신저', '기간 끝난 외부인 정리', '기간이 끝난 외부인이 보드의 실시간 커서를 더 듣지 못하게'],
  instagram_token_refresh: ['광고 · 마케팅 · 검색', '인스타그램 연결 갱신', '60일 토큰을 새로 받음'],
  media_ours: ['광고 · 마케팅 · 검색', '우리 SNS 게시물', '인스타그램 · 유튜브 우리 계정 최신 글'],
  media_popular_youtube: ['광고 · 마케팅 · 검색', '한국 인기 영상', '유튜브 인기 쇼츠 · 인기 동영상'],
  trend_youtube: ['광고 · 마케팅 · 검색', '유튜브 인기 순위 리서치', '인기 동영상 순위를 리서치 자료로'],

  design_price_refs: ['설계 · 물가', '물가 기준 받기', '조달청 가격 정보'],
  design_g2b_mall: ['설계 · 물가', '나라장터 계약 단가', '새벽에 조금씩 (하루 8쪽)'],
  design_g2b_catalog: ['설계 · 물가', '나라장터 자재목록', '새벽에 조금씩'],
  design_g2b_vendors_weekly: ['설계 · 물가', '나라장터 업체 정보', '주 1회'],

  acct_holiday_sync: ['회계 · 정부지원', '공휴일 받기', '한국천문연구원 특일 정보'],
  acct_tax_alert: ['회계 · 정부지원', '세무 일정 알림', '신고 · 납부 기한 7 · 3 · 1일 전 대표에게'],
  gov_daily_alert: ['회계 · 정부지원', '정부지원사업 알림', '새 추천 공고 · 마감 임박을 대표에게'],
  gov_sync_bizinfo: ['회계 · 정부지원', '기업마당 공고 받기', '새 지원사업 공고'],
  gov_sync_kstartup: ['회계 · 정부지원', 'K-Startup 공고 받기', '모집 중인 창업 지원 공고'],

  rule_reports: ['AI', '규칙으로 쓰는 보고', '인터뷰 진행 점검 · 경영 브리핑 · 회사마다 광고 운영 일지 (AI 안 씀)'],
  api_agents: ['AI', 'API 에이전트 실행기', '시각이 된 에이전트를 실행 (목록은 AI 팀·비용)'],
  wkly_agent_schedules: ['AI', 'AI 팀원 예약 지시', '비서 · AI 팀원에게 예약해 둔 지시'],
  anthropic_cost_sync: ['AI', 'AI 실제 비용 받기', 'Console 비용 보고'],
  anthropic_credit_roll: ['AI', 'AI 크레딧 만료일 넘김', '구독이 이어지는 동안 만료일을 한 달씩'],

  kma_weather: ['바깥 자료', '날씨 받기', '기상청 단기예보 (합정)'],
  congest_collect: ['바깥 자료', '혼잡도 모으기', '상권 혼잡도 기록'],
  congest_fetch: ['바깥 자료', '혼잡도 받기', '상권 혼잡도 자료'],
  tour_fill_links: ['바깥 자료', '축제 링크 채우기', '축제 · 행사 자료의 빈 링크'],
  tour_sync_festivals: ['바깥 자료', '축제 · 행사 받기', '관광공사 축제 일정'],
  tour_sync_visitors: ['바깥 자료', '방문객 수 받기', '지역 방문객 통계'],
  geocode_tick: ['바깥 자료', '주소 좌표 찾기', '주소를 지도 좌표로'],

  wkly_server_health: ['시스템', '서버 지킴이', '예약 작업이 느려지거나 실패가 몰리면 대표에게'],
  wkly_cron_history_cleanup: ['시스템', '실행 기록 정리', '예약 작업 실행 기록을 사흘 치만'],
  wkly_housekeeping: ['시스템', '묵은 자료 정리', '읽은 지 오래된 알림 등'],
  wkly_push_cleanup: ['시스템', 'PC 알림 등록 정리', '30일 안 열린 브라우저 등록 삭제'],
  wkly_capability_daily: ['시스템', '능력 지표 측정', '일곱 축 점수를 하루 한 번'],
}

const pad = (n: number) => String(n).padStart(2, '0')
const DOW = ['일', '월', '화', '수', '목', '금', '토']

/** 'a,b,c' · 'a-b' · 'a-b/n' · '* /n' · 숫자 → 값 목록 (0..max). 못 읽으면 null */
function expand(f: string, max: number): number[] | null {
  const out = new Set<number>()
  for (const part of f.split(',')) {
    const m = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part.trim())
    if (!m) return null
    const step = m[2] ? Number(m[2]) : 1
    if (!step) return null
    let a = 0, b = max
    if (m[1] !== '*') { const [x, y] = m[1].split('-').map(Number); a = x; b = y ?? (m[2] ? max : x) }
    if (a > max || b > max || a > b) return null
    for (let v = a; v <= b; v += step) out.add(v)
  }
  return [...out].sort((x, y) => x - y)
}

/** 요일 묶음을 사람 말로 */
function dowKo(days: number[]): string {
  const s = [...new Set(days.map(d => d % 7))].sort((a, b) => a - b)
  if (s.length === 7) return '매일'
  if (s.join() === '1,2,3,4,5') return '평일'
  if (s.join() === '0,6') return '주말'
  return s.length === 1 ? `매주 ${DOW[s[0]]}요일` : `매주 ${s.map(d => DOW[d]).join(' · ')}`
}

/** 예약 글(cron · UTC) → 한국 시각 기준 사람 말. 못 읽는 꼴은 원래 글 그대로 */
export function cronKo(schedule: string): string {
  const f = schedule.trim().split(/\s+/)
  if (f.length !== 5) return schedule
  const [mi, ho, dom, mon, dow] = f
  if (mon !== '*') return schedule
  const mins = expand(mi, 59)
  if (!mins?.length) return schedule
  if (ho === '*') {
    if (dom !== '*' || dow !== '*') return schedule
    if (mins.length === 60) return '1분마다'
    if (mins.length === 1) return `매시 ${mins[0]}분`
    const gap = mins[1] - mins[0]
    const even = mins.every((v, i) => i === 0 || v - mins[i - 1] === gap) && Math.abs(60 - (mins[mins.length - 1] - mins[0]) - gap) <= gap
    return even ? `${gap}분마다` : `한 시간에 ${mins.length}번`
  }
  const hours = expand(ho, 23)
  if (!hours?.length || mins.length !== 1) return schedule
  const m = mins[0]
  if (/^\*\/\d+$/.test(ho) && dom === '*' && dow === '*') return `${ho.slice(2)}시간마다 (${m}분)`
  // 한국 시각으로 (+9시간) — 자정을 넘으면 날짜 · 요일이 하루 밀림
  const kst = hours.map(h => ({ h: (h + 9) % 24, next: h + 9 >= 24 }))
  const times = kst.map(t => `${pad(t.h)}:${pad(m)}`).sort()
  const shift = kst.every(t => t.next) ? 1 : kst.some(t => t.next) ? null : 0
  let day = '매일'
  if (dom !== '*') {
    const d = expand(dom, 31)
    if (!d || d.length !== 1 || dow !== '*' || shift === null) return schedule
    day = `매달 ${d[0] + shift}일`
  } else if (dow !== '*') {
    const d = expand(dow, 7)
    if (!d || shift === null) return schedule
    day = dowKo(d.map(v => v + shift))
  }
  if (times.length === 1) return `${day} ${times[0]}`
  const shown = times.length > 4 ? `${times.slice(0, 3).join(' · ')} …` : times.join(' · ')
  return `${day === '매일' ? '하루' : day} ${times.length}번 (${shown})`
}

/** 영업 맥박 단계의 주기 (시각은 UTC 로 저장돼 있음) */
export function stepWhen(s: Pick<AutoStep, 'every_min' | 'at_hours' | 'at_minutes' | 'at_dow'>): string {
  if (s.every_min) return s.every_min >= 60 && s.every_min % 60 === 0 ? `${s.every_min / 60}시간마다` : `${s.every_min}분마다`
  const hs = s.at_hours ?? [], ms = s.at_minutes ?? []
  if (!hs.length) return '부를 때만'
  const times = hs.map((h, i) => `${pad((h + 9) % 24)}:${pad(ms[i] ?? ms[0] ?? 0)}`).sort()
  const day = s.at_dow == null ? (times.length > 1 ? '하루' : '매일') : `매주 ${DOW[(s.at_dow + (hs.every(h => h + 9 >= 24) ? 1 : 0)) % 7]}요일`
  return times.length === 1 ? `${day} ${times[0]}` : `${day} ${times.length}번 (${times.length > 4 ? `${times.slice(0, 3).join(' · ')} …` : times.join(' · ')})`
}

export type AutoState = '정상' | '실패' | '꺼짐' | '기록 없음' | '도는 중'
/** 지금 상태: 꺼짐 → 지난 24시간 실패 · 마지막이 실패 → 도는 중 → 기록 없음(주 · 월 단위 작업은 사흘 치 기록에 없을 수 있음) → 정상 */
export function jobState(j: Pick<AutoJob, 'active' | 'last_status' | 'fails_24h'>): AutoState {
  if (!j.active) return '꺼짐'
  if (j.fails_24h > 0 || j.last_status === 'failed') return '실패'
  if (j.last_status === 'running' || j.last_status === 'starting' || j.last_status === 'connecting') return '도는 중'
  if (!j.last_status) return '기록 없음'
  return '정상'
}

export interface AutoRow extends AutoJob { label: string; what: string; when: string; state: AutoState }
/** 묶음별로 나눔 (실패가 있는 묶음 · 줄이 위로) */
export function groupJobs(jobs: readonly AutoJob[]): { group: AutoGroup; rows: AutoRow[]; fails: number }[] {
  const by = new Map<AutoGroup, AutoRow[]>()
  for (const j of jobs) {
    const c = AUTO_CATALOG[j.name]
    const row: AutoRow = { ...j, label: c?.[1] ?? j.name, what: c?.[2] ?? '', when: cronKo(j.schedule), state: jobState(j) }
    const g = c?.[0] ?? '그 밖'
    by.set(g, [...(by.get(g) ?? []), row])
  }
  const rank = (s: AutoState) => (s === '실패' ? 0 : s === '도는 중' ? 1 : s === '정상' ? 2 : s === '기록 없음' ? 3 : 4)
  return AUTO_GROUPS.filter(g => by.has(g)).map(g => {
    const rows = by.get(g)!.sort((a, b) => rank(a.state) - rank(b.state) || a.label.localeCompare(b.label, 'ko'))
    return { group: g, rows, fails: rows.filter(r => r.state === '실패').length }
  })
}

/** 맨 위 한 줄 요약 */
export function autoSummary(o: Pick<AutomationOverview, 'jobs' | 'steps'>): { total: number; on: number; failing: number; runs: number; fails: number; steps: number; stepsOn: number; stepFails: number } {
  const on = o.jobs.filter(j => j.active)
  return {
    total: o.jobs.length, on: on.length, failing: o.jobs.filter(j => jobState(j) === '실패').length,
    runs: o.jobs.reduce((n, j) => n + j.runs_24h, 0), fails: o.jobs.reduce((n, j) => n + j.fails_24h, 0),
    steps: o.steps.length, stepsOn: o.steps.filter(s => s.enabled).length, stepFails: o.steps.filter(s => s.enabled && s.fails > 0).length,
  }
}

/** 걸린 시간 */
export function msLabel(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return ''
  return ms < 1000 ? `${Math.round(ms)}ms` : ms < 60_000 ? `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)}초` : `${Math.round(ms / 60_000)}분`
}
