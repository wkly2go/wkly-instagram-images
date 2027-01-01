import { useState, type CSSProperties } from 'react'
import { Button, Field, Modal } from './ui'

const line = { paddingTop: 12, marginTop: 14, borderTop: '1px solid var(--fx-stroke)' } as CSSProperties

/** 구글 연결 창 — 개인 지메일은 일정 주소와 앱 비밀번호로, 회사 계정은 로그인으로.
 *  (2027-01-01 대표 화면 '액세스 차단됨: 조직 내에서만 사용' — 회사 구글 연결이 회사 계정만 받도록 등록돼 있어 개인 계정은 로그인 창이 막힘) */
export function GoogleLogin({ save, company, full, onClose }: { save: (v: { email: string; url: string; pass: string }) => Promise<void>; company: () => void; /** 관리자 — 메일까지 */ full: boolean; onClose: () => void }) {
  const [v, setV] = useState({ email: '', url: '', pass: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => { setV({ ...v, [k]: e.target.value }); setErr('') }
  const go = async () => {
    setBusy(true); setErr('')
    try { await save({ email: v.email.trim(), url: v.url.trim(), pass: v.pass.trim() }); onClose() } catch (e) { setErr(e instanceof Error ? e.message : '연결하지 못했습니다.') } finally { setBusy(false) }
  }
  const ready = !!v.url.trim() || (!!v.pass.trim() && !!v.email.trim())
  return (
    <Modal title={full ? '내 구글 메일 · 일정 연결' : '내 구글 일정 연결'} over onClose={onClose}
      actions={<Button onClick={() => void go()} disabled={busy || !ready}>{busy ? '확인 중…' : '개인 지메일 연결'}</Button>}>
      <div className="row wrap" style={{ gap: 8 }}>
        <span className="grow"><b>회사 구글 계정</b><br /><span className="t-cap">로그인하면 일정을 여기서 만들고 고칠 수 있습니다.</span></span>
        <Button size="sm" kind="outline" disabled={busy} onClick={company}>회사 계정으로 로그인</Button>
      </div>
      <div style={line}>
        <b>개인 지메일 (보기만)</b>{full && <span className="t-cap"> 일정과 메일 가운데 하나만 먼저 넣어도 됩니다.</span>}
        <div style={{ height: 8 }} />
        <Field label="지메일 주소"><input type="email" autoComplete="off" value={v.email} onChange={set('email')} placeholder="name@gmail.com" /></Field>
      </div>
      <div style={line}>
        <b>일정</b>
        <ol className="pfig-steps">
          <li><a href="https://calendar.google.com/calendar/r/settings" target="_blank" rel="noreferrer noopener">구글 캘린더 설정 ↗</a>을 엽니다. 회사 계정이 열리면 오른쪽 위 얼굴 사진에서 개인 계정으로 바꿉니다.</li>
          <li>왼쪽 <b>내 캘린더의 설정</b>에서 내 이름을 누르고 맨 아래 <b>캘린더 통합</b>으로 내려갑니다.</li>
          <li><b>iCal 형식의 비공개 주소</b>를 복사해 붙여 넣습니다.</li>
        </ol>
        <Field label="iCal 형식의 비공개 주소"><input autoComplete="off" spellCheck={false} value={v.url} onChange={set('url')} placeholder="https://calendar.google.com/calendar/ical/…" /></Field>
      </div>
      {full && <div style={line}>
        <b>메일</b>
        <ol className="pfig-steps">
          <li><a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer noopener">구글 앱 비밀번호 ↗</a>를 개인 계정으로 엽니다. 2단계 인증이 꺼져 있으면 먼저 켜야 나옵니다.</li>
          <li>이름에 WKLY라고 적고 <b>만들기</b>를 누릅니다.</li>
          <li>나온 영문 16자를 복사해 붙여 넣습니다. 평소 구글 비밀번호가 아닙니다.</li>
        </ol>
        <Field label="앱 비밀번호"><input type="text" name="google-app-pass" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} data-1p-ignore data-lpignore="true" style={{ WebkitTextSecurity: 'disc' } as CSSProperties} value={v.pass} onChange={set('pass')} placeholder="구글에서 복사해 붙여 넣기" /></Field>
      </div>}
      <p className="t-cap" style={{ margin: '10px 0 0' }}>🔒 나만 봅니다. 개인 지메일은 읽기만 하고, 회사 계정의 일정은 내가 누를 때만 고칩니다. 넣은 값은 서버 금고에만 들어가고 다시 보이지 않습니다.{full ? ' 메일은 내 비서에게 물어볼 때만 읽습니다.' : ''}</p>
      {err && <div className="err" role="alert" style={{ marginTop: 8 }}>{err}</div>}
    </Modal>
  )
}
