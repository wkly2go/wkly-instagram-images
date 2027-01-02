// 협업 화이트보드 편집기 (로드맵 3단계 · 2026-11-20) — /board 화면과 프로젝트 화면(바로 아래 열기 · 2026-11-27)이 함께 씀
//  - Excalidraw(MIT · 무료)를 인트라넷 안에서. 그리면 2초 뒤 자동 저장 · 사진은 비공개 보관함에 올리고 경로만 저장
//  - 같은 보드를 다른 사람이 저장하면 알림을 받아 요소별로 합침(내가 고치던 것은 그대로) · 지금 보는 사람 표시
//  - 저장이 어긋나면(다른 사람이 먼저 저장) 서버 그림과 합쳐 다시 저장 — 지워지는 것 없음
//  - 2026-11-27 외부 협업: 이 파일은 로그인 화면(useApp)에 기대지 않음 — 팀원은 BoardEditor.tsx 가, 외부인은 GuestBoards.tsx 가 api · 나 · 알림을 넘겨 줌
//  - PNG 내려받기. 이 화면을 열면 채팅 칸 · 오른쪽 일정 칸을 숨겨 넓게 씀
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { CaptureUpdateAction, Excalidraw, MainMenu, exportToBlob, exportToSvg, mutateElement, restoreElements } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import { convertToExcalidrawElements } from '@excalidraw/excalidraw'
import { ArrowLeft, FilePen, Palette as PaletteIcon, LibraryBig, Frame, History, MessageCircle, LayoutPanelTop, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, Download, FileDown, FileUp, Figma, FolderUp, Link2, Map as MapIcon, Mic, SquarePlus, Wrench, Maximize2, Minimize2, PanelLeftClose, PanelLeftOpen, Plus, Presentation, Upload, Users, X, NotebookPen } from 'lucide-react'
import { Link } from '../lib/router'
import { atScale, readScene, boardFilePath, boardLink, boardTitle, driveFileName, copyText, mergeElements, pool, saveDelay, sceneForSave, sceneSignature, usedFiles, EMBED_OK, type BoardElement, type BoardFileRef, type BoardScene, previewDue } from '../lib/board'
import { sceneWithGone } from '../lib/boardGone'
import type { BoardApi, BoardLive, BoardPeer, ProjectBoard } from '../lib/boardApi'
import { collaboratorsOf, type CursorPeer, type CursorRoom } from '../lib/boardCursors'
import { imagesToPdf } from '../lib/imagePdf'
import { FigmaWatch, PACE, type LinkSeen } from '../lib/figmaWatch'
import { applyDiff, diffLink, undoDiff, type DiffItem } from '../lib/figmaDiff'
import { figmaToSkeleton, mergeContents, placeTexts, type BoardFile, type FigmaContent } from '../lib/figmaToBoard'
import { carried, slideDrag, snapLinesOf, snapReach, snapSlides, wirePatches, type WEl } from '../lib/slideSnap'
import { claimedByOther, followMovedFrames, goneKeeper, holdLabel, holdUntil, imageTag, keptImages, laterOf, limitOf, linkNodes, linkPrefix, linkStamp, keptSigs, liveCount, needsSync, onHold, safeNode, planSync, readLinks, stampIncoming, syncSummary, LINK_MAX, type FigmaLink, type LEl } from '../lib/figmaLink'
import { isHidden, layerGroups, moveLayer, moveLayerTo, renameLayer, replacedTexts, setHidden, setLocked, textHits, type YEl } from '../lib/boardLayers'
import { BoardLayers } from './BoardLayers'
import { BoardFigmaLinks, type LinkOutline } from './BoardFigmaLinks'
import { pluginZip, useFigmaBridge } from './useFigmaBridge'
import { BoardPropsPanel } from './BoardPropsPanel'
import { BoardMinimap, type MinimapSize, type MinimapSource } from './BoardMinimap'
import { autoBoxOf, reflow, wrapAuto } from '../lib/boardFlow'
import { lookKey, lookOf, styleAt, syncStyle, type BoardStyle } from '../lib/boardStyles'
import { type PEl, boxOf, editable, fontSizeOf } from '../lib/boardProps'
import { FRAME_FILLS, FRAME_SIZES, FRAME_STROKES, bgFields, frameColors, frameOfSelection, isFrame, isSection, keepFrameBoxes, resizeFrames, sizeKey, tidyPages, nextSectionFill, nextSectionName, sectionBox, setFrameColors, syncFrameBgs, whiteSlides, wrapInFrame, type FEl } from '../lib/boardFrames'
import { fitView, nextPagePlace, openTarget, pageLabel, pageList, PAGE_GAP, PAGE_ROW, PAGE_SIZES, refit, type FitSeen, type PageBox, type PageKind } from '../lib/boardPages'
import { driveIdOfFile, giveBoardFiles, takeBoardFiles } from '../lib/boardHandoff'
import { officeKind } from '../lib/office'
import { docxParts, hwpxPreview, hwpxSection, pageTexts, sheetsOf } from '../lib/slideExport'
import { BOARD_FONT, installBoardFonts, svgFontsForFigma } from '../lib/boardFonts'
import { arrangeSlides, cloneSlide, documentToSlides, imageSlide, moveAfter, placeSlides, removeSlide, shiftOrder, slidesToContent, type SEl, type SlideSpec } from '../lib/slideMaker'
import { fileTitle, readSlideImage, readSlideText, sizeLabel, slideFileKind } from '../lib/slideFiles'
import { SlideInsert } from './SlideInsert'
import { BoardMeeting, type MeetingSource } from './BoardMeeting'
import type { NoteDraft, NotesProps } from './BoardNotes'
import type { TalkCanvas, TalkProps } from './BoardTalk'
import type { HistoryProps } from './BoardHistory'
import type { DesignSource } from './BoardDesign'
import { wrapWords } from '../lib/noteDoc'
import './BoardNotes.css'
import { SlidePanel, SlidePresent } from './SlidePanel'
import '../pages/Board.css'

// 디자인 칸(템플릿 · 아이콘 200개 · 사진 보정)은 열 때만 불러옴
const BoardDesign = lazy(() => import('./BoardDesign'))

type ExApi = Parameters<NonNullable<React.ComponentProps<typeof Excalidraw>['excalidrawAPI']>>[0]
type BinaryFile = { id: string; mimeType: string; dataURL: string; created: number }
/** 화면을 떠날 때 저장할 그림 — 마지막으로 받은 onChange (편집기에 다시 묻지 않음) */
type Snap = { elements: readonly BoardElement[]; files: Record<string, BinaryFile> }
/** 지금 손으로 하고 있는 일 (편집기 상태) */
type Hand = { selectedElementIds?: Record<string, boolean>; selectedElementsAreBeingDragged?: boolean; isResizing?: boolean; isRotating?: boolean; editingTextElement?: unknown; newElement?: unknown; resizingElement?: unknown; zoom?: { value: number }; snapLines?: readonly unknown[]; objectsSnapModeEnabled?: boolean; gridModeEnabled?: boolean; cursorButton?: 'up' | 'down' }
/** 지운 표시가 빠진 배열이면 되돌려 넣음 (저장 · 합치기가 지운 것을 알아야 함) */
const withDead = (next: readonly PEl[], all: readonly PEl[]) => { const has = new Set(next.map(e => e.id)); const dead = all.filter(e => e.isDeleted && !has.has(e.id)); return dead.length ? [...next, ...dead] : next }
type SaveState = '불러오는 중' | '저장됨' | '고치는 중' | '저장 중' | '저장 실패' | '사진 빼고 저장됨' | '읽기 전용'

/** 보드 사진은 경로가 곧 내용(바뀌지 않음) → 이 브라우저에 보관해 다시 열 때 서버에서 안 받음 (로그아웃하면 지움 · supabaseApi.signOut) */
const FILE_CACHE = 'wkly-board-files'
async function cachedBlob(path: string, fetchIt: () => Promise<Blob>): Promise<Blob> {
  const key = `/__board-file/${path}`
  try {
    const c = await caches.open(FILE_CACHE)
    const hit = await c.match(key)
    if (hit) return await hit.blob()
    const b = await fetchIt()
    if (b.size) void c.put(key, new Response(b, { headers: { 'Content-Type': b.type || 'application/octet-stream' } })).catch(() => {})
    return b
  } catch { return fetchIt() }
}

const blobToDataURL = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(b) })

export interface FigmaPicked { fileId: string; name: string; w: number; h: number; mime: string; dataURL: string }
/** 캔버스 바탕 — 피그마처럼 옅은 회색(흰 슬라이드 · 프레임이 구분되어 보이게 · 2026-12-19). 내보내기(PNG · PDF · PPT)는 늘 흰 바탕 */
const CANVAS_BG = '#f1f1ef'
/** 편집기가 쓰는 것만 (팀원 = 인트라넷 API · 외부인 = 협업방 서버 함수) */
type BoardSource = Pick<BoardApi, 'getBoard' | 'boardVersion' | 'boardPulse' | 'putBoardPreview' | 'saveBoard' | 'uploadBoardFile' | 'downloadBoardFile' | 'watchBoard' | 'watchCursors' | 'renameBoard' | 'boardFigmaLinks' | 'setBoardFigmaLinks' | 'openBridge'>
/** 피그마 페이지 연결에 쓰는 읽기 (팀원 화면만 · 피그마는 읽기만) */
export interface FigmaSyncSource { outline(url: string): Promise<LinkOutline>; live(url: string, since: string | null): Promise<(LinkOutline & { role?: string }) | null>; content(url: string, nodeIds: string[], have?: string[], sigs?: Record<string, string>): Promise<FigmaContent>; probe(keys: string[]): Promise<Record<string, string | null>> }
interface DocSrc { id: string; name: string }
export interface OutsideProps { board: ProjectBoard; busy: boolean; phone: boolean; free: () => void; onProject: (id: string) => void }
interface BoardEditorCoreProps {
  id: string
  embedded?: boolean
  /** 노트 칸 (팀원 화면만 · 2026-12-26) */
  notes?: (p: NotesProps) => ReactNode
  /** 댓글 · 지난 모습 (팀원 화면만 · 2026-12-26) */
  talk?: (p: TalkProps) => ReactNode
  /** 주소의 ?note= — 노트 칸을 열어 줌 */
  linkNote?: string | null
  /** 위클리 보드 목록에서 열었음 — 뒤로 단추가 프로젝트가 아니라 목록으로 (2027-01-01) */
  fromList?: boolean
  /** 나가면서 그린 미리보기를 올린 뒤 (목록 카드가 새 그림을 받게) */
  onPicture?: () => void
  history?: (p: HistoryProps) => ReactNode
  /** 외부인과 공유 단추 · 외부 대화 칸 (팀원 화면만 · 2026-12-31) — 노트 · 댓글 · 지난 모습이 열려 있으면(busy) 자리를 비켜 줌 */
  outside?: (p: OutsideProps) => { head: ReactNode; side: ReactNode; close?: () => void }
  onClose?: () => void
  api: BoardSource
  me: { id: string; name: string }
  toast: (text: string) => void
  /** 외부인: 이름 고치기 · 피그마 · 브라우저 사진 보관 없음 */
  guest?: boolean
  /** 보기만 (외부인에게 '보기만'으로 공유한 보드) */
  readOnly?: boolean
  /** 사진을 넣을 수 없는 외부인 (파일 올리기를 막아 둔 사람 · 2026-12-31) */
  noImages?: boolean
  /** 머리줄 닫기 단추 앞에 붙일 것 (협업방 대화 · 외부 공유 · 2026-12-31) */
  headExtra?: ReactNode
  /** 피그마 불러오기 창 (팀원 화면만 넘김) */
  figma?: (p: { projectId: string | null; /** 이 보드에 이어 둔 연결 (가져올 것과 구분해 보여 줌) */ links: FigmaLink[]; onOpenLinks?: () => void; onClose: () => void; onPick: (p: FigmaPicked[]) => void; onContent: (c: FigmaContent) => void }) => ReactNode
  /** 피그마 페이지 연결 · 다시 맞추기 (팀원 화면만 넘김 · 2026-12-19) */
  figmaSync?: FigmaSyncSource
  /** 드라이브에 저장 (팀원 화면만 넘김): 만든 PDF 를 그 프로젝트 드라이브에 올림 */
  saveToDrive?: (file: File, projectId: string) => Promise<void>
  /** 보드에 넣은 엑셀 · 워드 · PPT · 한글의 원본 (팀원 화면만 · 2026-12-26): 드라이브에 두고 편집 창으로 엶 */
  docs?: { keep(file: File, projectId: string | null): Promise<string | null>; open(src: DocSrc, done: (file: File) => void): boolean }
  /** 회의 녹음 → 드라이브 03.회의록 · 결재 회의록 (팀원 화면만 넘김 · 2026-12-21) */
  meeting?: MeetingSource
  /** 디자인 칸의 회사 사진 · 회사 템플릿 (팀원 화면만 · 2026-12-26) */
  design?: DesignSource & { saveTemplate?: (boardId: string, name: string, scene: BoardScene) => Promise<void> }
}

const NO_IMAGES = '이 방에서는 사진을 넣을 수 없습니다. 담당자에게 문의해 주세요.'
const PHOTO_LATER = '사진을 올리지 못해 나머지만 저장했습니다. 사진은 잠시 뒤 다시 올립니다.'
/** 되돌리기(Ctrl+Z): 사람이 누른 것은 한 단계로 남기고, 다른 사람 저장 합치기 · 바탕 맞추기는 남기지 않음 (되돌리기로 남의 변경이 지워지지 않게 · 2026-12-26) */
const UNDO = { step: CaptureUpdateAction.IMMEDIATELY, skip: CaptureUpdateAction.NEVER }
/** 슬라이드 맞춤 안내를 한 번 보였는지 (이 기기) */
const SNAP_TIP = 'wkly-board-slide-snap-tip'
/** 휴대폰으로 보는 폭 (Board.css 의 휴대폰 규칙과 같은 값) */
const PHONE_MQ = '(max-width: 640px)'
/** 외부 대화를 펴면 슬라이드 목록 · 디자인 칸을 함께 둘 수 없는 폭 — 둘 다 펴면 그리기 판이 700px 아래로 줄어 편집기가 휴대폰 모양이 됨 */
const TIGHT_MQ = '(max-width: 1599px)'
/** 뼈대 → 요소. 프레임은 뼈대에 적은 자리 그대로 (Excalidraw 는 자리가 0 이면 안의 것에 맞춰 다시 잡음 — lib/boardFrames.ts keepFrameBoxes) */
const frameEls = (skeleton: readonly unknown[], opts?: { regenerateIds: boolean }) =>
  keepFrameBoxes(convertToExcalidrawElements(skeleton as never, opts as never), skeleton) as ReturnType<typeof convertToExcalidrawElements>

export default function BoardEditorCore({ docs, id, embedded = false, onClose, api, me, toast, guest = false, readOnly = false, figma, figmaSync, saveToDrive, meeting, notes, design, talk, history, linkNote, fromList = false, onPicture, outside, noImages = false, headExtra }: BoardEditorCoreProps) {
  const wrap = useRef<HTMLDivElement>(null)
  // 태블릿 세로(터치 · 폭 1024px 이하)는 넓게 펼친 채로 시작 — 왼쪽 메뉴 · 슬라이드 목록을 빼면 그리기 판이 360px 남짓이었음 (단추로 되돌림)
  const [full, setFull] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1024px) and (pointer: coarse)').matches)
  const [figmaOpen, setFigmaOpen] = useState(false)
  const [designOn, setDesignOn] = useState(false)
  // 댓글 · 지난 모습 (팀원 화면만 · 2026-12-26) — 오른쪽 칸은 노트 · 댓글 · 지난 모습 가운데 하나만
  const [talkOn, setTalkOn] = useState(false)
  const [talkN, setTalkN] = useState(0)
  const [histOn, setHistOn] = useState(false)
  // 피그마식 화면: 오른쪽 속성 패널이 기본 · Excalidraw 의 왼쪽 세부 패널은 '세부 스타일'로 열 때만
  const [moreStyle, setMoreStyle] = useState(false)
  const [toFigma, setToFigma] = useState(false)
  // 전체 보기 지도 (켜고 끈 것은 이 브라우저에 기억 · 기본 켬)
  // 도구 줄(페이지 · 내보내기 · 피그마 · 전체 보기 지도)은 접어 둘 수 있음 — 기본은 접힘 (2026-11-28 대표 지시)
  const [toolsOn, setToolsOn] = useState(() => { try { return localStorage.getItem('wkly-board-tools') === '1' } catch { return false } })
  const toggleTools = (on: boolean) => { setToolsOn(on); try { localStorage.setItem('wkly-board-tools', on ? '1' : '0') } catch { /* 저장 못 해도 동작 */ } }
  const [mapOn, setMapOn] = useState(() => { try { return localStorage.getItem('wkly-board-map2') === '1' } catch { return false } })
  const toggleMap = (on: boolean) => { setMapOn(on); try { localStorage.setItem('wkly-board-map2', on ? '1' : '0') } catch { /* 저장 못 해도 그대로 */ } }
  const [mapSize, setMapSize] = useState<MinimapSize>(() => { try { return localStorage.getItem('wkly-board-map-size') === 'large' ? 'large' : 'small' } catch { return 'small' } })
  const sizeMap = (v: MinimapSize) => { setMapSize(v); try { localStorage.setItem('wkly-board-map-size', v) } catch { /* 그대로 */ } }
  // 페이지 줄: 프레임 목록 (0.6초마다 바뀐 때만)
  const [pages, setPages] = useState<PageBox[]>([])
  const [pageKind, setPageKind] = useState<PageKind>('slide')
  const pptIn = useRef<HTMLInputElement>(null)
  const pdfIn = useRef<HTMLInputElement>(null)
  // 슬라이드 (2026-12-11 대표 '회의 기록 · 어떤 파일도 슬라이드로 · 텍스트 입력을 쉽게 · ppt 와 같은 기능')
  const anyIn = useRef<HTMLInputElement>(null)
  const [slidesOn, setSlidesOn] = useState(() => { try { return localStorage.getItem('wkly-board-slides') !== '0' } catch { return true } })
  const toggleSlides = (on: boolean) => { setSlidesOn(on); try { localStorage.setItem('wkly-board-slides', on ? '1' : '0') } catch { /* 그대로 */ } }
  // 왼쪽 칸: 슬라이드 목록 | 레이어 목록 (2026-12-19 피그마의 레이어 칸)
  const [leftTab, setLeftTab] = useState<'slides' | 'layers'>(() => { try { return localStorage.getItem('wkly-board-left') === 'layers' ? 'layers' : 'slides' } catch { return 'slides' } })
  const pickLeft = (t: 'slides' | 'layers') => { setLeftTab(t); try { localStorage.setItem('wkly-board-left', t) } catch { /* 그대로 */ } }
  const layersOn = useRef(false)
  const layerTimer = useRef(0)
  const [, setLayerTick] = useState(0)
  // 피그마 페이지 연결 (2026-12-19)
  const [links, setLinks] = useState<FigmaLink[]>([])
  const linksRef = useRef<FigmaLink[]>([])
  const [linksOpen, setLinksOpen] = useState(false)
  const [linkBusy, setLinkBusy] = useState<string | null>(null)
  const [linkPending, setLinkPending] = useState<Record<string, boolean>>({})
  // 연결마다 마지막 확인 · 오류 · 간격 (이 화면의 것 · 저장하지 않음)
  const [linkSeen, setLinkSeen] = useState<Record<string, LinkSeen>>({})
  const [linkUndo, setLinkUndo] = useState<string | null>(null)
  const undoLink = useRef<(() => number) | null>(null)
  const watch = useRef<FigmaWatch | null>(null)
  const compared = useRef<{ stamp: string; items: DiffItem[]; two?: boolean; conv?: LEl[]; files?: BoardFile[]; synced?: string | null } | null>(null)
  const syncing = useRef(false)
  const told = useRef<Set<string>>(new Set())
  const peersRef = useRef<BoardPeer[]>([])
  const fitted = useRef(false)
  const [insertOpen, setInsertOpen] = useState(false)
  // 회의 녹음 창 (녹음 중에는 창을 닫아도 붙어 있음 — recLive 가 머리 줄 마이크에 빨간 점)
  const [meetOpen, setMeetOpen] = useState(false)
  const [notesOn, setNotesOn] = useState(false)
  const openSide = useCallback((k: 'notes' | 'talk' | 'hist' | null) => {
    setNotesOn(k === 'notes'); setTalkOn(k === 'talk'); setHistOn(k === 'hist')
    // 좁은 화면에서 왼쪽 디자인 칸까지 열려 있으면 그리기 판이 안 남음
    if (k && (wrap.current?.clientWidth ?? 0) < 1100) setDesignOn(false)
  }, [])
  const openTalk = useCallback((on: boolean) => openSide(on ? 'talk' : null), [openSide])
  const talkCanvas = useCallback(() => ex.current as unknown as TalkCanvas | null, [])
  const canvasBox = useCallback(() => wrap.current?.querySelector<HTMLElement>('.board-canvas') ?? null, [])
  // 주소의 노트(찾기 · 알림에서 온 것) — 이미 열려 있는 보드에서 눌러도 열림
  useEffect(() => { if (linkNote) openSide('notes') }, [linkNote, openSide])
  const [notesWide, setNotesWide] = useState(false)
  const [noteDraft, setNoteDraft] = useState<NoteDraft | null>(null)
  const [meetMounted, setMeetMounted] = useState(false)
  const [recLive, setRecLive] = useState(false)
  const [present, setPresent] = useState<number | null>(null)
  const lastPage = useRef<string | null>(null)
  const wentAt = useRef(0)
  /** 휴대폰의 '앞 · 다음 슬라이드' 단추가 보여 주는 지금 슬라이드 */
  const [pageAt, setPageAt] = useState<string | null>(null)
  const [busy, setBusy] = useState('')
  const mapSource = useCallback(() => ex.current as unknown as MinimapSource | null, [])
  const [board, setBoard] = useState<ProjectBoard | null>(null)
  const [initial, setInitial] = useState<{ elements: BoardElement[]; files: BinaryFile[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [state, setState] = useState<SaveState>('불러오는 중')
  const [peers, setPeers] = useState<BoardPeer[]>([])
  peersRef.current = peers
  const [title, setTitle] = useState('')
  const ex = useRef<ExApi | null>(null)
  const [selFrame, setSelFrame] = useState<string | null>(null)
  const selFrameRef = useRef<string | null>(null)
  // 속성 줄: 고른 요소(프레임 제외)의 id 와 그 자리 · 크기 · 글자 크기를 한 줄 글로 — 바뀔 때만 다시 그림
  const [sel, setSel] = useState<{ ids: string[]; key: string }>({ ids: [], key: '' })
  const selKey = useRef('')
  const [paintTick, setPaintTick] = useState(0)
  const version = useRef(1)
  const savedSig = useRef('')
  const fileRefs = useRef<Record<string, BoardFileRef>>({})
  const timer = useRef<number | null>(null)
  const saving = useRef(false)
  // 닫힐 때는 마지막으로 받은 그림(onChange)으로 저장 — Excalidraw 가 먼저 사라지며 빈 그림을 돌려줘 보드가 통째로 지워지던 것 (2026-12-19)
  const snap = useRef<Snap | null>(null)
  const closed = useRef(false)
  const closedTries = useRef(0)
  const again = useRef<number | null>(null) // 저장 중에 또 바뀌었거나 저장이 실패하면 다음 저장까지 기다릴 ms
  const fails = useRef(0)
  const partSig = useRef('') // 사진을 못 올려 나머지만 저장했을 때의 그림 표시 (같은 것을 되풀이해 저장하지 않게)
  const saveRef = useRef<(s?: Snap) => Promise<void>>(async () => {})
  const live = useRef<BoardLive | null>(null)
  const room = useRef<CursorRoom | null>(null)
  const [cursors, setCursors] = useState<CursorPeer[]>([])

  // 넓게 펼치기: 왼쪽 메뉴는 그대로 두고 그 오른쪽을 모두 씀 · '메뉴 숨기기'를 누르면 창 전체 (Esc 는 그리기 도구가 쓰므로 단추로만 나옴)
  // (예전엔 브라우저 전체 화면이라 메뉴까지 사라졌음 — 2026-11-29 대표 '왼쪽 기본 네비게이션은 고정시키고 확장 · 숨김 버튼으로 최대 사이즈')
  const [navHidden, setNavHidden] = useState(() => { try { return localStorage.getItem('wkly-board-nav-shown') !== '1' } catch { return true } })
  // 휴대폰(폭 640px 이하): 보드를 열면 늘 화면 전체 — 위쪽 바 · 출근 칸 · 아래 메뉴 위에 덮고 한 줄 머리 + 그리기 판만 (2026-12-19 · 예전엔 그리기 판이 화면 아래로 밀려 거의 안 보였음)
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(PHONE_MQ).matches)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(PHONE_MQ)
    const on = () => setPhone(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const isFull = full || phone
  const phoneRef = useRef(phone)
  phoneRef.current = phone
  /** 페이지 하나를 맞춰 보기: 휴대폰은 화면 폭에 꼭 맞게 직접 계산(Excalidraw 의 맞춤은 배율을 10% 단위로 내려 잡아 휴대폰에서 반쪽 크기가 됨) */
  const showPage = (el: { x: number; y: number; width: number; height: number }, animate: boolean) => {
    const x = ex.current
    if (!x) return
    if (!phoneRef.current) { x.scrollToContent(el as never, { fitToContent: true, animate }); return }
    const app = x.getAppState()
    const v = fitView(el, { width: app.width, height: app.height })
    x.updateScene({ appState: { zoom: { value: v.zoom }, scrollX: v.scrollX, scrollY: v.scrollY } as never })
  }
  const [navEdge, setNavEdge] = useState(0)
  useEffect(() => {
    if (!isFull) return
    const measure = () => {
      const r = document.querySelector('.app-page aside.profile')?.getBoundingClientRect()
      setNavEdge(r && r.width > 40 && r.right < window.innerWidth * 0.5 ? Math.round(r.right) : 0)
    }
    measure()
    const raf = requestAnimationFrame(measure)   // after the menu is put back
    window.addEventListener('resize', measure)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', measure) }
  }, [isFull, navHidden])
  const toggleFull = () => setFull(f => !f)
  const toggleNav = () => setNavHidden(h => { try { localStorage.setItem('wkly-board-nav-shown', h ? '1' : '0') } catch { /* 저장 못 해도 동작 */ } return !h })
  const maxed = isFull && (navHidden || phone)
  // 메뉴를 숨기면 위쪽 바 · 왼쪽 메뉴를 아예 치움(겹쳐 덮지 않음 — 위쪽 바가 더 위 층이라 눌림을 가로챔)
  useEffect(() => {
    if (!maxed) return
    document.documentElement.setAttribute('data-board-max', '1')
    return () => document.documentElement.removeAttribute('data-board-max')
  }, [maxed])
  // 펼친 동안 위쪽 바는 늘 치움 → 왼쪽 메뉴를 열면 화면 맨 위부터 붙음 (2026-11-29 대표 '상부 끝에 붙이고 버튼을 누를 때만')
  useEffect(() => {
    if (!isFull) return
    document.documentElement.setAttribute('data-board-full', '1')
    return () => document.documentElement.removeAttribute('data-board-full')
  }, [isFull])

  /** 보관함 사진 → Excalidraw 파일 (이미 화면에 있는 것은 건너뜀) */
  const loadFiles = useCallback(async (refs: Record<string, BoardFileRef>, have: Set<string>) => {
    const want = Object.values(refs).filter(f => !have.has(f.id))
    // 6장씩 나란히 (예전엔 한 장씩 차례로 — 사진 60장 보드가 한참 걸림) · 못 받은 사진은 빈 칸으로
    const got = await pool(want, 6, async f => ({ id: f.id, mimeType: f.mimeType, created: f.created, dataURL: await blobToDataURL(guest ? await api.downloadBoardFile(f.path) : await cachedBlob(f.path, () => api.downloadBoardFile(f.path))) }))
    const out = got.filter((f): f is BinaryFile => !!f)
    return out
  }, [api, guest])

  // 처음 불러오기
  useEffect(() => {
    let alive = true
    setError(null); setState('불러오는 중'); setInitial(null)
    if (!id) { setError('보드 주소가 올바르지 않습니다.'); return }
    void (async () => {
      try {
        const got = await api.getBoard(id)
        if (!alive) return
        if (!got) { setError('보드를 찾을 수 없습니다. 지워졌거나 권한이 없습니다.'); return }
        version.current = got.board.version
        fileRefs.current = { ...got.scene.files }
        savedSig.current = sceneSignature(got.scene.elements)
        setBoard(got.board); setTitle(got.board.title)
        linksRef.current = readLinks(got.board.figma_links); setLinks(linksRef.current); fitted.current = false
        // 그림(요소)을 먼저 띄우고 사진은 뒤에서 받아 채움 (사진을 다 받을 때까지 빈 화면이던 것 고침)
        // 빈 보드에는 인쇄 · 발표용 첫 페이지(16:9)를 기본으로 놓음 (2026-11-28 · 저장은 무언가 그린 뒤 함께)
        const first = !readOnly && !got.scene.elements.some(e => !e.isDeleted)
          ? whiteSlides(frameEls([{ type: 'frame', ...nextPagePlace([], 'slide'), children: [] }]) as never as FEl[], newRect as never) as never as BoardElement[]
          : []
        if (first.length) savedSig.current = sceneSignature([...got.scene.elements, ...first])
        setInitial({ elements: [...got.scene.elements, ...first], files: [] })
        setState(readOnly ? '읽기 전용' : '저장됨')
        void loadFiles(got.scene.files, new Set()).then(async files => {
          if (!alive || !files.length) return
          for (let i = 0; i < 100 && alive && !ex.current; i++) await new Promise(r => setTimeout(r, 50))
          if (alive) ex.current?.addFiles(files as never)
        })
      } catch (e) { if (alive) setError(e instanceof Error ? e.message : '보드를 불러오지 못했습니다.') }
    })()
    return () => { alive = false }
  }, [api, id, loadFiles, readOnly])

  // 실시간 커서 열쇠: 외부인의 접속을 끊으면 서버가 새로 만들므로, 보드를 다시 읽을 때 따라감 (2026-12-31)
  const [liveKey, setLiveKey] = useState<string | null | undefined>(null)
  useEffect(() => setLiveKey(board?.live_key), [board?.live_key])
  const followKey = useCallback((k: string | null | undefined) => { if (k) setLiveKey(k) }, [])

  /** 서버 그림을 지금 화면과 합침 */
  const mergeRemote = useCallback(async (remote: BoardScene, remoteVersion: number) => {
    const x = ex.current
    if (!x) return
    const newFiles = await loadFiles(remote.files, new Set(Object.keys(x.getFiles())))
    if (newFiles.length) x.addFiles(newFiles as never)
    // 지금 그림은 사진을 다 받은 뒤에 읽음 — 받는 동안 그린 것이 합친 그림에 덮여 사라지던 것 (2026-12-19)
    const local = x.getSceneElementsIncludingDeleted() as unknown as BoardElement[]
    const merged = mergeElements(local, remote.elements)
    fileRefs.current = { ...remote.files, ...fileRefs.current }
    x.updateScene({ elements: merged as never, captureUpdate: UNDO.skip })
    version.current = remoteVersion
    // 합친 결과가 서버와 같으면 저장할 것 없음
    if (sceneSignature(merged) === sceneSignature(remote.elements)) savedSig.current = sceneSignature(merged)
  }, [loadFiles])

  /** 저장: 새 사진 먼저 올리고 · 버전이 맞으면 저장 · 어긋나면 합쳐서 다시 (3번까지) */
  const save = useCallback(async (s?: Snap) => {
    const x = ex.current
    if ((!x && !s) || !board || readOnly) return
    // 저장 중이면 끝난 뒤 한 번 더 (예전엔 그냥 지나가 그사이 고친 것이 저장되지 않은 채 남았음)
    if (saving.current) { if (again.current == null) again.current = 800; return }
    saving.current = true
    if (!s) setState('저장 중')
    try {
      for (let tryNo = 0; tryNo < 3; tryNo++) {
        const elements = (s ? s.elements : x!.getSceneElementsIncludingDeleted()) as unknown as BoardElement[]
        // 그림을 읽은 때의 버전으로 저장 — 사진을 올리는 동안 다른 사람 그림을 합쳐 버전이 바뀌면 덮어쓰지 않고 다시 합치게
        const ver = version.current
        // 빈 그림은 저장하지 않음 — 닫히는 편집기는 빈 그림을 돌려줄 수 있음 (지운 요소도 '지움 표시'로 남으므로 정상 그림은 비지 않음)
        if (!elements.length) { if (!s) setState('저장됨'); return }
        const sig = sceneSignature(elements)
        if (sig === savedSig.current) { if (!s) setState('저장됨'); fails.current = 0; return }
        // 새로 붙인 사진 올리기
        const files = (s ? s.files : x!.getFiles()) as unknown as Record<string, BinaryFile>
        const fresh = [...usedFiles(elements)].filter(f => !fileRefs.current[f] && files[f])
        const up = noImages ? fresh.map(() => null) : await pool(fresh, 4, async fid => {
          const f = files[fid]
          const path = boardFilePath(board.id, fid, f.mimeType)
          const blob = await (await fetch(f.dataURL)).blob()
          await api.uploadBoardFile(path, blob)
          fileRefs.current[fid] = { id: fid, mimeType: f.mimeType, path, created: f.created }
          return true
        })
        // 못 올린 사진이 있어도 나머지는 저장 — 예전엔 사진 하나 때문에 그 뒤에 고친 것이 모두 저장되지 않았음 (2026-12-31)
        const missing = new Set(fresh.filter((_, i) => !up[i]))
        const heldBack = (e: BoardElement) => !e.isDeleted && [...usedFiles([e])].some(f => missing.has(f))
        if (noImages && missing.size) {
          // 사진을 넣을 수 없는 사람: 붙여 넣은 사진만 빼고 이어서 저장
          toast(NO_IMAGES)
          if (s) s = { elements: elements.filter(e => !heldBack(e)), files: {} }
          else x!.updateScene({ elements: elements.map(e => (heldBack(e) ? { ...e, isDeleted: true, version: e.version + 1 } : e)) as never, captureUpdate: UNDO.skip })
          continue
        }
        const part = missing.size ? elements.filter(e => !heldBack(e)) : elements
        if (missing.size && (!part.length || sceneSignature(part) === partSig.current)) throw new Error(PHOTO_LATER)
        const r = await api.saveBoard(board.id, sceneWithGone(part, fileRefs.current, goneKeeper(guest ? null : linksRef.current) as never), ver)
        if (r.ok) {
          version.current = r.version
          wrote.current = true
          live.current?.saved(r.version)
          room.current?.saved(r.version)
          if (missing.size) { partSig.current = sceneSignature(part); throw new Error(PHOTO_LATER) }
          savedSig.current = sig
          fails.current = 0
          if (s) return
          const now = sceneSignature(x!.getSceneElementsIncludingDeleted() as unknown as BoardElement[])
          if (now === sig) setState('저장됨')
          else { setState('고치는 중'); if (again.current == null) again.current = 800 }
          return
        }
        if (s) {
          // 화면이 닫힌 뒤: 편집기 없이 서버 그림과 합쳐 다시 저장
          s = { elements: mergeElements(elements, r.scene.elements), files: s.files }
          fileRefs.current = { ...r.scene.files, ...fileRefs.current }
          version.current = r.version
          continue
        }
        toast(`${r.updated_by_name}님이 먼저 저장해 두 사람의 그림을 합쳤습니다.`)
        await mergeRemote(r.scene, r.version)
      }
      throw new Error('저장하지 못했습니다. 잠시 뒤 다시 저장합니다.')
    } catch (e) {
      // 실패하면 잠시 뒤 다시 (15초 → 30초 → … 2분) — 예전엔 다시 하지 않아 닫을 때 고친 것이 사라졌음
      fails.current++
      if (!s) setState(e instanceof Error && e.message === PHOTO_LATER ? '사진 빼고 저장됨' : '저장 실패')
      again.current = Math.min(120_000, 15_000 * 2 ** (fails.current - 1))
      if (fails.current === 1) toast(e instanceof Error ? e.message : '저장하지 못했습니다.')
    } finally {
      saving.current = false
      const wait = again.current
      again.current = null
      if (wait != null) {
        if (closed.current) { if (snap.current && closedTries.current++ < 2) void saveRef.current(snap.current) }
        else if (!timer.current) timer.current = window.setTimeout(() => { timer.current = null; void saveRef.current() }, wait)
      } else if (closed.current) void drawLeftRef.current()
    }
  }, [api, board, mergeRemote, toast, readOnly, noImages])
  saveRef.current = save

  // 나갈 때 미리보기: 마지막 저장이 끝난 뒤, 이번에 고친 것이 있으면 마지막으로 받은 그림으로 한 번 (편집기는 이미 비어 있음) — 그리고 바로 나가면 목록 카드가 빈 그림으로 남던 것 (2027-01-01)
  const wrote = useRef(false)
  const drawLeftRef = useRef(async () => {})
  drawLeftRef.current = async () => {
    const s = snap.current
    if (!wrote.current || !s || !board || guest || readOnly || !api.putBoardPreview) return
    wrote.current = false
    const els = (s.elements as unknown as BoardElement[]).filter(e => !e.isDeleted)
    if (!els.length) return
    try {
      await new Promise(r => setTimeout(r, 400)) // 다음 화면이 먼저 뜨게
      const at = version.current
      const blob = await exportToBlob({ elements: els, appState: { exportBackground: true, viewBackgroundColor: '#ffffff' }, files: s.files, mimeType: 'image/jpeg', quality: 0.8, exportPadding: 24, maxWidthOrHeight: 1600 } as never)
      await api.putBoardPreview(board.id, blob, at, null)
      onPicture?.()
    } catch { /* 다음에 열 때 다시 그림 */ }
  }

  const schedule = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { timer.current = null; void saveRef.current() }, saveDelay(ex.current?.getSceneElementsIncludingDeleted().length ?? 0))
  }, [save])

  // 같은 보드를 연 사람 · 다른 사람이 저장하면 합침
  useEffect(() => {
    if (!board) return
    const l = api.watchBoard(board.id, { id: me.id, name: me.name }, {
      peers: setPeers,
      saved: p => {
        if (p.id === me.id || p.version <= version.current) return
        void (async () => {
          const got = await api.getBoard(board.id).catch(() => null)
          followKey(got?.board.live_key)
          if (got && got.board.version > version.current) await mergeRemote(got.scene, got.board.version)
        })()
      },
    })
    live.current = l
    return () => { l.close(); live.current = null }
  }, [api, board, me.id, me.name, mergeRemote])

  // 방송을 못 받아도(연결 끊김 · AI 연결이 고침) 바로 보이게: 화면이 보일 때 4초마다 서버 버전만 확인
  // AI 연결(view_board)이 그림을 달라고 하면 지금 화면을 JPEG 로 그려 올림 · 보드를 열 때 그림이 낡았으면 한 번
  const previewFor = useRef('')
  const previewOpen = useRef(false)
  // 고친 뒤 20초쯤 조용하면 미리보기를 새로 그림 — 목록 카드가 예전 그림으로 남지 않게 (그리는 중에는 그리지 않음 · 2027-01-01)
  const previewQuiet = useRef({ version: -1, at: 0 })
  const previewWaits = useRef(0)
  const drawPreview = useCallback(async (boardId: string, page: string | null) => {
    const x = ex.current
    if (!x || !api.putBoardPreview) return
    const els = x.getSceneElements()
    if (!els.length) return
    const frame = page ? els.find(e => e.id === page && e.type === 'frame') : undefined
    const at = version.current // 그리는 동안 저장되면 버전이 앞서 가므로 먼저 적어 둠
    if (!frame) wrote.current = false
    const blob = await exportToBlob({ elements: els, appState: { ...x.getAppState(), exportBackground: true, viewBackgroundColor: '#ffffff' }, files: x.getFiles(), mimeType: 'image/jpeg', quality: 0.8, exportPadding: frame ? 0 : 24, maxWidthOrHeight: 1600, ...(frame ? { exportingFrame: frame } : {}) } as never)
    await api.putBoardPreview(boardId, blob, at, frame ? frame.id : null)
  }, [api])

  useEffect(() => {
    if (!board || !api.boardVersion) return
    let busy = false
    const t = window.setInterval(() => {
      if (busy || document.hidden || saving.current) return
      busy = true
      void (async () => {
        try {
          const p = api.boardPulse ? await api.boardPulse(board.id) : null
          const v = p ? p.version : await api.boardVersion!(board.id)
          if (v !== null && v > version.current) {
            const got = await api.getBoard(board.id).catch(() => null)
          followKey(got?.board.live_key)
            if (got && got.board.version > version.current) await mergeRemote(got.scene, got.board.version)
          }
          if (p && api.putBoardPreview && !readOnly && !guest) {
            const at = p.want?.at ?? ''
            const asked = !!at && at !== previewFor.current && Date.now() - +new Date(at) < 300_000 && (!p.previewAt || +new Date(p.previewAt) < +new Date(at))
            if (previewQuiet.current.version !== p.version) previewQuiet.current = { version: p.version, at: Date.now() }
            const stale = previewDue(p, previewOpen.current, previewQuiet.current.at, Date.now())
            // 사진을 아직 받는 중이면 기다렸다가(30초쯤까지) 그림 — 사진 자리가 빈 그림이 남지 않게
            const x = ex.current
            const noPhotos = !asked && !!x && previewWaits.current < 8 && [...usedFiles(x.getSceneElements() as unknown as BoardElement[])].some(f => fileRefs.current[f] && !x.getFiles()[f])
            if (stale && noPhotos) previewWaits.current++
            else if (asked || stale) {
              previewFor.current = at
              previewOpen.current = true
              // 그리지 못해도 같은 판을 되풀이하지 않음 · AI 가 한 페이지만 달라고 한 그림은 조용해지면 전체로 다시 그림
              previewQuiet.current.at = asked && p.want!.page ? Date.now() : 0
              await drawPreview(board.id, asked ? p.want!.page : null)
            }
          }
        } catch { /* next round */ } finally { busy = false }
      })()
    }, 4_000)
    return () => window.clearInterval(t)
  }, [api, board, mergeRemote, drawPreview, readOnly, guest])

  // 실시간 커서: 같은 보드를 연 팀원 · 외부인의 마우스 위치 (방송만 · 저장 없음) + 상대가 저장하면 바로 합침
  useEffect(() => {
    if (!board || !liveKey || !api.watchCursors) return
    let asked = 0
    const r = api.watchCursors(liveKey, { id: me.id, name: me.name }, {
      cursors: setCursors,
      saved: p => {
        // 남이 보낸 숫자는 믿지 않고 서버에서 다시 읽음 (2초에 한 번까지)
        if (p.version <= version.current || Date.now() - asked < 2_000) return
        asked = Date.now()
        void (async () => {
          const got = await api.getBoard(board.id).catch(() => null)
          followKey(got?.board.live_key)
          if (got && got.board.version > version.current) await mergeRemote(got.scene, got.board.version)
        })()
      },
    })
    room.current = r
    return () => { r.close(); room.current = null; setCursors([]) }
  }, [api, board, liveKey, me.id, me.name, mergeRemote])
  useEffect(() => {
    ex.current?.updateScene({ collaborators: collaboratorsOf(cursors) as never })
  }, [cursors, initial])

  // 사진을 넣을 수 없는 사람: 붙여 넣는 순간 막음 (편집기는 문서 전체에서 붙여 넣기를 들으므로 그보다 먼저)
  useEffect(() => {
    if (!noImages || readOnly) return
    const stop = (e: ClipboardEvent) => {
      if ((e.target as Element | null)?.closest?.('input, textarea, [contenteditable]')) return // 옆 대화 칸에 붙이는 것은 그대로
      if (![...(e.clipboardData?.files ?? [])].some(f => f.type.startsWith('image/'))) return
      e.preventDefault(); e.stopImmediatePropagation(); toast(NO_IMAGES)
    }
    window.addEventListener('paste', stop, true)
    return () => window.removeEventListener('paste', stop, true)
  }, [noImages, readOnly, toast])

  // 닫기 전 저장 안 한 것 경고 (저장이 실패해 남은 것 포함)
  useEffect(() => {
    const unsaved = () => !!snap.current?.elements.length && sceneSignature(snap.current.elements as BoardElement[]) !== savedSig.current
    const warn = (e: BeforeUnloadEvent) => { if (timer.current || saving.current || unsaved()) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])
  // 화면을 떠날 때 마지막 저장 — 편집기에 묻지 않고 마지막으로 받은 그림으로 (이때 편집기는 이미 비어 있을 수 있음)
  useEffect(() => {
    closed.current = false
    return () => {
      closed.current = true
      if (timer.current) { window.clearTimeout(timer.current); timer.current = null }
      if (snap.current) void saveRef.current(snap.current)
    }
  }, [])

  const noticeRef = useRef<(els: unknown, app: Hand | undefined) => void>(() => {})
  const lastEls = useRef<readonly unknown[] | null>(null)
  const lastSum = useRef(-1)
  /** 자동 정렬 상자: 손을 뗀 뒤에만 다시 줄 세움 (끄는 동안 · 글 쓰는 동안은 그대로) */
  const flow = useRef<{ due: boolean; moved: Set<string>; els: readonly unknown[] | null }>({ due: false, moved: new Set(), els: null })
  /** 슬라이드만 골라 끌 때 다른 슬라이드에 맞춰 붙임 (lib/slideSnap.ts · 2027-01-02). Ctrl · ⌘ 을 누르고 있으면 붙지 않음 */
  const slideSnap = useRef<{ on: boolean; key: string; lines: unknown[]; was: boolean | null }>({ on: false, key: '', lines: [], was: null })
  const modKey = useRef(false)
  useEffect(() => {
    const see = (e: KeyboardEvent | PointerEvent) => {
      const on = e.ctrlKey || e.metaKey
      if (on === modKey.current) return
      modKey.current = on
      // 편집기는 Ctrl 을 누르면 '개체에 맞추기'를 켬(다른 슬라이드 안의 글 · 도형에 붙음) → 슬라이드를 끄는 동안에는 그것도 끔
      if (slideSnap.current.on) ex.current?.updateScene({ appState: { objectsSnapModeEnabled: on, snapLines: [] } as never })
    }
    const o = { capture: true } as const
    for (const t of ['keydown', 'keyup', 'pointermove', 'pointerdown'] as const) window.addEventListener(t, see as EventListener, o)
    return () => { for (const t of ['keydown', 'keyup', 'pointermove', 'pointerdown'] as const) window.removeEventListener(t, see as EventListener, o) }
  }, [])
  const snapStep = useCallback((elements: readonly unknown[], ids: readonly string[], app?: Hand) => {
    const s = slideSnap.current, x = ex.current
    if (!x) return
    const drag = app?.selectedElementsAreBeingDragged && !app.gridModeEnabled ? slideDrag(elements as never as PageBox[], ids) : null
    if (!drag) {
      if (!s.on) return
      // 손을 뗌: 맞춤선을 지우고, 끄는 동안 바꿔 둔 편집기 설정을 되돌림
      const back: Record<string, unknown> = {}
      if (s.lines.length && app?.snapLines?.length) back.snapLines = []
      if (s.was !== null && !!app?.objectsSnapModeEnabled !== s.was) back.objectsSnapModeEnabled = s.was
      slideSnap.current = { on: false, key: '', lines: [], was: null }
      if (Object.keys(back).length) x.updateScene({ appState: back as never })
      return
    }
    const free = modKey.current
    if (!s.on) { s.on = true; s.was = !!app?.objectsSnapModeEnabled }
    // 편집기의 '개체에 맞추기'는 (설정 ≠ Ctrl 눌림)일 때 켜짐 → 둘을 같게 두어 슬라이드를 끄는 동안에는 늘 꺼 둠
    if (!!app?.objectsSnapModeEnabled !== free) x.updateScene({ appState: { objectsSnapModeEnabled: free } as never })
    const keyOf = () => drag.moving.map(m => `${m.id}:${m.x},${m.y}`).join('|')
    // 우리가 맞춰 둔 자리 그대로면(마우스가 안 움직임) 다시 셈하지 않음 — 편집기가 지운 맞춤선만 다시 그림
    if (keyOf() === s.key) { if (s.lines.length && !app?.snapLines?.length) x.updateScene({ appState: { snapLines: s.lines } as never }); return }
    const r = free ? { dx: 0, dy: 0, guides: [] } : snapSlides(drag.moving, drag.others, snapReach(app?.zoom?.value ?? 1))
    if (r.dx || r.dy) {
      const all = elements as never as WEl[]
      const move = carried(all, new Set(drag.moving.map(m => m.id))), byId = new Map(all.map(e => [e.id, e]))
      const wires = wirePatches(all, new Set(move.map(e => e.id)), r.dx, r.dy)
      // 편집기가 끌 때 하는 것과 같은 방식(그 자리에서 고침)이라 되돌리기는 끌기 한 번으로 묶임 · 마지막 것만 다시 그리라고 알림
      move.forEach((e, i) => mutateElement(e as never, { x: e.x + r.dx, y: e.y + r.dy } as never, !wires.length && i === move.length - 1))
      wires.forEach(({ id, ...p }, i) => mutateElement(byId.get(id) as never, p as never, i === wires.length - 1))
      if (!localStorage.getItem(SNAP_TIP)) { localStorage.setItem(SNAP_TIP, '1'); toast('다른 슬라이드에 맞춰 붙습니다. Ctrl(맥은 ⌘)을 누른 채 끌면 붙지 않습니다.') }
    }
    s.key = keyOf()
    s.lines = snapLinesOf(r.guides)
    if (s.lines.length || app?.snapLines?.length) x.updateScene({ appState: { snapLines: s.lines } as never })
  }, [toast])
  const onChange = useCallback((elements: readonly unknown[], app?: Hand, files?: Record<string, BinaryFile>) => {
    // 고른 것이 프레임 하나면 색 고르기 칸을 보여 줌 (2026-11-29 대표 '슬라이드 내부 와 스트로크 색상을 바꿀수있게')
    const ids = Object.keys(app?.selectedElementIds ?? {}).filter(k => app?.selectedElementIds?.[k])
    const fid = frameOfSelection(elements as FEl[], ids)
    // 누르고 있는 동안에는 그 줄을 넣고 빼지 않음 — 줄이 생기며 판이 밀려 끌던 슬라이드가 손에서 어긋났음 (손을 떼면 바뀜)
    if (fid !== selFrameRef.current && app?.cursorButton !== 'down') { selFrameRef.current = fid; setSelFrame(fid) }
    const picked = ids.length ? editable(elements as PEl[], ids) : []
    const pb = boxOf(picked)
    const key = pb ? `${picked.map(e => e.id).join()}|${Math.round(pb.x)},${Math.round(pb.y)},${Math.round(pb.width)},${Math.round(pb.height)}|${fontSizeOf(elements as PEl[], ids) ?? ''}` : ''
    if (key !== selKey.current) { selKey.current = key; setSel({ ids: picked.map(e => e.id), key }) }
    if (state === '불러오는 중' || readOnly) return
    noticeRef.current(elements, app)
    snapStep(elements, ids, app)
    const f = flow.current
    if (elements !== f.els) { f.els = elements; f.due = true }
    if (app?.selectedElementsAreBeingDragged) for (const k of ids) f.moved.add(k)
    if (f.due && !readOnly && !app?.selectedElementsAreBeingDragged && !app?.isResizing && !app?.isRotating && !app?.editingTextElement && !app?.newElement && !app?.resizingElement) {
      const next = reflow(elements as PEl[], f.moved)
      // 끌어서 넣고 뺀 것은 되돌리기 한 칸으로 (안 그러면 되돌려도 상자에 묶인 채 다시 끌려 들어감)
      const step = f.moved.size ? UNDO.step : UNDO.skip
      f.due = false; f.moved = new Set()
      if (next !== elements) { f.els = null; ex.current?.updateScene({ elements: withDead(next as never, ex.current.getSceneElementsIncludingDeleted() as never) as never, captureUpdate: step }); return }
    }
    // Excalidraw 는 마우스 이동 · 확대 · 고르기에도 부름 → 요소 배열이 그대로면 바로 지나가고, 버전 합이 같아도 지나감(요소 8천 개에서 글자 해시를 매번 돌리지 않게)
    if (elements === lastEls.current) return
    lastEls.current = elements
    snap.current = { elements: elements as readonly BoardElement[], files: files ?? ((ex.current?.getFiles() ?? {}) as unknown as Record<string, BinaryFile>) }
    let sum = elements.length
    for (const e of elements as BoardElement[]) sum += e.version
    if (sum === lastSum.current) return
    lastSum.current = sum
    // 레이어 목록이 열려 있으면 조금 뒤 한 번 다시 그림 (끄는 동안 매번 그리지 않게)
    if (layersOn.current && !layerTimer.current) layerTimer.current = window.setTimeout(() => { layerTimer.current = 0; setLayerTick(n => n + 1) }, 250)
    // 프레임 바탕(채움 · 선 색)은 프레임 크기 · 자리를 따라감 — 어긋났을 때만 한 번 고쳐 넣음(고친 뒤 다시 불려도 바뀔 게 없어 멈춤)
    // 슬라이드는 기본으로 흰 바탕 (바탕이 한 번도 없던 페이지에만)
    const synced = syncFrameBgs(whiteSlides(elements as FEl[], newRect as never))
    if (synced !== elements) { ex.current?.updateScene({ elements: synced as never, captureUpdate: UNDO.skip }); return }
    if (sceneSignature(elements as BoardElement[]) === savedSig.current) return
    setState(s => (s === '저장 중' ? s : '고치는 중'))
    schedule()
  }, [schedule, state, readOnly, snapStep])

  const copyLink = async () => {
    if (!board) return
    toast(await copyText(boardLink(board.id, window.location.origin)) ? '보드 주소를 복사했습니다.' : '복사하지 못했습니다. 주소 창의 주소를 직접 복사해 주세요.')
  }

  const rename = async () => {
    const t = boardTitle(title)
    if (!board || t === board.title) { setTitle(board?.title ?? t); return }
    try { await api.renameBoard(board.id, t); setBoard({ ...board, title: t }); setTitle(t) } catch (e) { toast(e instanceof Error ? e.message : '이름을 바꾸지 못했습니다.'); setTitle(board.title) }
  }

  const [pngScale, setPngScale] = useState(2)
  const downloadPng = async () => {
    const x = ex.current
    if (!x) return
    // 고른 것이 있으면 그것만 (프레임을 고르면 그 안까지 · 바탕은 비움)
    const all = x.getSceneElements(), chosen = x.getAppState().selectedElementIds as Record<string, boolean>, want = new Set(Object.keys(chosen).filter(k => chosen[k]))
    const some = all.filter(e => want.has(e.id) || (e.type === 'text' && e.containerId && want.has(e.containerId)) || (e.frameId && want.has(e.frameId)))
    const els = some.length ? some : all
    if (!els.length) { toast('보드가 비어 있습니다.'); return }
    const blob = await exportToBlob({ elements: els, appState: { ...x.getAppState(), exportBackground: !some.length, viewBackgroundColor: '#ffffff' }, getDimensions: atScale(pngScale), files: x.getFiles(), mimeType: 'image/png', exportPadding: some.length ? 0 : 24 })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${boardTitle(title)}.png`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  /** 피그마로 내보내기 (2026-11-27 대표 '우리 화이트보드 컨텐츠를 피그마로 전부 내보내기'):
   *  피그마 공개 API 는 파일에 쓰기를 열어 두지 않아, 보드를 SVG 로 만들어 줌 — 복사해 피그마에 붙여 넣으면 글 · 도형 · 선이 고칠 수 있는 층으로 들어감.
   *  고른 요소가 있으면 그것만, 없으면 보드 전체 */
  const boardSvg = async () => {
    const x = ex.current
    if (!x) return null
    const all = x.getSceneElements()
    const picked = x.getAppState().selectedElementIds ?? {}
    const sel = all.filter(e => picked[e.id])
    const els = sel.length ? sel : all
    if (!els.length) { toast('보드가 비어 있습니다.'); return null }
    const svg = await exportToSvg({ elements: els, appState: { ...x.getAppState(), exportBackground: true, viewBackgroundColor: '#ffffff', exportEmbedScene: false }, files: x.getFiles(), exportPadding: 24, skipInliningFonts: true } as never)
    // 모서리가 둥근 자른 사진: Excalidraw 가 자른 만큼 안 옮겨 사진이 잘려 나감 → 가림 자리를 맞춤
    ;(svg as SVGSVGElement).querySelectorAll('clipPath[id^="image-clipPath-"]').forEach(c => {
      const m = svg.querySelector(`#${CSS.escape(`mask-image-crop-${c.id.slice(15)}`)} rect`), box = c.querySelector('rect')
      if (m && box) for (const k of ['x', 'y']) box.setAttribute(k, m.getAttribute(k) ?? '0')
    })
    return { text: svgFontsForFigma(new XMLSerializer().serializeToString(svg)), count: els.length, part: sel.length > 0 }
  }
  const copyForFigma = async () => {
    try {
      const r = await boardSvg()
      if (!r) return
      await navigator.clipboard.writeText(r.text)
      toast(`${r.part ? '고른 ' : ''}요소 ${r.count}개를 복사했습니다. 피그마 파일을 열고 붙여 넣기(⌘V · Ctrl+V) 하면 고칠 수 있는 층으로 들어갑니다.`)
      setToFigma(false)
    } catch (e) { toast(e instanceof Error ? `복사하지 못했습니다: ${e.message}` : '복사하지 못했습니다. ‘SVG 파일로 받기’를 써 주세요.') }
  }
  const downloadSvg = async () => {
    const r = await boardSvg()
    if (!r) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([r.text], { type: 'image/svg+xml' }))
    a.download = `${boardTitle(title)}.svg`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    toast('SVG 파일을 받았습니다. 피그마 캔버스에 끌어다 놓으면 고칠 수 있는 층으로 들어갑니다.')
    setToFigma(false)
  }

  /** PDF: 페이지(프레임 · 슬라이드)가 있으면 페이지마다 한 쪽, 없으면 보드 전체 한 쪽 */
  const buildPdf = async (): Promise<{ pdf: Uint8Array; frames: number } | null> => {
    const x = ex.current
    if (!x) return null
    const els = x.getSceneElements()
    if (!els.length) { toast('보드가 비어 있습니다.'); return null }
    // 페이지만 한 쪽씩 — 섹션(색 구역)은 PPT 와 같이 쪽으로 세지 않음
    const frames = pageList(els as never as PageBox[]) as never as typeof els
    const pages: { jpeg: Uint8Array; width: number; height: number }[] = []
    const one = async (frame?: (typeof els)[number]) => {
      const blob = await exportToBlob({ elements: els, appState: { ...x.getAppState(), exportBackground: true, viewBackgroundColor: '#ffffff' }, getDimensions: atScale(2), files: x.getFiles(), mimeType: 'image/jpeg', quality: 0.92, exportPadding: frame ? 0 : 24, ...(frame ? { exportingFrame: frame } : {}) } as never)
      const bmp = await createImageBitmap(blob)
      pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: bmp.width, height: bmp.height })
      bmp.close()
    }
    if (frames.length) for (const f of frames) await one(f)
    else await one()
    return { pdf: imagesToPdf(pages, boardTitle(title)), frames: frames.length }
  }
  const downloadPdf = async () => {
    try {
      const r = await buildPdf()
      if (!r) return
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([r.pdf], { type: 'application/pdf' }))
      a.download = `${boardTitle(title)}.pdf`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      toast(r.frames ? `프레임 ${r.frames}개를 ${r.frames}쪽 PDF 로 내려받았습니다.` : 'PDF 로 내려받았습니다. 프레임을 그리면 프레임마다 한 쪽이 됩니다.')
    } catch (e) { toast(e instanceof Error ? e.message : 'PDF 를 만들지 못했습니다.') }
  }
  /** 드라이브에 저장: 같은 PDF 를 이 프로젝트의 드라이브(수신방 · 프로젝트 폴더 바로가기)에 새 파일로 올림 — 기존 파일은 안 건드림 */
  const saveDrive = async () => {
    if (!saveToDrive || !board?.project_id || busy) return
    setBusy('드라이브에 저장 중')
    try {
      const r = await buildPdf()
      if (!r) return
      const file = new File([r.pdf], driveFileName(boardTitle(title), new Date()), { type: 'application/pdf' })
      await saveToDrive(file, board.project_id)
      toast(`프로젝트 드라이브에 저장했습니다 — ${file.name}`)
    } catch (e) { toast(e instanceof Error ? e.message : '드라이브에 저장하지 못했습니다.') } finally { setBusy('') }
  }

  useEffect(() => {
    if (!initial) return
    let sig = ''
    const tick = () => {
      const x = ex.current
      if (!x || document.visibilityState !== 'visible') return
      const all = x.getSceneElements()
      const rev = new Map<string, number>()
      for (const e of all) { const f = (e as { frameId?: string | null }).frameId; if (f) rev.set(f, (rev.get(f) ?? 0) + e.version) }
      const list = pageList(all as never as PageBox[]).map(p => ({ ...p, rev: (rev.get(p.id) ?? 0) + (p as { version?: number }).version! }))
      const next = list.map(p => `${p.id}:${p.name ?? ''}:${Math.round(p.x)}:${Math.round(p.y)}:${p.rev}`).join('|')
      if (next !== sig) { sig = next; setPages(list) }
    }
    tick()
    const t = window.setInterval(tick, 600)
    return () => window.clearInterval(t)
  }, [initial])

  /** 프레임 도구: 끌어서 원하는 크기의 프레임을 그림 (안에 넣은 것은 프레임과 함께 움직이고 PDF · PPT 한 장이 됨) */
  const drawFrame = () => {
    const x = ex.current
    if (!x || readOnly) return
    x.setActiveTool({ type: 'frame' } as never)
    toast('보드 위를 끌어서 프레임을 그리세요. 프레임 이름을 두 번 누르면 이름을 바꿀 수 있습니다.')
  }
  const newRect = (fields: ReturnType<typeof bgFields>) => {
    const [r] = convertToExcalidrawElements([{ type: 'rectangle', x: fields.x, y: fields.y, width: fields.width, height: fields.height }] as never) as never as FEl[]
    return { ...r, ...fields } as FEl
  }
  /** 섹션: 고른 것들을 감싸는 이름 있는 색 구역 (고른 것이 없으면 화면 가운데에 빈 구역) */
  const addSection = () => {
    const x = ex.current
    if (!x || readOnly) return
    const all = x.getSceneElementsIncludingDeleted() as never as FEl[]
    const app = x.getAppState()
    const picked = all.filter(e => (app.selectedElementIds as Record<string, boolean>)[e.id] && !e.isDeleted)
    const zoom = app.zoom.value
    const box = sectionBox(picked, { x: app.width / 2 / zoom - app.scrollX, y: app.height / 2 / zoom - app.scrollY })
    const [f] = frameEls([{ type: 'frame', ...box, name: nextSectionName(all), children: [] }]) as never as FEl[]
    const frame = { ...f, customData: { section: true } } as FEl
    const bg = newRect(bgFields(frame, { fill: nextSectionFill(all), stroke: 'transparent' }))
    x.updateScene({ elements: wrapInFrame(all, frame, bg, picked.map(e => e.id)) as never, captureUpdate: UNDO.step })
    x.scrollToContent([frame] as never, { fitToContent: true, animate: true })
  }
  /** 고른 프레임 · 슬라이드 · 섹션의 채움 · 선 색 */
  const paintFrame = (c: { fill?: string; stroke?: string }) => {
    const x = ex.current
    if (!x || readOnly || !selFrame) return
    x.updateScene({ elements: setFrameColors(x.getSceneElementsIncludingDeleted() as never as FEl[], selFrame, c, newRect) as never, captureUpdate: UNDO.step })
    setPaintTick(t => t + 1)
  }

  /** 고른 프레임 크기 바꾸기 (10px 단위) · all 이면 모든 페이지(섹션 제외)를 같은 크기로 */
  const sizeFrame = (w: number, h: number, all = false) => {
    const x = ex.current
    if (!x || readOnly || !selFrame) return
    const els = x.getSceneElementsIncludingDeleted() as never as FEl[]
    const ids = all ? els.filter(e => isFrame(e) && !isSection(e)).map(e => e.id) : [selFrame]
    const next = resizeFrames(els, ids, w, h)
    if (next !== els) x.updateScene({ elements: (all ? tidyPages(next, PAGE_ROW, PAGE_GAP) : next) as never, captureUpdate: UNDO.step })
    if (all) x.scrollToContent(undefined, { fitToContent: true, animate: true })
    setPaintTick(t => t + 1)
  }
  /** 속성 줄: 고른 요소를 숫자로 고침 (자리 · 크기 · 글자 크기 · 맞춤 · 같은 간격) */
  const editSel = (fn: (els: readonly PEl[], ids: readonly string[]) => readonly PEl[]) => {
    const x = ex.current
    if (!x || readOnly || !sel.ids.length) return
    const els = x.getSceneElementsIncludingDeleted() as never as PEl[]
    const next = fitTexts(els, fn(els, sel.ids))
    if (next !== els) x.updateScene({ elements: next as never, captureUpdate: UNDO.step })
  }
  /** 글꼴 · 글자 모양이 바뀐 글은 상자 크기를 편집기의 재기 함수로 다시 (양 끝이 잘리지 않게) */
  const fitTexts = (was: readonly PEl[], next: readonly PEl[]): readonly PEl[] => {
    if (next === was) return next
    const old = new Map(was.map(e => [e.id, e]))
    return next.map(e => { const o = old.get(e.id); return e.type === 'text' && !e.isDeleted && o && o !== e && (o.fontFamily !== e.fontFamily || (styleAt(e, 'text') && lookKey(lookOf(e)) !== lookKey(lookOf(o)))) ? measured(e, next) : e })
  }
  const measured = <T extends { id: string; containerId?: string | null }>(e: T, els: readonly { id: string }[]): T => {
    const box = e.containerId ? els.find(c => c.id === e.containerId) : undefined
    const got = (restoreElements((box ? [box, e] : [e]) as never, null, { refreshDimensions: true, repairBindings: true }) as never as (T & { text: string; width: number; height: number; x: number; y: number })[]).find(v => v.id === e.id)
    return got ? { ...e, text: got.text, width: got.width, height: got.height, x: got.x, y: got.y } : e
  }
  /** 고른 것을 자동 정렬 상자로 */
  const wrapSel = () => editSel((els, ids) => {
    const [r] = convertToExcalidrawElements([{ type: 'rectangle', x: 0, y: 0, width: 10, height: 10, strokeColor: 'transparent', backgroundColor: 'transparent', fillStyle: 'solid', roughness: 0, strokeWidth: 1 }] as never) as never as PEl[]
    const next = wrapAuto(els, ids, r, `au${r.id}`)
    if (next !== els) window.setTimeout(() => { const box = autoBoxOf(ex.current?.getSceneElements() as never as PEl[], ids); if (box) ex.current?.updateScene({ appState: { selectedElementIds: Object.fromEntries((ex.current.getSceneElements() as never as PEl[]).filter(e => (e.groupIds as string[]).includes((box.groupIds as string[])[0])).map(e => [e.id, true])), selectedGroupIds: { [(box.groupIds as string[])[0]]: true } } as never }) }, 0)
    return next
  })
  // ── 함께 쓰는 색 · 글자 모양 (회사 공통 · 팀원 화면만) ──
  const [styles, setStyles] = useState<BoardStyle[]>([])
  const listStyles = design?.styles?.list
  const loadStyles = useCallback(() => { if (listStyles) void listStyles().then(setStyles, () => undefined) }, [listStyles])
  useEffect(() => { if (initial && !readOnly) loadStyles() }, [initial, readOnly, loadStyles, designOn])
  /** 이어진 곳을 지금 값으로 */
  const applyStyle = (s: BoardStyle) => {
    const x = ex.current
    if (!x || readOnly) return
    const els = x.getSceneElementsIncludingDeleted() as never as PEl[], next = fitTexts(els, syncStyle(els, s))
    if (next !== els) x.updateScene({ elements: next as never, captureUpdate: UNDO.step })
    setPaintTick(t => t + 1)
  }

  /** 페이지를 가지런히: 지금 순서대로 한 줄 5장 · 같은 간격 */
  const tidy = () => {
    const x = ex.current
    if (!x || readOnly) return
    const els = x.getSceneElementsIncludingDeleted() as never as FEl[]
    const next = tidyPages(els, PAGE_ROW, PAGE_GAP)
    if (next === els) { toast('이미 가지런합니다.'); return }
    x.updateScene({ elements: next as never, captureUpdate: UNDO.step })
    x.scrollToContent(undefined, { fitToContent: true, animate: true })
  }

  /** 우리 단추(머리 줄 · 슬라이드 목록 · 속성 칸)를 마우스로 누른 뒤에는 초점을 그리기 판으로 돌려줌
   *  — 초점이 단추에 남으면 지우기 · 되돌리기 · 도구 단축키가 판을 한 번 더 눌러야 먹었음 (Excalidraw 는 판에 초점이 있을 때만 키를 받음)
   *  키보드로 누른 단추(탭 이동 중) · 입력 칸 · 창이 열린 때는 그대로 둠 */
  const backToCanvas = (e: React.MouseEvent) => {
    if (e.detail === 0) return
    const t = e.target as HTMLElement
    const btn = t.closest('button')
    if (!btn || t.closest('.excalidraw, input, select, textarea, [contenteditable="true"]')) return
    window.setTimeout(() => {
      const a = document.activeElement
      if (a && a !== document.body && a !== btn && !btn.contains(a)) return
      // 우리 창(슬라이드 넣기 · 피그마 · 발표)이나 화면 전체 창이 열려 있으면 그대로 — Excalidraw 는 색 고르기 칸에도 dialog 표시를 달아 두므로 이름으로 가림
      if (wrap.current?.querySelector('.slide-insert:not([hidden]), .board-figma, .slide-present') || document.querySelector('.scrim')) return
      wrap.current?.querySelector<HTMLElement>('.excalidraw-container')?.focus({ preventScroll: true })
    }, 0)
  }

  /** 페이지(슬라이드 · A4) 한 장 추가 → 그 페이지로 이동 */
  const addPage = (kind: PageKind) => {
    const x = ex.current
    if (!x || readOnly) return
    const added = frameEls([{ type: 'frame', ...nextPagePlace(x.getSceneElements() as never as PageBox[], kind), children: [] }])
    x.updateScene({ elements: [...x.getSceneElementsIncludingDeleted(), ...added] as never, captureUpdate: UNDO.step })
    const made = added.find(e => e.type === 'frame')
    if (made) showPage(made, true)
  }
  const goPage = (id: string) => {
    const x = ex.current
    const el = x?.getSceneElements().find(e => e.id === id)
    lastPage.current = id
    wentAt.current = Date.now()
    // 방금 간 페이지가 우선 — 앞서 고른 것은 다음 바뀜 때 다시 읽음 (여러 장을 이어 넣을 때 거꾸로 들어가던 것)
    selFrameRef.current = null
    setPageAt(id)
    if (x && el) showPage(el, true)
  }

  // ── 슬라이드 (PPT 처럼) ──
  /** 지금 슬라이드: 고른 슬라이드 → 마지막으로 간 슬라이드 → 화면 가운데에 가장 가까운 슬라이드 */
  const currentPage = (): string | null => {
    const x = ex.current
    if (!x) return null
    const list = pageList(x.getSceneElements() as never as PageBox[])
    if (!list.length) return null
    if (selFrameRef.current && list.some(p => p.id === selFrameRef.current)) return selFrameRef.current
    const a = x.getAppState(), z = a.zoom.value
    // 마지막으로 간 장은 화면에 보일 때만 (다른 장으로 옮겨 가 보고 있으면 그 장에) · 가는 중에는 믿음
    const last = list.find(p => p.id === lastPage.current)
    if (last && (Date.now() - wentAt.current < 1200 || (last.x < a.width / z - a.scrollX && last.x + last.width > -a.scrollX && last.y < a.height / z - a.scrollY && last.y + last.height > -a.scrollY))) return last.id
    const cx = a.width / 2 / z - a.scrollX, cy = a.height / 2 / z - a.scrollY
    return list.reduce((best, p) => (Math.hypot(p.x + p.width / 2 - cx, p.y + p.height / 2 - cy) < Math.hypot(best.x + best.width / 2 - cx, best.y + best.height / 2 - cy) ? p : best)).id
  }
  /** 평평한 내용을 그 좌표 그대로 보드에 놓음 → 놓은 요소 */
  const placeContent = async (c: FigmaContent) => {
    const x = ex.current
    if (!x) return []
    await installBoardFonts()
    const flat = c.frames.flatMap(f => f.els)
    if (!flat.length) return []
    const out = figmaToSkeleton(c, { x: Math.min(...flat.map(e => e.x)), y: Math.min(...flat.map(e => e.y)) })
    if (out.files.length) x.addFiles(out.files as never)
    const added = placeTexts(frameEls(out.skeleton, { regenerateIds: false }) as never, out.textBoxes) as never as ReturnType<typeof convertToExcalidrawElements>
    x.updateScene({ elements: [...x.getSceneElementsIncludingDeleted(), ...added] as never, captureUpdate: UNDO.step })
    return added
  }
  /** 새로 놓은 슬라이드를 '지금 슬라이드 뒤'로 옮기고 첫 장의 첫 글 상자를 골라 둠(Enter 로 바로 고침) */
  const settleNew = (beforeIds: string[], newIds: string[], afterId: string | null) => {
    const x = ex.current
    if (!x || !newIds.length) return
    if (afterId && beforeIds[beforeIds.length - 1] !== afterId) {
      let order = [...beforeIds, ...newIds]
      let prev = afterId
      for (const id of newIds) { order = moveAfter(order, id, prev); prev = id }
      const next = arrangeSlides(x.getSceneElementsIncludingDeleted() as never as SEl[], order)
      x.updateScene({ elements: next as never, captureUpdate: UNDO.step })
    }
    const els = x.getSceneElements()
    const first = els.find(e => e.id === newIds[0])
    const txt = els.find(e => e.type === 'text' && (e as { frameId?: string | null }).frameId === newIds[0])
    lastPage.current = newIds[0]
    if (txt) x.updateScene({ appState: { selectedElementIds: { [txt.id]: true } } as never })
    if (first) x.scrollToContent(first as never, { fitToContent: true, animate: true })
  }
  /** 틀 · 개요로 만든 슬라이드 넣기 */
  const insertSlides = async (specs: SlideSpec[], kind: PageKind, after: 'current' | 'end', quiet = false) => {
    const x = ex.current
    if (!x || readOnly || !specs.length) return 0
    const before = pageList(x.getSceneElements() as never as PageBox[]).map(p => p.id)
    const afterId = after === 'current' ? currentPage() : null
    const added = await placeContent(slidesToContent(specs, x.getSceneElements() as never as PageBox[], kind))
    const newIds = pageList(added as never as PageBox[]).map(p => p.id)
    settleNew(before, newIds, afterId)
    setInsertOpen(false)
    if (!quiet) toast(`슬라이드 ${newIds.length}장을 넣었습니다. 글 상자를 두 번 누르거나 Enter 를 누르면 바로 고칩니다.`)
    return newIds.length
  }
  /** 지금 슬라이드에 글 상자 하나 (골라 둠 → Enter 로 바로 입력) */
  const addTextBox = () => {
    const x = ex.current
    const pid = currentPage()
    const page = pid ? x?.getSceneElements().find(e => e.id === pid) : null
    if (!x || !page || readOnly) { toast('먼저 슬라이드를 만들어 주세요.'); return }
    const s = page.height / 1080
    const n = x.getSceneElements().filter(e => e.type === 'text' && (e as { frameId?: string | null }).frameId === pid).length
    const [t] = convertToExcalidrawElements([{ type: 'text', x: page.x + page.width * 0.08, y: page.y + page.height * (0.3 + (n % 5) * 0.1), text: '글을 입력하세요', fontSize: Math.round(36 * s), fontFamily: BOARD_FONT.regular, strokeColor: '#141414' }] as never)
    x.updateScene({ elements: [...x.getSceneElementsIncludingDeleted(), { ...t, frameId: pid }] as never, appState: { selectedElementIds: { [t.id]: true } } as never, captureUpdate: UNDO.step })
    toast('글 상자를 넣었습니다. Enter 를 누르면 바로 고칩니다.')
  }
  const reorder = (id: string, by: -1 | 1) => {
    const x = ex.current
    if (!x || readOnly) return
    const order = pageList(x.getSceneElements() as never as PageBox[]).map(p => p.id)
    x.updateScene({ elements: arrangeSlides(x.getSceneElementsIncludingDeleted() as never as SEl[], shiftOrder(order, id, by)) as never, captureUpdate: UNDO.step })
    goPage(id)
  }
  const duplicatePage = (id: string) => {
    const x = ex.current
    if (!x || readOnly) return
    const els = x.getSceneElements() as never as SEl[]
    const src = els.find(e => e.id === id)
    if (!src) return
    const before = pageList(els as never as PageBox[]).map(p => p.id)
    const [spot] = placeSlides(els as never as PageBox[], 1, 'slide')
    const copies = cloneSlide(els, id, spot.x - src.x, spot.y - src.y, () => `sl${Math.random().toString(36).slice(2, 12)}`, `${String(src.name || '슬라이드').slice(0, 40)} 복사`)
    if (!copies.length) return
    x.updateScene({ elements: [...x.getSceneElementsIncludingDeleted(), ...copies] as never, captureUpdate: UNDO.step })
    const nid = copies[copies.length - 1].id
    const order = moveAfter([...before, nid], nid, id)
    x.updateScene({ elements: arrangeSlides(x.getSceneElementsIncludingDeleted() as never as SEl[], order) as never, captureUpdate: UNDO.step })
    goPage(nid)
  }
  const deletePage = (id: string) => {
    const x = ex.current
    if (!x || readOnly) return
    const list = pageList(x.getSceneElements() as never as PageBox[])
    const i = list.findIndex(p => p.id === id)
    if (!window.confirm(`${i + 1}번 슬라이드와 그 안의 글 · 그림을 지울까요?`)) return
    x.updateScene({ elements: removeSlide(x.getSceneElementsIncludingDeleted() as never as SEl[], id) as never, captureUpdate: UNDO.step })
    const rest = list.filter(p => p.id !== id)
    if (rest.length) goPage(rest[Math.min(i, rest.length - 1)].id)
  }
  /** 슬라이드 그림 (미리보기 · 발표) */
  const slideImage = useCallback(async (id: string, width: number) => {
    const x = ex.current
    const els = x?.getSceneElements()
    const frame = els?.find(e => e.id === id)
    if (!x || !els || !frame) return null
    const blob = await exportToBlob({ elements: els, appState: { ...x.getAppState(), exportBackground: true, viewBackgroundColor: '#ffffff' }, getDimensions: atScale(Math.max(0.05, Math.min(2, width / Math.max(1, frame.width)))), files: x.getFiles(), mimeType: 'image/jpeg', quality: 0.8, exportPadding: 0, exportingFrame: frame } as never)
    return URL.createObjectURL(blob)
  }, [])
  const thumbOf = useCallback((id: string) => slideImage(id, 320), [slideImage])
  const presentList = useRef<string[]>([])
  const renderPresent = useCallback((i: number) => { const id = presentList.current[i]; return id ? slideImage(id, Math.min(3840, window.screen.width * (window.devicePixelRatio || 1))) : Promise.resolve(null) }, [slideImage])
  const closePresent = useCallback(() => setPresent(null), [])
  const startPresent = (from: number) => {
    presentList.current = pages.map(p => p.id)
    if (presentList.current.length) setPresent(Math.min(from, presentList.current.length - 1))
  }

  /** 슬라이드에 원본 문서를 이어 둠: 드라이브에 없던 파일은 먼저 드라이브에 새 파일로 두고 그 id 를 적는다 */
  const tieSource = async (file: File, frames: string[]) => {
    if (!docs || !frames.length) return
    const had = driveIdOfFile(file)
    if (!had) setBusy('원본을 드라이브에 두는 중')
    await (had ? Promise.resolve(had) : docs.keep(file, board?.project_id ?? null)).then(src => {
      const x = ex.current
      if (!x || !src) return
      const on = new Set(frames), now = Date.now()
      x.updateScene({ elements: x.getSceneElementsIncludingDeleted().map(e => on.has(e.id) ? { ...e, customData: { ...e.customData, src: { id: src, name: file.name } }, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2_000_000_000) + 1, updated: now } : e) as never, captureUpdate: UNDO.skip })
      setPaintTick(t => t + 1)
    }).catch(e => toast(`${file.name} 원본을 드라이브에 두지 못했습니다. ${e instanceof Error ? e.message : ''}`))
  }
  // 고른 것 · 보고 있는 장의 원본 → 없으면 이 보드에 마지막으로 넣은 원본
  const pageSrc = (() => {
    if (!docs || !initial) return null
    const els = (ex.current?.getSceneElements() ?? []) as unknown as { id: string; frameId?: string | null; customData?: { src?: DocSrc } }[]
    const picked = els.find(e => e.id === sel.ids[0])
    const at = selFrame || picked?.frameId || pageAt
    return at ? els.find(e => e.id === at)?.customData?.src ?? null : els.filter(e => e.customData?.src?.id).at(-1)?.customData?.src ?? null
  })()
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  const openSource = (src: DocSrc) => {
    if (docs && !docs.open(src, file => { if (here.current) void importRef.current([file]); else giveBoardFiles(id, [file]) })) toast('문서 편집기를 아직 쓸 수 없습니다.')
  }

  /** 어떤 파일이든 슬라이드로: PDF · PPT 는 기존 길 · 사진은 한 장씩 · 문서 · 표 · 글은 글 장으로 · 그 밖은 파일 정보 한 장 */
  const importFiles = async (list: File[]) => {
    if (noImages) { toast(NO_IMAGES); return }
    const x = ex.current
    if (!x || readOnly || busy || !list.length) return
    const files = list.slice(0, 20)
    let made = 0
    const notes: string[] = []
    try {
      const images: File[] = []
      const flushImages = async () => {
        if (!images.length) return
        const got: { img: NonNullable<Awaited<ReturnType<typeof readSlideImage>>>; name: string }[] = []
        for (const f of images.splice(0)) {
          setBusy(`사진 읽는 중 ${got.length + 1}`)
          const img = await readSlideImage(f)
          if (img) got.push({ img, name: f.name })
          else { notes.push(`${f.name}(이 브라우저가 못 여는 사진)`); made += await insertSlides([{ layout: 'title', fields: { title: f.name, subtitle: `사진 · ${sizeLabel(f.size)} — 이 브라우저에서 열 수 없는 형식입니다` } }], 'slide', 'end', true) }
        }
        if (!got.length) return
        const before = pageList(x.getSceneElements() as never as PageBox[]).map(p => p.id)
        const spots = placeSlides(x.getSceneElements() as never as PageBox[], got.length, 'slide')
        const stamp = Date.now().toString(36)
        const frames = got.map((g, i) => imageSlide(g.img, g.name, spots[i], `im-${stamp}-${i}`))
        const added = await placeContent({ frames: frames.map(({ image: _i, ...f }) => f), images: Object.fromEntries(frames.map(f => f.image)), skipped: 0 })
        const ids = pageList(added as never as PageBox[]).map(p => p.id)
        settleNew(before, ids, null)
        made += ids.length
      }
      const ids = () => pageList(x.getSceneElements() as never as PageBox[]).map(p => p.id)
      let source: { file: File; before: string[] } | null = null
      const tie = async () => { if (source) { const had = new Set(source.before); await tieSource(source.file, ids().filter(i => !had.has(i))) } source = null }
      for (const f of files) {
        await tie()
        if (docs && officeKind(f.name, f.type)) { await flushImages(); source = { file: f, before: ids() } }
        const kind = slideFileKind(f.name, f.type)
        if (kind === 'image') { images.push(f); continue }
        await flushImages()
        if (kind === 'pdf') { const n = await pdfInto(f); made += n; continue }
        if (kind === 'pptx') { const n = await pptxInto(f); made += n; continue }
        if (kind === 'docx' || kind === 'hwp' || kind === 'text' || kind === 'sheet') {
          setBusy(`${f.name.slice(0, 14)} 읽는 중`)
          const text = await readSlideText(f, kind)
          if (text != null && text.trim()) { made += await insertSlides(documentToSlides(fileTitle(f.name), text), 'slide', 'end', true); continue }
          notes.push(`${f.name}(글을 못 읽음)`)
        }
        const ext = /\.([a-z0-9]+)$/i.exec(f.name)?.[1]?.toUpperCase() ?? '파일'
        made += await insertSlides([{ layout: 'title', fields: { title: f.name, subtitle: `${ext} · ${sizeLabel(f.size)} — 이 형식은 내용을 슬라이드로 보여 줄 수 없습니다` } }], 'slide', 'end', true)
      }
      await tie()
      await flushImages()
      toast(`파일 ${files.length}개로 슬라이드 ${made}장을 만들었습니다.${list.length > 20 ? ' (한 번에 20개까지)' : ''}${notes.length ? ` 내용을 못 읽은 것: ${notes.slice(0, 3).join(', ')}` : ''}`)
    } catch (e) { toast(e instanceof Error ? e.message : '파일을 슬라이드로 만들지 못했습니다.') } finally { setBusy(''); if (anyIn.current) anyIn.current.value = '' }
  }

  // 다른 화면(드라이브 파일 보기)에서 '화이트보드에서 열기'로 맡긴 파일: 편집기가 뜨면 슬라이드로 넣음
  const importRef = useRef(importFiles)
  importRef.current = importFiles
  useEffect(() => {
    if (!board?.id || readOnly) return
    const files = takeBoardFiles(board.id)
    if (!files.length) return
    let tries = 0
    const t = window.setInterval(() => {
      if (ex.current) { window.clearInterval(t); window.setTimeout(() => void importRef.current(files), 400) }
      else if (++tries > 60) window.clearInterval(t)
    }, 250)
    return () => window.clearInterval(t)
  }, [board?.id, readOnly])

  /** 워드 · 엑셀 내보내기: 슬라이드의 글을 읽는 순서대로 (도형 · 사진은 PPT · PDF 로) */
  const downloadDoc = async (kind: 'docx' | 'xlsx' | 'hwpx') => {
    const x = ex.current
    if (!x || busy) return
    const els = x.getSceneElements()
    const pages = pageTexts(els.filter(e => !isHidden(e)) as never, pageList(els as never as PageBox[])).filter(p => p.lines.length)
    if (!pages.length) { toast('내보낼 글이 없습니다. 슬라이드에 글을 넣은 뒤 내보내 주세요.'); return }
    setBusy(kind === 'docx' ? '워드 만드는 중' : kind === 'hwpx' ? '한글 만드는 중' : '엑셀 만드는 중')
    try {
      let blob: Blob
      if (kind === 'docx') {
        const { zipSync, strToU8 } = await import('fflate')
        const parts = docxParts(pages)
        blob = new Blob([zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)]))) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
      } else if (kind === 'hwpx') {
        const { unzipSync, zipSync, strToU8, strFromU8 } = await import('fflate')
        const r = await fetch('/templates/blank.hwpx')
        if (!r.ok) throw new Error('한글 문서 틀을 받지 못했습니다.')
        const parts = unzipSync(new Uint8Array(await r.arrayBuffer()))
        const sec = parts['Contents/section0.xml']
        if (!sec) throw new Error('한글 문서 틀이 올바르지 않습니다.')
        parts['Contents/section0.xml'] = strToU8(hwpxSection(strFromU8(sec), pages))
        parts['Preview/PrvText.txt'] = strToU8(hwpxPreview(pages))
        // mimetype 은 맨 앞 · 압축 없이
        const { mimetype, ...others } = parts
        blob = new Blob([zipSync({ mimetype: [mimetype, { level: 0 }], ...others }) as BlobPart], { type: 'application/hwp+zip' })
      } else {
        const X = await import('xlsx')
        const wb = X.utils.book_new()
        for (const s of sheetsOf(pages)) X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(s.rows), s.name)
        blob = new Blob([X.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${boardTitle(title)}.${kind}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      toast(kind === 'hwpx' ? `슬라이드 ${pages.length}장의 글을 한글 파일(hwpx)로 내려받았습니다.` : kind === 'docx' ? `슬라이드 ${pages.length}장의 글을 워드 파일로 내려받았습니다.` : '슬라이드의 글을 엑셀 파일로 내려받았습니다 (슬라이드마다 시트 · ‘|’ 로 나눈 줄은 칸으로).')
    } catch (e) { toast(e instanceof Error ? e.message : '파일을 만들지 못했습니다.') } finally { setBusy('') }
  }

  /** PPT 내보내기: 페이지마다 슬라이드 한 장 — 글은 고칠 수 있는 글 상자, 나머지는 그림 */
  const downloadPptx = async () => {
    const x = ex.current
    if (!x || busy) return
    const els = x.getSceneElements()
    const frames = pageList(els as never as PageBox[])
    if (!frames.length) { toast('페이지가 없습니다. 위 ‘슬라이드’ 단추로 페이지를 만든 뒤 내보내 주세요.'); return }
    setBusy('PPT 만드는 중')
    try {
      const { buildPptx } = await import('../lib/pptxExport')
      const slides = []
      for (const f of frames) {
        const full = els.find(e => e.id === f.id)!
        const texts = els.filter(e => e.type === 'text' && !isHidden(e) && (e as { frameId?: string | null }).frameId === f.id)
        const skip = new Set(texts.map(t => t.id))
        const blob = await exportToBlob({ elements: els.filter(e => !skip.has(e.id)), appState: { ...x.getAppState(), exportBackground: true, viewBackgroundColor: '#ffffff' }, getDimensions: atScale(f.width > 1400 ? 1 : 2), files: x.getFiles(), mimeType: 'image/jpeg', quality: 0.92, exportPadding: 0, exportingFrame: full } as never)
        slides.push({ image: await blobToDataURL(blob), frame: f, texts: texts as never })
      }
      const out = await buildPptx(slides, boardTitle(title))
      const a = document.createElement('a')
      a.href = URL.createObjectURL(out)
      a.download = `${boardTitle(title)}.pptx`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      toast(`페이지 ${frames.length}장을 PPT 로 내려받았습니다. 글은 파워포인트에서 바로 고칠 수 있습니다.`)
    } catch (e) { toast(e instanceof Error ? e.message : 'PPT 를 만들지 못했습니다.') } finally { setBusy('') }
  }

  /** PPT 불러오기: 슬라이드마다 페이지 하나 · 글 · 도형 · 사진을 고칠 수 있는 요소로 (이 브라우저 안에서 읽음) */
  const pptxInto = async (file: File) => {
    setBusy('PPT 읽는 중')
    const { readPptxFile } = await import('../lib/pptxImport')
    const c = await readPptxFile(file)
    const base = pageList((ex.current?.getSceneElements() ?? []) as never as PageBox[]).length
    let n = 0
    for (const f of c.frames) for (const e of f.els) if (e.kind === 'frame') e.name = `슬라이드 ${base + ++n}`
    await addFigmaContent(c, '')
    return c.slides
  }
  const pdfInto = async (file: File) => {
    setBusy('PDF 읽는 중')
    const { readPdfFile } = await import('../lib/pdfImport')
    const base = pageList((ex.current?.getSceneElements() ?? []) as never as PageBox[]).length
    const c = await readPdfFile(file, i => `슬라이드 ${base + i + 1}`, (n, t) => setBusy(`PDF 읽는 중 ${n}/${t}`))
    await addFigmaContent(c, '')
    return c.pages
  }
  const importPptx = async (file: File | undefined) => {
    if (!file || busy) return
    setBusy('PPT 읽는 중')
    try {
      const { readPptxFile } = await import('../lib/pptxImport')
      const c = await readPptxFile(file)
      // 페이지 이름은 지금 있는 페이지 뒤 번호로 이어 붙임
      const base = pageList((ex.current?.getSceneElements() ?? []) as never as PageBox[]).length
      let n = 0
      for (const f of c.frames) for (const e of f.els) if (e.kind === 'frame') e.name = `슬라이드 ${base + ++n}`
      await addFigmaContent(c, `PPT 슬라이드 ${c.slides}장을 페이지로 불러왔습니다.${c.skipped ? ` 표 · 차트 등 ${c.skipped}개는 옮기지 못했습니다.` : ''}${c.missingImages ? ` 그림 ${c.missingImages}개는 자리만 표시했습니다.` : ''}`)
    } catch (e) { toast(e instanceof Error ? e.message : 'PPT 를 읽지 못했습니다.') } finally { setBusy(''); if (pptIn.current) pptIn.current.value = '' }
  }

  /** PDF 불러오기: 쪽마다 슬라이드 한 장 · 그 쪽 그림을 바탕으로 깔아 둠(잠금) → 위에 글 · 도형을 얹어 고침 (이 브라우저 안에서 읽음) */
  const importPdf = async (file: File | undefined) => {
    if (!file || busy) return
    setBusy('PDF 읽는 중')
    try {
      const { readPdfFile } = await import('../lib/pdfImport')
      const base = pageList((ex.current?.getSceneElements() ?? []) as never as PageBox[]).length
      const c = await readPdfFile(file, i => `슬라이드 ${base + i + 1}`, (n, t) => setBusy(`PDF 읽는 중 ${n}/${t}`))
      await addFigmaContent(c, `PDF ${c.pages}쪽을 슬라이드로 불러왔습니다.${c.total > c.pages ? ` (앞 ${c.pages}쪽만 — 한 번에 ${c.pages}쪽까지)` : ''} 쪽 그림은 바탕으로 잠가 두었으니 그 위에 글 · 도형을 얹어 고치세요.`)
    } catch (e) { toast(e instanceof Error ? e.message : 'PDF 를 읽지 못했습니다.') } finally { setBusy(''); if (pdfIn.current) pdfIn.current.value = '' }
  }

  /** 피그마 프레임 그림을 보드 오른쪽 빈 곳에 나란히 붙임 */
  // ── 보드를 열면 전체가 보이게 한 번 맞춤 (예전엔 100% 로 열려 큰 슬라이드 안쪽 흰 면만 보였음 · 2026-12-19) ──
  useEffect(() => {
    if (!initial || fitted.current) return
    let n = 0
    const t = window.setInterval(() => {
      const x = ex.current
      if (++n > 40) { window.clearInterval(t); return }
      if (!x || !x.getSceneElements().length) return
      window.clearInterval(t)
      fitted.current = true
      // 캔버스가 옅은 회색이라, 바탕이 없던 예전 슬라이드도 열 때 흰 바탕을 깔아 줌
      const els = x.getSceneElementsIncludingDeleted() as never as FEl[]
      const synced = syncFrameBgs(whiteSlides(els, newRect as never))
      if (synced !== els) x.updateScene({ elements: synced as never, captureUpdate: UNDO.skip })
      settle(fit(x))
    }, 150)
    // 전체가 한 화면에 안 들어오는 보드(휴대폰 · 슬라이드가 많은 보드)는 첫 페이지를 맞춰 보여 줌
    const fit = (x: NonNullable<typeof ex.current>) => {
      const now = x.getSceneElements()
      const app = x.getAppState()
      // 휴대폰은 늘 첫 페이지를 화면 폭에 맞춤 (전체 맞춤은 배율이 10% 단위로 내려가 한 장짜리 보드도 반쪽 크기로 보임)
      const firstId = phoneRef.current ? (pageList(now as never as PageBox[])[0]?.id ?? null) : openTarget(now as never as PageBox[], { width: app.width, height: app.height })
      const first = firstId ? now.find(e => e.id === firstId) : undefined
      if (first) { showPage(first, false); setPageAt(first.id) }
      else x.scrollToContent(undefined, { fitToContent: true, animate: false } as never)
      return app.width
    }
    // 맞춘 뒤에 외부 대화 칸이 열리면 판이 좁아져 오른쪽이 잘림 → 몇 초 동안만, 사람이 아직 움직이지 않았으면 다시 맞춤 (2027-01-02)
    let after = 0
    const settle = (width: number) => {
      let was: FitSeen | null = null
      let k = 0
      after = window.setInterval(() => {
        const x = ex.current
        if (!x || ++k > 25) { window.clearInterval(after); return }
        const a = x.getAppState()
        const seen: FitSeen = { width: a.width, height: a.height, zoom: a.zoom.value, scrollX: a.scrollX, scrollY: a.scrollY, busy: !!a.editingTextElement || Object.values(a.selectedElementIds).some(Boolean) }
        // 맞춘 자리는 다음 번에야 읽히므로, 처음에는 맞출 때의 폭만 견줌 (칸이 바로 열리면 그 사이 폭이 이미 바뀌어 있음)
        const what = refit(was ?? { ...seen, width }, seen)
        if (what === 'stop') { window.clearInterval(after); return }
        if (what === 'fit') { width = fit(x); was = null } else was = seen
      }, 200)
    }
    return () => { window.clearInterval(t); window.clearInterval(after) }
  }, [initial])

  // ── 레이어 목록 (피그마 왼쪽 칸) ──
  layersOn.current = slidesOn && leftTab === 'layers'
  const patchScene = (fn: (els: readonly YEl[]) => readonly YEl[]) => {
    const x = ex.current
    if (!x || readOnly) return
    const els = x.getSceneElementsIncludingDeleted() as never as YEl[]
    const next = fn(els)
    if (next !== els) { x.updateScene({ elements: next as never, captureUpdate: UNDO.step }); setLayerTick(n => n + 1) }
  }
  /** 글 모두 바꾸기: 크기는 편집기의 재기 함수로 다시 */
  const replaceText = (q: string, to: string) => {
    let n = 0
    patchScene(els => {
      const map = replacedTexts(els, q, to)
      n = map.size
      if (!n) return els
      return els.map(e => {
        const text = map.get(e.id)
        if (text === undefined) return e
        const got = measured({ ...e, text: text || ' ', originalText: text || ' ' }, els)
        return { ...e, text: got.text, originalText: text || ' ', width: got.width, height: got.height, x: got.x, y: got.y, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2_000_000_000) + 1, updated: Date.now() }
      })
    })
    return n
  }
  const selectLayer = (lid: string, add: boolean) => {
    const x = ex.current
    if (!x) return
    const cur = add ? { ...(x.getAppState().selectedElementIds as Record<string, boolean>) } : {}
    if (add && cur[lid]) delete cur[lid]; else cur[lid] = true
    x.updateScene({ appState: { selectedElementIds: cur } as never })
  }

  // ── 피그마 페이지 연결 (2026-12-19 피그마 → 보드 · 2027-01-02 플러그인을 켜면 양방향) ──
  const saveLinks = async (next: FigmaLink[]) => {
    linksRef.current = next; setLinks(next)
    try { await api.setBoardFigmaLinks?.(id, next) } catch (e) { toast(e instanceof Error ? `연결을 저장하지 못했습니다 — ${e.message}` : '연결을 저장하지 못했습니다.') }
  }
  // 양방향 (피그마 플러그인과 바로 주고받음 · 2027-01-02) — 이어져 있는 동안에는 아래의 살피기(공개 API)가 그 연결을 건너뜀
  const bridge = useFigmaBridge({
    on: !!figmaSync && !readOnly && !guest && !!initial, open: api.openBridge, links, ready: installBoardFonts, say: toast,
    save: change => { void saveLinks(change(linksRef.current)) },
    board: {
      elements: () => (ex.current?.getSceneElementsIncludingDeleted() ?? []) as never as LEl[],
      app: () => ex.current?.getAppState() as never as Hand | undefined,
      hasFile: f => !!(ex.current?.getFiles() as Record<string, unknown> | undefined)?.[f],
      addFiles: f => ex.current?.addFiles(f as never),
      convert: (sk, boxes) => placeTexts(frameEls(sk, { regenerateIds: false }) as never, boxes) as never as LEl[],
      apply: els => ex.current?.updateScene({ elements: els as never, captureUpdate: UNDO.skip }),
    },
  })
  noticeRef.current = bridge.notice
  const bridgeRef = useRef(bridge)
  bridgeRef.current = bridge
  /** 피그마 요청 한도: 그때까지 저절로 맞추지 않음 · '보기' 좌석 한도(한 달 20번쯤)면 실시간을 꺼 둠 */
  const holdLinks = async (which: (l: FigmaLink) => boolean, e: unknown, lim: { retry: number; low: boolean }, quiet: boolean, title = '') => {
    const hold = holdUntil(lim.retry)
    const hit = linksRef.current.filter(which)
    if (hit.length) await saveLinks(linksRef.current.map(l => (which(l) ? { ...l, hold, claim: null, ...(lim.low ? { auto: false } : {}) } : l)))
    const one = hit[0]
    if (quiet && (!one || told.current.has(`hold-${one.stamp}`))) return
    for (const l of hit) told.current.add(`hold-${l.stamp}`)
    toast(lim.low ? `${e instanceof Error ? e.message : '피그마 읽기 한도에 걸렸습니다.'} 이 연결의 실시간 맞추기는 꺼 두었습니다.` : `피그마 요청 한도에 걸려 ‘${one?.title || title || '파일'}’ 맞추기를 잠시 쉽니다 (${holdLabel(hold) || '곧 다시'}).`)
  }
  const markSeen = (stamp: string, p: LinkSeen) => setLinkSeen(v => ({ ...v, [stamp]: { ...v[stamp], ...p } }))
  /** 연결 하나의 피그마 내용을 받아 보드 요소로 (보드는 아직 바꾸지 않음) · 못 받으면 오류를 던짐 */
  const readLink = async (link: FigmaLink, o: { lean?: boolean; outline?: LinkOutline; touched?: string | null }) => {
    const x = ex.current!, sync = figmaSync!
    // 실시간(조용한) 맞추기: 고른 프레임만 이은 연결은 구조를 다시 묻지 않음(요청 한 번 아낌) · 보드에 이미 있는 그림은 달라진 것만 다시 받음
    const all0 = x.getSceneElementsIncludingDeleted() as never as LEl[]
    const files0 = x.getFiles() as Record<string, unknown>
    const kept = o.lean ? keptImages(all0, link.stamp, f => !!files0[f]) : new Map<string, string>()
    const sigs = o.lean ? keptSigs(all0, link.stamp) : {}
    // 기준 시각은 내용을 받기 '전'의 것 — 받은 뒤에 물으면 그 사이 피그마에서 고친 것이 '이미 맞춘 것'이 되어 다음에 또 고칠 때까지 안 들어옴 (2027-01-02)
    const touched = o.touched ?? (await sync.probe([link.key]).catch(() => ({} as Record<string, string | null>)))[link.key] ?? null
    const out: LinkOutline = o.outline ?? (o.lean && !link.page && link.nodes.length
      ? { key: link.key, title: link.title, node: null, modified: null, frames: link.nodes.map(n => ({ id: n.id, name: n.name, type: 'FRAME', page: '', w: 1000, h: 1000 })) }
      : await sync.outline(link.url))
    const pickd = linkNodes(out.frames, link)
    if (!pickd.nodes.length) throw new Error(link.page ? `피그마에서 ‘${link.page}’ 페이지의 프레임을 찾지 못했습니다. 페이지 이름이 바뀌었으면 다시 연결해 주세요.` : '이어 둔 프레임을 피그마에서 찾지 못했습니다.')
    const parts: FigmaContent[] = []
    let total = 0, failed = 0
    for (let i = 0; i < pickd.nodes.length && total < 8000; i += 3) {
      try {
        const c = await sync.content(link.url, pickd.nodes.slice(i, i + 3).map(n => n.id), kept.size ? [...kept.keys()] : undefined, kept.size ? sigs : undefined)
        parts.push(c); total += c.frames.reduce((n, f) => n + f.els.length, 0)
      } catch (e) { if (limitOf(e)) throw e; failed += Math.min(3, pickd.nodes.length - i) }
    }
    // 일부만 받고 맞추면 못 받은 프레임이 '피그마에서 없어진 것'으로 지워지므로, 하나라도 못 받으면 멈춤
    if (failed || !parts.length) throw new Error('피그마에서 프레임을 다 받지 못했습니다. 잠시 뒤 다시 맞춰 주세요.')
    const c = mergeContents(parts)
    const flat = c.frames.flatMap(f => f.els)
    if (!flat.length) throw new Error('피그마에서 받은 요소가 없습니다.')
    await installBoardFonts()
    const all = x.getSceneElementsIncludingDeleted() as never as LEl[]
    const minX = Math.min(...flat.map(e => e.x)), minY = Math.min(...flat.map(e => e.y))
    const prefix = linkPrefix(link.stamp)
    let { ox, oy } = link
    // 처음 놓을 때는 보드 오른쪽 빈 곳에 · 그다음부터는 같은 자리(보드 = 피그마 + ox, oy)
    if (!all.some(e => e.id.startsWith(prefix) && !e.isDeleted)) {
      const alive = x.getSceneElements()
      ox = (alive.length ? Math.max(...alive.map(e => e.x + e.width)) + 160 : 0) - minX
      oy = (alive.length ? Math.min(...alive.map(e => e.y)) : 0) - minY
    }
    const sk = figmaToSkeleton(c, { x: minX + ox, y: minY + oy }, link.stamp, { fileTag: imageTag, ...(kept.size ? { keepFile: (nid: string) => kept.get(safeNode(nid)), keepSig: (nid: string) => sigs[safeNode(nid)] } : {}) })
    const conv = placeTexts(frameEls(sk.skeleton, { regenerateIds: false }) as never, sk.textBoxes) as never as LEl[]
    return { out, pickd, c, conv, ox, oy, touched, files: sk.files }
  }
  /** 연결 하나를 피그마의 지금 내용으로 맞춤 → 고친 연결 (실패하면 null). 보드에서 고친 것은 늘 그대로 — 덮는 것은 compareLink 에서 고른 것만 */
  const runSync = async (link: FigmaLink, o: { fresh?: boolean; quiet?: boolean; outline?: LinkOutline; touched?: string | null; busy?: string; onDone?: (changed: boolean) => void } = {}): Promise<FigmaLink | null> => {
    const x = ex.current
    if (!x || !figmaSync || readOnly || syncing.current) return null
    syncing.current = true; setLinkBusy(o.busy ?? link.stamp)
    try {
      const got = await readLink(link, { lean: !!o.quiet, outline: o.outline, touched: o.touched })
      if (got.files.length) x.addFiles(got.files as never)
      const all = x.getSceneElementsIncludingDeleted() as never as LEl[]
      const plan = planSync(all, stampIncoming(followMovedFrames(all, got.conv)), link.stamp, { overwrite: o.fresh })
      const changed = plan.stats.added + plan.stats.updated + plan.stats.removed > 0
      if (changed || plan.elements.some((e, i) => e !== all[i])) x.updateScene({ elements: plan.elements as never, captureUpdate: UNDO.skip })
      const nowIso = new Date().toISOString()
      const now = linksRef.current.find(l => l.stamp === link.stamp) ?? link
      const next: FigmaLink = { ...now, title: got.out.title || link.title, nodes: got.pickd.nodes.map(n => ({ id: n.id, name: n.name })), ox: got.ox, oy: got.oy, modified: laterOf(got.out.modified, got.touched) ?? nowIso, synced_at: nowIso, applied_at: changed ? nowIso : now.applied_at ?? now.synced_at, hold: null, claim: null }
      const list = linksRef.current.some(l => l.stamp === next.stamp) ? linksRef.current.map(l => (l.stamp === next.stamp ? next : l)) : [...linksRef.current, next]
      await saveLinks(list)
      setLinkPending(p => { const q = { ...p }; delete q[next.stamp]; return q })
      markSeen(next.stamp, { checked: Date.now(), error: null, kept: plan.stats.kept })
      told.current.delete(next.stamp); told.current.delete(`hold-${next.stamp}`)
      if (!o.quiet) watch.current?.pressed(Date.now())
      o.onDone?.(changed)
      if (!o.quiet || changed) toast(`피그마 ‘${next.title || '파일'}’${next.page ? ` › ${next.page}` : ''} — ${syncSummary(plan.stats)}${got.pickd.more ? ` · 프레임이 많아 ${got.pickd.more}개는 빠졌습니다` : ''}${got.c.frames.some(f => f.truncated) ? ' · 요소가 많은 프레임은 일부만' : ''}`)
      return next
    } catch (e) {
      const lim = limitOf(e)
      if (lim) {
        await holdLinks(l => l.stamp === link.stamp, e, lim, !!o.quiet, link.title)
        return null
      }
      const text = e instanceof Error ? e.message : '피그마를 맞추지 못했습니다.'
      markSeen(link.stamp, { error: { at: Date.now(), text } })
      if (!o.quiet) toast(text)
      return null
    } finally { syncing.current = false; setLinkBusy(null) }
  }
  // ── 보드에서 고친 것과 피그마가 다를 때: 차이를 보고 → 고른 것만 피그마 내용으로 → 되돌리기 (2027-01-02) ──
  const compareLink = async (l: FigmaLink): Promise<DiffItem[] | null> => {
    const x = ex.current
    if (!x || !figmaSync || readOnly) return null
    closeCompare()
    if (bridge.live(l.stamp)) {
      const items = bridge.session(l.stamp)?.differences() ?? null
      if (!items) toast('피그마와 주고받는 중입니다. 잠시 뒤 다시 눌러 주세요.')
      compared.current = items && { stamp: l.stamp, items, two: true }
      return items
    }
    if (syncing.current) { toast('지금 맞추는 중입니다. 잠시 뒤 다시 눌러 주세요.'); return null }
    syncing.current = true; setLinkBusy(l.stamp)
    try {
      const got = await readLink(l, {})
      const all = x.getSceneElementsIncludingDeleted() as never as LEl[]
      const items = diffLink(all, stampIncoming(followMovedFrames(all, got.conv)), l.stamp)
      compared.current = { stamp: l.stamp, items, conv: got.conv, files: got.files, synced: l.synced_at }
      markSeen(l.stamp, { checked: Date.now(), error: null, kept: items.length })
      if (watch.current) watch.current.picking = items.length ? l.stamp : null
      return items
    } catch (e) {
      const lim = limitOf(e)
      if (lim) await holdLinks(v => v.stamp === l.stamp, e, lim, false, l.title)
      else toast(e instanceof Error ? e.message : '피그마를 읽지 못했습니다.')
      return null
    } finally { syncing.current = false; setLinkBusy(null) }
  }
  const closeCompare = () => { compared.current = null; if (watch.current) watch.current.picking = null }
  const applyCompare = (l: FigmaLink, picked: ReadonlySet<string>) => {
    const x = ex.current, d = compared.current
    if (!x || !d || d.stamp !== l.stamp || !picked.size) return
    closeCompare()
    if (d.two) {
      const s = bridge.session(l.stamp)
      if (!s || !bridge.live(l.stamp)) { toast('피그마와 이어져 있지 않습니다. 차이를 다시 확인해 주세요.'); return }
      s.pull(d.items, picked)
      undoLink.current = () => s.unpull(); setLinkUndo(l.stamp)
      return
    }
    // 고르는 사이 다른 화면이 피그마를 다시 받았으면 본 차이가 지난 것 — 덮지 않음
    if ((linksRef.current.find(v => v.stamp === l.stamp)?.synced_at ?? null) !== d.synced) { toast('고르는 사이 피그마를 다시 받았습니다. 차이를 다시 확인해 주세요.'); return }
    if (d.files?.length) x.addFiles(d.files as never)
    const all = x.getSceneElementsIncludingDeleted() as never as LEl[]
    const r = applyDiff(all, stampIncoming(followMovedFrames(all, d.conv!)), l.stamp, d.items, picked)
    if (r.done) x.updateScene({ elements: r.elements as never, captureUpdate: UNDO.step })
    if (r.done) void saveLinks(linksRef.current.map(v => (v.stamp === l.stamp ? { ...v, applied_at: new Date().toISOString() } : v)))
    markSeen(l.stamp, { kept: d.items.length - r.done })
    undoLink.current = () => { markSeen(l.stamp, { kept: d.items.length }); const b = undoDiff(x.getSceneElementsIncludingDeleted() as never as LEl[], r.undo); if (b.done) x.updateScene({ elements: b.elements as never, captureUpdate: UNDO.step }); return b.done }
    setLinkUndo(r.done ? l.stamp : null)
    toast(`${r.done}개를 피그마 내용으로 바꿨습니다.${r.skipped ? ` 그사이 보드에서 또 고친 ${r.skipped}개는 그대로 두었습니다.` : ''}`)
  }
  const undoCompare = () => { const n = undoLink.current?.() ?? 0; undoLink.current = null; setLinkUndo(null); toast(n ? `${n}개를 덮기 전으로 되돌렸습니다.` : '되돌릴 것이 없습니다. 그 뒤에 또 고쳤거나 연결이 바뀌었습니다.') }
  const runSyncRef = useRef(runSync)
  runSyncRef.current = runSync
  const addLink = async (p: { url: string; outline: LinkOutline; page: string | null; nodes: { id: string; name: string }[] }) => {
    const stamp = linkStamp(p.outline.key, p.page, p.nodes.map(n => n.id))
    const old = linksRef.current.find(l => l.stamp === stamp)
    if (!old && linksRef.current.length >= LINK_MAX) { toast(`한 보드에 연결은 ${LINK_MAX}개까지입니다.`); return }
    const link: FigmaLink = old ?? { stamp, url: p.url, key: p.outline.key, title: p.outline.title, page: p.page, nodes: p.nodes, ox: 0, oy: 0, modified: null, synced_at: null, auto: true, by: me.id }
    // 새로 잇는 것이면 전에 지웠던 흔적이 있어도 처음부터 다 놓음
    const done = await runSync(link, { outline: p.outline, busy: 'new', fresh: !old })
    if (done) {
      const x = ex.current
      const mine = x?.getSceneElements().filter(e => e.id.startsWith(linkPrefix(stamp))) ?? []
      if (x && mine.length) x.scrollToContent(mine as never, { fitToContent: true, animate: true } as never)
    }
  }
  const removeLink = async (link: FigmaLink, withElements: boolean) => {
    if (link.bridge) bridge.turn(link.stamp, false)
    const x = ex.current
    if (withElements && x) {
      const prefix = linkPrefix(link.stamp), now = Date.now()
      const els = x.getSceneElementsIncludingDeleted() as never as LEl[]
      x.updateScene({ elements: els.map(e => (e.id.startsWith(prefix) && !e.isDeleted ? { ...e, isDeleted: true, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2_000_000_000) + 1, updated: now } : e)) as never, captureUpdate: UNDO.step })
    }
    await saveLinks(linksRef.current.filter(l => l.stamp !== link.stamp))
    toast(withElements ? '연결을 끊고 그 요소를 지웠습니다.' : '연결을 끊었습니다. 보드의 요소는 그대로 남습니다.')
  }
  // 피그마가 바뀌었는지 살핌: '실시간으로 맞추기'인 연결은 화면이 보이는 동안 15초마다(한참 안 바뀌면 30초 · 1분) 파일을 직접 읽어 살피고,
  // 바뀌었으면 그때 읽은 구조로 바로 맞춤(연결마다 최소 간격 liveGap). 2027-01-01 전에는 가벼운 '마지막으로 만진 시각'만 물었는데,
  // 그 시각은 피그마가 편집을 저장하는 30 ~ 60초마다만 바뀌어 늦었음 → 그것은 직접 읽지 않는 연결(저절로 맞추지 않음 · 보기 좌석)에만.
  const hasLinks = links.length > 0
  useEffect(() => {
    if (!figmaSync || readOnly || guest || !initial || !hasLinks) return
    let alive = true, timer = 0, rest = 0, running = false
    // 언제 살피고 언제 받을지는 모두 lib/figmaWatch.ts (시험이 가짜 피그마로 돌려 보는 것과 같은 코드)
    const w = watch.current = new FigmaWatch(Date.now())
    const viewers = () => new Set([me.id, ...peersRef.current.map(p => p.id)]).size
    // 플러그인과 이어진 연결은 바로 주고받으므로 살피지 않음
    const apart = () => linksRef.current.filter(l => !bridgeRef.current.live(l.stamp))
    const plan = (least = 800) => {
      window.clearTimeout(timer)
      if (!alive || document.hidden) return
      const now = Date.now()
      timer = window.setTimeout(() => void check(), Math.max(least, w.wait(apart(), now, viewers()), rest - now))
    }
    const check = async () => {
      if (!alive || document.hidden || running) return
      if (syncing.current) { plan(5000); return }
      running = true
      try {
        const touched: Record<string, string | null> = {}
        let direct: LinkOutline | null = null
        const failed = new Map<string, string>()
        const turn = w.turn(apart(), Date.now(), viewers())
        if (turn) {
          const { key } = turn.link
          try {
            const got = await figmaSync.live(turn.link.url, turn.since)
            if (!alive) return
            // 열쇠 주인이 '보기'뿐인 파일은 내용 읽기가 한 달 몇 번뿐이라 살피기에 쓰지 않음
            w.read(key, got?.role === 'viewer')
            if (got) { direct = got; touched[key] = got.modified ?? null }
          } catch (e) {
            const lim = limitOf(e)
            if (lim) { await holdLinks(l => l.key === key && l.auto, e, lim, true); return }
            w.failed(key, Date.now())
            failed.set(key, e instanceof Error ? e.message : '피그마를 확인하지 못했습니다.')
          }
        }
        const others = [...new Set(apart().map(l => l.key))].filter(k => !(k in touched))
        if (others.length) Object.assign(touched, await figmaSync.probe(others))
        let fresh = api.boardFigmaLinks ? readLinks(await api.boardFigmaLinks(id)) : linksRef.current
        if (!alive) return
        if (JSON.stringify(fresh) !== JSON.stringify(linksRef.current)) { linksRef.current = fresh; setLinks(fresh) }
        const at = Date.now()
        setLinkSeen(v => { const q = { ...v }; for (const l of fresh) { const s = q[l.stamp], bad = failed.get(l.key); q[l.stamp] = { ...s, slow: w.slow(l.key), every: w.pace(l, apart(), at, viewers()), ...(bad ? { error: { at, text: bad, check: true } } : touched[l.key] ? { checked: at, error: s?.error?.check ? null : s?.error } : {}) } } return q })
        const pend: Record<string, boolean> = {}
        for (const l of fresh) {
          const t = touched[l.key]
          if (bridgeRef.current.live(l.stamp)) continue
          if (!w.wants(l, t)) continue
          const moved = needsSync(l, t)
          if (moved) w.moved(Date.now())
          if (w.due(l, t, Date.now())) {
            // 같은 보드를 여럿이 열어 두었으면 한 화면만 받아 옴 — 먼저 표시한 화면이 맞추고, 나머지는 보드 저장을 받아 따라감
            if (claimedByOther(l, me.id)) continue
            if (peersRef.current.some(p => p.id !== me.id)) {
              await saveLinks(linksRef.current.map(v => (v.stamp === l.stamp ? { ...v, claim: { by: me.id, at: new Date().toISOString() } } : v)))
              await new Promise(r => window.setTimeout(r, 400 + Math.floor(Math.random() * 900)))
              if (!alive) return
              fresh = api.boardFigmaLinks ? readLinks(await api.boardFigmaLinks(id)) : linksRef.current
              const mine = fresh.find(v => v.stamp === l.stamp)
              if (!mine || claimedByOther(mine, me.id) || !w.wants(mine, t)) continue
            }
            const outline = direct && direct.key === l.key && direct.frames.length ? direct : undefined
            const done = await runSyncRef.current(linksRef.current.find(v => v.stamp === l.stamp) ?? l, { quiet: true, touched: t, outline, onDone: changed => w.synced(l.stamp, changed, Date.now()) })
            if (!done && moved) pend[l.stamp] = true
          } else if (moved) {
            pend[l.stamp] = true
            if (!l.auto && !onHold(l) && !told.current.has(l.stamp)) { told.current.add(l.stamp); toast(`피그마 ‘${l.title || '파일'}’이(가) 바뀌었습니다 — ‘피그마 연결’에서 맞출 수 있습니다.`) }
          }
        }
        if (alive) setLinkPending(pend)
      } catch (e) {
        const lim = limitOf(e)
        if (lim) rest = Date.now() + Math.min(900, Math.max(30, lim.retry)) * 1000
        else if (alive) { const at = Date.now(), text = e instanceof Error ? e.message : '피그마를 확인하지 못했습니다.'; setLinkSeen(v => { const q = { ...v }; for (const l of apart()) q[l.stamp] = { ...q[l.stamp], error: { at, text, check: true } }; return q }) }
      } finally { running = false; plan() }
    }
    plan(4000)
    const back = () => { if (document.hidden) { window.clearTimeout(timer); return } w.back(Date.now()); if (!running) plan() }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    window.addEventListener('online', back)
    return () => { alive = false; watch.current = null; window.removeEventListener('online', back); window.clearTimeout(timer); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back) }
  }, [figmaSync, readOnly, guest, initial, hasLinks, id, api])

  const addFigma = (picked: FigmaPicked[]) => {
    const x = ex.current
    if (!x || !picked.length) return
    const els = x.getSceneElements()
    const right = els.length ? Math.max(...els.map(e => e.x + e.width)) + 80 : 0
    const top = els.length ? Math.min(...els.map(e => e.y)) : 0
    const now = Date.now()
    x.addFiles(picked.map((p, i) => ({ id: p.fileId, mimeType: p.mime, dataURL: p.dataURL, created: now + i })) as never)
    let cx = right
    const skeleton = picked.map(p => {
      const w = Math.min(1200, p.w || 800), h = Math.round((p.h || 600) * (w / (p.w || 800)))
      const el = { type: 'image' as const, fileId: p.fileId, x: cx, y: top, width: w, height: h }
      cx += w + 60
      return el
    })
    const added = convertToExcalidrawElements(skeleton as never)
    x.updateScene({ elements: [...x.getSceneElementsIncludingDeleted(), ...added] as never, captureUpdate: UNDO.step })
    x.scrollToContent(added as never, { fitToContent: true })
    toast(`피그마 프레임 ${picked.length}개를 붙였습니다.`)
  }

  /** 노트의 줄을 메모지로: 지금 그림의 오른쪽 빈 곳에 다섯 칸씩 (2026-12-26) */
  const addStickies = (lines: string[]) => {
    const x = ex.current
    if (!x) return
    const els = x.getSceneElements()
    const x0 = els.length ? Math.max(...els.map(e => e.x + e.width)) + 80 : 0
    const y0 = els.length ? Math.min(...els.map(e => e.y)) : 0
    const added = convertToExcalidrawElements(lines.map((text, i) => ({
      type: 'rectangle' as const, x: x0 + (i % 5) * 220, y: y0 + Math.floor(i / 5) * 220, width: 200, height: 200, backgroundColor: '#fff3bf', strokeColor: '#5a5f69', strokeWidth: 1, roughness: 0, fillStyle: 'solid' as const,
      label: { text: wrapWords(text.length > 90 ? `${text.slice(0, 89)}…` : text), fontSize: 20, fontFamily: 2, strokeColor: '#1e1e1e' },
    })) as never)
    x.updateScene({ elements: [...x.getSceneElementsIncludingDeleted(), ...added] as never, captureUpdate: UNDO.step })
    x.scrollToContent(added as never, { fitToContent: true })
    setNotesWide(false)
    toast(`메모지 ${lines.length}장을 보드에 붙였습니다.`)
  }

  /** 지금 페이지 한 장을 회사 템플릿으로 (사진은 이 보드 보관함에 올라간 것을 그대로 가리킴) */
  /** 지난 모습으로 되돌리기: 먼저 지금 것을 저장 → 서버에서 되돌림 → 받아서 합침 */
  const saveNow = async () => {
    for (let i = 0; i < 12; i++) {
      await save()
      const x = ex.current
      if (x && !saving.current && sceneSignature(x.getSceneElementsIncludingDeleted() as unknown as BoardElement[]) === savedSig.current) return true
      await new Promise(r => setTimeout(r, 400))
    }
    return false
  }
  const pullNow = async () => {
    const got = board && await api.getBoard(board.id)
    if (got && got.board.version > version.current) await mergeRemote(got.scene, got.board.version)
  }
  /** 지난 모습 그림 (지금 받아 둔 사진 + 그때 쓰던 사진) */
  const drawScene = async (data: unknown) => {
    const scene = readScene(data), x = ex.current
    const els = scene.elements.filter(e => !e.isDeleted)
    if (!els.length || !x) return { text: '빈 보드' }
    const have = x.getFiles() as never as Record<string, BinaryFile>
    const more = await loadFiles(scene.files, new Set(Object.keys(have)))
    const blob = await exportToBlob({ elements: els, appState: { exportBackground: true, viewBackgroundColor: '#ffffff' }, files: { ...have, ...Object.fromEntries(more.map(f => [f.id, f])) }, mimeType: 'image/jpeg', quality: 0.8, exportPadding: 24, maxWidthOrHeight: 1000 } as never)
    return { img: URL.createObjectURL(blob) }
  }

  const savePageTemplate = async (name: string) => {
    const x = ex.current, pid = currentPage()
    if (!x || !board || !pid || !design?.saveTemplate) throw new Error('먼저 페이지를 만들어 주세요.')
    const els = (x.getSceneElements() as never as BoardElement[]).filter(e => e.id === pid || e.frameId === pid)
    if ([...usedFiles(els)].some(f => !fileRefs.current[f])) throw new Error('사진을 저장하는 중입니다. \'저장됨\'이 보이면 다시 눌러 주세요.')
    await design.saveTemplate(board.id, name, sceneForSave(els, fileRefs.current))
    toast('회사 템플릿으로 저장했습니다. 다른 보드의 디자인 칸에서도 보입니다.')
  }

  /** 피그마 프레임 안 요소를 수정 가능한 보드 요소로 붙임 (피그마 배치 그대로 · 보드 오른쪽 빈 곳) */
  const addFigmaContent = async (c: FigmaContent, done?: string) => {
    const x = ex.current
    if (!x) return
    await installBoardFonts() // 글 폭을 우리 글꼴로 재도록
    const els = x.getSceneElements()
    // PPT 는 아래 빈 줄에(페이지 줄이 이어지게) · 피그마는 오른쪽 빈 곳에
    const at = done !== undefined
      ? { x: els.length ? Math.min(...els.map(e => e.x)) : 0, y: els.length ? Math.max(...els.map(e => e.y + e.height)) + 120 : 0 }
      : { x: els.length ? Math.max(...els.map(e => e.x + e.width)) + 120 : 0, y: els.length ? Math.min(...els.map(e => e.y)) : 0 }
    const out = figmaToSkeleton(c, at)
    if (!out.count) { toast('불러올 요소가 없습니다.'); return }
    if (out.files.length) x.addFiles(out.files as never)
    const added = placeTexts(frameEls(out.skeleton, { regenerateIds: false }) as never, out.textBoxes) as never as ReturnType<typeof convertToExcalidrawElements>
    x.updateScene({ elements: [...x.getSceneElementsIncludingDeleted(), ...added] as never, captureUpdate: UNDO.step })
    x.scrollToContent(added as never, { fitToContent: true })
    const cut = c.frames.some(f => f.truncated)
    const miss = out.rasterMissing
    if (done !== undefined) { if (done) toast(done); return }
    toast(`피그마 요소 ${out.count}개를 붙였습니다. 글 · 도형을 눌러 바로 고칠 수 있습니다.${cut ? ' (요소가 많아 일부만)' : ''}${miss ? ` 그림 ${miss}개는 자리만 표시했습니다.` : ''}`)
  }

  if (error) return (
    <div className={`board-page board-msg${embedded ? ' embedded' : ''}`}>
      <p role="alert">{error}</p>
      {embedded ? <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>닫기</button> : <Link to="/projects">프로젝트로 돌아가기</Link>}
    </div>
  )
  // 접속 표시(팀원끼리) + 커서가 보이는 사람(팀원 · 외부인)
  const others = [...new Map([...peers, ...cursors].filter(p => p.id !== me.id).map(p => [p.id, p.name])).entries()].map(([id, name]) => ({ id, name }))
  const out = outside && board && initial && !guest ? outside({ board, phone, busy: notesOn || talkOn || histOn, free: () => { openSide(null); if (window.matchMedia(TIGHT_MQ).matches) setDesignOn(false) }, onProject: project_id => setBoard(b => b && { ...b, project_id }) }) : null
  // 좁은 창에서 외부 대화를 펴면 슬라이드 목록 자리가 없음 → 그때 목록 단추를 누르면 대화를 접고 목록을 보임
  const chatCovers = !!out?.side && !phone && window.matchMedia(TIGHT_MQ).matches
  const slidesShown = slidesOn && !(designOn && !readOnly) && !chatCovers
  return (
    <div className={`board-page${embedded ? ' embedded' : ''}${isFull ? ' is-full' : ''}${phone ? ' is-phone' : ''}${toolsOn ? ' tools-on' : ''}`} ref={wrap} style={isFull ? { left: maxed ? 0 : navEdge, top: 0 } : undefined} onClick={backToCanvas}>
      <div className="board-bar">
        {!embedded && (board?.project_id && !fromList ? <Link to={`/projects?id=${board.project_id}`} className="board-back" title="프로젝트로" aria-label="프로젝트로"><ArrowLeft size={14} />{!phone && <span className="board-back-word"> 프로젝트</span>}</Link> : <Link to="/boards" className="board-back" title="위클리 보드 목록으로" aria-label="위클리 보드 목록으로"><ArrowLeft size={14} />{!phone && <span className="board-back-word"> 위클리 보드</span>}</Link>)}
        {guest ? <b className="board-title">{title}</b> : <input className="board-title" value={title} maxLength={60} aria-label="보드 이름" onChange={e => setTitle(e.target.value)} onBlur={() => void rename()} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} disabled={!board} />}
        <span className={`board-state s-${state.replace(/\s/g, '')}`} role="status">{state}</span>
        {(!guest || others.length > 0) && <span className="board-peers" title={others.length ? `${others.map(p => p.name).join(' · ')} 함께 보는 중` : '혼자 보는 중'} aria-label={others.length ? `${others.length}명 함께 보는 중` : '혼자 보는 중'}><Users size={13} />{others.length > 0 && ` ${others.length + 1}`}</span>}
        {!readOnly && <>
          <span className="board-make" role="group" aria-label="만들기">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setInsertOpen(v => !v)} disabled={!board} aria-expanded={insertOpen} title="틀(회의록 · 제목 + 본문 · 두 칸 …)을 골라 글을 적고 슬라이드로 넣기 · 개요를 붙여 넣으면 여러 장"><Plus size={13} /> 슬라이드 넣기</button>
          <button type="button" className="icon-btn board-ib" onClick={() => addPage(pageKind)} disabled={!board} title={`빈 ${PAGE_SIZES[pageKind].name === 'A4' ? '페이지' : '슬라이드'} — 마지막 페이지 옆에 한 장 (PDF · PPT 한 장)`} aria-label={`빈 ${PAGE_SIZES[pageKind].name === 'A4' ? '페이지' : '슬라이드'} 넣기`}><SquarePlus size={14} /></button>
          <button type="button" className={`btn btn-outline btn-sm board-designbtn${designOn ? ' on' : ''}`} onClick={() => { if (!designOn && (wrap.current?.clientWidth ?? 0) < 1100) openSide(null); if (!designOn && chatCovers) out?.close?.(); setDesignOn(v => !v); if (phone) toggleTools(false) }} disabled={!board} aria-pressed={designOn} title="디자인 — 템플릿 · 글자 · 도형과 아이콘 · 사진 칸과 보정 · 색 조합 · 다른 크기로 복사"><PaletteIcon size={13} /> 디자인</button>
          <select value={pageKind} onChange={e => setPageKind(e.target.value as PageKind)} aria-label="새 페이지 크기" title="새 페이지 크기">
            {(Object.keys(PAGE_SIZES) as PageKind[]).map(k => <option key={k} value={k}>{PAGE_SIZES[k].label.replace('슬라이드 ', '')}</option>)}
          </select>
          {!noImages && <button type="button" className="icon-btn board-ib" onClick={() => anyIn.current?.click()} disabled={!board || !!busy} title="파일 넣기 — 어떤 파일이든 슬라이드로: PDF · PPT · 사진 · 워드 · 한글 · 엑셀 · 글 (여러 개 · 보드에 끌어다 놓아도 됨)" aria-label="파일 넣기"><FileUp size={14} />{busy && <span className="board-ib-t">{busy}</span>}</button>}
          <button type="button" className="icon-btn board-ib" onClick={drawFrame} title="프레임 그리기 — 끌어서 원하는 크기로 (PDF · PPT 한 장이 됨)" aria-label="프레임 그리기"><Frame size={14} /></button>
          <button type="button" className="icon-btn board-ib" onClick={addSection} title="섹션 — 고른 것들을 이름 있는 색 구역으로 묶음 (고른 것이 없으면 빈 구역)" aria-label="섹션 만들기"><LayoutPanelTop size={14} /></button>
          {!guest && <button type="button" className={`icon-btn board-ib board-recbtn${meetOpen ? ' on' : ''}${recLive ? ' live' : ''}`} onClick={() => { setMeetMounted(true); setMeetOpen(v => !v) }} disabled={!board} aria-expanded={meetOpen} title="회의 녹음 — 녹음 · 받아쓰기 → 드라이브 03.회의록 저장 · 회의록 슬라이드 · 결재 회의록" aria-label="회의 녹음"><Mic size={14} />{recLive && <i className="board-rec-dot" aria-hidden="true" />}</button>}
          </span>
        </>}
        {docs && !readOnly && pageSrc && <button type="button" className="icon-btn board-ib board-srcbtn" aria-label="원본 편집" onClick={() => openSource(pageSrc)} title={`원본 편집 — ${pageSrc.name} 을(를) 열어 고칩니다. 저장하고 닫으면 고친 내용으로 새 슬라이드를 뒤에 넣습니다`}><FilePen size={14} /></button>}
        {out?.head}
        {notes && !guest && <button type="button" className={`btn btn-outline btn-sm board-notesbtn${notesOn ? ' on' : ''}`} onClick={() => openSide(notesOn ? null : 'notes')} disabled={!board} aria-pressed={notesOn} title="노트 — 보드 옆에서 회의록 · 아이디어를 글로 쓰기"><NotebookPen size={13} /> 노트</button>}
        {talk && !guest && <button type="button" className={`icon-btn board-ib board-talkbtn${talkOn ? ' on' : ''}`} onClick={() => openTalk(!talkOn)} disabled={!board} aria-pressed={talkOn} title="댓글 — 보드 위 한 곳을 찍어 말을 남기고 답글 · 해결" aria-label={`댓글${talkN ? ` ${talkN}` : ''}`}><MessageCircle size={14} />{talkN > 0 && <i className="board-talkn">{talkN}</i>}</button>}
        {history && !guest && !readOnly && <button type="button" className={`icon-btn board-ib board-histbtn${histOn ? ' on' : ''}`} onClick={() => openSide(histOn ? null : 'hist')} disabled={!board} aria-pressed={histOn} title="지난 모습 — 저절로 남은 앞 모습을 보고 되돌리기" aria-label="지난 모습"><History size={14} /></button>}
        <button type="button" className={`icon-btn board-ib board-slidesbtn${slidesShown ? ' on' : ''}`} onClick={() => { if (chatCovers) { out?.close?.(); setDesignOn(false); toggleSlides(true) } else if (designOn && !readOnly) { setDesignOn(false); toggleSlides(true) } else toggleSlides(!slidesOn) }} aria-pressed={slidesShown} title={slidesShown ? '슬라이드 목록 닫기' : '슬라이드 목록 — 순서 · 복제 · 지우기 · 발표 (파워포인트 왼쪽 칸처럼)'} aria-label="슬라이드 목록"><Presentation size={14} />{pages.length > 0 && <span className="board-ib-t">{pages.length}</span>}</button>
        <button type="button" className={`icon-btn board-ib board-toolsbtn${toolsOn ? ' on' : ''}`} onClick={() => toggleTools(!toolsOn)} aria-expanded={toolsOn} title={toolsOn ? '도구 줄 · 전체 보기 지도 접기' : '도구 — 페이지 · 내보내기 · 피그마 · 전체 보기 지도 펼치기'} aria-label="도구"><Wrench size={14} />{toolsOn ? <ChevronUp size={11} /> : <ChevronDown size={11} />}</button>
        {figmaSync && !readOnly && board && <button type="button" aria-label="피그마 연결" className={`icon-btn board-ib board-flinkbtn${Object.keys(linkPending).length ? ' pending' : ''}`} onClick={() => setLinksOpen(v => !v)} aria-expanded={linksOpen} title={links.length ? `이어 둔 피그마 페이지 ${links.length}개 — ${liveCount(links) ? `보드가 보이는 동안 ${PACE} 확인해 저절로 맞춤` : '피그마가 바뀌면 알림'}${Object.keys(linkPending).length ? ' (피그마가 바뀜)' : ''}` : '피그마 페이지를 이 보드에 이어 두고, 피그마가 바뀌면 보드를 맞춤'}><Figma size={14} />{links.length > 0 && <span className="board-ib-t">{links.length}</span>}{Object.values(bridge.status).some(s => s.live) ? <span className="board-flink-live">양방향</span> : liveCount(links) > 0 && <span className="board-flink-live">실시간</span>}{Object.keys(linkPending).length > 0 && <i className="board-flink-dot" aria-hidden="true" />}</button>}
        {!guest && board && <button type="button" className="icon-btn board-ib board-linkbtn" onClick={() => void copyLink()} title="주소 복사 — AI 에게 붙여 주면 이 보드를 찾아 고칩니다" aria-label="보드 주소 복사"><Link2 size={14} /></button>}
        {board && <button type="button" className={`icon-btn board-mapbtn${mapOn ? ' on' : ''}`} onClick={() => toggleMap(!mapOn)} title={mapOn ? '전체 보기 지도 숨기기' : '전체 보기 지도 — 보드 전체에서 지금 위치를 보고 눌러서 이동'} aria-label="전체 보기 지도" aria-pressed={mapOn}><MapIcon size={14} /></button>}
        {isFull && !phone && (navEdge > 0 || navHidden) && <button type="button" className="icon-btn board-navbtn" onClick={toggleNav} title={navHidden ? '왼쪽 메뉴 보이기' : '왼쪽 메뉴 숨기기 (최대 크기)'} aria-label={navHidden ? '왼쪽 메뉴 보이기' : '왼쪽 메뉴 숨기기'} aria-pressed={navHidden}>{navHidden ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}</button>}
        {!phone && <button type="button" className="icon-btn board-full" onClick={toggleFull} title={full ? '넓게 펼치기 끝' : '넓게 펼치기 (왼쪽 메뉴는 그대로)'} aria-label={full ? '넓게 펼치기 끝' : '넓게 펼치기'}>{full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}</button>}
        {headExtra}
        {embedded && onClose && <button type="button" className="icon-btn" onClick={onClose} title="보드 닫기" aria-label="보드 닫기"><X size={14} /></button>}
      </div>
      {selFrame && !readOnly && (() => {
        const cur = frameColors((ex.current?.getSceneElements() ?? []) as never as FEl[], selFrame)
        const sw = (kind: 'fill' | 'stroke', c: string) => (
          <button key={c} type="button" className={`board-sw${cur[kind] === c ? ' on' : ''}${c === 'transparent' ? ' none' : ''}`} style={c === 'transparent' ? undefined : { background: c }}
            title={c === 'transparent' ? '없음' : c} aria-label={`${kind === 'fill' ? '내부' : '선'} 색 ${c === 'transparent' ? '없음' : c}`} aria-pressed={cur[kind] === c} onClick={() => paintFrame({ [kind]: c })} />
        )
        const fr = ((ex.current?.getSceneElements() ?? []) as never as FEl[]).find(e => e.id === selFrame)
        const fw = Math.round(fr?.width ?? 0), fh = Math.round(fr?.height ?? 0)
        const section = !!fr && isSection(fr)
        return (
          <div className="board-frame-colors" role="group" aria-label="고른 프레임 배경 · 크기" data-tick={paintTick}>
            <span className="board-pages-label">{section ? '섹션' : '슬라이드'} 크기</span>
            <select value={sizeKey(fw, fh)} aria-label="크기 고르기" onChange={e => { const z = FRAME_SIZES.find(v => v.key === e.target.value); if (z) sizeFrame(z.w, z.h) }}>
              <option value="">직접 {fw}×{fh}</option>
              {FRAME_SIZES.map(z => <option key={z.key} value={z.key}>{z.label} {z.w}×{z.h}</option>)}
            </select>
            <input key={`w${selFrame}${fw}`} type="number" className="board-size-in" defaultValue={fw} min={100} max={8000} step={10} aria-label="가로" title="가로 (10 단위)" onBlur={e => sizeFrame(Number(e.target.value), fh)} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
            <span aria-hidden="true">×</span>
            <input key={`h${selFrame}${fh}`} type="number" className="board-size-in" defaultValue={fh} min={100} max={8000} step={10} aria-label="세로" title="세로 (10 단위)" onBlur={e => sizeFrame(fw, Number(e.target.value))} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
            {!section && pages.length > 1 && <button type="button" className="btn btn-outline btn-sm" onClick={() => sizeFrame(fw, fh, true)} title="모든 페이지를 이 크기로 맞추고 가지런히 놓음">모든 페이지에 적용</button>}
            <span className="board-pages-label">배경</span>
            {FRAME_FILLS.map(c => sw('fill', c))}
            <input type="color" className="board-sw-pick" value={/^#[0-9a-f]{6}$/i.test(cur.fill) ? cur.fill : '#ffffff'} title="내부 색 직접 고르기" aria-label="내부 색 직접 고르기" onChange={e => paintFrame({ fill: e.target.value })} />
            <span className="board-pages-label">선</span>
            {FRAME_STROKES.map(c => sw('stroke', c))}
            <input type="color" className="board-sw-pick" value={/^#[0-9a-f]{6}$/i.test(cur.stroke) ? cur.stroke : '#1e1e1e'} title="선 색 직접 고르기" aria-label="선 색 직접 고르기" onChange={e => paintFrame({ stroke: e.target.value })} />
          </div>
        )
      })()}
      {toolsOn && <div className="board-pages" role="group" aria-label="페이지 · 도구">
        <span className="board-pages-label">페이지</span>
        {pages.map((p, i) => <button key={p.id} type="button" className="board-page-chip" onClick={() => goPage(p.id)} title={`${pageLabel(p, i)} 로 이동`}><i>{i + 1}</i>{pageLabel(p, i)}</button>)}
        {!pages.length && <span className="board-pages-empty">아직 없음 — 페이지를 만들면 PDF · PPT 가 페이지마다 한 장으로 나옵니다</span>}
        {!readOnly && <>
          <button type="button" className="btn btn-outline btn-sm" onClick={tidy} disabled={!board || pages.length < 2} title="페이지를 지금 순서대로 한 줄 5장 · 같은 간격으로 가지런히 (안의 것도 함께 옮김)">가지런히 정렬</button>
          {!noImages && <button type="button" className="btn btn-outline btn-sm" onClick={() => pptIn.current?.click()} disabled={!board || !!busy} title="파워포인트(.pptx) 슬라이드를 페이지로 — 글 · 도형 · 사진을 고칠 수 있는 요소로"><FileUp size={13} /> {busy === 'PPT 읽는 중' ? busy : 'PPT 불러오기'}</button>}
          {!noImages && <button type="button" className="btn btn-outline btn-sm" onClick={() => pdfIn.current?.click()} disabled={!board || !!busy} title="PDF 쪽마다 슬라이드 한 장 — 쪽 그림을 바탕으로 깔고 그 위에 글 · 도형을 얹어 고침"><FileUp size={13} /> {busy.startsWith('PDF 읽는 중') ? busy : 'PDF 불러오기'}</button>}
        </>}
        <span className="board-pages-gap" />
        {figma && !readOnly && <button type="button" className="btn btn-outline btn-sm" onClick={() => setFigmaOpen(true)} disabled={!board} title="피그마 주소나 연결한 파일의 프레임을 수정 가능한 요소로 불러오기"><Figma size={13} /> 피그마 불러오기</button>}
        {!guest && <span className="board-tofigma">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setToFigma(v => !v)} disabled={!board} aria-expanded={toFigma} title="보드(또는 고른 요소)를 피그마로"><Upload size={13} /> 피그마로 내보내기</button>
          {toFigma && (
            <span className="board-tofigma-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => void copyForFigma()}><Copy size={13} /> 복사 → 피그마에 붙여 넣기<small>글 · 도형 · 선이 고칠 수 있는 층으로</small></button>
              <button type="button" role="menuitem" onClick={() => void downloadSvg()}><Download size={13} /> SVG 파일로 받기<small>피그마 캔버스에 끌어다 놓기</small></button>
              <small className="board-tofigma-note">요소를 골라 두면 고른 것만, 아니면 보드 전체 · 피그마 원본 파일에 바로 쓰는 것은 피그마가 막아 둠</small>
            </span>
          )}
        </span>}
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void downloadPng()} disabled={!board} title={sel.ids.length || selFrame ? '고른 것만 그림으로 (바탕 없이)' : '보드 전체를 그림으로'}><Download size={13} /> {sel.ids.length || selFrame ? '고른 것 PNG' : 'PNG'}</button>
        <select value={pngScale} onChange={e => setPngScale(Number(e.target.value))} aria-label="PNG 크기" title="PNG 크기">{[1, 2, 3].map(k => <option key={k} value={k}>{k}배</option>)}</select>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void downloadPdf()} disabled={!board} title="프레임마다 한 쪽 (프레임이 없으면 보드 전체 한 쪽)"><FileDown size={13} /> PDF</button>
        {saveToDrive && <button type="button" className="btn btn-outline btn-sm" onClick={() => void saveDrive()} disabled={!board?.project_id || !!busy} title={board?.project_id ? '이 보드를 PDF 로 만들어 프로젝트 드라이브에 새 파일로 저장 (수신방 · 프로젝트 폴더에 바로가기)' : '공통 보드는 프로젝트 드라이브가 없습니다 — 프로젝트 보드에서 저장하세요'}><FolderUp size={13} /> {busy === '드라이브에 저장 중' ? busy : '드라이브에 저장'}</button>}
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void downloadPptx()} disabled={!board || !!busy} title="페이지마다 슬라이드 한 장 · 글은 파워포인트에서 고칠 수 있음"><Presentation size={13} /> {busy === 'PPT 만드는 중' ? busy : 'PPT'}</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void downloadDoc('docx')} disabled={!board || !!busy} title="슬라이드의 글을 워드(docx)로 · 한글에서도 열림 · 도형 · 사진은 빠짐"><FileDown size={13} /> {busy === '워드 만드는 중' ? busy : '워드'}</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void downloadDoc('hwpx')} disabled={!board || !!busy} title="슬라이드의 글을 한글(hwpx)로 · 도형 · 사진은 빠짐"><FileDown size={13} /> {busy === '한글 만드는 중' ? busy : '한글'}</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void downloadDoc('xlsx')} disabled={!board || !!busy} title="슬라이드마다 시트 한 장 · ‘|’ 로 나눈 줄은 칸으로"><FileDown size={13} /> {busy === '엑셀 만드는 중' ? busy : '엑셀'}</button>
      </div>}
      <input ref={pptIn} type="file" accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" hidden onChange={e => void importPptx(e.target.files?.[0])} />
      <input ref={pdfIn} type="file" accept=".pdf,application/pdf" hidden onChange={e => void importPdf(e.target.files?.[0])} />
      <input ref={anyIn} type="file" multiple hidden onChange={e => void importFiles([...(e.target.files ?? [])])} />
      {meetMounted && board && !readOnly && !guest && <BoardMeeting boardId={board.id} projectId={board.project_id ?? null} boardTitle={board.title} source={meeting} hidden={!meetOpen} onClose={() => setMeetOpen(false)} onLive={setRecLive} onSlides={specs => insertSlides(specs, 'slide', 'end')} onNote={notes ? d => { setNoteDraft(d); openSide('notes') } : undefined} toast={toast} />}
      {insertOpen && !readOnly && <SlideInsert defaultKind={pageKind} hasCurrent={pages.length > 0} onClose={() => setInsertOpen(false)} onInsert={(specs, kind, after) => void insertSlides(specs, kind, after)} />}
      {present !== null && <SlidePresent count={presentList.current.length} start={present} render={renderPresent} onClose={closePresent} />}
      {linksOpen && board && figmaSync && !readOnly && <BoardFigmaLinks links={links} pending={linkPending} busy={linkBusy} outline={figmaSync.outline}
        onAdd={p => void addLink(p)} bridge={api.openBridge && !guest ? bridge.status : undefined}
        onBridge={(l, on) => bridge.turn(l.stamp, on)} onPush={l => bridge.act(l.stamp, 'push')} seen={linkSeen} undo={linkUndo} onCompare={compareLink} onApply={applyCompare} onCompareEnd={closeCompare} onUndo={undoCompare} onPlugin={async () => { const a = document.createElement('a'); a.href = URL.createObjectURL(await pluginZip()); a.download = '위클리보드_피그마플러그인.zip'; a.click(); window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000) }}
        onSync={l => { if (bridge.live(l.stamp)) bridge.act(l.stamp, 'again'); else void runSync(l) }} onAuto={(l, on) => void saveLinks(linksRef.current.map(v => (v.stamp === l.stamp ? { ...v, auto: on } : v)))}
        onRemove={(l, w) => void removeLink(l, w)} onClose={() => { closeCompare(); setLinksOpen(false) }} />}
      {figmaOpen && board && figma?.({ projectId: board.project_id, links, onOpenLinks: figmaSync && !readOnly ? () => { setFigmaOpen(false); setLinksOpen(true) } : undefined, onClose: () => setFigmaOpen(false), onPick: p => { setFigmaOpen(false); addFigma(p) }, onContent: c => { setFigmaOpen(false); void addFigmaContent(c) } })}
      <div className={`board-main${notesWide ? ' notes-wide' : ''}`}>
      <div className={`board-canvas fig${moreStyle ? " fig-more" : ""}${sel.ids.length > 0 && !readOnly ? " fig-sel" : ""}${designOn && initial && !readOnly ? " has-design" : slidesShown && initial ? " has-slides" : ""}`}
        onDropCapture={e => {
          // 보드에 파일을 끌어다 놓으면 슬라이드로 (사진만 놓을 때는 그 자리에 그림으로 — 원래 동작)
          const files = [...(e.dataTransfer?.files ?? [])]
          if (noImages && files.length) { e.preventDefault(); e.stopPropagation(); toast(NO_IMAGES); return }
          if (readOnly || !files.length || files.every(f => slideFileKind(f.name, f.type) === 'image')) return
          e.preventDefault(); e.stopPropagation()
          void importFiles(files)
        }}>
        {initial && designOn && !readOnly && <Suspense fallback={<aside className="slide-panel"><p className="slide-empty" role="status">디자인 칸을 여는 중입니다.</p></aside>}>
          <BoardDesign x={() => ex.current} page={currentPage} goPage={goPage} toast={toast} selIds={sel.ids} selKey={sel.key} source={design} styles={styles} onStyles={loadStyles} onStyleSync={applyStyle} editSel={fn => { editSel(fn); setPaintTick(t => t + 1) }} pageFrame={selFrame} onSaveTemplate={design?.saveTemplate ? savePageTemplate : undefined} onClose={() => setDesignOn(false)} /></Suspense>}
        {initial && slidesShown && leftTab === 'layers' && <BoardLayers groups={layerGroups((ex.current?.getSceneElements() ?? []) as never as YEl[])} selected={selFrame ? [...sel.ids, selFrame] : sel.ids} readOnly={readOnly}
          onSelect={selectLayer} onGo={goPage} onLock={(lid, on) => patchScene(els => setLocked(els, lid, on))} onMove={(lid, dir) => patchScene(els => moveLayer(els, lid, dir))} onDrop={(lid, t) => patchScene(els => moveLayerTo(els, lid, t))} onHide={(lid, on) => patchScene(els => setHidden(els, lid, on))}
          onFind={q => { const h = textHits((ex.current?.getSceneElements() ?? []) as never as YEl[], q); return { roots: h.map(v => v.root), n: h.reduce((a, v) => a + v.n, 0) } }} onReplace={replaceText}
          onRename={(lid, name) => patchScene(els => renameLayer(els, lid, name))} onSlides={() => pickLeft('slides')} onClose={() => toggleSlides(false)} />}
        {initial && slidesShown && leftTab === 'slides' && <SlidePanel onLayers={() => pickLeft('layers')} pages={pages} current={selFrame && pages.some(p => p.id === selFrame) ? selFrame : lastPage.current} readOnly={readOnly} busy={busy}
          onGo={goPage} onMove={reorder} onDuplicate={duplicatePage} onDelete={deletePage} onNew={() => setInsertOpen(true)} onText={addTextBox}
          onFiles={noImages ? undefined : () => anyIn.current?.click()} onPresent={startPresent} onClose={() => toggleSlides(false)} thumb={thumbOf} />}
        {initial ? (
          <Excalidraw
            excalidrawAPI={a => { ex.current = a; void installBoardFonts() }}
            initialData={{ elements: initial.elements as never, files: Object.fromEntries(initial.files.map(f => [f.id, f])) as never, appState: { viewBackgroundColor: CANVAS_BG, currentItemFontFamily: BOARD_FONT.regular }, scrollToContent: true }}
            onChange={(els, app, files) => onChange(els, app as never, files as never)}
            onPointerUpdate={p => room.current?.move(p.pointer.x, p.pointer.y)}
            langCode="ko-KR"
            theme="light"
            isCollaborating={others.length > 0}
            viewModeEnabled={readOnly}
            validateEmbeddable={EMBED_OK}
            UIOptions={{ canvasActions: { saveToActiveFile: false, toggleTheme: false }, tools: { image: !noImages } }}
          >
            {/* 라이브러리는 오른쪽 위 단추 대신 왼쪽 메뉴 안에 (2026-11-29 대표 지시) */}
            <MainMenu>
              <MainMenu.Item icon={<LibraryBig size={14} />} onSelect={() => ex.current?.toggleSidebar({ name: 'default', tab: 'library' })}>라이브러리</MainMenu.Item>
              <MainMenu.Separator />
              {!guest && <MainMenu.DefaultItems.LoadScene />}
              <MainMenu.DefaultItems.Export />
              <MainMenu.DefaultItems.SaveAsImage />
              <MainMenu.DefaultItems.SearchMenu />
              <MainMenu.DefaultItems.Help />
              {!guest && <MainMenu.DefaultItems.ClearCanvas />}
              <MainMenu.Separator />
              <MainMenu.DefaultItems.ChangeCanvasBackground />
            </MainMenu>
          </Excalidraw>
        ) : <p className="board-msg" role="status">보드를 불러오는 중입니다.</p>}
        {initial && !readOnly && sel.ids.length > 0 && <BoardPropsPanel all={(ex.current?.getSceneElements() ?? []) as never as PEl[]} ids={sel.ids} selKey={`${sel.key}:${paintTick}`} frame={selFrame ? ((ex.current?.getSceneElements() ?? []) as never as PEl[]).find(e => e.id === selFrame) : undefined} edit={fn => { editSel(fn); setPaintTick(t => t + 1) }} onWrap={wrapSel} styles={styles} more={moreStyle} onMore={() => setMoreStyle(v => !v)} />}
        {/* 휴대폰: 슬라이드 목록이 없으므로 앞 · 다음으로 한 장씩 넘겨 봄 (2026-12-19) */}
        {phone && initial && pages.length > 1 && (() => {
          const i = Math.max(0, pages.findIndex(p => p.id === pageAt))
          return (
            <div className="board-pager" role="group" aria-label="슬라이드 넘기기">
              <button type="button" className="board-pager-btn" onClick={() => goPage(pages[Math.max(0, i - 1)].id)} disabled={i === 0} title="앞 슬라이드" aria-label="앞 슬라이드"><ChevronLeft size={16} /></button>
              <span>{i + 1} / {pages.length}</span>
              <button type="button" className="board-pager-btn" onClick={() => goPage(pages[Math.min(pages.length - 1, i + 1)].id)} disabled={i === pages.length - 1} title="다음 슬라이드" aria-label="다음 슬라이드"><ChevronRight size={16} /></button>
            </div>
          )
        })()}
        {initial && mapOn && <BoardMinimap source={mapSource} onHide={() => toggleMap(false)} size={mapSize} onSize={sizeMap} />}
      </div>
      {out?.side}
      {talk && board && initial && !guest && talk({ boardId: board.id, canvas: talkCanvas, host: canvasBox, open: talkOn, onOpen: openTalk, onCount: setTalkN })}
      {histOn && history && board && !guest && history({ itemId: board.id, what: '보드', before: saveNow, after: pullNow, show: drawScene, onClose: () => setHistOn(false) })}
      {notesOn && notes && board && !guest && notes({ boardId: board.id, projectId: board.project_id ?? null, boardTitle: board.title, draft: noteDraft, onDraftUsed: () => setNoteDraft(null), onStickies: addStickies, wide: notesWide, onWide: () => setNotesWide(v => !v), onClose: () => setNotesOn(false) })}
      </div>
    </div>
  )
}
