// 제작실 › 팝업 아이템 › 팝업 아이템 찾기: 홈페이지에 올린 아이템을 주와 분류, 낱말로 찾음 (2026-12-31 대표 '한주간에 팝업 아이템들을 정리하는 개념으로 만들어 db화')
import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { useApp, useAsync } from '../../lib/app'
import { weekName } from '../../lib/studio/autoMake'
import type { ItemInfo, PostedItem } from '../../lib/studio/popupItemApi'
import { FIND_PAGE } from '../../lib/studio/popupItemFind'
import { Button, Empty, SectionHead } from '../ui'

const NONE: ItemInfo = { counts: [], used: {}, left: 0, at: null }
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`
const sum = (l: ItemInfo['counts']) => l.reduce((a, c) => a + c[2], 0)

export function PostedItems() {
  const { api, version } = useApp()
  const info = useAsync(() => api.postedInfo(), [api, version], NONE), { counts, used, left } = info.data
  const weeks = useMemo(() => [...new Set(counts.map(c => c[0]))], [counts])
  // 처음에는 가장 새 주. '' 는 모든 주
  const [picked, setWeek] = useState<string | null>(null), week = picked ?? weeks[0] ?? '', [cat, setCat] = useState(''), [typed, setTyped] = useState(''), [words, setWords] = useState('')
  useEffect(() => { const t = setTimeout(() => setWords(typed.trim()), 300); return () => clearTimeout(t) }, [typed])
  const key = `${week}|${cat}|${words}`, [more, setMore] = useState({ key: '', page: 0 }), page = more.key === key ? more.page : 0
  const list = useAsync(async () => {
    if (!weeks.length) return { key, rows: [] as PostedItem[], total: 0 }
    const got = await Promise.all(Array.from({ length: page + 1 }, (_, i) => api.findPosted({ week, cat, words, page: i })))
    return { key, rows: got.flatMap(g => g.rows), total: got[0].total }
  }, [api, key, page, weeks.length], { key: '', rows: [] as PostedItem[], total: 0 })
  const mine = counts.filter(c => !week || c[0] === week), cats = [...new Set(mine.map(c => c[1]))].map(c => [c, sum(mine.filter(x => x[1] === c))] as const).sort((a, b) => b[1] - a[1])
  const failed = info.error || list.error, { rows, total } = list.data
  return <section className="card pop-posted">
    <SectionHead title="팝업 아이템 찾기" count={sum(counts)} />
    <p className="rv-sub">홈페이지에 올린 팝업 아이템이 저절로 모입니다. 하우투는 앞 주에 올린 것을 여덟 분류에서 골라 만듭니다.</p>
    <div className="pop-find">
      <select aria-label="올린 주" value={week} onChange={e => { setWeek(e.target.value); setCat('') }}>
        {weeks.map(w => <option key={w} value={w}>{`${w.slice(0, 4)}년 ${weekName(w)} (${md(w)}부터) ${sum(counts.filter(c => c[0] === w))}건`}</option>)}
        <option value="">모든 주</option>
      </select>
      <label><Search size={14} aria-hidden="true" /><input type="search" value={typed} onChange={e => setTyped(e.target.value)} placeholder="팝업이나 아이템 이름" aria-label="팝업이나 아이템 이름으로 찾기" /></label>
    </div>
    <div className="pop-cats" role="group" aria-label="분류로 보기">
      <button type="button" aria-pressed={!cat} onClick={() => setCat('')}>전체 {sum(mine)}</button>
      {cats.map(([c, n]) => <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(cat === c ? '' : c)}>{c || '분류 없음'} {n}</button>)}
    </div>
    {failed ? <p className="rv-sub">{failed} <Button kind="outline" size="sm" onClick={() => { info.reload(); list.reload() }}>다시 불러오기</Button></p>
      : rows.length ? <ul className="pop-grid pop-wide">{rows.map(i => <li key={i.idx}><a href={i.url} target="_blank" rel="noreferrer">
        {i.photo || i.thumb ? <img src={i.thumb ?? i.photo!} alt="" loading="lazy" decoding="async" width={504} height={630} /> : <span className="pop-none">{i.cat}</span>}
        <b>{i.heading ?? i.popup}</b>{i.heading && <span className="rv-sub">{i.popup}</span>}
        <span className="rv-sub">{[i.cat, md(i.posted_on), `방문 ${i.views}명`].map(x => <span key={x}>{x}</span>)}</span>
        {used[i.idx] && <span className="pop-used">하우투 {md(used[i.idx])}</span>}</a></li>)}</ul>
      : <Empty>{info.loading || list.loading ? '불러오는 중' : counts.length ? '찾는 아이템이 없습니다.' : '아직 모은 아이템이 없습니다.'}</Empty>}
    {rows.length < total && <Button kind="outline" size="sm" disabled={list.loading} onClick={() => setMore({ key, page: page + 1 })}>{Math.min(FIND_PAGE, total - rows.length)}건 더 보기 (전체 {total}건)</Button>}
    {left > 0 && <p className="rv-sub">{left}건은 아이템 이름과 원본 사진을 읽는 중입니다.</p>}
  </section>
}
