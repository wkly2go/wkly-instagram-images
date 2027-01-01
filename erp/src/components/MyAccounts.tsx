import { useCallback, useEffect, useState } from 'react'
import { useAction, useApp } from '../lib/app'
import { googleCalendarCode, googlePersonalCode } from '../lib/gdrive'
import { googleSubscribeLink } from '../lib/gcalLink'
import { ACCOUNTS_CHANGED, type MyCalendar, type PersonalAccount } from '../lib/personalAccountsApi'
import { ask, askText } from './Ask'
import { GoogleLogin } from './GoogleLogin'
import { NaverLogin } from './NaverLogin'
import { Button, Modal } from './ui'
import './MyAccounts.css'

const KIND = { google: '구글', naver: '네이버' } as const

/** 내 메일 · 일정 연결 (2027-01-01 대표 '개인 메일 연결은 개인업무에서 바로 쉽게' · '개인 메일과 스케줄 연동시켜')
 *  개인 업무 달력 위(line) · 구글 캘린더 연동 창 · 내 비서 설정이 같은 부품을 씀. 목록과 내용은 본인만 봄 · 로그인으로 연결한 구글 일정만 내가 누를 때 고침.
 *  관리자: 구글(일정 · 메일 · 드라이브) · 네이버(일정 · 메일) — 메일은 비서가 1:1 대화에서만 읽음. 팀원: 구글 일정만 */
export function MyAccounts({ line, feed, seen }: { line?: boolean; /** 인트라넷 일정 구독 주소 — 있으면 구글 계정마다 '인트라넷 일정 넣기' */ feed?: string | null; /** 달력이 일정을 읽은 결과 — 바뀌면 계정의 오류 표시도 다시 읽음 */ seen?: MyCalendar }) {
  const { api, me, toast } = useApp()
  const { busy, run } = useAction()
  const full = me.role === 'admin'
  const [rows, setRows] = useState<PersonalAccount[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [naver, setNaver] = useState(false)
  const [gmail, setGmail] = useState(false)
  const [manage, setManage] = useState(false)
  const load = useCallback(() => api.myPersonalAccounts().then(l => { setRows(l); setFailed(false) }, () => setFailed(true)), [api])
  useEffect(() => {
    void load()
    window.addEventListener(ACCOUNTS_CHANGED, load)
    return () => window.removeEventListener(ACCOUNTS_CHANGED, load)
  }, [load])
  useEffect(() => { if (seen) void load() }, [load, seen])
  // 달력과 다른 자리의 이 부품이 함께 새로 읽게
  const done = () => { window.dispatchEvent(new Event(ACCOUNTS_CHANGED)) }

  const google = () =>
    run(async () => {
      const id = await api.getGoogleClientId()
      if (!id) throw new Error('회사 구글 로그인 연결 설정이 먼저 필요합니다. 관리자에게 알려 주세요.')
      // 관리자는 메일 · 드라이브까지 허락받고, 저장은 캘린더를 허락했는지 확인하는 한 곳에서
      const r = await api.addMyCalendar(full ? await googlePersonalCode(id) : await googleCalendarCode(id))
      toast(`${r.account} 계정을 연결했습니다. 일정이 달력에 보입니다.`)
      done()
    })
  const remove = async (a: PersonalAccount) => {
    if (!(await ask(`${a.email} 연결을 끊을까요?\n이 계정의 일정이 달력에서 빠집니다. ${KIND[a.provider]}에 있는 메일과 일정은 그대로입니다.`))) return
    if (await run(() => api.removePersonalAccount(a.id), '연결을 끊었습니다.')) done()
  }
  const rename = async (a: PersonalAccount) => {
    const v = await askText('이 계정을 부를 이름 (예: 개인 · 가족 · 학교)', a.label ?? '')
    if (v !== null && (await run(() => api.labelPersonalAccount(a.id, v), '이름을 바꿨습니다.'))) done()
  }

  const n = rows?.length ?? 0
  const more = n ? '추가' : '연결'
  const add = (
    <span className="my-acct-add">
      <Button size="sm" kind={n ? 'outline' : undefined} disabled={busy || n >= 12} onClick={() => setGmail(true)}>{busy ? '기다리는 중…' : `구글 ${more}`}</Button>
      {full && <Button size="sm" kind={n ? 'outline' : undefined} disabled={busy || n >= 12} onClick={() => setNaver(true)}>네이버 {more}</Button>}
    </span>
  )
  const note = `🔒 나만 봅니다. 회사 계정으로 로그인한 구글 일정은 달력에서 만들고 고칠 수 있고, 나머지는 읽기만 합니다.${full ? ' 메일과 구글 드라이브는 내 비서에게 물어볼 때만 읽습니다.' : ''}`
  const list = rows?.map(a => (
    <div key={a.id} className="gcal-acct">
      <span className="grow">
        {KIND[a.provider]} · {a.label ? `${a.label} · ` : ''}{a.email}
        {a.last_error && <span className="t-cap t-red"> {a.last_error}</span>}
      </span>
      {feed && a.provider === 'google' && <a className="btn btn-outline btn-sm" href={googleSubscribeLink(feed, a.email)} target="_blank" rel="noreferrer" title="이 계정의 구글 캘린더에 인트라넷 일정 넣기">인트라넷 일정 넣기</a>}
      {a.provider === 'google' && seen?.readonly?.includes(a.email) && <Button size="sm" kind="outline" disabled={busy} onClick={() => void google()} title="구글 로그인 창에서 일정 수정을 허용하면 달력에서 만들고 고칠 수 있습니다">일정 수정 허용</Button>}
      <Button size="sm" kind="ghost" disabled={busy} onClick={() => void rename(a)}>이름</Button>
      <Button size="sm" kind="ghost" disabled={busy} onClick={() => void remove(a)}>연결 끊기</Button>
    </div>
  ))
  const fail = failed && <span className="t-cap t-red">연결한 계정을 불러오지 못했습니다. 새로고침해 주세요.</span>
  const glogin = gmail && (
    <GoogleLogin onClose={() => setGmail(false)} company={() => { setGmail(false); void google() }} full={full}
      save={async v => {
        const r = await api.addMyGmail(v)
        toast(`${r.account} 계정을 연결했습니다.${v.url ? ' 일정이 달력에 보입니다.' : ''}`)
        done()
      }} />
  )
  const login = naver && (
    <NaverLogin title="내 네이버 메일 · 일정 연결" over onClose={() => setNaver(false)}
      note={<p className="t-cap" style={{ margin: '0 0 8px' }}>{note} 팀원에게 보이는 회사 메일 기록에는 들어가지 않습니다.</p>}
      save={async (user, pass) => {
        const r = await api.addNaverPersonal(user, pass, '')
        toast(`${r.account} 계정을 연결했습니다. 일정이 달력에 보입니다.`)
        done()
      }} />
  )

  if (line) {
    return (
      <div className="my-acct" data-no-fold>
        <span className="my-acct-t">내 메일 · 일정</span>
        {n > 0 ? (
          <button type="button" className="my-acct-on" onClick={() => setManage(true)} title="연결한 계정 보기 · 이름 · 끊기">
            {rows!.slice(0, 2).map(a => <span key={a.id} className={a.last_error ? 't-red' : undefined}>{KIND[a.provider]} {a.label || a.email}</span>)}
            {n > 2 && <span>외 {n - 2}개</span>}
          </button>
        ) : rows && <span className="t-cap my-acct-note">{full ? '연결하면 내 일정이 이 달력에 보입니다 · 나만 보임' : '연결하면 내 구글 일정이 이 달력에 보입니다 · 나만 보임'}</span>}
        {fail}
        {add}
        {manage && (
          <Modal title="내 메일 · 일정 연결" onClose={() => setManage(false)} over actions={add}>
            <p className="t-cap" style={{ margin: '0 0 8px' }}>{note}</p>
            {list}
          </Modal>
        )}
        {/* 계정 보기 창에서 눌러도 그 위에 보이게 맨 뒤에 */}
        {glogin}
        {login}
      </div>
    )
  }
  return (
    <div className="gcal-feed" data-no-fold>
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="t-bodyb grow">내 메일 · 일정 연결</span>
        {add}
      </div>
      <span className="t-cap">{note}</span>
      {fail}
      {list}
      {glogin}
      {login}
    </div>
  )
}
