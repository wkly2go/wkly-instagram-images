// 외부 연결 /connect (2026-12-25 대표 '클로드에서 mcp를 설치할때 외부싸이트에 자동으로 연결하는 방법을 우리 인트라넷에 넣어서 쉽게 설치하고 게정 연결하고 api 키 가져오고 하게 만들어')
// 관리자만. ① 단추를 누르면 그 사이트의 로그인 창이 열리고 허용하면 끝 ② 로그인 연결을 받지 않는 곳은 열쇠 화면을 열고 복사한 열쇠를 한 번에 붙여 넣기
// 토큰과 열쇠는 금고에만 있고 화면에 다시 나오지 않는다. 연결한 사이트의 기능은 이름만 보여 주고 실행하지 않는다
import { useEffect, useState, type ReactNode } from 'react'
import { ClipboardPaste, ExternalLink, Link2 } from 'lucide-react'
import { ask } from '../components/Ask'
import { Button, SectionHead } from '../components/ui'
import { friendlyError, type Api, type DriveStatus } from '../lib/api'
import type { AutopilotStatus } from '../lib/adAutopilotApi'
import { useApp, useAsync } from '../lib/app'
import { shortDate } from '../lib/date'
import type { CommentDeskState } from '../lib/commentApi'
import type { Connection } from '../lib/connectApi'
import { AI_SITES, aiKeyOf, KEY_SITES, LOGIN_SITES, keyOf, type KeyId } from '../lib/connectCatalog'
import { resting, type AiMember } from '../lib/aiTeam'
import { connectGoogleStats, connectYoutube, connectYoutubeComments } from '../lib/googleConnect'
import type { PublishLinks } from '../lib/reelPublish'
import { Link, useRouter } from '../lib/router'
import { trafficLines, type TrafficRow } from '../lib/traffic'
import type { TrafficStatus } from '../lib/trafficApi'
import './Connect.css'

const SAVE: Record<KeyId, (api: Api, v: string) => Promise<unknown>> = {
  bing: async (api, v) => { await api.saveBingKey(v); await api.refreshTraffic() },
  buffer: (api, v) => api.savePublishKey(v),
  figma: (api, v) => api.setFigmaToken(v),
  meta: (api, v) => api.setMetaAdsToken(v),
  chatgpt: async (api, v) => { await api.saveChatgptAdsKey(v); await api.refreshTraffic() },
  slack: (api, v) => api.slackSetToken(v),
}
/** 한 곳의 상태를 못 읽어도 나머지는 보여 준다 */
const quiet = <T,>(p: Promise<T>) => p.catch(() => null)
interface Now { drive: DriveStatus | null; publish: PublishLinks | null; traffic: TrafficStatus | null; insta: Awaited<ReturnType<Api['getInstagramStatus']>>; ads: AutopilotStatus | null; figma: { token: boolean; expires_at: string | null } | null; slack: { connected: boolean } | null; talk: CommentDeskState | null }
const load = async (api: Api): Promise<Now> => {
  const [drive, publish, traffic, insta, ads, figma, slack, talk] = await Promise.all([quiet(api.driveStatus()), quiet(api.publishReady()), quiet(api.trafficStatus()), quiet(api.getInstagramStatus()), quiet(api.autopilotStatus()), quiet(api.figmaTokenInfo()), quiet(api.slackStatus()), quiet(api.commentDesk())])
  return { drive, publish, traffic, insta, ads, figma, slack, talk }
}

export default function Connect() {
  const { me } = useApp()
  return me.role === 'admin' ? <Hub /> : <p className="tx-sub">외부 연결은 관리자만 볼 수 있습니다.</p>
}

function Hub() {
  const { api, version, bump, toast } = useApp()
  const { query, navigate } = useRouter()
  const [back] = useState(() => (query.get('done') ? { ok: query.get('done') === 'ok', msg: (query.get('msg') ?? '').slice(0, 200) } : null))
  const now = useAsync(() => load(api), [api, version], null as Now | null).data
  const visits = useAsync(() => quiet(api.trafficMetrics(4)), [api, version], null as TrafficRow[] | null).data
  const mine = useAsync(() => api.listConnections(), [api, version], [] as Connection[])
  const ais = useAsync(() => api.aiMembers(), [api, version], [] as AiMember[])
  const [busy, setBusy] = useState('')
  const [url, setUrl] = useState('')
  // 새로 고침해도 지난 결과가 다시 나오지 않게 주소를 비움
  useEffect(() => { if (back) navigate('/connect', { replace: true }) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (name: string, work: () => Promise<string | null | void>) => {
    setBusy(name)
    try { const said = await work(); if (said) toast(said) } catch (e) { toast(friendlyError(e)) } finally { setBusy(''); bump() }
  }
  const start = (at: string, name: string) => run(at, async () => {
    const login = await api.startConnection(at, name)
    if (!login) { setUrl(''); return `${name || '사이트'}에 연결했습니다.` }
    location.href = login
  })
  const instagram = () => run('insta', async () => { location.href = await api.instagramOauthStart() })
  const off = async (c: Connection) => {
    if (await ask(`${c.name} 연결을 끊을까요? 그 사이트의 자료는 그대로입니다.`)) await run(c.id, async () => { await api.removeConnection(c.id); return `${c.name} 연결을 끊었습니다.` })
  }
  const dropAi = async (id: (typeof AI_SITES)[number]['id'], name: string) => {
    if (await ask(`${name} 연결을 끊을까요? 금고에서 열쇠를 지웁니다.`)) await run(id, async () => { await api.removeAiKey(id); return `${name} 연결을 끊었습니다.` })
  }
  const g = now?.traffic, bad = [g?.info?.ga4, g?.info?.gsc].find(r => r && !r.ok)
  const expires = now?.figma?.expires_at ? Math.ceil((Date.parse(now.figma.expires_at) - Date.now()) / 86400000) : null
  const keys: Record<KeyId, { on: boolean; bad?: string }> = {
    bing: { on: !!g?.bing, bad: g?.info?.bing && !g.info.bing.ok ? g.info.bing.error : undefined },
    buffer: { on: !!now?.publish?.buffer },
    figma: { on: !!now?.figma?.token, bad: expires !== null && expires <= 7 ? (expires > 0 ? `${expires}일 뒤 만료됩니다.` : '만료됐습니다.') : undefined },
    meta: { on: !!now?.ads?.token },
    chatgpt: { on: !!g?.chatgpt, bad: g?.chatgpt && g.info?.chatgpt_ad && !g.info.chatgpt_ad.ok ? g.info.chatgpt_ad.error : undefined },
    slack: { on: !!now?.slack?.connected },
  }
  const portal = trafficLines(visits ?? [], 'home', 'portal', 'visitors', 20)
  const yahoo = portal.day ? { day: portal.day, now: portal.lines.find(l => l.name === '야후')?.value ?? 0 } : null
  const login = (id: string, on: boolean, go: () => void) => <Button kind={on ? 'outline' : 'blue'} size="sm" disabled={!!busy} onClick={go}><Link2 size={14} /> {busy === id ? '여는 중' : on ? '다시 연결' : '연결'}</Button>
  const extra = mine.data.filter(c => !LOGIN_SITES.some(s => s.url === c.url))

  return (
    <div className="col gap-12 cn">
      <h1>외부 연결</h1>
      {back && <p className={back.ok ? 'cn-said' : 'cn-said cn-bad'} role="status">{back.msg}</p>}

      <section className="section" aria-label="로그인으로 연결">
        <SectionHead title="로그인으로 연결" />
        <p className="cn-lead">연결을 누르면 그 사이트의 로그인 창이 열립니다. 허용을 누르면 끝납니다.</p>
        {!now ? <p className="tx-sub">상태를 확인하는 중</p> : <ul className="cn-list">
          <Row name="구글 방문, 검색 통계" use="더위클리 홈페이지 방문자와 구글 검색 성적" on={!!g?.google} bad={g?.google ? bad?.error : undefined} fix={bad?.fix}>{login('stats', !!g?.google, () => void run('stats', () => connectGoogleStats(api)))}</Row>
          {g?.google && g.info?.gsc_art && <Row name="구글 통계 (아트리어)" use="아트리어 홈페이지 방문자와 구글 검색 성적" on={g.info.gsc_art.ok && !!g.info.ga4_art?.ok} state={g.info.gsc_art.ok && !g.info.ga4_art?.ok ? '검색만' : undefined} bad={[g.info.ga4_art, g.info.gsc_art].filter(r => r && !r.ok).map(r => r!.error).join(' ') || undefined} fix={g.info.ga4_art?.fix ?? g.info.gsc_art.fix}>
            {!(g.info.gsc_art.ok && g.info.ga4_art?.ok) && <Button kind="outline" size="sm" disabled={!!busy} onClick={() => void run('art', async () => { await api.refreshTraffic(); return '다시 확인했습니다.' })}>{busy === 'art' ? '확인하는 중' : '다시 확인'}</Button>}</Row>}
          <Row name="유튜브" use="쇼츠 올리기와 채널 통계" on={!!now.publish?.youtube}>{login('youtube', !!now.publish?.youtube, () => void run('youtube', () => connectYoutube(api)))}</Row>
          <Row name="유튜브 댓글" use="댓글 읽기와 답글" on={!!now.talk?.youtube} bad={now.talk?.youtube && now.talk.info?.youtube && !now.talk.info.youtube.ok ? now.talk.info.youtube.error : undefined}>{login('talk', !!now.talk?.youtube, () => void run('talk', () => connectYoutubeComments(api)))}</Row>
          <Row name="인스타그램" use="게시물 통계, 댓글, DM" on={!!now.insta?.token} bad={now.insta?.token_error}>{login('insta', !!now.insta?.token, () => void instagram())}</Row>
          <Row name="구글 드라이브, 메일" use="프로젝트 폴더와 메일" on={!!now.drive?.connected}><Link to="/drive" className="btn btn-outline btn-sm">드라이브 설정</Link></Row>
          {LOGIN_SITES.map(s => {
            const c = mine.data.find(x => x.url === s.url)
            return c ? <Mine key={s.url} c={c} use={s.use} busy={busy} run={run} again={() => void start(s.url, s.name)} off={() => void off(c)} />
              : <Row key={s.url} name={s.name} use={s.use} on={false}>{login(s.url, false, () => void start(s.url, s.name))}</Row>
          })}
          {extra.map(c => <Mine key={c.id} c={c} use={new URL(c.url).hostname} busy={busy} run={run} again={() => void start(c.url, c.name)} off={() => void off(c)} />)}
        </ul>}
        {mine.error && <p className="cn-bad">{mine.error}</p>}
        <form className="cn-add" onSubmit={e => { e.preventDefault(); void start(url.trim(), '') }}>
          <label htmlFor="cn-url">다른 사이트 추가</label>
          <input id="cn-url" className="input" type="url" value={url} placeholder="https:// 로 시작하는 MCP 주소" onChange={e => setUrl(e.target.value)} />
          <Button kind="outline" type="submit" disabled={!!busy || !url.trim()}>{busy && busy === url.trim() ? '찾는 중' : '연결'}</Button>
        </form>
      </section>

      <section className="section" aria-label="열쇠로 연결">
        <SectionHead title="열쇠로 연결" />
        <p className="cn-lead">로그인 연결을 받지 않는 곳입니다. 열쇠 화면에서 만든 열쇠를 복사하고 돌아와 붙여 넣기를 누르면 바로 연결됩니다.</p>
        {now && <ul className="cn-list">
          {KEY_SITES.map(k => <KeyRow key={k.id} site={k} read={t => keyOf(k.id, t)} save={v => SAVE[k.id](api, v)} on={keys[k.id].on} bad={keys[k.id].bad} busy={busy} run={run} />)}
          <Row name="네이버 검색광고" use="광고 성과와 집행" on={!!now.ads?.naver_token}><Link to="/review?s=ads&tab=autopilot" className="btn btn-outline btn-sm">광고 설정</Link></Row>
        </ul>}
      </section>

      <section className="section" aria-label="AI 회사">
        <SectionHead title="AI 회사" right={<Link to="/agents?tab=together">함께 묻기 ›</Link>} />
        <p className="cn-lead">{ais.data.length > 0 && ais.data.every(resting) ? '무료로 쓸 수 있는지 확인될 때까지 함께 묻기를 쉽니다. 지금은 열쇠를 등록해도 쓰지 않습니다.' : '연결한 AI끼리 답을 검토하고 한 답으로 정리합니다. 회사마다 한 달 한도를 따로 두고, 닿으면 그 AI만 쉽니다.'}</p>
        {ais.error && <p className="cn-bad">{ais.error}</p>}
        {ais.data.length > 0 && <ul className="cn-list">
          <Row name="Claude" use="인트라넷이 지금 쓰는 AI입니다" on><Link to="/agents?tab=console" className="btn btn-outline btn-sm">한도 보기</Link></Row>
          {AI_SITES.map(k => {
            const m = ais.data.find(x => x.provider === k.id)
            return <KeyRow key={k.id} site={k} read={t => aiKeyOf(k.id, t)} save={v => api.connectAi(k.id, v)} on={!!m?.key || !!m?.shared} state={m?.free ? '무료로 연결' : undefined} bad={m && !resting(m) ? m.error ?? undefined : undefined} busy={busy} run={run}
              also={k.id === 'openai' && !m?.key && !m?.shared ? <Button kind="outline" size="sm" disabled={!!busy} onClick={() => void run('share', async () => { await api.shareAiKey(); return '제작실에 등록한 ChatGPT 열쇠를 함께 씁니다.' })}>{busy === 'share' ? '확인하는 중' : '제작실 열쇠 같이 쓰기'}</Button> : undefined}
              off={m?.key || m?.shared ? () => void dropAi(k.id, k.name) : undefined} />
          })}
        </ul>}
      </section>

      {/* 야후는 사이트 관리 도구가 따로 없다(야후 도움말 SLN2217). '연결됨'이라고 적지 않는다 */}
      <section className="section" aria-label="따로 연결하지 않는 곳">
        <SectionHead title="따로 연결하지 않는 곳" />
        <p className="cn-lead">다른 검색엔진의 결과를 받아 쓰는 곳입니다. 그 검색엔진에 등록되면 함께 나옵니다.{yahoo && ` 야후에서 온 방문자는 ${shortDate(yahoo.day)} ${yahoo.now}명입니다.`}</p>
        {now && <ul className="cn-list">
          <Row name="야후" use="빙의 검색 결과를 씁니다" on={false} state={keys.bing.on ? '빙에 포함' : '빙 연결 전'}>{null}</Row>
          <Row name="야후 재팬" use="구글의 검색 기술을 씁니다. 계약은 2027년 3월 31일까지입니다" on={false} state={g?.google ? '구글에 포함' : '구글 연결 전'}>{null}</Row>
        </ul>}
      </section>
    </div>
  )
}

function Row({ name, use, on, state, bad, fix, children, below }: { name: string; use: string; on: boolean; /** '연결됨' 대신 적을 말 */ state?: string; bad?: string | null; fix?: string; children: ReactNode; below?: ReactNode }) {
  return (
    <li>
      <div className="cn-name"><b>{name}</b><span>{use}</span>
        {bad && <span className="cn-bad">{bad} {fix && <a href={fix} target="_blank" rel="noreferrer">{fix.includes('//analytics.google.com') ? '애널리틱스 열기' : '켜는 화면 열기'}</a>}</span>}</div>
      <span className={on ? 'cn-on' : 'cn-off'}>{state ?? (on ? '연결됨' : '연결 안 됨')}</span>
      <div className="cn-acts">{children}</div>
      {below}
    </li>
  )
}

type Run = (name: string, work: () => Promise<string | null | void>) => Promise<void>
function Mine({ c, use, busy, run, again, off }: { c: Connection; use: string; busy: string; run: Run; again: () => void; off: () => void }) {
  const { api } = useApp()
  return (
    <Row name={c.name} use={use} on={!c.error} bad={c.error}
      below={c.tools.length > 0 && <details className="cn-tools"><summary>할 수 있는 일 {c.tools.length}가지</summary><ul>{c.tools.map(t => <li key={t.name}>{t.title}</li>)}</ul></details>}>
      {c.error ? <Button kind="blue" size="sm" disabled={!!busy} onClick={again}>다시 연결</Button>
        : <Button kind="outline" size="sm" disabled={!!busy} onClick={() => void run(c.id, async () => { await api.checkConnection(c.id); return '잘 연결돼 있습니다.' })}>{busy === c.id ? '확인하는 중' : '확인'}</Button>}
      <Button kind="outline" size="sm" disabled={!!busy} onClick={off}>끊기</Button>
    </Row>
  )
}

function KeyRow({ site, read, save: put, on, state, bad, busy, run, also, off }: { site: { id: string; name: string; use: string; page: string; steps: string }; /** 복사한 글에서 열쇠만 */ read: (text: string) => string | null; save: (v: string) => Promise<unknown>; on: boolean; state?: string; bad?: string; busy: string; run: Run; also?: ReactNode; off?: () => void }) {
  const { toast } = useApp()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState<string | null>(null)
  const save = (text: string) => {
    const v = read(text)
    if (!v) { toast(`복사한 글이 ${site.name} 열쇠가 아닙니다. 열쇠를 다시 복사해 주세요.`); return }
    void run(site.id, async () => { await put(v); setOpen(false); setTyped(null); return `${site.name} 열쇠를 등록했습니다.` })
  }
  // 브라우저가 붙여 넣기를 막으면 직접 붙여 넣는 칸을 보여 준다
  const paste = async () => {
    let text: string
    try { text = await navigator.clipboard.readText() } catch { setTyped(''); return }
    save(text)
  }
  return (
    <Row name={site.name} use={site.use} on={on} state={state} bad={bad}
      below={open && <div className="cn-key">
        <p>{site.steps}</p>
        <div className="cn-acts">
          <a className="btn btn-outline btn-sm" href={site.page} target="_blank" rel="noreferrer"><ExternalLink size={14} /> 열쇠 화면 열기</a>
          {typed === null && <Button kind="blue" size="sm" disabled={!!busy} onClick={() => void paste()}><ClipboardPaste size={14} /> {busy === site.id ? '확인하는 중' : '붙여 넣고 연결'}</Button>}
          {also}
        </div>
        {typed !== null && <form className="cn-add" autoComplete="off" onSubmit={e => { e.preventDefault(); save(typed) }}>
          <input className="input" type="password" autoComplete="new-password" value={typed} autoFocus aria-label={`${site.name} 열쇠`} placeholder="열쇠 붙여 넣기" onChange={e => setTyped(e.target.value)} />
          <Button kind="blue" type="submit" disabled={!!busy || !typed.trim()}>{busy === site.id ? '확인하는 중' : '연결'}</Button>
        </form>}
      </div>}>
      <Button kind={on || open ? 'outline' : 'blue'} size="sm" disabled={!!busy} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '닫기' : on ? '열쇠 바꾸기' : state ? '열쇠 넣기' : '연결'}</Button>
      {off && !open && <Button kind="outline" size="sm" disabled={!!busy} onClick={off}>끊기</Button>}
    </Row>
  )
}
