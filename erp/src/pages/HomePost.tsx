// 홈페이지 올리기 /home-post — 회사 PC 크롬에 열어 두는 화면. 확인하고 배포한 글을 1분마다 하나씩 홈페이지에 올림
//  홈페이지(아임웹)에는 글을 올리는 공개 연결이 없어, 관리자로 로그인된 크롬에서 우리 확장 프로그램이 글쓰기 화면을 채움. 비밀번호와 열쇠는 다루지 않음
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Download, ExternalLink } from 'lucide-react'
import { Badge, Button } from '../components/ui'
import { useAction, useApp, useAsync } from '../lib/app'
import { friendlyError } from '../lib/api'
import { Link } from '../lib/router'
import type { AutoDesk } from '../lib/studio/autoWeekApi'
import { extVersion, extZip, runOnce } from '../lib/studio/homeRunner'
import './HomePost.css'

const clock = () => new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
type Log = { at: string; title: string; url: string | null; error: string | null }

export default function HomePost() {
  const { api } = useApp()
  const { run, busy } = useAction()
  const desk = useAsync(() => api.autoDesk(), [api], null as AutoDesk | null), may = !!desk.data?.reviewer
  const [ext, setExt] = useState<string | null>(null), [second, setSecond] = useState(false), [seen, setSeen] = useState(''), [bad, setBad] = useState(''), [logs, setLogs] = useState<Log[]>([])
  const going = useRef(false)
  useEffect(() => {
    if (!may) return
    let live = true, timer = 0, free: () => void = () => undefined
    const turn = async () => {
      if (going.current) return
      going.current = true
      try {
        const v = await extVersion(); setExt(v)
        const got = await runOnce(api, v)
        if (!live) return
        setSeen(clock()); setBad('')
        if (got) setLogs(l => [{ at: clock(), ...got }, ...l].slice(0, 20))
      } catch (e) { if (live) setBad(friendlyError(e)) } finally { going.current = false }
    }
    // 같은 PC 에 두 번 열어도 한 화면만 일하고, 그 탭을 닫으면 다음 탭이 이어받음
    const start = () => { setSecond(false); void turn(); timer = window.setInterval(() => void turn(), 60_000); return new Promise<void>(r => { free = r }) }
    const stop = new AbortController(), wait = window.setTimeout(() => setSecond(true), 1500)
    navigator.locks.request('wkly-home-post', { signal: stop.signal }, () => { clearTimeout(wait); return live ? start() : undefined }).catch(() => undefined)
    return () => { live = false; clearTimeout(wait); clearInterval(timer); stop.abort(); free() }
  }, [api, may])
  const take = () => void run(async () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(await extZip()); a.download = '더위클리_홈페이지올리기.zip'; a.click()
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  })
  return (
    <div className="hp" data-no-fold>
      <Link to="/review?s=make&p=home" className="btn btn-outline btn-sm hp-back"><ArrowLeft size={12} /> 제작소</Link>
      <h2>홈페이지 올리기</h2>
      <p>이 화면을 열어 둔 PC가 제작소에서 확인하고 배포한 글을 홈페이지에 올립니다. 오전 10시부터 밤 9시 사이에 한 번에 하나씩 올립니다.</p>
      {desk.loading ? <p className="hp-sub">불러오는 중</p> : !may ? <p>{desk.error ?? '검수를 맡은 계정으로 로그인한 PC에서만 켤 수 있습니다.'}</p> : <>
        <dl className="hp-state">
          <div><dt>이 화면</dt><dd>{second ? <Badge tone="yellow">다른 탭에서 켜짐</Badge> : bad ? <Badge tone="red">연결 안 됨</Badge> : <Badge tone="green">켜짐</Badge>}{!second && <span>{bad || (seen ? `${seen}에 확인했습니다.` : '확인하는 중')}</span>}</dd></div>
          <div><dt>확장 프로그램</dt><dd>{second ? <span>먼저 연 탭에서 봅니다.</span> : ext === null ? <span>확인하는 중</span> : ext ? <><Badge tone="green">연결됨</Badge><span>{ext} 판</span></> : <><Badge tone="yellow">설치 필요</Badge><span>아래 순서로 한 번만 넣으면 됩니다.</span></>}</dd></div>
        </dl>
        {ext !== null && !second && <details className="hp-how" open={!ext}><summary>처음 한 번 준비하기</summary>
          <ol>
            <li>확장 프로그램을 받아 압축을 풉니다. <Button kind="outline" size="sm" disabled={busy} onClick={take}><Download size={13} /> 확장 받기</Button></li>
            <li>크롬 주소창에 chrome://extensions 를 넣고, 오른쪽 위 &apos;개발자 모드&apos;를 켭니다.</li>
            <li>&apos;압축해제된 확장 프로그램을 로드&apos;를 누르고 압축을 푼 wkly-home 폴더를 고릅니다.</li>
            <li>같은 크롬에서 홈페이지 관리자에 로그인합니다. <a className="btn btn-outline btn-sm" href="https://wkly.imweb.me/admin" target="_blank" rel="noreferrer"><ExternalLink size={13} /> 관리자 열기</a></li>
            <li>이 화면을 새로고침하고, 탭을 고정해 열어 둡니다.</li>
          </ol>
        </details>}
        <h3>이 화면에서 올린 글</h3>
        {logs.length ? <ul className="hp-log">{logs.map((l, i) => <li key={i}><span className="hp-sub">{l.at}</span><b>{l.title}</b>{l.url ? <a className="rv-link" href={l.url} target="_blank" rel="noreferrer">글 열기</a> : <span>{l.error}</span>}</li>)}</ul> : <p className="hp-sub">아직 없습니다. 전체 기록은 제작소의 홈페이지 칸에 있습니다.</p>}
      </>}
    </div>
  )
}
