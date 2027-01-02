import { indexFolderRows } from './fieldPhotos'
import { createDemoSalesStrategyApi } from './salesStrategyApi'
import { movePins } from './drawingPins'
import { createDemoDesignApi } from './designApi'
import { demoShares } from './estimateShare'
import { createDemoIlwiApi } from './ilwiApi'
import { createDemoGovApi } from './govApi'
import { createDemoAcctApi } from './acctApi'
import { COLLAB_NAMES, type CollabApi } from './collabApi'
import { DEMO_BOARD_NAMES, type DemoBoards } from './collabDemoNames'
import { createDemoContentReviewApi } from './contentReviewApi'
import { createDemoContentPerfApi } from './contentPerfApi'
import { createDemoAdPlanApi } from './adPlan'
import { createDemoAbTestApi } from './abTestApi'
import { createDemoContentPlansApi } from './contentPlansApi'
import { createDemoPlanApi } from './planApi'
import type { AdBatchApi } from './studio/adBatchApi'
import type { AutoWeekApi } from './studio/autoWeekApi'
import type { AdPhotosApi } from './studio/adPhotosApi'
import type { BacklinkApi } from './studio/backlinkApi'
import type { DraftApi } from './studio/draftApi'
import type { OutreachApi } from './studio/outreachApi'
import { lazyApi } from './lazyApi'
import type { BidApi } from './bidApi'
import type { MailSendApi } from './mailApi'
import type { WaitingApi } from './waiting'
import type { FollowApi } from './followApi'
import { createDemoReelPublishApi } from './reelPublishApi'
import type { CommentApi } from './commentApi'
import { createDemoTrafficApi } from './trafficApi'
import { createDemoSearchIndexApi } from './searchIndexApi'
import { createDemoSeoDeskApi } from './seoDeskApi'
import { createDemoConnectApi } from './connectApi'
import { createDemoAiTeamApi } from './aiTeamApi'
import { createDemoStudioApi } from './studio/studioApi'
import { createDemoTrashApi } from './studio/trashApi'
import { createDemoTemplateApi } from './studio/templateApi'
import { createDemoInterviewArticleApi } from './studio/interviewArticleApi'
import { createDemoLetterApi } from './studio/letterApi'
import { createDemoTrendApi } from './studio/trendApi'
import type { PopupApi } from './studio/popupApi'
import type { PopupItemApi } from './studio/popupItemApi'
import type { StoryApi } from './studio/storyApi'
import { STORY_NAMES, FOLLOW_NAMES, HOME_NAMES, MAIL_NAMES, WAIT_NAMES } from './lazyNames'
import type { HomePostApi } from './studio/homePostApi'
import { POPUP_ITEM_NAMES, POPUP_NAMES } from './studio/popupNames'
import { createDemoBoardApi } from './boardApi'
import { createDemoFigmaApi } from './figmaApi'
import { createDemoNaverMailApi } from './naverMailApi'
import { createDemoPersonalAccountsApi } from './personalAccountsApi'
import { createDemoBoardAiApi } from './boardAiApi'
import { createDemoAdminConsoleApi } from './adminConsoleApi'
import { createDemoCompanyApi } from './companyApi'
import { createDemoPlansApi } from './plansApi'
import { createDemoAdAutopilotApi } from './adAutopilotApi'
import { createDemoVideoEditsApi } from './videoEditsApi'
import { createDemoApiAgentsApi } from './apiAgentsApi'
import { createDemoCompetitorApi } from './competitorApi'
import { createDemoSalesReportApi } from './salesReport'
import { createDemoGrowthApi } from './growthApi'
import { createDemoSalesApi } from './salesApi'
import { approvalSummary, researchSummary } from './reportReads'
import { searchDemoProspectingClients } from './prospectingClientSearch'
import { createDemoMarketingApi } from './marketingApi'
import { desktop } from './desktop'
import { DEMO_INTERVIEW_QUESTIONS, type BankQuestion, type InterviewForm } from './interviewForms'
import type { MaterialMove, MaterialStockRow, SalesInterview, SlackLink, SlackMessage } from './types'
import { ApiError, groupIps, type Api, type DriveFolder, type ImportResult, type MessageEvent, type OrderLine } from './api'
import { addDays, nextMonday, toDateKey, todayKey } from './date'
import type { DocVersion } from './submitDocs'
import type { FolderCount } from '../../supabase/functions/drive-upload/projectFolders.ts'
import { cleanFolded } from './menuFold'
import { defaultDue, failNoteOk, type UsageCheck } from './usageChecks'
import { createDemoPoll } from './pollDemo'
import type { SenderRule, UnlinkedSender } from './mailSenders'
import type { ContactSuggestion } from './contactSuggest'
import type { MailItem } from './types'
import { DEFAULT_REPORT_BODY } from './reports'
import { isTaskLogText, taskLogText } from './taskLog'

const demoSlack: { links: SlackLink[]; messages: SlackMessage[] } = { links: [], messages: [] }
const demoAssistantNotes = new Map<string, string>()
import type {
  Subscription,
  PersonalEvent,
  LedgerFile,
  KakaoImport,
  KakaoMessage,
  TaxInvoice,
  TaxInvoiceSummary,
  ExchangeFile,
  ProjectDriveFile,
  ProjectContact,
  ProjectMember,
  AttendanceDevice,
  AccessLog,
  AttendanceCheckin,
  AttendanceRules,
  Department,
  WorkPlan,
  Note,
  WeeklyReport,
  AgentToken,
  AppNotification,
  Approval,
  ApprovalRoute,
  BrandContact,
  BudgetLine,
  Attendance,
  HrRecord,
  LeaveRecord,
  AgentInstruction,
  ChatMessage,
  ChatRoom,
  ChatRoomSummary,
  RoomLevel,
  DriveIndexFile,
  SavedItem,
  Client,
  Contact,
  EmailTemplate,
  NotificationKind,
  Payment,
  Profile,
  Project,
  FinanceLog,
  ProjectFinance,
  AdCampaign,
  AdCreative,
  AdReport,
  AdDaily,
  SeoCheck,
  AgentJob,
  AgentJobRequest,
  AgentReport,
  ReportTemplate,
  ResearchItem,
  Task,
  WorkLog,
  SiteLog,
  SiteSurveyItem,
  SiteShot,
  SiteDriveStatus,
  SitePlan,
  DrawingPin,
  MeetingRecording,
  LedgerEntry,
  LedgerRecurring,
} from './types'
import { approvalKindOf, type AgentSchedule, type AiAgent, type ApprovalActivity } from './types'
import { nextRun } from './schedule'
import { hasWords, searchScore, searchWords } from './nfc'

// Supabase 연결 전 체험용. 데이터는 이 브라우저(localStorage)에만 저장된다.
// 권한 규칙과 알림 트리거는 DB(RLS·트리거)를 단순화해 흉내 낸다.

interface Store {
  profiles: Profile[]
  clients: Client[]
  contacts: Contact[]
  projects: Project[]
  tasks: Task[]
  work_logs: WorkLog[]
  chat_rooms: ChatRoom[]
  chat_messages: ChatMessage[]
  chat_reads: { user_id: string; room_id: string; last_read_at: string }[]
  /** 방마다 알림 단계 */
  chat_prefs?: { user_id: string; room_id: string; level: RoomLevel }[]
  saved_items?: SavedItem[]
  approvals: Approval[]
  /** 결재 기록 (예전 체험 데이터에는 없을 수 있음) */
  approval_activity?: ApprovalActivity[]
  ai_agents?: AiAgent[]
  agent_schedules?: AgentSchedule[]
  approval_routes: ApprovalRoute[]
  finances: ProjectFinance[]
  payments: Payment[]
  subscriptions?: Subscription[]
  personalEvents?: PersonalEvent[]
  kakaoImports?: KakaoImport[]
  kakaoMessages?: KakaoMessage[]
  taxInvoices?: TaxInvoice[]
  taxInvoiceSummaries?: TaxInvoiceSummary[]
  material_moves?: MaterialMove[]
  ledger?: LedgerEntry[]
  recurring?: LedgerRecurring[]
  ledger_pw?: string | null
  ledger_until?: string | null
  site_logs?: SiteLog[]
  site_survey_items?: SiteSurveyItem[]
  site_photos?: SiteShot[]
  site_plans?: SitePlan[]
  drawing_pins?: DrawingPin[]
  meeting_recordings?: MeetingRecording[]
  budget_lines: BudgetLine[]
  research_items: ResearchItem[]
  brand_contacts: BrandContact[]
  email_templates: EmailTemplate[]
  agent_tokens: AgentToken[]
  notifications: AppNotification[]
  /** 예전 체험 데이터에는 없을 수 있음 */
  attendance?: Attendance[]
  access_log?: AccessLog[]
  notes?: Note[]
  weekly_reports?: WeeklyReport[]
  report_templates?: ReportTemplate[]
  agent_jobs?: AgentJob[]
  agent_reports?: AgentReport[]
  agent_job_requests?: AgentJobRequest[]
  ad_daily?: AdDaily[]
  ad_campaigns?: AdCampaign[]
  ad_creatives?: AdCreative[]
  departments?: Department[]
  work_plans?: WorkPlan[]
  checkins?: AttendanceCheckin[]
  rules?: AttendanceRules
  search_cx?: string | null
  drive_folders?: DriveFolder[]
  google_client_id?: string | null
  ad_reports?: AdReport[]
  seo_checks?: SeoCheck[]
  desktop_only?: boolean
  office_ips?: string[]
  devices?: AttendanceDevice[]
  project_contacts?: ProjectContact[]
  project_members?: ProjectMember[]
  exchange_files?: ExchangeFile[]
  project_drive_files?: ProjectDriveFile[]
  hr_records?: HrRecord[]
  leave_records?: LeaveRecord[]
  agent_instructions?: AgentInstruction[]
  seq: number
  /** 하루 한 번 보내는 결제 요약 알림 (서버 daily_digest 흉내) */
  digest_date?: string
}

const KEY = 'wkly-erp-demo-v10'
const SESSION_KEY = 'wkly-erp-demo-session'

const uid = () => crypto.randomUUID()
const now = () => new Date().toISOString()
/**
 * 체험 데이터 시각. 지난 날은 그날 'HH:mm'(KST),
 * 오늘은 언제 열어도 미래가 되지 않도록 '지금 - 3시간'을 08:30 으로 보고 상대 배치.
 */
function at(dayOffset: number, time: string): string {
  const [h, m] = time.split(':').map(Number)
  if (dayOffset === 0) return new Date(Date.now() - 3 * 3600_000 + (h * 60 + m - 510) * 60_000).toISOString()
  return new Date(`${addDays(todayKey(), dayOffset)}T${time}:00+09:00`).toISOString()
}
/** 지금부터 n분 뒤 */
/** 체험판에서는 접속 IP 를 이 값으로 흉내냄 */
const DEMO_IP = '203.0.113.10'
const IP_RE = /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$|^[0-9a-fA-F:]+(\/\d{1,3})?$/
function ipInCidr(ip: string, cidr: string) {
  const [base, bits] = cidr.split('/')
  if (!bits) return ip === base
  const n = (x: string) => x.split('.').reduce((a, b) => a * 256 + Number(b), 0)
  const mask = Number(bits)
  if (!ip.includes('.') || !base.includes('.')) return ip === base
  return Math.floor(n(ip) / 2 ** (32 - mask)) === Math.floor(n(base) / 2 ** (32 - mask))
}
const inMinutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString()

const U = {
  admin: '00000000-0000-4000-8000-000000000001',
  haneul: '00000000-0000-4000-8000-000000000002',
  doyun: '00000000-0000-4000-8000-000000000003',
  seoyeon: '00000000-0000-4000-8000-000000000004',
  garam: '00000000-0000-4000-8000-000000000005',
  pm: '00000000-0000-4000-8000-000000000006',
  intern: '00000000-0000-4000-8000-000000000007',
}

/** 체험 모드의 비서 권한 (브라우저를 닫으면 사라짐) */
let demoPowers: { capability: string; status: '요청' | '허용' | '거절'; reason: string }[] = []

export const DEMO_USERS = [
  { id: U.admin, email: 'admin@thewklyn.com', label: '관리자 (대표)' },
  { id: U.haneul, email: 'haneul@thewklyn.com', label: '김하늘 (매니저)' },
  { id: U.doyun, email: 'doyun@thewklyn.com', label: '이도윤 (매니저)' },
  { id: U.intern, email: 'maru@thewklyn.com', label: '이마루 (인턴)' },
]


function seed(): Store {
  const t = todayKey()
  const p = (id: string, name: string, role: 'admin' | 'member', title: string, status: Profile['today_status'], msg: string, email: string, is_agent = false): Profile => ({
    id, email, name, role, active: true, title, today_status: status, status_message: msg, status_updated_at: at(0, '08:50'), is_agent, created_at: at(-30, '09:00'),
  })
  const profiles = [
    p(U.admin, '관리자', 'admin', '대표', '출근', '이번 주 팝업 철수 3건. 다들 화이팅!', 'admin@thewklyn.com'),
    p(U.haneul, '김하늘', 'member', '매니저', '외근', '오후엔 성수 현장에 있어요.', 'haneul@thewklyn.com'),
    p(U.doyun, '이도윤', 'member', '매니저', '미팅', '루프앤코 미팅 15:00', 'doyun@thewklyn.com'),
    p(U.seoyeon, '박서연', 'member', '에디터', '출근', '3주차 원고 마감 데이 ✍️', 'seoyeon@thewklyn.com'),
    p(U.garam, '최가람', 'member', '사원', '휴가', '내일 복귀합니다', 'garam@thewklyn.com'),
    p(U.pm, 'WKLY 총괄', 'member', '프로젝트 총괄 (AI)', '출근', '매일 08:30 할 일을 나누고, 18:00에 일일 보고를 올려요.', 'agent@thewklyn.com', true),
    { ...p(U.intern, '이마루', 'member', '인턴', '출근', '', 'maru@thewklyn.com'), active: false },
  ]
  const c = (name: string, category: Client['category'], extra: Partial<Client> = {}): Client => ({
    id: uid(), name, category, business_no: null, phone: null, email: null, address: null, website: null, memo: null, created_by: U.admin, created_at: at(-40, '10:00'), updated_at: at(-40, '10:00'), ...extra,
  })
  const objet = c('오브제랩', '클라이언트', { business_no: '123-45-67890', phone: '02-1234-5678', email: 'hello@objetlab.example', address: '서울 성동구 성수이로 00, 2층', memo: '현장 담당 정민지 매니저 · 정산은 월말 일괄' })
  const loop = c('루프앤코', '클라이언트', { phone: '02-2222-3333', email: 'team@loopnco.example' })
  const green = c('그린테이블', '협력사', { email: 'sales@greentable.example', memo: '설치·집기 렌탈' })
  const high = c('하이브로우 스튜디오', '협력사', { phone: '02-555-0000', memo: '촬영 스튜디오' })
  const mono = c('모노웍스', '협력사', { memo: '모델·편집 외주' })
  const clients = [objet, loop, green, high, mono]
  const ct = (client: Client, name: string, title: string, phone: string, email: string, primary = false): Contact => ({ id: uid(), client_id: client.id, name, title, phone, email, memo: null, is_primary: primary, created_at: at(-40, '10:00') })
  const contacts = [
    ct(objet, '정민지', '매니저', '010-0000-1111', 'minji@objetlab.example', true), ct(objet, '강도현', '디자이너', '010-0000-2222', 'dohyun@objetlab.example'),
    ct(loop, '한서준', '팀장', '010-0000-3333', 'seojun@loopnco.example', true), ct(green, '오세라', '실장', '010-0000-4444', 'sales@greentable.example', true),
    ct(high, '윤태호', 'PD', '010-0000-5555', 'taeho@highbrow.example', true),
  ]
  const pj = (name: string, client: Client | null, category: Project['category'], status: Project['status'], owner: string, s: number, e: number, location: string | null = null, description: string | null = null): Project => ({
    id: uid(), name, client_id: client?.id ?? null, category, status, owner_id: owner, start_date: addDays(t, s), end_date: addDays(t, e), location, description, created_by: U.admin, created_at: at(-20, '10:00'), updated_at: at(-1, '10:00'),
  })
  const objetWeek = pj("성수 팝업 '오브제 위크'", objet, '팝업', '진행', U.haneul, -2, 14, '서울 성동구 성수동', '오브제랩 브랜드 팝업 운영 · 현장 사진 · 철수')
  objetWeek.drive_url = 'https://drive.google.com/drive/folders/demoprojectfolder'
  const autumn = pj('가을 시즌 인스타 캠페인', loop, '캠페인', '진행', U.doyun, -11, 19, null, '릴스 6편 + 피드 12장')
  const weekly = pj('주간 핫 마케팅 3주차', null, '콘텐츠', '문의', U.seoyeon, 1, 7)
  const paper = pj("연남 팝업 '페이퍼 마켓'", high, '팝업', 'NIC', U.seoyeon, 21, 34, '서울 마포구 연남동')
  const yeouido = pj('여의도 팝업 리뷰 콘텐츠', green, '콘텐츠', '완료', U.haneul, -20, -7)
  const hannam = pj('한남 플래그십 인테리어', objet, '팝업', '진행', U.admin, -35, 120, '서울 용산구 한남동', '브랜드 플래그십 매장 설계 · 시공 (협력사 협업)')
  // 종료일이 빈 진행 프로젝트 — 목록 맨 위 '종료일 확인'을 볼 수 있게
  const signage = { ...pj('연희 카페 간판 교체', objet, '기타', '진행', U.doyun, -14, 0, '서울 서대문구 연희동'), end_date: null }
  const lounge = { ...pj('합정 라운지 팝업', loop, '팝업', '진행', U.haneul, -6, 0, null, `팝업 ${addDays(t, 6).replace(/-/g, '.')} ~ ${addDays(t, 18).replace(/-/g, '.')}`), end_date: null }
  const partners = { ...pj('파트너 공간 제휴', null, '기타', '진행', U.seoyeon, -30, 0), end_date: null }
  const projects = [objetWeek, autumn, weekly, paper, yeouido, hannam, signage, lounge, partners]
  projects.forEach((p, i) => {
    p.division = p.category === '콘텐츠' || p.category === '캠페인' ? 'TW' : 'AR'
    p.code = p.start_date ? `${p.division}${p.start_date.slice(2, 4)}${p.start_date.slice(5, 7)}-${String(i + 1).padStart(2, '0')}` : 'AR0000'
  })

  const plant: ResearchItem = {
    id: uid(), kind: '팝업', title: "성수 '플랜트 하우스' 팝업 오픈", summary: '식물 공방 클래스 + 굿즈 판매 체험형 팝업. 주말 예약제, 사전 예약 30분 만에 마감.',
    body: '기간: 오픈 후 2주\n장소: 서울 성동구 연무장길\n공개 연락처: collab@plant-house.example (협업 문의)\n활용: 주간 핫 마케팅 후보 · 팝업스케줄 게시',
    source_url: 'https://plant-house.example/press', source_name: '공식 보도자료', brand_name: '플랜트 하우스', tags: ['성수', '라이프스타일', '체험형'], status: '새 자료',
    client_id: null, project_id: null, collected_by_agent: '팝업스케줄 리서치', created_by: null, created_at: at(0, '09:12'), updated_at: at(0, '09:12'),
  }
  const research_items: ResearchItem[] = [
    plant,
    {
      id: uid(), kind: '거래처 리포트', title: '오브제랩 리서치 보고서', summary: '리빙 오브제 편집숍 · 성수 쇼룸 운영\n최근 6개월 팝업 2회 · 인스타그램 중심 운영\n가을 시즌 공간 협업 제안 여지 있음',
      body: '# 오브제랩 리서치 보고서\n\n구분: 클라이언트 (발주처)\n작성일: 2026.10.15\n작성자: WKLY 총괄\n홈페이지: https://objetlab.example\n\n## 1. 한눈에 보기\n- 리빙 오브제 편집숍, 성수 쇼룸 운영\n- 최근 6개월 팝업 2회\n- 가을 시즌 공간 협업 제안 여지\n\n## 4. 마케팅 방향성\n- 타깃 고객: 20~30대 라이프스타일 관심층\n- 주력 채널: 인스타그램 · 오프라인 팝업\n\n## 8. 출처\n- https://objetlab.example/about',
      source_url: 'https://objetlab.example', source_name: 'AI 리서치', brand_name: '오브제랩', tags: ['거래처 리포트', '클라이언트', '리빙'], status: '새 자료',
      client_id: objet.id, project_id: null, shared_to: U.admin, collected_by_agent: U.pm, created_by: U.pm, created_at: at(0, '08:05'), updated_at: at(0, '08:05'),
    },
    { id: uid(), kind: '브랜드', title: '루미에르 코스메틱 첫 오프라인 행사', summary: '뷰티 브랜드 첫 팝업. 보도자료에 협업 담당 이메일 공개.', body: null, source_url: 'https://lumiere.example/news/popup', source_name: '보도자료', brand_name: '루미에르 코스메틱', tags: ['뷰티', '첫팝업'], status: '새 자료', client_id: null, project_id: null, collected_by_agent: '팝업스케줄 리서치', created_by: null, created_at: at(0, '09:10'), updated_at: at(0, '09:10') },
    { id: uid(), kind: '트렌드', title: '10월 3주차 핫 마케팅 사례 5선', summary: '굿즈·체험형 팝업 강세, 예약제 운영이 늘어나는 흐름.', body: null, source_url: null, source_name: '마케팅 사례 에이전트', brand_name: null, tags: ['주간핫마케팅'], status: '검토 완료', client_id: null, project_id: weekly.id, collected_by_agent: '마케팅 사례', created_by: null, created_at: at(0, '08:55'), updated_at: at(0, '09:30') },
    { id: uid(), kind: '인터뷰', title: '오브제랩 대표 인터뷰 녹취 요약', summary: '공간 기획 의도 3가지와 방문객 동선 설계 이유.', body: null, source_url: 'https://drive.google.com/', source_name: 'Google Drive', brand_name: '오브제랩', tags: ['인터뷰'], status: '활용', client_id: objet.id, project_id: objetWeek.id, collected_by_agent: null, created_by: U.seoyeon, created_at: at(-1, '16:00'), updated_at: at(-1, '16:00') },
    { id: uid(), kind: '경쟁사', title: '경쟁 매거진 팝업 리뷰 포맷 비교', summary: '카드뉴스 8장 구성, 마지막 장 예약 링크 배치.', body: null, source_url: null, source_name: null, brand_name: null, tags: ['포맷'], status: '보관', client_id: null, project_id: null, collected_by_agent: null, created_by: U.admin, created_at: at(-6, '11:00'), updated_at: at(-6, '11:00') },
  ]

  const tk = (project: Project | null, title: string, assignee: string, due: number, status: Task['status'], extra: Partial<Task> = {}): Task => ({
    id: uid(), project_id: project?.id ?? null, title, assignee_id: assignee, due_date: addDays(t, due), status, memo: null, completed_at: status === '완료' ? at(-1, '18:00') : null,
    remind_at: null, reminded_at: null, source_research_id: null, created_by: U.admin, created_at: at(-5, '10:00'), updated_at: at(-1, '10:00'), ...extra,
  })
  const tasks = [
    tk(objetWeek, '현장 사진 1차 셀렉', U.haneul, 0, '진행 중'), tk(autumn, '캠페인 2차 카피 컨펌 요청', U.doyun, 0, '할 일'), tk(weekly, '3주차 원고 마감', U.seoyeon, 0, '할 일'),
    tk(objetWeek, '팝업 철수 일정 협의', U.haneul, 2, '할 일', { remind_at: `${addDays(t, 2)}T01:00:00.000Z` }),
    tk(autumn, '인플루언서 리스트 정리', U.doyun, -2, '할 일', { created_by: U.pm }),
    tk(yeouido, '정산 자료 요청 메일', U.admin, 0, '할 일', { remind_at: inMinutes(90) }),
    tk(null, '플랜트 하우스 협업 제안 메일', U.admin, 0, '진행 중', { source_research_id: plant.id, created_by: U.pm, remind_at: inMinutes(150) }),
    tk(autumn, '캠페인 촬영', U.doyun, 5, '할 일'), tk(objetWeek, '오브제 위크 철수', U.haneul, 14, '할 일'), tk(objetWeek, '오픈 현장 점검', U.haneul, -2, '완료'),
    tk(signage, '새 간판 설치 확인', U.doyun, -1, '완료'),
    // 한남 플래그십: 주 단위 업무 일정표 (프로젝트 시작 -35일 기준)
    ...(
      [
        ['디자인 기획', '시장 조사', U.seoyeon, 0, 6, '완료'],
        ['디자인 기획', '국내 사례 조사', U.seoyeon, 7, 13, '완료'],
        ['디자인 기획', '공간 브랜딩', U.haneul, 7, 20, '완료'],
        ['디자인 기획', '디자인 컨셉 선정', U.haneul, 21, 34, '완료'],
        ['디자인 기획', '평면 프로그램 개발', U.doyun, 7, 34, '진행 중'],
        ['디자인 기획', '3D 시뮬레이션 완성', U.doyun, 49, 62, '할 일'],
        ['디자인 개발', '마감재 선정', U.haneul, 28, 41, '진행 중'],
        ['디자인 개발', '스팩북 작성', U.seoyeon, 56, 69, '할 일'],
        ['디자인 개발', '기본 설계 완성', U.doyun, 42, 69, '할 일'],
        ['디자인 개발', '공사비 예가 산정', U.admin, 70, 76, '할 일'],
        ['디자인 개발', '특화 디자인 아이템 선정', U.haneul, 70, 90, '할 일'],
        ['디자인 보고', '1차 보고', U.admin, 14, 20, '완료'],
        ['디자인 보고', '2차 보고', U.admin, 35, 41, '할 일'],
        ['디자인 보고', '3차 보고 · 기본 설계 제출', U.admin, 56, 69, '할 일'],
      ] as const
    ).map(([phase, title, who, s, e, st]) => tk(hannam, title, who, e - 35, st, { phase, start_date: addDays(t, s - 35), created_by: U.admin })),
  ]
  const lg = (user: string, day: number, time: string, kind: WorkLog['kind'], content: string, extra: Partial<WorkLog> = {}): WorkLog => ({
    id: uid(), user_id: user, log_date: addDays(t, day), kind, content, email_counterpart: null, email_subject: null, client_id: null, project_id: null, minutes: null, created_at: at(day, time), updated_at: at(day, time), ...extra,
  })
  const work_logs = [
    lg(U.haneul, 0, '09:05', '업무', '오브제 위크 현장 사진 1차 셀렉', { project_id: objetWeek.id, minutes: 40 }),
    lg(U.haneul, 0, '09:31', '메일 수신', '그린테이블 설치 견적 회신 확인 — 금액 조정 요청 예정', { email_counterpart: 'sales@greentable.example', email_subject: 'RE: 설치 견적 요청', client_id: green.id, minutes: 10 }),
    lg(U.doyun, 0, '09:12', '전화', '하이브로우 스튜디오 촬영 일정 조율', { client_id: high.id, project_id: autumn.id, minutes: 10 }),
    lg(U.seoyeon, 0, '09:50', '업무', '3주차 원고 초안 작성 (성수·여의도·홍대)', { project_id: weekly.id, minutes: 90 }),
    lg(U.doyun, 0, '10:05', '미팅', '루프앤코 캠페인 2차 방향 미팅. 릴스 3편 추가 제작 합의', { client_id: loop.id, project_id: autumn.id, minutes: 60 }),
    lg(U.haneul, 0, '10:42', '메일 발신', '철수 일정 안내 + 원상복구 체크리스트 전달', { email_counterpart: 'minji@objetlab.example', email_subject: '[오브제 위크] 철수 일정 안내', client_id: objet.id, project_id: objetWeek.id, minutes: 15 }),
    lg(U.admin, 0, '08:55', '업무', '주간 회의 안건 정리', { minutes: 20 }),
    lg(U.doyun, -2, '15:00', '미팅', '오브제랩 오픈 현장 점검 및 동선 수정', { client_id: objet.id, project_id: objetWeek.id, minutes: 90 }),
    lg(U.haneul, -4, '11:20', '전화', '오브제랩 설치 시간 2시간 앞당김 요청 받음', { client_id: objet.id, minutes: 10 }),
    lg(U.admin, -10, '14:00', '메일 수신', '오브제랩 계약서 날인본 수신', { client_id: objet.id, email_counterpart: 'hello@objetlab.example', email_subject: '계약서 날인본 송부' }),
  ]
  const room = (name: string, description: string | null, project: Project | null = null): ChatRoom => ({ id: uid(), name, description, project_id: project?.id ?? null, is_archived: false, created_by: U.admin, created_at: at(-30, '09:00'), members: null })
  const all = room('전체', '팀 전체 공지와 한마디')
  const rObjet = room('성수 팝업 오브제 위크', null, objetWeek)
  const rAutumn = room('가을 시즌 캠페인', null, autumn)
  const rContent = room('콘텐츠팀', null)
  let seq = 0
  const m = (r: ChatRoom, user: string, day: number, time: string, content: string): ChatMessage => ({ id: ++seq, room_id: r.id, user_id: user, content, created_at: at(day, time), edited_at: null })
  // 1:1 대화 체험용: 관리자 ↔ 김하늘
  const dmAdminHaneul: ChatRoom = { ...room(`dm:${U.admin}:${U.haneul}`, null), members: [U.admin, U.haneul] }
  const chat_messages = [
    m(dmAdminHaneul, U.haneul, 0, '08:50', '대표님, 오늘 오후 외근이라 3시 미팅은 화상으로 들어가도 될까요?'), m(dmAdminHaneul, U.admin, 0, '08:58', '네 괜찮아요. 링크 보내 줄게요.'),
    m(all, U.seoyeon, 0, '09:15', '3주차 원고 초안 업로드 완료!'), m(all, U.doyun, 0, '09:40', '오후 3시 루프앤코 미팅 같이 가실 분?'), m(all, U.haneul, 0, '10:44', '오브제 위크 철수 체크리스트 드라이브에 올렸어요'),
    m(rObjet, U.doyun, 0, '09:40', '오늘 현장 마감 체크 누가 가나요?'), m(rObjet, U.admin, 0, '09:42', '제가 오후 3시에 갈게요. 철수 일정도 오브제랩에 메일로 안내하겠습니다.'),
    m(rObjet, U.seoyeon, 0, '10:15', '현장 사진 1차 셀렉 드라이브에 올렸어요 📁'), m(rObjet, U.haneul, 0, '10:43', '철수 일정 메일 보냈어요. 업무 일지에도 기록 완료 👍'),
    m(rAutumn, U.doyun, 0, '10:20', '릴스 3편 추가 확정됐어요'), m(rContent, U.seoyeon, 0, '09:52', '3주차 원고 올렸어요'),
  ]
  const ap = (kind: Approval['kind'], title: string, by: string, time: [number, string], extra: Partial<Approval> = {}): Approval => ({
    id: uid(), kind, title, content: null, payload: {}, target_id: null, amount: null, requested_by: by, approver_id: null, status: '대기', decided_by: null, decided_at: null, decision_comment: null, created_at: at(time[0], time[1]), updated_at: at(time[0], time[1]), ...extra,
  })
  const y = addDays(t, -1)
  const approvals = [
    ap('일일 보고', `${y.slice(5).replace('-', '/')} 프로젝트 일일 보고`, U.pm, [0, '08:30'], {
      payload: { date: y },
      content: [
        '■ 오늘 요약',
        '진행 프로젝트 2 · 오늘 완료한 할 일 1 · 지연 1 · 새 리서치 2',
        '',
        '■ 프로젝트별 현황',
        "· 성수 팝업 '오브제 위크' (할 일 1/5) — 철수 일정 안내 완료, 철수 준비 중",
        '· 가을 시즌 인스타 캠페인 (할 일 0/4) — 릴스 3편 추가 확정, 중도금 입금 지연',
        '',
        '■ 이슈 · 리스크',
        '· 루프앤코 중도금 1,520만 원 입금 지연 — 관리자 확인 필요',
        '· 하이브로우 촬영 일정 변경 → 캠페인 일정 재조정',
        '',
        '■ 내일 할 일 (배정 완료)',
        '· 김하늘 — 팝업 철수 일정 협의',
        '· 이도윤 — 인플루언서 리스트 정리 (지연)',
        '· 관리자 — 플랜트 하우스 협업 제안 메일 (리서치에서 만든 할 일)',
        '',
        '■ 새로 모은 자료 활용 제안',
        '· 플랜트 하우스 팝업 → 주간 핫 마케팅 후보, 협업 담당 이메일 확보',
      ].join('\n'),
    }),
    // 대표 확인 (2026-12-31): 체험 문서 'demo-ver-6'(listProjectDocuments)을 열어 보고 승인해 볼 수 있게
    ap('제출 자료', '견적서 2차 · 오브제 위크 철수 견적서', U.haneul, [0, '11:20'], { target_id: 'demo-ver-6', payload: { document_id: 'demo-ver-6', project_id: objetWeek.id, doc_kind: '견적서', title: '오브제 위크 철수 견적서', nth_label: '2차', version: '20261222', file_name: '오브제 위크 철수 견적서_20261222.pdf', due: at(1, '14:00'), note: '집기 폐기 비용을 더했습니다.' } }),
    ap('업무 보고', `${t.slice(5).replace('-', '/')} 업무 보고 (기록 3건 · 1시간 5분)`, U.haneul, [0, '10:58'], { payload: { date: t, user_id: U.haneul } }),
    ap('메일 발송', '[오브제 위크] 철수 일정 안내 메일', U.haneul, [0, '10:31'], { approver_id: U.admin, payload: { to: 'minji@objetlab.example', subject: '[오브제 위크] 철수 일정 안내', body: '안녕하세요, 더위클리 김하늘입니다.\n오브제 위크 팝업 철수 일정과 원상복구 체크리스트를 공유드립니다. 확인 부탁드립니다.' } }),
    ap('지출', '촬영 소품 구매', U.doyun, [0, '09:44'], { amount: 128000, content: '가을 캠페인 릴스 촬영용 소품 (테이블 소품 6종)', payload: { project_id: autumn.id, payee: '소품하우스', category: '촬영 소품', contract_type: '카드' } }),
    ap('프로젝트', "신규: 연남 팝업 '페이퍼 마켓' 등록", U.seoyeon, [-1, '17:20'], { target_id: paper.id, content: '하이브로우 스튜디오 공동 기획 · 11월 오픈 예정' }),
    ap('업무 보고', `${y.slice(5).replace('-', '/')} 업무 보고 (기록 6건)`, U.doyun, [-1, '18:30'], { status: '승인', decided_by: U.admin, decided_at: at(-1, '19:00'), payload: { date: y, user_id: U.doyun } }),
    ap('메일 발송', '그린테이블 견적 조정 요청', U.haneul, [-3, '15:00'], { status: '반려', decided_by: U.admin, decided_at: at(-3, '16:00'), decision_comment: '금액 근거 자료 첨부 후 다시 요청해 주세요.', payload: { to: 'sales@greentable.example', subject: '견적 조정 요청', body: '설치 견적 조정 가능 여부 문의드립니다.' } }),
  ]
  const approval_routes: ApprovalRoute[] = [
    { kind: '업무 보고', approver_id: U.haneul, updated_at: at(-10, '10:00') },
    { kind: '메일 발송', approver_id: U.admin, updated_at: at(-10, '10:00') },
  ]
  const fin = (p: Project, contract: number, budget: number, target: number): ProjectFinance => ({ project_id: p.id, contract_amount: contract, budget_cost: budget, target_margin: target, memo: null, updated_by: U.admin, created_at: at(-20, '10:00'), updated_at: at(-1, '10:00') })
  const finances = [fin(objetWeek, 45_000_000, 32_000_000, 30), fin(autumn, 38_000_000, 28_000_000, 28), fin(paper, 26_000_000, 19_000_000, 25), fin(yeouido, 9_000_000, 6_000_000, 35)]
  /** 공급가액 → VAT 포함 금액 */
  const vatIn = (supply: number) => ({ amount: Math.round(supply * 1.1), vat: Math.round(supply * 0.1) })
  const ACC = (n: number) => ({ bank_name: '국민', account_no: `000000-00-${String(100000 + n).slice(1)}` })
  const pay = (direction: Payment['direction'], p: Project | null, payee: Client | string, title: string, supply: number, status: Payment['status'], due: number, extra: Partial<Payment> = {}): Payment => {
    const client = typeof payee === 'string' ? null : payee
    const dueKey = addDays(t, due)
    const taxed = extra.contract_type === undefined || extra.contract_type === '세금계산서'
    const money = taxed ? vatIn(supply) : { amount: supply, vat: 0 }
    return {
      id: uid(), direction, project_id: p?.id ?? null, client_id: client?.id ?? null, budget_line_id: null, approval_id: null,
      category: null, title, payee: client?.name ?? (payee as string), contract_type: '세금계산서', stage: null, ...money,
      tax_invoice: taxed ? (status === '완료' ? '발행' : '미발행') : '해당 없음', tax_invoice_date: null, status, is_estimate: false,
      requested_date: direction === '지급' ? addDays(dueKey, -7) : null, due_date: dueKey, paid_date: status === '완료' ? dueKey : null,
      advance_by: null, bank_name: null, account_no: null, account_holder: null, memo: null, created_by: U.admin, created_at: at(-20, '10:00'), updated_at: at(-1, '10:00'),
      ...extra,
    }
  }
  const labor = (p: Project, name: string, item: string, amount: number, type: Payment['contract_type'], status: Payment['status'], due: number, n: number) =>
    pay('지급', p, name, item, amount, status, due, { category: '노무비', contract_type: type, account_holder: name, ...ACC(n) })
  const adv = (p: Project, payee: string, item: string, amount: number, day: number) =>
    pay('지급', p, payee, item, amount, '예정', 4, { category: '운영비', contract_type: '카드', advance_by: '정우진 (현장 실장)', requested_date: addDays(t, day), memo: '현장 실장 개인 카드 결제 · 영수증 제출' })
  const payments = [
    // 오브제 위크: 엑셀 결제 대장과 같은 항목 (공사 구분·업체·계약형태·VAT·대지급·예상 비용·환불)
    pay('수금', objetWeek, objet, '1차 선금 50%', 22_500_000, '완료', -11, { stage: '선금', tax_invoice_date: addDays(t, -12) }),
    pay('수금', objetWeek, objet, '잔금 50%', 22_500_000, '예정', 19, { stage: '잔금' }),
    pay('지급', objetWeek, green, '설치·집기 렌탈', 12_000_000, '완료', -4, { category: '설치·집기', stage: '일시불', ...ACC(1), account_holder: '그린테이블(주)' }),
    pay('지급', objetWeek, green, '집기 보증금 환불', -500_000, '완료', -1, { category: '설치·집기', stage: '환불', contract_type: '기타', memo: '파손 없음 · 보증금 환불' }),
    pay('지급', objetWeek, green, '철수·원상복구', 6_800_000, '대기', 15, { category: '철수·원상복구', stage: '잔금', ...ACC(2), account_holder: '그린테이블(주)', memo: '철수 완료 확인 후 지급' }),
    pay('지급', objetWeek, high, '현장 사진 촬영', 11_700_000, '예정', 8, { category: '촬영', ...ACC(3), account_holder: '하이브로우 스튜디오' }),
    labor(objetWeek, '정우진', '설치 목공', 450_000, '일용근로', '완료', -3, 4),
    labor(objetWeek, '한지호', '설치 목공', 450_000, '일용근로', '완료', -3, 5),
    labor(objetWeek, '오태민', '전기 배선', 300_000, '사업소득(3.3%)', '예정', 4, 6),
    pay('지급', objetWeek, '모던인력(주)', '현장 운영 스태프 2인', 600_000, '예정', 4, { category: '노무비', ...ACC(7), account_holder: '주식회사 모던인력' }),
    adv(objetWeek, '동네철물', '철물·소모품', 86_000, -3), adv(objetWeek, '퀵다방', '퀵 배송', 33_000, -2), adv(objetWeek, '현장 식대', '설치일 식대 (6인)', 54_000, -3),
    // 운영비 중 계좌 이체 (누적 내역 목록의 계좌 칸 — 2026-12-18 대표 '계좌번호 외부에서 확인가능하게'): 계좌 있는 줄 · 아직 없는 줄
    pay('지급', objetWeek, '용달 운송', '집기 운송비 (편도)', 140_000, '예정', 2, { category: '운영비', stage: '내역', bank_name: '농협', account_no: '000-0000-0000-08', account_holder: '박지훈' }),
    pay('지급', objetWeek, '장비 렌탈', '고소작업대 1일', 170_000, '예정', 3, { category: '운영비', stage: '내역' }),
    pay('지급', objetWeek, '현장 운영비', '현장 운영 인건비 (예상)', 600_000, '예정', 14, { category: '운영비', contract_type: '기타', is_estimate: true, memo: '철수일 추가 인력 예상' }),
    // 가을 캠페인
    pay('수금', autumn, loop, '착수금 30%', 11_400_000, '완료', -25, { stage: '계약금' }), pay('수금', autumn, loop, '중도금 40%', 15_200_000, '청구', -5, { stage: '중도금' }),
    pay('수금', autumn, loop, '잔금 30%', 11_400_000, '예정', 25, { stage: '잔금' }),
    pay('지급', autumn, high, '캠페인 촬영비 1차', 6_400_000, '예정', -2, { category: '촬영', stage: '선금' }),
    pay('지급', autumn, mono, '모델·스타일링', 9_000_000, '완료', -9, { category: '모델·스타일링', tax_invoice: '미발행', memo: '세금계산서 아직 못 받음' }),
    pay('지급', autumn, mono, '릴스 편집 외주', 14_100_000, '예정', 20, { category: '편집' }),
    // 받을 돈 정리 (/overdue?scope=pay): 오래 밀린 줄 · 완료 프로젝트에 남은 예정일 없는 줄
    pay('수금', hannam, objet, '설계비 2차', 8_000_000, '청구', -48, { stage: '중도금', tax_invoice: '발행', tax_invoice_date: addDays(t, -78) }),
    pay('수금', yeouido, green, '추가 촬영비', 1_200_000, '예정', 0, { due_date: null, memo: '입금일 협의 중' }),
    // 여의도 (완료)
    pay('수금', yeouido, green, '콘텐츠 제작비', 9_000_000, '완료', -15), pay('지급', yeouido, high, '촬영·편집', 5_200_000, '완료', -12, { category: '촬영' }),
    // 지난 달들 (월별 차트용)
    pay('수금', null, loop, '8월 콘텐츠 제작비', 31_000_000, '완료', -45), pay('지급', null, mono, '8월 외주 편집', 18_000_000, '완료', -48, { category: '편집' }),
    pay('수금', null, objet, '9월 팝업 기획비', 24_000_000, '완료', -20), pay('지급', null, green, '9월 집기 렌탈', 16_000_000, '완료', -22, { category: '설치·집기' }),
    pay('수금', null, loop, '7월 캠페인 잔금', 15_000_000, '완료', -80), pay('지급', null, high, '7월 촬영', 11_000_000, '완료', -78, { category: '촬영' }),
    pay('수금', null, objet, '6월 팝업 운영비', 26_000_000, '완료', -110), pay('지급', null, green, '6월 시공', 15_000_000, '완료', -105, { category: '설치·집기' }),
    pay('수금', null, loop, '5월 콘텐츠 제작비', 18_000_000, '완료', -140), pay('지급', null, mono, '5월 외주', 9_000_000, '완료', -138, { category: '편집' }),
  ]
  const bl = (p: Project, category: string, budget: number, payee: string | null, order: number, contract: number | null = null): BudgetLine => ({
    id: uid(), project_id: p.id, category, item: null, payee, budget_amount: budget, contract_amount: contract, sort_order: order, memo: null, created_by: U.admin, created_at: at(-20, '10:00'), updated_at: at(-20, '10:00'),
  })
  const budget_lines = [
    bl(objetWeek, '설치·집기', 12_500_000, '그린테이블', 1, 12_000_000), bl(objetWeek, '촬영', 11_000_000, '하이브로우 스튜디오', 2, 11_700_000), bl(objetWeek, '철수·원상복구', 5_500_000, '그린테이블', 3, 6_800_000),
    bl(objetWeek, '노무비', 2_000_000, null, 4), bl(objetWeek, '운영비', 1_000_000, null, 5),
    bl(autumn, '촬영', 7_000_000, '하이브로우 스튜디오', 1), bl(autumn, '모델·스타일링', 8_000_000, '모노웍스', 2), bl(autumn, '편집', 13_000_000, '모노웍스', 3),
  ]
  const bc = (brand_name: string, contact_name: string | null, email: string, source_type: BrandContact['source_type'], status: BrandContact['status'], extra: Partial<BrandContact> = {}): BrandContact => ({
    id: uid(), brand_name, contact_name, title: null, email, phone: null, source_type, source_url: null, source_note: null, status, opt_out: false, opt_out_at: null, client_id: null, research_item_id: null, last_contacted_at: null, memo: null, tags: [], collected_by_agent: null, created_by: U.admin, created_at: at(-7, '10:00'), updated_at: at(-7, '10:00'), ...extra,
  })
  const brand_contacts = [
    bc('플랜트 하우스', '협업 담당', 'collab@plant-house.example', '에이전트 리서치', '신규', { source_url: 'https://plant-house.example/press', research_item_id: plant.id, collected_by_agent: '팝업스케줄 리서치', created_by: null, created_at: at(0, '09:12') }),
    bc('루미에르 코스메틱', '김소라 매니저', 'sora@lumiere.example', '보도자료', '연락함', { source_url: 'https://lumiere.example/news/popup', last_contacted_at: at(-4, '14:00') }),
    bc('오브제랩', '정민지 매니저', 'minji@objetlab.example', '명함·미팅', '거래 전환', { client_id: objet.id, last_contacted_at: at(0, '10:42') }),
    bc('노마드 커피', '마케팅팀', 'hello@nomad.example', '받은 메일', '회신', { source_note: '협업 문의 메일 수신 (10.09)', last_contacted_at: at(-2, '11:00') }),
    bc('스튜디오 휴', '박지원 실장', 'jiwon@studiohue.example', '공식 홈페이지', '보류', { opt_out: true, opt_out_at: at(-12, '09:00'), source_url: 'https://studiohue.example/contact', last_contacted_at: at(-12, '09:00') }),
  ]
  const tpl = (name: string, subject: string, body: string, is_ad: boolean): EmailTemplate => ({ id: uid(), name, subject, body, is_ad, created_by: U.admin, created_at: at(-30, '10:00'), updated_at: at(-30, '10:00') })
  const email_templates = [
    tpl('팝업 협업 제안 (광고)', '[더위클리] {{브랜드}} 팝업 협업 제안드립니다', '안녕하세요, {{브랜드}} {{담당자}}님.\n팝업 기획 매거진 더위클리의 {{보내는사람}}입니다.\n최근 진행하신 팝업을 주간 핫 마케팅 사례로 소개하고, 다음 팝업 기획을 함께 하고 싶어 연락드렸습니다.\n편하신 시간에 20분 정도 통화 가능하실까요?\n\n감사합니다.\n{{보내는사람}} 드림', true),
    tpl('인터뷰 요청', '[더위클리] {{브랜드}} 팝업 인터뷰 요청', '안녕하세요, {{담당자}}님.\n더위클리 {{보내는사람}}입니다. {{브랜드}} 팝업의 기획 의도를 독자들에게 소개하고 싶어 짧은 서면 인터뷰를 요청드립니다.\n질문은 5개 이내이며, 원고는 게재 전 확인받겠습니다.\n\n감사합니다.', false),
  ]
  const agent_tokens: AgentToken[] = [
    { id: uid(), name: '팝업스케줄 리서치', profile_id: null, scopes: ['research', 'contact'], token_hint: '9f2a', created_by: U.admin, created_at: at(-14, '10:00'), last_used_at: at(0, '09:12'), revoked_at: null },
    { id: uid(), name: 'WKLY 총괄 · ERP', profile_id: U.pm, scopes: ['read', 'task', 'daily_report', 'notify', 'research', 'finance'], token_hint: '41c7', created_by: U.admin, created_at: at(-14, '10:05'), last_used_at: at(0, '08:30'), revoked_at: null },
  ]
  let nseq = 0
  const nt = (user: string, kind: NotificationKind, title: string, body: string | null, link: string | null, time: [number, string], read = false): AppNotification => ({ id: ++nseq, user_id: user, kind, title, body, link, created_at: at(time[0], time[1]), read_at: read ? at(time[0], time[1]) : null })
  const notifications = [
    nt(U.admin, '일일 보고', `일일 보고 도착 · ${y.slice(5).replace('-', '/')} 프로젝트 일일 보고`, 'WKLY 총괄 · 확인이 필요해요', '/approvals', [0, '08:30']),
    nt(U.admin, '할 일', '새 할 일 배정 · 플랜트 하우스 협업 제안 메일', 'WKLY 총괄이 리서치에서 만들어 배정했어요', '/projects?view=mine', [0, '08:31']),
    nt(U.admin, '승인', '승인 요청 · 촬영 소품 구매', '이도윤 · 128,000원', `/approvals?id=${approvals.find(a => a.title === '촬영 소품 구매')?.id ?? ''}`, [0, '09:44']),
    nt(U.doyun, '할 일', '새 할 일 배정 · 인플루언서 리스트 정리', 'WKLY 총괄이 배정했어요', '/projects?view=mine', [-3, '08:30']),
    nt(U.haneul, '알람', `아침 알림 · ${t.slice(5).replace('-', '.')} · 3건`, `안내 2건 · 할 일 1건\n· 오늘 확인할 할 일 2건 (오늘 마감 1건 · 기한 지남 1건)\n· 투표 · 사내 행사 날짜\n· ${y.slice(5).replace('-', '.')} 업무 일지가 없습니다`, '/my', [0, '09:04']),
    nt(U.haneul, '승인', '반려됨 · 그린테이블 견적 조정 요청', '금액 근거 자료 첨부 후 다시 요청해 주세요.', '/approvals?view=mine', [-3, '16:00'], true),
  ]
  // 근태: 오늘은 최가람이 아직 접속 전 → 미출근으로 보임
  const att = (user: string, d: number, first: string, last: string): Attendance => ({ user_id: user, day: addDays(t, d), first_at: at(d, first), last_at: at(d, last) })
  const attendance = [
    att(U.haneul, 0, '08:42', '10:40'), att(U.doyun, 0, '08:55', '10:20'), att(U.seoyeon, 0, '09:10', '10:35'),
    ...[U.admin, U.haneul, U.doyun, U.seoyeon, U.garam].map((u, i) => att(u, -1, `0${8 + (i % 2)}:${10 + i * 7}`, '18:2' + i)),
  ]
  const hr_records: HrRecord[] = [
    [U.admin, '2021-03-02'], [U.haneul, '2023-07-03'], [U.doyun, '2024-02-13'], [U.seoyeon, '2025-05-12'], [U.garam, addDays(t, -95)],
  ].map(([id, joined]) => ({ profile_id: id, joined_on: joined, phone: null, birthday: null, address: null, emergency_contact: null, note: null }))
  const lv = (who: string, kind: LeaveRecord['kind'], s: number, e: number, days: number, status: LeaveRecord['status'], reason: string | null = null): LeaveRecord => ({
    id: uid(), profile_id: who, kind, start_date: addDays(t, s), end_date: addDays(t, e), days, reason, status, decided_by: status === '신청' ? null : U.admin, decided_at: status === '신청' ? null : at(-3, '10:00'), created_by: who, created_at: at(-5, '09:00'),
  })
  const leave_records = [
    lv(U.haneul, '연차', -40, -38, 3, '승인', '여름 휴가'), lv(U.haneul, '반차', -9, -9, 0.5, '승인'), lv(U.doyun, '연차', 9, 10, 2, '신청', '가족 행사'),
    lv(U.seoyeon, '연차', -60, -60, 1, '승인'), lv(U.garam, '연차', -1, 1, 3, '승인', '개인 사유'),
  ]
  const agent_instructions: AgentInstruction[] = [
    { id: uid(), agent_id: U.pm, instruction: '한남 플래그십 이번 주 지연 업무 정리해서 담당자에게 알려 줘', status: '완료', response: '지연 1건: 평면 프로그램 개발(이도윤, 마감 지남). 이도윤님에게 알림을 보냈고 내일 08:30 배정에 다시 포함합니다.', created_by: U.admin, created_at: at(-1, '17:10'), responded_at: at(-1, '17:54') },
    { id: uid(), agent_id: U.pm, instruction: '다음 주 수금 예정 건 거래처별로 묶어서 보고해 줘', status: '대기', response: null, created_by: U.admin, created_at: at(0, '09:20'), responded_at: null },
  ]
  const chat_reads = [
    ...[all, rObjet].map(r => ({ user_id: U.admin, room_id: r.id, last_read_at: at(0, '10:50') })),
    // 읽음 표시 체험용: 김하늘은 최근까지, 이도윤은 어제까지 읽음
    ...[all, rObjet].map(r => ({ user_id: U.haneul, room_id: r.id, last_read_at: at(0, '11:30') })),
    ...[all, rObjet].map(r => ({ user_id: U.doyun, room_id: r.id, last_read_at: at(-1, '18:00') })),
  ]
  return {
    profiles, clients, contacts, projects, tasks, work_logs, chat_rooms: [all, rObjet, rAutumn, rContent, dmAdminHaneul], chat_messages, chat_reads, approvals, approval_routes,
    finances, payments, budget_lines, research_items, brand_contacts, email_templates, agent_tokens, notifications, attendance, hr_records, leave_records, agent_instructions, seq: Math.max(seq, nseq) + 100,
  }
}

export function createDemoApi(): Api {
  // 서면 인터뷰는 체험 모드에 자료를 두지 않음 (대표 지시 '목업은 올리지 마') · 새로 추가한 것만 창이 열린 동안 보관
  let demoInterviews: SalesInterview[] = []
  // 화면 확인용 시험 자료는 개발 서버 + VITE_INTERVIEW_HARNESS=1 일 때만 (체험 모드 · 배포에는 자료 없음)
  if (import.meta.env.DEV && import.meta.env.VITE_INTERVIEW_HARNESS === '1') void import('../dev/interviewHarness').then(m => { demoInterviews = m.HARNESS_INTERVIEWS })
  // 인터뷰지: 체험 모드에는 질문 은행 기본 문안만 둔다 (브랜드 자료 없음)
  let demoQuestions: BankQuestion[] = DEMO_INTERVIEW_QUESTIONS.map(q => ({ ...q }))
  let demoForms: InterviewForm[] = []
  let store: Store
  /** 체험 모드에서 접어 둔 메뉴 (새로 고치면 처음으로) */
  let demoFolded: string[] = []
  /** 체험 모드의 보낸 사람 규칙 (새로 고치면 처음으로) */
  let demoSenderRules: SenderRule[] = []
  const demoContactSkips = new Set<string>()
  /** 체험 모드의 실사용 확인 목록 — 실제 목록(서버)의 일부만 (새로 고치면 처음으로) */
  let demoChecks: UsageCheck[] | null = null
  /** 체험 모드의 팀 투표 (새로 고치면 처음으로) */
  const demoPoll = createDemoPoll(() => ({ id: requireMe(), admin: isAdmin(), eligible: store.profiles.filter(p => p.active && !p.is_agent).length }))
  const checkList = (): UsageCheck[] => {
    if (demoChecks) return demoChecks
    const c = (n: number, key: string, area: string, device: string, who: string, title: string, steps: string, expect: string, path: string | null, extra: Partial<UsageCheck> = {}): UsageCheck => ({
      id: `chk-${n}`, key, area, device, who, title, steps, expect, path, since: '2026-12-13', status: '대기', note: null, checked_by: null, checked_at: null, assignee_id: null, task_id: null, sort: n * 10, priority: null, ...extra,
    })
    demoChecks = [
      c(1, 'cam-project-photo', '휴대폰 촬영 · 현장 사진', '휴대폰', '누구나', '휴대폰으로 찍은 현장 사진이 프로젝트 현장사진 폴더에 들어가는지', "휴대폰 아래 메뉴 '촬영' › '사진'을 누릅니다.\n'저장할 곳'에서 프로젝트를 고르고 한 장 찍어 저장합니다.\n'현장' › '현장 사진' 탭에서 그 프로젝트의 오늘 날짜 줄을 봅니다.", "오늘 날짜 줄에 방금 사진이 보이고, 드라이브 그 프로젝트의 현장사진 폴더에 파일이 있습니다.", '/site', { status: '됨', note: '기록으로 확인: 휴대폰을 쓴 날 올린 사진 12장이 드라이브 현장사진 폴더에 있음 (2026.12.17)', checked_at: at(-1, '10:33') }),
      c(2, 'cam-album', '휴대폰 촬영 · 현장 사진', '휴대폰', '누구나', '앨범에서 여러 장을 골라 한 번에 올리기', "'촬영' › '앨범'을 누르고 이미 찍어 둔 사진을 3장 이상 고릅니다.\n'현장' › '현장 사진' 탭에서 찍은 날짜마다 묶여 보이는지 봅니다.", '고른 사진이 모두 보이고, 누워 보이는 사진이 없습니다.', '/site', { assignee_id: U.haneul, priority: 2 }),
      c(3, 'phone-push', '휴대폰 · 아이패드 앱', '휴대폰', '누구나', '휴대폰 알림 켜기', "휴대폰에서 홈을 열어 맨 위 '이 휴대폰으로 알림 받기'의 '알림 켜기'를 누릅니다.\n다른 사람이 채팅에서 나를 @로 부릅니다.", '휴대폰에 알림이 뜨고, 누르면 그 대화가 열립니다.', '/', { status: '됨', checked_by: U.doyun, checked_at: at(-1, '10:20'), priority: 1 }),
      c(4, 'ipad-install', '휴대폰 · 아이패드 앱', '아이패드', '누구나', '아이패드에 앱으로 설치', "아이패드에서 위쪽 '앱 설치'를 눌러 안내대로 설치합니다.\n홈 화면 아이콘으로 엽니다.", "앱처럼 열리고, 위쪽에 '이전 화면' · 새로고침 · 촬영 단추가 있으며 아래 메뉴는 없습니다.", '/'),
      c(5, 'submit-upload', '드라이브 · 문서', 'PC', '누구나', '제출 · 계약 자료 올리기', "프로젝트 화면 맨 위 '제출 · 계약 자료'의 '디자인 시안' 칸에 파일을 끌어다 놓습니다.\n드라이브에서 그 프로젝트의 '01.협의자료 › 02.발신' 폴더를 엽니다.", "칸에 파일이 바로 보이고, 드라이브에 '오늘날짜 - 디자인 시안' 폴더와 파일이 생깁니다.", '/projects', { priority: 4 }),
      c(6, 'receipt-drop', '결제 · 정산', 'PC', '누구나', '영수증을 끌어다 놓으면 자동 기입', "실제 영수증 사진이나 PDF 를 협력업체 관리의 '운영비' 줄에 끌어다 놓습니다.", '날짜 · 금액 · 가게가 맞게 읽혀 줄이 하나 생깁니다.', '/projects', { status: '안 됨', note: '편의점 영수증 사진인데 금액이 부가세 뺀 값으로 들어갔습니다.', checked_by: U.seoyeon, checked_at: at(-2, '16:05'), priority: 6 }),
      c(7, 'board-hwpx', '위클리 보드', '바깥 프로그램', '누구나', "위클리 보드 '한글' 내보내기 파일이 한글에서 열리는지", "위클리 보드 '도구' › '한글'로 파일을 받습니다.\n한글 프로그램으로 엽니다.", '슬라이드마다 제목 · 본문 글이 들어 있는 문서가 열립니다.', '/boards'),
      c(8, 'weekly-digest', '알림 · 자동', 'PC', '대표', '월요일 아침 주간 보고 취합 알림', "월요일 09:10 뒤 알림함에서 '지난주 주간 보고 취합'을 엽니다.", '팀원마다 기록 · 끝낸 일 · 기록한 날이 한 줄씩 있고, 누르면 그 주 주간 보고가 열립니다.', '/team?tab=weekly'),
      c(9, 'mail-sender-rule', '알림 · 자동', 'PC', '누구나', '안 붙은 메일을 보낸 사람별로 프로젝트에 붙이기', "프로젝트 › 대화 모아 보기 › '메일'에서 '안 붙은 메일'을 엽니다.\n아는 보낸 사람 줄에서 프로젝트를 고르고 '붙이기'를 누릅니다.", '그 사람의 지난 메일이 프로젝트에 보이고, 목록에서 그 줄이 사라집니다.', '/mail-links', { priority: 3 }),
      c(10, 'ledger-close', '결제 · 정산', 'PC', '대표', "통장 파일을 올리면 받은 돈이 저절로 '완료'로", "'입출금 장부' › '회계 자료'에 최근 통장 거래내역 파일을 올립니다.", "'입금 확인 · 수금 줄 자동 완료' 알림이 오고, 결제 대장의 그 줄이 '완료'가 됩니다.", '/ledger?tab=folder', { priority: 5 }),
      c(11, 'estimate-share-link', '설계·견적', '휴대폰', '누구나', '견적 고객 확인 링크를 고객 휴대폰에서 열고 답할 수 있는지', "설계 › 프로젝트 › '견적'에서 '고객 확인 링크 만들기'를 누릅니다.\n'링크 복사'로 복사한 주소를 로그인하지 않은 휴대폰에서 엽니다.", '휴대폰에 견적이 보이고, 견적 화면에 고객 답과 이름이 보입니다.', '/design', { priority: 7 }),
      c(12, 'ast-leave', '내 비서', 'PC', '누구나', '비서에게 말로 휴가 · 외근 신청', '내 비서에게 "다음 주 금요일 연차 신청해 줘"라고 합니다.\n\'업무·근태\' › \'휴가\' 탭에서 신청이 들어갔는지 봅니다.', "'신청' 상태로 들어가 있고 관리자에게 승인 요청이 갑니다.", '/team?tab=leave', { priority: 8 }),
      c(13, 'team-dash', '알림 · 자동', 'PC', '대표', "업무·근태 '현황'이 실제와 맞는지", "'업무·근태' › '현황' 탭을 엽니다.", '오늘 출근 수 · 미출근 이름 · 오늘 일지 쓴 사람이 실제와 같습니다.', '/team', { priority: 9 }),
      c(14, 'desk-install-win', 'PC 프로그램', 'PC 프로그램', '누구나', '윈도우 한 줄 설치', "내려받기 화면의 '설치가 막힐 때 — 한 줄 설치'에서 윈도우 명령을 복사합니다.\nPowerShell 을 열어 붙여 넣고 Enter 를 누릅니다.", "'PC 보호' 창 없이 설치되어 프로그램이 열립니다.", '/download', { priority: 10 }),
    ]
    return demoChecks
  }
  /** 체험 모드에서 바꾼 차수 상태 (새로 고치면 처음으로) */
  const demoVerEdit: Record<string, Partial<DocVersion>> = {}
  const demoVerAdded: DocVersion[] = []
  /** 체험에서 '보낸' 메일 (새로 고치면 사라짐) */
  const demoSentMails: MailItem[] = []
  const demoFinanceLog: Record<string, FinanceLog[]> = {}
  try {
    const raw = localStorage.getItem(KEY)
    store = raw ? (JSON.parse(raw) as Store) : seed()
  } catch {
    store = seed()
  }
  const persist = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(store))
    } catch {
      /* 저장 불가 환경에서는 메모리로만 동작 */
    }
  }
  // 새로 고쳐도 확정한 차수는 확정으로 (차수 자료는 저장하지 않고 결재만 남으므로) · 사라진 체험 차수의 확인 요청은 뺌
  store.approvals = store.approvals.filter(a => a.kind !== '제출 자료' || !String(a.target_id).startsWith('demo-ver-new'))
  for (const a of store.approvals) if (a.kind === '제출 자료' && a.status === '승인' && a.target_id) demoVerEdit[a.target_id] = { status: '확정', confirmed_at: a.decided_at }
  persist()
  // 장부 › 세무 · 결산 화면 확인용 [시험] 자료 (개발 서버 + VITE_ACCT_HARNESS=1 일 때만 · 배포에는 없음)
  if (import.meta.env.DEV && import.meta.env.VITE_ACCT_HARNESS === '1')
    void import('../dev/acctHarness').then(m => {
      m.seedAcct(store, todayKey())
      persist()
    })
  // 업무 일지 상대방: contact_id 가 없으면 메일 상대 주소로 담당자 찾기 (서버 트리거 흉내)
  const matchContact = (l: WorkLog, contactId: string) => {
    if (l.contact_id) return l.contact_id === contactId
    const c = store.contacts.find(x => x.id === contactId)
    return !!c?.email && !!l.email_counterpart && l.email_counterpart.toLowerCase().includes(c.email.toLowerCase())
  }
  const officeOk = (ip: string) => !(store.office_ips ?? []).length || (store.office_ips ?? []).some(x => ipInCidr(ip, x))

  let me: string | null = null
  try {
    me = localStorage.getItem(SESSION_KEY)
  } catch {
    me = null
  }
  const authListeners = new Set<(id: string | null) => void>()
  const bus = new EventTarget()
  const emit = (table: string, detail?: unknown) => bus.dispatchEvent(new CustomEvent(table, { detail }))

  const requireMe = () => {
    if (!me) throw new ApiError('로그인이 필요합니다.')
    return me
  }
  const meProfile = () => store.profiles.find(p => p.id === me)
  const isAdmin = () => store.profiles.some(p => p.id === me && p.role === 'admin' && p.active)
  const requireAdmin = () => {
    if (!isAdmin()) throw new ApiError('관리자만 할 수 있습니다.')
  }
  const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T
  const nameOf = (id: string | null | undefined) => store.profiles.find(p => p.id === id)?.name ?? '누군가'
  /** 체험 모드에서도 할 일 · 일정 · 지연은 운영과 같은 규칙으로 바로 답한다 */
  const demoRule = async (text: string): Promise<string | null> => {
    const self = store.profiles.find(p => p.id === me)
    const { match, RULE_NOTE } = await import('../../supabase/functions/agent-chat/quick.ts')
    const m = match(text)
    if (!m || !self) return null
    const { runRule } = await import('../../supabase/functions/agent-chat/quickRun.ts')
    const run = async (name: string, q: Record<string, unknown>) => {
      if (name !== 'list_tasks') throw new ApiError('체험 모드에는 없는 자료입니다.')
      return store.tasks
        .filter(t => t.status !== '완료' && (!q.assignee_id || t.assignee_id === q.assignee_id) && (!q.due_from || (t.due_date ?? '') >= String(q.due_from)) && (!q.due_to || (!!t.due_date && t.due_date <= String(q.due_to))))
        .sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9'))
        .map(t => ({ ...t, assignee: nameOf(t.assignee_id) }))
    }
    const reply = await runRule(m, { run, today: todayKey(), me: self, admin: isAdmin(), ceo: false, ads: async () => [], spend: async () => null }).catch(() => null)
    return reply && `${reply}\n\n${RULE_NOTE}`
  }

  // ---------- 알림 (DB 트리거 흉내) ----------
  const notify = (userId: string | null | undefined, kind: NotificationKind, title: string, body: string | null, link: string | null) => {
    const target = store.profiles.find(p => p.id === userId)
    if (!target || !target.active || target.is_agent) return
    store.notifications.push({ id: ++store.seq, user_id: target.id, kind, title, body, link, created_at: now(), read_at: null })
    emit('notifications')
  }
  const adminsExcept = (exclude: string | null) => store.profiles.filter(p => p.role === 'admin' && p.active && !p.is_agent && p.id !== exclude)
  /** 결재 기록 한 줄 남기기 */
  const ACT_TALK: string[] = ['댓글', '진행', '결과', 'AI 답변']
  const logActivity = (approvalId: string, userId: string | null, kind: ApprovalActivity['kind'], body: string | null): ApprovalActivity => {
    const row: ApprovalActivity = { id: ++store.seq + 1000, approval_id: approvalId, user_id: userId, kind, body, ref_id: null, created_at: now() }
    ;(store.approval_activity ??= []).push(row)
    return row
  }
  /** 알람 시각이 지난 할 일 → 알림 (서버의 예약 작업 역할) */
  const runReminders = () => {
    const nowIso = now()
    let changed = false
    for (const t of store.tasks) {
      if (t.remind_at && !t.reminded_at && t.remind_at <= nowIso && t.status !== '완료' && t.assignee_id) {
        t.reminded_at = nowIso
        notify(t.assignee_id, '알람', `알람 · ${t.title}`, t.due_date ? `마감 ${t.due_date.slice(5).replace('-', '.')}` : null, '/projects?view=mine')
        changed = true
      }
    }
    if (changed) persist()
  }

  function upsert<K extends keyof Store, T extends { id: string }>(table: K, row: Partial<T>, defaults: () => T): T {
    const list = store[table] as unknown as T[]
    if (row.id) {
      const i = list.findIndex(r => r.id === row.id)
      if (i < 0) throw new ApiError('항목을 찾을 수 없습니다.')
      const next = { ...list[i], ...row, updated_at: now() } as T
      list[i] = next
      persist()
      emit(String(table))
      return clone(next)
    }
    const created = { ...defaults(), ...row, id: uid() } as T
    list.push(created)
    persist()
    emit(String(table))
    return clone(created)
  }
  function del<K extends keyof Store>(table: K, id: string | number, guard?: () => boolean) {
    if (guard && !guard()) throw new ApiError('권한이 없습니다.')
    const list = store[table] as unknown as { id: string | number }[]
    const i = list.findIndex(r => r.id === id)
    if (i < 0) throw new ApiError('항목을 찾을 수 없습니다.')
    const [removed] = list.splice(i, 1)
    persist()
    emit(String(table), removed)
  }
  const base = () => ({ created_by: me, created_at: now(), updated_at: now() })
  /** 체험용 AI 에이전트 · 보고 */
  function seedAgents() {
    const today = todayKey()
    const job = (id: string, name: string, group_name: string, label: string, verdict: string, summary: string, h: number): AgentJob => ({
      trigger_id: id, name, group_name, cron: null, schedule_label: label, enabled: true, model: 'claude-opus', last_status: '성공',
      last_fired_at: `${today}T${String(h).padStart(2, '0')}:00:00+09:00`, last_finished_at: `${today}T${String(h).padStart(2, '0')}:03:00+09:00`,
      next_run_at: `${addDays(today, 1)}T${String(h).padStart(2, '0')}:00:00+09:00`, last_verdict: verdict, last_summary: summary, session_url: null, removed: false, synced_at: now(),
    })
    store.agent_jobs = [
      job('demo_mail', 'WKLY 총괄 메일→ERP 할 일 · 거래처 리서치', 'ERP · 메일', '매일 07:57', '완료', '할 일 6건 등록 · 리서치 보고서 3건', 8),
      job('demo_ads', 'WKLY 광고 대시보드 갱신', '광고', '매일 08:37', '완료', '어제 광고비 합계와 캠페인 상태 갱신', 8),
      job('demo_popup', 'WKLY 팝업스케줄 홈페이지 배포', '콘텐츠', '매일 09:31', '일부 실패', '게시 4건 · 1건 브라우저 연결 없음', 9),
      job('demo_trend', 'WKLY AI 트렌드 리서치', '리서치', '매일 06:13', '변동 없음', '새 항목 없음', 6),
    ]
    store.agent_reports = store.agent_jobs.map(j => ({ id: uid(), trigger_id: j.trigger_id, job_name: j.name, report_date: today, run_at: j.last_fired_at, verdict: j.last_verdict as AgentReport['verdict'], title: `${j.name} · ${today}`, summary: j.last_summary, body: `${j.last_verdict} — ${j.last_summary}\n· 체험용 보고 본문`, link: null, created_at: now() }))
    persist()
  }
  /** 체험용 광고 숫자 */
  function seedAds() {
    const today = todayKey()
    const rows: AdDaily[] = []
    const camps: [AdDaily['platform'], string, number][] = [['Google', '인테리어', 6000], ['Google', '팝업', 6000], ['Google', '검색', 12000], ['Meta', '인테리어', 7000], ['Meta', '팝업', 7000], ['Meta', '페스티벌', 6000], ['Google', '[아트리어] ARTERIOR_검색_문의', 8000], ['Google', '[아트리어] ARTERIOR_디맨드젠_유입', 5000]]
    for (let i = 14; i >= 1; i--) {
      const d = addDays(today, -i)
      camps.forEach(([platform, campaign, budget], k) => {
        const impressions = 800 + ((i * 37 + k * 91) % 900)
        const clicks = Math.round(impressions * (0.006 + (k % 3) * 0.004))
        // 체험: Meta 팝업은 최근 3일 비용이 뛰어 '크게 달라진 캠페인'에 나옴
        const jump = platform === 'Meta' && campaign === '팝업' && i <= 3 ? 1.8 : 1
        rows.push({ date: d, platform, campaign, impressions, clicks, cost: Math.round(budget * (0.7 + ((i + k) % 5) * 0.08) * jump), conversions: platform === 'Google' ? (i + k) % 3 : null, note: null, updated_at: now() })
      })
    }
    store.ad_daily = rows
    store.ad_campaigns = camps.map(([platform, campaign, budget]) => ({ platform, campaign, full_name: `WKLY ${campaign} 사례_2610`, status: '게재 중', daily_budget: budget, start_date: addDays(today, -14), end_date: addDays(today, 13), flags: null, checked_at: now() }))
    persist()
  }
  /** 체험용 광고 소재 · 분석 보고서 */
  function seedAdInsights() {
    const today = todayKey()
    const c = (side: AdCreative['side'], brand: string, platform: string, campaign: string, name: string, format: string, headline: string | null, status: string): AdCreative => ({ id: uid(), side, brand, platform, campaign, name, format, headline, body: null, image_url: null, link: null, status, started_on: addDays(today, -3), last_seen: today, impressions: null, clicks: null, cost: null, note: null, updated_at: now() })
    store.ad_creatives = [
      c('우리', '더위클리', 'Meta', '인테리어', 'interior-feed-v2.jpg', '피드 1:1 · v2', null, '집행 중 (최신)'),
      c('우리', '더위클리', 'Meta', '팝업', 'popup-story-v2.jpg', '스토리 9:16 · v2', null, '집행 중 (최신)'),
      c('우리', '더위클리', 'Google', '페스티벌', 'festival-gl-v3.jpg', '디스플레이 가로형 · v3', null, '집행 중 (최신)'),
      c('경쟁사', '예시 공간기획사 A', 'Meta', '', '팝업 포트폴리오 캐러셀', '캐러셀', '브랜드 팝업, 기획부터 운영까지', '게재 중'),
      c('해외', 'Example Agency (UK)', 'Meta', '', 'Experiential case video', '영상 15초', 'We build brand experiences', '게재 중'),
    ]
    const r = (kind: AdReport['kind'], title: string, summary: string, body: string): AdReport => ({ id: uid(), kind, report_date: today, title, summary, body, sources: null, created_at: now(), updated_at: now() })
    store.ad_reports = [
      r('일일 보고', `더위클리 광고 점검 · ${today}`, '결과: [예시] 최근 7일 광고비 70,000 · 100클릭\n문제: [예시] 클릭률이 낮은 소재 두 개\n조치: [예시] 소재 교체 초안 준비\n결정: [예시] 새 소재로 바꿀지', '# 더위클리 광고 점검\n\n## 개선점\n- 소재: 체험용 예시입니다. 클릭률이 낮은 소재를 찾습니다. 새 소재 초안을 만듭니다. 사람이 보고 고릅니다. 고른 것만 바꿉니다. 바꾼 뒤 일주일 동안 숫자를 봅니다.\n\n## 경쟁사 현황\n- 체험용 예시입니다.'),
      r('일일 보고', `아트리어 광고 점검 · ${today}`, '결과: [예시] 최근 7일 광고비 30,000 · 50클릭\n조치: [예시] 없음', '# 아트리어 광고 점검\n\n체험용 예시입니다.'),
      r('일일 보고', '예전 한 덩어리 보고 (WKLY·아트리어)', '체험용 예시로 예전처럼 길게 이어 쓴 글입니다. 첫 문장 다음에 둘째 문장이 바로 이어집니다. 셋째 문장까지 한 문단에 있으면 읽기 어렵습니다. [1/2 추가] 다음 날 내용을 뒤에 덧붙였습니다. 이런 글도 한 줄씩 나눠 보입니다.', '# 예시'),
      r('경쟁사 분석', '국내 공간 · 팝업 기획사 광고 분석', '체험용 예시 보고서', '# 경쟁사 분석\n\n체험용 예시입니다.'),
      r('해외 사례', '해외 체험형 마케팅 에이전시 광고 집행', '체험용 예시 보고서', '# 해외 사례\n\n체험용 예시입니다.'),
    ]
    persist()
  }
  const paymentDefaults = (): Payment => ({
    ...base(), id: '', direction: '지급', project_id: null, client_id: null, budget_line_id: null, approval_id: null, category: null, title: '', payee: null, contract_type: null, stage: null,
    amount: 0, vat: 0, tax_invoice: '미발행', tax_invoice_date: null, status: '예정', is_estimate: false, requested_date: todayKey(), due_date: null, paid_date: null, advance_by: null,
    bank_name: null, account_no: null, account_holder: null, memo: null,
  })
  /** payments 트리거: 지급예정일(차주 월요일) · 지급일 · VAT 범위 */
  const paymentRules = (row: Payment): Payment => {
    if (row.vat && (Math.sign(row.vat) !== Math.sign(row.amount) || Math.abs(row.vat) > Math.abs(row.amount))) throw new ApiError('부가세가 금액보다 클 수 없습니다.')
    const due_date = row.direction === '지급' && !row.due_date && row.requested_date ? nextMonday(row.requested_date) : row.due_date
    const paid_date = row.status === '완료' ? row.paid_date ?? todayKey() : null
    return { ...row, due_date, paid_date }
  }
  const withCanDecide = (a: Approval): Approval => ({ ...a, can_decide: isAdmin() || (!!me && a.approver_id === me) })

  const studio = createDemoStudioApi(() => ({ id: requireMe(), role: meProfile()?.role ?? 'member' }))
  const stories = lazyApi<StoryApi>(() => import('./studio/storyDemo').then(m => m.createDemoStoryApi()), STORY_NAMES)
  let news: ReturnType<Api['newsroom']> | undefined
  // 외부 협업방과 공유한 보드는 한 벌 (지어낸 자료 · 처음 부를 때만)
  let collab: Promise<ReturnType<typeof import('./collabDemo').createCollabDemo>> | undefined
  const collabDemo = () => (collab ??= import('./collabDemo').then(m => m.createCollabDemo(requireMe, store.profiles.find(p => p.role !== 'admin' && !p.is_agent)?.id ?? requireMe(), store.projects.find(p => p.name.includes('플래그십'))?.id ?? store.projects[0]?.id ?? null)))
  const demoDocuments = (projectId: string): DocVersion[] => {
    // 체험 모드: 차수 이력 화면을 볼 수 있게 오브제 위크에만 보기 세 건 (지어낸 값)
    const p = store.projects.find(x => x.id === projectId)
    if (!p || !p.name.includes('오브제')) return []
    const row = (n: number, version: string, amount: number | null, status: DocVersion['status'], latest: boolean, title = '오브제 위크 팝업 제작 · 운영 견적서', more: Partial<DocVersion> = {}): DocVersion => ({
      id: `demo-ver-${n}`, project_id: projectId, kind: '견적서', title, version, doc_date: addDays(todayKey(), -12 + n), amount_supply: amount, status,
      url: 'https://example.com/demo-estimate.pdf', drive_id: null, note: n === 3 ? '철수 · 원상복구 포함 · 부가세 별도' : null, is_latest: latest, created_at: '2026-12-01T02:00:00.000Z', source: null, file_name: null, amount_read: null, ...more,
    })
    const auto = (kind: DocVersion['kind'], file_name: string, amount_read: number | null): Partial<DocVersion> => ({ kind, file_name, amount_read, source: '올림', drive_id: `demover${file_name.length}xxxxxxxx` })
    return [
      row(1, '1차', 43_000_000, '제출', false), row(2, '2차', 46_500_000, '협의중', false), row(3, '3차', 45_000_000, '확정', true), row(4, '1차', 3_200_000, '초안', true, '오브제 위크 추가 집기 견적서'),
      row(5, '20261220', null, '초안', false, '오브제 위크 철수 견적서', auto('견적서', '오브제 위크 철수 견적서_20261220.pdf', 6_000_000)),
      row(6, '20261222', null, '초안', true, '오브제 위크 철수 견적서', auto('견적서', '오브제 위크 철수 견적서_20261222.pdf', 8_000_000)),
      row(7, '20261221', null, '초안', true, '오브제 위크 용역계약서', auto('계약서', '오브제 위크 용역계약서_20261221.pdf', null)),
      row(8, '2차', null, '제출', true, '오브제 위크 운영 제안서', auto('제안서', '오브제 위크 운영 제안서 2차.pdf', null)),
      ...demoVerAdded.filter(r => r.project_id === projectId),
    ].map(r => ({ ...r, ...demoVerEdit[r.id] }))
  }
  const bidDemo = lazyApi<BidApi>(() => import('./bidDemo').then(m => m.createBidDemo({
    tasks: () => store.tasks, setTasks: l => { store.tasks = l }, payments: () => store.payments, projects: () => store.projects, finances: () => store.finances,
    clientName: id => store.clients.find(c => c.id === id)?.name ?? null, me: requireMe, nameOf: id => nameOf(id), notify: (to, title, body, link) => notify(to, '할 일', title, body, link),
    docs: async id => demoDocuments(id), newPayment: p => paymentRules({ ...paymentDefaults(), ...p, id: uid() }),
    save: (...tables) => { persist(); for (const t of tables) emit(t) },
  })), { getProjectBid: 1, saveProjectBid: 1, createReceipts: 1, addInvoiceTasks: 1 })
  /** 메일 쓰기 체험이 다른 자료(드라이브 · 회사 자료 · 메일)를 읽을 때 */
  let whole: Api
  const mailDemo = lazyApi<MailSendApi>(() => import('./mailDemo').then(m => m.createMailDemo({
    me: requireMe, known: () => [...store.contacts, ...store.clients].flatMap(c => (c.email ? [c.email] : [])), projectIds: () => store.projects.filter(p => p.name.includes('오브제')).map(p => p.id),
    drive: id => whole.listDriveIndex(id), docs: async id => demoDocuments(id), company: () => whole.listCompanyDocs(), mails: () => whole.listProjectMails('', null),
    admin: isAdmin, nameOf: id => nameOf(id),
    // 서버 mail_send_done 과 같은 뒷정리: 메일 목록 · 주고받은 자료 · 초안 → 제출
    sent: (mail, files) => {
      demoSentMails.unshift(mail)
      if (files.length) {
        const pid = mail.project_ids[0] ?? null
        ;(store.exchange_files ??= []).push(...files.map(f => ({ id: uid(), client_id: store.projects.find(p => p.id === pid)?.client_id ?? mail.client_id, contact_id: store.contacts.find(c => c.email?.trim().toLowerCase() === mail.to_addr)?.id ?? null, project_id: pid, direction: '보냄' as const, name: f.name, url: `https://drive.google.com/file/d/${f.id}/view`, storage_path: null, size: f.size, mime: f.mime, note: null, file_date: todayKey(), source: '메일' as const, work_log_id: null, created_by: requireMe(), created_at: now() })))
        for (const d of pid ? demoDocuments(pid) : []) if (d.status === '초안' && files.some(f => f.id === d.drive_id)) demoVerEdit[d.id] = { ...demoVerEdit[d.id], status: '제출' }
      }
      persist()
      emit('exchange_files')
    },
  })), MAIL_NAMES)
  const waitDemo = lazyApi<WaitingApi>(() => import('./waitingDemo').then(m => m.createWaitingDemo({
    me: requireMe, admin: isAdmin, nameOf: id => nameOf(id), projects: () => store.projects, leave: () => store.leave_records ?? [], plans: () => store.work_plans ?? [], payments: () => store.payments, tasks: () => store.tasks,
    bid: id => whole.getProjectBid(id), mails: () => demoSentMails, outbox: () => whole.listMailOutbox('mine'),
  })), WAIT_NAMES)
  const followDemo = lazyApi<FollowApi>(() => import('./followDemo').then(m => m.createFollowDemo({
    me: requireMe, projects: () => store.projects, saveProject: p => whole.saveProject(p as Parameters<Api['saveProject']>[0]), drive: id => whole.listDriveIndex(id), docs: id => demoDocuments(id), pins: () => store.drawing_pins ?? [],
    rooms: async id => (await whole.listCollab(id)).rooms, mails: () => demoSentMails,
  })), FOLLOW_NAMES)
  const docConfirms = lazyApi<Pick<Api, 'listDocConfirms' | 'requestDocConfirm' | 'lookDocConfirm' | 'decideDocConfirm'>>(() => import('./docConfirmDemo').then(m => m.createDocConfirmDemo({
    approvals: () => store.approvals, tasks: () => store.tasks, projects: () => store.projects, route: () => store.approval_routes.find(r => r.kind === '제출 자료')?.approver_id ?? null,
    me: requireMe, admin: isAdmin, admins: adminsExcept, nameOf: id => nameOf(id), notify, log: logActivity,
    docs: async id => demoDocuments(id), setDoc: (id, p) => { demoVerEdit[id] = { ...demoVerEdit[id], ...p } },
    save: (...tables) => { persist(); for (const t of tables) emit(t) },
  })), { listDocConfirms: 1, requestDocConfirm: 1, lookDocConfirm: 1, decideDocConfirm: 1 })
  const reviews = createDemoContentReviewApi(() => ({ id: requireMe(), role: meProfile()?.role ?? 'member' }), () => store.profiles)
  return (whole = {
    ...createDemoSalesApi(meProfile),
    ...createDemoSalesStrategyApi(),
    ...createDemoDesignApi(),
    ...createDemoIlwiApi(),
    ...createDemoGovApi(),
    ...createDemoAcctApi(),
    ...lazyApi<CollabApi>(() => collabDemo().then(d => d.collab), COLLAB_NAMES),
    ...reviews,
    ...createDemoContentPerfApi(),
    ...createDemoAdPlanApi(),
    ...createDemoAbTestApi(),
    ...createDemoContentPlansApi(),
    ...createDemoPlanApi(isAdmin),
    ...lazyApi<AdPhotosApi>(() => import('./studio/adPhotosApi').then(m => m.createDemoAdPhotosApi()), { adPhotos: 1, setAdPhotoActive: 1 }),
    ...lazyApi<AdBatchApi>(() => import('./studio/adBatchApi').then(m => m.createDemoAdBatchApi()), { adBatchDesk: 1, adBatches: 1, makeAdBatch: 1, decideAdBatch: 1, switchAdBatch: 1 }),
    ...createDemoTrafficApi(),
    ...createDemoSearchIndexApi(),
    ...createDemoSeoDeskApi(),
    ...createDemoConnectApi(),
    ...createDemoAiTeamApi(),
    ...lazyApi<CommentApi>(() => import('./commentApi').then(m => m.createDemoCommentApi()), { commentDesk: 1, listComments: 1, switchCommentReply: 1, checkComments: 1, sendComment: 1, skipComment: 1, caredComment: 1, hideComment: 1, connectYoutubeComments: 1 }),
    ...lazyApi<BacklinkApi>(() => import('./studio/backlinkDemo').then(m => m.createDemoBacklinkApi()), { backlinkState: 1, listBacklinks: 1, listBacklinkOutlets: 1, listBacklinkRules: 1, switchBacklinks: 1, writeBacklink: 1, reviseBacklink: 1, saveBacklink: 1, approveBacklink: 1, postBacklink: 1, lookBacklink: 1, dropBacklink: 1, setBacklinkOutlet: 1, addBacklinkRule: 1, setBacklinkRule: 1 }),
    ...createDemoReelPublishApi(async () => 'demo-reel', (id, url) => reviews.postedReview(id, url)),
    ...studio,
    ...lazyApi<DraftApi>(() => import('./studio/draftDemo').then(m => m.createDemoDraftApi()), { listDrafts: 1, draft: 1, draftOfReview: 1, linkDraftHome: 1, saveDraft: 1, setDraft: 1, askTrend: 1 }),
    ...lazyApi<OutreachApi>(() => import('./studio/outreachDemo').then(m => m.createDemoOutreachApi()), { outreachDesk: 1, listOutreach: 1, switchOutreach: 1, findPopups: 1, approveOutreach: 1, setOutreach: 1, permitMails: 1, sendPermitMail: 1 }),
    ...lazyApi<AutoWeekApi>(() => import('./studio/autoWeekDemo').then(m => m.createAutoWeekDemo(() => studio)), { autoDesk: 1, autoSlots: 1, autoRoundups: 1, autoPopups: 1, setPermit: 1, switchAuto: 1, makeAuto: 1, rewriteHowto: 1, approveAuto: 1, setAuto: 1, readyAuto: 1, saveMeal: 1 }),
    ...createDemoTrashApi(),
    ...createDemoTemplateApi(() => requireMe()),
    ...createDemoLetterApi((id, v) => reviews.decideReview(id, v, true, '')),
    ...createDemoTrendApi(),
    ...lazyApi<HomePostApi>(() => import('./studio/homePostApi').then(m => m.createDemoHomePostApi()), HOME_NAMES),
    ...stories,
    ...docConfirms,
    ...bidDemo,
    ...mailDemo,
    ...waitDemo,
    ...followDemo,
    newsroom: () => (news ??= import('./studio/newsDemo').then(m => m.demoNews(stories, requireMe))),
    ...lazyApi<PopupApi>(() => import('./studio/popupDemo').then(m => m.createDemoPopupApi()), POPUP_NAMES),
    ...lazyApi<PopupItemApi>(() => import('./studio/popupItemDemo').then(m => m.createDemoPopupItemApi()), POPUP_ITEM_NAMES),
    ...createDemoInterviewArticleApi(id => { demoInterviews = demoInterviews.map(r => (r.id === id && r.stage === '자료 수령' ? { ...r, stage: '제작' } : r)) }),
    ...createDemoBoardApi(),
    ...(import.meta.env?.DEV && import.meta.env?.VITE_BOARD_HARNESS === '1' ? {} : lazyApi<DemoBoards>(() => collabDemo().then(d => d.boards), DEMO_BOARD_NAMES)),
    ...createDemoFigmaApi(),
    ...createDemoNaverMailApi(),
    ...createDemoPersonalAccountsApi(),
    ...createDemoBoardAiApi(),
    ...createDemoAdminConsoleApi(),
    ...createDemoCompanyApi(),
    ...createDemoPlansApi(),
    ...createDemoAdAutopilotApi(),
    ...createDemoVideoEditsApi(),
    ...createDemoApiAgentsApi(),
    ...createDemoCompetitorApi(),
    ...createDemoSalesReportApi(),
    ...createDemoGrowthApi(meProfile, createDemoSalesApi(meProfile)),
    ...createDemoMarketingApi(meProfile),
    mode: 'demo',
    invalidateReadRequests() { /* no network requests in demo mode */ },
    async getNavigationCounts() {
      const self = requireMe()
      runReminders()
      return {
        myOpenTasks: store.tasks.filter(t => t.assignee_id === self && t.status !== '완료').length,
        pendingToDecide: store.approvals.filter(a => a.status === '대기' && withCanDecide(a).can_decide && (a.requested_by !== self || isAdmin())).length,
        saved: (store.saved_items ?? []).filter(s => s.user_id === self && !s.done_at).length,
      }
    },

    async getSessionUserId() {
      return me
    },
    onAuthChange(cb) {
      authListeners.add(cb)
      return () => authListeners.delete(cb)
    },
    async signIn(email) {
      const p = store.profiles.find(x => x.email?.toLowerCase() === email.trim().toLowerCase() && !x.is_agent) ?? store.profiles.find(x => x.role === 'admin')
      if (!p) throw new ApiError('계정을 찾을 수 없습니다.')
      me = p.id
      try {
        localStorage.setItem(SESSION_KEY, me)
      } catch {
        /* noop */
      }
      authListeners.forEach(cb => cb(me))
    },
    async hrDesk() { return (await import('./hrDesk')).createDemoHrDeskApi(requireMe, id => store.profiles.find(p => p.id === id)?.name ?? '') },
    async intern<T>(fn: Parameters<Api['intern']>[0], args: Record<string, unknown> = {}) {
      const { internDemo } = await import('./internDemo')
      const r = internDemo({
        me: requireMe(), intern: U.intern, boss: U.haneul, admin: isAdmin(), profiles: store.profiles, projects: store.projects, tasks: store.tasks,
        addTask: t => { store.tasks.push({ ...store.tasks[0], id: uid(), memo: null, phase: null, start_date: null, origin: null, origin_ref: null, completed_at: null, status: '할 일', assignee_id: me, created_by: me, created_at: now(), updated_at: now(), ...t }) },
        setTask: (id, status) => { const t = store.tasks.find(x => x.id === id && (x.assignee_id === me || x.created_by === me)); if (!t) throw new ApiError('내 할 일만 바꿀 수 있습니다.'); t.status = status },
      }, fn, args)
      if (fn !== 'desk' && fn !== 'list') persist()
      return clone(r ?? null) as T
    },
    async prefs(put) {
      const k = `wkly-demo-prefs:${requireMe()}`, all = { ...JSON.parse(localStorage.getItem(k) ?? '{}'), ...put } as Record<string, string>
      if (put) localStorage.setItem(k, JSON.stringify(all))
      return all
    },
    async signOut() {
      me = null
      try {
        localStorage.removeItem(SESSION_KEY)
      } catch {
        /* noop */
      }
      authListeners.forEach(cb => cb(null))
    },
    async changePassword() {
      /* 데모에서는 저장하지 않음 */
    },
    async isActiveMember() {
      return store.profiles.some(p => p.id === me && p.active)
    },

    async listProfiles() {
      return clone(store.profiles)
    },
    async updateProfile(id, patch) {
      const self = requireMe()
      if (id !== self && !isAdmin()) throw new ApiError('권한이 없습니다.')
      if ((patch.role !== undefined || patch.active !== undefined || patch.is_agent !== undefined) && !isAdmin()) throw new ApiError('권한(role)과 활성 상태(active)는 관리자만 변경할 수 있습니다.')
      const p = store.profiles.find(x => x.id === id)
      if (!p) throw new ApiError('팀원을 찾을 수 없습니다.')
      const next = { ...p, ...patch }
      if (p.role === 'admin' && p.active && !(next.role === 'admin' && next.active) && !store.profiles.some(x => x.id !== id && x.role === 'admin' && x.active)) {
        throw new ApiError('활성 관리자가 최소 1명 있어야 합니다. 다른 관리자를 먼저 지정하세요.')
      }
      if (patch.today_status !== undefined || patch.status_message !== undefined) next.status_updated_at = now()
      Object.assign(p, next)
      persist()
      emit('profiles')
    },

    async listClients() {
      return clone([...store.clients].sort((a, b) => a.name.localeCompare(b.name, 'ko')))
    },
    async searchProspectingClients(query) {
      requireMe()
      if (!meProfile()?.active) throw new ApiError('활성 팀원만 거래처·담당자를 조회할 수 있습니다.')
      return searchDemoProspectingClients(store.clients, store.contacts, query)
    },
    async saveClient(c) {
      return upsert<'clients', Client>('clients', c, () => ({ ...base(), name: '', category: '클라이언트', business_no: null, phone: null, email: null, address: null, website: null, memo: null }) as Client)
    },
    async deleteClient(id) {
      del('clients', id, isAdmin)
      store.contacts = store.contacts.filter(x => x.client_id !== id)
      for (const p of store.payments) if (p.client_id === id) p.client_id = null
      persist()
    },
    async listContacts(clientId) {
      return clone(store.contacts.filter(x => !clientId || x.client_id === clientId).sort((a, b) => Number(b.is_primary) - Number(a.is_primary)))
    },
    async saveContact(c) {
      return upsert<'contacts', Contact>('contacts', c, () => ({ created_at: now(), client_id: '', name: '', title: null, phone: null, email: null, memo: null, is_primary: false }) as unknown as Contact)
    },
    async deleteContact(id) {
      del('contacts', id)
    },

    async listProjects() {
      return clone([...store.projects].sort((a, b) => (b.start_date ?? '').localeCompare(a.start_date ?? '')))
    },
    // 체험 모드에는 사진을 두지 않음 (대표 지시 '목업은 올리지 마') → 카드는 구분 색 바탕
    async projectCovers() {
      return {}
    },
    async saveProject(p) {
      // 연번 (20270102070000): PJ + 시작 연월 + '-' + 두 회사가 이어 쓰는 번호, 회사를 바꿔도 그대로
      const prev = p.id ? store.projects.find(x => x.id === p.id) : undefined
      const div = p.division ?? prev?.division ?? 'AR'
      if (!p.code && !prev?.code) {
        const d = p.start_date ?? prev?.start_date ?? todayKey()
        const ym = d.slice(2, 4) + d.slice(5, 7), same = new RegExp(`^(${div === 'RS' ? 'RS' : 'PJ|AR|TW'})${ym}-(\\d+)$`)
        const n = Math.max(0, ...store.projects.map(x => Number(same.exec(x.code ?? '')?.[2] ?? 0))) + 1
        p = { ...p, division: div, code: `${div === 'RS' ? 'RS' : 'PJ'}${ym}-${String(n).padStart(2, '0')}` }
      }
      if (p.start_date && p.end_date && p.end_date < p.start_date) throw new ApiError('종료일이 시작일보다 빠릅니다.')
      return upsert<'projects', Project>('projects', p, () => ({ ...base(), name: '', client_id: null, category: '팝업', status: '문의', owner_id: null, start_date: null, end_date: null, location: null, description: null }) as Project)
    },
    async deleteProject(id) {
      del('projects', id, isAdmin)
      store.tasks = store.tasks.filter(x => x.project_id !== id)
      store.finances = store.finances.filter(x => x.project_id !== id)
      store.budget_lines = store.budget_lines.filter(x => x.project_id !== id)
      for (const p of store.payments) if (p.project_id === id) p.project_id = null
      persist()
    },
    async listTasks(f = {}) {
      runReminders()
      return clone(
        store.tasks
          .filter(x => (!f.projectId || x.project_id === f.projectId) && (!f.from || (x.due_date ?? '') >= f.from) && (!f.to || (x.due_date && x.due_date <= f.to)))
          .sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')),
      )
    },
    async saveTask(t) {
      const self = requireMe()
      const prev = t.id ? store.tasks.find(x => x.id === t.id) : undefined
      const status = t.status ?? prev?.status ?? '할 일'
      const completed_at = status === '완료' ? (prev?.status === '완료' ? prev.completed_at : now()) : null
      const patch: Partial<Task> = { ...t, completed_at }
      const start = t.start_date !== undefined ? t.start_date : prev?.start_date
      const due = t.due_date !== undefined ? t.due_date : prev?.due_date
      if (start && due && start > due) throw new ApiError('시작일이 마감일보다 늦습니다.')
      if (t.remind_at !== undefined && t.remind_at !== prev?.remind_at) patch.reminded_at = null
      const saved = upsert<'tasks', Task>('tasks', patch, () => ({ ...base(), project_id: null, title: '', assignee_id: null, due_date: null, status: '할 일', memo: null, completed_at: null, remind_at: null, reminded_at: null, source_research_id: null, start_date: null, phase: null }) as Task)
      if (saved.assignee_id && saved.assignee_id !== self && saved.assignee_id !== prev?.assignee_id) {
        notify(saved.assignee_id, '할 일', `새 할 일 배정 · ${saved.title}`, `${nameOf(self)}님이 배정했어요`, '/projects?view=mine')
        persist()
      }
      // 서버 tasks_work_log 와 같게: 진행 중 · 완료로 바꾸면 그날 업무 일지에 한 줄, 다시 '할 일'이면 그날 자동 기록만 지움 (20261117150000)
      const owner = saved.assignee_id ?? saved.created_by
      if (owner && saved.title.trim() && !store.profiles.some(p => p.id === owner && p.is_agent) && (!prev || prev.status !== saved.status)) {
        const day = todayKey()
        const mineToday = (l: WorkLog) => l.task_id === saved.id && l.user_id === owner && l.log_date === day
        const auto = (l: WorkLog) => isTaskLogText(l.content, saved.title) || (!!prev && isTaskLogText(l.content, prev.title))
        if (saved.status === '할 일') {
          const before = store.work_logs.length
          store.work_logs = store.work_logs.filter(l => !(mineToday(l) && auto(l)))
          if (store.work_logs.length !== before) { persist(); emit('work_logs') }
        } else {
          const text = taskLogText(saved.title, saved.status)
          const memo = saved.memo?.trim().slice(0, 1000) || null
          const cur = store.work_logs.find(mineToday)
          const written = cur ? undefined : saved.title.trim().length >= 4 ? [...store.work_logs].reverse().find(l => l.user_id === owner && l.log_date === day && !l.task_id && l.content.toLowerCase().includes(saved.title.trim().toLowerCase())) : undefined
          if (cur) { if (auto(cur)) cur.content = text; cur.project_id = cur.project_id ?? saved.project_id; cur.memo = cur.memo ?? memo; cur.updated_at = now() }
          else if (written) { written.task_id = saved.id; written.project_id = written.project_id ?? saved.project_id }
          else store.work_logs.push({ id: uid(), user_id: owner, log_date: day, kind: '업무', content: text, email_counterpart: null, email_subject: null, client_id: null, project_id: saved.project_id, minutes: null, memo, task_id: saved.id, created_at: now(), updated_at: now() })
          persist()
          emit('work_logs')
        }
      }
      // 서버 tasks_card 와 같게: 프로젝트 할 일은 그 프로젝트 방에 카드로
      const projRoom = !prev && saved.project_id ? store.chat_rooms.find(r => r.project_id === saved.project_id && !r.members && !r.is_archived) : undefined
      if (projRoom) {
        const msg: ChatMessage = { id: ++store.seq + 1000, room_id: projRoom.id, user_id: self, content: `할 일을 만들었어요${saved.assignee_id ? ` · 담당 ${nameOf(saved.assignee_id)}` : ''}`, created_at: now(), edited_at: null, attachment: { card: { kind: 'task', id: saved.id, title: saved.title }, name: saved.title, path: '', size: 0, type: 'card' } }
        store.chat_messages.push(msg)
        persist()
        emit('chat_messages', { type: 'INSERT', message: msg } satisfies MessageEvent)
      }
      return saved
    },
    async deleteTask(id) {
      del('tasks', id)
    },
    async taskToPersonal(id) {
      const self = requireMe()
      const t = store.tasks.find(x => x.id === id)
      if (!t) throw new ApiError('할 일을 찾지 못했습니다.')
      if (t.assignee_id !== self) throw new ApiError('내가 담당인 할 일만 개인 일정으로 바꿀 수 있습니다.')
      const from = t.start_date ?? t.due_date ?? todayKey()
      const to = t.due_date && t.due_date > from ? t.due_date : from
      await this.savePersonalEvent({ title: t.title, start_date: from, end_date: to, start_time: null, memo: t.memo ?? null, done: t.status === '완료' })
      store.work_logs = store.work_logs.filter(l => !(l.task_id === id && l.user_id === self && isTaskLogText(l.content, t.title)))
      del('tasks', id)
      emit('work_logs')
    },

    async listProjectContacts(f) {
      requireMe()
      return clone((store.project_contacts ?? []).filter(x => (!f.projectId || x.project_id === f.projectId) && (!f.contactId || x.contact_id === f.contactId)))
    },
    async linkProjectContact(projectId, contactId, role) {
      requireMe()
      const list = (store.project_contacts ??= [])
      const row = list.find(x => x.project_id === projectId && x.contact_id === contactId)
      if (row) row.role = role?.trim() || null
      else list.push({ project_id: projectId, contact_id: contactId, role: role?.trim() || null, created_at: now() })
      persist()
      emit('projects')
    },
    // 체험 모드: 지어낸 메일 상대 — 있는 연락처 · 새 사람(거래처 있음 / 짐작 / 없음)이 한 번씩 보이게
    async listContactSuggestions(projectId) {
      requireMe()
      const links = store.project_contacts ?? []
      const seed: [number, string, string | null, number, number, number][] = [
        [0, 'minji@objetlab.example', '정민지', 6, 3, -1], [0, 'studio@objetlab.example', '[시험] 배수아', 2, 1, -4],
        [2, 'pr@loopnco.example', '[시험] 오지훈', 3, 2, -3], [8, 'space@newplace.example', '[시험] 이서원', 1, 4, -6], [8, 'seojun@loopnco.example', '한서준', 0, 2, -9],
      ]
      return seed.flatMap(([i, email, name, received, sent, day]): ContactSuggestion[] => {
        const p = store.projects[i]
        if (!p || (projectId ? p.id !== projectId : links.some(l => l.project_id === p.id)) || demoContactSkips.has(`${p.id} ${email}`)) return []
        const c = store.contacts.find(x => x.email === email)
        if (c && links.some(l => l.project_id === p.id && l.contact_id === c.id)) return []
        const client = store.clients.find(k => (c ? k.id === c.client_id : k.email?.split('@')[1] === email.split('@')[1]))
        return [{ project_id: p.id, email, name, n: received + sent, received, sent, last_at: at(day, '14:20'), contact_id: c?.id ?? null, contact_name: c?.name ?? null, client_id: client?.id ?? null, client_name: client?.name ?? null }]
      })
    },
    async skipContactSuggestion(projectId, email, on) {
      requireMe()
      demoContactSkips[on ? 'add' : 'delete'](`${projectId} ${email}`)
    },
    async listProjectMembers(projectId) {
      requireMe()
      return clone((store.project_members ?? []).filter(x => x.project_id === projectId))
    },
    async addProjectMember(projectId, profileId, role) {
      requireMe()
      const list = (store.project_members ??= [])
      const row = list.find(x => x.project_id === projectId && x.profile_id === profileId)
      if (row) row.role = role?.trim() || null
      else list.push({ project_id: projectId, profile_id: profileId, role: role?.trim() || null, created_at: now() })
      persist()
      emit('projects')
    },
    async removeProjectMember(projectId, profileId) {
      requireMe()
      store.project_members = (store.project_members ?? []).filter(x => !(x.project_id === projectId && x.profile_id === profileId))
      persist()
      emit('projects')
    },
    async unlinkProjectContact(projectId, contactId) {
      requireMe()
      store.project_contacts = (store.project_contacts ?? []).filter(x => !(x.project_id === projectId && x.contact_id === contactId))
      persist()
      emit('projects')
    },
    async listExchangeFiles(f) {
      requireMe()
      if (!f.clientId && !f.contactId && !f.projectId) return []
      return clone((store.exchange_files ?? []).filter(x => (f.clientId && x.client_id === f.clientId) || (f.contactId && x.contact_id === f.contactId) || (f.projectId && x.project_id === f.projectId)).sort((a, b) => b.file_date.localeCompare(a.file_date)))
    },
    async addExchangeFile(f) {
      const self = requireMe()
      if (!f.file && !f.url?.trim()) throw new ApiError('파일을 고르거나 링크를 넣어 주세요.')
      const url = f.file ? URL.createObjectURL(f.file) : f.url!.trim()
      ;(store.exchange_files ??= []).push({ id: uid(), client_id: f.client_id, contact_id: f.contact_id ?? null, project_id: f.project_id ?? null, direction: f.direction, name: f.name?.trim() || f.file?.name || url, url, storage_path: null, size: f.file?.size ?? null, mime: f.file?.type ?? null, note: f.note?.trim() || null, file_date: f.file_date || todayKey(), source: '직접', work_log_id: null, created_by: self, created_at: now() })
      persist()
      emit('clients')
    },
    async updateExchangeFile(id, patch) {
      const self = requireMe()
      const row = (store.exchange_files ?? []).find(x => x.id === id)
      if (!row || (row.created_by !== self && !isAdmin())) throw new ApiError('고칠 수 없습니다 (올린 사람 · 관리자만).')
      Object.assign(row, patch)
      persist()
      emit('clients')
    },
    async listProjectDriveFiles(projectId) {
      requireMe()
      return clone((store.project_drive_files ?? []).filter(f => f.project_id === projectId).sort((a, b) => b.created_at.localeCompare(a.created_at)))
    },
    async addProjectDriveFiles(projectId, files) {
      const self = requireMe()
      const list = (store.project_drive_files ??= [])
      for (const f of files) {
        if (!/^https:\/\/(drive|docs)\.google\.com\//.test(f.url)) throw new ApiError('구글 드라이브 주소가 아닙니다.')
        if (list.some(x => x.project_id === projectId && x.drive_id === f.drive_id)) continue
        list.push({ ...f, id: uid(), project_id: projectId, note: null, added_by: self, created_at: now() })
      }
      persist()
      emit('projects')
    },
    async renameProjectDriveFile(id, patch) {
      const self = requireMe()
      const row = (store.project_drive_files ?? []).find(x => x.id === id)
      if (!row || (row.added_by !== self && !isAdmin())) throw new ApiError('고칠 수 없습니다 (첨부한 사람 · 관리자만).')
      Object.assign(row, patch)
      persist()
      emit('projects')
    },
    async removeProjectDriveFile(id) {
      const self = requireMe()
      const row = (store.project_drive_files ?? []).find(x => x.id === id)
      if (!row || (row.added_by !== self && !isAdmin())) throw new ApiError('뺄 수 없습니다 (첨부한 사람 · 관리자만).')
      store.project_drive_files = (store.project_drive_files ?? []).filter(x => x.id !== id)
      persist()
      emit('projects')
    },
    async deleteExchangeFile(id) {
      const self = requireMe()
      const row = (store.exchange_files ?? []).find(x => x.id === id)
      if (!row || (row.created_by !== self && !isAdmin())) throw new ApiError('지울 수 없습니다 (올린 사람 · 관리자만).')
      store.exchange_files = (store.exchange_files ?? []).filter(x => x.id !== id)
      persist()
      emit('clients')
    },
    async exchangeFileUrl(f) {
      return f.url ?? ''
    },
    async listWorkLogs(f) {
      let rows = store.work_logs.filter(x => (!f.date || x.log_date === f.date) && (!f.from || x.log_date >= f.from) && (!f.to || x.log_date <= f.to) && (!f.q?.trim() || x.content.toLowerCase().includes(f.q.trim().toLowerCase())) && (!f.userId || x.user_id === f.userId) && (!f.clientId || x.client_id === f.clientId) && (!f.projectId || x.project_id === f.projectId) && (!f.contactId || matchContact(x, f.contactId)))
      rows = rows.sort((a, b) => (f.date ? a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at)))
      if (f.limit) rows = rows.slice(0, f.limit)
      return clone(rows)
    },
    async saveWorkLog(l) {
      const self = requireMe()
      if (l.id) {
        const prev = store.work_logs.find(x => x.id === l.id)
        if (!prev || (prev.user_id !== self && !isAdmin())) throw new ApiError('권한이 없습니다.')
      }
      return upsert<'work_logs', WorkLog>('work_logs', l, () => ({ user_id: self, log_date: todayKey(), kind: '업무', content: '', email_counterpart: null, email_subject: null, client_id: null, project_id: null, minutes: null, created_at: now(), updated_at: now() }) as WorkLog)
    },
    async deleteWorkLog(id) {
      const self = requireMe()
      del('work_logs', id, () => isAdmin() || store.work_logs.some(x => x.id === id && x.user_id === self))
    },
    async countWorkLogs(today) {
      return { today: store.work_logs.filter(x => x.log_date === today).length, total: store.work_logs.length + 3468 }
    },

    async listRooms() {
      const self = requireMe()
      const rows: ChatRoomSummary[] = store.chat_rooms
        .filter(r => !r.is_archived && (!r.members || r.members.includes(self)))
        .map(r => {
          const msgs = store.chat_messages.filter(m => m.room_id === r.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
          const last = msgs[msgs.length - 1]
          const read = store.chat_reads.find(x => x.room_id === r.id && x.user_id === self)?.last_read_at ?? ''
          const unreadMsgs = msgs.filter(m => m.user_id !== self && m.created_at > read)
          const myName = store.profiles.find(p => p.id === self)?.name ?? ''
          const proj = r.project_id ? store.projects.find(p => p.id === r.project_id) : undefined
          const level: RoomLevel =
            store.chat_prefs?.find(x => x.room_id === r.id && x.user_id === self)?.level ?? (r.members ? 'all' : !proj ? 'mention' : proj.owner_id === self ? 'all' : 'mention')
          return {
            ...r,
            last_content: last?.content ?? null,
            last_at: last?.created_at ?? null,
            last_user_id: last?.user_id ?? null,
            unread: unreadMsgs.length,
            mentions: myName ? unreadMsgs.filter(m => m.content.includes(`@${myName}`)).length : 0,
            level,
            project_status: proj?.status ?? null,
          }
        })
      return clone(rows.sort((a, b) => (b.last_at ?? b.created_at).localeCompare(a.last_at ?? a.created_at)))
    },
    async listSaved() {
      const self = requireMe()
      return clone((store.saved_items ?? []).filter(x => x.user_id === self && !x.done_at).sort((a, b) => b.created_at.localeCompare(a.created_at)))
    },
    async saveForLater(item) {
      const row: SavedItem = { id: ++store.seq + 5000, user_id: requireMe(), message_id: item.message_id, room_id: item.room_id, preview: item.preview.slice(0, 300) || '메시지', remind_at: item.remind_at, reminded_at: null, done_at: null, created_at: now() }
      store.saved_items = [...(store.saved_items ?? []), row]
      persist()
      emit('saved_items')
      return clone(row)
    },
    async tagChatProject() {
      // 체험 모드: 붙이기는 저장하지 않음
    },
    async chatMessageProjects() {
      return {}
    },
    async finishSaved(id) {
      const row = store.saved_items?.find(x => x.id === id && x.user_id === requireMe())
      if (row) row.done_at = now()
      persist()
      emit('saved_items')
    },
    async setRoomLevel(roomId, level) {
      const self = requireMe()
      store.chat_prefs = [...(store.chat_prefs ?? []).filter(x => !(x.room_id === roomId && x.user_id === self)), { user_id: self, room_id: roomId, level }]
      persist()
      emit('chat_rooms')
    },
    async sendCard(roomId, content, card) {
      const msg: ChatMessage = { id: ++store.seq + 1000, room_id: roomId, user_id: requireMe(), content, created_at: now(), edited_at: null, attachment: { card, name: card.title, path: '', size: 0, type: 'card' } }
      store.chat_messages.push(msg)
      persist()
      emit('chat_messages', { type: 'INSERT', message: msg } satisfies MessageEvent)
      return clone(msg)
    },
    async createRoom(r) {
      if (store.chat_rooms.some(x => x.name === r.name)) throw new ApiError('이미 같은 이름이 있습니다.')
      const room: ChatRoom = { id: uid(), name: r.name, description: r.description ?? null, project_id: r.project_id ?? null, is_archived: false, created_by: me, created_at: now() }
      store.chat_rooms.push(room)
      persist()
      emit('chat_rooms')
      return clone(room)
    },
    async deleteRoom(id) {
      const self = requireMe()
      const room = store.chat_rooms.find(r => r.id === id)
      if (!room) throw new ApiError('채팅방을 찾을 수 없습니다.')
      if (room.created_by !== self && !isAdmin() && !room.members?.includes(self)) throw new ApiError('채팅방을 만든 사람이나 관리자만 지울 수 있습니다.')
      store.chat_rooms = store.chat_rooms.filter(r => r.id !== id)
      store.chat_messages = store.chat_messages.filter(m => m.room_id !== id)
      store.chat_reads = store.chat_reads.filter(r => r.room_id !== id)
      persist()
      emit('chat_rooms')
    },
    async setRoomMembers(roomId, members) {
      requireMe()
      const r = store.chat_rooms.find(x => x.id === roomId)
      if (!r || !r.members) throw new Error('팀원 모두가 보는 방은 참여자를 따로 정하지 않습니다.')
      if (r.name.startsWith('dm:')) throw new Error('1:1 대화는 참여자를 바꿀 수 없습니다.')
      const v = [...new Set(members)]
      if (v.length < 2) throw new Error('대화방에는 2명 이상 있어야 합니다.')
      r.members = v
      persist()
      emit('chat_rooms')
      return v
    },
    async createGroupRoom(members) {
      const self = requireMe()
      const all = [...new Set([self, ...members])]
      const room: ChatRoom = { id: uid(), name: `group:${all.slice().sort().join(':')}`, description: null, project_id: null, is_archived: false, created_by: self, created_at: now(), members: all }
      store.chat_rooms.push(room)
      persist()
      emit('chat_rooms')
      return room
    },
    async openMyAssistant() {
      const self = requireMe()
      const mine = store.profiles.find(p => p.id === self)!
      const name = `${mine.name} 비서`
      const mail = `ai-secretary-${self.slice(0, 6)}@ai.thewklyn.com`
      let agent = store.profiles.find(p => p.is_agent && p.email === mail)
      if (!agent) {
        agent = { id: uid(), email: mail, name, role: 'member', active: true, title: '개인 비서', today_status: '출근', status_message: null, status_updated_at: null, is_agent: true, created_at: now() }
        store.profiles.push(agent)
      }
      const key = [self, agent.id].sort().join(':')
      let room = store.chat_rooms.find(r => r.members && [...r.members].sort().join(':') === key)
      if (!room) {
        room = { id: uid(), name: `dm:${key}`, description: null, project_id: null, is_archived: false, created_by: self, created_at: now(), members: [self, agent.id] }
        store.chat_rooms.push(room)
      }
      persist()
      emit('chat_rooms')
      return { agent_id: agent.id, room_id: room.id }
    },
    async listPcCommands() {
      return []
    },
    async finishPcCommand() {
      return false
    },
    async assistantNotes() { return [] },
    async addAssistantNote() { throw new ApiError('업무 노트는 운영 계정에서만 씁니다.') },
    async removeAssistantNote() {},
    async assistantPermissions() {
      return demoPowers
    },
    async decideAssistantPermission(capability, allow) {
      demoPowers = [...demoPowers.filter(p => p.capability !== capability), { capability, status: allow ? '허용' : '거절', reason: '' }]
    },
    async assistantSettings(patch) {
      const { agent_id } = await this.openMyAssistant()
      const agent = store.profiles.find(p => p.id === agent_id)!
      if (patch?.name !== undefined) {
        const n = patch.name.replace(/\s+/g, ' ').trim()
        if (!n || n.length > 20) throw new ApiError('이름은 1~20자로 적어 주세요.')
        if (store.profiles.some(p => p.id !== agent_id && p.name.toLowerCase() === n.toLowerCase())) throw new ApiError('이미 쓰는 이름입니다. 다른 이름을 골라 주세요.')
        agent.name = n
      }
      if (patch?.instructions !== undefined) demoAssistantNotes.set(agent_id, patch.instructions.trim())
      persist()
      emit('profiles')
      return { agent_id, name: agent.name, instructions: demoAssistantNotes.get(agent_id) ?? '' }
    },
    async openDm(otherId) {
      const self = requireMe()
      if (otherId === self) throw new ApiError('대화 상대를 골라 주세요.')
      const key = [self, otherId].sort().join(':')
      const found = store.chat_rooms.find(r => r.members && [...r.members].sort().join(':') === key)
      if (found) return found.id
      const room: ChatRoom = { id: uid(), name: `dm:${key}`, description: null, project_id: null, is_archived: false, created_by: self, created_at: now(), members: [self, otherId] }
      store.chat_rooms.push(room)
      persist()
      emit('chat_rooms')
      return room.id
    },
    async listMessages(roomId, limit = 150) {
      return clone(store.chat_messages.filter(m => m.room_id === roomId).sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(-limit))
    },
    async sendMessage(roomId, content, parentId) {
      const parent = parentId ? store.chat_messages.find(m => m.id === parentId && m.room_id === roomId) : undefined
      if (parentId && !parent) throw new ApiError('원래 메시지를 찾을 수 없습니다.')
      const root = parent?.parent_id ?? parent?.id ?? null
      const msg: ChatMessage = { id: ++store.seq + 1000, room_id: roomId, user_id: requireMe(), content, created_at: now(), edited_at: null, parent_id: root }
      store.chat_messages.push(msg)
      const room = store.chat_rooms.find(r => r.id === roomId)
      for (const p of store.profiles) if (p.id !== msg.user_id && content.includes(`@${p.name}`) && (!room?.members || room.members.includes(p.id))) notify(p.id, '멘션', `${nameOf(msg.user_id)}님이 언급했어요 · ${room?.members ? '1:1 대화' : room?.name ?? '채팅'}`, content.slice(0, 80), `/chat?room=${roomId}`)
      const rootMsg = root ? store.chat_messages.find(m => m.id === root) : undefined
      if (rootMsg?.user_id && rootMsg.user_id !== msg.user_id) notify(rootMsg.user_id, '멘션', `${nameOf(msg.user_id)}님이 답글을 남겼어요`, content.slice(0, 80), `/chat?room=${roomId}&thread=${root}`)
      persist()
      emit('chat_messages', { type: 'INSERT', message: msg } satisfies MessageEvent)
      // 체험 모드: AI 팀원에게 말을 걸면 안내 답장 (실제 서비스는 Claude 가 바로 처리)
      const agent = store.profiles.find(p => p.is_agent && p.active && (room?.members?.includes(p.id) || content.includes(`@${p.name}`)))
      if (agent && agent.id !== msg.user_id) {
        const rule = demoRule(content.split(/\n\s*질문:\s*/).pop() ?? '')
        window.setTimeout(async () => {
          const reply: ChatMessage = { id: ++store.seq + 1000, room_id: roomId, user_id: agent.id, content: await rule ?? '(체험 모드) 실제 인트라넷에서는 여기서 바로 요청을 처리하고 결과를 알려 드립니다. 예: 할 일 등록 · 일정 정리 · 담당자 알림.', created_at: now(), edited_at: null }
          store.chat_messages.push(reply)
          persist()
          emit('chat_messages', { type: 'INSERT', message: reply } satisfies MessageEvent)
        }, 2500)
      }
      return clone(msg)
    },
    async sendFile(roomId, file, caption) {
      // 체험 모드: 브라우저 저장 공간이 작아 2MB 까지만
      if (file.size > 2 * 1024 * 1024) throw new ApiError('체험 모드에서는 2MB 까지 보낼 수 있습니다. (실제 서비스는 20MB)')
      const url = await new Promise<string>((ok, no) => {
        const r = new FileReader()
        r.onload = () => ok(String(r.result))
        r.onerror = () => no(new ApiError('파일을 읽지 못했습니다.'))
        r.readAsDataURL(file)
      })
      const msg: ChatMessage = {
        id: ++store.seq + 1000, room_id: roomId, user_id: requireMe(), content: caption?.trim() || `📎 ${file.name}`, created_at: now(), edited_at: null,
        attachment: { path: `${roomId}/${uid()}/file`, name: file.name, size: file.size, type: file.type || 'application/octet-stream', url },
      }
      store.chat_messages.push(msg)
      persist()
      emit('chat_messages', { type: 'INSERT', message: msg } satisfies MessageEvent)
      return clone(msg)
    },
    async filePreviewUrl(att) { return att.url ?? null },
    async fileUrl(att) {
      if (!att.url) throw new ApiError('파일을 열 수 없습니다.')
      return att.url
    },
    async reactMessage(id, emoji) {
      const self = requireMe()
      const msg = store.chat_messages.find(m => m.id === id)
      if (!msg) throw new ApiError('메시지를 찾을 수 없습니다.')
      const r = { ...(msg.reactions ?? {}) }
      const list = r[emoji] ?? []
      r[emoji] = list.includes(self) ? list.filter(x => x !== self) : [...list, self]
      if (!r[emoji].length) delete r[emoji]
      msg.reactions = r
      persist()
      emit('chat_messages', { type: 'UPDATE', message: clone(msg) } satisfies MessageEvent)
      return clone(r)
    },
    async editMessage(id, content) {
      const msg = store.chat_messages.find(m => m.id === id)
      if (!msg || msg.user_id !== requireMe()) throw new ApiError('내 메시지만 고칠 수 있습니다.')
      msg.content = content
      msg.edited_at = now()
      persist()
      emit('chat_messages', { type: 'UPDATE', message: clone(msg) } satisfies MessageEvent)
      return clone(msg)
    },
    async deleteMessage(id) {
      const self = requireMe()
      const msg = store.chat_messages.find(m => m.id === id)
      if (!msg || (msg.user_id !== self && !isAdmin())) throw new ApiError('권한이 없습니다.')
      store.chat_messages = store.chat_messages.filter(m => m.id !== id)
      persist()
      emit('chat_messages', { type: 'DELETE', message: msg } satisfies MessageEvent)
    },
    async markRead(roomId) {
      const self = requireMe()
      const r = store.chat_reads.find(x => x.room_id === roomId && x.user_id === self)
      if (r) r.last_read_at = now()
      else store.chat_reads.push({ user_id: self, room_id: roomId, last_read_at: now() })
      persist()
      emit('chat_reads')
    },
    async pushPublicKey() {
      return null
    },
    async pushSubscribe() {
      throw new ApiError('체험 모드에서는 PC 푸시 알림을 쓸 수 없습니다.')
    },
    async pushUnsubscribe() {},
    async calendarFeedUrl() {
      return null
    },
    async listRoomReads(roomId) {
      requireMe()
      return clone(store.chat_reads.filter(r => r.room_id === roomId))
    },
    subscribeMessages(roomId, cb) {
      const h = (e: Event) => {
        const detail = (e as CustomEvent<MessageEvent>).detail
        if (detail && (!roomId || detail.message.room_id === roomId)) cb(detail)
      }
      bus.addEventListener('chat_messages', h)
      return () => bus.removeEventListener('chat_messages', h)
    },

    subscribeAgentDrafts() {
      return () => undefined
    },

    async listApprovals() {
      const self = requireMe()
      const talk = (id: string) => (store.approval_activity ?? []).filter(x => x.approval_id === id && ['댓글', '진행', '결과', 'AI 답변'].includes(x.kind)).length
      return clone(
        store.approvals
          .filter(a => isAdmin() || a.requested_by === self || a.approver_id === self)
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map(a => approvalSummary({ ...withCanDecide(a), activity_count: talk(a.id) })),
      )
    },
    async getApproval(id) {
      const self = requireMe()
      const a = store.approvals.find(a => a.id === id && (isAdmin() || a.requested_by === self || a.approver_id === self))
      return a ? clone(withCanDecide(a)) : null
    },
    async listApprovalActivity(approvalId) {
      const self = requireMe()
      const a = store.approvals.find(x => x.id === approvalId)
      if (!a || !(isAdmin() || a.requested_by === self || a.approver_id === self)) return []
      const list = (store.approval_activity ?? []).filter(x => x.approval_id === approvalId)
      // 예전 체험 데이터: 요청 · 처리 기록을 만들어 보여 줌
      const base: ApprovalActivity[] = list.some(x => x.kind === '요청') ? [] : [{ id: -1, approval_id: a.id, user_id: a.requested_by, kind: '요청', body: null, ref_id: null, created_at: a.created_at }]
      if (a.status !== '대기' && !list.some(x => x.kind === a.status)) base.push({ id: -2, approval_id: a.id, user_id: a.decided_by, kind: a.status, body: a.decision_comment, ref_id: null, created_at: a.decided_at ?? a.updated_at })
      return clone([...base, ...list].sort((x, y) => x.created_at.localeCompare(y.created_at)))
    },
    async addApprovalActivity(approvalId, kind, body) {
      const self = requireMe()
      const a = store.approvals.find(x => x.id === approvalId)
      if (!a || !(isAdmin() || a.requested_by === self || a.approver_id === self)) throw new ApiError('권한이 없습니다.')
      if (!body.trim()) throw new ApiError('내용을 적어 주세요.')
      const row = logActivity(a.id, self, kind, body.trim().slice(0, 4000))
      const label = kind === '댓글' ? '답글' : kind === '진행' ? '진행 상황' : '결과 보고'
      const others = new Set([a.requested_by, a.approver_id, ...(store.approval_activity ?? []).filter(x => x.approval_id === a.id && ACT_TALK.includes(x.kind)).map(x => x.user_id)])
      if (!a.approver_id) for (const p of adminsExcept(self)) others.add(p.id)
      for (const u of others) if (u && u !== self && !store.profiles.find(p => p.id === u)?.is_agent) notify(u, '승인', `${nameOf(self)}님이 ${label}을 남겼어요 · ${a.title.slice(0, 60)}`, row.body?.slice(0, 160) ?? '', `/approvals?view=all&id=${a.id}`)
      // 체험 모드: AI 팀원이 올린 결재에 답글 → 안내 답 (실제 서비스는 AI 가 바로 처리하고 답함)
      const agent = store.profiles.find(p => p.id === a.requested_by && p.is_agent)
      if (agent && kind === '댓글')
        window.setTimeout(() => {
          logActivity(a.id, agent.id, 'AI 답변', '(체험 모드) 실제 인트라넷에서는 답글 내용을 반영해 바로 처리하고, 무엇을 했는지 여기에 답합니다.')
          persist()
          emit('approval_activity')
        }, 2500)
      persist()
      emit('approval_activity')
      return clone(row)
    },
    async removeApprovalActivity(id) {
      const self = requireMe()
      const x = (store.approval_activity ?? []).find(r => r.id === id)
      if (!x || !(isAdmin() || (x.user_id === self && ACT_TALK.slice(0, 3).includes(x.kind)))) throw new ApiError('권한이 없습니다.')
      store.approval_activity = (store.approval_activity ?? []).filter(r => r.id !== id)
      persist()
      emit('approval_activity')
    },
    async createApproval(a) {
      const self = requireMe()
      if (a.kind === '기타') a = { ...a, kind: approvalKindOf(a.title ?? '') }
      let approver = a.approver_id ?? null
      if (!approver) {
        const route = store.approval_routes.find(r => r.kind === a.kind)?.approver_id ?? null
        approver = route && route !== self && store.profiles.some(p => p.id === route && p.active) ? route : null
      }
      const row: Approval = { id: uid(), kind: '기타', title: '', content: null, payload: {}, target_id: null, amount: null, decided_by: null, decided_at: null, decision_comment: null, created_at: now(), updated_at: now(), ...a, approver_id: approver, requested_by: self, status: '대기' } as Approval
      store.approvals.push(row)
      logActivity(row.id, self, '요청', null)
      const kind: NotificationKind = row.kind === '일일 보고' ? '일일 보고' : '승인'
      const title = `${row.kind === '일일 보고' ? '일일 보고 도착' : '승인 요청'} · ${row.title}`
      if (approver) notify(approver, kind, title, nameOf(self), `/approvals?id=${row.id}`)
      else for (const p of adminsExcept(self)) notify(p.id, kind, title, nameOf(self), `/approvals?id=${row.id}`)
      // 서버 approvals_card 와 같게: 프로젝트 결재는 그 프로젝트 방에 카드로
      const projId = row.kind === '프로젝트' ? row.target_id : (row.payload?.project_id as string | undefined)
      const projRoom = projId ? store.chat_rooms.find(r => r.project_id === projId && !r.members && !r.is_archived) : undefined
      if (projRoom) {
        const msg: ChatMessage = { id: ++store.seq + 1000, room_id: projRoom.id, user_id: self, content: `결재를 올렸어요 · ${row.kind}`, created_at: now(), edited_at: null, attachment: { card: { kind: 'approval', id: row.id, title: row.title }, name: row.title, path: '', size: 0, type: 'card' } }
        store.chat_messages.push(msg)
        emit('chat_messages', { type: 'INSERT', message: msg } satisfies MessageEvent)
      }
      persist()
      emit('approvals')
      return clone(withCanDecide(row))
    },
    async decideApproval(id, status, comment) {
      const self = requireMe()
      const a = store.approvals.find(x => x.id === id)
      const revoke = a?.status === '승인' && status === '반려'
      if (a?.kind === '제출 자료') throw new ApiError('파일을 열어 보고 확인해 주세요.')
      if (!a || (a.status !== '대기' && !revoke)) throw new ApiError('권한이 없거나 이미 처리된 항목입니다.')
      if (revoke && a.kind === '지출') throw new ApiError('승인된 지출은 반려할 수 없습니다. 결제 대장에서 지급을 취소하세요.')
      if (!withCanDecide(a).can_decide) throw new ApiError('권한이 없습니다.')
      if (a.requested_by === self && !isAdmin()) throw new ApiError('본인 요청은 처리할 수 없습니다.')
      Object.assign(a, { status, decision_comment: comment || null, decided_by: self, decided_at: now(), updated_at: now() })
      logActivity(a.id, self, status, comment || null)
      if (status === '승인' && a.kind === '지출' && a.amount && !store.payments.some(x => x.approval_id === a.id)) {
        const pl = a.payload as Record<string, unknown>
        const str = (k: string) => (typeof pl[k] === 'string' && pl[k] ? (pl[k] as string) : null)
        const projectId = str('project_id') ?? (a.target_id && store.projects.some(x => x.id === a.target_id) ? a.target_id : null)
        store.payments.push(
          paymentRules({
            ...paymentDefaults(), id: uid(), created_by: a.requested_by, direction: '지급', project_id: projectId, title: a.title, amount: a.amount, approval_id: a.id,
            category: str('category'), payee: str('payee'), contract_type: (str('contract_type') as Payment['contract_type']) ?? null, stage: str('stage'),
            bank_name: str('bank_name'), account_no: str('account_no'), account_holder: str('account_holder'), requested_date: toDateKey(a.created_at), memo: '지출 승인에서 등록',
            vat: /^-?\d{1,15}$/.test(str('vat') ?? '') && Math.abs(Number(str('vat'))) <= Math.abs(a.amount) ? Number(str('vat')) : 0,
          }),
        )
        emit('payments')
      }
      notify(a.requested_by, '승인', `${status === '승인' ? (a.kind === '일일 보고' ? '확인됨' : '승인됨') : '반려됨'} · ${a.title}`, comment || `${nameOf(self)}님이 처리했어요`, '/approvals?view=mine')
      persist()
      emit('approvals')
    },
    async cancelApproval(id) {
      const self = requireMe()
      const a = store.approvals.find(x => x.id === id)
      if (!a || a.status !== '대기' || a.requested_by !== self) throw new ApiError('권한이 없거나 이미 처리된 항목입니다.')
      a.status = '취소'
      a.updated_at = now()
      logActivity(a.id, self, '취소', null)
      persist()
      emit('approvals')
    },
    async listApprovalRoutes() {
      return clone(store.approval_routes)
    },
    async listAdminReports() {
      return []
    },
    async saveApprovalRoute(kind, approverId) {
      requireAdmin()
      const r = store.approval_routes.find(x => x.kind === kind)
      if (r) Object.assign(r, { approver_id: approverId, updated_at: now() })
      else store.approval_routes.push({ kind, approver_id: approverId, updated_at: now() })
      persist()
      emit('approval_routes')
    },
    subscribeChanges(tables, cb) {
      const h = () => cb()
      for (const t of tables) bus.addEventListener(t, h)
      return () => {
        for (const t of tables) bus.removeEventListener(t, h)
      }
    },

    async listFinances() {
      return clone(store.finances)
    },
    async saveFinance(f) {
      requireMe()
      const prev = store.finances.find(x => x.project_id === f.project_id)
      if (f.contract_amount !== undefined && f.contract_amount !== (prev?.contract_amount ?? null))
        demoFinanceLog[f.project_id] = [{ old_amount: prev?.contract_amount ?? null, new_amount: f.contract_amount, changed_by: me, changed_at: now() }, ...(demoFinanceLog[f.project_id] ?? [])]
      const row: ProjectFinance = { contract_amount: null, budget_cost: null, target_margin: null, memo: null, created_at: now(), ...prev, ...f, updated_by: me, updated_at: now() } as ProjectFinance
      store.finances = [...store.finances.filter(x => x.project_id !== f.project_id), row]
      persist()
      emit('finances')
      return clone(row)
    },
    async listFinanceLog(projectId) {
      // 체험 모드: 오브제 위크에만 지어낸 기록 두 건 + 이번에 바꾼 것
      const p = store.projects.find(x => x.id === projectId)
      const at = (n: number) => new Date(Date.now() - n * 864e5).toISOString()
      const seed: FinanceLog[] = p?.name.includes('오브제')
        ? [{ old_amount: 43_000_000, new_amount: 45_000_000, changed_by: U.admin, changed_at: at(3) }, { old_amount: null, new_amount: 43_000_000, changed_by: U.haneul, changed_at: at(20) }]
        : []
      return clone([...(demoFinanceLog[projectId] ?? []), ...seed].slice(0, 3))
    },
    // ---------- 입출금 장부 (체험: 비밀번호는 이 브라우저에만) ----------
    async ledgerStatus() {
      if (!isAdmin()) return { admin: false }
      return { admin: true, has_password: !!store.ledger_pw, open_until: store.ledger_until && store.ledger_until > now() ? store.ledger_until : null, fails: 0 }
    },
    async ledgerSetPassword(oldPw, newPw) {
      requireAdmin()
      if (newPw.length < 6) throw new ApiError('비밀번호는 6자 이상으로 정해 주세요.')
      if (store.ledger_pw && oldPw !== store.ledger_pw) throw new ApiError('지금 비밀번호가 맞지 않습니다.')
      store.ledger_pw = newPw
      store.ledger_until = null
      persist()
    },
    async ledgerUnlock(pw) {
      requireAdmin()
      if (!store.ledger_pw) throw new ApiError('먼저 장부 비밀번호를 정해 주세요.')
      if (pw !== store.ledger_pw) throw new ApiError('비밀번호가 맞지 않습니다.')
      store.ledger_until = new Date(Date.now() + 30 * 60_000).toISOString()
      persist()
      return store.ledger_until
    },
    async ledgerLock() {
      store.ledger_until = null
      persist()
    },
    async ledgerTouch() {
      if (!store.ledger_until || store.ledger_until < now()) return null
      store.ledger_until = new Date(Date.now() + 30 * 60_000).toISOString()
      return store.ledger_until
    },
    async listLedger(from, to, company) {
      requireAdmin()
      if (!store.ledger_until || store.ledger_until < now()) throw new ApiError('장부가 잠겨 있습니다.')
      return clone((store.ledger ?? []).filter(x => x.entry_date >= from && x.entry_date <= to && (!company || (x.company ?? 'AR') === company)).sort((a, b) => b.entry_date.localeCompare(a.entry_date) || b.id - a.id))
    },
    async saveLedger(e) {
      requireAdmin()
      const self = requireMe()
      if (!store.ledger_until || store.ledger_until < now()) throw new ApiError('장부가 잠겨 있습니다.')
      store.ledger = store.ledger ?? []
      let row: LedgerEntry
      if (e.id) {
        row = { ...store.ledger.find(x => x.id === e.id)!, ...e, updated_at: now() } as LedgerEntry
        store.ledger = store.ledger.map(x => (x.id === e.id ? row : x))
      } else {
        row = { entry_date: todayKey(), direction: '출금', amount: 0, category: '기타', counterparty: null, method: '계좌', memo: null, project_id: null, ...e, id: Date.now(), created_by: self, created_at: now(), updated_at: now() } as LedgerEntry
        store.ledger.push(row)
      }
      persist()
      return clone(row)
    },
    async listRecurring() {
      requireAdmin()
      if (!store.ledger_until || store.ledger_until < now()) throw new ApiError('장부가 잠겨 있습니다.')
      return clone([...(store.recurring ?? [])].sort((a, b) => a.day_of_month - b.day_of_month))
    },
    async saveRecurring(r) {
      requireAdmin()
      const self = requireMe()
      store.recurring = store.recurring ?? []
      let row: LedgerRecurring
      if (r.id) {
        row = { ...store.recurring.find(x => x.id === r.id)!, ...r, updated_at: now() } as LedgerRecurring
        store.recurring = store.recurring.map(x => (x.id === r.id ? row : x))
      } else {
        row = { name: '', amount: 0, day_of_month: 25, category: '기타 출금', counterparty: null, method: '계좌', memo: null, active: true, start_month: null, end_month: null, ...r, id: Date.now(), created_by: self, created_at: now(), updated_at: now() } as LedgerRecurring
        store.recurring.push(row)
      }
      persist()
      return clone(row)
    },
    async deleteRecurring(id) {
      requireAdmin()
      store.recurring = (store.recurring ?? []).filter(x => x.id !== id)
      persist()
    },
    async ledgerMeta(key) {
      return ((store as unknown as { ledgerMeta?: Record<string, unknown> }).ledgerMeta?.[key] ?? null) as never
    },
    async setLedgerMeta(key, value) {
      const st = store as unknown as { ledgerMeta?: Record<string, unknown> }
      ;(st.ledgerMeta ??= {})[key] = value
      persist()
    },
    async listLedgerFiles() {
      return clone((store as unknown as { ledgerFiles?: LedgerFile[] }).ledgerFiles ?? [])
    },
    async saveLedgerFile(f) {
      const st = store as unknown as { ledgerFiles?: LedgerFile[] }
      st.ledgerFiles = [{ ...f, processed_at: now() }, ...(st.ledgerFiles ?? []).filter(x => x.drive_file_id !== f.drive_file_id)]
      persist()
    },
    async importLedgerRows(rows) {
      let added = 0
      for (const r of rows) {
        if (r.source_ref && (store.ledger ?? []).some(x => x.source_ref === r.source_ref)) continue
        await this.saveLedger(r as Parameters<typeof this.saveLedger>[0])
        added++
      }
      return { added, skipped: rows.length - added }
    },
    async listLedgerOpening(year, company) {
      const st = store as unknown as { ledgerOpening?: { year: number; account: string; amount: number; company?: string }[] }
      return (st.ledgerOpening ?? []).filter(x => x.year === year && (!company || (x.company ?? 'AR') === company)).map(({ account, amount }) => ({ account, amount }))
    },
    async setLedgerOpening(year, account, amount, company) {
      const st = store as unknown as { ledgerOpening?: { year: number; account: string; amount: number; company?: string }[] }
      const co = company ?? 'AR'
      st.ledgerOpening = [...(st.ledgerOpening ?? []).filter(x => !(x.year === year && x.account === account && (x.company ?? 'AR') === co)), { year, account, amount, company: co }]
      persist()
    },
    async deleteLedger(id) {
      requireAdmin()
      store.ledger = (store.ledger ?? []).filter(x => x.id !== id)
      persist()
    },
    async listTaxInvoices() {
      requireAdmin()
      if (!store.taxInvoices) {
        const mk = (d: number, name: string, item: string, total: number, kind: string): TaxInvoice => {
          const supply = Math.round(total / 1.1)
          return { id: uid(), approval_no: `DEMO-${d}-${Math.random().toString(36).slice(2, 8)}`, direction: '매출', write_date: addDays(todayKey(), d), issue_date: addDays(todayKey(), d), our_biz_no: '000-00-00000', our_name: '체험 회사', partner_biz_no: null, partner_name: name, partner_email: null, total, supply, vat: total - supply, receipt_kind: kind, invoice_kind: '일반', item, note: null, project_id: null, payment_id: null, memo: null, created_at: now() }
        }
        store.taxInvoices = [
          mk(-2, '오브제랩', '성수 팝업 계약금', 24750000, '청구'),
          mk(-20, '루프앤코', '브랜드 쇼룸 설계 잔금', 13200000, '청구'),
          mk(-45, '오브제랩', '팝업 디자인 기획', 8800000, '영수'),
          mk(-80, '한빛건설', '로비 가구 제작 설치', 68640000, '청구'),
          mk(-120, '한빛건설', '로비 가구 계약금', 17160000, '청구'),
        ]
      }
      return clone([...store.taxInvoices].sort((a, b) => b.write_date.localeCompare(a.write_date)))
    },
    async importTaxInvoices(rows) {
      requireAdmin()
      store.taxInvoices ??= []
      const seen = new Set(store.taxInvoices.map(x => x.approval_no))
      const fresh = rows.filter(r => !seen.has(r.approval_no))
      for (const r of fresh) store.taxInvoices.push({ ...r, id: uid(), project_id: r.project_id ?? null, payment_id: null, memo: null, created_at: now() })
      persist()
      return { added: fresh.length, skipped: rows.length - fresh.length }
    },
    async updateTaxInvoice(id, patch) {
      requireAdmin()
      const x = (store.taxInvoices ?? []).find(t => t.id === id)
      if (x) Object.assign(x, patch)
      persist()
    },
    async listTaxInvoiceSummaries() {
      requireAdmin()
      return clone(store.taxInvoiceSummaries ?? [])
    },
    async importTaxInvoiceSummaries(rows) {
      requireAdmin()
      const list = (store.taxInvoiceSummaries ??= [])
      for (const r of rows) {
        const i = list.findIndex(x => x.direction === r.direction && x.period_from === r.period_from && x.period_to === r.period_to && x.partner_biz_no === r.partner_biz_no)
        const row = { ...r, id: i >= 0 ? list[i].id : Date.now() + list.length, uploaded_at: new Date().toISOString() }
        if (i >= 0) list[i] = row
        else list.push(row)
      }
      persist()
      return rows.length
    },
    async saveTaxSettlement(rows) {
      requireAdmin()
      const at = new Date().toISOString()
      for (const r of rows) {
        const x = (store.taxInvoices ?? []).find(t => t.id === r.id)
        if (x) Object.assign(x, { settled: r.settled, ledger_ids: r.ledger_ids, settle_how: r.settle_how, settled_at: at })
      }
      persist()
    },
    async phoneWeather() {
      return null
    },
    async listPersonalEvents() {
      const self = requireMe()
      return clone((store.personalEvents ?? []).filter(e => e.user_id === self).sort((a, b) => a.start_date.localeCompare(b.start_date)))
    },
    async savePersonalEvent(e) {
      const self = requireMe()
      if (!e.title?.trim()) throw new ApiError('제목을 적어 주세요.')
      const list = (store.personalEvents ??= [])
      const i = e.id ? list.findIndex(x => x.id === e.id && x.user_id === self) : -1
      const row: PersonalEvent = { id: e.id ?? uid(), user_id: self, title: e.title.trim(), start_date: e.start_date, end_date: e.end_date, start_time: e.start_time !== undefined ? e.start_time : i >= 0 ? list[i].start_time : null, memo: e.memo !== undefined ? e.memo : i >= 0 ? list[i].memo : null, done: e.done ?? (i >= 0 ? list[i].done : false), created_at: i >= 0 ? list[i].created_at : now() }
      if (i >= 0) list[i] = row
      else list.push(row)
      persist()
      return clone(row)
    },
    async personalToTask(id) {
      const self = requireMe()
      const e = (store.personalEvents ?? []).find(x => x.id === id && x.user_id === self)
      if (!e) throw new ApiError('개인 일정을 찾지 못했습니다.')
      await this.saveTask({ title: e.start_time ? `${e.start_time.slice(0, 5)} ${e.title}` : e.title, assignee_id: self, start_date: e.start_date < e.end_date ? e.start_date : null, due_date: e.end_date, memo: e.memo, status: e.done ? '완료' : '할 일' })
      await this.deletePersonalEvent(id)
    },
    async deletePersonalEvent(id) {
      const self = requireMe()
      store.personalEvents = (store.personalEvents ?? []).filter(x => !(x.id === id && x.user_id === self))
      persist()
    },
    async listSubscriptions() {
      requireMe()
      if (!store.subscriptions) {
        store.subscriptions = [
          { id: uid(), name: 'Figma', category: '디자인', plan: 'Professional · 3석', amount: 45, currency: 'USD', cycle: '월', next_billing: addDays(todayKey(), 12), pay_method: '법인카드', account_email: 'info@thewklyn.com', owner_id: U.admin, seats: 3, url: 'https://figma.com', status: '사용 중', memo: null, created_by: U.admin, created_at: now(), updated_at: now() },
          { id: uid(), name: 'Google Workspace', category: '협업 · 문서', plan: 'Business Starter · 6석', amount: 60000, currency: 'KRW', cycle: '월', next_billing: addDays(todayKey(), 3), pay_method: '법인카드', account_email: 'info@thewklyn.com', owner_id: U.admin, seats: 6, url: 'https://workspace.google.com', status: '사용 중', memo: null, created_by: U.admin, created_at: now(), updated_at: now() },
          { id: uid(), name: 'Adobe Creative Cloud', category: '디자인', plan: '단체 · 2석', amount: 1200000, currency: 'KRW', cycle: '년', next_billing: addDays(todayKey(), 90), pay_method: '세금계산서', account_email: null, owner_id: U.doyun, seats: 2, url: null, status: '사용 중', memo: '연 갱신 전 좌석 수 재검토', created_by: U.admin, created_at: now(), updated_at: now() },
        ]
      }
      return clone([...store.subscriptions].sort((a, b) => a.status.localeCompare(b.status) || (a.next_billing ?? '9999').localeCompare(b.next_billing ?? '9999')))
    },
    async saveSubscription(s) {
      requireAdmin()
      if (!(s.name ?? '').trim() && !s.id) throw new ApiError('이름을 적어 주세요.')
      store.subscriptions ??= []
      return upsert<'subscriptions', Subscription>('subscriptions', s, () => ({ id: '', name: '', category: '기타', plan: null, amount: 0, currency: 'KRW', cycle: '월', next_billing: null, pay_method: null, account_email: null, owner_id: null, seats: null, url: null, status: '사용 중', memo: null, created_by: requireMe(), created_at: now(), updated_at: now() }))
    },
    async startMeetingMinutes(audio, meta) {
      const self = requireMe()
      // 체험용: 실제 AI 대신 몇 초 뒤 예시 회의록을 채움
      const rec: MeetingRecording = { id: uid(), created_by: self, title: meta.title ?? null, attendees: meta.attendees ?? null, audio_path: null, mime: audio.type || null, duration_sec: meta.duration_sec ?? null, status: '처리 중', transcript: null, minutes: null, error: null, created_at: now(), updated_at: now() }
      ;(store.meeting_recordings ??= []).push(rec)
      persist()
      setTimeout(() => {
        Object.assign(rec, {
          status: '완료',
          transcript: '관리자: 이번 주 성수 팝업 철수 일정부터 볼게요.\n김하늘: 금요일 22시 철수, 토요일 오전 원상복구로 잡았습니다.\n관리자: 좋아요. 사진 촬영은 목요일까지 끝내 주세요.',
          minutes: `일시: ${todayKey()}\n장소: 회의실\n참석: ${meta.attendees || '관리자, 김하늘'}\n\n[안건]\n- 성수 팝업 철수 일정\n\n[논의 내용]\n- 금요일 22시 철수, 토요일 오전 원상복구로 진행한다.\n\n[결정 사항]\n- 철수 일정 확정\n\n[할 일]\n- 현장 사진 촬영 · 담당 김하늘 · 기한 ${todayKey()}`,
          updated_at: now(),
        })
        persist()
      }, 1500)
      return clone(rec)
    },
    async getMeetingRecording(id) {
      requireMe()
      const r = (store.meeting_recordings ?? []).find(x => x.id === id)
      return r ? clone(r) : null
    },
    async listSitePhotos(projectId) {
      requireMe()
      return clone((store.site_photos ?? []).filter(x => x.project_id === projectId).sort((a, b) => b.created_at.localeCompare(a.created_at)))
    },
    async saveSitePhoto(p) {
      requireMe()
      const list = (store.site_photos ??= [])
      const at = p.id ? list.findIndex(x => x.id === p.id) : -1
      const row = { ...(at >= 0 ? list[at] : { id: uid(), memo: null, marks: [], survey_item_id: null, plan_id: null, plan_x: null, plan_y: null, created_at: now() }), ...p } as SiteShot
      if (at >= 0) list[at] = row
      else list.push(row)
      persist()
      return clone(row)
    },
    async deleteSitePhoto(id) {
      requireMe()
      store.site_photos = (store.site_photos ?? []).filter(x => x.id !== id)
      persist()
    },
    async listSitePlans(projectId) {
      requireMe()
      return clone((store.site_plans ?? []).filter(x => x.project_id === projectId).sort((a, b) => b.created_at.localeCompare(a.created_at)))
    },
    async saveSitePlan(p) {
      requireMe()
      const list = (store.site_plans ??= [])
      const at = p.id ? list.findIndex(x => x.id === p.id) : -1
      const row = { ...(at >= 0 ? list[at] : { id: uid(), name: '도면', created_by: requireMe(), created_at: now() }), ...p } as SitePlan
      if (at >= 0) list[at] = row
      else list.push(row)
      persist()
      return clone(row)
    },
    async deleteSitePlan(id) {
      const self = requireMe()
      const plan = (store.site_plans ?? []).find(x => x.id === id)
      if (!plan || !(plan.created_by === self || isAdmin())) throw new ApiError('권한이 없거나 이미 처리된 항목입니다.')
      const gone = (store.drawing_pins ?? []).filter(x => x.project_id === plan.project_id && x.file_key === plan.path).map(x => x.id)
      store.drawing_pins = (store.drawing_pins ?? []).filter(x => !gone.includes(x.id))
      store.site_plans = (store.site_plans ?? []).filter(x => x.id !== id)
      store.site_photos = (store.site_photos ?? []).map(x => (x.plan_id === id ? { ...x, plan_id: null, plan_x: null, plan_y: null, pin_id: null } : x))
      persist()
    },
    async listDrawingPins(projectId, fileKey) {
      requireMe()
      return clone((store.drawing_pins ?? []).filter(x => x.project_id === projectId && x.file_key === fileKey).sort((a, b) => a.created_at.localeCompare(b.created_at)))
    },
    async addDrawingPin(p) {
      const row: DrawingPin = { ...p, id: uid(), status: '열림', created_by: requireMe(), created_at: now(), resolved_at: null, resolved_by: null }
      ;(store.drawing_pins ??= []).push(row)
      persist()
      return clone(row)
    },
    async setDrawingPinStatus(id, status) {
      const self = requireMe()
      const row = (store.drawing_pins ?? []).find(x => x.id === id)
      if (!row) throw new ApiError('권한이 없거나 이미 처리된 항목입니다.')
      Object.assign(row, { status, resolved_at: status === '해결' ? now() : null, resolved_by: status === '해결' ? self : null })
      persist()
      return clone(row)
    },
    async deleteDrawingPin(id) {
      const self = requireMe()
      const row = (store.drawing_pins ?? []).find(x => x.id === id)
      if (!row || !(row.created_by === self || isAdmin())) throw new ApiError('권한이 없거나 이미 처리된 항목입니다.')
      store.drawing_pins = (store.drawing_pins ?? []).filter(x => x.id !== id)
      store.site_photos = (store.site_photos ?? []).map(x => (x.pin_id === id ? { ...x, pin_id: null } : x))
      persist()
    },
    async moveDrawingPins(fileKey, from, to) {
      requireMe()
      store.drawing_pins = movePins(store.drawing_pins ?? [], fileKey, from, to)
      persist()
    },
    async listSurvey(projectId) {
      requireMe()
      return clone((store.site_survey_items ?? []).filter(x => x.project_id === projectId).sort((a, b) => a.no - b.no))
    },
    async saveSurveyItem(i) {
      requireMe()
      store.site_survey_items ??= []
      const list = store.site_survey_items
      const at = i.id ? list.findIndex(x => x.id === i.id) : -1
      const row: SiteSurveyItem = { ...(at >= 0 ? list[at] : { id: uid(), no: 0, category: '', basis: null, priority: '중', width_mm: null, depth_mm: null, height_mm: null, memo: null, photo_no: null, checker: null, status: '미확인' }), ...i, updated_at: now() } as SiteSurveyItem
      if (at >= 0) list[at] = row
      else list.push(row)
      persist()
      return clone(row)
    },
    async deleteSurveyItem(id) {
      requireMe()
      store.site_survey_items = (store.site_survey_items ?? []).filter(x => x.id !== id)
      persist()
    },
    async listSiteLogs(projectId) {
      requireMe()
      return clone((store.site_logs ?? []).filter(x => x.project_id === projectId).sort((a, b) => b.log_date.localeCompare(a.log_date)))
    },
    async saveSiteLog(l) {
      const self = requireMe()
      store.site_logs ??= []
      if (!l.id && store.site_logs.some(x => x.project_id === l.project_id && x.log_date === l.log_date)) throw new ApiError('그 날짜의 작업일지가 이미 있습니다.')
      return upsert<'site_logs', SiteLog>('site_logs', l, () => ({ id: '', project_id: '', log_date: todayKey(), weather: null, site_manager: null, staff: null, labor: [], materials: [], today_work: null, next_work: null, photos: [], events: null, signs: {}, drive_file_id: null, drive_url: null, synced_at: null, created_by: self, created_at: now(), updated_at: now() }))
    },
    // 체험 모드: 드라이브가 없으니 그림을 만들지 않고, 저장 상태는 사진 수만 보여 줌
    async listSiteMarkPending() { requireMe(); return [] },
    async saveSiteMarked() { requireMe() },
    async siteDriveStatus(projectId) {
      requireMe()
      const list = (store.site_photos ?? []).filter(x => x.project_id === projectId)
      const marked = list.filter(x => x.marks.length).length
      return { total: list.length, orig: list.length, marked_total: marked, marked, failed: 0, folder_id: list.length ? 'demo-folder' : null, last_at: list.length ? now() : null } satisfies SiteDriveStatus
    },
    async uploadSitePhoto(_projectId, file) {
      requireMe()
      // 체험용: 이 브라우저 안에서만 보이는 미리보기 주소
      const url = await new Promise<string>((ok, fail) => {
        const r = new FileReader()
        r.onload = () => ok(String(r.result))
        r.onerror = () => fail(new ApiError('사진을 읽지 못했습니다.'))
        r.readAsDataURL(file)
      })
      return { path: url, url }
    },
    async sitePhotoPreviewUrl(path) { return path.startsWith('data:') ? path : null },
    // 체험용 사진은 이 브라우저 안의 주소라 따로 만들어 둘 미리보기가 없음 (운영은 예전 사진의 미리보기를 한 번 만들어 저장)
    async ensureSitePhotoPreview(path) { return path.startsWith('data:') ? path : null },
    async sitePhotoUrl(path) {
      return path
    },
    async deleteSiteLog(id) {
      const self = requireMe()
      del('site_logs', id, () => (store.site_logs ?? []).some(x => x.id === id && (x.created_by === self || isAdmin())))
    },
    async deleteSubscription(id) {
      requireAdmin()
      store.subscriptions = (store.subscriptions ?? []).filter(x => x.id !== id)
      persist()
      emit('subscriptions')
    },
    async listPayments(filter = {}) {
      return clone(store.payments.filter(p => (!filter.projectId || p.project_id === filter.projectId) && (!filter.clientId || p.client_id === filter.clientId)).sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999')))
    },
    async listMaterialMoves(projectId) {
      requireMe()
      return clone((store.material_moves ?? []).filter(m => m.project_id === projectId).sort((a, b) => b.received_on.localeCompare(a.received_on) || b.created_at.localeCompare(a.created_at)))
    },
    async saveMaterialMove(m) {
      const self = requireMe()
      const list = (store.material_moves ??= [])
      const prev = m.id ? list.find(x => x.id === m.id) : undefined
      const row = { ...(prev ?? { id: uid(), kind: '입고', material_id: null, spec: null, unit: null, qty: 1, unit_price: 0, supplier: null, client_id: null, evidence: '세금계산서', invoice_received: false, paid: false, received_on: todayKey(), status: '입고', payment_id: null, memo: null, created_by: self, created_at: now() }), ...m } as MaterialMove
      // 서버 트리거와 같은 규칙: 입고 · 반품 → 지급 결제 자동 (체험 모드)
      if (row.kind !== '출고' || row.payment_id) {
        const sign = row.kind === '반품' ? -1 : 1
        const supplyAmt = sign * Math.round(row.qty * row.unit_price)
        const vat = ['세금계산서', '카드', '현금영수증'].includes(row.evidence) ? Math.round(supplyAmt * 0.1) : 0
        const status = row.status === '취소' || row.kind === '출고' ? '취소' : row.paid ? '완료' : '예정'
        const pay = {
          direction: '지급', project_id: row.project_id, client_id: row.client_id, category: '자재',
          title: `${row.kind === '반품' ? '[자재 반품]' : '[자재]'} ${row.name}${row.spec ? ` ${row.spec}` : ''} ${row.qty}${row.unit ?? ''}`,
          payee: row.supplier, contract_type: ['세금계산서', '카드', '현금영수증'].includes(row.evidence) ? row.evidence : '기타',
          amount: supplyAmt + vat, vat, tax_invoice: row.evidence === '세금계산서' ? (row.invoice_received ? '발행' : '미발행') : '해당 없음',
          status, paid_date: status === '완료' ? row.received_on : null, requested_date: row.received_on, memo: '자재 입출고 연동',
        } as Partial<Payment>
        const old = row.payment_id ? store.payments.find(x => x.id === row.payment_id) : undefined
        if (old) Object.assign(old, pay, { updated_at: now() })
        else if (row.status === '입고') {
          const created = paymentRules({ ...paymentDefaults(), ...pay, id: uid(), updated_at: now() } as Payment)
          store.payments.push(created)
          row.payment_id = created.id
        }
        emit('payments')
      }
      if (prev) Object.assign(prev, row)
      else list.push(row)
      persist()
      emit('material_receipts')
      return clone(row)
    },
    async listMaterialStock(projectId) {
      const m = new Map<string, MaterialStockRow>()
      for (const r of (store.material_moves ?? []).filter(x => x.project_id === projectId && x.status === '입고')) {
        const k = r.material_id ?? `${r.name.toLowerCase()}|${r.spec ?? ''}`
        const s = m.get(k) ?? { project_id: projectId, material_id: r.material_id, name: r.name, spec: r.spec, unit: r.unit, qty_in: 0, qty_out: 0, qty_return: 0, on_hand: 0, last_on: r.received_on }
        if (r.kind === '입고') s.qty_in += r.qty
        else if (r.kind === '출고') s.qty_out += r.qty
        else s.qty_return += r.qty
        s.on_hand = s.qty_in - s.qty_out - s.qty_return
        if (r.received_on > s.last_on) s.last_on = r.received_on
        m.set(k, s)
      }
      return [...m.values()]
    },
    async listMaterialItems() {
      return [
        { id: 'demo-m1', category: '목재', name: '합판', brand: null, spec: '12T 1220×2440', unit: '장', unit_price: 24000 },
        { id: 'demo-m2', category: '도장', name: '수성 페인트', brand: '삼화', spec: '18L 백색', unit: '통', unit_price: 68000 },
        { id: 'demo-m3', category: '전기', name: 'LED 바 조명', brand: null, spec: '1200mm 4000K', unit: '개', unit_price: 15000 },
      ]
    },
    async savePayment(p) {
      requireMe()
      const prev = p.id ? store.payments.find(x => x.id === p.id) : undefined
      if (p.id && !prev) throw new ApiError('항목을 찾을 수 없습니다.')
      const row = paymentRules({ ...(prev ?? paymentDefaults()), ...p, id: prev?.id ?? uid(), updated_at: now() } as Payment)
      if (prev) Object.assign(prev, row)
      else store.payments.push(row)
      persist()
      emit('payments')
      return clone(row)
    },
    async deletePayment(id) {
      requireMe() // 모든 팀원 (0097)
      del('payments', id)
    },
    async updatePayments(ids, patch) {
      requireMe()
      for (const id of ids) {
        const prev = store.payments.find(x => x.id === id)
        if (!prev) throw new ApiError('항목을 찾을 수 없습니다.')
        Object.assign(prev, paymentRules({ ...prev, ...patch, id, updated_at: now() }))
      }
      persist()
      emit('payments')
    },
    async importPayments(rows, lines = []) {
      requireMe()
      for (const b of lines) store.budget_lines.push({ ...base(), id: uid(), project_id: '', category: '', item: null, payee: null, budget_amount: 0, contract_amount: null, sort_order: 0, memo: null, ...b } as BudgetLine)
      for (const r of rows) store.payments.push(paymentRules({ ...paymentDefaults(), ...r, id: uid() } as Payment))
      persist()
      emit('payments')
      return { payments: rows.length, budgetLines: lines.length }
    },
    async listBudgetLines(projectId) {
      return clone(store.budget_lines.filter(b => !projectId || b.project_id === projectId).sort((a, b) => a.sort_order - b.sort_order))
    },
    async saveBudgetLine(b) {
      requireMe()
      if (b.budget_amount != null && b.budget_amount < 0) throw new ApiError('입력값을 확인해 주세요.')
      return upsert<'budget_lines', BudgetLine>('budget_lines', b, () => ({ ...base(), project_id: '', category: '', item: null, payee: null, budget_amount: 0, contract_amount: null, sort_order: store.budget_lines.length + 1, memo: null }) as BudgetLine)
    },
    async deleteBudgetLine(id) {
      requireMe()
      del('budget_lines', id)
      for (const p of store.payments) if (p.budget_line_id === id) p.budget_line_id = null
      persist()
    },

    // 능력 지표: 체험 모드에는 자료를 두지 않는다 (대표 지시 '목업은 올리지 마')
    async getFoldedMenus() {
      return demoFolded
    },
    async setFoldedMenus(keys) {
      demoFolded = cleanFolded(keys)
    },
    async listUsageChecks() {
      return checkList().map(c => ({ ...c }))
    },
    ...demoPoll,
    async markUsageCheck(id, status, note) {
      const self = requireMe()
      const c = checkList().find(x => x.id === id)
      if (!c) throw new ApiError('확인 항목을 찾지 못했습니다.')
      if (status === '안 됨' && !failNoteOk(note ?? '')) throw new ApiError('무엇이 안 됐는지 한 줄 적어 주세요.')
      const back = status === '대기'
      Object.assign(c, { status, note: back ? null : note?.trim() || null, checked_by: back ? null : self, checked_at: back ? null : now() })
      // 서버와 같게: 결과를 적으면 맡긴 할 일도 끝냄
      const t = !back && c.task_id ? store.tasks.find(x => x.id === c.task_id) : undefined
      if (t && t.status !== '완료') await this.saveTask({ id: t.id, status: '완료' })
    },
    async assignUsageCheck(id, userId, due) {
      const self = requireMe()
      const c = checkList().find(x => x.id === id)
      if (!c) throw new ApiError('확인 항목을 찾지 못했습니다.')
      if (userId !== self && store.profiles.find(p => p.id === self)?.role !== 'admin') throw new ApiError('다른 사람에게 맡기는 것은 관리자만 할 수 있습니다.')
      if (c.status !== '대기') throw new ApiError('이미 결과가 적힌 항목입니다. 다시 해 보려면 먼저 대기로 되돌려 주세요.')
      const open = c.task_id ? store.tasks.find(t => t.id === c.task_id && t.status !== '완료') : undefined
      const due_date = due ?? defaultDue(todayKey())
      const saved = await this.saveTask(open
        ? { id: open.id, assignee_id: userId, due_date }
        : { title: `[실사용 확인] ${c.title}`, assignee_id: userId, due_date, memo: `확인 화면: /checks?id=${c.id}\n\n순서\n${c.steps}\n\n이렇게 되면 됨: ${c.expect}`, origin_ref: `usecheck:${c.id}` })
      c.assignee_id = userId
      c.task_id = saved.id
      return saved.id
    },
    async adminCapability() {
      return null
    },
    async adminCapabilityBuild() {},

    async adminOverview() {
      requireAdmin()
      const tables: Record<string, number> = {
        profiles: store.profiles.length, clients: store.clients.length, contacts: store.contacts.length, projects: store.projects.length, tasks: store.tasks.length,
        work_logs: store.work_logs.length, chat_rooms: store.chat_rooms.length, chat_messages: store.chat_messages.length, approvals: store.approvals.length,
        payments: store.payments.length, project_finances: store.finances.length, project_budget_lines: store.budget_lines.length, approval_routes: store.approval_routes.length,
        notifications: store.notifications.length, research_items: store.research_items.length, brand_contacts: store.brand_contacts.length, email_templates: store.email_templates.length, agent_tokens: store.agent_tokens.length,
      }
      let bytes = 0
      try {
        bytes = new Blob([JSON.stringify(store)]).size
      } catch {
        bytes = 0
      }
      return { db_size_bytes: 8_400_000 + bytes, storage_bytes: 0, connections: 1, max_connections: 60, active_members: store.profiles.filter(p => p.active).length, tables, generated_at: now() }
    },
    async listAiAgents() {
      requireMe()
      return clone(store.ai_agents ?? [])
    },
    async createAiAgent(a) {
      requireAdmin()
      if (!a.name.trim()) throw new ApiError('이름을 적어 주세요.')
      const id = uid()
      store.profiles.push({ id, email: `ai-${id.slice(0, 6)}@ai.thewklyn.com`, name: a.name.trim(), role: 'member', active: true, title: a.title?.trim() || null, today_status: '출근', status_message: null, status_updated_at: null, is_agent: true, created_at: now() })
      ;(store.ai_agents ??= []).push({ profile_id: id, role: a.role, instructions: a.instructions, tools: a.tools, owner_id: a.owner_id, model: a.model, created_by: me, created_at: now(), updated_at: now() })
      persist()
      emit('profiles')
      emit('ai_agents')
      return id
    },
    async saveAiAgent(profileId, patch) {
      requireAdmin()
      const list = (store.ai_agents ??= [])
      const cur = list.find(x => x.profile_id === profileId)
      if (cur) Object.assign(cur, patch, { updated_at: now() })
      else list.push({ profile_id: profileId, role: '', instructions: '', tools: [], owner_id: null, model: '기본', created_by: null, created_at: now(), updated_at: now(), ...patch })
      persist()
      emit('ai_agents')
    },
    async listAgentSchedules() {
      requireMe()
      return clone(store.agent_schedules ?? [])
    },
    async saveAgentSchedule(s) {
      const self = requireMe()
      const list = (store.agent_schedules ??= [])
      const cur = s.id ? list.find(x => x.id === s.id) : undefined
      if (cur && cur.created_by !== self && !isAdmin()) throw new ApiError('만든 사람이나 관리자만 고칠 수 있습니다.')
      const row: AgentSchedule = cur
        ? { ...cur, ...s, updated_at: now() }
        : { id: uid(), run_at: null, time_of_day: null, weekdays: [], month_day: null, enabled: true, next_run_at: null, last_run_at: null, last_instruction_id: null, runs: 0, created_by: self, created_at: now(), updated_at: now(), ...s }
      const next = nextRun(row)
      row.next_run_at = row.enabled ? next?.toISOString() ?? null : row.next_run_at
      if (row.repeat === '한 번' && !next) row.enabled = false
      if (cur) Object.assign(cur, row)
      else list.push(row)
      persist()
      emit('agent_schedules')
      return clone(row)
    },
    async deleteAgentSchedule(id) {
      const self = requireMe()
      const cur = (store.agent_schedules ?? []).find(x => x.id === id)
      if (!cur || (cur.created_by !== self && !isAdmin())) throw new ApiError('만든 사람이나 관리자만 지울 수 있습니다.')
      store.agent_schedules = (store.agent_schedules ?? []).filter(x => x.id !== id)
      persist()
      emit('agent_schedules')
    },
    async createMember(m) {
      requireAdmin()
      if (store.profiles.some(p => p.email?.toLowerCase() === m.email.trim().toLowerCase())) throw new ApiError('이미 등록된 이메일입니다.')
      store.profiles.push({ id: uid(), email: m.email.trim(), name: m.name.trim(), role: m.role, active: true, title: m.title ?? null, today_status: '출근', status_message: null, status_updated_at: null, is_agent: m.is_agent, created_at: now() })
      persist()
      emit('profiles')
    },
    async deleteMember(userId) {
      requireAdmin()
      const p = store.profiles.find(x => x.id === userId)
      if (!p) throw new ApiError('계정을 찾을 수 없습니다.')
      if (userId === me) throw new ApiError('본인 계정은 삭제할 수 없습니다.')
      if (p.role === 'admin') throw new ApiError('관리자는 먼저 멤버로 바꾼 뒤 삭제하세요.')
      store.profiles = store.profiles.filter(x => x.id !== userId)
      store.attendance = (store.attendance ?? []).filter(a => a.user_id !== userId)
      store.hr_records = (store.hr_records ?? []).filter(h => h.profile_id !== userId)
      store.notifications = store.notifications.filter(n => n.user_id !== userId)
      store.chat_reads = store.chat_reads.filter(r => r.user_id !== userId)
      for (const l of store.work_logs) if (l.user_id === userId) l.user_id = null
      for (const t of store.tasks) if (t.assignee_id === userId) t.assignee_id = null
      persist()
      emit('profiles')
    },
    async getHrRecord(profileId) {
      requireMe()
      if (profileId !== me && !isAdmin()) return null
      return clone((store.hr_records ?? []).find(h => h.profile_id === profileId) ?? null)
    },
    async listHrRecords() {
      requireMe()
      return clone((store.hr_records ?? []).filter(h => isAdmin() || h.profile_id === me))
    },
    async topbarEvents() {
      // 체험 모드: 목업 없이 (대표 지시 '목업은 올리지 마') · 미리 보기는 주소 ?topbar=birthday 등
      return { birthdays: [], anniversaries: [], custom: [] }
    },
    async saveMyHr(r) {
      const self = requireMe()
      const list = (store.hr_records ??= [])
      const i = list.findIndex(h => h.profile_id === self)
      const t = (v: string | null | undefined) => v?.trim() || null
      const patch = { phone: t(r.phone), birthday: r.birthday || null, address: t(r.address), emergency_contact: t(r.emergency_contact), bank_name: t(r.bank_name), account_no: t(r.account_no), account_holder: t(r.account_holder), updated_at: now(), updated_by: self }
      if (i >= 0) list[i] = { ...list[i], ...patch }
      else list.push({ profile_id: self, joined_on: null, note: null, ...patch })
      persist()
    },
    async saveHrRecord(r) {
      requireAdmin()
      const list = (store.hr_records ??= [])
      const next = { ...r, updated_at: now(), updated_by: me }
      const i = list.findIndex(h => h.profile_id === r.profile_id)
      if (i >= 0) list[i] = next
      else list.push(next)
      persist()
    },
    async resetMemberPassword(userId) {
      requireAdmin() // 체험 모드는 비밀번호 없이 계정을 골라 들어감
      if (!store.profiles.some(p => p.id === userId)) throw new ApiError('계정을 찾을 수 없습니다.')
    },
    async exportTable(table) {
      requireAdmin()
      const map = { ...store, project_finances: store.finances, project_budget_lines: store.budget_lines } as unknown as Record<string, unknown[]>
      return clone((map[table] ?? []) as Record<string, unknown>[])
    },
    async listAgentTokens() {
      requireAdmin()
      return clone([...store.agent_tokens].sort((a, b) => b.created_at.localeCompare(a.created_at)))
    },
    async createAgentToken(name, scopes, profileId) {
      requireAdmin()
      const raw = 'wkly_' + crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '')
      store.agent_tokens.push({ id: uid(), name, profile_id: profileId, scopes, token_hint: raw.slice(-4), created_by: me, created_at: now(), last_used_at: null, revoked_at: null })
      persist()
      emit('agent_tokens')
      return raw
    },
    async revokeAgentToken(id) {
      requireAdmin()
      const t = store.agent_tokens.find(x => x.id === id)
      if (!t) throw new ApiError('항목을 찾을 수 없습니다.')
      t.revoked_at = now()
      persist()
      emit('agent_tokens')
    },

    async listPopularMedia() {
      return []
    },
    async listResearch() {
      requireMe()
      return clone([...store.research_items].sort((a, b) => b.created_at.localeCompare(a.created_at)).map(researchSummary))
    },
    async getResearch(id) {
      requireMe()
      return clone(store.research_items.find(r => r.id === id) ?? null)
    },
    async findResearchBodies(words) {
      requireMe()
      return words.flatMap(word => store.research_items.filter(r => r.body?.toLowerCase().includes(word.toLowerCase())).map(r => ({ word, id: r.id, client_id: r.client_id })))
    },
    async saveResearch(r) {
      requireMe()
      return upsert<'research_items', ResearchItem>('research_items', r, () => ({ ...base(), kind: '기타', title: '', summary: null, body: null, source_url: null, source_name: null, brand_name: null, tags: [], status: '새 자료', client_id: null, project_id: null, collected_by_agent: null }) as unknown as ResearchItem)
    },
    async listAgentJobs() {
      if (!store.agent_jobs) seedAgents()
      return clone(store.agent_jobs ?? [])
    },
    async listAgentReports(from, to) {
      if (!store.agent_jobs) seedAgents()
      return clone((store.agent_reports ?? []).filter(r => r.report_date >= from && r.report_date <= to))
    },
    async listAgentJobRequests() {
      return clone([...(store.agent_job_requests ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)))
    },
    async requestAgentJob(req) {
      if (!isAdmin()) throw new ApiError('관리자만 할 수 있습니다.')
      ;(store.agent_job_requests ??= []).push({ id: uid(), trigger_id: req.trigger_id, action: req.action, detail: req.detail ?? null, status: '대기', result: null, requested_by: me, created_at: now(), handled_at: null })
      persist()
      emit('agent_job_requests')
    },
    async cancelAgentJobRequest(id) {
      store.agent_job_requests = (store.agent_job_requests ?? []).filter(r => !(r.id === id && r.status === '대기'))
      persist()
      emit('agent_job_requests')
    },
    async listWebInquiries() {
      return (await import('./followDemo')).demoInquiryRows(demoSentMails).list
    },
    async updateWebInquiry() {},
    async salesPipeline() {
      // 체험 모드: 프로젝트 상태만 실제로 세고 나머지는 비워 둠 (목업 자료 넣지 않음)
      const ps = store.projects ?? []
      const pick = (st: string) => ps.filter(p => p.status === st)
      const items = (st: string) => pick(st).slice(0, 5).map(p => ({ title: [p.code, p.name].filter(Boolean).join(' '), sub: st, at: p.created_at ?? null, link: `/projects?id=${p.id}` }))
      const empty = (key: string, label: string, hint: string) => ({ key, label, hint, count: 0, items: [] })
      return [
        empty('inquiry', '새 문의', '홈페이지 문의 · 리포트 신청 중 아직 안 본 것'),
        empty('prospect', '영업 대상', '우선 검토로 판정된 대상'),
        empty('strategy', '기획 승인 대기', '대표 승인을 기다리는 영업 기획안'),
        empty('package', '실행 준비', '승인된 기획의 메일 · DM 묶음'),
        { key: 'consult', label: '상담 중', hint: '프로젝트 상태 문의', count: pick('문의').length, items: items('문의') },
        { key: 'nic', label: '계약 전', hint: 'NIC · 최근 60일 안에 움직인 것', count: pick('NIC').length, items: items('NIC') },
        { key: 'won', label: '진행 (수주)', hint: '계약해 진행 중인 프로젝트', count: pick('진행').length, items: items('진행') },
      ]
    },
    async listInquiryThreads() {
      return (await import('./followDemo')).demoInquiryRows(demoSentMails).threads
    },
    async dismissInquiryThread() {},
    async listInterviews() {
      return demoInterviews.map(r => ({ ...r }))
    },
    async saveInterview(id, draft) {
      const now = new Date().toISOString()
      const emails = [...new Set((draft.contact ?? '').toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) ?? [])]
      const prev = id ? demoInterviews.find(r => r.id === id) : undefined
      const row: SalesInterview = {
        id: prev?.id ?? uid(), mail_threads: [], mail_last_in_at: null, mail_last_out_at: null, mail_attach_at: null, source: null,
        created_at: prev?.created_at ?? now, ...draft, emails, updated_at: now,
      }
      demoInterviews = prev ? demoInterviews.map(r => (r.id === row.id ? row : r)) : [row, ...demoInterviews]
      return row
    },
    async listInterviewQuestions() {
      return demoQuestions.map(q => ({ ...q }))
    },
    async saveInterviewQuestion(id, draft) {
      const row: BankQuestion = { ...draft, id: id ?? uid() }
      if (row.is_default && row.active) demoQuestions = demoQuestions.map(q => (q.slot === row.slot ? { ...q, is_default: false } : q))
      demoQuestions = id ? demoQuestions.map(q => (q.id === id ? row : q)) : [...demoQuestions, row]
      return row
    },
    // 체험 모드에는 브랜드가 올린 자료가 없음
    async listInterviewFiles() {
      return []
    },
    async interviewFileUrl() {
      throw new Error('체험 모드에서는 내려받을 파일이 없습니다.')
    },
    async getInterviewForm(interviewId) {
      return demoForms.find(f => f.interview_id === interviewId) ?? null
    },
    async saveInterviewForm(interviewId, patch) {
      const now = new Date().toISOString()
      const prev = demoForms.find(f => f.interview_id === interviewId)
      const row: InterviewForm = {
        id: uid(), interview_id: interviewId, token: Array.from({ length: 36 }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join(''),
        title: '', intro: '', due_on: null, upload_on: null, questions: [], status: '작성 중', opened_at: null, first_seen_at: null, submitted_at: null,
        answers: {}, respondent: null, respondent_contact: null, image_consent: null, ...prev, ...patch, updated_at: now,
      }
      if (patch.status === '열림' && !row.opened_at) row.opened_at = now
      demoForms = prev ? demoForms.map(f => (f.id === row.id ? row : f)) : [...demoForms, row]
      return row
    },
    async listMailFilesByThreads() {
      return []
    },
    async importAdDaily(rows) {
      if (!store.ad_daily) seedAds()
      const list = store.ad_daily ?? (store.ad_daily = [])
      for (const r of rows) {
        const i = list.findIndex(x => x.date === r.date && x.platform === r.platform && x.campaign === r.campaign)
        const row = { ...r, note: '파일 올리기', updated_at: new Date().toISOString() } as AdDaily
        if (i >= 0) list[i] = row
        else list.push(row)
      }
      return { saved: rows.length, skipped: 0 }
    },
    async listAdDaily(from, to) {
      if (!store.ad_daily) seedAds()
      return clone((store.ad_daily ?? []).filter(r => r.date >= from && r.date <= to))
    },
    async lastAdDailyDate() {
      if (!store.ad_daily) seedAds()
      return (store.ad_daily ?? []).reduce<string | null>((a, r) => (!a || r.date > a ? r.date : a), null)
    },
    async listAdCampaigns() {
      if (!store.ad_campaigns) seedAds()
      return clone(store.ad_campaigns ?? [])
    },
    async listAdCreatives() {
      if (!store.ad_creatives) seedAdInsights()
      return clone(store.ad_creatives ?? [])
    },
    async listAdReports() {
      if (!store.ad_reports) seedAdInsights()
      return clone(store.ad_reports ?? []).sort((a, b) => b.report_date.localeCompare(a.report_date))
    },
    async listSeoChecks() {
      if (!store.seo_checks) {
        const today = todayKey()
        const last = addDays(today, -7)
        const c = (checked_on: string, kind: SeoCheck['kind'], item: string, score: number, value: string, target: string, note: string | null = null): SeoCheck => ({
          checked_on, kind, item, score, status: score >= 70 ? '양호' : score >= 40 ? '주의' : '미흡', value, target, note, source: '체험용 예시', updated_at: now(),
        })
        store.seo_checks = [
          c(today, 'SEO', '구글 색인 페이지 수', 72, '38쪽', '50쪽 이상'),
          c(today, 'SEO', '핵심 키워드 순위 (팝업 제작 · 전시 부스 · 공간 디자인)', 45, '평균 18위', '10위 안'),
          c(today, 'SEO', '사이트 속도 (LCP · Core Web Vitals)', 80, '2.1초', '2.5초 이하'),
          c(today, 'SEO', '네이버 검색 노출 (블로그 · 플레이스 · 사이트)', 55, '블로그 상위 2건', '상위 5건'),
          c(today, 'SEO', '[SEO] 새 게시물 점검 (제목 · 설명 · 제작 메모)', 60, '오늘 새 글 4개 · 최근 30일 점검 20개 중 문제 6개', '문제 0개',
            '개선: ' + ['예시 공간 하나', '예시 공간 둘', '예시 공간 셋', '예시 공간 넷', '예시 공간 다섯', '예시 공간 여섯'].map((n, i) => `${n} : 팝업스토어 대관 공간 추천ㅣ팝업 장소 | — 제작 메모 · 자리 표시가 그대로 보임 — 제목 · 요약에서 지우기 (https://example.com/space/?idx=${100 + i}&bmode=view)`).join('\n· ')),
          c(today, 'AEO', 'FAQ 구조화 (FAQPage · HowTo 스키마)', 30, '없음', '주요 페이지 5곳'),
          c(today, 'AEO', '구글 AI 오버뷰 · 추천 스니펫 노출', 20, '0건', '3건 이상'),
          c(today, 'GEO', 'ChatGPT 브랜드 언급 (팝업 제작 업체 추천)', 35, '10회 중 2회', '10회 중 5회 이상'),
          c(today, 'GEO', 'Gemini 인용', 25, '10회 중 1회', '10회 중 4회 이상'),
          c(today, 'GEO', 'AI 크롤러 허용 (robots.txt · llms.txt)', 60, 'robots 허용 · llms.txt 없음', '둘 다 갖춤'),
          { ...c(today, 'AEO', 'Q01 성수 팝업스토어 일정', 0, '네이버 12위 · 구글 확인 안 됨 · 빙 8.4위', 'thewklyn.com', '개선: 이 질문을 제목으로 쓰고 첫 문단에 바로 답하는 글을 하나 두기'), score: null, status: '주의', source: '자동 점검 (서버)' },
          { ...c(today, 'GEO', 'Q14 이태원 팝업 공간 대관', 0, '네이버 확인 안 됨 · 구글 확인 안 됨 · 빙 확인 안 됨', 'thewklyn.com'), score: null, status: '미측정', source: '자동 점검 (서버)' },
          c(last, 'SEO', '구글 색인 페이지 수', 65, '34쪽', '50쪽 이상'),
          c(last, 'SEO', '핵심 키워드 순위 (팝업 제작 · 전시 부스 · 공간 디자인)', 40, '평균 21위', '10위 안'),
          c(last, 'GEO', 'ChatGPT 브랜드 언급 (팝업 제작 업체 추천)', 25, '10회 중 1회', '10회 중 5회 이상'),
        ]
        persist()
      }
      return clone(store.seo_checks ?? []).sort((a, b) => b.checked_on.localeCompare(a.checked_on))
    },
    async seoAutoCheckNow() { throw new ApiError('체험 모드에서는 홈페이지를 점검할 수 없습니다.') },
    async seoAutoImprove() { throw new ApiError('체험 모드에서는 검색 노출 AI 에게 맡길 수 없습니다.') },
    async seoImprovePlans() { return [] },
    async listReportTemplates() {
      if (!store.report_templates) {
        store.report_templates = [{ id: uid(), name: '거래처 리서치 보고서 (기본)', body: DEFAULT_REPORT_BODY, is_default: true, created_by: null, created_at: now(), updated_at: now() }]
        persist()
      }
      return clone([...store.report_templates].sort((a, b) => Number(b.is_default) - Number(a.is_default) || b.updated_at.localeCompare(a.updated_at)))
    },
    async saveReportTemplate(t) {
      const list = (store.report_templates ??= [])
      if (t.is_default) for (const x of list) if (x.id !== t.id) x.is_default = false
      return upsert<'report_templates', ReportTemplate>('report_templates', t, () => ({ ...base(), name: '', body: '', is_default: false }) as unknown as ReportTemplate)
    },
    async deleteReportTemplate(id) {
      del('report_templates', id, () => isAdmin() || (store.report_templates ?? []).some(x => x.id === id && x.created_by === me))
    },
    async deleteResearch(id) {
      const self = requireMe()
      del('research_items', id, () => isAdmin() || store.research_items.some(x => x.id === id && x.created_by === self))
    },
    async listBrandContacts() {
      return clone([...store.brand_contacts].sort((a, b) => b.created_at.localeCompare(a.created_at)))
    },
    async saveBrandContact(c) {
      requireMe()
      const email = c.email?.trim().toLowerCase()
      if (email !== undefined) {
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new ApiError('이메일 형식을 확인해 주세요.')
        if (store.brand_contacts.some(x => x.email.toLowerCase() === email && x.id !== c.id)) throw new ApiError('이미 등록된 이메일입니다.')
      }
      const prev = c.id ? store.brand_contacts.find(x => x.id === c.id) : undefined
      const patch: Partial<BrandContact> = { ...c, ...(email !== undefined ? { email } : {}) }
      if (c.opt_out !== undefined && c.opt_out !== prev?.opt_out) patch.opt_out_at = c.opt_out ? now() : null
      return upsert<'brand_contacts', BrandContact>('brand_contacts', patch, () => ({ ...base(), brand_name: '', contact_name: null, title: null, email: '', phone: null, source_type: '기타', source_url: null, source_note: null, status: '신규', opt_out: false, opt_out_at: null, client_id: null, research_item_id: null, last_contacted_at: null, memo: null, tags: [], collected_by_agent: null }) as unknown as BrandContact)
    },
    async deleteBrandContact(id) {
      requireAdmin()
      del('brand_contacts', id)
    },
    async importBrandContacts(rows) {
      requireMe()
      const res: ImportResult = { created: 0, merged: 0, skipped: 0 }
      for (const r of rows) {
        const email = r.email?.trim().toLowerCase()
        if (!email || !r.brand_name?.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
          res.skipped++
          continue
        }
        const prev = store.brand_contacts.find(x => x.email.toLowerCase() === email)
        if (prev) {
          for (const k of ['contact_name', 'title', 'phone', 'source_url', 'source_note', 'memo'] as const) if (!prev[k] && r[k]) (prev as unknown as Record<string, unknown>)[k] = r[k]
          prev.updated_at = now()
          res.merged++
        } else {
          store.brand_contacts.push({ id: uid(), brand_name: r.brand_name.trim(), contact_name: r.contact_name ?? null, title: r.title ?? null, email, phone: r.phone ?? null, source_type: r.source_type ?? '기타', source_url: r.source_url ?? null, source_note: r.source_note ?? null, status: '신규', opt_out: false, opt_out_at: null, client_id: null, research_item_id: null, last_contacted_at: null, memo: r.memo ?? null, tags: [], collected_by_agent: null, created_by: me, created_at: now(), updated_at: now() })
          res.created++
        }
      }
      persist()
      emit('brand_contacts')
      return res
    },
    async listTemplates() {
      return clone([...store.email_templates].sort((a, b) => a.name.localeCompare(b.name, 'ko')))
    },
    async saveTemplate(t) {
      requireMe()
      if (t.name && store.email_templates.some(x => x.name === t.name && x.id !== t.id)) throw new ApiError('이미 같은 이름이 있습니다.')
      return upsert<'email_templates', EmailTemplate>('email_templates', t, () => ({ ...base(), name: '', subject: '', body: '', is_ad: true }) as EmailTemplate)
    },
    async deleteTemplate(id) {
      const self = requireMe()
      del('email_templates', id, () => isAdmin() || store.email_templates.some(x => x.id === id && x.created_by === self))
    },

    async listNotifications(limit = 40) {
      const self = requireMe()
      runReminders()
      const today = todayKey()
      if (store.digest_date !== today) {
        store.digest_date = today
        const due = store.payments.filter(x => x.direction === '지급' && !x.is_estimate && (x.status === '예정' || x.status === '대기') && x.due_date && x.due_date <= today)
        const late = store.payments.filter(x => x.direction === '수금' && !x.is_estimate && x.status !== '완료' && x.status !== '취소' && x.due_date && x.due_date < today)
        for (const a of adminsExcept(null)) {
          if (due.length) notify(a.id, '결제', `지급 예정 ${due.length}건`, `합계 ${due.reduce((n, x) => n + x.amount, 0).toLocaleString('ko-KR')}원 · 지급예정일이 오늘이거나 지났어요`, '/projects?view=payments')
          if (late.length) notify(a.id, '결제', `미수금 ${late.length}건`, `합계 ${late.reduce((n, x) => n + x.amount, 0).toLocaleString('ko-KR')}원 · 입금 예정일이 지났어요`, '/projects?view=payments&dir=수금')
        }
        persist()
      }
      return clone(store.notifications.filter(n => n.user_id === self).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit))
    },
    async markNotificationsRead(ids) {
      const self = requireMe()
      for (const n of store.notifications) if (n.user_id === self && !n.read_at && (ids === 'all' || ids.includes(n.id))) n.read_at = now()
      persist()
      emit('notifications')
      void meProfile
    },
    async punchAttendance(kind) {
      const self = requireMe()
      const day = todayKey()
      store.attendance = store.attendance ?? []
      const row = store.attendance.find(a => a.user_id === self && a.day === day)
      if (kind === '퇴근') {
        if (!row) throw new ApiError('오늘 출근 확인 기록이 없습니다. 먼저 출근을 확인해 주세요.')
        row.checkout_at = now()
      } else if (row) row.checkin_at = row.checkin_at ?? now()
      else store.attendance.push({ user_id: self, day, first_at: now(), last_at: now(), checkin_at: now(), kind })
      const p = store.profiles.find(x => x.id === self)
      if (p) p.today_status = (kind === '현장 직출' ? '외근' : kind) as typeof p.today_status
      persist()
      emit('attendance')
      emit('profiles')
      return { kind, at: now() }
    },
    async touchAttendance(source) {
      const self = requireMe()
      const day = todayKey()
      const logs = (store.access_log ??= [])
      let log = logs.find(a => a.user_id === self && a.day === day && a.source === source)
      if (!log) logs.push((log = { user_id: self, day, source, first_at: now(), last_at: now() }))
      else log.last_at = now()
      log.ip = DEMO_IP
      const dev = source === 'desktop' ? desktop()?.deviceId : undefined
      const mine = (store.devices ??= []).filter(d => d.user_id === self)
      if (dev && officeOk(DEMO_IP) && !mine.length) store.devices.push({ user_id: self, device_id: dev, label: '처음 출근한 회사 PC', created_at: now(), last_seen: now() })
      const deviceOk = !dev || !mine.length || mine.some(d => d.device_id === dev)
      if ((store.desktop_only && source !== 'desktop') || !officeOk(DEMO_IP) || !deviceOk) {
        persist()
        emit('access_log')
        return
      }
      const list = (store.attendance ??= [])
      const row = list.find(a => a.user_id === self && a.day === day)
      if (!row) {
        list.push({ user_id: self, day, first_at: now(), last_at: now() })
        const p = store.profiles.find(x => x.id === self)
        if (p && p.today_status !== '출근' && (!p.status_updated_at || toDateKey(p.status_updated_at) < day)) {
          p.today_status = '출근'
          p.status_updated_at = now()
          emit('profiles')
        }
      } else if (Date.now() - new Date(row.last_at).getTime() > 60_000) row.last_at = now()
      else return
      persist()
      emit('attendance')
    },
    async listAttendance(day) {
      requireMe()
      return clone((store.attendance ?? []).filter(a => a.day === day))
    },
    async listWeeklyReports(weekStart) {
      requireMe()
      return clone((store.weekly_reports ?? []).filter(r => r.week_start === weekStart))
    },
    async saveWeeklyReport(r) {
      const self = requireMe()
      const list = (store.weekly_reports ??= [])
      let row = list.find(x => x.user_id === self && x.week_start === r.week_start)
      if (!row) {
        row = { id: uid(), user_id: self, week_start: r.week_start, summary: null, next_plan: null, submitted_at: null, created_at: now(), updated_at: now() }
        list.push(row)
      }
      row.summary = r.summary
      row.next_plan = r.next_plan
      row.updated_at = now()
      persist()
      emit('weekly_reports')
      return clone(row)
    },
    async listNotes() {
      const self = requireMe()
      return clone((store.notes ?? []).filter(n => n.user_id === self).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at)))
    },
    async saveNote(n) {
      const self = requireMe()
      const list = (store.notes ??= [])
      let row = n.id ? list.find(x => x.id === n.id && x.user_id === self) : undefined
      if (n.id && !row) throw new ApiError('메모를 찾을 수 없습니다.')
      if (!row) {
        row = { id: uid(), user_id: self, content: '', pinned: false, created_at: now(), updated_at: now() }
        list.push(row)
      }
      row.content = n.content
      if (n.pinned !== undefined) row.pinned = n.pinned
      row.updated_at = now()
      persist()
      emit('notes')
      return clone(row)
    },
    async deleteNote(id) {
      const self = requireMe()
      store.notes = (store.notes ?? []).filter(n => !(n.id === id && n.user_id === self))
      persist()
      emit('notes')
    },
    async listAccessLog(day) {
      requireMe()
      return clone((store.access_log ?? []).filter(a => a.day === day))
    },
    async getDesktopOnly() {
      return !!store.desktop_only
    },
    async setDesktopOnly(on) {
      requireAdmin()
      store.desktop_only = on
      persist()
      emit('app_settings')
    },
    async listLeave() {
      const self = requireMe()
      // 운영과 같게: 본인 · 관리자는 전부, 다른 사람 휴가는 승인된 것만 날짜로 가려서
      const all = [...(store.leave_records ?? [])].sort((a, b) => b.start_date.localeCompare(a.start_date))
      if (isAdmin()) return clone(all)
      return clone(all.filter(l => l.profile_id === self || l.status === '승인').map(l => (l.profile_id === self ? l : { ...l, kind: l.kind === '반차' ? '반차' : '기타', reason: null, days: 0, masked: true })))
    },
    async createLeave(r) {
      const self = requireMe()
      const status = r.status ?? '신청'
      // 지난 휴가는 본인이 바로 승인(완료)으로 기록 가능 (0098)
      if (!isAdmin() && (r.profile_id !== self || (status !== '신청' && !(status === '승인' && r.end_date < todayKey())))) throw new ApiError('권한이 없습니다.')
      if (r.start_date > r.end_date) throw new ApiError('시작일이 종료일보다 늦습니다.')
      if (r.kind === '반차' && (r.days !== 0.5 || r.start_date !== r.end_date)) throw new ApiError('반차는 하루 0.5일입니다.')
      const row: LeaveRecord = { id: uid(), ...r, reason: r.reason ?? null, status, decided_by: status === '신청' ? null : self, decided_at: status === '신청' ? null : now(), created_by: self, created_at: now() }
      ;(store.leave_records ??= []).push(row)
      if (status === '신청') for (const a of store.profiles.filter(p => p.role === 'admin' && p.active && p.id !== r.profile_id)) notify(a.id, '승인', `휴가 신청 · ${nameOf(r.profile_id)} ${r.kind}`, `${r.start_date.slice(5).replace('-', '.')} · ${r.days}일`, '/team?view=leave')
      persist()
      emit('leave_records')
    },
    async decideLeave(id, status) {
      requireAdmin()
      const r = (store.leave_records ?? []).find(x => x.id === id)
      if (!r) throw new ApiError('휴가 기록을 찾을 수 없습니다.')
      r.status = status
      r.decided_by = me
      r.decided_at = now()
      if (r.profile_id !== me) notify(r.profile_id, '승인', `휴가 ${status} · ${r.kind}`, `${r.start_date.slice(5).replace('-', '.')} · ${r.days}일`, '/team?view=leave')
      persist()
      emit('leave_records')
    },
    async deleteLeave(id) {
      const self = requireMe()
      const r = (store.leave_records ?? []).find(x => x.id === id)
      if (!r || (!isAdmin() && (r.profile_id !== self || !(r.status === '신청' || (r.created_by === self && r.end_date < todayKey()))))) throw new ApiError('권한이 없습니다.')
      store.leave_records = (store.leave_records ?? []).filter(x => x.id !== id)
      persist()
      emit('leave_records')
    },
    async listAgentInstructions(id) {
      requireMe()
      return clone([...(store.agent_instructions ?? [])].filter(row => !id || row.id === id).sort((a, b) => b.created_at.localeCompare(a.created_at)))
    },
    async instructAgent(agentId, instruction) {
      const self = requireMe()
      if (!store.profiles.some(p => p.id === agentId && p.is_agent && p.active)) throw new ApiError('AI 팀원에게만 지시할 수 있습니다.')
      const id = uid()
      ;(store.agent_instructions ??= []).push({ id, agent_id: agentId, instruction, status: '대기', response: null, created_by: self, created_at: now(), responded_at: null })
      persist()
      emit('agent_instructions')
      // 체험 모드: 잠시 뒤 예시 답변
      const rule = demoRule(instruction)
      setTimeout(async () => {
        const r = (store.agent_instructions ?? []).find(x => x.id === id)
        if (!r || r.status !== '대기') return
        Object.assign(r, { status: '완료', response: await rule ?? `(체험 모드 예시 답변) "${instruction.slice(0, 60)}" 확인했습니다. 실제 인트라넷에서는 총괄이 바로 처리하고 여기에 답을 씁니다.`, responded_at: now() })
        persist()
        emit('agent_instructions')
      }, 1500)
      return id
    },
    async deleteAgentInstruction(id) {
      const self = requireMe()
      const r = (store.agent_instructions ?? []).find(x => x.id === id)
      if (!r || (!isAdmin() && (r.created_by !== self || r.status !== '대기'))) throw new ApiError('권한이 없습니다.')
      store.agent_instructions = (store.agent_instructions ?? []).filter(x => x.id !== id)
      persist()
      emit('agent_instructions')
    },
    async listAgentActions() {
      requireMe()
      return []
    },
    async listDepartments() {
      requireMe()
      if (!store.departments) {
        const id = (n: string) => store.profiles.find(p => p.name === n)?.id
        const d = (name: string, duties: string, lead: string, members: string[], groups: string[], sort: number): Department => ({ id: uid(), name, duties, lead_id: id(lead) ?? null, member_ids: members.map(id).filter((x): x is string => !!x), agent_groups: groups, sort, updated_at: now() })
        const names = store.profiles.filter(p => p.active).map(p => p.name)
        store.departments = [
          d('경영지원', '회사 운영 · 계약 · 결제 결정\n재무 · 거래처 관리', names[0], names.slice(0, 1).concat(store.profiles.filter(p => p.is_agent).map(p => p.name)), ['ERP', '보고'], 1),
          d('공간 기획 · 디자인', '제안서 · PT\n공간 기획 · 도면', names[1], names.slice(1, 3), [], 2),
          d('마케팅 · 콘텐츠', '인스타그램 · 광고 · 리서치', names[3] ?? names[1], names.slice(3), ['광고', '콘텐츠'], 3),
        ]
        persist()
      }
      return clone(store.departments).sort((a, b) => a.sort - b.sort)
    },
    async saveDepartment(d) {
      requireAdmin()
      const list = (store.departments ??= [])
      const row = d.id ? list.find(x => x.id === d.id) : undefined
      const next: Department = { id: row?.id ?? uid(), name: d.name, duties: d.duties ?? null, lead_id: d.lead_id ?? null, member_ids: d.member_ids ?? [], agent_groups: d.agent_groups ?? [], sort: d.sort ?? 0, updated_at: now() }
      if (row) Object.assign(row, next)
      else list.push(next)
      persist()
      emit('departments')
    },
    async deleteDepartment(id) {
      requireAdmin()
      store.departments = (store.departments ?? []).filter(d => d.id !== id)
      persist()
      emit('departments')
    },
    async listWorkPlans(fromDay) {
      const self = requireMe()
      return clone((store.work_plans ?? []).filter(p => p.day >= fromDay && (isAdmin() || p.user_id === self))).sort((a, b) => a.day.localeCompare(b.day))
    },
    async requestWorkPlan(p) {
      const self = requireMe()
      if (p.day < todayKey() && p.kind !== '외근') throw new ApiError('지난 날짜는 외근만 신청할 수 있습니다.')
      const list = (store.work_plans ??= [])
      if (list.some(x => x.user_id === self && x.day === p.day)) throw new ApiError('그날은 이미 신청했습니다.')
      const deadline = store.rules?.planDeadline ?? '18:00'
      const nowKst = new Date(Date.now() + 9 * 3600_000).toISOString()
      const late = p.kind !== '외근' && (nowKst.slice(0, 10) >= p.day || (nowKst.slice(0, 10) === addDays(p.day, -1) && nowKst.slice(11, 16) > deadline))
      list.push({ id: uid(), user_id: self, day: p.day, kind: p.kind, place: p.place || null, reason: p.reason || null, status: '대기', decided_by: null, decided_at: null, created_at: now(), late, task_id: null })
      persist()
      emit('work_plans')
    },
    async cancelWorkPlan(id) {
      const self = requireMe()
      store.work_plans = (store.work_plans ?? []).filter(p => !(p.id === id && (isAdmin() || (p.user_id === self && p.status === '대기'))))
      persist()
      emit('work_plans')
    },
    async decideWorkPlan(id, status) {
      const self = requireAdmin()
      const p = (store.work_plans ?? []).find(x => x.id === id)
      if (!p) throw new ApiError('신청을 찾을 수 없습니다.')
      Object.assign(p, { status, decided_by: self, decided_at: now() })
      if (status === '승인') for (const c of store.checkins ?? []) if (c.user_id === p.user_id && c.day === p.day && c.status === '대기') Object.assign(c, { status: '승인', plan_id: p.id, decided_by: self, decided_at: now() })
      persist()
      emit('work_plans')
    },
    async listCheckins(day) {
      const self = requireMe()
      return clone((store.checkins ?? []).filter(c => c.day === day && (isAdmin() || c.user_id === self)))
    },
    async mobileCheckIn(c) {
      const self = requireMe()
      const day = todayKey()
      const list = (store.checkins ??= [])
      const had = list.find(x => x.user_id === self && x.day === day)
      if (had) return { status: had.status, already: true }
      const plan = (store.work_plans ?? []).find(p => p.user_id === self && p.day === day && p.status === '승인')
      if (!plan) throw new ApiError('오늘 승인된 외근 · 재택 신청이 없습니다. 신청 후 승인되면 출근 체크할 수 있습니다.')
      const status = '승인' as const
      list.push({ id: uid(), user_id: self, day, at: now(), kind: plan.kind, plan_id: plan?.id ?? null, status, lat: c.lat ?? null, lng: c.lng ?? null, accuracy_m: c.accuracy == null ? null : Math.round(c.accuracy), note: c.note || null, decided_by: null, decided_at: plan ? now() : null })
      const att = (store.attendance ??= [])
      if (!att.some(a => a.user_id === self && a.day === day)) att.push({ user_id: self, day, first_at: now(), last_at: now() })
      const me = store.profiles.find(p => p.id === self)
      if (me) me.today_status = plan.kind === '재택' ? '재택' : '외근'
      persist()
      emit('attendance')
      emit('profiles')
      return { status, already: false }
    },
    async decideCheckin(id, status) {
      const self = requireAdmin()
      const c = (store.checkins ?? []).find(x => x.id === id)
      if (!c) throw new ApiError('기록을 찾을 수 없습니다.')
      Object.assign(c, { status, decided_by: self, decided_at: now() })
      persist()
      emit('attendance')
    },
    async getAttendanceRules() {
      return clone(store.rules ?? { workStart: '10:00', planDeadline: '18:00' })
    },
    async setAttendanceRule(key, value) {
      requireAdmin()
      if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value)) throw new ApiError('시각은 HH:MM 형식이어야 합니다.')
      const r = (store.rules ??= { workStart: '10:00', planDeadline: '18:00' })
      if (key === 'work_start') r.workStart = value
      else r.planDeadline = value
      persist()
      emit('app_settings')
    },
    async getAccessInfo() {
      const list = store.office_ips ?? []
      return { ip: DEMO_IP, office: officeOk(DEMO_IP), officeIps: isAdmin() ? clone(list) : null, configured: list.length > 0 }
    },
    async setOfficeIps(ips) {
      requireAdmin()
      for (const x of ips) if (!IP_RE.test(x)) throw new ApiError(`IP 형식이 올바르지 않습니다: ${x}`)
      store.office_ips = [...new Set(ips)]
      persist()
      emit('app_settings')
    },
    async listRecentDesktopIps() {
      requireAdmin()
      return groupIps((store.access_log ?? []).filter(a => a.source === 'desktop' && a.ip).map(a => ({ user_id: a.user_id, day: a.day, ip: a.ip!, last_at: a.last_at })))
    },
    async listAttendanceDevices() {
      const self = requireMe()
      return clone((store.devices ?? []).filter(d => isAdmin() || d.user_id === self))
    },
    async deleteAttendanceDevice(userId, deviceId) {
      requireAdmin()
      store.devices = (store.devices ?? []).filter(d => !(d.user_id === userId && d.device_id === deviceId))
      persist()
      emit('attendance')
    },
    async getDriveFolders() {
      requireMe()
      return clone(store.drive_folders ?? [])
    },
    // 데모: 회사 구글 계정 연결 없음 (브라우저 로그인 방식으로만 동작)
    async driveStatus() {
      return { clientId: !!store.google_client_id, secret: false, connected: false, account: null }
    },
    async driveConnect() {
      throw new ApiError('데모에서는 회사 구글 계정을 연결할 수 없습니다.')
    },
    async driveEnsure() {
      return null
    },
    async driveEnsureAll() {
      throw new ApiError('데모에서는 회사 구글 계정을 연결할 수 없습니다.')
    },
    async getGoogleClientId() {
      return store.google_client_id ?? null
    },
    // 데모: 서버 자동 동기화 없음
    async driveAccessToken() {
      return null
    },
    // 체험 모드: 지어낸 [시험] 메일 셋 — 붙은 까닭이 보이게
    async listProjectMails(projectId) {
      const row = (n: number, subject: string, link_how: string, link_why: string | null): MailItem => ({ id: `demo-mail-${n}`, thread_id: `demo-thread-${n}`, from_name: '[시험] 정민지', from_addr: 'manager@objetlab.example', to_addr: 'office@example.com', subject, snippet: '', sent_at: at(-n, '14:20'), labels: [], has_attachment: false, attachments: [], project_ids: [projectId], client_id: null, link_how, link_why })
      return [...demoSentMails.filter(m => !projectId || m.project_ids.includes(projectId)), row(1, '[시험] 도면 보내드립니다', 'name', '오브제랩, 도면'), row(2, '[시험] 견적 문의', 'contact', '프로젝트 연락처'), row(3, '[시험] 현장 일정', 'person', null)]
    },
    async setMailProject() {
      return 0
    },
    async searchMailsToLink() {
      return []
    },
    // 안 붙은 메일: 체험 모드에는 메일이 없으므로 지어낸 [시험] 상대 둘 (새로 고치면 처음으로)
    async listUnlinkedSenders(days) {
      const ignored = new Set(demoSenderRules.filter(r => r.action !== 'none').map(r => r.addr))
      const all: UnlinkedSender[] = [
        { addr: 'manager@objetlab.example', name: '[시험] 정민지', n: 6, n_all: 9, last_at: at(-1, '14:20'), subjects: ['RE: 철수 일정 확인 부탁드립니다', '철수 일정 확인 부탁드립니다', '현장 사진 보내드립니다', '세금계산서 발행 요청'], client_name: '오브제랩', suggest_project: store.projects[0]?.id ?? null, suggest_n: 4, maybe: store.projects.slice(0, 2).map(p => p.id) },
        { addr: 'news@letter.example', name: '[시험] 주간 뉴스레터', n: 4, n_all: 12, last_at: at(-2, '09:00'), subjects: ['이번 주 팝업 소식', '12월 둘째 주 소식'], client_name: null, suggest_project: null, suggest_n: null, maybe: [] },
      ]
      return all.filter(s => !ignored.has(s.addr)).map(s => ({ ...s, n: days <= 30 ? Math.min(s.n, 3) : s.n }))
    },
    async listSenderRules() {
      return demoSenderRules.filter(r => r.action !== 'none').map(r => ({ ...r }))
    },
    async setSenderRule(addr, action, projectId) {
      const self = requireMe()
      if (action === 'project' && !projectId) throw new ApiError('프로젝트를 골라 주세요.')
      demoSenderRules = [...demoSenderRules.filter(r => r.addr !== addr), { addr, action, project_id: action === 'project' ? projectId ?? null : null, updated_at: now(), created_by: self }]
      return action === 'project' ? 6 : 0
    },
    // 데모: 드라이브 연결 없음 → 올리기 안 됨
    async listMailFiles() {
      return []
    },
    // 체험 모드 슬랙: 연결된 것처럼 채널 · 대화 예시를 보여 줌 (실제 슬랙 · 드라이브에는 가지 않음)
    async listKakao(projectId) {
      return {
        imports: clone((store.kakaoImports ?? []).filter(x => x.project_id === projectId).sort((a, b) => b.created_at.localeCompare(a.created_at))),
        messages: clone((store.kakaoMessages ?? []).filter(x => x.project_id === projectId).sort((a, b) => b.sent_at.localeCompare(a.sent_at))),
      }
    },
    async importKakao(projectId, r) {
      const self = requireMe()
      const imp: KakaoImport = { id: uid(), project_id: projectId, title: r.title, file_name: r.file_name, files: r.files, message_count: 0, created_by: self, created_at: now() }
      const list = (store.kakaoMessages ??= [])
      let added = 0
      for (const m of r.messages) {
        if (list.some(x => x.project_id === projectId && x.hash === m.hash)) continue
        list.push({ ...m, id: uid(), project_id: projectId, import_id: imp.id })
        added++
      }
      imp.message_count = added
      if (added || r.files.length) (store.kakaoImports ??= []).push(imp)
      persist()
      return { added, total: r.messages.length }
    },
    async deleteKakaoImport(id) {
      requireMe()
      store.kakaoImports = (store.kakaoImports ?? []).filter(x => x.id !== id)
      store.kakaoMessages = (store.kakaoMessages ?? []).filter(x => x.import_id !== id)
      persist()
    },
    async slackStatus() {
      return { connected: true, team: 'THE WKLY (체험)', bot: 'wkly-intranet' }
    },
    async slackSetToken() {
      return { connected: true, team: 'THE WKLY (체험)' }
    },
    async slackChannels() {
      return [
        { id: 'C01', name: 'proj-한남-플래그십', is_private: false, is_member: true },
        { id: 'C02', name: 'proj-성수-팝업', is_private: false, is_member: true },
        { id: 'C03', name: '디자인팀', is_private: true, is_member: false },
      ]
    },
    async listSlackLinks(projectId) {
      return demoSlack.links.filter(l => l.project_id === projectId)
    },
    async slackLink(projectId, ch) {
      if (!demoSlack.links.some(l => l.project_id === projectId && l.channel_id === ch.id))
        demoSlack.links.push({ id: `sl${Date.now()}`, project_id: projectId, channel_id: ch.id, channel_name: ch.name, last_ts: null, imported_count: 0, file_count: 0, last_imported_at: null })
    },
    async slackUnlink(projectId, channelId) {
      demoSlack.links = demoSlack.links.filter(l => !(l.project_id === projectId && l.channel_id === channelId))
    },
    async slackImport(projectId) {
      const links = demoSlack.links.filter(l => l.project_id === projectId)
      if (!links.length) throw new ApiError('연결된 슬랙 채널이 없습니다.')
      let n = 0
      let nf = 0
      for (const l of links) {
        if (l.last_ts) continue
        const base = Date.now() - 3 * 3600_000
        const rows: [string, string, { name: string; mime: string; size: number }[]][] = [
          ['김하늘', '현장 실측 끝났습니다. 도면이랑 사진 올려요', [{ name: '1층_평면도_실측.pdf', mime: 'application/pdf', size: 820_000 }]],
          ['이도윤', '벽체 마감재 샘플 3종 비교표입니다', [{ name: '마감재_비교.xlsx', mime: 'application/vnd.ms-excel', size: 64_000 }]],
          ['박서연', '내일 10시 클라이언트 미팅 확정됐어요. 시안 2안까지 준비 부탁드립니다.', []],
          ['김하늘', '현장 사진 추가', [{ name: 'IMG_2031.jpg', mime: 'image/jpeg', size: 2_400_000 }, { name: 'IMG_2032.jpg', mime: 'image/jpeg', size: 2_100_000 }, { name: 'IMG_2033.jpg', mime: 'image/jpeg', size: 2_300_000 }, { name: 'IMG_2034.mov', mime: 'video/quicktime', size: 18_000_000 }]],
        ]
        rows.forEach(([who, text, files], i) => {
          const ms = base + i * 40 * 60_000
          demoSlack.messages.unshift({
            id: `sm${l.channel_id}${i}`, project_id: projectId, channel_id: l.channel_id, channel_name: l.channel_name, ts: String(ms / 1000), thread_ts: null,
            user_name: who, text, posted_at: new Date(ms).toISOString(),
            // 드라이브 파일 id 는 파일마다 다름 (사진 보기가 id 로 썸네일 · 돌린 각도를 찾음)
            files: files.map((f, j) => ({ ...f, drive_url: 'https://drive.google.com/', drive_id: `demo-${l.channel_id}-${i}-${j}` })),
          })
          n++
        })
        l.last_ts = String(Date.now() / 1000)
        l.imported_count += rows.length
        const got = rows.reduce((a, r) => a + r[2].length, 0)
        l.file_count += got
        nf += got
        l.last_imported_at = new Date().toISOString()
      }
      return { messages: n, files: nf, more: false, errors: [] }
    },
    async projectTimeline(projectId, before = null) {
      // 체험 모드: 이 프로젝트 대화방의 채팅만 (슬랙 · 카톡 · 메일 · 협업방 자료는 없음)
      const rooms = new Set(store.chat_rooms.filter(r => r.project_id === projectId).map(r => r.id))
      const name = (id: string | null) => store.profiles.find(p => p.id === id)?.name ?? ''
      return store.chat_messages
        .filter(m => rooms.has(m.room_id) && (!before || m.created_at < before))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 60)
        .map(m => ({ source: '인트라넷' as const, at: m.created_at, who: name(m.user_id), body: m.content, ref: `chat:${m.room_id}:${m.id}` }))
    },
    async listSlackMessages(projectId) {
      return demoSlack.messages.filter(m => m.project_id === projectId).sort((a, b) => b.posted_at.localeCompare(a.posted_at))
    },
    async fieldUploadFolder() {
      return null
    },
    async listFieldUploads() {
      return []
    },
    async inboxUploadStart(): Promise<{ url: string; folder_id: string; kind: string }> {
      throw new Error('체험 모드에서는 드라이브에 올릴 수 없습니다.')
    },
    async inboxUploadDone() {},
    async submitDocStart(): Promise<{ url: string; folder_id: string; path: string } | null> {
      throw new Error('체험 모드에서는 드라이브에 올릴 수 없습니다.')
    },
    async submitDocDone() {
      return null
    },
    async folderUploadStart(): Promise<{ url: string; folder_id: string; path: string } | null> {
      throw new Error('체험 모드에서는 드라이브에 올릴 수 없습니다.')
    },
    async meetingUploadStart(): Promise<{ url: string; folder_id: string; path: string } | null> {
      throw new Error('체험 모드에서는 드라이브에 올릴 수 없습니다.')
    },
    async listProjectDocs(projectId) {
      // 체험 모드: 업체 견적서 바로 보기 화면을 볼 수 있게 보기 한 건
      return [{ id: 'demo-estimate-1', project_id: projectId, kind: '견적서' as const, name: '[그린테이블] 그린테이블_견적서_1차.pdf', url: 'https://example.com/demo-estimate.pdf', created_by: null, created_at: '2026-12-01T02:00:00.000Z' }]
    },
    async addProjectDoc() {
      return null
    },
    async removeProjectDoc() {},
    listProjectDocuments: async projectId => demoDocuments(projectId),
    async addProjectDocument(p) {
      const { key: _key, ...r } = p
      const same = (await this.listProjectDocuments(p.project_id)).filter(x => x.kind === p.kind && x.title === p.title)
      const top = same.every(x => x.doc_date <= p.doc_date)
      if (top) for (const x of same) demoVerEdit[x.id] = { ...demoVerEdit[x.id], is_latest: false }
      demoVerAdded.push({ ...r, id: `demo-ver-new-${demoVerAdded.length}`, amount_supply: null, status: '초안', note: null, is_latest: top, created_at: new Date().toISOString() })
      return demoVerAdded[demoVerAdded.length - 1].id
    },
    async setProjectDocumentAmount(id, n) {
      demoVerEdit[id] = { ...demoVerEdit[id], amount_supply: n }
    },
    async renameProjectDocument(ids, title) {
      const rows = (await Promise.all(store.projects.map(p => this.listProjectDocuments(p.id)))).flat()
      const own = rows.find(r => ids.includes(r.id))
      for (const id of ids) demoVerEdit[id] = { ...demoVerEdit[id], title }
      // 최신 표시를 비우면 화면이 가장 늦은(폐기하지 않은) 차수를 최신으로 봄
      for (const r of rows) if (own && r.project_id === own.project_id && r.kind === own.kind && (r.title === title || ids.includes(r.id))) demoVerEdit[r.id] = { ...demoVerEdit[r.id], is_latest: false }
    },
    async listConfirmedQuotes() {
      return (await Promise.all(store.projects.map(p => this.listProjectDocuments(p.id)))).flat().filter(r => r.kind === '견적서' && r.status === '확정')
    },
    async setProjectDocumentStatus(id, status) {
      demoVerEdit[id] = { ...demoVerEdit[id], status, confirmed_at: status === '확정' ? now() : null }
      if (status !== '확정') return
      // 새 차수가 확정되면 앞 차수의 기다리던 요청은 거둠 (DB doc_confirm_older)
      const all = store.projects.flatMap(p => demoDocuments(p.id)), doc = all.find(r => r.id === id)
      const older = all.filter(r => doc && r.project_id === doc.project_id && r.kind === doc.kind && r.title === doc.title && r.doc_date < doc.doc_date).map(r => r.id)
      for (const a of store.approvals) if (a.kind === '제출 자료' && a.status === '대기' && older.includes(String(a.target_id))) Object.assign(a, { status: '취소', decision_comment: '새 차수로 확정', updated_at: now() })
      persist()
      emit('approvals')
    },
    async listPayeeBankbooks() {
      // 체험 모드: 업체 줄 '통장' 단추를 볼 수 있게 보기 한 건
      return { 그린테이블: { url: 'https://example.com/demo-bankbook.jpg', name: '그린테이블_통장사본.jpg' } }
    },
    async setPayeeBankbook() {},
    async listEstimateShares(estimateIds) { return demoShares.list(localStorage, estimateIds) },
    async createEstimateShare(estimateId, snapshot) { return demoShares.create(localStorage, estimateId, snapshot, me) },
    async revokeEstimateShare(id) { demoShares.revoke(localStorage, id) },
    async listOrderLines(projectId) {
      return [...demoOrderLines(projectId)]
    },
    async replaceOrderLines() {},
    async saveOrderLine(row) {
      const r = row as Partial<OrderLine> & { id?: string; project_id?: string }
      const list = demoOrderLines(r.project_id ?? demoOrderProject)
      const at = list.findIndex(x => x.id === r.id)
      if (at >= 0) list[at] = { ...list[at], ...r }
      else list.push({ section: null, code: null, item: '', spec: null, unit: null, qty: null, est_price: null, est_amount: null, cost_price: null, cost_source: null, vendor_name: null, note: null, doc_id: null, sort: list.length, ordered_at: null, created_at: new Date().toISOString(), project_id: demoOrderProject, ...r, id: `demo-order-${list.length + 1}` })
    },
    async removeOrderLine(id) {
      const list = demoOrderLines(demoOrderProject)
      const at = list.findIndex(x => x.id === id)
      if (at >= 0) list.splice(at, 1)
    },
    async fieldPreviewUrls() {
      return {}
    },
    async saveFieldPreview() {},
    async fieldTurns() {
      return {}
    },
    async setFieldTurn() {},
    async fieldUploadSession() {
      return null
    },
    async siteUploadStart() {
      return null
    },
    async saveFieldUpload() {
      throw new ApiError('데모에서는 취재 자료를 올릴 수 없습니다.')
    },
    async gmailStatus() {
      return { connected: false }
    },
    async gmailRefresh() {
      return { fetched: 0, saved: 0 }
    },
    async gmailSync() {
      return { fetched: 0, saved: 0 }
    },
    async listDriveIndex(projectId) {
      // 체험 모드: 프로젝트마다 예시 폴더 · 파일 (실제는 서버가 5분마다 드라이브에서 모음)
      const out: DriveIndexFile[] = []
      const F = 'application/vnd.google-apps.folder'
      const day = (n: number) => new Date(Date.now() - n * 86400000).toISOString()
      for (const [i, p] of store.projects.filter(x => !projectId || x.id === projectId).entries()) {
        const sub: [string, [string, string, number][]][] = [
          ['02.성과물/01.도면', [['평면도_v3.pdf', 'application/pdf', 2400000], ['입면도.pdf', 'application/pdf', 1800000]]],
          ['01.협의자료/05.견적서', [['견적서_최종', 'application/vnd.google-apps.spreadsheet', 0], ['계약서.pdf', 'application/pdf', 900000]]],
          ['03.현장일보/01.현장사진/20261210', [['현장_01.jpg', 'image/jpeg', 3100000], ['현장_02.jpg', 'image/jpeg', 2900000], ['현장_03.jpg', 'image/jpeg', 3300000]]],
        ]
        sub.forEach(([folder, files], j) => {
          const fid = `demo-${p.id}-${j}`
          out.push({ id: fid, project_id: p.id, name: folder.split('/').pop()!, mime_type: F, parent_id: null, path: folder.split('/').slice(0, -1).join('/'), url: 'https://drive.google.com/drive/my-drive', icon_url: null, size: null, modified_at: day(i + j), modified_by: null })
          files.forEach(([name, mime, size], k) =>
            out.push({ id: `${fid}-${k}`, project_id: p.id, name, mime_type: mime, parent_id: fid, path: folder, url: `https://drive.google.com/file/d/demo${j}${k}xxxxxxxx/view`, icon_url: null, size: size || null, modified_at: day(i + j + k * 0.3), modified_by: null }),
          )
        })
        // 제출 · 계약 자료 칸: 아직 차수로 정리하지 않은 지난 견적서 · 형식만 다른 제안서 (지어낸 이름 · 2026-12-31)
        if (p.name.includes('오브제'))
          for (const [k, [path, name]] of ([
            ['01.협의자료/05.견적서/old', '[아트리어] 오브제 위크 야간 공사 견적서_20261215.pdf'], ['01.협의자료/05.견적서', '[아트리어] 오브제 위크 야간 공사 견적서_20261218.pdf'], ['01.협의자료/05.견적서', '[아트리어] 오브제 위크 야간 공사 견적서_20261218.xlsx'],
            ['01.협의자료/02.발신/20261221', '오브제 위크 운영 제안서 2차.pptx'], ['01.협의자료/02.발신/20261221 - 디자인 시안', '오브제 위크 입구 시안_2안.pdf'], ['01.협의자료/02.발신/20261222', '오브제 위크 운영 일정표.pdf'],
          ] as [string, string][]).entries())
            out.push({ id: `demosubmit${k}xxxxxx`, project_id: p.id, name, mime_type: 'application/pdf', parent_id: null, path, url: `https://drive.google.com/file/d/demosubmit${k}xxxxxx/view`, icon_url: null, size: 900000, modified_at: day(12 - k), modified_by: null })
        out.push({ id: `demo-${p.id}-brief`, project_id: p.id, name: `${p.name} 기획안`, mime_type: 'application/vnd.google-apps.document', parent_id: null, path: null, url: 'https://drive.google.com/drive/my-drive', icon_url: null, size: null, modified_at: day(i), modified_by: null })
      }
      return out.sort((a, b) => (b.modified_at ?? '').localeCompare(a.modified_at ?? ''))
    },
    driveIndexCut: () => false,
    async projectFolders(projectId) {
      const rows = new Map<string, FolderCount>()
      for (const f of await this.listDriveIndex(projectId)) {
        const [a = '', b = ''] = (f.path ?? '').replace(/ /g, '').split('/'), dir = f.mime_type === 'application/vnd.google-apps.folder'
        if (dir && b) continue
        const own = f.name.replace(/ /g, ''), [x, y] = dir ? (a ? [a, own] : [own, '']) : [a, b]
        const r = rows.get(`${x}/${y}`) ?? { a: x, b: y, files: 0, own: 0, docs: 0, latest: null, folder: null }
        if (dir) r.folder = f.id
        else { r.files++; r.own++; if (!/^(image|video)\//.test(f.mime_type ?? '')) r.docs++; if ((f.modified_at ?? '') > (r.latest ?? '')) r.latest = f.modified_at }
        rows.set(`${x}/${y}`, r)
      }
      return { mail: 0, rows: [...rows.values()] }
    },
    async projectFolderFiles(projectId, keys, only) {
      return (await this.listDriveIndex(projectId)).filter(f => {
        const [a = '', b = ''] = (f.path ?? '').replace(/ /g, '').split('/')
        return f.mime_type !== 'application/vnd.google-apps.folder' && keys.includes(`${a}/${b}`) && (only !== 'docs' || !/^(image|video)\//.test(f.mime_type ?? ''))
      })
    },
    async listSiteFolders(projectId) { return indexFolderRows(await this.listDriveIndex(projectId)) },
    async listFolderMedia(projectId, folderId) { return (await this.listDriveIndex(projectId)).filter(f => f.parent_id === folderId) },
    async findDriveIndex(projectId, words) {
      return (await this.listDriveIndex(projectId)).filter(f => hasWords([f.path, f.name, f.modified_by], words))
    },
    async searchDrive(words) {
      if (words.trim().length < 2) return []
      const nameOf = (id: string) => { const p = store.projects.find(x => x.id === id); return [p?.name, p?.code, store.clients.find(c => c.id === p?.client_id)?.name] }
      const one = searchWords(words).length < 2
      return (await this.listDriveIndex()).filter(f => f.mime_type !== 'application/vnd.google-apps.folder')
        .map(f => ({ f, s: Math.max(searchScore([f.name], words), one ? 0 : Math.min(1.2, searchScore([f.name, f.path], words, nameOf(f.project_id)))) }))
        .filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 40).map(x => x.f)
    },
    async driveSync() {
      throw new ApiError('데모에서는 회사 구글 계정을 연결할 수 없습니다.')
    },
    async setGoogleClientId(id) {
      requireAdmin()
      store.google_client_id = id
      persist()
      emit('app_settings')
    },
    async setDriveFolders(list) {
      requireAdmin()
      if (list.some(f => !f.name.trim() || !/^https:\/\/(drive|docs)\.google\.com\//.test(f.url))) throw new ApiError('폴더 이름과 구글 드라이브 주소(https://drive.google.com/…)를 확인해 주세요.')
      store.drive_folders = list
      persist()
      emit('app_settings')
    },
    async getSearchCx() {
      return store.search_cx ?? null
    },
    async setSearchCx(cx) {
      requireAdmin()
      if (cx && !/^[A-Za-z0-9:_-]{5,80}$/.test(cx)) throw new ApiError('검색엔진 ID 형식이 올바르지 않습니다.')
      store.search_cx = cx
      persist()
      emit('app_settings')
    },
    async attendanceMonthSummary(month) {
      requireAdmin()
      const start = store.rules?.workStart ?? '10:00'
      const att = (store.attendance ?? []).filter(a => a.day.startsWith(month))
      const kst = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(11, 16)
      return store.profiles
        .filter(p => p.active && !p.is_agent)
        .map(p => {
          const mine = att.filter(a => a.user_id === p.id)
          return {
            user_id: p.id,
            name: p.name,
            work_days: mine.length,
            late_days: mine.filter(a => kst(a.first_at) > start).length,
            mobile_days: (store.checkins ?? []).filter(c => c.user_id === p.id && c.day.startsWith(month)).length,
            field_days: (store.work_plans ?? []).filter(w => w.user_id === p.id && w.day.startsWith(month) && w.status === '승인').length,
            pending: (store.checkins ?? []).filter(c => c.user_id === p.id && c.day.startsWith(month) && c.status === '대기').length,
            leave_days: 0,
            absent_days: 0,
          }
        })
    },
    async listAttendanceFor(userId, fromDay) {
      requireMe()
      return clone((store.attendance ?? []).filter(a => a.user_id === userId && a.day >= fromDay).sort((a, b) => b.day.localeCompare(a.day)))
    },

    async runReminders() {
      const before = store.notifications.length
      runReminders()
      // 나중에 보기: 시각이 되면 알람 (서버는 private.saved_reminders)
      for (const x of store.saved_items ?? [])
        if (!x.done_at && !x.reminded_at && x.remind_at && x.remind_at <= now()) {
          notify(x.user_id, '알람', `나중에 보기 · ${x.preview.slice(0, 60)}`, x.preview, x.room_id ? `/chat?room=${x.room_id}` : '/chat?view=saved')
          x.reminded_at = now()
          persist()
        }
      return store.notifications.length - before
    },
  })
}

export function resetDemo() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* noop */
  }
}

// 체험 모드: 발주 리스트 보기 (견적서에서 읽은 것처럼 보이는 몇 줄 · 메모리에만)
let demoOrderProject = ''
let demoOrderRows: OrderLine[] | null = null
function demoOrderLines(projectId: string): OrderLine[] {
  if (!demoOrderRows || (projectId && projectId !== demoOrderProject)) {
    demoOrderProject = projectId
    const mk = (i: number, section: string, code: string, item: string, spec: string, unit: string, qty: number, est: number, cost: number | null, source: string | null, vendor: string | null, note: string | null): OrderLine => ({
      id: `demo-order-${i}`, project_id: projectId, doc_id: 'demo-estimate-0', sort: i, section, code, item, spec, unit, qty, est_price: est, est_amount: Math.round(est * qty), cost_price: cost, cost_source: source, vendor_name: vendor, note, ordered_at: i === 1 ? '2026-12-02T01:00:00.000Z' : null, created_at: '2026-12-01T02:00:00.000Z',
    })
    demoOrderRows = [
      mk(1, 'B. 특수미장', 'B-01', 'MD존 크랙월 [미장]', '34m² · EPS 커팅 · 메쉬 + 압착 미장 · Gray', 'm²', 34, 308000, 227647, '업체견적', '머드웍스', '머드웍스 11/27 Section A'),
      mk(2, 'B. 특수미장', 'B-02', 'MD존 크랙월 [개미굴 텍스처]', '크랙월 쇼케이스 니치 내부 · 10m²', 'm²', 10, 325000, 240000, '업체견적', '머드웍스', '머드웍스 11/27 Section B'),
      mk(3, 'B. 특수미장', 'B-04', '입구 좌측 암석 [미장]', '3,900 × 650 × H1,500 · 약 11m²', 'm²', 11, 230000, 170000, '업체조사', '머드웍스', 'm² 단가 준용 · 견적 범위 밖'),
      mk(4, 'C. 간판', 'C-01', '입구 [조명형 간판]', 'MD SHOP · 1,400 × 220 · 일체형 채널', '개', 1, 1210000, 894000, '가정', '그린테이블', '견적 대기 · 기존 단가 + 1.1'),
      mk(5, 'C. 간판', 'C-05', '카운터 가벽 + 인포데스크 [3D 로고]', '1,200 × 350 × D100', '개', 1, 1624000, null, null, null, null),
      mk(6, 'D. 목공 [가벽 · 집기]', 'D-01', 'MD존 크랙월 [목공 구조]', 'L14,000 × H2,440 × T600~800', '식', 1, 3788000, 2800000, '업체견적', '남영공사', '남영공사 11/26 2차'),
      mk(7, 'D. 목공 [가벽 · 집기]', 'D-19', '목공 공통 [출장 · 현장 설치]', '가구 목공 출장 설치 · 마감 8인 × 2일', '품', 16, 379000, 280000, '업체견적', '남영공사', '출장 설치 품 단가 280,000 × 16품'),
      mk(8, 'E. 아크릴 [쇼케이스 · 거울]', 'E-01', 'MD존 크랙월 [아크릴 쇼케이스]', '740 × 240 × H400 · 투명 5T', '개', 7, 440000, 400000, '업체조사', null, '아크릴 견적 대기'),
    ]
  }
  return demoOrderRows
}
