// 광고 단계, 집행안 아래: 다음 주 광고 소재를 한 번에 승인 (2026-12-25 대표 '시작, 주 1회 승인')
//  금요일에 저절로 만든 초안을 보고, 쓰지 않을 것만 빼고 승인. 여기서 광고를 켜거나 예산을 바꾸는 단추를 두지 말 것
import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { useAction, useApp, useAsync } from '../../lib/app'
import { dateTimeLabel, shortDate, todayKey } from '../../lib/date'
import type { AdBatch, AdBatchDesk, AdBatchItem } from '../../lib/studio/adBatchApi'
import { Button, Empty, Field, Modal } from '../ui'
import './AdBatchCard.css'

const NAME: Record<AdBatchItem['channel'], string> = { instagram: '인스타그램', google: '구글 검색', naver: '네이버 검색' }

export function AdBatchCard() {
  const { api, version } = useApp()
  const { run, busy } = useAction()
  const desk = useAsync(() => api.adBatchDesk(), [api, version], null as AdBatchDesk | null)
  const { data, loading, error, reload } = useAsync(() => api.adBatches(), [api, version], [] as AdBatch[])
  const [off, setOff] = useState<string[]>([])
  const [back, setBack] = useState<string | null>(null)
  const b = data[0], may = !!desk.data?.may, waiting = b?.status === '승인 대기', writing = b?.status === '쓰는 중'
  useEffect(() => {
    if (!writing) return
    const t = window.setInterval(reload, 8000)
    return () => window.clearInterval(t)
  }, [writing, reload])
  const picks = b ? b.items.filter(i => !off.includes(i.id)).map(i => i.id) : []
  const make = may && !waiting && !writing && !(b?.status === '승인' && b.week_on > todayKey()) && <Button kind="outline" size="sm" disabled={busy} onClick={() => void run(async () => { await api.makeAdBatch(); setOff([]); reload() }, '만들고 있습니다. 1분쯤 걸립니다.')}>지금 만들기</Button>
  return (
    <section className="abc" aria-label="다음 주 광고 소재">
      <header>
        <h2>{b ? `${shortDate(b.week_on)} 주 광고 소재` : '다음 주 광고 소재'}</h2>
        <p>{error && !loading ? error : writing ? '만들고 있습니다. 1분쯤 걸립니다.' : waiting ? '쓰지 않을 것만 체크를 끄고 승인해 주세요.' : b?.status === '승인' ? `${b.decided_at ? dateTimeLabel(b.decided_at) : ''} 승인 ${b.items.filter(i => i.picked).length}개` : b?.status === '돌려보냄' ? `돌려보냄${b.decide_note ? `: ${b.decide_note}` : ''}` : b?.status === '실패' ? b.error : desk.data?.on ? '금요일 아침에 만들어 알려 드립니다.' : '금요일 자동 만들기가 꺼져 있습니다.'}</p>
        <span className="abc-btns">
          {error && !loading && <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button>}
          {make}
          {may && desk.data && <Button kind="outline" size="sm" disabled={busy} onClick={() => void run(() => api.switchAdBatch(!desk.data!.on), desk.data!.on ? '금요일 자동 만들기를 껐습니다.' : '금요일마다 저절로 만듭니다.')}>{desk.data.on ? '자동 만들기 끄기' : '자동 만들기 켜기'}</Button>}
          {waiting && (may ? <>
            <Button kind="outline" size="sm" disabled={busy} onClick={() => setBack('')}>돌려보내기</Button>
            <Button size="sm" disabled={busy || !picks.length} onClick={() => void run(() => api.decideAdBatch(b, true, picks, ''), `${picks.length}개를 승인했습니다.`)}>{picks.length}개 승인</Button>
          </> : <span className="rv-sub">대표 승인을 기다림</span>)}
        </span>
      </header>
      {waiting && b.error && <p className="rv-sub">{b.error}</p>}
      {b && b.status !== '쓰는 중' && b.items.length > 0 && b.status !== '돌려보냄' && <ul>{b.items.filter(i => waiting || i.picked).map(i => <li key={i.id} className={off.includes(i.id) && waiting ? 'is-off' : undefined}>
        <Look i={i} />
        <div>
          <span className="abc-top">{waiting && may ? <label><input type="checkbox" checked={!off.includes(i.id)} onChange={e => setOff(o => (e.target.checked ? o.filter(x => x !== i.id) : [...o, i.id]))} /> {NAME[i.channel]}</label> : <span>{NAME[i.channel]}</span>}</span>
          <b>{i.title}</b>
          {i.description && <p>{i.description}</p>}
          {i.body && <p>{i.body}</p>}
          <p className="rv-sub">{i.why}</p>
          <span className="abc-links"><a href={i.landing} target="_blank" rel="noreferrer">여는 페이지</a>{b.status === '승인' && i.photo && <button type="button" className="link-btn" disabled={busy} onClick={() => void run(() => savePicture(i))}><Download size={13} aria-hidden="true" /> 이미지 받기</button>}</span>
        </div>
      </li>)}</ul>}
      {!b && loading && <Empty>불러오는 중</Empty>}
      {back !== null && b && <Modal title="소재 돌려보내기" onClose={() => setBack(null)} actions={<>
        <Button kind="outline" onClick={() => setBack(null)}>닫기</Button>
        <Button disabled={busy} onClick={async () => { if (await run(() => api.decideAdBatch(b, false, [], back), '돌려보냈습니다.')) setBack(null) }}>돌려보내기</Button>
      </>}><Field label="고칠 점 (다음에 만들 때 반영합니다)"><textarea rows={3} value={back} maxLength={1000} onChange={e => setBack(e.target.value)} /></Field></Modal>}
    </section>
  )
}

/** 이미지 모습. 인스타그램은 사진 아래 흰 칸에 글 두 줄, 검색광고는 사진만 (글자를 얹으면 매체가 받지 않음) */
function Look({ i }: { i: AdBatchItem }) {
  return <figure className={i.channel === 'instagram' ? 'is-tall' : undefined}>
    {i.photo ? <img src={i.photo.image_url} alt={i.photo.title} loading="lazy" /> : <i />}
    {i.channel === 'instagram' && <figcaption>{i.lines.map(l => <span key={l}>{l}</span>)}</figcaption>}
  </figure>
}
async function savePicture(i: AdBatchItem) {
  const { adPicture } = await import('../../lib/studio/adPicture')
  const url = URL.createObjectURL(await adPicture(i)), a = document.createElement('a')
  a.href = url; a.download = `${NAME[i.channel]}_${i.title.replace(/[\\/:*?"<>|]/g, '')}.jpg`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
