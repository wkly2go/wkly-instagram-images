/**
 * PC 설치 프로그램(WKLY 인트라넷 앱)과 주고받기
 *  - 설치 프로그램은 이 웹을 그대로 띄우고, preload 로 window.wklyDesktop 을 넣어 준다
 *  - 접속 경로: 설치 프로그램(desktop) · 휴대폰(mobile) · 그 밖의 브라우저(web)
 */
export interface DesktopBridge {
  version: string
  platform: string
  /** v1.2+: 이 컴퓨터의 기기 ID (회사 PC 출근 확인) */
  deviceId?: string
  /** 로그인 상태를 알려 주면, 로그인 전에는 창을 못 닫고 맨 위에 고정 */
  setAuth(loggedIn: boolean): void
  /** 컴퓨터를 1시간 안 쓰거나 화면 잠금 · 절전이면 호출됨 */
  onLock(cb: () => void): () => void
  /** v1.1+: 인트라넷 화면 안 칸에 구글 등 웹 페이지를 띄움 */
  searchOpen?(url: string, rect: { x: number; y: number; width: number; height: number }): void
  searchBounds?(rect: { x: number; y: number; width: number; height: number }): void
  searchNav?(action: 'back' | 'forward' | 'external'): void
  searchClose?(): void
  /** v1.5+: 검색 칸 글자 배율 (0.5 ~ 1.5) */
  searchZoom?(z: number): void
  /** v1.4+: PC 프로그램 새 버전 준비 여부 · 다시 시작해 설치 */
  updateState?(): { ready: boolean; version: string | null }
  onUpdate?(cb: (st: { ready: boolean; version: string | null }) => void): () => void
  installUpdate?(): void
  /** v1.30+: 내 비서의 PC 요청을 이 컴퓨터에서 실행 (PC 가 허용을 물음) */
  pcRun?(cmd: { kind: string; args: Record<string, unknown> }): Promise<{ ok: boolean; text?: string; image?: string; denied?: boolean }>
  /** v1.31+: 인쇄 창 없이 이 컴퓨터의 기본 프린터로 바로 출력 (문서 HTML 또는 PDF · 사진 파일) */
  printNow?(job: { html?: string; bytes?: ArrayBuffer; type?: string; name?: string }): Promise<{ ok: boolean; text?: string }>
}

declare global {
  interface Window {
    wklyDesktop?: DesktopBridge
  }
}

export const desktop = (): DesktopBridge | null => (typeof window !== 'undefined' && window.wklyDesktop) || null
export const isDesktopApp = () => !!desktop()

export type AccessSource = 'desktop' | 'web' | 'mobile'

export function accessSource(): AccessSource {
  if (isDesktopApp()) return 'desktop'
  const ua = navigator.userAgent
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua))) return 'mobile'
  return 'web'
}

export const SOURCE_LABEL: Record<AccessSource, string> = { desktop: 'PC 프로그램', web: '브라우저', mobile: '휴대폰' }

/** 설치 파일 (Supabase 공개 보관함 desktop-releases 의 latest/ · 릴리스 때 desktop.yml 이 새 버전으로 바꿈 · 2026-11-18 저장소 비공개 대비) */
const RELEASES = 'https://hophgcpszenrvchvbkav.supabase.co/storage/v1/object/public/desktop-releases/latest'
export const DOWNLOADS = {
  windows: `${RELEASES}/WKLY-Intranet-Setup.exe`,
  mac: `${RELEASES}/WKLY-Intranet.dmg`,
}
