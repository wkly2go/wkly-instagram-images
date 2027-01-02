// DB 스키마(supabase/migrations)와 1:1로 맞춘 타입

type Role = 'admin' | 'member'

/** '현장' = 현장으로 바로 출근 (근태 기록의 '현장 직출' · 2026-12-13 대표 '현장도 만들어') */
export const TODAY_STATUSES = ['출근', '외근', '현장', '미팅', '재택', '휴가', '퇴근'] as const
export type TodayStatus = (typeof TODAY_STATUSES)[number]

export interface Profile {
  id: string
  email: string | null
  name: string
  role: Role
  active: boolean
  title: string | null
  today_status: TodayStatus
  status_message: string | null
  status_updated_at: string | null
  /** 프로필 사진 (256px 정사각 data URL) */
  photo?: string | null
  /** AI 팀원(에이전트) 계정 */
  is_agent: boolean
  /** AI 팀원을 맡은 사람 관리자 (0032) */
  manager_id?: string | null
  created_at: string
}

/** 인사기록: 본인·관리자만 조회, 관리자만 수정 */
export interface HrRecord {
  profile_id: string
  /** 고용한 회사 (급여명세서 · 인원 계산) */
  company?: string | null
  joined_on: string | null
  phone: string | null
  birthday: string | null
  address: string | null
  emergency_contact: string | null
  note: string | null
  /** 사원번호 */
  employee_no?: string | null
  /** 직급 (직함 profiles.title 과 별도) */
  rank?: string | null
  /** 급여 계좌 (본인 · 관리자만 봄) */
  bank_name?: string | null
  account_no?: string | null
  account_holder?: string | null
  /** 이번 연차 기간 조정 일수 (이월 · 포상 +, 선사용 · 차감 −) */
  leave_adjust?: number | null
  leave_note?: string | null
  updated_at?: string
  updated_by?: string | null
}

export const LEAVE_KINDS = ['연차', '반차', '병가', '경조사', '기타'] as const
export type LeaveKind = (typeof LEAVE_KINDS)[number]
type LeaveStatus = '신청' | '승인' | '반려'

/** 휴가: 본인 신청 → 관리자 승인. 연차 · 반차만 연차에서 차감 */
export interface LeaveRecord {
  id: string
  profile_id: string
  kind: LeaveKind
  start_date: string
  end_date: string
  days: number
  reason: string | null
  status: LeaveStatus
  decided_by: string | null
  decided_at: string | null
  created_by: string | null
  created_at: string
  /** 다른 사람 휴가: 날짜만 보이고 종류 · 사유 · 일수는 가림 (2026-11-06 개인 공간 비공개) */
  masked?: boolean
}

export type InstructionStatus = '대기' | '진행 중' | '완료' | '보류'

/** ERP 에서 AI 팀원에게 직접 지시 → 에이전트가 처리하고 답을 남김 */
/** 인트라넷에서 만든 AI 팀원 설정 (계정은 profiles 의 is_agent) */
export interface AiAgent {
  profile_id: string
  role: string
  instructions: string
  /** 비어 있으면 기본 도구 전부 */
  tools: string[]
  owner_id: string | null
  model: '기본' | '꼼꼼'
  created_by: string | null
  created_at: string
  updated_at: string
}
/** AI 가 쓸 수 있는 도구 (agent-chat 함수의 이름과 같음) */
export const AI_TOOLS: [string, string][] = [
  ['list_tasks', '할 일 보기'],
  ['create_task', '할 일 · 일정 만들기'],
  ['update_task', '할 일 고치기'],
  ['list_projects', '프로젝트 보기'],
  ['list_leave', '휴가 보기'],
  ['attendance', '근태 보기'],
  ['notify_person', '팀원에게 알림'],
  ['search_clients', '거래처 찾기'],
  ['request_approval', '결재 올리기'],
  ['handoff', '다른 팀에 넘기기'],
  ['queue_mail_work', '메일 확인 넘기기'],
  ['schedule_work', '예약 만들기'],
  ['cancel_schedule', '예약 끄기'],
]
export const SCHEDULE_REPEATS = ['한 번', '매일', '평일', '매주', '매월'] as const
export type ScheduleRepeat = (typeof SCHEDULE_REPEATS)[number]
/** AI 예약: 때가 되면 그 AI 에게 지시로 넘어감 */
export interface AgentSchedule {
  id: string
  agent_id: string
  title: string
  instruction: string
  repeat: ScheduleRepeat
  run_at: string | null
  /** 'HH:MM:SS' 한국 시각 */
  time_of_day: string | null
  weekdays: number[]
  month_day: number | null
  enabled: boolean
  next_run_at: string | null
  last_run_at: string | null
  last_instruction_id: string | null
  runs: number
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface AgentInstruction {
  id: string
  agent_id: string
  instruction: string
  status: InstructionStatus
  response: string | null
  created_by: string | null
  created_at: string
  responded_at: string | null
}

/** AI 처리 기록 (채팅 · 지시로 AI 가 한 쓰기 작업 — 책임 추적) */
export interface AgentActionLog {
  id: number
  created_at: string
  agent_id: string | null
  lead_code: string | null
  team: string | null
  requester_id: string | null
  source: 'chat' | 'instruction'
  room_id: string | null
  tool: string
  input: Record<string, unknown> | null
  ok: boolean
  result: string | null
}

/** 근태: 하루 첫 접속(출근) · 마지막 접속 */
export interface Attendance {
  user_id: string
  /** YYYY-MM-DD (한국 시간) */
  day: string
  first_at: string
  last_at: string
  /** 본인이 '확인'을 눌러 출근 인정된 시각 (0065) */
  checkin_at?: string | null
  /** 퇴근 확인 시각 */
  checkout_at?: string | null
  kind?: '출근' | '외근' | '재택' | '현장 직출' | null
}

/** 주간 보고: 한 사람 · 한 주(월요일)에 한 건. 활동은 업무 일지에서 취합 (2026-11-16) */
export interface WeeklyReport {
  id: string
  user_id: string
  /** 그 주 월요일 YYYY-MM-DD */
  week_start: string
  summary: string | null
  next_plan: string | null
  submitted_at: string | null
  /** 금요일에 서버가 초안을 채운 시각 (2026-11-19 · 사람이 쓴 보고에는 없음) */
  auto_draft_at?: string | null
  created_at: string
  updated_at: string
}

/** 개인 메모 (본인만 봄 · 업무 일지에 안 들어감) */
export interface Note {
  id: string
  user_id: string
  content: string
  pinned: boolean
  created_at: string
  updated_at: string
}

/** 접속 기록: 하루 · 경로별 (PC 프로그램 / 브라우저 / 휴대폰) */
export interface AccessLog {
  user_id: string
  day: string
  source: 'desktop' | 'web' | 'mobile'
  first_at: string
  last_at: string
  /** 접속한 공인 IP (0027+) */
  ip?: string | null
}

/** 지금 내 접속 정보 · 회사 IP 설정 (회사 인터넷 + 등록된 회사 PC 에서만 출근) */
export interface AccessInfo {
  ip: string | null
  /** 지금 회사 인터넷인지 (회사 IP 미등록이면 true) */
  office: boolean
  /** 등록된 회사 IP 목록 (관리자만) */
  officeIps: string[] | null
  configured: boolean
}

/** 출근 인정 회사 PC (PC 프로그램 기기 ID) */
export interface AttendanceDevice {
  user_id: string
  device_id: string
  label: string | null
  created_at: string
  last_seen: string
}

/** 부서 · 주요 업무 (사람 · AI 구분 없이 member_ids, 예약 작업은 agent_groups) */
export interface Department {
  id: string
  name: string
  duties: string | null
  lead_id: string | null
  member_ids: string[]
  agent_groups: string[]
  sort: number
  updated_at: string
}
export const WORK_PLAN_KINDS = ['외근', '재택', '현장 직출'] as const
export type WorkPlanKind = (typeof WORK_PLAN_KINDS)[number]
export type DecideStatus = '대기' | '승인' | '반려'
/** 외근 · 재택 · 현장 직출 사전 신청 (전날 승인 → 그날 휴대폰 출근 자동 승인) */
export interface WorkPlan {
  id: string
  user_id: string
  day: string
  kind: WorkPlanKind
  place: string | null
  reason: string | null
  status: DecideStatus
  decided_by: string | null
  decided_at: string | null
  created_at: string
  /** 전날 마감 시각 이후 신청 */
  late?: boolean
  /** 현장 일정(업무)에서 자동으로 만든 신청 */
  task_id?: string | null
}
/** 근태 규칙 (관리자 설정) */
export interface AttendanceRules {
  workStart: string
  planDeadline: string
}
/** 월간 근태 요약 (사람별) */
export interface AttendanceMonthRow {
  user_id: string
  name: string
  work_days: number
  late_days: number
  mobile_days: number
  field_days: number
  pending: number
  leave_days: number
  absent_days: number
}
const CHECKIN_KINDS = ['출근', '외근', '재택', '현장 직출'] as const
export type CheckinKind = (typeof CHECKIN_KINDS)[number]
/** 휴대폰 출근 체크 (위치는 본인 · 관리자만) */
export interface AttendanceCheckin {
  id: string
  user_id: string
  day: string
  at: string
  kind: CheckinKind
  plan_id: string | null
  status: DecideStatus
  lat: number | null
  lng: number | null
  accuracy_m: number | null
  note: string | null
  decided_by: string | null
  decided_at: string | null
}

export const CLIENT_CATEGORIES = ['클라이언트', '협력사', '기타'] as const
export type ClientCategory = (typeof CLIENT_CATEGORIES)[number]

export interface Client {
  id: string
  name: string
  category: ClientCategory
  business_no: string | null
  phone: string | null
  email: string | null
  address: string | null
  website: string | null
  memo: string | null
  /** 세금계산서 발행 정보 (2026-11-02): 받을 메일 · 사업자등록증 파일 */
  tax_email?: string | null
  biz_cert_url?: string | null
  biz_cert_name?: string | null
  /** 거래하는 회사 (2026-11-18 · 비우면 프로젝트 · 계산서로 판단) */
  companies?: ('AR' | 'TW')[] | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface Contact {
  id: string
  client_id: string
  name: string
  title: string | null
  phone: string | null
  email: string | null
  memo: string | null
  /** 구분 (lib/contactKinds.ts) — 비어 있으면 화면이 짐작 */
  kind?: string | null
  is_primary: boolean
  created_at: string
}

export const PROJECT_CATEGORIES = ['팝업', '캠페인', '콘텐츠', '설계', '기타'] as const
type ProjectCategory = (typeof PROJECT_CATEGORIES)[number]
/** NIC = Not In Contract (계약 전) */
// '제안 · 견적' (2026-12-11 대표 '둘을 합쳐' — '제안서 작성' + '견적 제출'을 하나로) = 문의 다음 · 진행 앞 · 열린 프로젝트(대화방 유지 · 고르기 목록에 보임)
export const PROJECT_STATUSES = ['문의', '제안 · 견적', '진행', 'NIC', '완료', '보류'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export interface Project {
  id: string
  /** 연번: PJ + 시작 연월 + '-' + 두 회사가 이어 쓰는 번호 (예: PJ2701-02) · 예전 것은 AR · TW, 공통은 RS, 경영업무는 AR0000 */
  code?: string | null
  /** 새로 매기기 전의 처음 연번 (2027-01-02) — 연번으로 찾는 곳은 둘 다 볼 것 */
  old_code?: string | null
  name: string
  client_id: string | null
  category: ProjectCategory
  status: ProjectStatus
  owner_id: string | null
  start_date: string | null
  end_date: string | null
  location: string | null
  description: string | null
  /** 구글 드라이브 프로젝트 폴더 주소 (0035) */
  drive_url?: string | null
  /** 계약서 파일 (드라이브 주소 · 이름 · 2026-11-19) */
  contract_file_url?: string | null
  contract_file_name?: string | null
  /** 구분 (0046): AR 아트리어 · TW 더위클리 · RS 공통 회사운영업무 */
  division?: Division
  /** 끝난 프로젝트 카드: 다음에 참고할 점 (2026-12-19) */
  lessons?: string | null
  /** 마감 점검을 확인한 시각 · 사람 (2026-12-20 · 비어 있으면 완료 프로젝트에 '마감 점검' 칸이 뜸 · 완료에서 다른 상태로 되돌리면 서버가 비움) */
  closeout_at?: string | null
  closeout_by?: string | null
  /** 끝나는 날이 없는 계속하는 일 — 종료일을 묻지 않음 (2026-12-30) */
  open_ended?: boolean
  /** 수주 · 실주와 이유 (2026-12-31 · 제안 · 견적에서 진행/NIC 로 바꾸면 저절로 · 이유는 saveDeal 로만) */
  deal_result?: '수주' | '실주' | null
  deal_reason?: string | null
  deal_note?: string | null
  deal_at?: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

/** 프로젝트에 첨부한 구글 드라이브 자료 (0045) — 파일을 복사하지 않고 드라이브 파일을 가리킴 */
export interface ProjectDriveFile {
  id: string
  project_id: string
  drive_id: string
  name: string
  mime_type: string | null
  url: string
  icon_url: string | null
  note: string | null
  added_by: string | null
  created_at: string
}

/** 프로젝트 드라이브 폴더 안 파일 (5분마다 서버가 자동으로 맞춤 · 읽기만) */
/** 드라이브의 현장 사진 폴더 한 곳 (DB site_photo_folders · 사진은 세기만) */
export interface SiteFolderRow {
  /** 드라이브 폴더 id */
  id: string
  /** 프로젝트 폴더 기준 경로 (NFC) */
  path: string
  images: number
  videos: number
  latest: string | null
  /** '<YYMMDD>_현장사진' 폴더만 파일도 함께 (그날 묶음에 합침) · 나머지는 null */
  files: { id: string; name: string; mime: string; size: number }[] | null
}

export interface DriveIndexFile {
  id: string
  project_id: string
  name: string
  mime_type: string | null
  parent_id: string | null
  /** 프로젝트 폴더 기준 경로 (예: '도면/1차'). 바로 아래면 null */
  path: string | null
  url: string | null
  icon_url: string | null
  size: number | null
  modified_at: string | null
  modified_by: string | null
}

/** 프로젝트 드라이브 폴더: 저장된 주소 → 설명 속 드라이브 주소 → 연번 · 이름으로 드라이브 검색 */
export function projectDriveUrl(p: Pick<Project, 'drive_url' | 'description' | 'code' | 'name'>): { url: string; exact: boolean } {
  if (p.drive_url) return { url: p.drive_url, exact: true }
  const m = p.description?.match(/https:\/\/drive\.google\.com\/[^\s)]+/)
  if (m) return { url: m[0], exact: true }
  // 드라이브 폴더 이름은 연번 앞부분(AR2610)을 씀
  return { url: `https://drive.google.com/drive/search?q=${encodeURIComponent(p.code ? `${p.code.split('-')[0]} ${p.name}` : p.name)}`, exact: false }
}

/**
 * 프로젝트 구분 · 대표 색상 (대표 지시 2026-10-21): AR 아트리어(그린) · TW 더위클리(블루) · RS 공통 회사운영업무(핑크)
 * 연번 앞 글자로 회사를 알아보지 말 것 — 2027-01-02 부터 두 회사가 PJ 하나를 함께 씀
 */
export type Division = 'AR' | 'TW' | 'RS'
export const DIVISIONS: Record<Division, { label: string; full: string; color: string }> = {
  AR: { label: '아트리어', full: '아트리어 프로젝트', color: 'var(--div-ar, #1264a3)' },
  TW: { label: '더위클리', full: '더위클리 프로젝트', color: 'var(--div-tw, var(--blue))' },
  RS: { label: '공통 회사운영업무', full: '공통 회사운영업무 프로젝트', color: 'var(--div-rs, var(--pink))' },
}
export const DIVISION_KEYS = Object.keys(DIVISIONS) as Division[]
/** 구분 (division 이 없으면 연번 앞자리로) */
export const projectBrand = (p: Pick<Project, 'code' | 'division'>): Division => p.division ?? (p.code?.startsWith('TW') ? 'TW' : p.code?.startsWith('RS') ? 'RS' : 'AR')

export const TASK_STATUSES = ['할 일', '진행 중', '완료'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

export interface Task {
  id: string
  project_id: string | null
  title: string
  assignee_id: string | null
  due_date: string | null
  /** 일정표(간트)용 시작일 · 단계 (예: 디자인 기획) */
  start_date?: string | null
  phase?: string | null
  status: TaskStatus
  memo: string | null
  completed_at: string | null
  /** 알람 시각 */
  remind_at: string | null
  reminded_at: string | null
  /** 자료실 리서치에서 만든 할 일 */
  source_research_id: string | null
  /** 메일 · 첨부자료에서 만든 일정 (사람이 직접 적은 것은 없음) · 출처 이름 (2026-11-01) */
  origin?: '메일' | '첨부자료' | null
  origin_ref?: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export const LOG_KINDS = ['업무', '메일 발신', '메일 수신', '미팅', '전화', '메신저', '기타'] as const
export type LogKind = (typeof LOG_KINDS)[number]

export interface WorkLog {
  id: string
  user_id: string | null
  log_date: string
  kind: LogKind
  content: string
  email_counterpart: string | null
  email_subject: string | null
  client_id: string | null
  project_id: string | null
  /** 상대방 (거래처 담당자). 메일 상대 주소가 등록된 담당자면 자동 연결 (0028+) */
  contact_id?: string | null
  minutes: number | null
  /** 기록에 덧붙인 메모 (0051+) */
  memo?: string | null
  /** 연결된 할 일 — 할 일을 진행 중 · 완료로 바꾸면 자동으로 적힌 기록 (20261117150000) */
  task_id?: string | null
  created_at: string
  updated_at: string
}

/** 프로젝트에 참여하는 거래처 담당자 */
export interface ProjectContact {
  project_id: string
  contact_id: string
  role: string | null
  created_at: string
}

/** 프로젝트에 참여하는 우리 팀원 (대표 지시 2026-10-21 "담당자 추가는 우리 팀원 중에서만") */
export interface ProjectMember {
  project_id: string
  profile_id: string
  role: string | null
  created_at: string
}

/** 거래처 · 담당자 · 프로젝트와 주고받은 자료 (파일 또는 링크) */
export interface ExchangeFile {
  id: string
  client_id: string | null
  contact_id: string | null
  project_id: string | null
  direction: '받음' | '보냄'
  name: string
  url: string | null
  storage_path: string | null
  size: number | null
  mime: string | null
  note: string | null
  file_date: string
  source: '직접' | '메일' | '채팅' | 'AI'
  work_log_id: string | null
  created_by: string | null
  created_at: string
}

export interface ChatRoom {
  id: string
  name: string
  description: string | null
  project_id: string | null
  is_archived: boolean
  created_by: string | null
  created_at: string
  /** 비어 있으면 전체 공개 방, 값이 있으면 이 사람들만 보는 1:1 대화 */
  members?: string[] | null
}

/** 방마다 알림 단계: 전체 · 멘션만 · 끄기 (2026-10-23) */
export type RoomLevel = 'all' | 'mention' | 'mute'
export const ROOM_LEVEL_LABEL: Record<RoomLevel, string> = { all: '전체', mention: '멘션만', mute: '끄기' }

export interface ChatRoomSummary extends ChatRoom {
  last_content: string | null
  last_at: string | null
  last_user_id: string | null
  unread: number
  /** 나를 부른(@이름) 안 읽은 메시지 수 */
  mentions?: number
  level?: RoomLevel
  /** 프로젝트 방이면 그 프로젝트 상태 */
  project_status?: string | null
}

/** 나중에 보기 (메시지 · 카드 저장 + 다시 알림) */
export interface SavedItem {
  id: number
  user_id: string
  message_id: number | null
  room_id: string | null
  preview: string
  remind_at: string | null
  reminded_at: string | null
  done_at: string | null
  created_at: string
}

/** 대화 속 카드: 할 일 · 결재 · 파일 (버튼으로 바로 처리) */
export interface ChatCard {
  kind: 'task' | 'approval' | 'file'
  id: string
  title: string
  url?: string | null
}

/** 채팅 첨부 파일 (파일은 비공개 저장소, 방 사람만 열 수 있음) */
export interface ChatAttachment {
  /** 원본과 같은 비공개 경로에 저장한 작은 미리보기 */
  preview_path?: string
  path: string
  name: string
  size: number
  type: string
  /** 체험 모드: 브라우저에 담아 둔 파일 */
  url?: string
  /** 카드 메시지 (파일 없음) */
  card?: ChatCard
}

export interface ChatMessage {
  id: number
  room_id: string
  user_id: string | null
  content: string
  created_at: string
  edited_at: string | null
  attachment?: ChatAttachment | null
  /** 스레드 답글이면 원래 메시지 id */
  parent_id?: number | null
  /** 이모지 반응: { '👍': [사용자 id, …] } */
  reactions?: Record<string, string[]> | null
  /** 화면에만 먼저 띄운 '보내는 중' 글 */
  pending?: boolean
}

/** 채팅방별 마지막 읽은 시각 (읽음 표시용) */
export interface ChatRead {
  user_id: string
  room_id: string
  last_read_at: string
}

export const APPROVAL_KINDS = ['제출 자료', '업무 보고', '일일 보고', '회의록', '메일 발송', '홍보 게시', '회의 결정', '제안', '구매 · 계약', '프로젝트', '거래처', '할 일', '지출', '기타'] as const

/** '기타'로 올린 보고서를 제목으로 나눔 (DB 의 private.approval_kind_of 와 같은 규칙) */
export function approvalKindOf(title: string): (typeof APPROVAL_KINDS)[number] {
  if (/(홍보|블로그|게시|포스팅|인스타|SNS|카페)/.test(title)) return '홍보 게시'
  if (/회의 ?결정/.test(title)) return '회의 결정'
  if (/(제안|개선안|건의)/.test(title)) return '제안'
  if (/(구매|계약|견적|발주)/.test(title)) return '구매 · 계약'
  return '기타'
}
export type ApprovalKind = (typeof APPROVAL_KINDS)[number]
const APPROVAL_STATUSES = ['대기', '승인', '반려', '취소'] as const
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number]

interface MailPayload {
  to?: string
  subject?: string
  body?: string
}

interface ReportPayload {
  date?: string
  user_id?: string
}

export interface Approval {
  id: string
  kind: ApprovalKind
  title: string
  content: string | null
  payload: MailPayload & ReportPayload & Record<string, unknown>
  target_id: string | null
  amount: number | null
  requested_by: string | null
  approver_id: string | null
  status: ApprovalStatus
  decided_by: string | null
  decided_at: string | null
  decision_comment: string | null
  created_at: string
  updated_at: string
  can_decide?: boolean
  /** 주고받은 글 수 (답글 · 진행 · 결과 · AI 답변) */
  activity_count?: number
}

/** 목록에는 본문·메일 내용·큰 JSON을 담지 않는다. */
export type ApprovalSummary = Omit<Approval, 'content' | 'payload' | 'decision_comment'> & {
  report_date?: string | null
  project_id?: string | null
  /** '제출 자료'의 언제까지 (ISO · 2026-12-31) */
  due?: string | null
}

/** 결재 · 보고 기록: 사람이 남기는 글(답글 · 진행 · 결과) + 저절로 남는 과정(요청 · 수정 · 승인 · 반려 · 취소 · AI 답변) */
export const ACTIVITY_INPUT_KINDS = ['댓글', '진행', '결과'] as const
export type ActivityInputKind = (typeof ACTIVITY_INPUT_KINDS)[number]
export type ApprovalActivityKind = ActivityInputKind | '요청' | '수정' | '승인' | '반려' | '취소' | '다시 대기' | 'AI 답변'
export interface ApprovalActivity {
  id: number
  approval_id: string
  user_id: string | null
  kind: ApprovalActivityKind
  body: string | null
  ref_id: string | null
  created_at: string
}

/** 관리자 보고서 (표 admin_reports · 관리자만) */
export interface AdminReport { id: string; title: string; category: string; summary: string | null; body: string; report_date: string; created_at: string; updated_at: string }
export interface ApprovalRoute {
  kind: ApprovalKind
  approver_id: string | null
  updated_at: string
}

// ---------- 재무 (관리자 전용) ----------
export interface ProjectFinance {
  project_id: string
  /** 계약 금액 (공급가액, VAT 별도) */
  contract_amount: number | null
  /** 예상 비용(예산) */
  budget_cost: number | null
  /** 목표 마진율 % */
  target_margin: number | null
  memo: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

/** 매출 계약 금액 변경 기록 (project_finance_log · DB 트리거가 남김 · 2026-12-31) */
export interface FinanceLog {
  old_amount: number | null
  new_amount: number | null
  /** 비면 서버가 바꾼 것 */
  changed_by: string | null
  changed_at: string
}

const PAYMENT_DIRECTIONS = ['수금', '지급'] as const
type PaymentDirection = (typeof PAYMENT_DIRECTIONS)[number]
/** 예정(요청) → 대기 → 완료 / 보류 / 취소. 청구는 수금(계산서 발행 후 입금 대기)용 */
export const PAYMENT_STATUSES = ['예정', '청구', '대기', '완료', '보류', '취소'] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]
/** 미지급·미수로 보는 상태 */
export const OPEN_PAYMENT_STATUSES: PaymentStatus[] = ['예정', '청구', '대기', '보류']
/** 계약형태(증빙) */
export const CONTRACT_TYPES = ['세금계산서', '계산서', '카드', '현금영수증', '사업소득(3.3%)', '일용근로', '4대보험 근로', '기타'] as const
export type ContractType = (typeof CONTRACT_TYPES)[number]
/** 화면 글 — 세율이 지급일마다 달라(2026년 3.3% · 2027년부터 2.2%) 이름에서 뺌. 저장하는 값은 그대로 */
export const contractLabel = (t: string) => t.replace('(3.3%)', '')
/** 노무비 대장에 들어가는 계약형태 */
export const LABOR_TYPES: ContractType[] = ['사업소득(3.3%)', '일용근로', '4대보험 근로']
export const TAX_INVOICE_STATES = ['발행', '미발행', '해당 없음'] as const
export type TaxInvoiceState = (typeof TAX_INVOICE_STATES)[number]
export const PAYMENT_STAGES = ['계약금', '선금', '중도금', '잔금', '추가', '환불'] as const

/** 구독 서비스 · 프로그램 (구독료 관리) */
const SUB_CATEGORIES = ['디자인', '협업 · 문서', 'AI', '개발 · 서버', '마케팅 · SNS', '회계 · 세무', '통신', '기타'] as const
type SubCategory = (typeof SUB_CATEGORIES)[number]
const SUB_CYCLES = ['월', '년', '1회'] as const
type SubCycle = (typeof SUB_CYCLES)[number]
const SUB_STATUSES = ['사용 중', '해지 예정', '해지'] as const
type SubStatus = (typeof SUB_STATUSES)[number]
/** 전자세금계산서 (홈택스 목록 엑셀 가져오기 · 관리자 전용) */
export interface TaxInvoice {
  id: string
  approval_no: string
  direction: '매출' | '매입'
  write_date: string
  issue_date: string | null
  our_biz_no: string | null
  our_name: string | null
  partner_biz_no: string | null
  partner_name: string
  partner_email: string | null
  total: number
  supply: number
  vat: number
  receipt_kind: string | null
  invoice_kind: string | null
  item: string | null
  note: string | null
  project_id: string | null
  payment_id: string | null
  memo: string | null
  /** 완료 (0101) */
  done?: boolean
  /** 은행 · 카드 대사 결과 (0108): 받은 · 낸 돈 · 짝지어진 장부 줄 · 방식 */
  settled?: number | null
  ledger_ids?: number[] | null
  settle_how?: string | null
  settled_at?: string | null
  created_at: string
}
/** 홈택스 세금계산서 합계표 (0109 · 기간 · 거래처별) */
export interface TaxInvoiceSummary {
  id: number
  /** 회사 (2026-11-27 · 올릴 때 고른 회사) */
  company?: 'AR' | 'TW'
  direction: '매출' | '매입'
  period_from: string
  period_to: string
  partner_biz_no: string
  partner_name: string | null
  count: number
  supply: number
  vat: number
  total: number
  file_name: string | null
  uploaded_at: string
}
export type TaxInvoiceDraft = Omit<TaxInvoice, 'id' | 'created_at' | 'project_id' | 'payment_id' | 'memo'> & { project_id?: string | null }

/** 캘린더 개인 일정 (본인만 봄 · 0100) */
export interface PersonalEvent {
  id: string
  user_id: string
  title: string
  start_date: string
  end_date: string
  start_time: string | null
  memo: string | null
  /** 완료 (0101) */
  done?: boolean
  created_at: string
}

export interface Subscription {
  id: string
  name: string
  category: SubCategory
  plan: string | null
  amount: number
  currency: 'KRW' | 'USD'
  cycle: SubCycle
  next_billing: string | null
  pay_method: string | null
  account_email: string | null
  owner_id: string | null
  seats: number | null
  url: string | null
  status: SubStatus
  memo: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

/** 결제 대장 한 줄 (엑셀 결제 대장과 같은 항목) */
export interface Payment {
  id: string
  direction: PaymentDirection
  project_id: string | null
  client_id: string | null
  budget_line_id: string | null
  /** 지출 승인에서 만들어진 결제 */
  approval_id: string | null
  /** 공사 구분 (목공·전기·운영비·노무비 …) */
  category: string | null
  /** 항목 (세부내용) */
  title: string
  /** 업체명 또는 성명 */
  payee: string | null
  contract_type: ContractType | null
  /** 계약금·선금·중도금·잔금 … */
  stage: string | null
  /** 실제 금액 (VAT 포함), 환불·차감은 음수 */
  amount: number
  /** amount 중 부가세 (공급가액 = amount - vat) */
  vat: number
  tax_invoice: TaxInvoiceState
  tax_invoice_date: string | null
  /** 증빙 파일 (세금계산서 · 영수증) — 드라이브 주소 · 파일은 드라이브에만 */
  proof_url?: string | null
  proof_name?: string | null
  /** 카드로 결제함 (계약 형태와 별개 · 결제 한 건마다) */
  card_paid?: boolean
  /** 노무비 공제 계산 (근무일자 · 일수 · 단가 · 공제 · 입금액 — lib/laborPay.ts) · 주민번호는 넣지 않음 */
  labor?: unknown | null
  status: PaymentStatus
  /** 예상 비용 (아직 실제 결제가 아님) */
  is_estimate: boolean
  /** 결제요청일 */
  requested_date: string | null
  /** 지급예정일 (지급은 비워 두면 차주 월요일) */
  due_date: string | null
  paid_date: string | null
  /** 대지급자 (현장소장 등이 먼저 결제한 경우, 상태는 그 사람에게 정산했는지) */
  advance_by: string | null
  bank_name: string | null
  account_no: string | null
  account_holder: string | null
  memo: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

/** 공사 구분별 실행 예산 (공급가액) */
export interface BudgetLine {
  id: string
  project_id: string
  category: string
  item: string | null
  payee: string | null
  budget_amount: number
  /** 업체 계약금 */
  contract_amount: number | null
  sort_order: number
  memo: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface AdminOverview {
  db_size_bytes: number
  /** 파일 저장공간(storage) 합계 · 연결 수 (2026-11-19 · 예전 서버 함수에는 없음) */
  storage_bytes?: number
  connections?: number
  max_connections?: number
  active_members: number
  tables: Record<string, number>
  generated_at: string
}

// ---------- 자료실 ----------
export const RESEARCH_KINDS = ['거래처 리포트', '팝업', '브랜드', '트렌드', '경쟁사', '인터뷰', '기타'] as const
type ResearchKind = (typeof RESEARCH_KINDS)[number]
export const RESEARCH_STATUSES = ['새 자료', '검토 완료', '활용', '보관'] as const
export type ResearchStatus = (typeof RESEARCH_STATUSES)[number]

export interface ResearchItem {
  id: string
  kind: ResearchKind
  title: string
  summary: string | null
  body: string | null
  source_url: string | null
  source_name: string | null
  brand_name: string | null
  tags: string[]
  status: ResearchStatus
  client_id: string | null
  project_id: string | null
  collected_by_agent: string | null
  /** 보고받는 담당자 (거래처 리포트) */
  shared_to?: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export type ResearchSummary = Omit<ResearchItem, 'body'>
export type ResearchBodyMatch = { word: string; id: string; client_id: string | null }

/** 리서치 보고서 공통 양식: {{거래처}} {{구분}} {{작성일}} {{작성자}} 를 채워 씀 */
export interface ReportTemplate {
  id: string
  name: string
  body: string
  is_default: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

export const CONTACT_SOURCES = ['공식 홈페이지', '보도자료', '명함·미팅', '받은 메일', '소개', '에이전트 리서치', '기타'] as const
type ContactSource = (typeof CONTACT_SOURCES)[number]
export const LEAD_STATUSES = ['신규', '연락함', '회신', '미팅', '거래 전환', '보류'] as const
type LeadStatus = (typeof LEAD_STATUSES)[number]

export interface BrandContact {
  id: string
  brand_name: string
  contact_name: string | null
  title: string | null
  email: string
  phone: string | null
  source_type: ContactSource
  source_url: string | null
  source_note: string | null
  status: LeadStatus
  opt_out: boolean
  opt_out_at: string | null
  client_id: string | null
  research_item_id: string | null
  last_contacted_at: string | null
  memo: string | null
  tags: string[]
  collected_by_agent: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface EmailTemplate {
  id: string
  name: string
  subject: string
  body: string
  /** 광고성 메일: 제목 (광고) 표기 + 수신거부 안내 */
  is_ad: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

// ---------- 에이전트·알림 ----------
export const AGENT_SCOPES = ['read', 'task', 'daily_report', 'notify', 'research', 'contact', 'finance'] as const
export type AgentScope = (typeof AGENT_SCOPES)[number]

export interface AgentToken {
  id: string
  name: string
  profile_id: string | null
  scopes: AgentScope[]
  token_hint: string | null
  created_by: string | null
  created_at: string
  last_used_at: string | null
  revoked_at: string | null
}

const NOTIFICATION_KINDS = ['할 일', '알람', '승인', '일일 보고', '멘션', '시스템', '결제'] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

export interface AppNotification {
  id: number
  user_id: string
  kind: NotificationKind
  title: string
  body: string | null
  link: string | null
  created_at: string
  read_at: string | null
}

// 저장용 입력 타입: id 가 있으면 수정, 없으면 생성
export type Draft<T> = Partial<T>

// ---------- Claude AI 에이전트 · 광고 ----------
export const AGENT_VERDICTS = ['완료', '변동 없음', '일부 실패', '실패', '미실행', '진행 중'] as const
type AgentVerdict = (typeof AGENT_VERDICTS)[number]
export interface AgentJob {
  trigger_id: string
  name: string
  group_name: string
  cron: string | null
  schedule_label: string | null
  enabled: boolean
  model: string | null
  last_status: string | null
  last_fired_at: string | null
  last_finished_at: string | null
  next_run_at: string | null
  last_verdict: string | null
  last_summary: string | null
  session_url: string | null
  removed: boolean
  synced_at: string
}
export interface AgentReport {
  id: string
  trigger_id: string | null
  job_name: string
  report_date: string
  run_at: string | null
  verdict: AgentVerdict
  title: string
  summary: string | null
  body: string | null
  link: string | null
  created_at: string
}
const AGENT_ACTIONS = ['지금 실행', '일시정지', '재개', '시간 변경', '지시 수정'] as const
export type AgentAction = (typeof AGENT_ACTIONS)[number]
export interface AgentJobRequest {
  id: string
  trigger_id: string
  action: AgentAction
  detail: string | null
  status: '대기' | '처리 중' | '완료' | '수동 필요' | '거절'
  result: string | null
  requested_by: string | null
  created_at: string
  handled_at: string | null
}
export const AD_PLATFORMS = ['Google', 'Meta', 'Naver', 'ChatGPT', '기타'] as const
export type AdPlatform = (typeof AD_PLATFORMS)[number]
/** 홈페이지에서 들어온 문의 · 리포트 신청 · 구독 (표 web_inquiries) */
export interface WebInquiry {
  id: string; site: 'TW' | 'AR'; site_name: string | null; kind: string | null; category: string | null; org_type: string | null
  submitted_at: string | null; brand: string | null; title: string | null; detail: string | null; email: string | null; phone: string | null
  newsletter: boolean | null; utm_source: string | null; utm_campaign: string | null; is_ad: boolean | null; status: string | null; memo: string | null
  project_id?: string | null; assignee?: string | null
}
/** 서면 인터뷰(더위클리 팝업 큐레이션) 한 건 · 표 sales_interviews (2026-11-18 · 시트 '인터뷰피드 발송현황'에서 이전) */
export type InterviewStage = '발송' | '답변' | '인터뷰지 발송' | '자료 수령' | '제작' | '업로드 완료' | '답장 없음' | '확인 필요' | '불가' | '보류'
export interface InterviewSalesInfo { category?: string; region?: string; budget?: string; partner?: string; next_plan?: string }
export interface SalesInterview {
  id: string; batch: string; brand: string; event_name: string | null; venue: string | null; stage: InterviewStage
  send_channel: string | null; sent_on: string | null; contact: string | null; emails: string[]
  reply_channel: string | null; replied_at: string | null; image_use: string | null; interview_ok: string | null
  form_url: string | null; form_sent_at: string | null; form_note: string | null
  material_due: string | null; material_note: string | null; upload_on: string | null; upload_note: string | null
  post_url: string | null; note: string | null
  answers: Record<string, string>; answered_at: string | null; answered_note: string | null
  sales_info: InterviewSalesInfo; owner_id: string | null
  /** 광고·콘텐츠에서 만든 콘텐츠 (인터뷰 피드 · growth_items) */
  content_id: string | null
  /** 메일 자동 확인 (10분마다 · 읽기 전용) */
  mail_threads: string[]; mail_last_in_at: string | null; mail_last_out_at: string | null; mail_attach_at: string | null
  source: string | null; created_at: string; updated_at: string
}
/** 화면에서 고치는 칸 (메일 자동 확인 칸 · 메일 주소 목록은 서버가 채움) */
export type SalesInterviewDraft = Omit<SalesInterview, 'id' | 'emails' | 'mail_threads' | 'mail_last_in_at' | 'mail_last_out_at' | 'mail_attach_at' | 'source' | 'created_at' | 'updated_at'>
/** 문의별 메일 대화 상태 (2026-11-18 · RPC sales_inquiry_threads · 10분마다 회사 메일과 맞춰 봄) */
export interface InquiryThread {
  inquiry_id: string; state: '미응대' | '우리 답 필요' | '회신 대기'; thread_id: string | null
  first_out_at: string | null; last_out_at: string | null; last_in_at: string | null
  last_in_subject: string | null; last_in_snippet: string | null; in_count: number; out_count: number
  quote_asked: boolean; unread: boolean; alerted_at: string | null; updated_at: string
}
export interface AdDaily {
  date: string
  platform: AdPlatform
  campaign: string
  impressions: number | null
  clicks: number | null
  cost: number | null
  conversions: number | null
  note: string | null
  updated_at: string
}
export interface AdCampaign {
  platform: AdPlatform
  campaign: string
  full_name: string | null
  status: string | null
  daily_budget: number | null
  start_date: string | null
  end_date: string | null
  flags: string | null
  checked_at: string
}
const AD_SIDES = ['우리', '경쟁사', '해외'] as const
type AdSide = (typeof AD_SIDES)[number]
export interface AdCreative {
  id: string
  side: AdSide
  brand: string
  platform: string | null
  campaign: string | null
  name: string
  format: string | null
  headline: string | null
  body: string | null
  image_url: string | null
  link: string | null
  status: string | null
  started_on: string | null
  last_seen: string | null
  impressions: number | null
  clicks: number | null
  cost: number | null
  note: string | null
  updated_at: string
}
export const SEO_KINDS = ['SEO', 'AEO', 'GEO'] as const
export type SeoKind = (typeof SEO_KINDS)[number]
const SEO_STATUSES = ['양호', '주의', '미흡', '미측정'] as const
export type SeoStatus = (typeof SEO_STATUSES)[number]
/** 검색 노출 점검 항목 측정값 (0031) */
export interface SeoCheck {
  checked_on: string
  kind: SeoKind
  item: string
  score: number | null
  status: SeoStatus
  value: string | null
  target: string | null
  note: string | null
  source: string | null
  updated_at: string
}
const AD_REPORT_KINDS = ['일일 보고', '경쟁사 분석', '해외 사례'] as const
export type AdReportKind = (typeof AD_REPORT_KINDS)[number]
export interface AdReport {
  id: string
  kind: AdReportKind
  report_date: string
  title: string
  summary: string | null
  body: string | null
  sources: string | null
  created_at: string
  updated_at: string
}

// ---------- 인테리어 현장 작업일지 (엑셀 '작업일지' 양식) ----------
/** 가. 공종별 투입 인원 한 줄: 공종 묶음 · 세부 공종 · 계약 · 주간/야간 인원 · 작업 내용 · 협력사 */
export interface SiteLabor {
  group: string
  trade: string
  contract: string
  day: number
  night: number
  /** 예전 일지 호환용 (화면에는 비용을 보이지 않음) */
  unit_price?: number
  vendor: string
  /** 공종별 금일 작업 내용 */
  note?: string
}
/** 나. 자재 반출입 / 인건비 지급 한 줄 */
export interface SiteMaterial {
  item: string
  spec: string
  qty: number
  amount: number
  vendor: string
}
interface SitePhoto {
  label: string
  /** 링크 사진(드라이브 등) 또는 업로드 사진의 서명 링크 (드라이브 저장 작업이 내려받음) */
  url: string
  /** 휴대폰으로 올린 사진의 저장 위치 (site-photos 저장소) */
  path?: string
}
export const SITE_SIGNERS = ['현장소장', '현장감리', '대표'] as const
export type SiteSigner = (typeof SITE_SIGNERS)[number]
/** 현장 사진 위 치수 선 (좌표는 사진 크기에 대한 0~1 비율) */
export interface SiteMark {
  x1: number
  y1: number
  x2: number
  y2: number
  value: string
}
/** 현장 실측 사진 (0087) · 도면 위 위치 plan_x · plan_y 는 0~1 */
export interface SiteShot {
  id: string
  project_id: string
  path: string
  memo: string | null
  marks: SiteMark[]
  survey_item_id: string | null
  plan_id: string | null
  plan_x: number | null
  plan_y: number | null
  /** 도면 핀(하자 · 질의 · 지시)에 붙인 사진이면 그 핀 (2026-12-27) */
  pin_id?: string | null
  created_at: string
}
/** 치수선 그림을 아직 만들지 않은 실측 사진 (site_marked_pending · 2026-12-20) */
export interface SiteMarkPending {
  id: string
  project_id: string
  path: string
  marks: SiteMark[]
}
/** 한 프로젝트 실측 사진의 드라이브 자동 저장 상태 (site_drive_status · 2026-12-20) */
export interface SiteDriveStatus {
  total: number
  orig: number
  marked_total: number
  marked: number
  failed: number
  folder_id: string | null
  last_at: string | null
}
/** 프로젝트 도면 (0087) */
export interface SitePlan {
  id: string
  project_id: string
  name: string
  path: string
  created_by?: string | null
  created_at: string
}

/** 도면 핀 (20261222121000): 도면 그림 위 번호 핀 — 자리는 그림의 0..1 비율 */
export interface DrawingPin {
  id: string
  project_id: string
  /** 도면을 가리키는 이름 (현장 도면은 site_plans.path) */
  file_key: string
  page: number
  x: number
  y: number
  kind: '하자' | '질의' | '지시'
  note: string
  status: '열림' | '해결'
  created_by: string | null
  created_at: string
  resolved_at: string | null
  resolved_by: string | null
}

/** 현장 실측 체크리스트 한 줄 (0084) */
export type SurveyStatus = '미확인' | '확인' | '추가확인' | '해당없음'
export interface SiteSurveyItem {
  id: string
  project_id: string
  no: number
  category: string
  item: string
  basis: string | null
  priority: '상' | '중' | '하'
  width_mm: number | null
  depth_mm: number | null
  height_mm: number | null
  memo: string | null
  photo_no: string | null
  checker: string | null
  status: SurveyStatus
  updated_at: string
}

export interface SiteLog {
  id: string
  project_id: string
  log_date: string
  weather: string | null
  site_manager: string | null
  staff: string | null
  labor: SiteLabor[]
  materials: SiteMaterial[]
  today_work: string | null
  next_work: string | null
  photos: SitePhoto[]
  /** 이벤트 · 특이사항 (안전 · 민원 · 검측 · 방문 등) */
  events: string | null
  signs: Partial<Record<SiteSigner, { by: string; at: string }>>
  /** 구글 드라이브에 저장된 일지 (예약 작업이 채움) */
  drive_file_id: string | null
  drive_url: string | null
  synced_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}
/** 양식 기본 공종 (엑셀 템플릿 그대로) */
export const SITE_TRADES: [group: string, trade: string, contract: string][] = [
  ['철거 · 가설', '가설 칸막이', '용역비'],
  ['철거 · 가설', 'H빔 보강', '용역비'],
  ['철거 · 가설', '철거', '용역비'],
  ['철거 · 가설', '벽 샌딩 작업', '용역비'],
  ['기계 · 설비 · 전기', '전기', '용역비'],
  ['기계 · 설비 · 전기', '통신 / 네트워크', ''],
  ['기계 · 설비 · 전기', '공조', '도급계약'],
  ['기계 · 설비 · 전기', '에어컨', '도급계약'],
  ['기계 · 설비 · 전기', '소방', ''],
  ['기계 · 설비 · 전기', '설비', '도급계약'],
  ['건축공사', '경량', ''],
  ['건축공사', '목공', '용역비'],
  ['건축공사', '금속', ''],
  ['건축공사', '자동문', ''],
  ['건축공사', '유리', ''],
  ['건축공사', '바닥', ''],
  ['마감공사', '수성페인트', ''],
  ['마감공사', '조형물', ''],
  ['마감공사', '스페셜 페인트', ''],
  ['마감공사', '조명기구', ''],
  ['마감공사', '가구공사', ''],
  ['마감공사', '인테리어 필름', ''],
  ['마감공사', 'AV SYSTEM', ''],
  ['마감공사', '사인물', ''],
  ['마감공사', '준공청소', ''],
  ['기타', '현장정리공', '용역비'],
  ['기타', '장비', ''],
  ['기타', '자재양중', ''],
  ['기타', '현장관리', ''],
  ['기타', '현장소장', ''],
]

// ---------- 회의록 AI (녹음 → 화자 구분 받아쓰기 → 회의록 초안) ----------
export interface MeetingRecording {
  id: string
  created_by: string
  title: string | null
  attendees: string | null
  audio_path: string | null
  mime: string | null
  duration_sec: number | null
  status: '업로드' | '처리 중' | '완료' | '실패'
  transcript: string | null
  minutes: string | null
  error: string | null
  created_at: string
  updated_at: string
}

// ---------- 입출금 장부 (관리자 전용 · 비밀번호 잠금, 0063) ----------
export const LEDGER_METHODS = ['계좌', '카드', '현금', '기타'] as const
export type LedgerMethod = (typeof LEDGER_METHODS)[number]
export type LedgerDirection = '입금' | '출금'
/** 자주 쓰는 분류 (직접 입력도 됨) */
export const LEDGER_CATEGORIES: Record<LedgerDirection, string[]> = {
  입금: ['매출 · 용역', '매출 · 광고', '매출 · 대관', '지원금', '이자 · 환급', '돌려받은 외주비', '기타 입금'],
  출금: ['외주 · 협력사', '인건비', '임대료', '재료 · 소품', '광고비', '구독 · 소프트웨어', '세금 · 공과금', '식대 · 경비', '교통 · 운반', '통신비', '수수료', '보험료', '이자 · 금융비용', '돌려준 매출', '기타 출금'],
}
/** 합계에서 빼는 분류 (돈이 회사 밖으로 나가거나 들어온 게 아님) — 2026-11-11 대사 */
export const LEDGER_TRANSFER_CATEGORIES = ['카드대금', '내 통장 이체', '대표 가지급 · 가수']
export interface LedgerEntry {
  id: number
  /** 회사 (2026-11-18) AR 아트리어 · TW 더위클리 */
  company?: 'AR' | 'TW'
  entry_date: string
  direction: LedgerDirection
  amount: number
  category: string
  counterparty: string | null
  method: LedgerMethod
  memo: string | null
  project_id: string | null
  /** 정기 출금에서 기록한 것 (0064) */
  recurring_id?: number | null
  /** 0106 회계 자료 폴더 자동 기입 */
  account?: string | null
  source?: '수기' | '은행' | '홈택스' | '결제대장'
  source_ref?: string | null
  supply?: number | null
  vat?: number | null
  evidence?: string | null
  balance_after?: number | null
  /** 카드대금 · 내 통장끼리 이체 (합계에서 뺌) */
  is_transfer?: boolean
  needs_review?: boolean
  file_id?: string | null
  created_by: string
  created_at: string
  updated_at: string
}
/** 정기 출금: 매달 같은 날 나가는 돈 (0064) */
export interface LedgerRecurring {
  id: number
  name: string
  amount: number
  day_of_month: number
  category: string
  counterparty: string | null
  method: LedgerMethod
  memo: string | null
  active: boolean
  start_month: string | null
  end_month: string | null
  created_by: string
  created_at: string
  updated_at: string
}
export interface LedgerStatus {
  admin: boolean
  has_password?: boolean
  /** 열려 있으면 닫히는 시각 */
  open_until?: string | null
  /** 최근 10분 틀린 횟수 (5번이면 잠김) */
  fails?: number
}

// ---------- 자재 입출고 (0068) ----------
const MATERIAL_MOVE_KINDS = ['입고', '출고', '반품'] as const
type MaterialMoveKind = (typeof MATERIAL_MOVE_KINDS)[number]
/** 증빙: 세금계산서 · 카드 · 현금영수증은 부가세 10% 포함, 간이영수증 · 현금은 부가세 없음 */
export const EVIDENCE_KINDS = ['세금계산서', '카드', '현금영수증', '간이영수증', '현금'] as const
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number]
export const evidenceHasVat = (e: EvidenceKind) => e === '세금계산서' || e === '카드' || e === '현금영수증'
export interface MaterialMove {
  id: string
  project_id: string
  material_id: string | null
  kind: MaterialMoveKind
  name: string
  spec: string | null
  unit: string | null
  qty: number
  /** 공급 단가 (부가세 별도) */
  unit_price: number
  supplier: string | null
  client_id: string | null
  evidence: EvidenceKind
  invoice_received: boolean
  /** 바로 지급함 (현금 · 카드) */
  paid: boolean
  received_on: string
  status: '입고' | '취소'
  payment_id: string | null
  memo: string | null
  created_by: string | null
  created_at: string
}
export interface MaterialStockRow {
  project_id: string
  material_id: string | null
  name: string
  spec: string | null
  unit: string | null
  qty_in: number
  qty_out: number
  qty_return: number
  on_hand: number
  last_on: string
}
/** 마감재 DB 자재 (고르기용) */
export interface MaterialItem {
  id: string
  category: string | null
  name: string
  brand: string | null
  spec: string | null
  unit: string | null
  unit_price: number | null
}

/** 회사 지메일 메일 목록 (0071 · 읽기 전용 · 제목 · 미리보기 · 첨부 이름만) */
export interface MailItem {
  id: string
  thread_id: string
  from_name: string | null
  from_addr: string | null
  to_addr: string | null
  subject: string | null
  snippet: string | null
  sent_at: string | null
  labels: string[]
  has_attachment: boolean
  attachments: string[]
  project_ids: string[]
  client_id: string | null
  /** 왜 이 프로젝트에 붙었는지 (2026-12-30 · 서버 private.mail_decide) */
  link_how?: string | null
  link_why?: string | null
}
/** 취재 자료 올리기 (드라이브 폴더 1곳 = 1줄) · 사람은 올리기만, 에이전트가 분류 */
export interface FieldUpload {
  id: string
  shot_on: string
  place: string | null
  memo: string | null
  project_id: string | null
  folder_id: string
  folder_url: string
  file_count: number
  /** by = 그 파일을 올린 사람 (2026-12-12 · 여러 사람이 한 묶음에 올림 · 없으면 uploaded_by) */
  files: { id: string; name: string; mime: string; size: number; by?: string }[]
  uploaded_by: string | null
  status: '새 자료' | '분류 완료' | '사용 완료'
  category: string | null
  agent_note: string | null
  created_at: string
  /** 프로젝트 드라이브의 현장사진 폴더에 저장된 현장 사진 (2026-12-13) — 아니면 취재 자료 폴더 */
  in_project?: boolean
}
/** 메일 첨부 · 드라이브에 넣은 자료를 수신방에 분류해 저장한 것 */
export interface MailFile {
  id: string
  mail_id: string | null
  thread_id: string | null
  name: string
  kind: '첨부' | '세금계산서' | '청구서' | '계약서' | '견적서' | '도면' | '일정표' | '사진'
  /** mail = 메일 첨부 · drive = 드라이브에 넣은 자료 (2026-11-01) */
  source?: 'mail' | 'drive'
  vendor: string
  client_id: string | null
  project_ids: string[]
  drive_url: string
  folder_id: string
  sent_at: string | null
}
/** 메일 제목 규칙 (대표 지시 2026-10-31 "이메일 작성법에 프로젝트명과 코드를 무조건 기입"):
 *  [연번 프로젝트명] 제목  → 답장(Re:)에도 그대로 남아 자동 분류 · 드라이브 저장이 정확해짐 */
export const mailSubjectPrefix = (p: { code?: string | null; name: string }) => `[${[p.code, p.name].filter(Boolean).join(' ')}] `
// 메일 대화는 늘 회사 메일 계정으로 엶 (2026-12-31) · 네이버 메일함에서 가져온 대화(thread 'naver-…')는 네이버 메일로 (2026-11-30)
export { inquiryMailUrl as gmailThreadUrl } from './inquiryThreads.ts'

/** 슬랙 채널 ↔ 프로젝트 연결 (0088) */
export interface SlackLink {
  id: string
  project_id: string
  channel_id: string
  channel_name: string
  last_ts: string | null
  imported_count: number
  file_count: number
  last_imported_at: string | null
  /** 마지막 가져오기에서 막힌 이유 (없으면 정상) */
  last_error?: string | null
}
interface SlackFile {
  name: string
  mime: string
  size: number
  drive_id?: string
  drive_url?: string
  slack_url?: string
  skipped?: string
}
/** 슬랙에서 가져온 대화 한 줄 */
export interface SlackMessage {
  id: string
  project_id: string
  channel_id: string
  channel_name: string
  ts: string
  thread_ts: string | null
  user_name: string
  text: string
  files: SlackFile[]
  posted_at: string
}
export interface SlackChannel {
  id: string
  name: string
  is_private: boolean
  is_member: boolean
}

/** 카카오톡 대화 가져오기 (0105) */
export interface KakaoImport {
  id: string
  project_id: string
  title: string
  file_name: string | null
  message_count: number
  files: { name: string; url: string }[]
  created_by: string | null
  created_at: string
}
export interface KakaoMessage {
  id: string
  project_id: string
  import_id: string | null
  sent_at: string
  sender: string
  content: string
  attachment: string | null
  hash: string
}

/** 회계 자료 폴더에서 처리한 파일 (0106) */
export interface LedgerFile {
  drive_file_id: string
  name: string
  kind: string
  modified_time: string | null
  rows: number
  added: number
  note: string | null
  processed_at: string
}

/** 외부 협업방 (로드맵 2단계 · 2026-11-17 · docs/EXTERNAL_COLLAB.md) */
export const COLLAB_ROLES = ['발주처', '협력사', '기타'] as const
export type CollabRole = (typeof COLLAB_ROLES)[number]
export const COLLAB_EVENT_KINDS = ['미팅', '마일스톤', '일정'] as const
export type CollabEventKind = (typeof COLLAB_EVENT_KINDS)[number]
export interface CollabRoom {
  id: string
  project_id: string
  title: string
  intro: string | null
  drive_folder_id: string | null
  closed_at: string | null
  created_by: string | null
  created_at: string
  /** 외부인에게 보이는 회사 이름 (비우면 프로젝트 구분으로) */
  company?: string | null
}
export interface CollabGuest {
  id: string
  room_id: string
  name: string
  org: string | null
  role: CollabRole
  can_upload: boolean
  expires_at: string
  revoked_at: string | null
  last_seen_at: string | null
  read_upto: number
  invited_by: string | null
  created_at: string
  /** 외부인이 들어오며 이름을 고쳤을 때, 초대할 때 적었던 이름 */
  invited_name?: string | null
}
/** 초대 링크 · 기기 (해시는 서버에만) */
export interface CollabLink {
  id: string
  /** 이 링크로 더 연결할 수 있는 기기 수 */
  uses_left?: number
  guest_id: string
  pending: boolean
  invite_expires_at: string
  device: string | null
  created_at: string
  redeemed_at: string | null
  last_seen_at: string | null
  revoked_at: string | null
}
export interface CollabFileRef {
  id: string
  name: string
  mime: string | null
  size: number | null
}
export interface CollabMessage {
  id: number
  room_id?: string
  user_id: string | null
  guest_id: string | null
  body: string
  files: CollabFileRef[]
  created_at: string
  deleted_at: string | null
}
export interface CollabEvent {
  id: string
  room_id?: string
  kind: CollabEventKind
  title: string
  day: string
  end_day: string | null
  start_time: string | null
  place: string | null
  note: string | null
  updated_at?: string
}
/** 방 폴더의 드라이브 파일 (팀원이 드라이브에 직접 넣은 것 포함) */
export interface CollabDriveFile {
  id: string
  name: string
  mime: string
  size: number | null
  modified: string | null
  folder: string
  user_id: string | null
  guest_id: string | null
}

// 열린 프로젝트(문의 · 제안 · 견적 · 진행) — 열린 상태 목록을 새로 쓸 때 이것을 쓸 것
const OPEN_PROJECT = new Set<string>(['문의', '제안 · 견적', '진행'])
export const isOpenProject = (p: { status: string }) => OPEN_PROJECT.has(p.status)
