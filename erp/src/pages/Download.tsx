import { DOWNLOADS, desktop } from '../lib/desktop'
import { Link } from '../lib/router'
import { LogoTile } from '../components/Shell'

const INSTALL_LINE = {
  mac: `curl -fsSL ${window.location.origin}/install-mac.sh | bash`,
  windows: `irm ${window.location.origin}/install-win.ps1 | iex`,
}

const isMac = typeof navigator !== 'undefined' && /Macintosh|Mac OS X/.test(navigator.userAgent)

/** PC 설치 프로그램 내려받기 (로그인 전에도 열림) */
export default function Download() {
  const app = desktop()
  return (
    <div className="page">
      <div className="center-page grow">
        <div className="login download-card">
          <div className="inner">
            <LogoTile />
            <h1 className="t-title" style={{ textAlign: 'center', margin: 0 }}>
              PC 프로그램 내려받기
            </h1>
            {app ? (
              <p className="t-small" style={{ textAlign: 'center', margin: 0 }}>
                지금 PC 프로그램(버전 {app.version})으로 접속 중입니다. 새 버전은 저절로 받아 두었다가, 로그인 화면에서 잠시 쉴 때나 프로그램을 끌 때 설치됩니다 (윈도우 · 맥 모두, 맥은 1.4 부터). 위에 '지금 다시 시작' 띠가 뜨면 바로 바꿀 수도 있어요.
              </p>
            ) : (
              <p className="t-small" style={{ textAlign: 'center', margin: 0 }}>
                회사 컴퓨터에는 PC 프로그램을 설치하세요. <b>출근 기록은 PC 프로그램으로 로그인할 때 남습니다.</b>
              </p>
            )}
            <div className="col gap-6">
              <a className={`btn ${isMac ? 'btn-outline' : 'btn-blue'} btn-block`} href={DOWNLOADS.windows}>
                윈도우용 내려받기 (.exe)
              </a>
              <a className={`btn ${isMac ? 'btn-blue' : 'btn-outline'} btn-block`} href={DOWNLOADS.mac}>
                맥용 내려받기 (.dmg)
              </a>
            </div>

            <div className="col gap-6">
              <span className="t-bodyb">
                설치 방법
              </span>
              <ol className="guide-steps">
                <li>
                  <b>윈도우</b>: 내려받은 파일을 실행합니다. '알 수 없는 게시자' · 'PC 보호' 창이 뜨면 <b>추가 정보 › 실행</b>을 누르세요.
                </li>
                <li>
                  <b>맥</b>: .dmg를 열고 WKLY 아이콘을 <b>응용 프로그램</b> 폴더로 끌어 놓습니다. 처음 열 때 막히면 <b>시스템 설정 › 개인정보 보호 및 보안</b> 아래쪽의 <b>그래도 열기</b>를 누르세요.
                </li>
                <li>회사 계정으로 로그인하면 끝입니다. 다음부터는 컴퓨터를 켜면 자동으로 열립니다.</li>
              </ol>
            </div>

            <div className="col gap-6">
              <span className="t-bodyb">설치가 막힐 때 — 한 줄 설치</span>
              <p className="t-small" style={{ margin: 0 }}>
                '손상되었습니다' · '확인되지 않은 개발자' · 'PC 보호' 창 때문에 설치가 안 되면 아래 한 줄을 복사해 붙여 넣으세요. 받기 · 설치 · 실행까지 저절로 됩니다.
              </p>
              {([
                ['맥', '터미널(Spotlight 에서 "터미널")을 열고 붙여 넣은 뒤 Enter', INSTALL_LINE.mac],
                ['윈도우', '시작 단추를 오른쪽 클릭 › 터미널(또는 Windows PowerShell)을 열고 붙여 넣은 뒤 Enter', INSTALL_LINE.windows],
              ] as const).map(([os, how, line]) => (
                <div key={os} className="col gap-4">
                  <span className="t-small">
                    <b>{os}</b>: {how}
                  </span>
                  <div className="row gap-6">
                    <input className="input grow" readOnly value={line} onFocus={e => e.currentTarget.select()} aria-label={`${os} 한 줄 설치 명령`} style={{ fontFamily: 'var(--mono)' }} />
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void navigator.clipboard?.writeText(line)}>
                      복사
                    </button>
                  </div>
                </div>
              ))}
              <p className="t-small" style={{ margin: 0 }}>
                그래도 안 되면(회사 보안 프로그램이 막는 컴퓨터 등) 브라우저로 그대로 쓰고, 출근 기록이 필요하면 대표에게 '브라우저 출근 허용'을 요청하세요.
              </p>
            </div>

            <div className="col gap-6">
              <span className="t-bodyb">PC 프로그램 규칙</span>
              <ul className="guide-steps">
                <li>컴퓨터를 켜면 자동으로 열리고, 로그인하기 전에는 창을 닫을 수 없습니다.</li>
                <li>로그인은 그날만 유지됩니다. 다음 날에는 다시 로그인하세요.</li>
                <li>컴퓨터를 1시간 동안 쓰지 않거나 화면을 잠그면 인트라넷도 잠깁니다. 비밀번호를 넣으면 이어서 쓸 수 있습니다.</li>
                <li>X를 누르면 꺼지지 않고 오른쪽 아래(맥은 위쪽 메뉴 막대) 아이콘으로 숨습니다. 알림 · 소리는 계속 옵니다.</li>
                <li>휴대폰 · 브라우저 접속도 그대로 쓸 수 있지만, 근태에는 '외부 접속'으로 표시됩니다.</li>
              </ul>
            </div>

            <div className="col gap-6">
              <span className="t-bodyb">휴대폰 · 태블릿</span>
              <ul className="guide-steps">
                <li>
                  휴대폰 · 태블릿 브라우저로 <b>{window.location.host}</b> 에 접속해 로그인합니다. 아래쪽 메뉴(홈 · 결제 · 채팅 · 프로젝트 · 더보기)로 씁니다.
                </li>
                <li>
                  <b>아이폰 · 아이패드</b>: Safari <b>공유</b> 버튼 › <b>홈 화면에 추가</b>. <b>안드로이드 · 갤럭시 탭</b>: Chrome 메뉴(⋮) › <b>앱 설치</b>.
                </li>
                <li>홈 화면 아이콘으로 열면 앱처럼 전체 화면으로 열리고 알림을 받을 수 있습니다.</li>
              </ul>
            </div>

            <Link to="/" className="btn btn-ghost btn-sm" style={{ alignSelf: 'center' }}>
              인트라넷으로 돌아가기
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
