// 관리 › 외부 연결 · 네이버 메일 (2026-11-30 대표 지시 '네이버 이메일을 더위클리 계정으로 자동으로 불러오고싶어' → '개발해')
// 인트라넷 서버가 10분마다 네이버 메일함(IMAP)을 읽어 메일 기록(mail_index)에 넣는다 — 프로젝트 자동 연결 · 문의 응대 추적이 그대로 이어짐.
// 비밀번호는 네이버 '애플리케이션 비밀번호'(2단계 인증) — 서버 금고에만, 다시 보여 주지 않음.
import { useState, type CSSProperties } from 'react'
import { KeyRound, Play, RefreshCw } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { naverBackfill, type NaverMailStatus } from '../lib/naverMailApi'
import { naverPwHint } from '../lib/naverPw'
import { Button, Field, Modal, SectionHead } from './ui'

const when = (s?: string | null) => (s ? new Date(s).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–')

export function AdminNaverMail() {
  const { api, version, bump, toast } = useApp()
  const st = useAsync(() => api.naverMailStatus().catch(() => null), [api, version], null)
  const [form, setForm] = useState(false)
  const [busy, setBusy] = useState(false)
  const d = st.data
  const s = d?.state ?? {}
  const back = naverBackfill(s)
  const running = !!s.running_until && Date.parse(s.running_until) > Date.now()
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try { await fn(); toast(ok); bump() } catch (e) { toast(e instanceof Error ? e.message : '하지 못했습니다.') } finally { setBusy(false) }
  }
  const test = () => act(async () => {
    const r = await api.naverMailTest()
    if (!r.ok) throw new Error(r.error || '연결하지 못했습니다.')
  }, '네이버 메일에 연결했습니다. 10분 안에 읽기 시작합니다.')
  const toggle = (raw: string, on: boolean) => {
    const skip = new Set(s.skip ?? [])
    if (on) skip.delete(raw); else skip.add(raw)
    void act(() => api.naverMailSettings([...skip], null), on ? '이 메일함을 가져옵니다.' : '이 메일함은 건너뜁니다.')
  }
  return (
    <section className="section" id="naver-mail" aria-label="네이버 메일 가져오기">
      <SectionHead title="외부 연결 · 네이버 메일" right={
        <span className="row" style={{ gap: 6 }}>
          {d?.connected && <button type="button" className="btn btn-outline btn-sm" disabled={busy || running} onClick={() => void act(() => api.naverMailRun(), '지금 읽기 시작했습니다. 1~2분 뒤 새로고침해 주세요.')}><Play size={13} /> 지금 읽기</button>}
          {d?.connected && <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void test()}><RefreshCw size={13} /> 연결 확인</button>}
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm(true)}><KeyRound size={13} /> {d?.connected ? '계정 바꾸기' : '네이버 메일 연결'}</button>
        </span>
      } />
      <table className="table pay-grid admin-keys">
        <tbody>
          <tr><th>상태</th><td>{st.loading ? '확인 중' : !d ? '–' : !d.connected ? <b className="t-red">아직 연결 안 됨</b> : s.error ? <b className="t-red">오류 · {s.error}</b> : running ? <b>읽는 중</b> : <b className="t-blue">연결됨 · 10분마다 읽음</b>}</td></tr>
          <tr><th>계정</th><td>{s.account ?? '–'}</td></tr>
          <tr><th>마지막 읽음</th><td>{when(s.synced_at)}{s.fetched != null && <span className="t-cap"> · 이번에 읽음 {s.fetched}통 · 새로 넣음 {s.saved ?? 0}통</span>}</td></tr>
          <tr><th>가져온 메일</th><td>{d ? `${d.mails.toLocaleString()}통 · 프로젝트에 자동 연결 ${d.linked.toLocaleString()}통` : '–'}</td></tr>
          <tr><th>예전 메일</th><td>{back.total ? `${back.done} / ${back.total} 메일함 끝 · ${s.since ?? '2025-01-01'} 이후 메일까지 최근 것부터 거슬러 읽음` : '연결 뒤 시작'}</td></tr>
          <tr><th>가져올 메일함</th><td>
            {(s.list ?? []).length === 0 ? <span className="t-cap">연결 확인을 누르면 메일함 목록이 나옵니다</span> : (
              <span className="row" style={{ flexWrap: 'wrap', gap: '6px 14px' }}>
                {(s.list ?? []).map(f => {
                  const sys = f.skipped && !(s.skip ?? []).includes(f.raw)
                  return (
                    <label key={f.raw} className="row" style={{ gap: 4 }} title={sys ? '휴지통 · 스팸 · 임시보관함은 가져오지 않습니다' : undefined}>
                      <input type="checkbox" checked={!f.skipped} disabled={sys || busy} onChange={e => toggle(f.raw, e.target.checked)} />
                      {f.name}{f.sent ? ' (보낸 메일)' : ''}{d?.state.folders?.[f.raw]?.count != null ? <span className="t-cap"> {d.state.folders[f.raw].count}</span> : null}
                    </label>
                  )
                })}
              </span>
            )}
          </td></tr>
          <tr><th>보는 사람</th><td>가져온 메일(제목 · 보낸 사람 · 미리보기 · 첨부 이름)은 팀원 모두 메일 기록 · 프로젝트 대화에서 봅니다. 개인 메일함은 위에서 꺼 주세요.</td></tr>
          <tr><th>지키는 것</th><td>네이버 메일함은 읽기만 합니다 — 읽음 표시 · 이동 · 삭제를 하지 않고, 본문 전체와 첨부 파일은 저장하지 않습니다.</td></tr>
        </tbody>
      </table>
      {form && <NaverMailForm connected={!!d?.connected} onClose={() => { setForm(false); bump() }} />}
    </section>
  )
}

function NaverMailForm({ connected, onClose }: { connected: boolean; onClose: () => void }) {
  const { api, toast } = useApp()
  const [user, setUser] = useState('')
  const [pw, setPw] = useState('')
  const [show, setShow] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const hint = naverPwHint(pw)
  const save = async (u: string, p: string) => {
    setBusy(true); setErr('')
    try {
      await api.setNaverMail(u, p)
      if (!u) { toast('네이버 메일 연결을 끊었습니다.'); onClose(); return }
      const r = await api.naverMailTest()
      if (!r.ok) { setErr(r.error || '로그인하지 못했습니다.'); return }
      toast('연결했습니다. 10분 안에 읽기 시작합니다.')
      onClose()
    } catch (e) { setErr(e instanceof Error ? e.message : '저장하지 못했습니다.') } finally { setBusy(false) }
  }
  return (
    <Modal title="네이버 메일 연결" onClose={onClose}
      actions={<>{connected && <Button kind="outline" onClick={() => void save('', '')} disabled={busy}>연결 끊기</Button>}<Button onClick={() => void save(user.trim(), pw.trim())} disabled={busy || !user.trim() || !pw.trim()}>{busy ? '확인 중…' : '저장하고 연결 확인'}</Button></>}>
      <ol className="pfig-steps">
        <li>네이버 메일 › <b>환경설정</b> › <b>POP3/IMAP 설정</b> › <b>IMAP/SMTP 설정</b> 탭에서 ‘사용함’ 저장</li>
        <li><a href="https://nid.naver.com/user2/help/myInfoV2?m=viewSecurity" target="_blank" rel="noreferrer noopener">네이버 보안설정 ↗</a> › <b>2단계 인증</b>을 켠 뒤 › <b>애플리케이션 비밀번호 관리</b> › 종류 ‘직접 입력’(예: WKLY) › <b>생성하기</b> — 네이버가 외부 프로그램용으로 새로 만들어 주는 비밀번호입니다. 평소 네이버 로그인 비밀번호로는 연결되지 않습니다.</li>
        <li>아래에 네이버 아이디와 만들어진 비밀번호를 넣고 저장 — 서버 금고에만 들어가고 다시 보이지 않습니다. 대화 · 메일로 보내지 마세요.</li>
      </ol>
      <Field label="네이버 아이디"><input autoComplete="off" value={user} onChange={e => setUser(e.target.value)} placeholder="아이디 또는 아이디@naver.com" /></Field>
      {/* 글자 칸 + 가림 — type=password 면 크롬이 저장해 둔 네이버 로그인 비밀번호를 채워 넣음 (2027-01-01) */}
      <Field label="애플리케이션 비밀번호"><input type="text" name="naver-app-pass" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} data-1p-ignore data-lpignore="true"
        style={show ? undefined : { WebkitTextSecurity: 'disc' } as CSSProperties} value={pw} onChange={e => { setPw(e.target.value); setErr('') }} placeholder="네이버에서 복사해 붙여 넣기" /></Field>
      <label className="row" style={{ gap: 6, marginTop: 6 }}><input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} /> 비밀번호 보이기 — 네이버에서 만든 것과 같은지 확인</label>
      {hint && <p className="t-cap" style={{ marginTop: 6 }}>{hint}</p>}
      {err && <div className="err" role="alert" style={{ marginTop: 8 }}>{err}<br />네이버에서 비밀번호를 새로 만들어 붙여 넣고 한 번만 다시 눌러 주세요. 여러 번 틀리면 네이버가 로그인을 막을 수 있습니다.</div>}
    </Modal>
  )
}

export type { NaverMailStatus }
