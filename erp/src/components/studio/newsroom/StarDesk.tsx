// 취재·기사 › 아티스트 일정 (2027-01-02 대표 '각 엔터테인먼트 회사의 아티스트 스케줄과 펜클럽의 아트스트 스케줄을 취합해서 취제 일정 짜는 기능' · '아트스트 종류에 따라 구분 · 스포츠 스타일정도 추가 · 소속사도 구분')
//  왼쪽은 저절로 모은 일정, 오른쪽은 고른 것의 날짜와 시각을 보고 취재 일정에 넣는 칸. 사람이 누르기 전에는 아무것도 취재 일정에 넣지 않는다
import { useMemo, useState, type FormEvent } from 'react'
import { ExternalLink, Plus, RefreshCw, X } from 'lucide-react'
import { friendlyError } from '../../../lib/api'
import { useApp, useAsync } from '../../../lib/app'
import { addDays, dateTimeLabel, shortDate, todayKey, weekday } from '../../../lib/date'
import { useRouter } from '../../../lib/router'
import type { NewSource, StarApi } from '../../../lib/studio/starApi'
import { CATS, clash, CLOSED, groupsOf, KINDS, moved, pick, planned, recommend, stale, START, starsOf, suggest, toEvent, weeksOf, canVisit, type Filter, type Kind, type Plan, type PopupLite, type Star, type StarPerson, type StarRow, type StarSource, type Way } from '../../../lib/studio/stars'
import { scheduleLimits, type NewsEvent } from '../../../lib/studio/newsSchedule'
import { Badge, Button, Chip, Empty } from '../../ui'
import './stars.css'

interface Board { star: StarApi; sources: StarSource[]; people: StarPerson[]; rows: StarRow[]; popups: PopupLite[] }
const LIST = 60
const WAYS: { key: Way; label: string }[] = [{ key: 'visit', label: '직접 가서 취재' }, { key: 'write', label: '해외, 발매, 방송' }, { key: 'all', label: '모두' }]
const day = (d: string) => `${shortDate(d)} (${weekday(d)})`

export default function StarDesk({ events, saved, onSave }: { /** 편집안의 제안까지 */ events: NewsEvent[]; saved: NewsEvent[]; onSave: (e: NewsEvent) => Promise<void> }) {
  const { api, toast } = useApp(), { navigate } = useRouter(), today = todayKey()
  const { data, error, reload } = useAsync<Board | null>(async () => {
    const star = await api.starDesk(), [got, popups] = await Promise.all([star.load(), api.listPopups()])
    return { star, ...got, popups }
  }, [api], null)
  const [f, setF] = useState<Filter>(START), [more, setMore] = useState(LIST), [manage, setManage] = useState(false), [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<Record<string, Plan & { who: string }>>({})
  const stars = useMemo(() => (data ? starsOf(data.rows, data.sources, data.people, data.popups, today) : []), [data, today])
  if (error) return <Empty>{error} <Button kind="outline" onClick={reload}>다시 불러오기</Button></Empty>
  if (!data) return <Empty>아티스트 일정을 불러오는 중</Empty>

  const set = (v: Partial<Filter>) => { setF({ ...f, ...v }); setMore(LIST) }
  const base = pick(stars, { ...f, kind: '', group: '' }, today), shown = pick(stars, f, today), weeks = weeksOf(shown.slice(0, more), today)
  const inKind = f.kind ? base.filter(s => s.kind === f.kind) : base, groups = [...inKind.flatMap(groupsOf).reduce((m, g) => m.set(g, (m.get(g) ?? 0) + 1), new Map<string, number>())].sort((a, b) => a[0].localeCompare(b[0], 'ko'))
  const live = (s: Star) => { const e = planned(s, saved); return e && e.status !== 'cancelled' ? e : undefined }
  const toggle = (s: Star) => setPicked(({ [s.id]: had, ...rest }) => (had ? rest : { ...rest, [s.id]: { ...suggest(s, today), who: Object.values(rest).at(-1)?.who ?? '' } }))
  const cart = stars.filter(s => picked[s.id] && !live(s)).sort((a, b) => `${picked[a.id].day}${picked[a.id].time}`.localeCompare(`${picked[b.id].day}${picked[b.id].time}`))
  const hints = recommend(stars, saved.filter(e => e.status !== 'cancelled'), today).filter(s => !picked[s.id]), news = moved(data.rows, saved), bad = data.sources.filter(s => stale(s)), last = data.sources.map(s => s.ok_at ?? '').sort().at(-1)
  const mine = stars.flatMap(s => { const e = live(s); return e ? [e] : [] }).sort((a, b) => a.starts_at.localeCompare(b.starts_at))

  const run = async (work: () => Promise<unknown>, say = '') => { setBusy(true); try { await work(); if (say) toast(say) } catch (e) { toast(friendlyError(e)) } finally { setBusy(false) } }
  const put = () => run(async () => {
    let n = 0
    try {
      for (const s of cart) {
        const p = picked[s.id]
        await onSave(toEvent(s, p, p.who, today, planned(s, saved))); n++
        setPicked(({ [s.id]: _, ...rest }) => rest)
      }
    } finally { if (n) toast(`취재 일정에 ${n}건 넣었습니다.`) }
  })
  const gather = () => run(async () => { const r = await data.star.gather(); reload(); toast(r.tried ? `${r.tried}곳 가운데 ${r.ok}곳을 새로 읽었습니다.` : '방금 읽어서 새로 읽을 곳이 없습니다.') })

  return <div className="stdk">
    <div className="nd-line">
      <p className="nd-quiet">{last ? `${dateTimeLabel(last)}에 모음. 매일 아침 6시 40분에 새로 모읍니다.` : '아직 모은 일정이 없습니다. ‘지금 모으기’를 눌러 주세요.'}{bad.length > 0 && ` ${bad.length}곳은 확인 안 됨.`}</p>
      <div className="nd-actions">
        <Button size="sm" kind="outline" disabled={busy} onClick={() => void gather()}><RefreshCw size={14} /> 지금 모으기</Button>
        <Button size="sm" kind={manage ? 'primary' : 'outline'} aria-expanded={manage} onClick={() => setManage(!manage)}>인물·모으는 곳</Button>
      </div>
    </div>
    {news.map(({ event, say }) => <p key={event.id} className="nd-alert stdk-moved"><b>{event.title}</b> {say} <button type="button" className="nd-link" onClick={() => navigate(`/review?s=news&event=${event.id}`)}>취재 일정 고치기</button></p>)}
    {manage && <Manage data={data} busy={busy} run={run} reload={reload} />}

    <div className="stdk-filter">
      <div className="stdk-chips" role="group" aria-label="취재 방법">{WAYS.map(w => <Chip key={w.key} active={f.way === w.key} onClick={() => set({ way: w.key, group: '' })}>{w.label} {pick(stars, { ...f, way: w.key, kind: '', group: '' }, today).length}</Chip>)}</div>
      <div className="stdk-chips" role="group" aria-label="종류"><Chip active={!f.kind} onClick={() => set({ kind: '', group: '' })}>모든 종류 {base.length}</Chip>{KINDS.map(k => ({ k, n: base.filter(s => s.kind === k).length })).filter(x => x.n || x.k === f.kind || x.k !== '그 밖').map(({ k, n }) => <Chip key={k} active={f.kind === k} onClick={() => set({ kind: k, group: '', ...(n || !pick(stars, { ...f, way: 'all', kind: k, group: '' }, today).length ? {} : { way: 'all' as Way }) })}>{k} {n}</Chip>)}</div>
      <div className="stdk-selects">
        <select aria-label={f.kind === '스포츠 스타' ? '구단' : '소속사'} value={f.group} onChange={e => set({ group: e.target.value })}><option value="">{f.kind === '스포츠 스타' ? '모든 구단' : '모든 소속사'}</option>{groups.map(([g, n]) => <option key={g} value={g}>{g} ({n})</option>)}</select>
        <select aria-label="일정 종류" value={f.cat} onChange={e => set({ cat: e.target.value as Filter['cat'] })}><option value="">모든 일정</option>{CATS.map(c => <option key={c}>{c}</option>)}</select>
        <select aria-label="누가 올린 일정인지" value={f.owner} onChange={e => set({ owner: e.target.value as Filter['owner'] })}><option value="">공식과 팬 모두</option><option value="공식">소속사 공식</option><option value="모음">발표 모음</option><option value="팬">팬, 개인</option><option value="더위클리">우리 팝업 스케줄</option></select>
        <select aria-label="기간" value={f.weeks} onChange={e => set({ weeks: Number(e.target.value), group: '' })}><option value={4}>앞으로 4주</option><option value={12}>앞으로 12주</option><option value={0}>모든 기간</option></select>
        <input type="search" aria-label="일정 검색" placeholder="이름, 장소 검색" value={f.find} onChange={e => set({ find: e.target.value })} />
      </div>
    </div>

    <div className="stdk-cols">
      <div className="stdk-list">
        {!shown.length && <div className="nd-box"><b>조건에 맞는 일정이 없습니다.</b><p className="nd-quiet">{f.kind === '스포츠 스타' && f.weeks ? '시즌이 시작되기 전일 수 있습니다. 기간을 늘려 보세요.' : '기간을 늘리거나 조건을 줄여 보세요.'}</p><div className="nd-actions"><Button size="sm" kind="outline" onClick={() => set({ weeks: 0 })}>모든 기간 보기</Button><Button size="sm" kind="outline" onClick={() => set(START)}>처음 조건으로</Button></div></div>}
        {weeks.map(w => <section key={w.monday} aria-label={`${shortDate(w.monday)} 주`}>
          <h3 className="stdk-week">{shortDate(w.monday)} ~ {shortDate(addDays(w.monday, 6))} <span>{w.rows.length}건</span></h3>
          <ul>{w.rows.map(s => <Row key={s.id} s={s} on={!!picked[s.id]} mine={live(s)} busy={busy} onPick={() => toggle(s)} onOpen={id => navigate(`/review?s=news&event=${id}`)} onInside={navigate}
            onHide={s.owner === '더위클리' && s.ids.length === 1 ? undefined : () => void run(async () => { await data.star.hide(s.ids, true); reload() }, '목록에서 뺐습니다.')} />)}</ul>
        </section>)}
        {cart.length > 0 && <Button kind="primary" className="stdk-jump" onClick={() => document.querySelector('.stdk-plan')?.scrollIntoView({ block: 'start' })}>고른 {cart.length}건으로 취재 일정 짜기</Button>}
        {shown.length > more && <Button kind="outline" block onClick={() => setMore(more + LIST)}>{shown.length - more}건 더 보기</Button>}
      </div>

      <aside className="stdk-plan" aria-label="취재 일정 짜기">
        <div className="nd-box">
          <h3>취재 일정 짜기 {cart.length > 0 && <span className="nd-quiet">{cart.length}건</span>}</h3>
          {cart.length ? <>
            <ol className="stdk-cart">{cart.map(s => { const p = picked[s.id], edit = (v: Partial<typeof p>) => setPicked({ ...picked, [s.id]: { ...p, ...v } }), hit = clash(p, s.id, [...events, ...cart.filter(x => x.id !== s.id).map(x => ({ id: x.id, title: x.title, status: 'tentative' as const, starts_at: `${picked[x.id].day}T${picked[x.id].time}:00+09:00` }))]), out = p.day < s.starts_on || p.day > s.ends_on
              return <li key={s.id}>
                <div className="stdk-head"><b>{s.title}</b><button type="button" aria-label={`${s.title} 빼기`} onClick={() => toggle(s)}><X size={16} /></button></div>
                <div className="stdk-when nd-form"><label>날짜<input type="date" required value={p.day} min={today} onChange={e => { if (e.target.value) edit({ day: e.target.value }) }} /></label><label>{canVisit(s) ? '도착' : '기사 준비'}<input type="time" required value={p.time} onChange={e => { if (e.target.value) edit({ time: e.target.value }) }} /></label><label>담당<input value={p.who} maxLength={scheduleLimits.assignee} placeholder="나중에" onChange={e => edit({ who: e.target.value })} /></label></div>
                {out && <p className="nd-quiet">원래 일정은 {day(s.starts_on)}{s.ends_on !== s.starts_on && ` ~ ${day(s.ends_on)}`}입니다.</p>}
                {hit && <p className="nd-alert">두 시간 안에 ‘{hit}’ 일정이 있습니다.</p>}
              </li> })}</ol>
            <Button kind="primary" block disabled={busy} onClick={() => void put()}>취재 일정에 {cart.length}건 넣기</Button>
            <p className="nd-quiet">‘미확정’으로 들어갑니다. 취재 허락을 받으면 취재 일정에서 ‘확정’으로 바꿔 주세요.</p>
          </> : <ol className="stdk-how"><li>왼쪽에서 취재할 일정의 ‘고르기’를 누릅니다.</li><li>여기에 제안한 날짜와 시각이 나오면 맞게 고칩니다.</li><li>‘취재 일정에 넣기’를 누르면 볼 것과 출처까지 함께 들어갑니다.</li></ol>}
        </div>
        {hints.length > 0 && <div className="nd-box"><h3>먼저 볼 만한 일정</h3><ul className="stdk-hints">{hints.map(s => <li key={s.id}><span><b>{s.title}</b><small>{day(s.starts_on)}{s.ends_on !== s.starts_on && ` ~ ${day(s.ends_on)}`}, {s.cat}</small></span><Button size="sm" kind="outline" onClick={() => toggle(s)}>고르기</Button></li>)}</ul><p className="nd-quiet">앞으로 4주 안에 국내에서 열리고, 허락을 받을 날이 사흘 넘게 남은 일정입니다.</p></div>}
        {mine.length > 0 && <div className="nd-box"><h3>취재 일정에 넣은 것 <span className="nd-quiet">{mine.length}건</span></h3><ul className="stdk-hints">{mine.slice(0, 8).map(e => <li key={e.id}><button type="button" className="nd-link" onClick={() => navigate(`/review?s=news&event=${e.id}`)}>{dateTimeLabel(e.starts_at)} {e.title}</button></li>)}</ul></div>}
      </aside>
    </div>
    <p className="nd-quiet">가수와 드라마, 영화 일정의 일부는 <a href="https://kpopcal.com" target="_blank" rel="noreferrer">K-pop Calendar</a>의 자료입니다 (<a href="https://creativecommons.org/licenses/by/4.0/deed.ko" target="_blank" rel="noreferrer">CC BY 4.0</a>, 분류와 회사 이름을 우리말로 고침). 공항과 숙소처럼 사생활에 닿는 일정은 모으지 않습니다.</p>
  </div>
}

function Row({ s, on, mine, busy, onPick, onOpen, onHide, onInside }: { s: Star; on: boolean; mine?: NewsEvent; busy: boolean; onPick: () => void; onOpen: (id: string) => void; onHide?: () => void; onInside: (to: string) => void }) {
  const who = [s.kind === '스포츠 스타' ? s.sport : s.kind, s.names.length ? s.names.join(', ') : s.who, s.teams.length ? '' : s.agency].filter(Boolean)
  return <li className={`stdk-row${on ? ' on' : ''}`}>
    <div className="stdk-date"><b>{day(s.starts_on)}</b>{s.ends_on !== s.starts_on && <span>~ {day(s.ends_on)}</span>}<span>{s.time || (s.cat === '발매' ? '' : '시각 미정')}</span></div>
    <div className="stdk-what">
      <b>{s.title}</b>
      <span>{who.join(' · ')}</span>
      <span>{s.place || (s.cat === '발매' || s.cat === '방송' || s.cat === '예매' || s.cat === '개봉·첫 방송' ? '' : '장소 미정')}</span>
      <span className="stdk-from"><Badge>{s.cat}</Badge><Badge tone={s.owner === '공식' ? 'blue' : 'outline'}>{s.owner === '공식' ? '소속사 공식' : s.owner === '팬' ? '팬, 개인' : s.owner === '모음' ? '발표 모음' : '우리 팝업'}</Badge>
        {s.from.map(x => x.url.startsWith('/') ? <button key={x.url} type="button" className="nd-link" onClick={() => onInside(x.url)}>{x.name}</button> : <a key={x.name + x.url} href={x.url} target="_blank" rel="noreferrer">{x.name} <ExternalLink size={12} aria-hidden="true" /></a>)}</span>
    </div>
    <div className="stdk-do">{mine ? <Button size="sm" kind="outline" onClick={() => onOpen(mine.id)}>넣음, 열기</Button> : <><Button size="sm" kind={on ? 'primary' : 'outline'} aria-pressed={on} onClick={onPick}>{on ? '고름' : '고르기'}</Button>{onHide && <button type="button" className="stdk-hide" disabled={busy} onClick={onHide}>목록에서 빼기</button>}</>}</div>
  </li>
}

const OWN: Record<StarSource['owner'], string> = { '공식': '소속사 공식', '모음': '발표 모음', '팬': '팬, 개인' }
function Manage({ data, busy, run, reload }: { data: Board; busy: boolean; run: (w: () => Promise<unknown>, say?: string) => Promise<void>; reload: () => void }) {
  const [p, setP] = useState({ name: '', alt: '', kind: '배우' as Kind, agency: '', sport: '' }), [find, setFind] = useState(''), [kind, setKind] = useState<Kind | ''>('')
  const [s, setS] = useState<NewSource>({ name: '', url: '', owner: '팬', kind: '아이돌', who: '', agency: '', sport: '' })
  const people = data.people.filter(x => (!kind || x.kind === kind) && `${x.name} ${x.alt} ${x.agency} ${x.sport}`.toLowerCase().includes(find.trim().toLowerCase())), hidden = data.rows.filter(r => r.hidden)
  const sport = (k: Kind) => k === '스포츠 스타'
  const addPerson = (e: FormEvent) => { e.preventDefault(); void run(async () => { await data.star.savePerson({ ...p, sport: sport(p.kind) ? p.sport : '', active: true }); setP({ ...p, name: '', alt: '' }); reload() }, '인물을 더했습니다.') }
  const addSource = (e: FormEvent) => { e.preventDefault(); void run(async () => { await data.star.addSource({ ...s, sport: sport(s.kind) ? s.sport : '' }); setS({ ...s, name: '', url: '', who: '' }); reload() }, '더했습니다. ‘지금 모으기’를 누르면 읽습니다.') }
  return <div className="stdk-manage">
    <div className="nd-box">
      <h3>인물 <span className="nd-quiet">{data.people.filter(x => x.active).length}명(팀)</span></h3>
      <p className="nd-quiet">배우는 작품 소개에 이름이 있으면, 선수는 구단의 경기로 이어집니다. 가수는 저절로 들어옵니다.</p>
      <form className="stdk-form nd-form" onSubmit={addPerson}>
        <label>이름<input required maxLength={80} value={p.name} onChange={e => setP({ ...p, name: e.target.value })} /></label>
        <label>다른 이름<input maxLength={120} placeholder="영문 이름" value={p.alt} onChange={e => setP({ ...p, alt: e.target.value })} /></label>
        <label>종류<select value={p.kind} onChange={e => setP({ ...p, kind: e.target.value as Kind })}>{KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
        {sport(p.kind) && <label>종목<input required maxLength={40} placeholder="야구" value={p.sport} onChange={e => setP({ ...p, sport: e.target.value })} /></label>}
        <label>{sport(p.kind) ? '구단' : '소속사'}<input required={sport(p.kind)} maxLength={80} value={p.agency} onChange={e => setP({ ...p, agency: e.target.value })} /></label>
        <Button type="submit" kind="primary" disabled={busy}><Plus size={14} /> 인물 더하기</Button>
      </form>
      <div className="nd-actions nd-form"><select aria-label="인물 종류" value={kind} onChange={e => setKind(e.target.value as Kind | '')}><option value="">모든 종류</option>{KINDS.map(k => <option key={k}>{k}</option>)}</select><input type="search" aria-label="인물 검색" placeholder="이름, 소속 검색" value={find} onChange={e => setFind(e.target.value)} /></div>
      <ul className="stdk-people">{people.slice(0, find || kind ? 200 : 20).map(x => <li key={x.id} className={x.active ? '' : 'off'}><span><b>{x.name}</b><small>{[x.sport || x.kind, x.agency].filter(Boolean).join(', ')}</small></span><button type="button" className="nd-link" disabled={busy} onClick={() => void run(async () => { await data.star.savePerson({ ...x, active: !x.active }); reload() })}>{x.active ? '빼기' : '다시 보기'}</button></li>)}</ul>
      {!find && !kind && people.length > 20 && <p className="nd-quiet">{people.length - 20}명(팀)이 더 있습니다. 종류를 고르거나 검색해 주세요.</p>}
      {hidden.length > 0 && <details><summary>목록에서 뺀 일정 {hidden.length}건</summary><ul className="stdk-hints">{hidden.map(r => <li key={r.id}><span>{day(r.starts_on)} {r.title}</span><button type="button" className="nd-link" disabled={busy} onClick={() => void run(async () => { await data.star.hide([r.id], false); reload() })}>되돌리기</button></li>)}</ul></details>}
    </div>
    <div className="nd-box">
      <h3>모으는 곳 <span className="nd-quiet">{data.sources.filter(x => x.enabled).length}곳</span></h3>
      <ul className="stdk-sources">{data.sources.map(x => <li key={x.id} className={x.enabled ? '' : 'off'}>
        <span><a href={x.link || x.url} target="_blank" rel="noreferrer"><b>{x.name}</b></a><small>{OWN[x.owner]}{x.about && `. ${x.about}`}</small><small className={x.enabled && stale(x) ? 'nd-alert' : ''}>{!x.enabled ? '모으지 않음' : x.note ? `확인 안 됨. ${x.note}` : !x.ok_at ? '아직 읽지 않음' : `${dateTimeLabel(x.ok_at)} 확인, ${x.count ? `${x.count}건` : '아직 올라온 일정이 없음'}`}</small></span>
        <button type="button" className="nd-link" disabled={busy} onClick={() => void run(async () => { await data.star.useSource(x.id, !x.enabled); reload() })}>{x.enabled ? '빼기' : '다시 모으기'}</button></li>)}</ul>
      <details><summary>팬클럽이나 구단 캘린더 더하기</summary>
        <p className="nd-quiet">팬 사이트의 ‘캘린더 구독’ 주소(.ics)를 넣으면 매일 함께 모읍니다.</p>
        <form className="stdk-form nd-form" onSubmit={addSource}>
          <label>이름<input required maxLength={80} placeholder="○○ 팬 캘린더" value={s.name} onChange={e => setS({ ...s, name: e.target.value })} /></label>
          <label>구독 주소<input required type="url" pattern="https://.*" maxLength={500} placeholder="https://" value={s.url} onChange={e => setS({ ...s, url: e.target.value.trim().replace(/^webcal:/i, 'https:') })} /></label>
          <label>누가 만든 것<select value={s.owner} onChange={e => setS({ ...s, owner: e.target.value as NewSource['owner'] })}><option value="팬">팬, 개인</option><option value="공식">소속사, 구단 공식</option><option value="모음">발표 모음</option></select></label>
          <label>종류<select value={s.kind} onChange={e => setS({ ...s, kind: e.target.value as Kind })}>{KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
          {sport(s.kind) ? <label>종목<input required maxLength={40} value={s.sport} onChange={e => setS({ ...s, sport: e.target.value })} /></label> : <><label>인물<input maxLength={80} placeholder="여러 명이면 비움" value={s.who} onChange={e => setS({ ...s, who: e.target.value })} /></label><label>소속사<input maxLength={80} value={s.agency} onChange={e => setS({ ...s, agency: e.target.value })} /></label></>}
          <Button type="submit" kind="primary" disabled={busy}><Plus size={14} /> 더하기</Button>
        </form>
      </details>
      <details><summary>저절로 모으지 못하는 곳 {CLOSED.length}곳</summary><ul className="stdk-sources">{CLOSED.map(c => <li key={c.name}><span><a href={c.url} target="_blank" rel="noreferrer"><b>{c.name}</b></a><small>{c.why}</small></span></li>)}</ul></details>
    </div>
  </div>
}
