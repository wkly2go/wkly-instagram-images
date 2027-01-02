import type { AfterContractApi } from './afterContract'
import type { CompanyKey } from './company'
import type { MailSendApi } from './mailApi'
import type { WaitingApi } from './waiting'
import type { FollowApi } from './followApi'
import type { InternFn } from './intern'
import type { DocConfirm, DocConfirmLook, ProjectBid } from './docConfirm'
import type { BuildStats, CapabilityResult } from './capability'
import type { FolderCount } from '../../supabase/functions/drive-upload/projectFolders.ts'
import type { DocVersion, DocVersionStatus, NewDocVersion } from './submitDocs'
import type { SenderAction, SenderRule, UnlinkedSender } from './mailSenders'
import type { ContactSuggestion } from './contactSuggest'
import type { CheckStatus, UsageCheck } from './usageChecks'
import type { Poll, PollOptionInput } from './polls'
import type { TimelineItem } from './projectTimeline'
import type { BankQuestion, BankQuestionDraft, InterviewFile, InterviewForm, InterviewFormPatch } from './interviewForms'
import type { SalesStrategyApi } from './salesStrategy'
import type { DesignApi } from './design'
import type { EstimateShareApi } from './estimateShare'
import type { IlwiApi } from './ilwi'
import type { GovApi } from './gov'
import type { AcctApi } from './acct'
import type { CollabApi } from './collabApi'
import type { ContentReviewApi } from './contentReviewApi'
import type { ContentPerfApi } from './contentPerfApi'
import type { AdPlanApi } from './adPlan'
import type { AbTestApi } from './abTestApi'
import type { LabApi } from './studio/labApi'
import type { ContentPlansApi } from './contentPlansApi'
import type { PlanApi } from './planMoney'
import type { AdBatchApi } from './studio/adBatchApi'
import type { AutoWeekApi } from './studio/autoWeekApi'
import type { AdPhotosApi } from './studio/adPhotosApi'
import type { ReelPublishApi } from './reelPublishApi'
import type { CommentApi } from './commentApi'
import type { BacklinkApi } from './studio/backlinkApi'
import type { DraftApi } from './studio/draftApi'
import type { OutreachApi } from './studio/outreachApi'
import type { TrafficApi } from './trafficApi'
import type { SearchIndexApi } from './searchIndexApi'
import type { SeoDeskApi } from './seoDeskApi'
import type { ConnectApi } from './connectApi'
import type { AiTeamApi } from './aiTeamApi'
import type { StudioApi } from './studio/studioApi'
import type { TrashApi } from './studio/trashApi'
import type { TemplateApi } from './studio/templateApi'
import type { InterviewArticleApi } from './studio/interviewArticleApi'
import type { LetterApi } from './studio/letterApi'
import type { HomePostApi } from './studio/homePostApi'
import type { TrendApi } from './studio/trendApi'
import type { StoryApi } from './studio/storyApi'
import type { PopupApi } from './studio/popupApi'
import type { PopupItemApi } from './studio/popupItemApi'
import type { BoardApi } from './boardApi'
import type { FigmaApi } from './figmaApi'
import type { NaverMailApi } from './naverMailApi'
import type { PersonalAccountsApi } from './personalAccountsApi'
import type { BoardAiApi } from './boardAiApi'
import type { AdminConsoleApi } from './adminConsole'
import type { CompanyApi } from './companyApi'
import type { PlansApi } from './plansApi'
import type { AdAutopilotApi } from './adAutopilotApi'
import type { VideoEditsApi } from './videoEditsApi'
import type { ApiAgentsApi } from './apiAgentsApi'
import type { CompetitorApi } from './competitorApi'
import type { SalesReportApi } from './salesReport'
import type { GrowthApi } from './growth'
import type { SalesApi } from './sales'
import type { ApprovalSummary, ResearchSummary, ResearchBodyMatch } from './types'
import type { MarketingCampaign, MarketingAsset } from './marketing'
import type { NavigationCounts } from './navigationCounts'
import type { ProspectingClientResult } from './prospectingClientSearch'
import { UploadRecordResolutionError } from './uploadRecord'
import type { AccessSource } from './desktop'
import type { LedgerEntry, LedgerFile, LedgerRecurring, LedgerStatus, MaterialItem, MaterialMove, MaterialStockRow,
  AiAgent,
  AgentSchedule,
  ActivityInputKind,
  ApprovalActivity,
  DriveIndexFile, SiteFolderRow,
  Subscription,
  PersonalEvent,
  TaxInvoice,
  TaxInvoiceDraft,
  TaxInvoiceSummary,
  ExchangeFile,
  ProjectDriveFile,
  MeetingRecording,
  SiteLog,
  SiteSurveyItem,
  SiteShot,
  SiteMark,
  SiteMarkPending,
  SiteDriveStatus,
  SitePlan,
  DrawingPin,
  ProjectContact,
  ProjectMember,
  AccessInfo,
  AccessLog,
  AttendanceDevice,
  AttendanceCheckin,
  AttendanceMonthRow,
  AttendanceRules,
  CheckinKind,
  DecideStatus,
  Department,
  WorkPlan,
  WorkPlanKind,
  Note,
  WeeklyReport,
  AdminOverview,
  AgentScope,
  AgentToken,
  AppNotification,
  Approval,
  ApprovalKind,
  AdminReport,
  ApprovalRoute,
  ApprovalStatus,
  BrandContact,
  BudgetLine,
  EmailTemplate,
  Payment,
  FinanceLog,
  ProjectFinance,
  AdCampaign,
  AdCreative,
  AdReport,
  WebInquiry,
  InquiryThread,
  SalesInterview,
  SalesInterviewDraft,
  AdDaily,
  SeoCheck,
  AgentAction,
  AgentJob,
  AgentJobRequest,
  AgentReport,
  ReportTemplate,
  ResearchItem,
  Attendance,
  HrRecord,
  LeaveRecord,
  AgentInstruction,
  AgentActionLog,
  ChatMessage,
  ChatRead,
  ChatRoom,
  ChatRoomSummary,
  ChatAttachment,
  ChatCard,
  SavedItem,
  RoomLevel,
  Client,
  Contact,
  Draft,
  Profile,
  Project,
  Task,
  WorkLog,
  MailItem,
  FieldUpload,
  MailFile,
  SlackChannel,
  KakaoImport,
  KakaoMessage,
  SlackLink,
  SlackMessage,
} from './types'

/** 구글 드라이브 탭에 거는 회사 공용 폴더 */
export interface SalesPipelineStage { key: string; label: string; hint: string; count: number; items: { title: string; sub: string; at: string | null; link: string }[] }
export interface DriveFolder {
  name: string
  url: string
}

type ProfilePatch = Partial<Pick<Profile, 'name' | 'title' | 'today_status' | 'status_message' | 'photo' | 'role' | 'active' | 'is_agent' | 'manager_id'>>

interface NewMember {
  email: string
  password: string
  name: string
  title?: string | null
  role: 'admin' | 'member'
  is_agent: boolean
}

export interface ImportResult {
  created: number
  merged: number
  skipped: number
}

/** 관리자 CSV 백업 대상 */
export const EXPORT_TABLES = ['work_logs', 'projects', 'tasks', 'clients', 'contacts', 'payments', 'project_finances', 'project_budget_lines', 'approvals', 'research_items', 'brand_contacts', 'chat_messages', 'profiles'] as const
export type ExportTable = (typeof EXPORT_TABLES)[number]

export interface DriveStatus {
  clientId: boolean
  secret: boolean
  connected: boolean
  account: string | null
  /** 마지막 자동 동기화 시각 */
  syncedAt?: string | null
  fullAt?: string | null
}
export interface DriveEnsureResult {
  url: string
  action: 'created' | 'linked' | 'renamed' | 'moved' | 'ok'
}

interface WorkLogFilter {
  date?: string
  /** 기간 (log_date 포함) */
  from?: string
  to?: string
  /** 내용 검색 */
  q?: string
  userId?: string
  clientId?: string
  projectId?: string
  /** 상대방(거래처 담당자) */
  contactId?: string
  limit?: number
}

interface TaskFilter {
  projectId?: string
  from?: string
  to?: string
}

export const CHAT_FILE_MAX = 20 * 1024 * 1024
export const EXCHANGE_FILE_MAX = 50 * 1024 * 1024

export type MessageEvent = { type: 'INSERT' | 'UPDATE' | 'DELETE'; message: ChatMessage }
/** AI 팀원이 답을 쓰는 중 (서버가 실시간 방송, DB 에는 다 쓴 뒤 한 번 저장) */
export type AgentDraft = { agent_id: string; seq: number; text: string; status: string; done?: boolean }

/**
 * 화면은 이 인터페이스만 사용한다.
 * - supabaseApi: 실제 운영 (Supabase)
 * - demoApi: 환경변수가 없을 때 브라우저 저장소로 동작하는 체험판
 */
export interface Api extends AfterContractApi, MailSendApi, WaitingApi, FollowApi, AutoWeekApi, HomePostApi, DraftApi, OutreachApi, SalesStrategyApi, SalesApi, GrowthApi, SalesReportApi, DesignApi, IlwiApi, GovApi, AcctApi, CollabApi, BoardApi, FigmaApi, NaverMailApi, PersonalAccountsApi, BoardAiApi, AdminConsoleApi, CompanyApi, PlansApi, AdAutopilotApi, VideoEditsApi, CompetitorApi, ApiAgentsApi, EstimateShareApi, ContentReviewApi, ContentPerfApi, LabApi, AdPlanApi, AbTestApi, ContentPlansApi, PlanApi, AdPhotosApi, AdBatchApi, ReelPublishApi, CommentApi, BacklinkApi, TrafficApi, SearchIndexApi, SeoDeskApi, ConnectApi, AiTeamApi, StudioApi, InterviewArticleApi, LetterApi, TrendApi, StoryApi, PopupApi, PopupItemApi, TrashApi, TemplateApi {
  newsroom(): Promise<import('./studio/newsApi').NewsApi>
  mode: 'supabase' | 'demo'

  // 인증
  getSessionUserId(): Promise<string | null>
  onAuthChange(cb: (userId: string | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  changePassword(password: string): Promise<void>
  isActiveMember(): Promise<boolean>
  /** 인턴 화면과 승인 (DB 함수 intern_<이름> · lib/intern.ts) */
  intern<T = unknown>(fn: InternFn, args?: Record<string, unknown>): Promise<T>
  /** 인사관리 서류 · 급여명세서 · 법정 의무 (lib/hrDesk.ts) */
  hrDesk(): Promise<import('./hrDesk').HrDeskApi>
  /** 내 화면 설정 (어느 PC 에서나 같게 · lib/sameEnv.ts) — put 을 주면 그 이름만 바꿈 */
  prefs(put?: Record<string, string>): Promise<Record<string, string>>
  /** Discard in-flight read sharing before refreshing after a change. */
  invalidateReadRequests(): void
  getNavigationCounts(viewer: Pick<Profile, 'id' | 'role'>): Promise<NavigationCounts>

  // 팀원
  listProfiles(): Promise<Profile[]>
  updateProfile(id: string, patch: ProfilePatch): Promise<void>

  // 거래처
  listClients(): Promise<Client[]>
  searchProspectingClients(query: string): Promise<ProspectingClientResult[]>
  saveClient(c: Draft<Client>): Promise<Client>
  deleteClient(id: string): Promise<void>
  /** clientId 없으면 전체 (거래처 검색용) */
  listContacts(clientId?: string): Promise<Contact[]>
  saveContact(c: Draft<Contact>): Promise<Contact>
  deleteContact(id: string): Promise<void>
  /** 프로젝트 ↔ 거래처 담당자 */
  listProjectContacts(f: { projectId?: string; contactId?: string }): Promise<ProjectContact[]>
  linkProjectContact(projectId: string, contactId: string, role?: string | null): Promise<void>
  unlinkProjectContact(projectId: string, contactId: string): Promise<void>
  /** 메일에서 찾은 담당자 (2026-12-31) — projectId 없으면 담당자가 없는 열린 프로젝트 모두 */
  listContactSuggestions(projectId?: string): Promise<ContactSuggestion[]>
  /** '아님' (on) · 되돌리기 */
  skipContactSuggestion(projectId: string, email: string, on: boolean): Promise<void>
  listProjectMembers(projectId: string): Promise<ProjectMember[]>
  addProjectMember(projectId: string, profileId: string, role?: string | null): Promise<void>
  removeProjectMember(projectId: string, profileId: string): Promise<void>
  /** 주고받은 자료 (거래처 · 담당자 · 프로젝트 중 하나 이상으로 찾음) */
  listExchangeFiles(f: { clientId?: string; contactId?: string; projectId?: string }): Promise<ExchangeFile[]>
  addExchangeFile(f: { client_id: string | null; contact_id?: string | null; project_id?: string | null; direction: '받음' | '보냄'; note?: string | null; file_date?: string; file?: File; url?: string; name?: string }): Promise<void>
  /** 올린 사람 · 관리자만: 이름 · 메모 · 구분 · 날짜 · 프로젝트 고치기 */
  updateExchangeFile(id: string, patch: Partial<Pick<ExchangeFile, 'name' | 'note' | 'direction' | 'file_date' | 'project_id' | 'contact_id'>>): Promise<void>
  deleteExchangeFile(id: string): Promise<void>
  /** 프로젝트 · 구글 드라이브 자료 (0045) */
  listProjectDriveFiles(projectId: string): Promise<ProjectDriveFile[]>
  addProjectDriveFiles(projectId: string, files: Pick<ProjectDriveFile, 'drive_id' | 'name' | 'mime_type' | 'url' | 'icon_url'>[]): Promise<void>
  renameProjectDriveFile(id: string, patch: Partial<Pick<ProjectDriveFile, 'name' | 'note' | 'mime_type' | 'icon_url'>>): Promise<void>
  removeProjectDriveFile(id: string): Promise<void>
  /** download=true 면 내려받기 주소, 아니면 인트라넷 안에서 보는 주소 */
  exchangeFileUrl(f: ExchangeFile, download?: boolean): Promise<string>

  // 프로젝트·할 일
  listProjects(): Promise<Project[]>
  /** 프로젝트 대표 사진 (드라이브 사진의 작은 미리보기 · 프로젝트 id → 잠시 쓰는 주소) · 없으면 빈 객체 */
  projectCovers(): Promise<Record<string, string>>
  saveProject(p: Draft<Project>): Promise<Project>
  deleteProject(id: string): Promise<void>
  listTasks(filter?: TaskFilter): Promise<Task[]>
  saveTask(t: Draft<Task>): Promise<Task>
  deleteTask(id: string): Promise<void>
  /** 내 할 일을 나만 보는 개인 일정으로 — 저절로 적힌 업무 일지 줄도 함께 지움 (개인 일정은 일지에 넣지 않음) */
  taskToPersonal(id: string): Promise<void>

  // 업무 일지
  listWorkLogs(filter: WorkLogFilter): Promise<WorkLog[]>
  saveWorkLog(l: Draft<WorkLog>): Promise<WorkLog>
  deleteWorkLog(id: string): Promise<void>
  countWorkLogs(today: string): Promise<{ today: number; total: number }>

  // 채팅
  listRooms(): Promise<ChatRoomSummary[]>
  createRoom(r: { name: string; description?: string | null; project_id?: string | null }): Promise<ChatRoom>
  /** 채팅방 삭제 (만든 사람 · 관리자 · 1:1 대화 당사자). 메시지도 함께 지워짐 */
  deleteRoom(id: string): Promise<void>
  /** 여러 명만 보는 대화방 만들기 (1:1 대화에 팀원 초대 · 2026-11-02) → 방 */
  createGroupRoom(members: string[]): Promise<ChatRoom>
  /** 여럿이 보는 비공개 대화방(1:1 제외)의 참여자 바꾸기 (0104) */
  setRoomMembers(roomId: string, members: string[]): Promise<string[]>
  /** 팀원과 1:1 대화방 열기 (없으면 만듦) → 방 id */
  openDm(otherId: string): Promise<string>
  /** 내 개인 AI 비서와의 1:1 대화방 (없으면 만든다 · 나만 보임) */
  openMyAssistant(): Promise<{ agent_id: string; room_id: string }>
  /** 내 비서 이름 · 지침 읽기(인자 없음) · 고치기 — 주인만 */
  assistantSettings(patch?: { name?: string; instructions?: string }): Promise<{ agent_id: string; name: string; instructions: string }>
  /** 내 비서가 이 PC 에 보낸 요청 가운데 아직 기다리는 것 · 처리 결과 적기 (PC 프로그램에서만 씀) */
  listPcCommands(): Promise<{ id: string; kind: string; args: Record<string, unknown>; room_id: string | null; created_at: string }[]>
  finishPcCommand(id: string, status: '완료' | '거절' | '실패'): Promise<boolean>
  /** 내 비서 권한 (2026-11-28): 비서가 요청한 것 · 내가 허용한 것. 허용 · 회수는 주인만 화면에서 */
  /** 내 비서 업무 노트 (비서가 배운 것 · 주인만 봄) */
  assistantNotes(): Promise<{ id: string; note: string; created_at: string }[]>
  addAssistantNote(note: string): Promise<void>
  removeAssistantNote(id: string): Promise<void>
  assistantPermissions(): Promise<{ capability: string; status: '요청' | '허용' | '거절'; reason: string }[]>
  decideAssistantPermission(capability: string, allow: boolean): Promise<void>
  listMessages(roomId: string, limit?: number): Promise<ChatMessage[]>
  /** parentId 가 있으면 그 메시지의 스레드 답글 */
  sendMessage(roomId: string, content: string, parentId?: number | null): Promise<ChatMessage>
  /** 이모지 반응 넣기/빼기 (한 번 더 누르면 취소) → 바뀐 반응 */
  reactMessage(id: number, emoji: string): Promise<Record<string, string[]>>
  /** 사진 · 파일 보내기 (한 파일 20MB 까지). caption 이 없으면 '📎 파일 이름' */
  sendFile(roomId: string, file: File, caption?: string): Promise<ChatMessage>
  /** 첨부 파일을 열 수 있는 주소 (1시간 유효). download 면 원래 이름으로 내려받기 */
  filePreviewUrl(att: ChatAttachment, refresh?: boolean): Promise<string | null>
  fileUrl(att: ChatAttachment, download?: boolean, refresh?: boolean): Promise<string>
  deleteMessage(id: number): Promise<void>
  /** 내 메시지 고치기 (고친 시각 edited_at 이 남음) */
  editMessage(id: number, content: string): Promise<ChatMessage>
  markRead(roomId: string): Promise<void>
  /** 이 방 알림 단계 (전체 · 멘션만 · 끄기) */
  setRoomLevel(roomId: string, level: RoomLevel): Promise<void>
  /** 나중에 보기: 안 끝낸 것 (최근 순) */
  listSaved(): Promise<SavedItem[]>
  saveForLater(item: { message_id: number | null; room_id: string | null; preview: string; remind_at: string | null }): Promise<SavedItem>
  finishSaved(id: number): Promise<void>
  /** 대화 글을 프로젝트에 붙이기 · 떼기 (프로젝트 '대화 모아 보기'에 나옴 · 2026-11-20) */
  tagChatProject(messageId: number, projectId: string, on: boolean): Promise<void>
  /** 이 글들이 붙어 있는 프로젝트 (글 id → 프로젝트 id 목록 · 자동 태그 포함) */
  chatMessageProjects(messageIds: number[]): Promise<Record<number, { project_id: string; auto: boolean }[]>>
  /** 카드 메시지 보내기 (/할일 · /결재 · /일정 으로 만든 것) */
  sendCard(roomId: string, content: string, card: ChatCard): Promise<ChatMessage>
  /** 방 참여자들의 마지막 읽은 시각 (누가 읽었는지 표시) */
  listRoomReads(roomId: string): Promise<ChatRead[]>

  // 웹 푸시 (창을 닫아도 PC 알림). 체험 모드는 지원하지 않음 → pushPublicKey 가 null
  pushPublicKey(): Promise<string | null>
  pushSubscribe(sub: { endpoint: string; p256dh: string; auth: string; userAgent?: string }): Promise<void>
  pushUnsubscribe(endpoint: string): Promise<void>
  /** 구글 캘린더 'URL로 추가'용 내 일정 구독 주소. reset 이면 새 주소 발급(예전 주소 막힘). 체험 모드는 null */
  calendarFeedUrl(reset?: boolean): Promise<string | null>
  /** roomId 가 null 이면 모든 방 */
  subscribeMessages(roomId: string | null, cb: (e: MessageEvent) => void): () => void
  /** AI 팀원 답이 써지는 대로 받기 (글자 단위 실시간) */
  subscribeAgentDrafts(roomId: string, cb: (d: AgentDraft) => void): () => void

  // 승인
  listApprovals(): Promise<ApprovalSummary[]>
  getApproval(id: string): Promise<Approval | null>
  createApproval(a: Draft<Approval>): Promise<Approval>
  decideApproval(id: string, status: Extract<ApprovalStatus, '승인' | '반려'>, comment?: string): Promise<void>
  cancelApproval(id: string): Promise<void>
  /** 결재 · 보고 기록 (오래된 것부터) */
  listApprovalActivity(approvalId: string): Promise<ApprovalActivity[]>
  /** 답글 · 진행 상황 · 결과 보고 남기기 (AI 팀원이 올린 결재면 그 AI 에게도 전달돼 답이 붙음) */
  addApprovalActivity(approvalId: string, kind: ActivityInputKind, body: string): Promise<ApprovalActivity>
  removeApprovalActivity(id: number): Promise<void>
  listApprovalRoutes(): Promise<ApprovalRoute[]>
  /** 관리자 보고서 (관리자만 · 2026-11-18) */
  listAdminReports(): Promise<AdminReport[]>
  saveApprovalRoute(kind: ApprovalKind, approverId: string | null): Promise<void>
  subscribeChanges(tables: string[], cb: () => void, filter?: string): () => void

  // 재무 (관리자 전용: RLS 로 막혀 일반 팀원은 빈 목록)
  listFinances(): Promise<ProjectFinance[]>
  /** 보낸 칸만 바뀜 (나머지 칸은 그대로) */
  saveFinance(f: Draft<ProjectFinance> & { project_id: string }): Promise<ProjectFinance>
  /** 계약 금액을 최근에 바꾼 기록 세 건 */
  listFinanceLog(projectId: string): Promise<FinanceLog[]>
  /** 구독료: 보기는 모두, 등록 · 수정 · 삭제는 관리자 */
  // 입출금 장부 (관리자 · 비밀번호 잠금 해제 때만, 서버에서 막음)
  ledgerStatus(): Promise<LedgerStatus>
  ledgerSetPassword(oldPw: string | null, newPw: string): Promise<void>
  ledgerUnlock(pw: string): Promise<string>
  ledgerLock(): Promise<void>
  ledgerTouch(): Promise<string | null>
  /** company 를 주면 고른 회사와 상관없이 그 회사 장부 */
  listLedger(from: string, to: string, company?: CompanyKey): Promise<LedgerEntry[]>
  saveLedger(e: Draft<LedgerEntry>): Promise<LedgerEntry>
  deleteLedger(id: number): Promise<void>
  /** 회계 자료 폴더 자동 기입 (0106) */
  ledgerMeta<T = unknown>(key: string): Promise<T | null>
  setLedgerMeta(key: string, value: unknown): Promise<void>
  listLedgerFiles(): Promise<LedgerFile[]>
  saveLedgerFile(f: Omit<LedgerFile, 'processed_at'>): Promise<void>
  /** 같은 source_ref 는 건너뜀 */
  importLedgerRows(rows: Partial<LedgerEntry>[]): Promise<{ added: number; skipped: number }>
  listLedgerOpening(year: number, company?: CompanyKey): Promise<{ account: string; amount: number }[]>
  setLedgerOpening(year: number, account: string, amount: number, company?: CompanyKey): Promise<void>
  listRecurring(): Promise<LedgerRecurring[]>
  saveRecurring(r: Draft<LedgerRecurring>): Promise<LedgerRecurring>
  deleteRecurring(id: number): Promise<void>
  /** 전자세금계산서 대장 (관리자) */
  listTaxInvoices(): Promise<TaxInvoice[]>
  /** 홈택스 목록 엑셀 행 가져오기: 승인번호가 이미 있으면 건너뜀 → 새로 넣은 수 */
  importTaxInvoices(rows: TaxInvoiceDraft[]): Promise<{ added: number; skipped: number }>
  updateTaxInvoice(id: string, patch: Partial<Pick<TaxInvoice, 'project_id' | 'payment_id' | 'memo'>>): Promise<void>
  /** 계산서 ↔ 은행 대사 결과 저장 (0108 · 바뀐 것만) */
  /** 홈택스 세금계산서 합계표 (0109) — 같은 기간 · 거래처는 새 값으로 바꿈 */
  listTaxInvoiceSummaries(): Promise<TaxInvoiceSummary[]>
  importTaxInvoiceSummaries(rows: Omit<TaxInvoiceSummary, 'id' | 'uploaded_at'>[]): Promise<number>
  saveTaxSettlement(rows: { id: string; settled: number; ledger_ids: number[] | null; settle_how: string | null }[]): Promise<void>
  /** 캘린더 개인 일정 (본인 것만) */
  /** 아이폰 홈 화면 날씨 (기상청 · 서버가 받아 둔 오늘 값 · 없으면 null) */
  phoneWeather(): Promise<unknown>
  listPersonalEvents(): Promise<PersonalEvent[]>
  savePersonalEvent(e: Partial<PersonalEvent> & Pick<PersonalEvent, 'title' | 'start_date' | 'end_date'>): Promise<PersonalEvent>
  deletePersonalEvent(id: string): Promise<void>
  /** 개인 일정을 회사 일정(내 담당 할 일)으로 — 팀에 보임 */
  personalToTask(id: string): Promise<void>
  listSubscriptions(): Promise<Subscription[]>
  saveSubscription(s: Draft<Subscription>): Promise<Subscription>
  deleteSubscription(id: string): Promise<void>
  /** 회의록 AI: 녹음을 올리고 AI 정리를 시작, 진행 상태는 getMeetingRecording 으로 확인 */
  startMeetingMinutes(audio: Blob, meta: { title?: string; attendees?: string; duration_sec?: number; filename?: string }): Promise<MeetingRecording>
  getMeetingRecording(id: string): Promise<MeetingRecording | null>
  /** 현장 실측 사진 · 도면 (0087) */
  listSitePhotos(projectId: string): Promise<SiteShot[]>
  saveSitePhoto(p: Partial<SiteShot> & { project_id: string; path: string }): Promise<SiteShot>
  deleteSitePhoto(id: string): Promise<void>
  /** 치수선 그림을 만들어야 할 사진 (projectId 가 없으면 모든 프로젝트) · 드라이브 자동 저장용 (2026-12-20) */
  listSiteMarkPending(projectId: string | null, limit?: number): Promise<SiteMarkPending[]>
  /** 화면이 그린 치수선 그림을 보관함에 두고 기록 — 서버가 10분 뒤 드라이브 '치수선' 폴더로 복사 */
  saveSiteMarked(p: { photo_id: string; project_id: string; marks: SiteMark[] }, image: Blob): Promise<void>
  /** 실측 사진 드라이브 자동 저장 상태 */
  siteDriveStatus(projectId: string): Promise<SiteDriveStatus>
  listSitePlans(projectId: string): Promise<SitePlan[]>
  saveSitePlan(p: Partial<SitePlan> & { project_id: string; path: string }): Promise<SitePlan>
  deleteSitePlan(id: string): Promise<void>
  /** 도면 핀 (20261222121000) — 누를 때만 씀 · 알림 없음 */
  listDrawingPins(projectId: string, fileKey: string): Promise<DrawingPin[]>
  addDrawingPin(p: Pick<DrawingPin, 'project_id' | 'file_key' | 'page' | 'x' | 'y' | 'kind' | 'note'>): Promise<DrawingPin>
  setDrawingPinStatus(id: string, status: DrawingPin['status']): Promise<DrawingPin>
  deleteDrawingPin(id: string): Promise<void>
  /** 도면을 다른 프로젝트로 옮길 때 그 도면의 핀도 함께(핀이 없어도 오류 아님) */
  moveDrawingPins(fileKey: string, from: string, to: string): Promise<void>
  /** 현장 실측 체크리스트 (프로젝트별) */
  listSurvey(projectId: string): Promise<SiteSurveyItem[]>
  saveSurveyItem(i: Partial<SiteSurveyItem> & { project_id: string; item: string }): Promise<SiteSurveyItem>
  deleteSurveyItem(id: string): Promise<void>
  /** 인테리어 현장 작업일지 (프로젝트별 · 날짜별 한 장) */
  listSiteLogs(projectId: string): Promise<SiteLog[]>
  saveSiteLog(l: Draft<SiteLog>): Promise<SiteLog>
  deleteSiteLog(id: string): Promise<void>
  /** 현장 사진 올리기 (휴대폰 카메라 · 앨범). url 은 드라이브 저장 작업용 30일 서명 링크 */
  uploadSitePhoto(projectId: string, file: File): Promise<{ path: string; url: string }>
  /** 화면에 보일 사진 링크 (1시간). 목록용 작은 미리보기가 아직 없는 사진(올릴 때 미리보기를 못 만든 것 — 예전 사진 · 아이폰 사파리)이면 null */
  sitePhotoPreviewUrl(path: string, refresh?: boolean): Promise<string | null>
  /** 미리보기가 없는 예전 사진: 원본을 한 번 받아 작은 미리보기를 만들어 저장하고 그 링크를 돌려준다 (원본은 그대로).
   *  만들 수 없으면(브라우저가 읽지 못하는 형식 · 연결 오류) null — 오류를 던지지 않는다 */
  ensureSitePhotoPreview(path: string): Promise<string | null>
  sitePhotoUrl(path: string, refresh?: boolean): Promise<string>
  listPayments(filter?: { projectId?: string; clientId?: string }): Promise<Payment[]>
  /** 자재 입출고 (프로젝트별) — 입고 · 반품은 지급 결제가 자동으로 생김 */
  listMaterialMoves(projectId: string): Promise<MaterialMove[]>
  saveMaterialMove(m: Draft<MaterialMove>): Promise<MaterialMove>
  listMaterialStock(projectId: string): Promise<MaterialStockRow[]>
  /** 마감재 DB 목록 (자재 고르기) */
  listMaterialItems(): Promise<MaterialItem[]>
  savePayment(p: Draft<Payment>): Promise<Payment>
  deletePayment(id: string): Promise<void>
  /** 여러 결제를 한 번에 (대지급 정산·상태 일괄 변경) */
  updatePayments(ids: string[], patch: Partial<Payment>): Promise<void>
  /** 엑셀 가져오기: 결제 + 실행 예산을 한 번에 저장 */
  importPayments(rows: Draft<Payment>[], budgetLines?: Draft<BudgetLine>[]): Promise<{ payments: number; budgetLines: number }>
  listBudgetLines(projectId?: string): Promise<BudgetLine[]>
  saveBudgetLine(b: Draft<BudgetLine>): Promise<BudgetLine>
  deleteBudgetLine(id: string): Promise<void>

  // 관리자
  adminOverview(): Promise<AdminOverview>
  /** 능력 지표 (관리자) — 서버 함수가 아직 없으면 null */
  adminCapability(refresh: boolean): Promise<CapabilityResult | null>
  /** 메뉴 접기 (2026-12-20): 접어 둔 메뉴 열쇠 — 모든 팀원이 읽고, 관리자만 바꿈 */
  getFoldedMenus(): Promise<string[]>
  setFoldedMenus(keys: string[]): Promise<void>
  /** 실사용 확인 목록 (실제 기기 · 계정으로 해 보는 2분짜리 확인) */
  listUsageChecks(): Promise<UsageCheck[]>
  markUsageCheck(id: string, status: CheckStatus, note?: string | null): Promise<void>
  /** 맡기기 — 그 사람 할 일로 만들고 할 일 id 를 돌려줌 */
  assignUsageCheck(id: string, userId: string, due?: string | null): Promise<string>
  /** 팀 투표 (화면 /vote) — 지금 투표 하나. light = 홈 한 줄용 (후보 · 그림 없이) */
  currentPoll(light?: boolean): Promise<Poll | null>
  votePoll(pollId: string, optionIds: string[]): Promise<void>
  savePollOption(pollId: string, option: PollOptionInput): Promise<void>
  hidePollOption(optionId: string, hidden: boolean): Promise<void>
  savePoll(poll: Pick<Poll, 'id' | 'title' | 'description' | 'image' | 'max_choices'>): Promise<void>
  /** 열기 · 마감일 바꾸기 (그날 18시까지) */
  openPoll(pollId: string, closeDate: string, notify: boolean): Promise<void>
  closePoll(pollId: string): Promise<void>
  /** 빌드 값(묶음 크기 · 시험 수 · 설명서 수)을 능력 지표에 넘김 */
  adminCapabilityBuild(stats: BuildStats): Promise<void>
  /** 팀원(사람·AI) 계정 만들기: Supabase Edge Function 'admin-create-user' */
  createMember(m: NewMember): Promise<void>
  /** AI 팀원: 설정 목록 · 만들기(관리자, 로그인하지 않는 계정을 만듦) · 고치기 */
  listAiAgents(): Promise<AiAgent[]>
  createAiAgent(a: { name: string; title: string | null; role: string; instructions: string; tools: string[]; owner_id: string | null; model: AiAgent['model'] }): Promise<string>
  saveAiAgent(profileId: string, patch: Partial<Pick<AiAgent, 'role' | 'instructions' | 'tools' | 'owner_id' | 'model'>>): Promise<void>
  /** AI 예약 */
  listAgentSchedules(): Promise<AgentSchedule[]>
  saveAgentSchedule(s: Partial<AgentSchedule> & Pick<AgentSchedule, 'agent_id' | 'title' | 'instruction' | 'repeat'>): Promise<AgentSchedule>
  deleteAgentSchedule(id: string): Promise<void>
  /** 팀원 비밀번호를 관리자가 정한 임시 비밀번호로 바꿈 (같은 Edge Function) */
  resetMemberPassword(userId: string, password: string): Promise<void>
  /** 팀원 계정 삭제 (기록은 남고 작성자는 '알 수 없음'). 본인·관리자 계정은 삭제 불가 */
  deleteMember(userId: string): Promise<void>
  /** 인사기록: 볼 권한이 없거나 아직 없으면 null */
  getHrRecord(profileId: string): Promise<HrRecord | null>
  saveHrRecord(r: HrRecord): Promise<void>
  /** 본인 개인정보 고치기 (연락처 · 생년월일 · 주소 · 비상 연락처 · 급여 계좌만) */
  saveMyHr(r: Pick<HrRecord, 'phone' | 'birthday' | 'address' | 'emergency_contact' | 'bank_name' | 'account_no' | 'account_holder'>): Promise<void>
  /** 볼 수 있는 인사기록 전부 (관리자: 전원, 팀원: 본인) */
  listHrRecords(): Promise<HrRecord[]>
  /** 위쪽 바 이벤트: 오늘 생일 · 입사 기념일인 팀원 이름 + 회사 기념일 (날짜 · 나이는 안 줌) */
  topbarEvents(): Promise<import('./topbarEvent').TopbarEventData>
  exportTable(table: ExportTable): Promise<Record<string, unknown>[]>
  listAgentTokens(): Promise<AgentToken[]>
  /** 새 키를 만들고 평문 키를 한 번만 돌려준다 */
  createAgentToken(name: string, scopes: AgentScope[], profileId: string | null): Promise<string>
  revokeAgentToken(id: string): Promise<void>

  // 자료실
  /** Popular videos in Korea (table media_popular · newest day first). Empty when the table is not there yet. */
  listPopularMedia(): Promise<{ platform: string; url: string; title: string; channel: string; views: number | null; is_short: boolean; source?: string | null; media_url?: string | null; media_kind?: string | null; media_set?: { kind: string; url: string }[] | null }[]>
  listResearch(): Promise<ResearchSummary[]>
  getResearch(id: string): Promise<ResearchItem | null>
  findResearchBodies(words: string[]): Promise<ResearchBodyMatch[]>
  // Claude AI 에이전트 (관리자)
  listAgentJobs(): Promise<AgentJob[]>
  listAgentReports(from: string, to: string): Promise<AgentReport[]>
  listAgentJobRequests(): Promise<AgentJobRequest[]>
  requestAgentJob(r: { trigger_id: string; action: AgentAction; detail?: string | null }): Promise<void>
  cancelAgentJobRequest(id: string): Promise<void>
  // 광고 대시보드 (관리자)
  /** 홈페이지 문의함 (시험 접수 제외 · 최근 300건) */
  listWebInquiries(): Promise<WebInquiry[]>
  updateWebInquiry(id: string, patch: { status?: string; memo?: string | null }): Promise<void>
  /** 문의별 메일 대화 상태 (회사 메일과 10분마다 맞춰 봄) */
  listInquiryThreads(): Promise<InquiryThread[]>
  /** 영업 파이프라인 한 줄 (새 문의 → 영업 대상 → 기획안 → 실행 준비 → 상담 → 계약 전 → 진행 · 단계마다 건수 + 최근 5건) */
  salesPipeline(): Promise<SalesPipelineStage[]>
  /** 고객의 마지막 메일에 답이 필요 없음 → 회신 대기 (새 메일이 오면 다시 바로 응대) */
  dismissInquiryThread(inquiryId: string): Promise<void>
  /** 서면 인터뷰 (더위클리 팝업 큐레이션 · 영업·수주) */
  listInterviews(): Promise<SalesInterview[]>
  saveInterview(id: string | null, draft: SalesInterviewDraft): Promise<SalesInterview>
  /** 인터뷰지 (구글 폼 대신 · lib/interviewForms.ts): 질문 은행과 브랜드별 인터뷰지 한 부 */
  listInterviewQuestions(): Promise<BankQuestion[]>
  saveInterviewQuestion(id: string | null, draft: BankQuestionDraft): Promise<BankQuestion>
  getInterviewForm(interviewId: string): Promise<InterviewForm | null>
  /** 없으면 만들고 있으면 고친다. status '열림' 은 처음 열 때 opened_at 을 남긴다 */
  saveInterviewForm(interviewId: string, patch: InterviewFormPatch): Promise<InterviewForm>
  /** 브랜드가 인터뷰지에서 올린 사진 · 자료 (2026-11-20 · 비공개 보관함 interview-files) */
  listInterviewFiles(interviewId: string): Promise<InterviewFile[]>
  /** 내려받기 주소 (10분) */
  interviewFileUrl(path: string, name: string): Promise<string>
  /** 메일 대화에 붙은 받은 자료 (수신방 드라이브 파일) */
  listMailFilesByThreads(threadIds: string[]): Promise<Pick<MailFile, 'id' | 'name' | 'drive_url' | 'sent_at' | 'thread_id' | 'kind'>[]>
  listAdDaily(from: string, to: string): Promise<AdDaily[]>
  /** 광고 일별 기록의 가장 최근 날짜 (없으면 null) */
  lastAdDailyDate(): Promise<string | null>
  /** 매체에서 내려받은 일별 · 캠페인별 수치 올리기 (관리자 · 같은 날 · 캠페인은 덮어씀) */
  importAdDaily(rows: { date: string; platform: string; campaign: string; impressions: number; clicks: number; cost: number; conversions: number | null }[]): Promise<{ saved: number; skipped: number }>
  listAdCampaigns(): Promise<AdCampaign[]>
  /** 캠페인 준비: 팀원 조회 · 관리자 작성, 실제 광고 집행과 별도 */
  listMarketingCampaigns(): Promise<MarketingCampaign[]>
  saveMarketingCampaign(campaign: MarketingCampaign): Promise<MarketingCampaign>
  listMarketingAssets(campaignId: string): Promise<MarketingAsset[]>
  uploadMarketingAsset(campaignId: string, file: File, assetId?: string): Promise<MarketingAsset>
  deleteMarketingAsset(id: string): Promise<void>
  listAdCreatives(): Promise<AdCreative[]>
  listAdReports(): Promise<AdReport[]>
  /** 검색 노출 점검 (SEO · AEO · GEO) 최근 측정값 */
  listSeoChecks(): Promise<SeoCheck[]>
  /** 검색 노출 지금 자동 점검 (관리자): 서버가 홈페이지를 읽어 기술 항목 · 새 게시물 · 질문 순위를 규칙으로 잼(AI 안 씀) */
  seoAutoCheckNow(): Promise<{ new_posts: number; checked: number; problems: number; agent: boolean }>
  /** AI에게 자세히 묻기: 검색 노출 AI 에게 이번 회차 지시(note)로 개선안 작성을 맡김 (관리자) */
  seoAutoImprove(note: string): Promise<void>
  /** 검색 노출 AI 가 만든 개선안 (최근 3개) */
  seoImprovePlans(): Promise<{ id: string; report_date: string; run_at: string | null; title: string; summary: string | null; body: string | null }[]>
  listReportTemplates(): Promise<ReportTemplate[]>
  saveReportTemplate(t: Draft<ReportTemplate>): Promise<ReportTemplate>
  deleteReportTemplate(id: string): Promise<void>
  saveResearch(r: Draft<ResearchItem>): Promise<ResearchItem>
  deleteResearch(id: string): Promise<void>
  listBrandContacts(): Promise<BrandContact[]>
  saveBrandContact(c: Draft<BrandContact>): Promise<BrandContact>
  deleteBrandContact(id: string): Promise<void>
  /** 이메일 기준으로 합치며 가져오기 (기존 값은 덮어쓰지 않음, 수신거부는 유지) */
  importBrandContacts(rows: Draft<BrandContact>[]): Promise<ImportResult>
  listTemplates(): Promise<EmailTemplate[]>
  saveTemplate(t: Draft<EmailTemplate>): Promise<EmailTemplate>
  deleteTemplate(id: string): Promise<void>

  // 알림
  listNotifications(limit?: number): Promise<AppNotification[]>
  markNotificationsRead(ids: number[] | 'all'): Promise<void>
  /** 알람 시각이 지난 할 일을 알림으로 보냄 (서버 예약 작업이 없을 때 앱이 대신 실행). 보낸 개수 */
  runReminders(): Promise<number>

  // 근태
  /** 앱을 연 동안 몇 분마다 호출: 오늘 첫 호출이 출근 시각 */
  /** source: 접속 경로. 설정에 따라 PC 프로그램 접속만 출근으로 인정 */
  touchAttendance(source: AccessSource): Promise<void>
  /** 출근 · 외근 · 재택 · 현장 직출 · 퇴근 '확인' (0065: 눌러야 근태 인정) */
  punchAttendance(kind: '출근' | '외근' | '재택' | '현장 직출' | '퇴근', source: AccessSource): Promise<{ kind: string; at: string }>
  listAttendance(day: string): Promise<Attendance[]>
  // 개인 메모장 (본인 것만)
  /** 주간 보고: 그 주(월요일)의 팀 전체 보고 (총평 · 계획) */
  listWeeklyReports(weekStart: string): Promise<WeeklyReport[]>
  /** 내 주간 보고 저장 (그 주에 한 건 · 제출 단계는 2026-12-20 없앰 — 금요일 자동 채움 · 월요일 대표에게 취합본) */
  saveWeeklyReport(r: { week_start: string; summary: string | null; next_plan: string | null }): Promise<WeeklyReport>
  listNotes(): Promise<Note[]>
  saveNote(n: { id?: string; content: string; pinned?: boolean }): Promise<Note>
  deleteNote(id: string): Promise<void>
  /** 그날 경로별 접속 기록 (외부 접속 표시용) */
  listAccessLog(day: string): Promise<AccessLog[]>
  /** 출근은 PC 프로그램에서만 인정할지 (관리 설정) */
  getDesktopOnly(): Promise<boolean>
  setDesktopOnly(on: boolean): Promise<void>
  /** 한 사람의 fromDay 이후 근태 (최근 날짜 먼저) */
  listAttendanceFor(userId: string, fromDay: string): Promise<Attendance[]>
  // 부서 · 주요 업무
  listDepartments(): Promise<Department[]>
  saveDepartment(d: Partial<Department> & { name: string }): Promise<void>
  deleteDepartment(id: string): Promise<void>
  // 휴대폰 출근 · 외근 사전 신청
  listWorkPlans(fromDay: string): Promise<WorkPlan[]>
  requestWorkPlan(p: { day: string; kind: WorkPlanKind; place?: string | null; reason?: string | null }): Promise<void>
  cancelWorkPlan(id: string): Promise<void>
  decideWorkPlan(id: string, status: '승인' | '반려'): Promise<void>
  listCheckins(day: string): Promise<AttendanceCheckin[]>
  mobileCheckIn(c: { kind: CheckinKind; note?: string | null; lat?: number | null; lng?: number | null; accuracy?: number | null }): Promise<{ status: DecideStatus; already: boolean }>
  decideCheckin(id: string, status: '승인' | '반려'): Promise<void>
  getAttendanceRules(): Promise<AttendanceRules>
  setAttendanceRule(key: 'work_start' | 'plan_deadline', value: string): Promise<void>
  attendanceMonthSummary(month: string): Promise<AttendanceMonthRow[]>
  /** 지금 내 IP · 회사 인터넷 여부 · (관리자) 회사 IP 목록 */
  getAccessInfo(): Promise<AccessInfo>
  /** 회사 공인 IP (IP 또는 CIDR). 빈 목록이면 IP 제한 없음 */
  setOfficeIps(ips: string[]): Promise<void>
  /** 최근 14일 PC 프로그램 접속 IP (회사 IP 등록 도우미 · 관리자) */
  listRecentDesktopIps(): Promise<{ ip: string; users: number; days: number; last: string }[]>
  listAttendanceDevices(): Promise<AttendanceDevice[]>
  /** 등록된 회사 PC 초기화 → 다음에 회사에서 켠 PC 가 새로 등록됨 */
  deleteAttendanceDevice(userId: string, deviceId: string): Promise<void>
  /** 인트라넷 구글 검색: Google 프로그래머블 검색 ID (없으면 null) */
  getSearchCx(): Promise<string | null>
  setSearchCx(cx: string | null): Promise<void>
  /** 구글 드라이브 탭: 회사 공용 폴더 (관리자 등록) */
  getDriveFolders(): Promise<DriveFolder[]>
  setDriveFolders(list: DriveFolder[]): Promise<void>
  /** 웹 브라우저 드라이브 목록용 구글 OAuth 클라이언트 ID (공개 값, 관리자 등록) */
  getGoogleClientId(): Promise<string | null>
  setGoogleClientId(id: string | null): Promise<void>
  /** 회사 구글 계정 드라이브 연동 (gdrive 함수) */
  driveStatus(): Promise<DriveStatus>
  driveConnect(code: string): Promise<{ account: string | null }>
  /** 프로젝트 폴더 만들기 · 맞추기. 회사 계정이 연결 안 됐으면 null */
  driveEnsure(projectId: string): Promise<DriveEnsureResult | null>
  driveEnsureAll(): Promise<{ made: number; fixed: number; fail: string[] }>
  /** 회사 계정 드라이브 접근 토큰 (탐색기용 · 1시간). 연결 안 됐으면 null */
  driveAccessToken(): Promise<{ token: string; expires_at: number } | null>
  /** 프로젝트 폴더 안 파일 (자동 동기화된 목록). projectId 가 없으면 전체 (최근 고친 순) */
  listDriveIndex(projectId?: string): Promise<DriveIndexFile[]>
  /** 파일이 아주 많은 프로젝트라 listDriveIndex 가 최근 것만 준 상태인지 (listDriveIndex 를 받은 뒤에 물음) */
  driveIndexCut(projectId: string): boolean
  /** 드라이브의 현장 사진 폴더마다 몇 장인지 (오래된 것까지 모두 · 사진 목록은 listFolderMedia 로 열 때만) */
  listSiteFolders(projectId: string): Promise<SiteFolderRow[]>
  /** 드라이브 폴더 하나의 사진 · 영상 */
  listFolderMedia(projectId: string, folderId: string): Promise<DriveIndexFile[]>
  /** 프로젝트 폴더 파일을 이름 · 폴더 · 고친 사람으로 서버에서 찾기 (오래된 파일까지 · 최근 고친 순 300개) */
  findDriveIndex(projectId: string, words: string): Promise<DriveIndexFile[]>
  /** 모든 프로젝트의 드라이브 파일을 낱말로 찾기 (두 글자부터 · 띄어 쓴 낱말이 모두 이름 · 폴더 · 프로젝트 · 거래처에 · 이름이 맞는 것 먼저, 최근 고친 순) */
  searchDrive(words: string): Promise<DriveIndexFile[]>
  /** 회사 지메일: 이 프로젝트(또는 그 거래처)와 연결된 메일 */
  listProjectMails(projectId: string, clientId: string | null): Promise<MailItem[]>
  /** 메일 → 프로젝트 손으로 붙이기 · 떼기 (2026-11-21 · 같은 대화 전체 · 바뀐 메일 수) */
  setMailProject(mailId: string, projectId: string, on: boolean): Promise<number>
  /** 안 붙은 메일을 상대(보낸 사람)별로 — 자동 규칙으로 못 붙은 것만 */
  listUnlinkedSenders(days: number): Promise<UnlinkedSender[]>
  listSenderRules(): Promise<SenderRule[]>
  /** 상대 규칙 정하기 · 바꾸기 · 풀기(none). 붙이기면 그 프로젝트에 붙은 메일 수, 그 밖에는 아직 안 붙은 메일 수 */
  setSenderRule(addr: string, action: SenderAction, projectId?: string | null): Promise<number>
  /** 이 프로젝트에 아직 안 붙은 메일 찾기 (제목 · 보낸 사람 · 받는 사람) */
  searchMailsToLink(projectId: string, q: string): Promise<MailItem[]>
  /** 슬랙 (0088 · slack-import 함수): 연결 상태 · 토큰 저장(관리자) · 채널 목록 · 프로젝트 연결 · 가져오기 */
  /** 카카오톡 대화 가져오기 (0105) */
  listKakao(projectId: string): Promise<{ imports: KakaoImport[]; messages: KakaoMessage[]; ready?: boolean }>
  importKakao(projectId: string, r: { title: string; file_name: string | null; files: { name: string; url: string }[]; messages: Omit<KakaoMessage, 'id' | 'project_id' | 'import_id'>[] }): Promise<{ added: number; total: number }>
  deleteKakaoImport(id: string): Promise<void>
  slackStatus(): Promise<{ connected: boolean; team?: string; bot?: string; error?: string }>
  slackSetToken(token: string): Promise<{ connected: boolean; team?: string }>
  slackChannels(): Promise<SlackChannel[]>
  listSlackLinks(projectId: string): Promise<SlackLink[]>
  slackLink(projectId: string, channel: { id: string; name: string }): Promise<void>
  slackUnlink(projectId: string, channelId: string): Promise<void>
  slackImport(projectId: string): Promise<{ messages: number; files: number; more: boolean; errors: string[] }>
  listSlackMessages(projectId: string, limit?: number): Promise<SlackMessage[]>
  /** 프로젝트 대화 모아 보기: 인트라넷 채팅 · 슬랙 · 카톡 · 메일 · 외부 협업방 (최근 것부터 · before 보다 앞) */
  projectTimeline(projectId: string, before?: string | null): Promise<TimelineItem[]>
  /** 메일 첨부를 드라이브 수신방에 저장한 파일 (프로젝트 · 거래처) */
  listMailFiles(projectId: string, clientId: string | null): Promise<MailFile[]>
  /** 끌어다 놓은 파일을 수신방/거래처/프로젝트/분류 에 올릴 주소 (2026-11-01) */
  inboxUploadStart(projectId: string, f: { name: string; mime: string; size: number }): Promise<{ url: string; folder_id: string; kind: string }>
  /** 올린 파일 기록 · 프로젝트 01.수신 바로가기 */
  inboxUploadDone(projectId: string, f: { file_id: string; folder_id: string; kind: string; name: string }): Promise<void>
  /** 프로젝트 계약서 · 견적서 (파일은 드라이브 수신방 · 여기는 이름 · 주소) */
  listProjectDocs(projectId: string): Promise<ProjectDoc[]>
  /** 저장한 문서 id 를 돌려줌 (체험 모드는 null) */
  addProjectDoc(row: { project_id: string; kind: ProjectDoc['kind']; name: string; url: string }): Promise<string | null>
  removeProjectDoc(id: string): Promise<void>
  /** 견적 · 계약 차수 기록 (project_documents — 제목 · 차수 · 상태 · 공급가 · 드라이브 주소 · 2026-12-20 화면에 보임) */
  listProjectDocuments(projectId: string): Promise<DocVersion[]>
  /** 모든 프로젝트의 확정 견적 (결제 점검의 금액 대조) */
  listConfirmedQuotes(): Promise<DocVersion[]>
  setProjectDocumentStatus(id: string, status: DocVersionStatus): Promise<void>
  /** 올린(드라이브에 있는) 견적서 · 계약서 · 제안서를 차수 한 줄로 (2026-12-31 · 같은 파일은 한 번만) → 줄 id · 다른 프로젝트에 적힌 파일이면 null */
  addProjectDocument(p: NewDocVersion): Promise<string | null>
  /** 사람이 확인한 공급가 (읽은 금액 '맞음' · 직접 적기) */
  setProjectDocumentAmount(id: string, n: number): Promise<void>
  /** 문서 이름 고치기 · 다른 문서에 합치기 (최신 표시도 함께 다시 정함) */
  renameProjectDocument(ids: string[], title: string): Promise<void>
  /** 그 프로젝트의 대표 확인 요청 (취소 제외 · 새것부터 · 2026-12-31) */
  listDocConfirms(projectId: string): Promise<DocConfirm[]>
  /** 대표 확인 받기 → 결재 id (같은 파일의 대기 요청이 있으면 그 id) */
  requestDocConfirm(docId: string, p: { due: string | null; note: string; label: string }): Promise<string>
  /** 확인 화면이 읽는 것 (지금 파일 · 앞 차수 · 지난 의견) */
  lookDocConfirm(approvalId: string): Promise<DocConfirmLook | null>
  /** 확인(ok) 또는 고칠 것(comment 필수) — seen 은 화면이 보여 준 그 파일과 금액(공급가, 없으면 읽은 금액) */
  decideDocConfirm(approvalId: string, ok: boolean, comment: string | null, seen: { drive: string | null; mark: string | null; amount: number | null }): Promise<void>
  /** 제출 마감과 거꾸로 계산해 만든 할 일 */
  getProjectBid(projectId: string): Promise<ProjectBid | null>
  /** due 가 null 이면 마감을 지움 */
  saveProjectBid(projectId: string, p: { due: string | null; owner_id: string | null; place: string | null }): Promise<void>
  /** 협력업체 통장사본 (업체 기억 payee_book · 키 = payeeKey(업체 이름)) */
  listPayeeBankbooks(): Promise<Record<string, { url: string; name: string | null }>>
  setPayeeBankbook(payee: string, url: string | null, name: string | null): Promise<void>
  /** 발주 리스트 (견적서를 올리면 자동으로 채워짐 · project_order_lines) */
  listOrderLines(projectId: string): Promise<OrderLine[]>
  /** 견적서 한 건에서 읽은 줄로 바꿔 넣음 (같은 견적서의 예전 줄은 지움) */
  replaceOrderLines(projectId: string, docId: string, rows: import('./orderList').OrderRow[]): Promise<void>
  saveOrderLine(row: Partial<OrderLine> & ({ id: string } | { project_id: string; item: string })): Promise<void>
  removeOrderLine(id: string): Promise<void>
  /** 취재 자료 올리기: 올릴 드라이브 폴더 id · 최근 올린 묶음 · 묶음 저장(같은 폴더면 파일만 더함) */
  fieldUploadFolder(): Promise<string | null>
  listFieldUploads(limit?: number, projectId?: string): Promise<FieldUpload[]>
  /** 큰 파일 이어 올리기 주소 (취재 자료 폴더 안에만) · 못 만들면 null */
  /** small previews of field photos kept in the intranet (Drive file id → signed url · only the ones that exist) */
  fieldPreviewUrls(ids: string[]): Promise<Record<string, string>>
  saveFieldPreview(id: string, jpeg: Blob): Promise<void>
  /** 현장 사진을 돌려 본 각도 (파일 id → 90 · 180 · 270) */
  fieldTurns(ids: string[]): Promise<Record<string, number>>
  setFieldTurn(id: string, turn: number): Promise<void>
  fieldUploadSession(f: { name: string; mime: string; size: number; parent: string }): Promise<string | null>
  /** 휴대폰 현장 사진 → 프로젝트 드라이브 '03.현장일보/01.현장사진/<YYMMDD>_현장사진' 이어 올리기 주소. 프로젝트 폴더가 없으면 null */
  siteUploadStart(projectId: string, f: { name: string; mime: string; size: number; day: string }): Promise<{ url: string; folder_id: string; folder_name: string } | null>
  /** 제출 · 계약 자료 (2026-12-17): 프로젝트 드라이브 01.협의자료/04.계약서 · 02.발신/<YYYYMMDD> - <종류> 이어 올리기 주소 · 프로젝트에 드라이브 폴더가 없으면 null */
  submitDocStart(projectId: string, kind: string, f: { name: string; mime: string; size: number; day: string }): Promise<{ url: string; folder_id: string; path: string } | null>
  /** 올린 파일을 드라이브 색인에 적음 (화면에 바로 · 수신방 '수신 자료'로 안 올라감) */
  submitDocDone(projectId: string, f: { file_id: string; folder_id: string; slot?: string }): Promise<DriveIndexFile | null>
  /** 프로젝트 화면의 폴더 칸 (2027-01-02): 표준 자리마다 건수 · 최근 · 드라이브 폴더 / 한 자리의 파일(최근 200개) / 그 폴더로 올릴 주소(폴더가 없으면 null · 올린 뒤 submitDocDone 에 slot) */
  projectFolders(projectId: string): Promise<{ mail: number; rows: FolderCount[] }>
  projectFolderFiles(projectId: string, keys: string[], only?: 'all' | 'own' | 'docs'): Promise<DriveIndexFile[]>
  folderUploadStart(projectId: string, slot: string, f: { name: string; mime: string; size: number }): Promise<{ url: string; folder_id: string; path: string } | null>
  /** 회의 녹음 · 받아쓴 글 (2026-12-21 화이트보드 '회의 녹음'): 프로젝트 드라이브 01.협의자료/03.회의록/<YYMMDD>_회의 이어 올리기 주소 · 폴더가 없으면 null · 올린 뒤 submitDocDone 으로 기록 */
  meetingUploadStart(projectId: string, f: { name: string; mime: string; size: number; day: string }): Promise<{ url: string; folder_id: string; path: string } | null>
  saveFieldUpload(row: Pick<FieldUpload, 'shot_on' | 'place' | 'memo' | 'project_id' | 'folder_id' | 'folder_url' | 'files'> & { in_project?: boolean }): Promise<FieldUpload>
  gmailStatus(): Promise<{ connected: boolean; synced_at?: string; fetched?: number; saved?: number; failed?: number; pending?: boolean; backfill_pending?: boolean; refresh_pending?: boolean } | null>
  /** 프로젝트 메일 새로고침: 회사 메일함 최근 2일 바로 받기 (팀원 누구나 · 1분에 한 번) */
  gmailRefresh(): Promise<{ fetched: number; saved: number; skipped?: boolean; failed?: number; pending?: boolean }>
  gmailSync(days?: number): Promise<{ fetched: number; saved: number; failed?: number; pending?: boolean }>
  /** 관리자 · 지금 동기화 (full 이면 전체 다시 훑기) */
  driveSync(full?: boolean): Promise<{ mode: 'full' | 'changes'; files: number; changed: number }>

  // 휴가
  listLeave(): Promise<LeaveRecord[]>
  /** 본인 신청(상태 '신청') · 관리자는 다른 사람 것도 status 와 함께 등록 */
  createLeave(r: Pick<LeaveRecord, 'profile_id' | 'kind' | 'start_date' | 'end_date' | 'days' | 'reason'> & { status?: LeaveRecord['status'] }): Promise<void>
  decideLeave(id: string, status: '승인' | '반려'): Promise<void>
  deleteLeave(id: string): Promise<void>

  // AI 팀원 직접 지시
  listAgentInstructions(id?: string): Promise<AgentInstruction[]>
  /** 지시 id 를 돌려줌 (검색창에서 답을 바로 보여 주기 위해) */
  instructAgent(agentId: string, instruction: string): Promise<string>
  deleteAgentInstruction(id: string): Promise<void>
  /** AI 처리 기록 (관리자 · 사람 팀장 · 요청 본인) */
  listAgentActions(): Promise<AgentActionLog[]>
}

/** PC 프로그램 접속 기록 → IP 별 사람 수 · 날 수 (회사 IP 찾기) */
export function groupIps(rows: { user_id: string; day: string; ip: string; last_at: string }[]) {
  const m = new Map<string, { users: Set<string>; days: Set<string>; last: string }>()
  for (const r of rows) {
    const g = m.get(r.ip) ?? { users: new Set<string>(), days: new Set<string>(), last: r.last_at }
    g.users.add(r.user_id)
    g.days.add(r.day)
    if (r.last_at > g.last) g.last = r.last_at
    m.set(r.ip, g)
  }
  return [...m].map(([ip, g]) => ({ ip, users: g.users.size, days: g.days.size, last: g.last })).sort((a, b) => b.users - a.users || b.days - a.days)
}

export class ApiError extends Error {}

/** Supabase/Postgres 오류를 한국어 메시지로 */
export function friendlyError(e: unknown): string {
  if (e instanceof UploadRecordResolutionError) return e.message
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e)
  if (/Invalid login credentials/i.test(msg)) return '이메일 또는 비밀번호가 맞지 않습니다. 관리자에게 받은 이메일 주소를 그대로 입력했는지 확인하고, 계속 안 되면 관리자에게 비밀번호 재설정을 요청하세요.'
  if (/row-level security|permission denied/i.test(msg)) return '권한이 없습니다.'
  if (/duplicate key/i.test(msg)) return '이미 같은 이름이 있습니다.'
  if (/violates check constraint/i.test(msg)) return '입력값을 확인해 주세요.'
  if (/Failed to fetch|NetworkError/i.test(msg)) return '네트워크 연결을 확인해 주세요.'
  if (/brand_contacts_email|email.*already/i.test(msg)) return '이미 등록된 이메일입니다.'
  return msg
}

export interface OrderLine extends Omit<import('./orderList').OrderRow, never> {
  id: string
  project_id: string
  doc_id: string | null
  sort: number
  ordered_at: string | null
  created_at: string
  /** 조정 금액 — 견적 금액을 협의로 조정한 값(줄 합계). 있으면 이익 · 마진율은 이 금액 기준 */
  adj_amount?: number | null
}

export interface ProjectDoc {
  id: string
  project_id: string
  kind: '계약서' | '견적서'
  name: string
  url: string
  created_by: string | null
  created_at: string
}
