import { inQuickWindow } from '../lib/pip'
import { installDevice, type InstallDevice } from '../lib/installDevice'
import { useEffect, useState } from 'react'
import { Smartphone, X } from 'lucide-react'

interface InstallEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}
const KEY = 'wkly-install-dismissed-v2'
const read = () => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Chrome 이 '앱 설치' 를 허락하면 오는 신호: 화면이 뜨기 전에 올 수 있어 시작 때부터 잡아 둠 */
let installEvt: InstallEvent | null = null
const installSubs = new Set<() => void>()
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault()
    installEvt = e as InstallEvent
    installSubs.forEach(f => f())
  })
  window.addEventListener('appinstalled', () => {
    installEvt = null
    installSubs.forEach(f => f())
  })
}
function useInstallEvt() {
  const [, tick] = useState(0)
  useEffect(() => {
    const f = () => tick(n => n + 1)
    installSubs.add(f)
    return () => void installSubs.delete(f)
  }, [])
  return installEvt
}

// APK 는 Supabase 공개 보관함 (2026-11-18 · 저장소 비공개 준비 · android.yml 이 릴리스와 함께 올림)
export const APK_URL = 'https://hophgcpszenrvchvbkav.supabase.co/storage/v1/object/public/public-data/android/wkly-erp.apk'
export const IOS_PROFILE_URL = '/wkly-erp.mobileconfig'

/**
 * 휴대폰 앱 내려받기 (대표 지시 2026-11-04 "두 개 버전 만들어서 인트라넷 메인에 다운받을 수 있게")
 *  - 갤럭시(안드로이드): APK · 아이폰: 설치 프로파일(웹 클립)
 *  - PC: 두 버전 QR (휴대폰 카메라로 찍어 받기) · 휴대폰: 내 기기에 맞는 버튼을 먼저
 *  - 앱으로 열었을 때(설치 후)는 보이지 않음 · 닫으면 이 기기에서 숨김 (사이드바 '휴대폰 앱'으로 다시)
 */
export function InstallCard() {
  const [evt, setEvt] = useState<InstallEvent | null>(null)
  const [hidden, setHidden] = useState(read())
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
  // iPadOS 는 맥으로 보고하므로 터치 지점 수로 구분
  const ipad = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1
  const ios = ipad || /iPhone|iPad/i.test(navigator.userAgent)
  const android = /Android/i.test(navigator.userAgent)
  const mobile = ios || android
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault()
      setEvt(e as InstallEvent)
    }
    window.addEventListener('beforeinstallprompt', on)
    return () => window.removeEventListener('beforeinstallprompt', on)
  }, [])
  if (hidden || standalone || inQuickWindow()) return null
  const close = () => {
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      /* 저장 안 돼도 이번만 숨김 */
    }
    setHidden(true)
  }
  const androidBox = (
    <div className="app-dl" key="android">
      <b className="app-dl-name">갤럭시 · 안드로이드</b>
      {!mobile && <img src="/qr-android.svg" alt="갤럭시 앱 QR" className="app-dl-qr" />}
      <a className="btn btn-blue" href={APK_URL} style={{ textDecoration: 'none' }}>
        갤럭시 앱 받기
      </a>
      <span className="t-cap">받은 파일 열기 › 설치 (처음이면 '출처를 알 수 없는 앱' 허용)</span>
      {evt && (
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={async () => {
            await evt.prompt()
            setEvt(null)
          }}
        >
          Chrome 으로 바로 설치
        </button>
      )}
    </div>
  )
  const iosBox = (
    <div className="app-dl" key="ios">
      <b className="app-dl-name">아이폰 · 아이패드</b>
      {!mobile && <img src="/qr-iphone.svg" alt="아이폰 앱 QR" className="app-dl-qr" />}
      <a className="btn btn-blue" href={IOS_PROFILE_URL} style={{ textDecoration: 'none' }}>
        아이폰 앱 받기
      </a>
      <span className="t-cap">Safari 에서 받기 › 허용 › 설정 › 프로파일이 다운로드됨 › 설치</span>
    </div>
  )
  return (
    <section className="install-card" aria-label="휴대폰 앱 받기">
      <div className="install-head">
        <Smartphone size={16} />
        <b className="grow">휴대폰 앱 받기</b>
        <a href="/install.html" target="_blank" rel="noreferrer" className="t-cap">
          자세한 설치 방법 ›
        </a>
        <button type="button" className="icon-btn" onClick={close} aria-label="닫기" title="이 기기에서 숨기기">
          <X size={14} />
        </button>
      </div>
      {!mobile && <span className="t-cap">휴대폰 카메라로 QR 을 찍으면 바로 받습니다. 화면 · 기능은 인트라넷과 같고, 새 기능은 앱을 다시 받지 않아도 자동으로 반영됩니다.</span>}
      <div className="app-dl-row">{ios ? [iosBox, androidBox] : [androidBox, iosBox]}</div>
    </section>
  )
}

/**
 * 휴대폰 홈 맨 위 한 줄 (대표 지시 2026-11-04 "클릭만 해도 다운받을 수 있게 · 최상단" → "갤럭시도 웹 버전으로")
 *  - 갤럭시: 웹 앱(홈 화면에 추가) — 인트라넷 화면 그대로라 새 기능이 바로 반영됨
 *    Chrome 이 허락하면 버튼 한 번에 설치 창, 아니면 메뉴 위치 안내 · 예전 APK 는 작은 링크
 *  - 아이폰: 설치 프로파일(웹 클립) · 앱으로 열었으면(설치 후) 보이지 않음
 */
export function MobileAppBar() {
  const [hidden, setHidden] = useState(read())
  const [help, setHelp] = useState(false)
  const evt = useInstallEvt()
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
  const ipad = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1
  const ios = ipad || /iPhone|iPad/i.test(navigator.userAgent)
  const samsung = /SamsungBrowser/i.test(navigator.userAgent)
  if (hidden || standalone || inQuickWindow()) return null
  const close = () => {
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      /* 이번만 숨김 */
    }
    setHidden(true)
  }
  const androidTap = async () => {
    if (evt) {
      await evt.prompt()
      installEvt = null
      return
    }
    setHelp(h => !h)
  }
  return (
    <div className="m-appbar-wrap">
      <div className="m-appbar" role="region" aria-label="휴대폰 앱 설치">
        {ios ? (
          <a className="m-appbar-btn" href={IOS_PROFILE_URL}>
            <Smartphone size={18} />
            <span>
              <b>{ipad || /iPad/i.test(navigator.userAgent) ? '아이패드' : '아이폰'} 앱 설치</b>
              <small>누른 뒤 설정 › 프로파일이 다운로드됨 › 설치</small>
            </span>
          </a>
        ) : (
          <button type="button" className="m-appbar-btn" onClick={() => void androidTap()}>
            <Smartphone size={18} />
            <span>
              <b>갤럭시 홈 화면에 앱 추가</b>
              <small>{evt ? '누르면 바로 설치 · 새 기능 자동 반영' : '웹 앱 · 새 기능이 바로 반영됩니다'}</small>
            </span>
          </button>
        )}
        <a className="m-appbar-alt" href={ios ? '/install.html#android' : IOS_PROFILE_URL}>
          {ios ? '갤럭시용' : '아이폰용'}
        </a>
        <button type="button" className="m-appbar-x" onClick={close} aria-label="닫기">
          <X size={16} />
        </button>
      </div>
      {help && !ios && (
        <div className="m-appbar-help" role="note">
          {samsung ? (
            <span>
              삼성 인터넷: 아래 <b>≡</b> 메뉴 › <b>현재 페이지 추가</b> › <b>홈 화면</b>
            </span>
          ) : (
            <span>
              Chrome: 오른쪽 위 <b>⋮</b> 메뉴 › <b>홈 화면에 추가</b> (또는 <b>앱 설치</b>) › <b>설치</b>
            </span>
          )}
          <a href={APK_URL}>예전 앱 파일(APK)</a>
        </div>
      )}
    </div>
  )
}

const DEVICE_NAME: Record<InstallDevice, string> = {
  ipad: '아이패드',
  iphone: '아이폰',
  'android-tablet': '태블릿',
  android: '갤럭시',
  pc: 'PC',
}

/** 이 기기(터치 기기)에 앱을 설치할 수 있는 상태인가 · 앱으로 열었으면(설치 후) false */
export function installHere(): {
  device: InstallDevice
  name: string
  can: boolean
} {
  const device = installDevice(navigator.userAgent, navigator.maxTouchPoints || 0)
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
  return {
    device,
    name: DEVICE_NAME[device],
    can: device !== 'pc' && !standalone && !inQuickWindow(),
  }
}

/**
 * 이 기기에 바로 설치하는 단추 · 순서 (2026-12-14 대표 '앱설치 없어')
 *  - 위쪽 바 '앱 설치' 창과 아래 메뉴 '더보기 › 앱 설치' 가 같이 씀 — 화면 폭 · 닫기 여부와 상관없이 설치할 길이 늘 있게
 */
export function InstallSteps() {
  const evt = useInstallEvt()
  const { device, name } = installHere()
  const apple = device === 'ipad' || device === 'iphone'
  // 설치 프로파일은 Safari 에서만 받아짐 (아이패드 Chrome · 네이버 앱은 '공유 › 홈 화면에 추가')
  const safari = apple && !/CriOS|FxiOS|EdgiOS|NAVER|KAKAOTALK/i.test(navigator.userAgent)
  // 아이패드 · 아이폰 크롬 (2026-12-14 대표 '크롬도 설치 만들어'): 크롬은 설치 파일을 못 받으므로 Safari 로 바로 넘기는 단추(iOS 17 이상) + 크롬 공유 메뉴
  const chrome = apple && /CriOS/i.test(navigator.userAgent)
  return (
    <>
      <p className="top-app-lead">{name} 홈 화면에 WKLY DESK 앱 설치</p>
      {apple ? (
        <>
          {safari && (
            <a className="btn btn-blue top-app-go" href={IOS_PROFILE_URL}>
              {name} 앱 설치 파일 받기
            </a>
          )}
          <ol className="top-app-steps">
            {safari ? (
              <>
                <li>
                  위 단추 › <b>허용</b>
                </li>
                <li>
                  <b>설정</b> 앱 › <b>프로파일이 다운로드됨</b> › <b>설치</b>
                </li>
                <li>홈 화면에 WKLY DESK 아이콘이 생깁니다</li>
              </>
            ) : chrome ? (
              <>
                <li>
                  크롬: {device === 'ipad' ? <>주소창 오른쪽 <b>공유</b> 단추</> : <>아래 <b>⋯</b> 메뉴 › <b>공유</b></>} › <b>홈 화면에 추가</b> › <b>추가</b>
                </li>
                <li>
                  설치 파일로 받으려면 아래 단추 (Safari 로 열림)
                </li>
              </>
            ) : (
              <li>설치 파일은 Safari 에서만 받아집니다. 이 브라우저에서는 아래 방법을 쓰세요.</li>
            )}
          </ol>
          {chrome && (
            <a className="btn btn-blue top-app-go" href={'x-safari-' + window.location.origin + IOS_PROFILE_URL}>
              Safari 로 열어 설치 파일 받기
            </a>
          )}
          {!chrome && (
            <p className="top-app-or">
              또는 {device === 'ipad' ? '주소창 오른쪽' : '화면 아래'} <b>공유</b> 단추 › <b>홈 화면에 추가</b> › <b>추가</b>
              <span>알림(채팅 · 결재)은 이 방법으로 설치한 아이콘에서 가장 확실하게 옵니다.</span>
            </p>
          )}
        </>
      ) : (
        <>
          {evt && (
            <button
              type="button"
              className="btn btn-blue top-app-go"
              onClick={async () => {
                await evt.prompt()
                installEvt = null
              }}
            >
              {name}에 앱 설치
            </button>
          )}
          <ol className="top-app-steps">
            <li>
              Chrome 오른쪽 위 <b>⋮</b> 메뉴 › <b>홈 화면에 추가</b> (또는 <b>앱 설치</b>)
            </li>
            <li>
              삼성 인터넷: <b>≡</b> 메뉴 › <b>현재 페이지 추가</b> › <b>홈 화면</b>
            </li>
          </ol>
        </>
      )}
      <a href="/install.html" target="_blank" rel="noreferrer" className="top-app-help">
        설치 방법 보기 ›
      </a>
    </>
  )
}

/**
 * PC 위쪽 바 검색창 옆 '휴대폰 앱' 버튼 (대표 지시 2026-11-04)
 *  - 누르면 갤럭시 · 아이폰 QR 두 개가 나옴: 휴대폰 카메라로 찍으면 바로 받기
 *  - QR 아래 링크로 이 PC 에서 직접 받을 수도 있음
 *  - 아이패드 · 태블릿 (대표 지시 2026-12-14 '아이패드 설치 가능하게 만들어'): 화면이 넓어 PC 화면이 뜨는데
 *    자기 화면의 QR 은 찍을 수 없으므로, 이 기기에 바로 설치하는 단추와 순서를 보여 줌 · 앱으로 열었으면 숨김
 */
export function TopAppButton() {
  const { device, name, can } = installHere()
  if (device !== 'pc') {
    if (!can) return null
    return (
      <details className="top-app top-app-here">
        <summary className="quick-btn" title={`${name}에 앱 설치`}>
          <Smartphone size={14} /> <span className="top-app-label">앱 설치</span>
        </summary>
        <div className="top-app-pop" role="dialog" aria-label={`${name}에 앱 설치`}>
          <InstallSteps />
        </div>
      </details>
    )
  }
  return (
    <details className="top-app">
      <summary className="quick-btn" title="휴대폰 앱 내려받기 · 이 PC 에 앱으로 설치">
        <Smartphone size={14} /> <span className="top-app-label">휴대폰 앱</span>
      </summary>
      <div className="top-app-pop" role="dialog" aria-label="휴대폰 앱 받기">
        <PcChromeInstall />
        <p className="top-app-lead">휴대폰 카메라로 QR 을 찍으면 바로 받습니다</p>
        <div className="top-app-qrs">
          <div className="top-app-qr">
            <img src="/qr-android.svg" alt="갤럭시 앱 QR" width={132} height={132} />
            <b>갤럭시 · 안드로이드</b>
            <a href="/install.html#android" target="_blank" rel="noreferrer">
              웹 앱 설치 방법
            </a>
          </div>
          <div className="top-app-qr">
            <img src="/qr-iphone.svg" alt="아이폰 앱 QR" width={132} height={132} />
            <b>아이폰 · 아이패드</b>
            <a href={IOS_PROFILE_URL}>설치 파일 받기 (Safari)</a>
          </div>
        </div>
        <a href="/install.html" target="_blank" rel="noreferrer" className="top-app-help">
          설치 방법 보기 ›
        </a>
      </div>
    </details>
  )
}

/**
 * PC 크롬 · 엣지에서 이 PC 에 앱으로 설치 (2026-12-14 대표 '크롬도 설치 만들어')
 *  - 크롬이 설치를 허락하면(beforeinstallprompt) 단추 한 번 · 아니면 주소창 설치 아이콘 안내
 *  - 이미 앱으로 열었거나 PC 프로그램(Electron)이면 보이지 않음
 */
function PcChromeInstall() {
  const evt = useInstallEvt()
  const ua = navigator.userAgent
  const chromium = /Chrome\//.test(ua) && !/OPR\//.test(ua)
  const edge = /Edg\//.test(ua)
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches
  const electron = /Electron\//.test(ua) || !!(window as unknown as { wklyDesktop?: unknown }).wklyDesktop
  if (standalone || electron || !chromium) return null
  const name = edge ? '엣지' : '크롬'
  return (
    <div className="top-app-pc">
      <p className="top-app-lead">이 PC 의 {name}에 앱으로 설치</p>
      {evt ? (
        <button
          type="button"
          className="btn btn-blue top-app-go"
          onClick={async () => {
            await evt.prompt()
            installEvt = null
          }}
        >
          이 PC 에 앱으로 설치
        </button>
      ) : (
        <p className="top-app-or">
          주소창 오른쪽 <b>설치</b> 아이콘(화면에 ↓ 표시) › <b>설치</b>
          <span>
            아이콘이 없으면 {name} 오른쪽 위 <b>{edge ? '⋯' : '⋮'}</b> 메뉴 › {edge ? <b>앱 › 이 사이트를 앱으로 설치</b> : <b>전송, 저장, 공유 › 페이지를 앱으로 설치</b>}
          </span>
        </p>
      )}
    </div>
  )
}
