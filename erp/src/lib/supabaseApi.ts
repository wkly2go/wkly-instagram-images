import { bindStudioEditor } from './studioEditor'
import type { CapabilityResult } from './capability'
import { cleanFolded } from './menuFold'
import type { DocVersion } from './submitDocs'
import type { DocConfirm, DocConfirmLook } from './docConfirm'
import type { SenderRule, UnlinkedSender } from './mailSenders'
import type { ContactSuggestion } from './contactSuggest'
import type { UsageCheck } from './usageChecks'
import type { Poll } from './polls'
import { getCompany } from './company'
import { createSupabaseSalesStrategyApi } from './salesStrategyApi'
import type { FolderCount } from '../../supabase/functions/drive-upload/projectFolders.ts'
import { createSupabaseDesignApi } from './designApi'
import type { EstimateShare } from './estimateShare'
import { createSupabaseIlwiApi } from './ilwiApi'
import { createSupabaseGovApi } from './govApi'
import { createSupabaseAcctApi } from './acctApi'
import { createSupabaseCollabApi } from './collabApi'
import { createSupabaseContentReviewApi } from './contentReviewApi'
import { createSupabaseContentPerfApi } from './contentPerfApi'
import { createSupabaseAdPlanApi } from './adPlan'
import { createSupabaseAbTestApi } from './abTestApi'
import { createSupabaseLabApi } from './studio/labApi'
import type { ContentPlansApi } from './contentPlansApi'
import type { PlanApi } from './planMoney'
import type { AdBatchApi } from './studio/adBatchApi'
import type { AutoWeekApi } from './studio/autoWeekApi'
import type { AdPhotosApi } from './studio/adPhotosApi'
import { lazyApi } from './lazyApi'
import type { BidApi } from './bidApi'
import type { MailSendApi } from './mailApi'
import type { WaitingApi } from './waiting'
import type { FollowApi } from './followApi'
import { createSupabaseReelPublishApi } from './reelPublishApi'
import type { CommentApi } from './commentApi'
import type { BacklinkApi } from './studio/backlinkApi'
import type { DraftApi } from './studio/draftApi'
import type { OutreachApi } from './studio/outreachApi'
import { createSupabaseTrafficApi } from './trafficApi'
import type { SearchIndexApi } from './searchIndexApi'
import type { SeoDeskApi } from './seoDeskApi'
import type { ConnectApi } from './connectApi'
import type { AiTeamApi } from './aiTeamApi'
import { createSupabaseStudioApi } from './studio/studioApi'
import { createSupabaseTrashApi } from './studio/trashApi'
import { createSupabaseTemplateApi } from './studio/templateApi'
import type { InterviewArticleApi } from './studio/interviewArticleApi'
import type { LetterApi } from './studio/letterApi'
import type { HomePostApi } from './studio/homePostApi'
import type { TrendApi } from './studio/trendApi'
import type { StoryApi } from './studio/storyApi'
import type { PopupApi } from './studio/popupApi'
import type { PopupItemApi } from './studio/popupItemApi'
import { AI_TEAM_NAMES, ARTICLE_NAMES, BACKLINK_NAMES, CONNECT_NAMES, FIGMA_NAMES, FOLLOW_NAMES, HOME_NAMES, INDEX_NAMES, SEO_DESK_NAMES, LETTER_NAMES, MAIL_NAMES, STORY_NAMES, TREND_NAMES, WAIT_NAMES } from './lazyNames'
import { POPUP_ITEM_NAMES, POPUP_NAMES } from './studio/popupNames'
import { createSupabaseBoardApi } from './boardApi'
import type { FigmaApi } from './figmaApi'
import { createSupabaseNaverMailApi } from './naverMailApi'
import { createSupabasePersonalAccountsApi } from './personalAccountsApi'
import { createSupabaseBoardAiApi } from './boardAiApi'
import { createSupabaseAdminConsoleApi } from './adminConsoleApi'
import { createSupabaseCompanyApi } from './companyApi'
import { createSupabasePlansApi } from './plansApi'
import { createSupabaseAdAutopilotApi } from './adAutopilotApi'
import { createSupabaseVideoEditsApi } from './videoEditsApi'
import { createSupabaseApiAgentsApi } from './apiAgentsApi'
import { createSupabaseCompetitorApi } from './competitorApi'
import { createSupabaseSalesReportApi } from './salesReport'
import { createSupabaseGrowthApi } from './growthApi'
import { createSupabaseSalesApi } from './salesApi'
import { createSitePreviewBackfill, makeImagePreview, sitePreviewPath } from './imagePreview'
import { APPROVAL_LIST_COLUMNS, RESEARCH_LIST_COLUMNS, bodySearchPattern } from './reportReads'
import { searchSupabaseProspectingClients } from './prospectingClientSearch'
import type { ApprovalSummary, ResearchSummary } from './types'
import { createSupabaseMarketingApi } from './marketingApi'
import { readNavigationCounts } from './navigationCounts'
import { createBurstKey, createPendingReads } from './pendingReads'
import { createSignedUrlCache } from './signedUrlCache'
import { resolveUploadedRecord } from './uploadRecord'
import { removeStoredObject } from './storageRemoval'
import type { BankQuestion, InterviewFile, InterviewForm } from './interviewForms'
import { PAGE_SIZE, type TimelineItem } from './projectTimeline'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { startMeetingProcessing } from './meetingProgress'
import { isHiddenName, isReferencePath } from './gdrive'
import type { FieldUpload, KakaoImport, KakaoMessage, MailFile, SlackChannel, SlackLink, SlackMessage, LedgerStatus, MailItem, MaterialItem, MaterialMove, MaterialStockRow } from './types'
import { ApiError, CHAT_FILE_MAX, EXCHANGE_FILE_MAX, groupIps, type AgentDraft, type Api, type DriveEnsureResult, type DriveFolder, type DriveStatus, type ImportResult, type OrderLine } from './api'
import { desktop } from './desktop'
import { ilikeOr, searchWords } from './nfc'
import type {
  SavedItem,
  Subscription,
  PersonalEvent,
  TaxInvoice,
  TaxInvoiceSummary,
  ExchangeFile,
  ProjectDriveFile,
  DriveIndexFile, SiteFolderRow,
  AiAgent,
  AgentSchedule,
  ApprovalActivity,
  ProjectContact,
  ProjectMember,
  AttendanceDevice,
  AccessLog,
  AttendanceCheckin,
  AttendanceMonthRow,
  DecideStatus,
  Department,
  WorkPlan,
  Note,
  WeeklyReport,
  AdminOverview,
  AgentToken,
  AppNotification,
  Approval,
  AdminReport,
  ApprovalRoute,
  BrandContact,
  BudgetLine,
  Attendance,
  HrRecord,
  LeaveRecord,
  AgentInstruction,
  AgentActionLog,
  ChatMessage,
  ChatRead,
  ChatRoom,
  ChatRoomSummary,
  Client,
  Contact,
  EmailTemplate,
  Payment,
  Profile,
  Project,
  FinanceLog,
  ProjectFinance,
  AdCampaign,
  AdCreative,
  AdReport,
  WebInquiry,
  InquiryThread,
  SalesInterview,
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
  SiteMarkPending,
  SiteDriveStatus,
  SitePlan,
  DrawingPin,
  MeetingRecording,
  LedgerEntry,
  LedgerFile,
  LedgerRecurring,
} from './types'

function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new ApiError(res.error.message)
  return res.data as T
}

/** RLS 로 막힌 update/delete 는 오류 없이 0행이 되므로 행 수를 확인 */
function mustAffect<T>(res: { data: T[] | null; error: { message: string } | null }): T[] {
  const rows = must(res) ?? []
  if (rows.length === 0) throw new ApiError('권한이 없거나 이미 처리된 항목입니다.')
  return rows
}

function strip<T extends object>(obj: T, keys: string[]): Partial<T> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) if (!keys.includes(k) && v !== undefined) out[k] = v
  return out as Partial<T>
}

const READONLY = ['id', 'created_at', 'updated_at', 'created_by', 'can_decide', 'completed_at', 'edited_at', 'reminded_at', 'opt_out_at', 'updated_by']

/** 서버 함수가 400 · 500 으로 돌려준 { error } 글을 꺼냄 (없으면 기본 문구) */
async function fnError(error: unknown, fallback: string): Promise<string> {
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    try {
      const b = (await ctx.clone().json()) as { error?: string }
      if (b?.error) return b.error
    } catch {
      /* 글이 아니면 기본 문구 */
    }
  }
  return fallback
}

const fieldPreviewCache = new Map<string, { url: string; exp: number }>()

export function createSupabaseApi(url: string, key: string): Api {
  const sb: SupabaseClient = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true },
  })
  bindStudioEditor(sb)
  const reads = createPendingReads()
  const roomsKey = createBurstKey('chat_rooms')
  const signedUrls = createSignedUrlCache()
  let activeUserId: string | null = null
  let profileAccess: string | undefined
  const setReadScope = (userId: string | null) => {
    if (activeUserId !== userId) profileAccess = undefined
    activeUserId = userId
    reads.setScope(userId)
    signedUrls.setScope(userId)
  }

  async function save<T extends { id?: string }>(table: string, row: T): Promise<T> {
    const body = strip(row, READONLY) as Record<string, unknown>
    if (row.id) {
      const rows = mustAffect(await sb.from(table).update(body).eq('id', row.id).select())
      return rows[0] as T
    }
    return must(await sb.from(table).insert(body).select().single()) as T
  }

  async function remove(table: string, id: string | number) {
    mustAffect(await sb.from(table).delete().eq('id', id).select('id'))
  }

  /** Supabase 기본 1,000줄 제한을 넘어 전부 읽기 (정렬은 build 에서) */
  const DRIVE_COLS = 'id,project_id,name,mime_type,parent_id,path,url,icon_url,size,modified_at,modified_by'
  const DRIVE_LIST_MAX = 5000
  /** 파일이 너무 많아 최근 것만 받은 프로젝트 */
  const driveCut = new Set<string>()
  // 숨김 파일(._ · .DS_Store 등) · 참고 자료 폴더는 목록에서 뺌 · 받는 사이 순서가 밀려 겹친 줄도 한 번만
  const shownFiles = (rows: DriveIndexFile[]) => {
    const seen = new Set<string>()
    return rows.filter(f => !seen.has(f.id) && !!seen.add(f.id) && !isHiddenName(f.name) && !isReferencePath(f.name, f.path))
  }

  async function pageAll<T>(build: () => { range: (a: number, b: number) => PromiseLike<{ data: unknown; error: unknown }> }, max = Infinity): Promise<T[]> {
    const out: T[] = []
    const size = 1000
    for (let from = 0; ; from += size) {
      const rows = must((await build().range(from, from + size - 1)) as never) as T[]
      out.push(...rows)
      if (rows.length < size || out.length >= max) return out
    }
  }

  /** 회사 구글 드라이브 함수 호출: 연결 안 됨(409)은 null */
  const invokeDrive = async <T,>(payload: object): Promise<T | null> => {
    const { data, error } = await sb.functions.invoke('gdrive', { body: payload })
    if (error) {
      const ctx = (error as { context?: Response }).context
      let body: { error?: string; not_connected?: boolean } = {}
      try {
        body = ctx ? await ctx.json() : {}
      } catch {
        /* 본문 없음 */
      }
      if (body.not_connected || ctx?.status === 404) return null
      throw new ApiError(body.error || error.message)
    }
    return data as T
  }

  /** 관리자 Edge Function 호출 (팀원 추가 · 비밀번호 재설정) */
  const invokeAdminFn = async (payload: object): Promise<{ id?: string } | null> => {
    const { data, error } = await sb.functions.invoke('admin-create-user', { body: payload })
    if (error) {
      const ctx = (error as { context?: Response }).context
      let detail = ''
      try {
        detail = ctx ? ((await ctx.json()) as { error?: string }).error ?? '' : ''
      } catch {
        /* 본문 없음 */
      }
      if (ctx?.status === 404) throw new ApiError("팀원 관리 기능(Edge Function 'admin-create-user')이 아직 배포되지 않았습니다. README 의 '팀원 추가 기능 켜기'를 참고하세요.")
      throw new ApiError(detail || error.message)
    }
    if ((data as { error?: string })?.error) throw new ApiError((data as { error: string }).error)
    return (data as { id?: string } | null) ?? null
  }

  // 현장 사진 미리보기: 예전 사진(미리보기 없이 올린 것)은 목록에서 처음 보일 때 만들어 저장소에 넣는다 (lib/imagePreview.ts)
  const sitePreviews = createSitePreviewBackfill({
    bucket: () => sb.storage.from('site-photos'),
    signed: (path, load) => signedUrls.get({ bucket: 'site-photos', path }, load),
    invalidate: path => signedUrls.invalidate('site-photos', path, { keepPending: true }),
    scope: () => activeUserId,
  })

  return {
    ...createSupabaseSalesApi(sb),
    ...createSupabaseSalesStrategyApi(sb),
    ...createSupabaseDesignApi(sb),
    ...createSupabaseIlwiApi(sb),
    ...createSupabaseGovApi(sb),
    ...createSupabaseAcctApi(sb),
    ...createSupabaseCollabApi(sb),
    ...createSupabaseContentReviewApi(sb),
    ...createSupabaseContentPerfApi(sb),
    ...createSupabaseAdPlanApi(sb),
    ...createSupabaseAbTestApi(sb),
    ...createSupabaseLabApi(sb),
    ...lazyApi<MailSendApi>(() => import('./mailApi').then(m => m.createSupabaseMailApi(sb)), MAIL_NAMES),
    ...lazyApi<FollowApi>(() => import('./followApi').then(m => m.createSupabaseFollowApi(sb)), FOLLOW_NAMES),
    ...lazyApi<WaitingApi>(() => import('./waitingApi').then(m => m.createSupabaseWaitingApi(sb)), WAIT_NAMES),
    ...lazyApi<BidApi>(() => import('./bidApi').then(m => m.createSupabaseBidApi(sb)), { getProjectBid: 1, saveProjectBid: 1, createReceipts: 1, addInvoiceTasks: 1 }),
    ...lazyApi<ContentPlansApi>(() => import('./contentPlansApi').then(m => m.createSupabaseContentPlansApi(sb)), { contentPlans: 1, saveContentPlan: 1, studioDrafts: 1 }),
    ...lazyApi<PlanApi>(() => import('./planApi').then(m => m.createSupabasePlanApi(sb)), { listPlanItems: 1, savePlanItem: 1, removePlanItem: 1, planMoney: 1, planRates: 1, planGoals: 1, savePlanGoals: 1 }),
    ...lazyApi<AdPhotosApi>(() => import('./studio/adPhotosApi').then(m => m.createSupabaseAdPhotosApi(sb)), { adPhotos: 1, setAdPhotoActive: 1 }),
    ...lazyApi<DraftApi>(() => import('./studio/draftApi').then(m => m.createSupabaseDraftApi(sb)), { listDrafts: 1, draft: 1, draftOfReview: 1, linkDraftHome: 1, saveDraft: 1, setDraft: 1, askTrend: 1 }),
    ...lazyApi<OutreachApi>(() => import('./studio/outreachApi').then(m => m.createSupabaseOutreachApi(sb)), { outreachDesk: 1, listOutreach: 1, switchOutreach: 1, findPopups: 1, approveOutreach: 1, setOutreach: 1, permitMails: 1, sendPermitMail: 1 }),
    ...lazyApi<AutoWeekApi>(() => import('./studio/autoWeekApi').then(m => m.createSupabaseAutoWeekApi(sb)), { autoDesk: 1, autoSlots: 1, autoRoundups: 1, autoPopups: 1, setPermit: 1, switchAuto: 1, makeAuto: 1, rewriteHowto: 1, approveAuto: 1, setAuto: 1, readyAuto: 1, saveMeal: 1 }),
    ...lazyApi<AdBatchApi>(() => import('./studio/adBatchApi').then(m => m.createSupabaseAdBatchApi(sb)), { adBatchDesk: 1, adBatches: 1, makeAdBatch: 1, decideAdBatch: 1, switchAdBatch: 1 }),
    ...createSupabaseReelPublishApi(sb),
    ...lazyApi<CommentApi>(() => import('./commentApi').then(m => m.createSupabaseCommentApi(sb)), { commentDesk: 1, listComments: 1, switchCommentReply: 1, checkComments: 1, sendComment: 1, skipComment: 1, caredComment: 1, hideComment: 1, connectYoutubeComments: 1 }),
    ...lazyApi<BacklinkApi>(() => import('./studio/backlinkApi').then(m => m.createSupabaseBacklinkApi(sb)), BACKLINK_NAMES),
    ...createSupabaseTrafficApi(sb),
    ...lazyApi<SearchIndexApi>(() => import('./searchIndexApi').then(m => m.createSupabaseSearchIndexApi(sb)), INDEX_NAMES),
    ...lazyApi<SeoDeskApi>(() => import('./seoDeskApi').then(m => m.createSupabaseSeoDeskApi(sb)), SEO_DESK_NAMES),
    ...lazyApi<AiTeamApi>(() => import('./aiTeamApi').then(m => m.createSupabaseAiTeamApi(sb)), AI_TEAM_NAMES),
    ...lazyApi<ConnectApi>(() => import('./connectApi').then(m => m.createSupabaseConnectApi(sb)), CONNECT_NAMES),
    ...createSupabaseStudioApi(sb),
    ...createSupabaseTrashApi(sb),
    ...createSupabaseTemplateApi(sb),
    ...lazyApi<InterviewArticleApi>(() => import('./studio/interviewArticleApi').then(m => m.createSupabaseInterviewArticleApi(sb)), ARTICLE_NAMES),
    ...lazyApi<LetterApi>(() => import('./studio/letterApi').then(m => m.createSupabaseLetterApi(sb)), LETTER_NAMES),
    ...lazyApi<HomePostApi>(() => import('./studio/homePostApi').then(m => m.createSupabaseHomePostApi(sb)), HOME_NAMES),
    ...lazyApi<TrendApi>(() => import('./studio/trendApi').then(m => m.createSupabaseTrendApi(sb)), TREND_NAMES),
    newsroom: async () => (await import('./studio/newsApi')).createNewsApi(sb),
    ...lazyApi<StoryApi>(() => import('./studio/storyApi').then(m => m.createSupabaseStoryApi(sb)), STORY_NAMES),
    ...lazyApi<PopupApi>(() => import('./studio/popupApi').then(m => m.createSupabasePopupApi(sb)), POPUP_NAMES),
    ...lazyApi<PopupItemApi>(() => import('./studio/popupItemApi').then(m => m.createSupabasePopupItemApi(sb)), POPUP_ITEM_NAMES),
    ...createSupabaseBoardApi(sb),
    ...lazyApi<FigmaApi>(() => import('./figmaApi').then(m => m.createSupabaseFigmaApi(sb)), FIGMA_NAMES),
    ...createSupabaseNaverMailApi(sb),
    ...createSupabasePersonalAccountsApi(sb),
    ...createSupabaseBoardAiApi(sb),
    ...createSupabaseAdminConsoleApi(sb),
    ...createSupabaseCompanyApi(sb),
    ...createSupabasePlansApi(sb),
    ...createSupabaseAdAutopilotApi(sb),
    ...createSupabaseVideoEditsApi(sb),
    ...createSupabaseApiAgentsApi(sb),
    ...createSupabaseCompetitorApi(sb),
    ...createSupabaseSalesReportApi(sb),
    ...createSupabaseGrowthApi(sb),
    ...createSupabaseMarketingApi(sb, signedUrls),
    mode: 'supabase',
    invalidateReadRequests: () => reads.clear(),
    getNavigationCounts: viewer => readNavigationCounts(sb, viewer),

    async getSessionUserId() {
      const { data } = await sb.auth.getSession()
      setReadScope(data.session?.user.id ?? null)
      return data.session?.user.id ?? null
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((event, session) => {
        setReadScope(session?.user.id ?? null)
        if (event === 'USER_UPDATED') { reads.clear(); signedUrls.clear() }
        cb(session?.user.id ?? null)
      })
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) throw new ApiError(error.message)
    },
    hrDesk: async () => (await import('./hrDesk')).createHrDeskApi(sb),
    intern: async (fn, args) => must(await sb.rpc(`intern_${fn}`, args)),
    prefs: async put => must(await sb.rpc('my_prefs', { p_put: put ?? null })),
    async signOut() {
      setReadScope(null)
      // 로그아웃하면 이 브라우저의 PC 알림 등록도 지움 — 다음 사람이 쓰는 PC 에 내 알림이 뜨지 않게 (대표 지시 2026-11-16 '알람은 해당 팀원에게만')
      try {
        const reg = await navigator.serviceWorker?.getRegistration('/')
        const sub = await reg?.pushManager.getSubscription()
        if (sub) await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
      } catch {
        /* 알림을 안 쓰는 브라우저 */
      }
      // 이 브라우저에 보관한 화이트보드 사진도 지움 (다음 사람이 쓰는 PC 에 남지 않게)
      try { await caches.delete('wkly-board-files') } catch { /* 보관함 없는 브라우저 */ }
      await sb.auth.signOut()
    },
    async changePassword(password) {
      const { error } = await sb.auth.updateUser({ password })
      if (error) throw new ApiError(error.message)
    },
    async isActiveMember() {
      return Boolean(must(await sb.rpc('is_active_member')))
    },

    async listProfiles() {
      const rows = must(await sb.from('profiles').select('*').order('created_at')) as Profile[]
      const self = rows.find(p => p.id === activeUserId)
      const access = self ? `${self.role}:${self.active}` : 'unavailable'
      if (profileAccess !== undefined && profileAccess !== access) { reads.clear(); signedUrls.clear() }
      profileAccess = access
      return rows
    },
    async updateProfile(id, patch) {
      mustAffect(await sb.from('profiles').update(patch).eq('id', id).select('id'))
      if (id === activeUserId && (patch.role !== undefined || patch.active !== undefined)) { reads.clear(); signedUrls.clear() }
    },

    async listClients() {
      return must(await sb.from('clients').select('*').order('name')) as Client[]
    },
    searchProspectingClients: query => searchSupabaseProspectingClients(sb, query),
    saveClient: c => save('clients', c) as Promise<Client>,
    deleteClient: id => remove('clients', id),
    async listContacts(clientId) {
      if (!clientId) return must(await sb.from('contacts').select('*').limit(5000)) as Contact[]
      return must(await sb.from('contacts').select('*').eq('client_id', clientId).order('is_primary', { ascending: false }).order('created_at')) as Contact[]
    },
    saveContact: c => save('contacts', c) as Promise<Contact>,
    deleteContact: id => remove('contacts', id),

    async listProjects() {
      return reads.run('projects', async () => must(await sb.from('projects').select('*').order('start_date', { ascending: false, nullsFirst: false })) as Project[])
    },
    async projectCovers() {
      const rows = await reads.run('project_covers', async () => must(await sb.from('project_covers').select('project_id, path')) as { project_id: string; path: string }[])
      if (!rows.length) return {}
      const urls = await signedUrls.getMany(rows.map(r => ({ bucket: 'project-covers', path: r.path })), async missing => {
        const r = await sb.storage.from('project-covers').createSignedUrls(missing.map(m => m.path), 3600)
        if (r.error) throw r.error
        return missing.map(m => r.data.find(d => d.path === m.path)?.signedUrl ?? '')
      }).catch(() => [] as string[])
      return Object.fromEntries(rows.map((r, i) => [r.project_id, urls[i] ?? '']).filter(([, u]) => u))
    },
    saveProject: p => save('projects', p) as Promise<Project>,
    deleteProject: id => remove('projects', id),
    async listTasks(filter = {}) {
      return reads.run(JSON.stringify(['tasks', filter.projectId ?? null, filter.from ?? null, filter.to ?? null]), async () => {
        let q = sb.from('tasks').select('*')
        if (filter.projectId) q = q.eq('project_id', filter.projectId)
        if (filter.from) q = q.gte('due_date', filter.from)
        if (filter.to) q = q.lte('due_date', filter.to)
        return must(await q.order('due_date', { nullsFirst: false }).order('created_at')) as Task[]
      })
    },
    saveTask: t => save('tasks', t) as Promise<Task>,
    deleteTask: id => remove('tasks', id),
    async taskToPersonal(id) {
      const { error } = await sb.rpc('task_to_personal', { p_task: id })
      if (error) throw error
    },

    async listWorkLogs(f) {
      let q = sb.from('work_logs').select('*')
      if (f.date) q = q.eq('log_date', f.date)
      if (f.from) q = q.gte('log_date', f.from)
      if (f.to) q = q.lte('log_date', f.to)
      if (f.q?.trim()) q = q.ilike('content', `%${f.q.trim().replace(/[%_]/g, '')}%`)
      if (f.userId) q = q.eq('user_id', f.userId)
      if (f.clientId) q = q.eq('client_id', f.clientId)
      if (f.projectId) q = q.eq('project_id', f.projectId)
      if (f.contactId) q = q.eq('contact_id', f.contactId)
      q = q.order('log_date', { ascending: false }).order('created_at', { ascending: !!f.date })
      if (f.limit) q = q.limit(f.limit)
      return must(await q) as WorkLog[]
    },
    saveWorkLog: l => save('work_logs', l) as Promise<WorkLog>,
    deleteWorkLog: id => remove('work_logs', id),
    async countWorkLogs(today) {
      const [t, all] = await Promise.all([
        sb.from('work_logs').select('id', { count: 'exact', head: true }).eq('log_date', today),
        sb.from('work_logs').select('id', { count: 'exact', head: true }),
      ])
      return { today: t.count ?? 0, total: all.count ?? 0 }
    },

    async listRooms() {
      // v3 는 알림 단계 · 멘션 수까지, v2 는 1:1 대화 멤버(members)까지. 아직 없는 DB 면 예전 함수로
      // 같은 신호로 메뉴 숫자 · 채팅 칸 · 비서 창 · 홈이 한꺼번에 부르므로 한 요청을 함께 씀 (2026-12-03)
      return reads.run(roomsKey(), async () => {
        const v3 = await sb.rpc('chat_room_summaries_v3')
        if (!v3.error) return v3.data as ChatRoomSummary[]
        const v2 = await sb.rpc('chat_room_summaries_v2')
        if (!v2.error) return v2.data as ChatRoomSummary[]
        return must(await sb.rpc('chat_room_summaries')) as ChatRoomSummary[]
      })
    },
    async listSaved() {
      return must(await sb.from('saved_items').select('*').is('done_at', null).order('created_at', { ascending: false }).limit(200)) as SavedItem[]
    },
    async saveForLater(item) {
      return must(await sb.from('saved_items').insert({ ...item, preview: item.preview.slice(0, 300) || '메시지' }).select().single()) as SavedItem
    },
    async tagChatProject(messageId, projectId, on) {
      must(await sb.rpc('chat_message_tag', { p_message: messageId, p_project: projectId, p_on: on }))
    },
    async chatMessageProjects(ids) {
      const out: Record<number, { project_id: string; auto: boolean }[]> = {}
      const list = ids.filter(id => id > 0).slice(-300)
      if (!list.length) return out
      const rows = must(await sb.from('chat_message_projects').select('message_id, project_id, auto').in('message_id', list)) as { message_id: number; project_id: string; auto: boolean }[]
      for (const r of rows) (out[r.message_id] ??= []).push({ project_id: r.project_id, auto: r.auto })
      return out
    },
    async finishSaved(id) {
      must(await sb.from('saved_items').update({ done_at: new Date().toISOString() }).eq('id', id))
    },
    async setRoomLevel(roomId, level) {
      const { data } = await sb.auth.getUser()
      must(await sb.from('chat_room_prefs').upsert({ user_id: data.user?.id, room_id: roomId, level, updated_at: new Date().toISOString() }))
    },
    async sendCard(roomId, content, card) {
      return must(await sb.from('chat_messages').insert({ room_id: roomId, content, attachment: { card, name: card.title || '카드' } }).select().single()) as ChatMessage
    },
    async createRoom(r) {
      return must(await sb.from('chat_rooms').insert(r).select().single()) as ChatRoom
    },
    deleteRoom: id => remove('chat_rooms', id),
    async setRoomMembers(roomId, members) {
      return must(await sb.rpc('chat_room_set_members', { p_room: roomId, p_members: members })) as string[]
    },
    async createGroupRoom(members) {
      const { data: u } = await sb.auth.getUser()
      const all = [...new Set([u.user?.id, ...members].filter((x): x is string => !!x))]
      return must(await sb.from('chat_rooms').insert({ name: `group:${Date.now().toString(36)}:${all.slice().sort().join(":")}`, members: all, created_by: u.user?.id }).select().single()) as ChatRoom
    },
    async openMyAssistant() {
      return must(await sb.rpc('my_assistant')) as { agent_id: string; room_id: string }
    },
    async assistantSettings(patch) {
      const r = must(await sb.rpc('my_assistant_settings', { p_name: patch?.name ?? null, p_instructions: patch?.instructions ?? null })) as { agent_id: string; name: string; instructions: string | null }
      return { ...r, instructions: r.instructions ?? '' }
    },
    async listPcCommands() {
      const since = new Date(Date.now() - 10 * 60_000).toISOString()
      return must(await sb.from('pc_commands').select('id, kind, args, room_id, created_at').eq('status', '대기').gte('created_at', since).order('created_at').limit(5)) as { id: string; kind: string; args: Record<string, unknown>; room_id: string | null; created_at: string }[]
    },
    async finishPcCommand(id, status) {
      return !!must(await sb.rpc('pc_command_finish', { p_id: id, p_status: status }))
    },
    async assistantNotes() {
      return must(await sb.from('assistant_notes').select('id, note, created_at').order('created_at')) as { id: string; note: string; created_at: string }[]
    },
    async addAssistantNote(note) {
      const { data } = await sb.auth.getUser()
      must(await sb.from('assistant_notes').insert({ owner_id: data.user?.id, note }))
    },
    async removeAssistantNote(id) {
      must(await sb.from('assistant_notes').delete().eq('id', id))
    },
    async assistantPermissions() {
      return must(await sb.from('assistant_permissions').select('capability, status, reason')) as { capability: string; status: '요청' | '허용' | '거절'; reason: string }[]
    },
    async decideAssistantPermission(capability, allow) {
      must(await sb.rpc('assistant_permission_decide', { p_capability: capability, p_allow: allow }))
    },
    async openDm(otherId) {
      return must(await sb.rpc('chat_open_dm', { p_other: otherId })) as string
    },
    async listMessages(roomId, limit = 150) {
      const rows = must(await sb.from('chat_messages').select('*').eq('room_id', roomId).order('created_at', { ascending: false }).limit(limit)) as ChatMessage[]
      return rows.reverse()
    },
    async sendMessage(roomId, content, parentId) {
      return must(await sb.from('chat_messages').insert({ room_id: roomId, content, ...(parentId ? { parent_id: parentId } : {}) }).select().single()) as ChatMessage
    },
    async reactMessage(id, emoji) {
      return (must(await sb.rpc('chat_react', { p_message: id, p_emoji: emoji })) ?? {}) as Record<string, string[]>
    },
    async sendFile(roomId, file, caption) {
      if (file.size > CHAT_FILE_MAX) throw new ApiError('파일은 20MB 까지 보낼 수 있습니다.')
      // 저장소 경로는 영문만: 원래 이름은 메시지에 남김
      const ext = (file.name.match(/\.[A-Za-z0-9]{1,8}$/)?.[0] ?? '').toLowerCase()
      const path = `${roomId}/${crypto.randomUUID()}/file${ext}`
      const type = file.type || 'application/octet-stream'
      const up = await sb.storage.from('chat-files').upload(path, file, { contentType: type, upsert: false })
      if (up.error) throw new ApiError(`파일을 올리지 못했습니다: ${up.error.message}`)
      const preview = await makeImagePreview(file)
      const previewPath = `${path}.preview.webp`
      let previewSaved = false
      if (preview) {
        try { previewSaved = !(await sb.storage.from('chat-files').upload(previewPath, preview, { contentType: preview.type, upsert: false })).error } catch { /* 원본 보존 */ }
      }
      const attachment = { path, name: file.name, size: file.size, type, ...(previewSaved ? { preview_path: previewPath } : {}) }
      const res = await sb.from('chat_messages').insert({ room_id: roomId, content: caption?.trim() || `📎 ${file.name}`, attachment }).select().single()
      return resolveUploadedRecord<ChatMessage>({
        writeResult: res,
        reconcile: async () => await sb.from('chat_messages').select('*').eq('room_id', roomId).contains('attachment', { path }).maybeSingle(),
        cleanup: async () => {
          const results = await Promise.all([removeStoredObject(sb, 'chat-files', path), ...(previewSaved ? [removeStoredObject(sb, 'chat-files', previewPath)] : [])])
          return { error: results.find(r => r.error)?.error ?? null }
        },
      })
    },
    async filePreviewUrl(att, refresh) {
      // 경로를 임의로 바꿔 다른 파일을 요청하지 않는다. 기존 첨부에는 미리보기가 없다.
      if (!att.preview_path || att.preview_path !== `${att.path}.preview.webp`) return null
      const path = att.preview_path
      if (refresh) signedUrls.invalidate('chat-files', path, { keepPending: true })
      return signedUrls.get({ bucket: 'chat-files', path }, async () => {
        const r = await sb.storage.from('chat-files').createSignedUrl(path, 3600)
        if (r.error || !r.data) throw new ApiError('사진 미리보기를 열 수 없습니다.')
        return r.data.signedUrl
      })
    },
    async fileUrl(att, download, refresh) {
      if (refresh) signedUrls.invalidate('chat-files', att.path, { keepPending: true })
      return signedUrls.get({ bucket: 'chat-files', path: att.path, ...(download ? { download: att.name } : {}) }, async () => {
        const r = await sb.storage.from('chat-files').createSignedUrl(att.path, 3600, download ? { download: att.name } : undefined)
        if (r.error || !r.data) throw new ApiError('파일을 열 수 없습니다.')
        return r.data.signedUrl
      })
    },
    deleteMessage: id => remove('chat_messages', id),
    async editMessage(id, content) {
      return must(await sb.from('chat_messages').update({ content }).eq('id', id).select().single()) as ChatMessage
    },
    async markRead(roomId) {
      must(await sb.from('chat_reads').upsert({ room_id: roomId, last_read_at: new Date().toISOString() }, { onConflict: 'user_id,room_id' }))
    },
    async pushPublicKey() {
      const { data, error } = await sb.functions.invoke('send-push', { body: { action: 'public-key' } })
      if (error) throw new ApiError('알림 서버에 연결하지 못했습니다.')
      return (data as { publicKey?: string } | null)?.publicKey ?? null
    },
    async pushSubscribe(s) {
      must(await sb.rpc('push_subscribe', { p_endpoint: s.endpoint, p_p256dh: s.p256dh, p_auth: s.auth, p_user_agent: s.userAgent ?? null }))
    },
    async calendarFeedUrl(reset = false) {
      const token = must(await sb.rpc('calendar_feed_token', { p_reset: reset })) as unknown as string
      return `${url.replace(/\/$/, '')}/functions/v1/calendar-feed?t=${token}`
    },
    async pushUnsubscribe(endpoint) {
      must(await sb.from('push_subscriptions').delete().eq('endpoint', endpoint))
    },
    async listRoomReads(roomId) {
      return must(await sb.from('chat_reads').select('user_id, room_id, last_read_at').eq('room_id', roomId)) as ChatRead[]
    },
    subscribeMessages(roomId, cb) {
      const ch = sb
        .channel(`msgs-${roomId ?? 'all'}-${Math.random().toString(36).slice(2)}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'chat_messages', ...(roomId ? { filter: `room_id=eq.${roomId}` } : {}) },
          payload => {
            const type = payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE'
            const message = (type === 'DELETE' ? payload.old : payload.new) as ChatMessage
            cb({ type, message })
          },
        )
        .subscribe()
      return () => {
        sb.removeChannel(ch)
      }
    },

    subscribeAgentDrafts(roomId, cb) {
      // 비공개 방송: 이 방을 볼 수 있는 사람만 받음 (realtime.messages 정책 0062)
      const ch = sb
        .channel(`agent:${roomId}`, { config: { private: true } })
        .on('broadcast', { event: 'draft' }, ({ payload }) => cb(payload as AgentDraft))
        .subscribe()
      return () => {
        sb.removeChannel(ch)
      }
    },

    listApprovals: () => reads.run('approvals:list', async () => {
      const rows = must(
        await sb
          .from('approvals')
          .select(APPROVAL_LIST_COLUMNS)
          .in('approval_activity.kind', ['댓글', '진행', '결과', 'AI 답변'])
          .order('created_at', { ascending: false })
          .limit(300),
      ) as unknown as (ApprovalSummary & { approval_activity?: { count: number }[] })[]
      return rows.map(({ approval_activity, ...a }) => ({ ...a, activity_count: approval_activity?.[0]?.count ?? 0 }))
    }),
    async getApproval(id) {
      return must(await sb.from('approvals').select('*, can_decide').eq('id', id).maybeSingle()) as Approval | null
    },
    async listApprovalActivity(approvalId) {
      return must(await sb.from('approval_activity').select('*').eq('approval_id', approvalId).order('created_at').order('id')) as ApprovalActivity[]
    },
    async addApprovalActivity(approvalId, kind, body) {
      const text = body.trim()
      if (!text) throw new ApiError('내용을 적어 주세요.')
      return must(await sb.from('approval_activity').insert({ approval_id: approvalId, kind, body: text.slice(0, 4000) }).select().single()) as ApprovalActivity
    },
    removeApprovalActivity: async id => {
      must(await sb.from('approval_activity').delete().eq('id', id))
    },
    async createApproval(a) {
      return must(await sb.from('approvals').insert(strip(a, READONLY)).select('*, can_decide').single()) as Approval
    },
    async decideApproval(id, status, comment) {
      // 반려는 대기 · 승인(나중에 반려) 모두 가능, 승인은 대기만
      mustAffect(await sb.from('approvals').update({ status, decision_comment: comment || null }).eq('id', id).in('status', status === '반려' ? ['대기', '승인'] : ['대기']).select('id'))
    },
    async cancelApproval(id) {
      mustAffect(await sb.from('approvals').update({ status: '취소' }).eq('id', id).eq('status', '대기').select('id'))
    },
    async listApprovalRoutes() {
      return must(await sb.from('approval_routes').select('*')) as ApprovalRoute[]
    },
    async listAdminReports() {
      return must(await sb.from('admin_reports').select('*').order('report_date', { ascending: false }).order('created_at', { ascending: false }).limit(50)) as AdminReport[]
    },
    async saveApprovalRoute(kind, approverId) {
      must(await sb.from('approval_routes').upsert({ kind, approver_id: approverId }, { onConflict: 'kind' }))
    },
    subscribeChanges(tables, cb, filter) {
      let ch = sb.channel(`changes-${tables.join('-')}-${Math.random().toString(36).slice(2)}`)
      for (const table of tables) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table, ...(filter ? { filter } : {}) }, () => {
        reads.clear()
        cb()
      })
      ch.subscribe()
      return () => {
        sb.removeChannel(ch)
      }
    },

    async listFinances() {
      return must(await sb.from('project_finances').select('*')) as ProjectFinance[]
    },
    async saveFinance(f) {
      const body = strip(f, READONLY) as Record<string, unknown>
      return must(await sb.from('project_finances').upsert(body, { onConflict: 'project_id' }).select().single()) as ProjectFinance
    },
    async listFinanceLog(projectId) {
      return must(await sb.from('project_finance_log').select('old_amount, new_amount, changed_by, changed_at').eq('project_id', projectId).order('changed_at', { ascending: false }).order('id', { ascending: false }).limit(3)) as FinanceLog[]
    },
    // ---------- 입출금 장부 (서버가 관리자 + 잠금 해제 여부를 확인) ----------
    async ledgerStatus() {
      return must(await sb.rpc('ledger_status')) as LedgerStatus
    },
    async ledgerSetPassword(oldPw, newPw) {
      must(await sb.rpc('ledger_set_password', { p_old: oldPw, p_new: newPw }))
    },
    async ledgerUnlock(pw) {
      return must(await sb.rpc('ledger_unlock', { p_password: pw })) as string
    },
    async ledgerLock() {
      await sb.rpc('ledger_lock')
    },
    async ledgerTouch() {
      const { data } = await sb.rpc('ledger_touch')
      return (data as string | null) ?? null
    },
    async listLedger(from, to, company) {
      // 회사 구분 (2026-11-18): 고른 회사 장부만 · '전체 회사'면 둘 다
      // 2026-11-27: 1년치처럼 1,000줄이 넘는 기간도 빠짐없이 (서버 한 번 응답 한도를 넘으면 나눠 받음)
      const c = company ?? getCompany()
      return pageAll<LedgerEntry>(() => {
        let q = sb.from('cash_ledger').select('*').gte('entry_date', from).lte('entry_date', to)
        if (c !== 'all') q = q.eq('company', c)
        return q.order('entry_date', { ascending: false }).order('id', { ascending: false })
      })
    },
    async saveLedger(e) {
      const body = strip(e, READONLY) as Record<string, unknown>
      delete body.created_by
      if (!e.id && !body.company) body.company = getCompany() === 'TW' ? 'TW' : 'AR'
      const q = e.id ? sb.from('cash_ledger').update(body).eq('id', e.id) : sb.from('cash_ledger').insert(body)
      return must(await q.select().single()) as LedgerEntry
    },
    async ledgerMeta(key) {
      const { data } = await sb.from('cash_ledger_meta').select('value').eq('key', key).maybeSingle()
      return (data?.value ?? null) as never
    },
    async setLedgerMeta(key, value) {
      must(await sb.from('cash_ledger_meta').upsert({ key, value, updated_at: new Date().toISOString() }))
    },
    async listLedgerFiles() {
      const { data, error } = await sb.from('cash_ledger_files').select('*').order('processed_at', { ascending: false })
      return error ? [] : (data as LedgerFile[])
    },
    async saveLedgerFile(f) {
      must(await sb.from('cash_ledger_files').upsert({ ...f, processed_at: new Date().toISOString() }))
    },
    async importLedgerRows(rows) {
      let added = 0
      for (let i = 0; i < rows.length; i += 300) {
        const co = getCompany() === 'TW' ? 'TW' : 'AR'
        const chunk = rows.slice(i, i + 300).map(r => ({ company: co, ...r }))
        const { data, error } = await sb.from('cash_ledger').upsert(chunk, { onConflict: 'source_ref', ignoreDuplicates: true }).select('id')
        if (error) throw new ApiError(error.message)
        added += data?.length ?? 0
      }
      return { added, skipped: rows.length - added }
    },
    async listLedgerOpening(year, company) {
      const c = company ?? getCompany()
      let q = sb.from('cash_ledger_opening').select('account, amount').eq('year', year)
      if (c !== 'all') q = q.eq('company', c)
      const { data } = await q
      return (data ?? []) as { account: string; amount: number }[]
    },
    async setLedgerOpening(year, account, amount, company) {
      must(await sb.from('cash_ledger_opening').upsert({ year, account, amount, company: company ?? (getCompany() === 'TW' ? 'TW' : 'AR'), updated_at: new Date().toISOString() }))
    },
    async deleteLedger(id) {
      mustAffect(await sb.from('cash_ledger').delete().eq('id', id).select('id'))
    },
    async listRecurring() {
      return must(await sb.from('cash_recurring').select('*').order('day_of_month').order('name')) as LedgerRecurring[]
    },
    async saveRecurring(r) {
      const body = strip(r, READONLY) as Record<string, unknown>
      delete body.created_by
      const q = r.id ? sb.from('cash_recurring').update(body).eq('id', r.id) : sb.from('cash_recurring').insert(body)
      return must(await q.select().single()) as LedgerRecurring
    },
    async deleteRecurring(id) {
      mustAffect(await sb.from('cash_recurring').delete().eq('id', id).select('id'))
    },
    async listTaxInvoices() {
      try {
        return await pageAll<TaxInvoice>(() => sb.from('tax_invoices').select('*').order('write_date', { ascending: false }).order('approval_no', { ascending: false }).order('id'))
      } catch {
        return []
      }
    },
    async importTaxInvoices(rows) {
      if (!rows.length) return { added: 0, skipped: 0 }
      const { data: have } = await sb.from('tax_invoices').select('approval_no').in('approval_no', rows.map(r => r.approval_no))
      const seen = new Set((have ?? []).map(r => r.approval_no as string))
      const fresh = rows.filter(r => !seen.has(r.approval_no))
      if (fresh.length) must(await sb.from('tax_invoices').upsert(fresh, { onConflict: 'approval_no', ignoreDuplicates: true }))
      return { added: fresh.length, skipped: rows.length - fresh.length }
    },
    async updateTaxInvoice(id, patch) {
      must(await sb.from('tax_invoices').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id))
    },
    async listTaxInvoiceSummaries() {
      // 회사 구분 (2026-11-27): 고른 회사의 합계표만 · '전체 회사'면 둘 다
      const c = getCompany()
      let q = sb.from('tax_invoice_summaries').select('*')
      if (c !== 'all') q = q.eq('company', c)
      const { data, error } = await q.order('period_from')
      return error ? [] : (data as TaxInvoiceSummary[])
    },
    async importTaxInvoiceSummaries(rows) {
      if (!rows.length) return 0
      const company = getCompany() === 'TW' ? 'TW' : 'AR'
      must(await sb.from('tax_invoice_summaries').upsert(rows.map(r => ({ ...r, company, uploaded_at: new Date().toISOString() })), { onConflict: 'company,direction,period_from,period_to,partner_biz_no' }))
      return rows.length
    },
    async saveTaxSettlement(rows) {
      const at = new Date().toISOString()
      for (let i = 0; i < rows.length; i += 20)
        await Promise.all(rows.slice(i, i + 20).map(async r => must(await sb.from('tax_invoices').update({ settled: r.settled, ledger_ids: r.ledger_ids, settle_how: r.settle_how, settled_at: at }).eq('id', r.id))))
    },
    async phoneWeather() {
      const r = await sb.rpc('phone_weather')
      return r.error ? null : r.data
    },
    async listPersonalEvents() {
      const { data, error } = await sb.from('personal_events').select('*').order('start_date')
      return error ? [] : (data as PersonalEvent[]) // 0100 미적용이면 빈 목록
    },
    async savePersonalEvent(e) {
      return (await save('personal_events', { ...e, updated_at: new Date().toISOString() })) as PersonalEvent
    },
    deletePersonalEvent: id => remove('personal_events', id),
    async personalToTask(id) {
      const { error } = await sb.rpc('personal_to_task', { p_event: id })
      if (error) throw error
    },
    async listSubscriptions() {
      const { data, error } = await sb.from('subscriptions').select('*').order('status').order('next_billing', { ascending: true, nullsFirst: false }).order('name')
      return error ? [] : (data as Subscription[])
    },
    saveSubscription: s => save('subscriptions', s) as Promise<Subscription>,
    deleteSubscription: id => remove('subscriptions', id),
    async startMeetingMinutes(audio, meta) {
      const { data: u } = await sb.auth.getUser()
      if (!u.user) throw new ApiError('로그인이 필요합니다.')
      if (audio.size > 200 * 1024 * 1024) throw new ApiError('녹음은 200MB 까지 올릴 수 있습니다.')
      // 받아쓰기 텍스트(.txt · .md)도 받음 (회의록 AI v3: 클로바노트 텍스트 → 회의록). 종류가 비어 있으면 이름으로 판단
      const isText = /\.(txt|md)$/i.test(meta.filename ?? '') || audio.type.startsWith('text/')
      if (isText && audio.size > 5 * 1024 * 1024) throw new ApiError('받아쓰기 텍스트는 5MB 까지 올릴 수 있습니다.')
      const mime = isText ? (/\.md$/i.test(meta.filename ?? '') ? 'text/markdown' : 'text/plain') : (audio.type || 'audio/webm').split(';')[0]
      const ext = meta.filename?.match(/\.[A-Za-z0-9]{2,5}$/)?.[0]?.toLowerCase() ?? (mime.includes('mp4') || mime.includes('m4a') ? '.m4a' : mime.includes('mpeg') ? '.mp3' : mime.includes('wav') ? '.wav' : '.webm')
      const recordingId = crypto.randomUUID()
      const path = `${u.user.id}/${recordingId}${ext}`
      const up = await sb.storage.from('meeting-audio').upload(path, audio, { contentType: mime, upsert: false })
      if (up.error) throw new ApiError(`녹음을 올리지 못했습니다: ${up.error.message}`)
      const recorded = await sb.from('meeting_recordings').insert({ id: recordingId, title: meta.title || null, attendees: meta.attendees || null, duration_sec: meta.duration_sec ?? null, audio_path: path, mime }).select('*').single()
      const rec = await resolveUploadedRecord<MeetingRecording>({
        writeResult: recorded,
        reconcile: async () => await sb.from('meeting_recordings').select('*').eq('id', recordingId).maybeSingle(),
        cleanup: () => removeStoredObject(sb, 'meeting-audio', path),
      })
      return startMeetingProcessing(rec, () => sb.functions.invoke('meeting-minutes', { body: { id: rec.id } }))
    },
    async getMeetingRecording(id) {
      return (must(await sb.from('meeting_recordings').select('*').eq('id', id).maybeSingle()) as MeetingRecording | null) ?? null
    },
    async listSitePhotos(projectId) {
      return must(await sb.from('site_photos').select('*').eq('project_id', projectId).order('created_at', { ascending: false })) as SiteShot[]
    },
    async saveSitePhoto(p) {
      return (await save('site_photos', { ...p, updated_at: new Date().toISOString() })) as SiteShot
    },
    deleteSitePhoto: id => remove('site_photos', id),
    async listSiteMarkPending(projectId, limit = 4) {
      return must(await sb.rpc('site_marked_pending', { p_project: projectId, p_limit: limit })) as SiteMarkPending[]
    },
    async saveSiteMarked(p, image) {
      // 그릴 때마다 새 이름(보관함은 덮어쓰기를 막아 둠) · 전 그림은 지울 수 있으면 지움
      const path = `${p.project_id}/marked-${p.photo_id}-${Date.now()}.jpg`
      const up = await sb.storage.from('site-photos').upload(path, image, { contentType: 'image/jpeg', upsert: false })
      if (up.error) throw new ApiError(`치수선 그림을 올리지 못했습니다: ${up.error.message}`)
      const old = (await sb.from('site_photo_marked').select('path').eq('photo_id', p.photo_id).maybeSingle()).data as { path: string } | null
      must(await sb.from('site_photo_marked').upsert({ photo_id: p.photo_id, path, marks: p.marks, rendered_at: new Date().toISOString() }, { onConflict: 'photo_id' }))
      if (old?.path && old.path !== path) await removeStoredObject(sb, 'site-photos', old.path).catch(() => undefined)
    },
    async siteDriveStatus(projectId) {
      return must(await sb.rpc('site_drive_status', { p_project: projectId })) as SiteDriveStatus
    },
    async listSitePlans(projectId) {
      return must(await sb.from('site_plans').select('*').eq('project_id', projectId).order('created_at', { ascending: false })) as SitePlan[]
    },
    async saveSitePlan(p) {
      return (await save('site_plans', p)) as SitePlan
    },
    deleteSitePlan: id => remove('site_plans', id),
    async listDrawingPins(projectId, fileKey) {
      return (await pageAll<DrawingPin>(() => sb.from('drawing_pins').select('*').eq('project_id', projectId).eq('file_key', fileKey).order('created_at').order('id'))).map(p => ({ ...p, x: Number(p.x), y: Number(p.y) }))
    },
    async addDrawingPin(p) {
      return must(await sb.from('drawing_pins').insert({ project_id: p.project_id, file_key: p.file_key, page: p.page, x: p.x, y: p.y, kind: p.kind, note: p.note }).select().single()) as DrawingPin
    },
    async setDrawingPinStatus(id, status) {
      return mustAffect(await sb.from('drawing_pins').update({ status }).eq('id', id).select())[0] as DrawingPin
    },
    deleteDrawingPin: id => remove('drawing_pins', id),
    async moveDrawingPins(fileKey, from, to) {
      // 핀이 없는 도면도 있으니 0건은 정상(mustAffect 쓰지 않음)
      must(await sb.from('drawing_pins').update({ project_id: to }).eq('project_id', from).eq('file_key', fileKey))
    },
    async listSurvey(projectId) {
      return must(await sb.from('site_survey_items').select('*').eq('project_id', projectId).order('no')) as SiteSurveyItem[]
    },
    async saveSurveyItem(i) {
      return (await save('site_survey_items', { ...i, updated_at: new Date().toISOString() })) as SiteSurveyItem
    },
    deleteSurveyItem: id => remove('site_survey_items', id),
    async listSiteLogs(projectId) {
      return must(await sb.from('site_logs').select('*').eq('project_id', projectId).order('log_date', { ascending: false })) as SiteLog[]
    },
    async saveSiteLog(l) {
      try {
        return (await save('site_logs', { ...l, updated_at: new Date().toISOString() })) as SiteLog
      } catch (e) {
        if (String((e as Error)?.message ?? e).includes('duplicate')) throw new ApiError('그 날짜의 작업일지가 이미 있습니다.')
        throw e
      }
    },
    deleteSiteLog: id => remove('site_logs', id),
    async uploadSitePhoto(projectId, file) {
      if (file.size > 15 * 1024 * 1024) throw new ApiError('사진은 15MB 까지 올릴 수 있습니다.')
      const ext = (file.name.match(/\.[A-Za-z0-9]{1,5}$/)?.[0] ?? '.jpg').toLowerCase()
      const id = crypto.randomUUID()
      let path = `${projectId}/${id}${ext}`
      // 아이폰 · 사파리처럼 WebP 로 저장하지 못하는 브라우저에서도 올릴 때 미리보기를 만든다 (JPEG)
      const preview = await makeImagePreview(file, { compatible: true })
      const previewOriginal = `${projectId}/preview-v1-${id}${ext}`
      const previewPath = sitePreviewPath(previewOriginal)!
      if (preview) {
        try {
          const saved = await sb.storage.from('site-photos').upload(previewPath, preview, { contentType: preview.type, upsert: false })
          if (!saved.error) path = previewOriginal
        } catch { /* 미리보기 없이 원본만 올림 */ }
      }
      const up = await sb.storage.from('site-photos').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false })
      if (up.error) {
        if (path === previewOriginal) await removeStoredObject(sb, 'site-photos', previewPath)
        throw new ApiError(`사진을 올리지 못했습니다: ${up.error.message}`)
      }
      // 이 브라우저가 읽지 못하는 사진: 목록에서 미리보기를 만들려고 원본을 다시 받지 않게 기억해 둔다
      if (!preview) sitePreviews.remember(path, file)
      const signed = await sb.storage.from('site-photos').createSignedUrl(path, 60 * 60 * 24 * 30)
      return { path, url: signed.data?.signedUrl ?? '' }
    },
    // 미리보기가 아직 없는 예전 사진은 null → 화면에 보일 때 ensureSitePhotoPreview 로 한 번 만들어 넣는다
    sitePhotoPreviewUrl: (original, refresh) => sitePreviews.previewUrl(original, refresh),
    ensureSitePhotoPreview: original => sitePreviews.ensure(original),
    async sitePhotoUrl(path, refresh) {
      if (refresh) signedUrls.invalidate('site-photos', path, { keepPending: true })
      return signedUrls.get({ bucket: 'site-photos', path }, async () => {
        const r = await sb.storage.from('site-photos').createSignedUrl(path, 3600)
        if (r.error || !r.data) throw new ApiError('사진을 열 수 없습니다.')
        return r.data.signedUrl
      })
    },
    async listPayments(filter = {}) {
      const read = (table: string) =>
        pageAll<Payment>(() => {
          let q = sb.from(table).select('*')
          if (filter.projectId) q = q.eq('project_id', filter.projectId)
          if (filter.clientId) q = q.eq('client_id', filter.clientId)
          return q.order('due_date', { nullsFirst: false }).order('created_at').order('id')
        })
      // 활성 팀원은 결제 표를 그대로 읽는다(RLS payments_select). 예전에는 줄이 없으면 공개 보기(payments_shared)를
      // 한 번 더 읽었는데, 권한이 같아진 뒤로는 빈 프로젝트마다 쓸모없는 요청이 한 번 더 나갔다.
      return read('payments')
    },
    savePayment: p => save('payments', p) as Promise<Payment>,
    async listMaterialMoves(projectId) {
      const { data, error } = await sb.from('material_receipts').select('*').eq('project_id', projectId).order('received_on', { ascending: false }).order('created_at', { ascending: false }).limit(500)
      if (error) return [] // 0068 미적용
      return (data as MaterialMove[]).map(m => ({ ...m, qty: Number(m.qty) }))
    },
    async saveMaterialMove(m) {
      const r = (await save('material_receipts', m)) as MaterialMove
      return { ...r, qty: Number(r.qty) }
    },
    async listMaterialStock(projectId) {
      const { data, error } = await sb.from('material_stock').select('*').eq('project_id', projectId)
      if (error) return []
      return (data as MaterialStockRow[]).map(r => ({ ...r, qty_in: Number(r.qty_in), qty_out: Number(r.qty_out), qty_return: Number(r.qty_return), on_hand: Number(r.on_hand) }))
    },
    async listMaterialItems() {
      const { data, error } = await sb.from('materials').select('id, category, name, brand, spec, unit, unit_price').order('name').limit(2000)
      return error ? [] : (data as MaterialItem[])
    },
    deletePayment: id => remove('payments', id),
    async updatePayments(ids, patch) {
      if (!ids.length) return
      const body = strip(patch, READONLY) as Record<string, unknown>
      for (let i = 0; i < ids.length; i += 200) {
        const part = ids.slice(i, i + 200)
        const rows = must(await sb.from('payments').update(body).in('id', part).select('id')) ?? []
        if (rows.length !== part.length) throw new ApiError('권한이 없거나 일부 항목을 바꾸지 못했습니다.')
      }
    },
    async importPayments(rows, budgetLines = []) {
      let lines = 0
      for (let i = 0; i < budgetLines.length; i += 500) {
        // 결제가 예산 줄을 가리키도록 화면에서 만든 id 는 그대로 저장
        const part = budgetLines.slice(i, i + 500).map(b => strip(b, READONLY.filter(k => k !== 'id')))
        lines += (must(await sb.from('project_budget_lines').insert(part).select('id')) ?? []).length
      }
      let count = 0
      for (let i = 0; i < rows.length; i += 500) {
        const part = rows.slice(i, i + 500).map(r => strip(r, READONLY))
        count += (must(await sb.from('payments').insert(part).select('id')) ?? []).length
      }
      return { payments: count, budgetLines: lines }
    },
    async listBudgetLines(projectId) {
      return pageAll<BudgetLine>(() => {
        let q = sb.from('project_budget_lines').select('*')
        if (projectId) q = q.eq('project_id', projectId)
        return q.order('sort_order').order('created_at').order('id')
      })
    },
    saveBudgetLine: b => save('project_budget_lines', b) as Promise<BudgetLine>,
    deleteBudgetLine: id => remove('project_budget_lines', id),

    async adminOverview() {
      return must(await sb.rpc('admin_overview')) as AdminOverview
    },
    async getFoldedMenus() {
      const { data } = await sb.from('app_settings').select('value').eq('key', 'menu_folded').maybeSingle()
      return cleanFolded((data as { value?: unknown } | null)?.value)
    },
    async setFoldedMenus(keys) {
      must(await sb.rpc('menu_fold_set', { p_keys: cleanFolded(keys) }))
    },
    async listUsageChecks() {
      return must(await sb.from('usage_checks').select('id, key, area, title, device, who, steps, expect, path, since, status, note, checked_by, checked_at, assignee_id, task_id, sort, priority').order('sort')) as UsageCheck[]
    },
    async markUsageCheck(id, status, note) {
      must(await sb.rpc('usage_check_mark', { p_id: id, p_status: status, p_note: note ?? null }))
    },
    async assignUsageCheck(id, userId, due) {
      return must(await sb.rpc('usage_check_assign', { p_id: id, p_user: userId, p_due: due ?? null })) as string
    },
    async currentPoll(light) {
      const { data, error } = await sb.rpc('poll_current', { p_light: !!light })
      if (error) throw error
      const poll = data as (Omit<Poll, 'cast'> & { cast?: Poll['cast'] }) | null
      return poll ? { ...poll, cast: poll.cast ?? [] } : null
    },
    async votePoll(pollId, optionIds) {
      must(await sb.rpc('poll_vote', { p_poll: pollId, p_options: optionIds }))
    },
    async savePollOption(pollId, o) {
      must(await sb.rpc('poll_option_save', { p_poll: pollId, p_id: o.id ?? null, p_name: o.name, p_name_en: o.name_en, p_note: o.note, p_image: o.image }))
    },
    async hidePollOption(optionId, hidden) {
      must(await sb.rpc('poll_option_hide', { p_id: optionId, p_hidden: hidden }))
    },
    async savePoll(p) {
      must(await sb.rpc('poll_save', { p_poll: p.id, p_title: p.title, p_description: p.description, p_image: p.image, p_max: p.max_choices }))
    },
    async openPoll(pollId, closeDate, notify) {
      must(await sb.rpc('poll_open', { p_poll: pollId, p_close: closeDate, p_notify: notify }))
    },
    async closePoll(pollId) {
      must(await sb.rpc('poll_close', { p_poll: pollId }))
    },
    async adminCapability(refresh) {
      const { data, error } = await sb.rpc('admin_capability', { p_refresh: refresh })
      // 서버 함수를 아직 적용하지 않았으면(없는 함수) 칸을 숨긴다
      if (error) { if (refresh) throw error; return null }
      return data as CapabilityResult
    },
    async adminCapabilityBuild(stats) {
      await sb.rpc('admin_capability_build', { p: stats })
    },
    async createMember(m) {
      await invokeAdminFn(m)
    },
    async listAiAgents() {
      return must(await sb.from('ai_agents').select('*')) as AiAgent[]
    },
    async createAiAgent(a) {
      // 로그인하지 않는 AI 계정: 임의 주소 · 긴 임의 비밀번호 (어디에도 보이지 않음)
      const rand = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('')
      const r = await invokeAdminFn({ email: `ai-${rand(5)}@ai.thewklyn.com`, password: rand(24), name: a.name.trim(), title: a.title?.trim() || null, role: 'member', is_agent: true })
      if (!r?.id) throw new ApiError('AI 팀원 계정을 만들지 못했습니다.')
      must(await sb.from('ai_agents').upsert({ profile_id: r.id, role: a.role, instructions: a.instructions, tools: a.tools, owner_id: a.owner_id, model: a.model }))
      return r.id
    },
    async saveAiAgent(profileId, patch) {
      must(await sb.from('ai_agents').upsert({ profile_id: profileId, ...patch }))
    },
    async listAgentSchedules() {
      return must(await sb.from('agent_schedules').select('*').order('enabled', { ascending: false }).order('next_run_at', { ascending: true, nullsFirst: false }).limit(300)) as AgentSchedule[]
    },
    async saveAgentSchedule(s) {
      const body = strip(s as Record<string, unknown>, ['next_run_at', 'last_run_at', 'last_instruction_id', 'runs', 'created_at', 'updated_at', 'created_by'])
      if (s.id) return must(await sb.from('agent_schedules').update(body).eq('id', s.id).select().single()) as AgentSchedule
      return must(await sb.from('agent_schedules').insert(body).select().single()) as AgentSchedule
    },
    deleteAgentSchedule: id => remove('agent_schedules', id),
    async resetMemberPassword(userId, password) {
      await invokeAdminFn({ action: 'reset_password', user_id: userId, password })
    },
    async deleteMember(userId) {
      await invokeAdminFn({ action: 'delete_user', user_id: userId })
    },
    async getHrRecord(profileId) {
      const { data, error } = await sb.from('hr_records').select('*').eq('profile_id', profileId).maybeSingle()
      // 표가 없을 때(0006 미적용)만 빈 기록. 그 밖의 오류는 던져서 빈 양식으로 덮어쓰지 않게
      if (error) {
        if (error.code === '42P01' || error.code === 'PGRST205') return null
        throw new ApiError(error.message)
      }
      return data as HrRecord | null
    },
    async listHrRecords() {
      const { data, error } = await sb.from('hr_records').select('*')
      if (error) return []
      return data as HrRecord[]
    },
    async topbarEvents() {
      const { data, error } = await sb.rpc('topbar_events')
      if (error || !data || typeof data !== 'object') return { birthdays: [], anniversaries: [], custom: [] }
      const d = data as Partial<import('./topbarEvent').TopbarEventData>
      return { birthdays: d.birthdays ?? [], anniversaries: d.anniversaries ?? [], custom: Array.isArray(d.custom) ? d.custom : [] }
    },
    async saveMyHr(r) {
      must(await sb.rpc('hr_self_update', { p_phone: r.phone ?? '', p_birthday: r.birthday || null, p_address: r.address ?? '', p_emergency: r.emergency_contact ?? '', p_bank: r.bank_name ?? '', p_account: r.account_no ?? '', p_holder: r.account_holder ?? '' }))
    },
    async saveHrRecord(r) {
      const res = await sb.from('hr_records').upsert(strip(r, ['updated_at', 'updated_by'])).select('profile_id')
      if (res.error?.code === '23505' && /employee_no/.test(res.error.message)) throw new ApiError('같은 사원번호가 이미 있습니다. 다른 번호를 넣어 주세요.')
      must(res)
    },
    async exportTable(table) {
      const out: Record<string, unknown>[] = []
      const page = 1000
      for (let from = 0; ; from += page) {
        const rows = must(await sb.from(table).select('*').range(from, from + page - 1)) as Record<string, unknown>[]
        out.push(...rows)
        if (rows.length < page) break
      }
      return out
    },
    async listAgentTokens() {
      return must(await sb.from('agent_tokens').select('id, name, profile_id, scopes, token_hint, created_by, created_at, last_used_at, revoked_at').order('created_at', { ascending: false })) as AgentToken[]
    },
    async createAgentToken(name, scopes, profileId) {
      return must(await sb.rpc('admin_create_agent_token', { p_name: name, p_scopes: scopes, p_profile_id: profileId })) as string
    },
    async revokeAgentToken(id) {
      mustAffect(await sb.from('agent_tokens').update({ revoked_at: new Date().toISOString() }).eq('id', id).select('id'))
    },

    async listPopularMedia() {
      const since = new Date(Date.now() - 6 * 86400_000).toISOString().slice(0, 10)
      const { data, error } = await sb.from('media_popular').select('platform, url, title, channel, views, is_short, source, media_url, media_kind, media_set').gte('seen_on', since).order('updated_at', { ascending: false }).order('rank').limit(360)
      if (!error) return data ?? []
      // before the extra columns exist
      const old = await sb.from('media_popular').select('platform, url, title, channel, views, is_short').gte('seen_on', since).order('seen_on', { ascending: false }).order('rank').limit(240)
      return old.error ? [] : (old.data ?? [])
    },
    async listResearch() {
      return reads.run('research:list', async () => must(await sb.from('research_items').select(RESEARCH_LIST_COLUMNS).order('created_at', { ascending: false }).limit(500)) as unknown as ResearchSummary[])
    },
    async getResearch(id) {
      return must(await sb.from('research_items').select('*').eq('id', id).maybeSingle()) as ResearchItem | null
    },
    async findResearchBodies(words) {
      const matches = await Promise.all([...new Set(words)].filter(Boolean).map(async word => {
        const rows = must(await sb.from('research_items').select('id, client_id').ilike('body', bodySearchPattern(word)).order('created_at', { ascending: false }).limit(500)) as { id: string; client_id: string | null }[]
        return rows.map(row => ({ ...row, word }))
      }))
      return matches.flat()
    },
    saveResearch: r => save('research_items', r) as Promise<ResearchItem>,
    deleteResearch: id => remove('research_items', id),
    async listAgentJobs() {
      const r = await sb.from('agent_jobs').select('*').eq('removed', false).order('group_name').order('name')
      return r.error ? [] : (r.data as AgentJob[])
    },
    async listAgentReports(from, to) {
      const r = await sb.from('agent_reports').select('*').gte('report_date', from).lte('report_date', to).order('report_date', { ascending: false }).order('run_at', { ascending: false, nullsFirst: false }).limit(1000)
      return r.error ? [] : (r.data as AgentReport[])
    },
    async listAgentJobRequests() {
      const r = await sb.from('agent_job_requests').select('*').order('created_at', { ascending: false }).limit(100)
      return r.error ? [] : (r.data as AgentJobRequest[])
    },
    async requestAgentJob(req) {
      must(await sb.from('agent_job_requests').insert({ trigger_id: req.trigger_id, action: req.action, detail: req.detail ?? null }))
    },
    async cancelAgentJobRequest(id) {
      must(await sb.from('agent_job_requests').delete().eq('id', id))
    },
    async listWebInquiries() {
      const r = await sb.from('web_inquiries').select('id,site,site_name,kind,category,org_type,submitted_at,brand,title,detail,email,phone,newsletter,utm_source,utm_campaign,is_ad,status,memo,project_id,assignee')
        .or('is_test.is.null,is_test.eq.false').order('submitted_at', { ascending: false, nullsFirst: false }).limit(300)
      if (r.error) throw new Error(r.error.message)
      return r.data as WebInquiry[]
    },
    async updateWebInquiry(id, patch) {
      const { error } = await sb.from('web_inquiries').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
      if (error) throw new Error(error.message)
    },
    async salesPipeline() {
      const { data, error } = await sb.rpc('sales_pipeline')
      if (error) throw new Error(error.message)
      return (data ?? []) as import('./api').SalesPipelineStage[]
    },
    async listInquiryThreads() {
      const { data, error } = await sb.rpc('sales_inquiry_threads')
      if (error) throw new Error(error.message)
      return (data ?? []) as InquiryThread[]
    },
    async dismissInquiryThread(inquiryId) {
      const { error } = await sb.rpc('sales_inquiry_thread_dismiss', { p_inquiry: inquiryId })
      if (error?.code === 'PGRST202') throw new Error('답장 필요 없음 기능은 서버 반영 뒤 쓸 수 있습니다.')
      if (error) throw new Error(error.message)
    },
    async listInterviews() {
      const r = await sb.from('sales_interviews').select('*')
        .order('upload_on', { ascending: true, nullsFirst: false }).order('sent_on', { ascending: false, nullsFirst: false }).limit(1000)
      if (r.error) throw new Error(r.error.message)
      return r.data as SalesInterview[]
    },
    async saveInterview(id, draft) {
      const r = id
        ? await sb.from('sales_interviews').update(draft).eq('id', id).select('*').single()
        : await sb.from('sales_interviews').insert(draft).select('*').single()
      if (r.error) throw new Error(r.error.message)
      return r.data as SalesInterview
    },
    async listInterviewQuestions() {
      const r = await sb.from('sales_interview_questions').select('*').order('sort').order('created_at').limit(500)
      if (r.error) throw new Error(r.error.code === '42P01' ? '질문 은행은 서버 반영 뒤 쓸 수 있습니다.' : r.error.message)
      return r.data as BankQuestion[]
    },
    async saveInterviewQuestion(id, draft) {
      // 자리마다 기본 문안은 하나 — 새 기본을 정하면 예전 기본 표시를 먼저 내린다
      if (draft.is_default && draft.active) {
        let q = sb.from('sales_interview_questions').update({ is_default: false }).eq('slot', draft.slot).eq('is_default', true)
        if (id) q = q.neq('id', id)
        const off = await q
        if (off.error) throw new Error(off.error.message)
      }
      const row = { ...draft, updated_at: new Date().toISOString() }
      const r = id
        ? await sb.from('sales_interview_questions').update(row).eq('id', id).select('*').single()
        : await sb.from('sales_interview_questions').insert(row).select('*').single()
      if (r.error) throw new Error(r.error.code === '23505' ? '같은 자리에 같은 이름의 문안이 이미 있습니다.' : r.error.message)
      return r.data as BankQuestion
    },
    async getInterviewForm(interviewId) {
      const r = await sb.from('sales_interview_forms').select('*').eq('interview_id', interviewId).maybeSingle()
      if (r.error) throw new Error(r.error.message)
      return r.data as InterviewForm | null
    },
    async saveInterviewForm(interviewId, patch) {
      const now = new Date().toISOString()
      const prev = await sb.from('sales_interview_forms').select('id, opened_at').eq('interview_id', interviewId).maybeSingle()
      if (prev.error) throw new Error(prev.error.message)
      const row = { ...patch, updated_at: now, ...(patch.status === '열림' && !prev.data?.opened_at ? { opened_at: now } : {}) }
      const r = prev.data
        ? await sb.from('sales_interview_forms').update(row).eq('id', prev.data.id).select('*').single()
        : await sb.from('sales_interview_forms').insert({ interview_id: interviewId, title: '', ...row }).select('*').single()
      if (r.error) throw new Error(r.error.message)
      return r.data as InterviewForm
    },
    async listInterviewFiles(interviewId) {
      const r = await sb.from('sales_interview_files').select('*').eq('interview_id', interviewId).order('created_at', { ascending: false })
      if (r.error) throw new Error(r.error.message)
      return (r.data ?? []) as InterviewFile[]
    },
    async interviewFileUrl(path, name) {
      const r = await sb.storage.from('interview-files').createSignedUrl(path, 600, { download: name })
      if (r.error || !r.data) throw new Error(r.error?.message ?? '내려받기 주소를 만들지 못했습니다.')
      return r.data.signedUrl
    },
    async listMailFilesByThreads(threadIds) {
      if (!threadIds.length) return []
      const r = await sb.from('mail_files').select('id,name,drive_url,sent_at,thread_id,kind')
        .in('thread_id', threadIds.slice(0, 50)).order('sent_at', { ascending: false, nullsFirst: false }).limit(100)
      if (r.error) throw new Error(r.error.message)
      return r.data as Pick<MailFile, 'id' | 'name' | 'drive_url' | 'sent_at' | 'thread_id' | 'kind'>[]
    },
    async importAdDaily(rows) {
      const { data, error } = await sb.rpc('ad_daily_import', { p_rows: rows })
      if (error) throw new Error(error.message)
      const r = (data ?? {}) as { saved?: number; skipped?: number }
      return { saved: r.saved ?? 0, skipped: r.skipped ?? 0 }
    },
    async listAdDaily(from, to) {
      const r = await sb.from('ad_daily').select('*').gte('date', from).lte('date', to).order('date').limit(5000)
      return must(r) as AdDaily[]
    },
    async lastAdDailyDate() {
      const r = await sb.from('ad_daily').select('date').order('date', { ascending: false }).limit(1)
      return (must(r) as { date: string }[])[0]?.date ?? null
    },
    async listAdCampaigns() {
      const r = await sb.from('ad_campaigns').select('*').order('platform').order('campaign')
      return must(r) as AdCampaign[]
    },
    async listAdCreatives() {
      const r = await sb.from('ad_creatives').select('*').order('side').order('updated_at', { ascending: false }).limit(1000)
      return must(r) as AdCreative[]
    },
    async listAdReports() {
      const r = await sb.from('ad_reports').select('*').order('report_date', { ascending: false }).order('created_at', { ascending: false }).limit(300)
      return must(r) as AdReport[]
    },
    async listSeoChecks() {
      const r = await sb.from('seo_checks').select('*').order('checked_on', { ascending: false }).limit(1000)
      return must(r) as SeoCheck[]
    },
    async seoAutoCheckNow() {
      const r = must(await sb.rpc('seo_auto_check_now')) as { new_posts?: number; checked?: number; problems?: number }
      // 질문 순위도 서버가 규칙으로 잰다(AI 를 부르지 않음 · 2026-12-30) — 못 재도 홈페이지 점검 결과는 그대로
      const agent = await sb.rpc('seo_questions_now').then(x => !x.error, () => false)
      return { new_posts: r.new_posts ?? 0, checked: r.checked ?? 0, problems: r.problems ?? 0, agent }
    },
    async seoAutoImprove(note) {
      const r = await sb.functions.invoke('api-agents', { body: { action: 'run', code: 'SEO', note } })
      if (r.error) {
        const msg = await (r.error as { context?: Response }).context?.json?.().then((j: { error?: string }) => j.error, () => null)
        throw new ApiError(msg || '검색 노출 AI 에게 맡기지 못했습니다.')
      }
      if (r.data?.error) throw new ApiError(String(r.data.error))
    },
    async seoImprovePlans() {
      const r = await sb.from('agent_reports').select('id,report_date,run_at,title,summary,body').eq('job_name', 'SEO 검색 노출').like('title', '검색 노출 개선안%').order('run_at', { ascending: false }).limit(3)
      return r.error ? [] : (r.data ?? [])
    },
    async listReportTemplates() {
      const r = await sb.from('report_templates').select('*').order('is_default', { ascending: false }).order('updated_at', { ascending: false })
      return r.error ? [] : (r.data as ReportTemplate[])
    },
    saveReportTemplate: t => save('report_templates', t) as Promise<ReportTemplate>,
    deleteReportTemplate: id => remove('report_templates', id),
    async listBrandContacts() {
      return must(await sb.from('brand_contacts').select('*').order('created_at', { ascending: false }).limit(2000)) as BrandContact[]
    },
    saveBrandContact: c => save('brand_contacts', c) as Promise<BrandContact>,
    deleteBrandContact: id => remove('brand_contacts', id),
    async importBrandContacts(rows) {
      const existing = must(await sb.from('brand_contacts').select('*').limit(5000)) as BrandContact[]
      const byEmail = new Map(existing.map(c => [c.email.toLowerCase(), c]))
      const res: ImportResult = { created: 0, merged: 0, skipped: 0 }
      for (const r of rows) {
        const email = r.email?.trim().toLowerCase()
        if (!email || !r.brand_name?.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
          res.skipped++
          continue
        }
        const prev = byEmail.get(email)
        if (prev) {
          // 비어 있는 칸만 채움 (상태·수신거부는 건드리지 않음)
          const patch: Record<string, unknown> = {}
          for (const k of ['contact_name', 'title', 'phone', 'source_url', 'source_note', 'memo'] as const) if (!prev[k] && r[k]) patch[k] = r[k]
          if (Object.keys(patch).length) mustAffect(await sb.from('brand_contacts').update(patch).eq('id', prev.id).select('id'))
          res.merged++
        } else {
          const created = must(await sb.from('brand_contacts').insert({ ...strip(r, READONLY), email }).select().single()) as BrandContact
          byEmail.set(email, created)
          res.created++
        }
      }
      return res
    },
    async listTemplates() {
      return must(await sb.from('email_templates').select('*').order('name')) as EmailTemplate[]
    },
    saveTemplate: t => save('email_templates', t) as Promise<EmailTemplate>,
    deleteTemplate: id => remove('email_templates', id),

    async listNotifications(limit = 40) {
      return must(await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(limit)) as AppNotification[]
    },
    async markNotificationsRead(ids) {
      let q = sb.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null)
      if (ids !== 'all') q = q.in('id', ids)
      must(await q.select('id'))
    },
    async runReminders() {
      if (!(await sb.auth.getSession()).data.session) return 0 // 로그인 만료 · 잠금 화면: 서버 예약 작업에 맡김
      const { data, error } = await sb.rpc('notify_due_tasks')
      if (error) return 0 // 0004 미적용 등: 알람은 서버 예약 작업에 맡김
      return Number(data) || 0
    },

    async touchAttendance(source) {
      // 회사 인터넷 + 등록된 회사 PC 에서만 출근 (0027). PC 프로그램 1.2+ 는 기기 ID 를 함께 보냄
      if (!(await sb.auth.getSession()).data.session) return // 로그인 만료면 보내지 않음 (서버 401 방지)
      const { error } = await sb.rpc('touch_attendance_v3', { p_source: source, p_device: desktop()?.deviceId ?? null })
      if (!error) return
      const { error: e2 } = await sb.rpc('touch_attendance_v2', { p_source: source })
      if (e2) await sb.rpc('touch_attendance') // 0014 미적용
    },
    async punchAttendance(kind, source) {
      return must(await sb.rpc('attendance_punch', { p_kind: kind, p_source: source, p_device: desktop()?.deviceId ?? null })) as { kind: string; at: string }
    },
    async listWeeklyReports(weekStart) {
      const { data, error } = await sb.from('weekly_reports').select('*').eq('week_start', weekStart)
      return error ? [] : (data as WeeklyReport[])
    },
    async saveWeeklyReport(r) {
      const { data } = await sb.auth.getSession()
      const row: Record<string, unknown> = { user_id: data.session?.user.id, week_start: r.week_start, summary: r.summary, next_plan: r.next_plan, updated_at: new Date().toISOString() }
      return must(await sb.from('weekly_reports').upsert(row, { onConflict: 'user_id,week_start' }).select().single()) as WeeklyReport
    },
    async listNotes() {
      const { data, error } = await sb.from('notes').select('*').order('pinned', { ascending: false }).order('updated_at', { ascending: false })
      if (error) return [] // 0016 미적용
      return data as Note[]
    },
    async saveNote(n) {
      const row = { content: n.content, ...(n.pinned !== undefined ? { pinned: n.pinned } : {}), updated_at: new Date().toISOString() }
      if (n.id) return must(await sb.from('notes').update(row).eq('id', n.id).select().single()) as Note
      return must(await sb.from('notes').insert(row).select().single()) as Note
    },
    deleteNote: id => remove('notes', id),
    async listAccessLog(day) {
      const { data, error } = await sb.from('access_log').select('*').eq('day', day)
      if (error) return [] // 0014 미적용
      return data as AccessLog[]
    },
    async getDesktopOnly() {
      const { data } = await sb.from('app_settings').select('value').eq('key', 'attendance_desktop_only').maybeSingle()
      return data?.value === true
    },
    async setDesktopOnly(on) {
      must(await sb.rpc('set_app_setting', { p_key: 'attendance_desktop_only', p_value: on }))
    },
    async listAttendance(day) {
      return must(await sb.from('attendance').select('*').eq('day', day)) as Attendance[]
    },
    async listLeave() {
      // 휴가 기록은 본인 · 관리자만 (0096). 다른 사람 휴가는 달력용으로 날짜만 받아 '휴가'로 가려서 붙임
      const [{ data, error }, team] = await Promise.all([
        sb.from('leave_records').select('*').order('start_date', { ascending: false }),
        sb.rpc('team_leave_days'),
      ])
      if (error) return [] // 0007 미적용
      const own = (data as LeaveRecord[]).map(r => ({ ...r, days: Number(r.days) }))
      const seen = new Set(own.map(r => r.id))
      const others = ((team.data ?? []) as { id: string; profile_id: string; start_date: string; end_date: string; half: boolean }[])
        .filter(t => !seen.has(t.id))
        .map(t => ({ id: t.id, profile_id: t.profile_id, kind: (t.half ? '반차' : '기타') as LeaveRecord['kind'], start_date: t.start_date, end_date: t.end_date, days: 0, reason: null, status: '승인' as const, decided_by: null, decided_at: null, created_by: null, created_at: t.start_date, masked: true }))
      return [...own, ...others]
    },
    async createLeave(r) {
      must(await sb.from('leave_records').insert({ ...r, status: r.status ?? '신청' }).select('id'))
    },
    async decideLeave(id, status) {
      mustAffect(await sb.from('leave_records').update({ status }).eq('id', id).select('id'))
    },
    deleteLeave: id => remove('leave_records', id),
    async listAgentInstructions(id) {
      let query = sb.from('agent_instructions').select('*')
      query = id ? query.eq('id', id).limit(1) : query.order('created_at', { ascending: false }).limit(50)
      const { data, error } = await query
      if (error) return [] // 0007 미적용
      return data as AgentInstruction[]
    },
    async instructAgent(agentId, instruction) {
      const { data } = await sb.auth.getSession()
      const rows = must(await sb.from('agent_instructions').insert({ agent_id: agentId, instruction, created_by: data.session?.user.id }).select('id')) as { id: string }[]
      return rows[0].id
    },
    deleteAgentInstruction: id => remove('agent_instructions', id),
    async listAgentActions() {
      const { data, error } = await sb.from('agent_actions').select('*').order('created_at', { ascending: false }).limit(100)
      if (error) return [] // 0042 미적용
      return data as AgentActionLog[]
    },
    async listAttendanceFor(userId, fromDay) {
      return must(await sb.from('attendance').select('*').eq('user_id', userId).gte('day', fromDay).order('day', { ascending: false })) as Attendance[]
    },
    async listDepartments() {
      const { data, error } = await sb.from('departments').select('*').order('sort').order('name')
      return error ? [] : (data as Department[])
    },
    async saveDepartment(d) {
      const row = { name: d.name, duties: d.duties ?? null, lead_id: d.lead_id ?? null, member_ids: d.member_ids ?? [], agent_groups: d.agent_groups ?? [], sort: d.sort ?? 0, updated_at: new Date().toISOString() }
      if (d.id) mustAffect(await sb.from('departments').update(row).eq('id', d.id).select('id'))
      else must(await sb.from('departments').insert(row).select('id'))
    },
    deleteDepartment: id => remove('departments', id),
    async listWorkPlans(fromDay) {
      const { data, error } = await sb.from('work_plans').select('*').gte('day', fromDay).order('day')
      return error ? [] : (data as WorkPlan[])
    },
    async requestWorkPlan(p) {
      must(await sb.from('work_plans').insert({ day: p.day, kind: p.kind, place: p.place || null, reason: p.reason || null }).select('id'))
    },
    cancelWorkPlan: id => remove('work_plans', id),
    async decideWorkPlan(id, status) {
      must(await sb.rpc('decide_work_plan', { p_id: id, p_status: status }))
    },
    async listCheckins(day) {
      const { data, error } = await sb.from('attendance_checkins').select('*').eq('day', day)
      return error ? [] : (data as AttendanceCheckin[])
    },
    async mobileCheckIn(c) {
      const r = must(await sb.rpc('mobile_check_in', { p_kind: c.kind, p_note: c.note || null, p_lat: c.lat ?? null, p_lng: c.lng ?? null, p_accuracy: c.accuracy == null ? null : Math.round(c.accuracy) })) as { status: DecideStatus; already: boolean }
      return r
    },
    async decideCheckin(id, status) {
      must(await sb.rpc('decide_checkin', { p_id: id, p_status: status }))
    },
    async getAttendanceRules() {
      const { data } = await sb.from('app_settings').select('key, value').in('key', ['work_start', 'plan_deadline'])
      const get = (k: string, d: string) => (data?.find(r => r.key === k)?.value as string | undefined) ?? d
      return { workStart: get('work_start', '10:00'), planDeadline: get('plan_deadline', '18:00') }
    },
    async setAttendanceRule(key, value) {
      must(await sb.rpc('set_app_setting', { p_key: key, p_value: value }))
    },
    async listProjectContacts(f) {
      let q = sb.from('project_contacts').select('*')
      if (f.projectId) q = q.eq('project_id', f.projectId)
      if (f.contactId) q = q.eq('contact_id', f.contactId)
      const { data, error } = await q
      return error ? [] : (data as ProjectContact[])
    },
    async linkProjectContact(projectId, contactId, role) {
      must(await sb.from('project_contacts').upsert({ project_id: projectId, contact_id: contactId, role: role?.trim() || null }).select('project_id'))
    },
    async unlinkProjectContact(projectId, contactId) {
      must(await sb.from('project_contacts').delete().eq('project_id', projectId).eq('contact_id', contactId).select('project_id'))
    },
    async listContactSuggestions(projectId) {
      return must(await sb.rpc('project_contact_suggest', { p_project: projectId ?? null })) as ContactSuggestion[]
    },
    async skipContactSuggestion(projectId, email, on) {
      const t = sb.from('project_contact_skips')
      must(on ? await t.upsert({ project_id: projectId, email }, { ignoreDuplicates: true }).select('email') : await t.delete().eq('project_id', projectId).eq('email', email).select('email'))
    },
    async listProjectMembers(projectId) {
      const { data, error } = await sb.from('project_members').select('*').eq('project_id', projectId).order('created_at')
      return error ? [] : (data as ProjectMember[]) // 0050 미적용
    },
    async addProjectMember(projectId, profileId, role) {
      must(await sb.from('project_members').upsert({ project_id: projectId, profile_id: profileId, role: role?.trim() || null }).select('project_id'))
    },
    async removeProjectMember(projectId, profileId) {
      must(await sb.from('project_members').delete().eq('project_id', projectId).eq('profile_id', profileId).select('project_id'))
    },
    async listExchangeFiles(f) {
      const ors = [f.clientId && `client_id.eq.${f.clientId}`, f.contactId && `contact_id.eq.${f.contactId}`, f.projectId && `project_id.eq.${f.projectId}`].filter(Boolean)
      if (!ors.length) return []
      const { data, error } = await sb.from('exchange_files').select('*').or(ors.join(',')).order('file_date', { ascending: false }).order('created_at', { ascending: false }).limit(500)
      return error ? [] : (data as ExchangeFile[])
    },
    async addExchangeFile(f) {
      let storage_path: string | null = null
      let name = f.name?.trim() || ''
      let size: number | null = null
      let mime: string | null = null
      if (f.file) {
        if (f.file.size > EXCHANGE_FILE_MAX) throw new ApiError('파일은 50MB 까지 올릴 수 있습니다.')
        const ext = (f.file.name.match(/\.[A-Za-z0-9]{1,8}$/)?.[0] ?? '').toLowerCase()
        storage_path = `${crypto.randomUUID()}/file${ext}`
        mime = f.file.type || 'application/octet-stream'
        const up = await sb.storage.from('exchange-files').upload(storage_path, f.file, { contentType: mime, upsert: false })
        if (up.error) throw new ApiError(`파일을 올리지 못했습니다: ${up.error.message}`)
        name = name || f.file.name
        size = f.file.size
      }
      const url = f.url?.trim() || null
      if (!storage_path && !url) throw new ApiError('파일을 고르거나 링크를 넣어 주세요.')
      const id = crypto.randomUUID()
      const row = { id, client_id: f.client_id, contact_id: f.contact_id ?? null, project_id: f.project_id ?? null, direction: f.direction, name: name || url!, url, storage_path, size, mime, note: f.note?.trim() || null, ...(f.file_date ? { file_date: f.file_date } : {}) }
      const res = await sb.from('exchange_files').insert(row).select('id').single()
      if (!storage_path) { must(res); return }
      const uploadedPath = storage_path
      await resolveUploadedRecord<{ id: string }>({
        writeResult: res,
        reconcile: async () => await sb.from('exchange_files').select('id').eq('id', id).maybeSingle(),
        cleanup: () => removeStoredObject(sb, 'exchange-files', uploadedPath),
      })
    },
    async updateExchangeFile(id, patch) {
      const row = must(await sb.from('exchange_files').update(patch).eq('id', id).select('id')) as { id: string }[]
      if (!row.length) throw new ApiError('고칠 수 없습니다 (올린 사람 · 관리자만).')
    },
    async listProjectDriveFiles(projectId) {
      const { data, error } = await sb.from('project_drive_files').select('*').eq('project_id', projectId).order('created_at', { ascending: false })
      if (error) return [] // 0045 미적용
      return data as ProjectDriveFile[]
    },
    async addProjectDriveFiles(projectId, files) {
      if (!files.length) return
      const { data } = await sb.auth.getSession()
      const rows = files.map(f => ({ ...f, project_id: projectId, added_by: data.session?.user.id }))
      must(await sb.from('project_drive_files').upsert(rows, { onConflict: 'project_id,drive_id', ignoreDuplicates: true }).select('id'))
    },
    async renameProjectDriveFile(id, patch) {
      mustAffect(await sb.from('project_drive_files').update(patch).eq('id', id).select('id'))
    },
    removeProjectDriveFile: id => remove('project_drive_files', id),
    async deleteExchangeFile(id) {
      const row = must(await sb.from('exchange_files').select('id,storage_path,created_by').eq('id', id).single()) as Pick<ExchangeFile, 'id' | 'storage_path' | 'created_by'>
      const { data: auth } = await sb.auth.getUser()
      if (!auth.user || (row.created_by !== auth.user.id && !must(await sb.rpc('is_admin')))) throw new ApiError('지울 수 없습니다 (올린 사람 · 관리자만).')
      if (row.storage_path) {
        const shared = await sb.from('exchange_files').select('id', { count: 'exact', head: true }).eq('storage_path', row.storage_path).neq('id', id)
        if (shared.error || shared.count === null) throw new ApiError('다른 자료의 파일 연결을 확인하지 못했습니다. 잠시 뒤 다시 시도해 주세요.')
        if (shared.count === 0) {
          const removed = await removeStoredObject(sb, 'exchange-files', row.storage_path)
          if (removed.error) throw new ApiError('파일 정리가 끝나지 않아 자료 기록을 남겼습니다. 잠시 뒤 다시 시도해 주세요.')
          signedUrls.invalidate('exchange-files', row.storage_path)
        }
      }
      let deletion = sb.from('exchange_files').delete().eq('id', id)
      deletion = row.storage_path ? deletion.eq('storage_path', row.storage_path) : deletion.is('storage_path', null)
      mustAffect(await deletion.select('id'))
    },
    async exchangeFileUrl(f, download) {
      if (!f.storage_path) return f.url ?? ''
      const path = f.storage_path
      return signedUrls.get({ bucket: 'exchange-files', path, ...(download ? { download: f.name } : {}) }, async () => {
        const r = await sb.storage.from('exchange-files').createSignedUrl(path, 3600, download ? { download: f.name } : undefined)
        if (r.error || !r.data) throw new ApiError('파일을 열 수 없습니다.')
        return r.data.signedUrl
      })
    },
    async getAccessInfo() {
      const { data, error } = await sb.rpc('my_access_info')
      if (error || !data) return { ip: null, office: true, officeIps: null, configured: false }
      const d = data as { ip: string | null; office: boolean; office_ips: string[] | null; configured: boolean }
      return { ip: d.ip, office: d.office, officeIps: d.office_ips, configured: d.configured }
    },
    async setOfficeIps(ips) {
      must(await sb.rpc('set_office_ips', { p_ips: ips }))
    },
    async listRecentDesktopIps() {
      const from = new Date(Date.now() - 14 * 86400_000 + 9 * 3600_000).toISOString().slice(0, 10)
      const { data, error } = await sb.from('access_log').select('user_id, day, ip, last_at').eq('source', 'desktop').gte('day', from).not('ip', 'is', null)
      if (error) return []
      return groupIps(data as { user_id: string; day: string; ip: string; last_at: string }[])
    },
    async listAttendanceDevices() {
      const { data, error } = await sb.from('attendance_devices').select('*').order('last_seen', { ascending: false })
      return error ? [] : (data as AttendanceDevice[])
    },
    async deleteAttendanceDevice(userId, deviceId) {
      mustAffect(await sb.from('attendance_devices').delete().eq('user_id', userId).eq('device_id', deviceId).select('user_id'))
    },
    async getSearchCx() {
      const { data } = await sb.from('app_settings').select('value').eq('key', 'google_cse_cx').maybeSingle()
      return typeof data?.value === 'string' ? data.value : null
    },
    async setSearchCx(cx) {
      must(await sb.rpc('set_app_setting', { p_key: 'google_cse_cx', p_value: cx }))
    },
    async getDriveFolders() {
      const { data } = await sb.from('app_settings').select('value').eq('key', 'drive_folders').maybeSingle()
      return Array.isArray(data?.value) ? (data.value as DriveFolder[]) : []
    },
    async getGoogleClientId() {
      const { data } = await sb.from('app_settings').select('value').eq('key', 'google_oauth_client_id').maybeSingle()
      return typeof data?.value === 'string' ? data.value : null
    },
    async driveStatus() {
      return (await invokeDrive<DriveStatus>({ action: 'status' })) ?? { clientId: false, secret: false, connected: false, account: null }
    },
    async driveConnect(code) {
      const r = await invokeDrive<{ account: string | null }>({ action: 'connect', code })
      if (!r) throw new ApiError('연결하지 못했습니다.')
      return r
    },
    driveEnsure: projectId => invokeDrive<DriveEnsureResult>({ action: 'ensure', project_id: projectId }),
    async driveEnsureAll() {
      const r = await invokeDrive<{ made: number; fixed: number; fail: string[] }>({ action: 'ensure_all' })
      if (!r) throw new ApiError('회사 구글 계정이 아직 연결되지 않았습니다.')
      return r
    },
    async listProjectMails(projectId, clientId) {
      let q = sb.from('mail_index').select('id,thread_id,from_name,from_addr,to_addr,subject,snippet,sent_at,labels,has_attachment,attachments,project_ids,client_id,link_how,link_why').order('sent_at', { ascending: false }).limit(80)
      // 이 프로젝트로 연결된 것만 (같은 거래처의 다른 프로젝트 메일은 빼기 · 대표 지시 2026-11-01)
      void clientId
      q = q.contains('project_ids', [projectId])
      const { data, error } = await q
      return error ? [] : (data as MailItem[])
    },
    async setMailProject(mailId, projectId, on) {
      const { data, error } = await sb.rpc('mail_project_set', { p_mail: mailId, p_project: projectId, p_on: on, p_thread: true })
      if (error) throw new ApiError(error.message)
      return (data as number) ?? 0
    },
    async listUnlinkedSenders(days) {
      return must(await sb.rpc('mail_unlinked_senders', { p_days: days })) as UnlinkedSender[]
    },
    async listSenderRules() {
      return must(await sb.from('mail_sender_rules').select('addr, action, project_id, updated_at, created_by').neq('action', 'none').order('updated_at', { ascending: false }).limit(500)) as SenderRule[]
    },
    async setSenderRule(addr, action, projectId) {
      return must(await sb.rpc('mail_sender_rule_set', { p_addr: addr, p_action: action, p_project: projectId ?? null })) as number
    },
    async searchMailsToLink(projectId, q) {
      const t = q.trim().replace(/[%,()]/g, ' ').trim()
      if (t.length < 2) return []
      const { data, error } = await sb.from('mail_index').select('id,thread_id,from_name,from_addr,to_addr,subject,snippet,sent_at,labels,has_attachment,attachments,project_ids,client_id,link_how,link_why')
        .or(`subject.ilike.%${t}%,from_addr.ilike.%${t}%,from_name.ilike.%${t}%,to_addr.ilike.%${t}%`)
        .not('project_ids', 'cs', `{${projectId}}`)
        .order('sent_at', { ascending: false }).limit(30)
      if (error) throw new ApiError(error.message)
      return data as MailItem[]
    },
    async listKakao(projectId) {
      const [imp, msg] = await Promise.all([
        sb.from('kakao_imports').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
        sb.from('kakao_messages').select('*').eq('project_id', projectId).order('sent_at', { ascending: false }).limit(2000),
      ])
      if (imp.error || msg.error) return { imports: [], messages: [], ready: false } // 0105 미적용 → 칸 숨김
      return { imports: imp.data as KakaoImport[], messages: msg.data as KakaoMessage[], ready: true }
    },
    async importKakao(projectId, r) {
      const imp = must(await sb.from('kakao_imports').insert({ project_id: projectId, title: r.title, file_name: r.file_name, files: r.files, message_count: 0 }).select('id').single()) as { id: string }
      let added = 0
      for (let i = 0; i < r.messages.length; i += 500) {
        const chunk = r.messages.slice(i, i + 500).map(m => ({ ...m, project_id: projectId, import_id: imp.id }))
        const { data, error } = await sb.from('kakao_messages').upsert(chunk, { onConflict: 'project_id,hash', ignoreDuplicates: true }).select('id')
        if (error) throw new ApiError(error.message)
        added += data?.length ?? 0
      }
      await sb.from('kakao_imports').update({ message_count: added }).eq('id', imp.id)
      if (!added && !r.files.length) await sb.from('kakao_imports').delete().eq('id', imp.id)
      return { added, total: r.messages.length }
    },
    deleteKakaoImport: id => remove('kakao_imports', id),
    async slackStatus() {
      const { data, error } = await sb.functions.invoke('slack-import', { body: { action: 'status' } })
      if (error) return { connected: false, error: await fnError(error, '슬랙 상태 확인 실패') }
      return data as { connected: boolean; team?: string; bot?: string; error?: string }
    },
    async slackSetToken(token) {
      const { data, error } = await sb.functions.invoke('slack-import', { body: { action: 'set_token', token } })
      if (error || data?.error) throw new ApiError(data?.error ?? (await fnError(error, '슬랙 연결 실패')))
      return data as { connected: boolean; team?: string }
    },
    async slackChannels() {
      const { data, error } = await sb.functions.invoke('slack-import', { body: { action: 'channels' } })
      if (error || data?.error) throw new ApiError(data?.error ?? (await fnError(error, '채널 목록을 불러오지 못했습니다')))
      return (data?.channels ?? []) as SlackChannel[]
    },
    async listSlackLinks(projectId) {
      const { data, error } = await sb.from('slack_links').select('*').eq('project_id', projectId).order('created_at')
      if (error) throw new ApiError(error.message)
      return (data ?? []) as SlackLink[]
    },
    async slackLink(projectId, channel) {
      const { data, error } = await sb.functions.invoke('slack-import', { body: { action: 'link', project_id: projectId, channel_id: channel.id, channel_name: channel.name } })
      if (error || data?.error) throw new ApiError(data?.error ?? (await fnError(error, '채널 연결 실패')))
    },
    async slackUnlink(projectId, channelId) {
      const { data, error } = await sb.functions.invoke('slack-import', { body: { action: 'unlink', project_id: projectId, channel_id: channelId } })
      if (error || data?.error) throw new ApiError(data?.error ?? (await fnError(error, '연결 해제 실패')))
    },
    async slackImport(projectId) {
      const { data, error } = await sb.functions.invoke('slack-import', { body: { action: 'import', project_id: projectId } })
      if (error || data?.error) throw new ApiError(data?.error ?? (await fnError(error, '슬랙 가져오기 실패')))
      return { messages: data.messages ?? 0, files: data.files ?? 0, more: !!data.more, errors: data.errors ?? [] }
    },
    async projectTimeline(projectId, before = null) {
      const r = await sb.rpc('project_timeline', { p_project: projectId, p_before: before, p_limit: PAGE_SIZE })
      if (r.error) {
        if (r.error.code === 'PGRST202') return []
        throw new Error(r.error.message)
      }
      return (r.data ?? []) as TimelineItem[]
    },
    async listSlackMessages(projectId, limit = 80) {
      const { data, error } = await sb.from('slack_messages').select('*').eq('project_id', projectId).order('posted_at', { ascending: false }).limit(limit)
      if (error) throw new ApiError(error.message)
      return (data ?? []) as SlackMessage[]
    },
    async listMailFiles(projectId, clientId) {
      let q = sb.from('mail_files').select('id,mail_id,thread_id,name,kind,source,vendor,client_id,project_ids,drive_url,folder_id,sent_at').order('sent_at', { ascending: false }).limit(60)
      // 이 프로젝트로 연결된 것만 (같은 거래처의 다른 프로젝트 메일은 빼기 · 대표 지시 2026-11-01)
      void clientId
      q = q.contains('project_ids', [projectId])
      const { data, error } = await q
      return error ? [] : (data as MailFile[])
    },
    async fieldUploadFolder() {
      const { data } = await sb.from('app_settings').select('value').eq('key', 'field_upload_folder').maybeSingle()
      return typeof data?.value === 'string' ? data.value : null
    },
    async listFieldUploads(limit = 20, projectId) {
      let q = sb.from('field_uploads').select('*').order('created_at', { ascending: false }).limit(limit)
      if (projectId) q = q.eq('project_id', projectId)
      const { data, error } = await q
      if (error) throw new ApiError(error.message)
      return data as FieldUpload[]
    },
    async inboxUploadStart(projectId, f) {
      const { data, error } = await sb.functions.invoke('drive-upload', { body: { mode: 'inbox', project_id: projectId, ...f, origin: window.location.origin } })
      const d = data as { url?: string; folder_id?: string; kind?: string; error?: string } | null
      if (error || !d?.url || !d.folder_id || !d.kind) throw new ApiError(d?.error ?? '수신방 올리기 준비에 실패했습니다.')
      return { url: d.url, folder_id: d.folder_id, kind: d.kind }
    },
    async inboxUploadDone(projectId, f) {
      const { data, error } = await sb.functions.invoke('drive-upload', { body: { mode: 'inbox_done', project_id: projectId, ...f } })
      if (error || (data as { error?: string } | null)?.error) throw new ApiError((data as { error?: string } | null)?.error ?? '수신방 기록에 실패했습니다.')
    },
    async listProjectDocs(projectId) {
      const { data, error } = await sb.from('project_docs').select('*').eq('project_id', projectId).order('created_at', { ascending: false })
      if (error) throw new ApiError(error.message)
      return data ?? []
    },
    async addProjectDoc(row) {
      const { data, error } = await sb.from('project_docs').insert(row).select('id').single()
      if (error) throw new ApiError(error.message)
      return (data as { id: string } | null)?.id ?? null
    },
    async removeProjectDoc(id) {
      const { error } = await sb.from('project_docs').delete().eq('id', id)
      if (error) throw new ApiError(error.message)
    },
    async listProjectDocuments(projectId) {
      const { data, error } = await sb.from('project_documents').select('id, project_id, kind, title, version, doc_date, amount_supply, status, url, drive_id, note, is_latest, created_at, source, file_name, amount_read, confirmed_at').eq('project_id', projectId).order('doc_date', { ascending: false }).limit(300)
      if (error) throw new ApiError(error.message)
      return (data ?? []) as DocVersion[]
    },
    // 대표 확인 (2026-12-31): 넣고 결정하는 길은 DB 함수뿐 — approvals 를 직접 고치면 막힘
    async listDocConfirms(projectId) {
      const { data, error } = await sb.rpc('doc_confirm_list', { p_project: projectId })
      if (error) throw new ApiError(error.message)
      return (data ?? []) as DocConfirm[]
    },
    async requestDocConfirm(docId, { due, note, label }) {
      const { data, error } = await sb.rpc('doc_confirm_request', { p_doc: docId, p_due: due, p_note: note.trim() || null, p_label: label.trim().slice(0, 20) || null })
      if (error) throw new ApiError(error.message)
      return data as string
    },
    async lookDocConfirm(approvalId) {
      const { data, error } = await sb.rpc('doc_confirm_look', { p_id: approvalId })
      if (error) throw new ApiError(error.message)
      return (data as DocConfirmLook | null) ?? null
    },
    async decideDocConfirm(approvalId, ok, comment, seen) {
      const { error } = await sb.rpc('doc_confirm_decide', { p_id: approvalId, p_ok: ok, p_comment: comment, p_seen_drive: seen.drive, p_seen_mark: seen.mark, p_seen_amount: seen.amount })
      if (error) throw new ApiError(error.message)
    },
    async listConfirmedQuotes() {
      return await pageAll<DocVersion>(() => sb.from('project_documents').select('id, project_id, kind, title, version, doc_date, amount_supply, status, url, drive_id, note, is_latest, created_at').eq('kind', '견적서').eq('status', '확정').order('id'))
    },
    async setProjectDocumentStatus(id, status) {
      const { error } = await sb.from('project_documents').update({ status }).eq('id', id)
      if (error) throw new ApiError(error.message)
    },
    async addProjectDocument(p) {
      const { data, error } = await sb.rpc('project_document_add', { p })
      if (error) throw new ApiError(error.message)
      return (data as string | null) ?? null
    },
    async setProjectDocumentAmount(id, n) {
      const { error } = await sb.from('project_documents').update({ amount_supply: n }).eq('id', id)
      if (error) throw new ApiError(error.message)
    },
    async renameProjectDocument(ids, title) {
      const { error } = await sb.rpc('project_document_rename', { p_ids: ids, p_title: title })
      if (error) throw new ApiError(error.message)
    },
    async listPayeeBankbooks() {
      const { data, error } = await sb.from('payee_book').select('payee_key, bankbook_url, bankbook_name').not('bankbook_url', 'is', null).limit(2000)
      if (error) throw new ApiError(error.message)
      const out: Record<string, { url: string; name: string | null }> = {}
      for (const r of (data ?? []) as { payee_key: string; bankbook_url: string; bankbook_name: string | null }[]) out[r.payee_key] = { url: r.bankbook_url, name: r.bankbook_name }
      return out
    },
    async setPayeeBankbook(payee, url, name) {
      const { error } = await sb.rpc('payee_bankbook_set', { p_payee: payee, p_url: url, p_name: name })
      if (error) throw new ApiError(error.message)
    },
    // 견적 고객 확인 링크 (lib/estimateShare.ts): 토큰은 여기서 만들어 한 번만 돌려주고 DB 에는 sha256 만 넣는다
    async listEstimateShares(estimateIds) {
      if (!estimateIds.length) return []
      const { ESTIMATE_SHARE_COLS } = await import('./estimateShare')
      const { data, error } = await sb.from('estimate_shares').select(ESTIMATE_SHARE_COLS).in('estimate_id', estimateIds).order('created_at', { ascending: false }).limit(200)
      if (error) throw new ApiError(error.message)
      return (data ?? []) as unknown as EstimateShare[]
    },
    async createEstimateShare(estimateId, snapshot) {
      const { ESTIMATE_SHARE_COLS, newShareToken, shareTokenHash, snapshotLeaks } = await import('./estimateShare')
      const leaks = snapshotLeaks(snapshot)
      if (leaks.length) throw new ApiError(`고객용 사본에 넣을 수 없는 칸이 있습니다: ${leaks.join(', ')}`)
      const token = newShareToken()
      const { data, error } = await sb.from('estimate_shares').insert({ estimate_id: estimateId, token_hash: await shareTokenHash(token), snapshot }).select(ESTIMATE_SHARE_COLS).single()
      if (error) throw new ApiError(error.message)
      return { share: data as unknown as EstimateShare, token }
    },
    async revokeEstimateShare(id) {
      const { error } = await sb.from('estimate_shares').update({ revoked_at: new Date().toISOString() }).eq('id', id).is('revoked_at', null)
      if (error) throw new ApiError(error.message)
    },
    async listOrderLines(projectId) {
      const { data, error } = await sb.from('project_order_lines').select('*').eq('project_id', projectId).order('created_at').order('sort').limit(2000)
      if (error) throw new ApiError(error.message)
      return (data ?? []).map(r => ({ ...r, qty: r.qty == null ? null : Number(r.qty), est_price: r.est_price == null ? null : Number(r.est_price), est_amount: r.est_amount == null ? null : Number(r.est_amount), cost_price: r.cost_price == null ? null : Number(r.cost_price), adj_amount: r.adj_amount == null ? null : Number(r.adj_amount) }))
    },
    async replaceOrderLines(projectId, docId, rows) {
      const del = await sb.from('project_order_lines').delete().eq('doc_id', docId)
      if (del.error) throw new ApiError(del.error.message)
      const all = rows.slice(0, 1500).map((r, i) => ({ ...r, project_id: projectId, doc_id: docId, sort: i }))
      for (let i = 0; i < all.length; i += 300) {
        const { error } = await sb.from('project_order_lines').insert(all.slice(i, i + 300))
        if (error) throw new ApiError(error.message)
      }
    },
    async saveOrderLine(row) {
      const { id, created_at: _c, ...rest } = row as Partial<OrderLine> & { id?: string }
      void _c
      const { error } = id ? await sb.from('project_order_lines').update(rest).eq('id', id) : await sb.from('project_order_lines').insert(rest)
      if (error) throw new ApiError(error.message)
    },
    async removeOrderLine(id) {
      const { error } = await sb.from('project_order_lines').delete().eq('id', id)
      if (error) throw new ApiError(error.message)
    },
    async fieldPreviewUrls(ids) {
      const out: Record<string, string> = {}
      const now = Date.now()
      const need = ids.filter(id => {
        const c = fieldPreviewCache.get(id)
        if (c && c.exp > now + 60_000) out[id] = c.url
        return !out[id]
      })
      for (let i = 0; i < need.length; i += 100) {
        const part = need.slice(i, i + 100)
        const r = await sb.storage.from('field-previews').createSignedUrls(part.map(id => `${id}.jpg`), 3600)
        for (const [k, x] of (r.data ?? []).entries()) {
          if (!x?.signedUrl || x.error) continue
          out[part[k]] = x.signedUrl
          fieldPreviewCache.set(part[k], { url: x.signedUrl, exp: now + 3600_000 })
        }
      }
      return out
    },
    async saveFieldPreview(id, jpeg) {
      // someone else may have saved the same preview first: that is fine
      await sb.storage.from('field-previews').upload(`${id}.jpg`, jpeg, { contentType: 'image/jpeg', upsert: false })
    },
    async fieldTurns(ids) {
      const out: Record<string, number> = {}
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await sb.from('field_file_turns').select('file_id, turn').in('file_id', ids.slice(i, i + 200))
        for (const r of (data ?? []) as { file_id: string; turn: number }[]) if (r.turn) out[r.file_id] = r.turn
      }
      return out
    },
    async setFieldTurn(id, turn) {
      const { error } = await sb.from('field_file_turns').upsert({ file_id: id, turn, updated_at: new Date().toISOString() })
      if (error) throw new ApiError(error.message)
    },
    async siteUploadStart(projectId, f) {
      const { data, error } = await sb.functions.invoke('drive-upload', { body: { mode: 'site', project_id: projectId, ...f, origin: window.location.origin } })
      const d = data as { url?: string; folder_id?: string; folder_name?: string; error?: string } | null
      if (error || !d?.url || !d.folder_id) {
        // 프로젝트에 드라이브 폴더가 없으면(no_folder) 취재 자료 폴더로 — 그 밖의 실패는 알림
        const body = error && 'context' in error ? await (error.context as Response).clone().json().catch(() => null) as { error?: string } | null : d
        if (body?.error === 'no_folder') return null
        throw new ApiError(body?.error ?? '현장사진 폴더 준비에 실패했습니다.')
      }
      return { url: d.url, folder_id: d.folder_id, folder_name: d.folder_name ?? '현장사진' }
    },
    async submitDocStart(projectId, kind, f) {
      const { data, error } = await sb.functions.invoke('drive-upload', { body: { mode: 'docs', project_id: projectId, doc: kind, ...f, origin: window.location.origin } })
      const d = data as { url?: string; folder_id?: string; path?: string; error?: string } | null
      if (error || !d?.url || !d.folder_id) {
        // 프로젝트에 드라이브 폴더가 없으면(no_folder) null — 화면이 폴더를 먼저 연결하라고 알림
        const body = error && 'context' in error ? ((await (error.context as Response).clone().json().catch(() => null)) as { error?: string } | null) : d
        if (body?.error === 'no_folder') return null
        throw new ApiError(body?.error ?? '드라이브 폴더 준비에 실패했습니다.')
      }
      return { url: d.url, folder_id: d.folder_id, path: d.path ?? '' }
    },
    async projectFolders(projectId) {
      return must(await sb.rpc('project_folder_counts', { p_project: projectId })) as { mail: number; rows: FolderCount[] }
    },
    async projectFolderFiles(projectId, keys, only = 'all') {
      return shownFiles(must(await sb.rpc('project_folder_files', { p_project: projectId, p_keys: keys, p_only: only })) as DriveIndexFile[])
    },
    async folderUploadStart(projectId, slot, f) {
      const { data, error } = await sb.functions.invoke('drive-upload', { body: { mode: 'folder', project_id: projectId, slot, ...f, origin: window.location.origin } })
      const d = data as { url?: string; folder_id?: string; path?: string; error?: string } | null
      if (error || !d?.url || !d.folder_id) {
        // 프로젝트에 드라이브 폴더가 없으면(no_folder) null — 화면이 폴더를 먼저 연결하라고 알림
        const body = error && 'context' in error ? ((await (error.context as Response).clone().json().catch(() => null)) as { error?: string } | null) : d
        if (body?.error === 'no_folder') return null
        throw new ApiError(body?.error ?? '드라이브 폴더 준비에 실패했습니다.')
      }
      return { url: d.url, folder_id: d.folder_id, path: d.path ?? '' }
    },
    async meetingUploadStart(projectId, f) {
      const { data, error } = await sb.functions.invoke('drive-upload', { body: { mode: 'meeting', project_id: projectId, ...f, origin: window.location.origin } })
      const d = data as { url?: string; folder_id?: string; path?: string; error?: string } | null
      if (error || !d?.url || !d.folder_id) {
        const body = error && 'context' in error ? ((await (error.context as Response).clone().json().catch(() => null)) as { error?: string } | null) : d
        if (body?.error === 'no_folder') return null
        throw new ApiError(body?.error ?? '회의록 폴더 준비에 실패했습니다.')
      }
      return { url: d.url, folder_id: d.folder_id, path: d.path ?? '' }
    },
    async submitDocDone(projectId, f) {
      const { data, error } = await sb.functions.invoke('drive-upload', { body: { mode: 'docs_done', project_id: projectId, ...f } })
      const d = data as { file?: DriveIndexFile; error?: string } | null
      if (error) {
        const body = 'context' in error ? ((await (error.context as Response).clone().json().catch(() => null)) as { error?: string } | null) : null
        throw new ApiError(body?.error ?? '드라이브 기록에 실패했습니다.')
      }
      return d?.file ?? null
    },
    async fieldUploadSession(f) {
      const { data, error } = await sb.functions.invoke('drive-upload', { body: { ...f, origin: window.location.origin } })
      return error ? null : ((data as { url?: string })?.url ?? null)
    },
    async saveFieldUpload(row) {
      // 올린 사람마다 한 줄 · 덧붙이기는 DB 한 문장 안에서(여러 사람이 동시에 올려도 빠지지 않음)
      const { data, error } = await sb.rpc('field_upload_add', { p: row })
      if (error) throw new ApiError(error.message)
      return data as FieldUpload
    },
    async gmailStatus() {
      const { data, error } = await sb.functions.invoke('gmail', { body: { action: 'status' } })
      return error ? null : (data as Awaited<ReturnType<Api['gmailStatus']>>)
    },
    async gmailRefresh() {
      const { data, error } = await sb.functions.invoke('gmail', { body: { action: 'refresh' } })
      if (error) {
        const ctx = (error as { context?: Response }).context
        let body: { error?: string } = {}
        try {
          body = ctx ? await ctx.json() : {}
        } catch {
          /* 본문 없음 */
        }
        throw new ApiError(body.error || error.message)
      }
      return data as Awaited<ReturnType<Api['gmailRefresh']>>
    },
    async gmailSync(days) {
      const { data, error } = await sb.functions.invoke('gmail', { body: { action: 'sync', days: days ?? 90 } })
      if (error) {
        const ctx = (error as { context?: Response }).context
        let body: { error?: string } = {}
        try {
          body = ctx ? await ctx.json() : {}
        } catch {
          /* 본문 없음 */
        }
        throw new ApiError(body.error || error.message)
      }
      return data as Awaited<ReturnType<Api['gmailSync']>>
    },
    async listDriveIndex(projectId) {
      if (!projectId) return shownFiles(must(await sb.from('drive_index').select(DRIVE_COLS).order('modified_at', { ascending: false, nullsFirst: false }).limit(3000)) as DriveIndexFile[])
      // 2026-12-18 대표 '프로젝트에 현장사진이 없어졌어': 서버는 한 번에 1,000줄까지만 줘서(limit 2000 을 달라고 해도)
      // 파일이 1,000개 넘는 프로젝트는 예전 현장 사진 · 계약서 폴더가 목록에서 빠졌음 → 나눠 받음.
      // 같은 시각에 바뀐 파일이 쪽 경계에서 빠지거나 겹치지 않게 id 로 순서를 고정 · 같은 순간 여러 칸이 부르면 한 번만 받음
      // 2026-12-27: 파일이 3만 개인 프로젝트가 있어 최근 5,000개까지만(나머지는 findDriveIndex · 현장 사진은 listSiteFolders)
      return reads.run(`drive_index:${projectId}`, async () => {
        const rows = await pageAll<DriveIndexFile>(() => sb.from('drive_index').select(DRIVE_COLS).eq('project_id', projectId).order('modified_at', { ascending: false, nullsFirst: false }).order('id'), DRIVE_LIST_MAX)
        if (rows.length >= DRIVE_LIST_MAX) driveCut.add(projectId)
        else driveCut.delete(projectId)
        return shownFiles(rows)
      })
    },
    driveIndexCut: projectId => driveCut.has(projectId),
    listSiteFolders: projectId =>
      reads.run(`site_folders:${projectId}`, async () => must(await sb.rpc('site_photo_folders', { p_project: projectId })) as SiteFolderRow[]),
    async listFolderMedia(projectId, folderId) {
      return shownFiles(await pageAll<DriveIndexFile>(() => sb.from('drive_index').select(DRIVE_COLS).eq('project_id', projectId).eq('parent_id', folderId).or('mime_type.like.image/%,mime_type.like.video/%').order('name').order('id')))
    },
    async findDriveIndex(projectId, words) {
      // 낱말마다 모두 맞는 것만 · 순서는 상관없음 (2026-12-31)
      const ws = searchWords(words).slice(0, 6)
      if (!ws.some(w => /[\p{L}\p{N}]/u.test(w))) return []
      const q = ws.reduce((b, w) => b.or(ilikeOr(['name', 'path', 'modified_by'], w)), sb.from('drive_index').select(DRIVE_COLS).eq('project_id', projectId).neq('mime_type', 'application/vnd.google-apps.folder'))
      return shownFiles(must(await q.order('modified_at', { ascending: false, nullsFirst: false }).order('id').limit(300)) as DriveIndexFile[])
    },
    async searchDrive(words) {
      return words.trim().length < 2 ? [] : shownFiles(must(await sb.rpc('drive_search', { p_q: words.trim(), p_limit: 40 })) as DriveIndexFile[])
    },
    driveAccessToken: () => invokeDrive<{ token: string; expires_at: number }>({ action: 'token' }),
    async driveSync(full) {
      const r = await invokeDrive<{ mode: 'full' | 'changes'; files: number; changed: number }>({ action: 'sync', full: !!full })
      if (!r) throw new ApiError('회사 구글 계정이 아직 연결되지 않았습니다.')
      return r
    },
    async setGoogleClientId(id) {
      must(await sb.rpc('set_app_setting', { p_key: 'google_oauth_client_id', p_value: id }))
    },
    async setDriveFolders(list) {
      must(await sb.rpc('set_app_setting', { p_key: 'drive_folders', p_value: list }))
    },
    async attendanceMonthSummary(month) {
      const { data, error } = await sb.rpc('attendance_month_summary', { p_month: `${month}-01` })
      return error ? [] : (data as AttendanceMonthRow[]).map(r => ({ ...r, leave_days: Number(r.leave_days) }))
    },
  }
}
