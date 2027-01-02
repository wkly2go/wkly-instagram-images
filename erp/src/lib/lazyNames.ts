// 그 화면이 처음 부를 때 불러오는 통신들의 이름표 (lib/lazyApi.ts · 첫 화면 묶음 한도)
//  빠진 이름이 있으면 타입 검사가 알려 줌
import type { ConnectApi } from './connectApi'
import type { AiTeamApi } from './aiTeamApi'
import type { FigmaApi } from './figmaApi'
import type { MailSendApi } from './mailApi'
import type { FollowApi } from './followApi'
import type { SearchIndexApi } from './searchIndexApi'
import type { SeoDeskApi } from './seoDeskApi'
import type { BacklinkApi } from './studio/backlinkApi'
import type { HomePostApi } from './studio/homePostApi'
import type { InterviewArticleApi } from './studio/interviewArticleApi'
import type { LetterApi } from './studio/letterApi'
import type { TrendApi } from './studio/trendApi'
import type { StoryApi } from './studio/storyApi'
import type { WaitingApi } from './waiting'

type Names<T> = Record<keyof T, 1>
export const TREND_NAMES: Names<TrendApi> = { listTrends: 1, trend: 1, trendOfReview: 1, saveTrend: 1, linkTrendStudio: 1, linkTrendHome: 1, writeTrendCards: 1, removeTrend: 1 }
export const STORY_NAMES: Names<StoryApi> = { listStories: 1, story: 1, storyOfReview: 1, saveStory: 1, linkStoryHome: 1, removeStory: 1, photosOfPopup: 1, howtoList: 1, channelOpen: 1, linkChannel: 1 }
export const HOME_NAMES: Names<HomePostApi> = { listHomePosts: 1, listItemPosts: 1, homeRunner: 1, addHomePosts: 1, setHomePost: 1, claimHomePost: 1, doneHomePost: 1, failHomePost: 1 }
export const ARTICLE_NAMES: Names<InterviewArticleApi> = { listArticles: 1, article: 1, articleOfReview: 1, saveArticle: 1, linkArticle: 1 }
export const LETTER_NAMES: Names<LetterApi> = { listLetters: 1, letter: 1, letterOfReview: 1, saveLetter: 1, linkLetter: 1, letterWeek: 1, letterSend: 1, letterReaders: 1, bookLetter: 1, cancelLetter: 1 }
export const BACKLINK_NAMES: Names<BacklinkApi> = { backlinkState: 1, listBacklinks: 1, listBacklinkOutlets: 1, listBacklinkRules: 1, switchBacklinks: 1, writeBacklink: 1, reviseBacklink: 1, saveBacklink: 1, approveBacklink: 1, postBacklink: 1, lookBacklink: 1, dropBacklink: 1, setBacklinkOutlet: 1, addBacklinkRule: 1, setBacklinkRule: 1 }
export const INDEX_NAMES: Names<SearchIndexApi> = { listIndexPages: 1, indexPage: 1, indexInfo: 1, checkIndexPage: 1, markIndexAsked: 1 }
export const SEO_DESK_NAMES: Names<SeoDeskApi> = { seoBoard: 1, seoScan: 1, applySeoFix: 1, keepSeoFix: 1, undoSeoFix: 1 }
export const AI_TEAM_NAMES: Names<AiTeamApi> = { aiMembers: 1, connectAi: 1, shareAiKey: 1, removeAiKey: 1, setAiMember: 1, askAis: 1, listAiAsks: 1, removeAiAsk: 1, aiTalkGates: 1, aiTalkFit: 1, startAiTalk: 1, nextAiTalk: 1, stopAiTalk: 1, listAiTalks: 1, removeAiTalk: 1, markAiTalk: 1, aiTalkMarks: 1 }
export const CONNECT_NAMES: Names<ConnectApi> = { listConnections: 1, startConnection: 1, checkConnection: 1, removeConnection: 1 }
export const FIGMA_NAMES: Names<FigmaApi> = { figmaStatus: 1, figmaTokenInfo: 1, setFigmaToken: 1, listProjectFigma: 1, listAllFigma: 1, linkFigma: 1, refreshFigma: 1, unlinkFigma: 1, exportFigmaPdf: 1, figmaFrameImages: 1, figmaContent: 1, figmaOutline: 1, figmaLive: 1, figmaContentByUrl: 1, figmaProbe: 1, figmaExportBlob: 1, markFigmaExportDrive: 1 }
export const MAIL_NAMES: Names<MailSendApi> = { listMailDrafts: 1, listMailOutbox: 1, getMailDraft: 1, saveMailDraft: 1, dropMailDraft: 1, checkMailFiles: 1, mailKnown: 1, sendMail: 1, checkSentMail: 1, mailReplyTo: 1, getMailSigns: 1, saveMailSign: 1, recentMailFiles: 1 }
export const FOLLOW_NAMES: Names<FollowApi> = { projectQuoteFollow: 1, saveDeal: 1, inquiryBrief: 1, inquiryProject: 1, closeoutFacts: 1, doneSites: 1, skipDoneSite: 1 }
export const WAIT_NAMES: Names<WaitingApi> = { waitingForMe: 1, skipWaiting: 1 }
