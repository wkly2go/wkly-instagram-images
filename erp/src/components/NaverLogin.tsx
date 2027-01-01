import { useState, type CSSProperties, type ReactNode } from 'react'
import { naverPwHint } from '../lib/naverPw'
import { Button, Field, Modal } from './ui'

/** 네이버 아이디 + 애플리케이션 비밀번호 넣는 창 하나 — 회사 메일(관리)과 내 개인 메일(개인 업무)이 같이 씀. save 가 오류를 던지면 창 안에 보이고 닫히지 않음 */
export function NaverLogin({ title, note, over, extra, hold, save, onClose }: { title: string; note?: ReactNode; over?: boolean; /** 왼쪽 단추 (예: 연결 끊기) */ extra?: (busy: boolean) => ReactNode; /** 다른 일을 하는 중이면 저장을 막음 */ hold?: boolean; save: (user: string, pass: string) => Promise<void>; onClose: () => void }) {
  const [user, setUser] = useState('')
  const [pw, setPw] = useState('')
  const [show, setShow] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const hint = naverPwHint(pw)
  const go = async () => {
    setBusy(true); setErr('')
    try { await save(user.trim(), pw.trim()); onClose() } catch (e) { setErr(e instanceof Error ? e.message : '연결하지 못했습니다.') } finally { setBusy(false) }
  }
  return (
    <Modal title={title} onClose={onClose} over={over}
      actions={<>{extra?.(busy)}<Button onClick={() => void go()} disabled={busy || hold || !user.trim() || !pw.trim()}>{busy ? '확인 중…' : '저장하고 연결 확인'}</Button></>}>
      {note}
      <ol className="pfig-steps">
        <li><a href="https://mail.naver.com/" target="_blank" rel="noreferrer noopener">네이버 메일 ↗</a> › <b>환경설정</b> › <b>POP3/IMAP 설정</b> › <b>IMAP/SMTP 설정</b> 탭에서 ‘사용함’ 저장</li>
        <li><a href="https://nid.naver.com/user2/help/myInfoV2?m=viewSecurity" target="_blank" rel="noreferrer noopener">네이버 보안설정 ↗</a> › <b>2단계 인증</b>을 켠 뒤 › <b>애플리케이션 비밀번호 관리</b> › 종류 ‘직접 입력’(예: WKLY) › <b>생성하기</b> — 네이버가 외부 프로그램용으로 새로 만들어 주는 비밀번호입니다. 평소 네이버 로그인 비밀번호로는 연결되지 않습니다.</li>
        <li>아래에 네이버 아이디와 만들어진 비밀번호를 넣고 저장 — 서버 금고에만 들어가고 다시 보이지 않습니다. 대화 · 메일로 보내지 마세요.</li>
      </ol>
      <Field label="네이버 아이디"><input autoComplete="off" value={user} onChange={e => setUser(e.target.value)} placeholder="아이디 또는 아이디@naver.com" /></Field>
      {/* 글자 칸 + 가림 — type=password 면 크롬이 저장해 둔 네이버 로그인 비밀번호를 채워 넣음 (2027-01-01) */}
      <Field label="애플리케이션 비밀번호"><input type="text" name="naver-app-pass" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} data-1p-ignore data-lpignore="true"
        style={show ? undefined : { WebkitTextSecurity: 'disc' } as CSSProperties} value={pw} onChange={e => { setPw(e.target.value); setErr('') }} placeholder="네이버에서 복사해 붙여 넣기" /></Field>
      <label className="row" style={{ gap: 6, marginTop: 6 }}><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> 비밀번호 보이기 — 네이버에서 만든 것과 같은지 확인</label>
      {hint && <p className="t-cap" style={{ marginTop: 6 }}>{hint}</p>}
      {err && <div className="err" role="alert" style={{ marginTop: 8 }}>{err}{/로그인|비밀번호|AUTH/i.test(err) && <><br />네이버에서 비밀번호를 새로 만들어 붙여 넣고 한 번만 다시 눌러 주세요. 여러 번 틀리면 네이버가 로그인을 막을 수 있습니다.</>}</div>}
    </Modal>
  )
}
