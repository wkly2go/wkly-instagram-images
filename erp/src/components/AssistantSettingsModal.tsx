import { useCallback, useEffect, useState } from 'react'
import { friendlyError } from '../lib/api'
import { useApp } from '../lib/app'
import { Button, Field, Modal } from './ui'
import { googlePersonalCode } from '../lib/gdrive'
import type { PersonalAccount } from '../lib/personalAccountsApi'

const NAME_MAX = 20
const NOTE_MAX = 4000
const EXAMPLES = ['답은 세 줄 안으로 짧게', '아침 브리핑은 지연된 할 일부터', '업무 일지는 프로젝트 이름을 꼭 붙여서', '금액은 끝자리까지 적기']

/** 내 비서 이름 · 지침 고치기 (대표 지시 2026-11-16) — 주인만 · 다른 사람에게 안 보임 */
export function AssistantSettingsModal({ onClose }: { onClose: () => void }) {
  const { api, bump, toast, me } = useApp()
  const [loaded, setLoaded] = useState(false)
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    api
      .assistantSettings()
      .then(s => {
        if (!live) return
        setName(s.name)
        setNote(s.instructions)
        setLoaded(true)
      })
      .catch(e => live && setError(friendlyError(e)))
    return () => {
      live = false
    }
  }, [api])

  const cleanName = name.replace(/\s+/g, ' ').trim()
  const save = async () => {
    if (!cleanName) return setError('비서 이름을 적어 주세요.')
    setBusy(true)
    setError('')
    try {
      await api.assistantSettings({ name: cleanName, instructions: note })
      bump()
      toast('비서 설정을 저장했습니다.')
      onClose()
    } catch (e) {
      setError(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="내 비서 설정"
      onClose={onClose}
      actions={
        <>
          <Button kind="ghost" onClick={onClose}>
            닫기
          </Button>
          <Button disabled={busy || !loaded} onClick={save}>
            {busy ? '저장 중…' : '저장'}
          </Button>
        </>
      }
    >
      <div className="asst-set">
        <p className="asst-set-note">이름과 지침은 나만 보고 나만 고칩니다. 저장하면 다음 대화부터 바로 따릅니다.</p>
        <Field label={`비서 이름 (${cleanName.length}/${NAME_MAX})`}>
          <input className="input" value={name} maxLength={NAME_MAX} disabled={!loaded} onChange={e => setName(e.target.value)} placeholder="예: 지원 비서" />
        </Field>
        <Field label={`지침 (${note.length.toLocaleString()}/${NOTE_MAX.toLocaleString()})`}>
          <textarea className="input asst-set-text" value={note} maxLength={NOTE_MAX} disabled={!loaded} rows={9} onChange={e => setNote(e.target.value)} placeholder="비서가 늘 지켰으면 하는 것을 적어 주세요. 말투 · 답 길이 · 먼저 챙길 일 · 하지 말아야 할 일 등" />
        </Field>
        <div className="asst-set-ex">
          <span>예시 넣기</span>
          {EXAMPLES.map(x => (
            <button key={x} type="button" disabled={!loaded} onClick={() => setNote(n => (n.trim() ? `${n.trimEnd()}\n- ${x}` : `- ${x}`).slice(0, NOTE_MAX))}>
              {x}
            </button>
          ))}
        </div>
        <AssistantNotes />
        {me.role === 'admin' && <PersonalAccounts />}
        <AssistantPermissions />
        {error && (
          <p className="asst-set-err" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}

/** 비서가 쓸 수 있는 권한 — 주인이 여기서 허용해야만 켜진다 (대화에서 말로는 안 켜짐) */
const CAPS: { key: string; label: string; note: string }[] = [
  { key: 'agents', label: 'Console 에이전트에게 바로 지시', note: '트렌드 · 광고 · 개발 접수 등 에이전트에게 지금 일을 맡기고 결과를 대화로 받습니다. 발송 · 게시 · 결제는 어떤 에이전트도 못 합니다.' },
  { key: 'pc_view', label: '내 PC 화면 · 열린 창 보기', note: '화면 캡처 · 열린 창 · 크롬 탭 목록. PC 프로그램(1.30 이상)이 켜져 있을 때만 됩니다.' },
  { key: 'pc_files', label: '내 PC 폴더 · 파일 읽기', note: '홈 폴더 안의 폴더 목록 · 글 파일 · 사진. 열쇠 · 비밀 값이 든 곳은 읽지 않습니다.' },
  { key: 'pc_control', label: '내 PC 조작', note: '파일 · 폴더 · 주소 열기, 명령 실행. 명령 실행은 PC 에서 매번 명령 글을 보여 주고 묻습니다.' },
]

/** 업무 노트: 비서가 배운 것 (대화에서 고쳐 주면 비서가 적음 · 여기서 직접 더하고 지울 수 있음) */
function AssistantNotes() {
  const { api, toast } = useApp()
  const [rows, setRows] = useState<{ id: string; note: string }[] | null>(null)
  const [text, setText] = useState('')
  const load = useCallback(() => { api.assistantNotes().then(setRows).catch(() => setRows([])) }, [api])
  useEffect(load, [load])
  const add = async () => {
    const t = text.trim().slice(0, 300)
    if (t.length < 2) return
    try { await api.addAssistantNote(t); setText(''); load() } catch (e) { toast(e instanceof Error ? e.message : '적지 못했습니다.') }
  }
  const del = async (id: string) => { try { await api.removeAssistantNote(id); load() } catch (e) { toast(e instanceof Error ? e.message : '지우지 못했습니다.') } }
  return (
    <div className="asst-notes">
      <b className="tx-em">업무 노트 — 비서가 배운 것 {rows ? `(${rows.length}/40)` : ''}</b>
      <p className="t-cap">대화에서 ‘그렇게 말고 이렇게 해’라고 고쳐 주면 비서가 여기에 한 줄 적고 다음부터 따릅니다. 직접 적거나 지울 수도 있습니다.</p>
      {rows?.map(r => (
        <div key={r.id} className="asst-note-row"><span>{r.note}</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => void del(r.id)} title="이 노트 지우기">지우기</button></div>
      ))}
      {rows && rows.length === 0 && <p className="t-cap">아직 없습니다.</p>}
      <div className="asst-note-row">
        <input className="input" value={text} maxLength={300} placeholder="예: 보고는 결론 한 줄 먼저, 금액은 만 원 단위로" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void add() } }} />
        <button type="button" className="btn btn-outline btn-sm" disabled={text.trim().length < 2 || (rows?.length ?? 0) >= 40} onClick={() => void add()}>적기</button>
      </div>
    </div>
  )
}

function AssistantPermissions() {
  const { api, toast } = useApp()
  const [rows, setRows] = useState<{ capability: string; status: string; reason: string }[] | null>(null)
  const [busy, setBusy] = useState('')
  const load = useCallback(() => {
    api.assistantPermissions().then(setRows).catch(() => setRows([]))
  }, [api])
  useEffect(load, [load])
  const decide = async (key: string, allow: boolean) => {
    setBusy(key)
    try {
      await api.decideAssistantPermission(key, allow)
      toast(allow ? '허용했습니다. 다음 대화부터 비서가 쓸 수 있습니다.' : '권한을 거두었습니다.')
      load()
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setBusy('')
    }
  }
  return (
    <div className="asst-perm" data-no-fold>
      <strong>권한</strong>
      <p className="asst-set-note">비서와의 대화에서 '○○ 권한 허용해'라고 말하거나 여기서 눌러 켭니다. 언제든 거둘 수 있습니다.</p>
      {CAPS.map(c => {
        const row = rows?.find(r => r.capability === c.key)
        const on = row?.status === '허용'
        return (
          <div key={c.key} className={`asst-perm-row${row?.status === '요청' ? ' ask' : ''}`}>
            <div>
              <span className="asst-perm-name">{c.label}</span>
              {row?.status === '요청' && <span className="badge">비서가 요청함</span>}
              <span className="asst-perm-note">{row?.status === '요청' && row.reason ? row.reason : c.note}</span>
            </div>
            <Button kind={on ? 'ghost' : 'blue'} size="sm" disabled={!rows || busy === c.key} onClick={() => decide(c.key, !on)}>
              {on ? '허용됨 · 거두기' : '허용'}
            </Button>
          </div>
        )
      })}
    </div>
  )
}


/** 내 개인 계정 (2026-12-20 대표 지시) — 구글 여러 개 · 네이버 메일 여러 개. 목록은 나만 보고, 비서가 나와의 1:1 대화에서만 읽는다. */
function PersonalAccounts() {
  const { api, toast } = useApp()
  const [rows, setRows] = useState<PersonalAccount[] | null>(null)
  const [busy, setBusy] = useState('')
  const [naver, setNaver] = useState<{ user: string; pass: string; label: string } | null>(null)
  const load = useCallback(() => { api.myPersonalAccounts().then(setRows).catch(() => setRows([])) }, [api])
  useEffect(load, [load])
  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key)
    try { const m = await fn(); if (m) toast(m); load() } catch (e) { toast(friendlyError(e)) } finally { setBusy('') }
  }
  const addGoogle = () => run('google', async () => {
    const id = await api.getGoogleClientId()
    if (!id) return '회사 구글 로그인 연결 설정이 먼저 필요합니다. (드라이브 › 설정)'
    const code = await googlePersonalCode(id)
    const r = await api.addGooglePersonal(code)
    return `${r.account} 계정을 넣었습니다. 비서에게 '개인 메일 · 일정 보여 줘'라고 하면 됩니다.`
  })
  const addNaver = () => run('naver', async () => {
    if (!naver) return
    const r = await api.addNaverPersonal(naver.user.trim(), naver.pass.trim(), naver.label.trim())
    setNaver(null)
    return `${r.account} 네이버 메일을 넣었습니다.`
  })
  const remove = (a: PersonalAccount) => {
    if (!window.confirm(`${a.email} 계정을 뺄까요? 비서가 더는 이 계정을 읽지 않습니다.`)) return
    void run(a.id, async () => { await api.removePersonalAccount(a.id); return '뺐습니다.' })
  }
  const rename = (a: PersonalAccount) => {
    const v = window.prompt('이 계정을 부를 이름 (예: 개인 · 가족 · 학교)', a.label ?? '')
    if (v === null) return
    void run(a.id, async () => { await api.labelPersonalAccount(a.id, v) })
  }
  const n = rows?.length ?? 0
  return (
    <div className="asst-notes" data-no-fold>
      <b className="tx-em">내 개인 계정 {rows ? `(${n}/12)` : ''}</b>
      <p className="t-cap">개인 구글(일정 · 메일 · 드라이브)과 네이버 메일을 넣으면 비서가 나와의 1:1 대화에서만 읽습니다. 팀원 · 다른 AI · 인트라넷 화면에는 보이지 않고, 읽기만 합니다.</p>
      {rows?.map(a => (
        <div key={a.id} className="asst-note-row">
          <span>
            {a.provider === 'google' ? '구글' : '네이버'} · {a.label ? `${a.label} · ` : ''}{a.email}
            {a.last_error && <em className="t-cap"> — 확인 필요: {a.last_error}</em>}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => rename(a)} title="부를 이름 바꾸기">이름</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => remove(a)} title="이 계정 빼기">빼기</button>
        </div>
      ))}
      {rows && n === 0 && <p className="t-cap">아직 없습니다.</p>}
      {naver ? (
        <div className="asst-notes">
          <input className="input" value={naver.user} placeholder="네이버 아이디 (또는 아이디@naver.com)" autoComplete="off" onChange={e => setNaver({ ...naver, user: e.target.value })} />
          <input className="input" type="password" value={naver.pass} placeholder="애플리케이션 비밀번호 (네이버 › 보안설정 › 2단계 인증)" autoComplete="new-password" onChange={e => setNaver({ ...naver, pass: e.target.value })} />
          <input className="input" value={naver.label} maxLength={30} placeholder="부를 이름 (선택 · 예: 개인)" onChange={e => setNaver({ ...naver, label: e.target.value })} />
          <p className="t-cap">네이버 메일 › 환경설정 › POP3/IMAP 설정에서 'IMAP 사용함'을 먼저 켜 주세요. 비밀번호는 서버 금고에만 저장되고 다시 보여 주지 않습니다.</p>
          <div className="asst-note-row">
            <span />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNaver(null)}>닫기</button>
            <button type="button" className="btn btn-outline btn-sm" disabled={busy === 'naver' || naver.user.trim().length < 3 || naver.pass.trim().length < 8} onClick={() => void addNaver()}>{busy === 'naver' ? '확인 중…' : '넣기'}</button>
          </div>
        </div>
      ) : (
        <div className="asst-note-row">
          <span />
          <button type="button" className="btn btn-outline btn-sm" disabled={!!busy || n >= 12} onClick={() => void addGoogle()}>{busy === 'google' ? '연결 중…' : '구글 계정 넣기'}</button>
          <button type="button" className="btn btn-outline btn-sm" disabled={!!busy || n >= 12} onClick={() => setNaver({ user: '', pass: '', label: '' })}>네이버 메일 넣기</button>
        </div>
      )}
    </div>
  )
}
