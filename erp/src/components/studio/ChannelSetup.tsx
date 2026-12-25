// 채널 연결 (2026-12-24 대표 '유튜브 무료로 업데이트할 수 있는 다른 도구 찾아봐' · '배포하기 누르면 바로 배포되는 시스템으로') — 관리자가 처음 한 번만
// 유튜브는 구글 로그인 창에서 허용하면 끝(YouTube Data API · 무료), 인스타그램 · 틱톡은 Buffer 열쇠. 열쇠와 토큰은 금고에만 있고 화면에 다시 나오지 않는다
import { useState } from 'react'
import { KeyRound, Link2 } from 'lucide-react'
import { Button, SectionHead } from '../ui'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { youtubeCode } from '../../lib/gdrive'
import { TrafficSetup } from './TrafficSetup'
import type { Channel, PublishLinks } from '../../lib/reelPublish'

// 체험 모드에는 구글 로그인 창을 띄우지 않음
const demo = !import.meta.env.VITE_SUPABASE_URL

export function ChannelSetup() {
  const { api, version, bump, toast } = useApp()
  const ready = useAsync(() => api.publishReady(), [api, version], null as PublishLinks | null)
  const channels = useAsync(() => (ready.data?.youtube ? api.publishChannels() : Promise.resolve([])), [api, ready.data?.youtube, version], [] as Channel[])
  const [busy, setBusy] = useState(false)
  const youtube = channels.data.find(c => c.service === 'youtube' && c.direct)
  if (!ready.data) return null
  const connect = async () => {
    setBusy(true)
    try {
      const id = demo ? 'demo' : await api.getGoogleClientId()
      if (!id) { toast('회사 구글 로그인 연결이 먼저 필요합니다. (드라이브 설정)'); return }
      const c = await api.connectYoutube(demo ? 'demo' : await youtubeCode(id))
      toast(c?.problem ?? `유튜브 채널 '${c?.name ?? ''}'을 연결했습니다.`)
      bump()
    } catch (e) { toast(friendlyError(e)) } finally { setBusy(false) }
  }
  return (
    <section className="card ve-card">
      <SectionHead title="채널 연결" />
      <ul className="cs-list">
        <li><div><b>유튜브</b>
          {!ready.data.youtube ? <span>더위클리 채널이 있는 구글 계정으로 로그인하고 모두 허용해 주세요. 한 번만 하면 됩니다.</span>
            : youtube?.problem ? <span className="ve-error">{youtube.problem} {youtube.fix && <a className="rv-link" href={youtube.fix} target="_blank" rel="noreferrer">켜는 화면 열기</a>}</span>
            : <span>{youtube ? `'${youtube.name}'에 바로 올립니다.` : channels.error ?? '채널을 확인하는 중'}</span>}</div>
          {youtube?.problem && <Button kind="outline" size="sm" onClick={() => channels.reload()}>다시 확인</Button>}
          <Button kind={ready.data.youtube ? 'outline' : 'primary'} size="sm" disabled={busy} onClick={() => void connect()}><Link2 size={14} /> {busy ? '연결하는 중' : ready.data.youtube ? '다시 연결' : '유튜브 연결'}</Button></li>
        <li><div><b>인스타그램, 틱톡</b>{ready.data.buffer && <span>Buffer 열쇠가 등록돼 있습니다.</span>}</div>{!ready.data.buffer && <KeyForm />}</li>
        <TrafficSetup />
      </ul>
    </section>
  )
}

function KeyForm() {
  const { api, bump, toast } = useApp()
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try { await api.savePublishKey(value.trim()); setValue(''); toast('채널 열쇠를 등록했습니다.'); bump() } catch (e) { toast(friendlyError(e)) } finally { setBusy(false) }
  }
  return (
    <form className="cs-key" autoComplete="off" onSubmit={e => { e.preventDefault(); void save() }}>
      <ol>
        <li><a href="https://publish.buffer.com/settings/api" target="_blank" rel="noreferrer">Buffer 설정의 API 화면</a>을 열고 새 열쇠를 만듭니다.</li>
        <li>권한은 posts, account, assets의 read와 write를 모두 켭니다.</li>
        <li>만든 열쇠를 아래에 붙여 넣고 등록을 누릅니다.</li>
      </ol>
      <div><input className="input" type="password" autoComplete="new-password" value={value} aria-label="채널 열쇠" placeholder="열쇠 붙여 넣기" onChange={e => setValue(e.target.value)} />
        <Button kind="primary" size="sm" type="submit" disabled={busy || value.trim().length < 20}><KeyRound size={14} /> 등록</Button></div>
    </form>
  )
}
