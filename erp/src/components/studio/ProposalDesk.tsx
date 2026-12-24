// 제작실 › 제안서 (2026-12-24 대표 "콘텐츠 제작실에 '제안서' 항목 넣어주고 첨부한 파일을 바탕으로 템플릿을 만들어줘")
//  - 편집은 캐러셀과 같은 화면(StudioEditor). 게시물이 아니라서 검수 · 게시 · 광고로 보내지 않고 PDF 로 받음
import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { dateTimeLabel } from '../../lib/date'
import { useAction, useApp, useAsync } from '../../lib/app'
import { useRouter } from '../../lib/router'
import { defaultTitle, emptyDoc, pageCount, pageName, slotsOf, weekOf, type StudioDoc } from '../../lib/studio/model'
import { loadPictures, type Pictures } from '../../lib/studio/pictures'
import type { StudioRow } from '../../lib/studio/studioApi'
import { Button } from '../ui'
import { PageCanvas } from './PageCanvas'

const NONE: Pictures = {}
let kept: StudioDoc | null = null
const sample = () => (kept ??= emptyDoc('proposal', new Date(), true))

export function ProposalDesk() {
  const { api, version, profiles } = useApp()
  const { navigate } = useRouter()
  const { run, busy } = useAction()
  const { data: list, loading, error, reload } = useAsync(() => api.studioProposals(), [api, version], [] as StudioRow[])
  const make = async () => {
    const doc = emptyDoc('proposal', new Date(), true), id = crypto.randomUUID()
    if (await run(async () => {
      // 마지막 장(회사 정보)은 늘 같으므로 가장 최근 제안서에서 그대로 가져옴
      const last = list[0] && (await api.studioItem(list[0].id))?.doc.pages.at(-1), end = doc.pages.at(-1)!
      if (last?.[0] === 'end') doc.pages[doc.pages.length - 1] = [end[0], end[1], ...last.slice(2)]
      await api.saveStudio({ id, revision: 0, series: 'proposal', week: weekOf(), doc, title: defaultTitle('proposal', doc) })
    })) navigate(`/review?edit=${id}`)
  }
  const doc = sample()
  return (
    <div className="st">
      <p className="st-note">글과 사진을 넣고 'PDF 저장'을 누르면 A4 가로 비율(1528 X 1080) 제안서가 됩니다. 글이 칸보다 길면 잘리지 않고 글자가 작아지며, 어느 글인지 알려 드립니다.</p>
      {error && <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>}
      {list.length > 0 && <section className="st-week">
        <header><h2>만든 제안서</h2></header>
        <ul className="st-decks">{list.map(i => <li key={i.id}><Deck item={i} by={profiles.find(p => p.id === i.created_by)?.name} onOpen={() => navigate(`/review?edit=${i.id}`)} /></li>)}</ul>
      </section>}
      <section className="st-week">
        <header><h2>기본 템플릿</h2><span className="rv-sub">{pageCount('proposal', doc)}장</span><span className="st-more"><Button kind="primary" size="sm" disabled={busy || loading} onClick={() => void make()}><Plus size={13} /> 이 템플릿으로 시작</Button></span></header>
        <ol className="st-decks">{doc.pages.map((_, n) => <li key={n}><span className="st-deck"><PageCanvas series="proposal" doc={doc} pics={NONE} page={n} width={640} wait={n * 20} label={`${n + 1}번째 장 ${pageName('proposal', doc, n)}`} /><span className="rv-sub">{n + 1}. {pageName('proposal', doc, n)}</span></span></li>)}</ol>
      </section>
    </div>
  )
}

function Deck({ item, by, onOpen }: { item: StudioRow; by?: string; onOpen: () => void }) {
  const { api } = useApp()
  const [pics, setPics] = useState<Pictures>(NONE)
  useEffect(() => {
    let live = true
    loadPictures(api, item.doc, slotsOf('proposal', item.doc, 0)).then(p => { if (live) setPics(p) }).catch(() => undefined)
    return () => { live = false }
  }, [api, item])
  return (
    <button type="button" className="st-card" onClick={onOpen}>
      <span className="st-deckpic"><PageCanvas series="proposal" doc={item.doc} pics={pics} page={0} width={640} label={`${item.title} 표지`} /></span>
      <span className="st-info"><b>{item.title}</b><span className="rv-sub">{by && <><span>{by}</span> · </>}<span>{dateTimeLabel(item.updated_at)} 고침</span></span></span>
    </button>
  )
}
