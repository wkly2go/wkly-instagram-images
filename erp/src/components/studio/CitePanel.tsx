// 매체 인용 늘리기 (2026-12-26 대표 '뜻이 정확하게 전달되는 이름으로' · '이용방법을 찾아서 인트라넷 제작소에 홈페이지 관리 도구를 만들어' · '최대한 많은 매체에 인용될 수 있도록 만들어')
//  숫자 계산 · 인용 찾기 · 링크가 살아 있는지는 서버가 매일 한다. 사람은 맞는지 고르고, 문장을 복사해 직접 보낸다
//  메일 발송 · 매체 가입 · 홈페이지 고치기를 이 화면에 붙이지 말 것(대표가 요청하지 않음)
import { useMemo, useState } from 'react'
import { ChevronRight, Copy, ExternalLink, Search } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { aiWeeks, boardName, CITE_LANGS, citeFacts, followUp, lacks, NAME_EN, pitch, postsToFix, postUrl, type CiteDay, type CiteFact, type CiteLang, type CiteLook, type CiteMention, type CiteOutlet, type CiteStatus, type OutletStatus } from '../../lib/cite'
import { dateTimeLabel, shortDate, todayKey } from '../../lib/date'
import { Button, Empty, Modal } from '../ui'
import './CitePanel.css'

const num = (n: number) => n.toLocaleString('ko-KR')
const FIRST = 6
const STATES: OutletStatus[] = ['후보', '보냄', '실림', '보류']
type Run = (key: string, work: () => Promise<string>) => Promise<boolean>

export function CitePanel() {
  const { api, version, toast } = useApp()
  const day = useAsync(() => api.citeDay(), [api, version], null as CiteDay | null)
  const status = useAsync(() => api.citeStatus(), [api, version], { setup: {}, info: null } as CiteStatus)
  const mentions = useAsync(() => api.listCiteMentions(), [api, version], [] as CiteMention[])
  const outlets = useAsync(() => api.listCiteOutlets(), [api, version], [] as CiteOutlet[])
  const [busy, setBusy] = useState(''), [write, setWrite] = useState<{ outlet: CiteOutlet; again: boolean } | null>(null)
  const { setup, info } = status.data, x = day.data, today = todayKey()
  const facts = useMemo(() => (x ? citeFacts(x, setup) : []), [x, setup]), ai = useMemo(() => (x ? aiWeeks(x) : null), [x])
  const run: Run = async (key, work) => {
    setBusy(key)
    try { toast(await work()); mentions.reload(); outlets.reload(); status.reload(); return true } catch (e) { toast(friendlyError(e)); return false } finally { setBusy('') }
  }
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); toast('복사했습니다.') } catch { toast('복사하지 못했습니다. 글을 직접 골라 복사해 주세요.') } }
  const cited = mentions.data.filter(m => m.status === '인용'), ask = mentions.data.filter(m => m.status === '확인 필요'), gone = cited.filter(m => m.alive === false)
  const again = outlets.data.filter(o => followUp(o, today)), places = new Set(cited.map(m => m.media)), abroad = new Set(cited.filter(m => m.abroad).map(m => m.media))
  const failed = [day, status, mentions, outlets].find(r => r.error && !r.loading), errors = [info?.home, info?.news, info?.recheck].flatMap(p => (p?.error ? [p.error] : []))
  const loading = [day, status, mentions, outlets].some(r => r.loading)
  const nothing = !ask.length && !again.length && !gone.length && !!setup.name_en
  return (
    <section className="ct" aria-label="매체 인용 늘리기">
      <header><h2>매체 인용 늘리기</h2><span className="ct-sub">다른 매체와 AI가 더위클리를 출처로 적게 하는 곳입니다 · {info ? `매일 09:35 자동 · ${dateTimeLabel(info.ran_at)} 확인` : '매일 09:35 자동'}</span></header>
      {failed && <p role="alert" className="bad">인용 자료를 불러오지 못했습니다. <Button kind="outline" size="sm" onClick={() => { day.reload(); status.reload(); mentions.reload(); outlets.reload() }}>다시 불러오기</Button></p>}
      <p className="ct-sum">
        <span>더위클리를 적은 곳 <b>{num(places.size)}</b></span><span>해외 <b>{num(abroad.size)}</b></span><span>이번 달 새로 찾음 <b>{num(cited.filter(m => m.seen_on?.slice(0, 7) === today.slice(0, 7)).length)}</b></span>
        <span>AI에서 온 방문 7일 <b>{ai ? num(ai.now) : '확인 안 됨'}</b>{ai?.before != null && ` (앞주 ${num(ai.before)})`}</span>{ai && ai.who.length > 0 && <span>{ai.who.map(([w, n]) => `${w} ${num(n)}`).join(' · ')}</span>}
      </p>
      {errors.length > 0 && <ul className="bad" role="alert">{errors.map(e => <li key={e}>{e}</li>)}</ul>}

      <div className="ct-box">
        <h3>지금 할 일</h3>
        {nothing ? <p className="ct-sub">{loading ? '불러오는 중' : '없습니다. 새로 찾은 곳이 있으면 여기에 나옵니다.'}</p> : <ul>
          {!loading && !failed && !setup.name_en && <NameRow busy={busy === 'name'} run={run} />}
          {ask.map(m => <li key={m.id}><Place m={m} say={m.found_by === '방문 기록' ? '이곳에서 방문이 들어왔습니다. 더위클리를 출처로 적었나요?' : '더위클리 이름이 나온 기사입니다. 우리를 출처로 적었나요?'} />
            <span className="ct-btns"><Button size="sm" kind="outline" disabled={busy === m.id} onClick={() => void run(m.id, async () => { await api.setCiteMention(m.id, { status: '인용' }); return '인용한 매체에 넣었습니다.' })}>맞음</Button>
              <Button size="sm" kind="ghost" disabled={busy === m.id} onClick={() => void run(m.id, async () => { await api.setCiteMention(m.id, { status: '아님' }); return '다시 묻지 않습니다.' })}>아님</Button></span></li>)}
          {again.map(o => <li key={o.id}><span className="ct-name"><b>{o.name}</b><span className="ct-sub">{shortDate(o.sent_on!)}에 보냄 · 답이 없으면 한 번만 다시 보내세요</span></span><span className="ct-btns"><Button size="sm" kind="outline" onClick={() => setWrite({ outlet: o, again: true })}>다시 보낼 글</Button></span></li>)}
          {gone.map(m => <li key={m.id}><Place m={m} say="더위클리 표시가 사라졌습니다. 글이 지워졌는지 확인하세요." /><span className="ct-btns"><Button size="sm" kind="ghost" disabled={busy === m.id} onClick={() => void run(m.id, async () => { await api.setCiteMention(m.id, { status: '아님' }); return '목록에서 뺐습니다.' })}>목록에서 빼기</Button></span></li>)}
        </ul>}
      </div>

      {!x && <Empty>{loading ? '불러오는 중' : '아직 계산한 숫자가 없습니다. 매일 09:35에 채워집니다.'}</Empty>}
      <div className="ct-two">
        <div>{x && <Facts facts={facts} setupOk={!!setup.scenes_ok} busy={busy} run={run} copy={copy} />}<Cited list={cited} loading={loading} busy={busy} run={run} /></div>
        <div>{x && <Fix x={x} />}<Outlets list={outlets.data} loading={loading} busy={busy} run={run} onWrite={outlet => setWrite({ outlet, again: false })} /></div>
      </div>
      {write && <Pitch key={write.outlet.id} {...write} facts={facts.filter(f => f.ready)} setup={setup} busy={busy === write.outlet.id} run={run} copy={copy} onClose={() => setWrite(null)} />}
    </section>
  )
}

const Place = ({ m, say }: { m: CiteMention; say?: string }) => <span className="ct-name"><a href={m.url} target="_blank" rel="noreferrer">{m.title || m.media}</a><span className="ct-sub">{[m.title && m.media, m.abroad ? '해외' : '국내', !say && m.how, m.seen_on && shortDate(m.seen_on)].filter(Boolean).join(' · ')}</span>{say && <span className="ct-sub">{say}</span>}</span>

function NameRow({ busy, run }: { busy: boolean; run: Run }) {
  const { api } = useApp(), [name, setName] = useState(NAME_EN)
  return <li><span className="ct-name"><b>영문 이름 정하기</b><span className="ct-sub">해외 매체가 제각각 적고 있습니다. 정하면 모든 영어 문장에 이 이름이 들어갑니다</span></span>
    <span className="ct-btns"><input value={name} maxLength={40} aria-label="영문 이름" onChange={e => setName(e.target.value)} /><Button size="sm" kind="outline" disabled={busy || name.trim().length < 2} onClick={() => void run('name', async () => { await api.setCiteSetup({ name_en: name.trim() }); return '영문 이름을 정했습니다.' })}>정하기</Button></span></li>
}

function Facts({ facts, setupOk, busy, run, copy }: { facts: CiteFact[]; setupOk: boolean; busy: string; run: Run; copy: (t: string) => Promise<void> }) {
  const { api } = useApp(), [lang, setLang] = useState<CiteLang>('ko')
  const ready = facts.filter(f => f.ready), wait = facts.filter(f => !f.ready), review = !setupOk && wait.some(f => f.wait?.startsWith('설치물'))
  return (
    <div className="ct-box">
      <h3>매체에 줄 숫자 <span className="ct-sub">복사하면 출처와 기준일이 함께 들어갑니다</span></h3>
      <div className="ct-pick" role="group" aria-label="문장 언어">{CITE_LANGS.map(([k, t]) => <button key={k} type="button" aria-pressed={lang === k} onClick={() => setLang(k)}>{t}</button>)}</div>
      <ul>
        {ready.map(f => <li key={f.key}><span className="ct-name"><span className="ct-fact"><b>{f.label}</b> <strong>{f.value}</strong></span><span lang={lang}>{f.say(lang)}</span><span className="ct-sub">{f.basis}</span></span>
          <span className="ct-btns"><Button size="sm" kind="outline" onClick={() => void copy(f.say(lang))}><Copy size={13} /> 문장 복사</Button></span></li>)}
        {wait.map(f => <li key={f.key}><span className="ct-name"><span className="ct-fact"><b>{f.label}</b> <span>{f.value}</span></span><span className="ct-sub">{f.wait} · {f.basis}</span></span></li>)}
      </ul>
      {review && <p className="ct-review"><span className="ct-sub">포토존 · 파사드 · 안내 데스크는 사진 분류를 센 값입니다. 팝업 아이템 게시판에서 분류가 맞는지 본 뒤 누르세요.</span>
        <a className="btn btn-outline btn-sm" href="https://www.thewklyn.com/POPUP-ITEMS" target="_blank" rel="noreferrer"><ExternalLink size={13} /> 게시판 열기</a>
        <Button size="sm" kind="outline" disabled={busy === 'scenes'} onClick={() => void run('scenes', async () => { await api.setCiteSetup({ scenes_ok: true }); return '이제 이 숫자도 쓸 수 있습니다.' })}>분류 확인함</Button></p>}
    </div>
  )
}

/** AI 가 이미 보내 주는 글부터 — 앞부분에 숫자 · 날짜 · 출처가 있어야 옮겨 적기 쉽다 */
function Fix({ x }: { x: CiteDay }) {
  const list = useMemo(() => postsToFix(x.posts), [x]), [more, setMore] = useState(FIRST), top = x.posts.filter(p => p.ai > 0).slice(0, 3)
  return (
    <div className="ct-box">
      <h3>앞부분을 고치면 좋은 글 <span className="ct-sub">{num(list.length)}건</span></h3>
      <p className="ct-sub">첫 문단에 빠진 것을 넣으면 AI와 기자가 옮겨 적기 쉬워집니다. 고치는 것은 홈페이지 관리자에서 합니다.</p>
      {!list.length ? <p className="ct-sub">없습니다.</p> : <ul>{list.slice(0, more).map(p => <li key={`${p.board}${p.idx}`}><span className="ct-name"><a href={postUrl(p)} target="_blank" rel="noreferrer">{p.title}</a><span className="ct-sub">{[boardName(p.board), p.at && shortDate(p.at), p.ai > 0 && `AI 방문 ${num(p.ai)}`].filter(Boolean).join(' · ')}</span></span><span className="ct-lack">{lacks(p).join(' · ')} 없음</span></li>)}</ul>}
      {list.length > more && <Button size="sm" kind="ghost" onClick={() => setMore(more + 20)}>{num(list.length - more)}건 더 보기</Button>}
      {top.length > 0 && <><h4>AI가 가장 많이 보내 준 글 <span className="ct-sub">14일</span></h4><ul>{top.map(p => <li key={`${p.board}${p.idx}`}><span className="ct-name"><a href={postUrl(p)} target="_blank" rel="noreferrer">{p.title}</a></span><span className="ct-n">{num(p.ai)}</span></li>)}</ul></>}
    </div>
  )
}

function Outlets({ list, loading, busy, run, onWrite }: { list: CiteOutlet[]; loading: boolean; busy: string; run: Run; onWrite: (o: CiteOutlet) => void }) {
  const { api } = useApp(), [where, setWhere] = useState<'all' | 'home' | 'abroad'>('all'), [more, setMore] = useState(FIRST), [adding, setAdding] = useState(false)
  const [n, setN] = useState({ name: '', lang: 'en' as CiteLang, contact: '' })
  const shown = list.filter(o => where === 'all' || o.abroad === (where === 'abroad'))
  const set = (o: CiteOutlet, s: OutletStatus) => run(o.id, async () => { await api.setCiteOutlet(o.id, s === '보냄' ? { status: s, sent_on: o.sent_on ?? todayKey() } : { status: s }); return `${o.name}: ${s}` })
  const add = () => run('outlet', async () => { await api.addCiteOutlet({ name: n.name.trim(), lang: n.lang, abroad: n.lang !== 'ko', contact_url: n.contact.trim() || null }); return '매체를 더했습니다.' }).then(ok => { if (ok) { setN({ name: '', lang: 'en', contact: '' }); setAdding(false); setMore(1000) } })
  return (
    <div className="ct-box">
      <h3>알릴 매체 <span className="ct-sub">{num(list.length)}곳 · 보내는 것은 사람이 합니다</span></h3>
      <div className="ct-pick" role="group" aria-label="지역">{([['all', '모두'], ['home', '국내'], ['abroad', '해외']] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={where === k} onClick={() => setWhere(k)}>{t}</button>)}</div>
      {!shown.length ? <p className="ct-sub">{loading ? '불러오는 중' : '아직 없습니다.'}</p> : <ul>{shown.slice(0, more).map(o => (
        <li key={o.id}><span className="ct-name"><b>{o.name}</b><span className="ct-sub">{[o.why, o.sent_on && `${shortDate(o.sent_on)} 보냄`].filter(Boolean).join(' · ')}</span>
          <span className="ct-links">{o.proof_url && <a href={o.proof_url} target="_blank" rel="noreferrer">근거 글</a>}{o.contact_url && <a href={o.contact_url} target="_blank" rel="noreferrer">연락처</a>}</span></span>
          <span className="ct-btns"><Button size="sm" kind="outline" onClick={() => onWrite(o)}>보낼 글</Button><select aria-label={`${o.name} 상태`} value={o.status} disabled={busy === o.id} onChange={e => void set(o, e.target.value as OutletStatus)}>{STATES.map(s => <option key={s}>{s}</option>)}</select></span></li>))}</ul>}
      {shown.length > more && <Button size="sm" kind="ghost" onClick={() => setMore(1000)}>{num(shown.length - more)}곳 더 보기</Button>}
      <button type="button" className="ct-open" aria-expanded={adding} onClick={() => setAdding(!adding)}><ChevronRight size={14} /> 매체 더하기</button>
      {adding && <form className="ct-form" onSubmit={e => { e.preventDefault(); void add() }}>
        <input value={n.name} maxLength={80} placeholder="매체 이름" aria-label="매체 이름" onChange={e => setN({ ...n, name: e.target.value })} />
        <select aria-label="언어" value={n.lang} onChange={e => setN({ ...n, lang: e.target.value as CiteLang })}>{CITE_LANGS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        <input type="url" value={n.contact} placeholder="연락처 페이지 주소 (없으면 비움)" aria-label="연락처 페이지 주소" onChange={e => setN({ ...n, contact: e.target.value })} />
        <Button type="submit" size="sm" kind="outline" disabled={busy === 'outlet' || !n.name.trim()}>더하기</Button>
      </form>}
    </div>
  )
}

function Cited({ list, loading, busy, run }: { list: CiteMention[]; loading: boolean; busy: string; run: Run }) {
  const { api, toast } = useApp(), [url, setUrl] = useState(''), [found, setFound] = useState<(CiteLook & { by?: 'hand' }) | null>(null), [looking, setLooking] = useState(false), [more, setMore] = useState(FIRST)
  const look = async () => {
    const at = url.trim(); setLooking(true)
    // 사이트가 읽지 못하게 막았으면 사람이 제목과 이름을 적는다
    try { setFound(await api.lookCitation(at)) } catch (e) { toast(friendlyError(e)); if (/^https:\/\/[^/]+\.[^/]+/.test(at)) setFound({ url: at, media: new URL(at).hostname.replace(/^www\./, ''), title: '', abroad: !/\.kr(\/|$)/.test(at), how: null, by: 'hand' }) } finally { setLooking(false) }
  }
  const save = () => found && run('mention', async () => { const { by: _, ...m } = found; await api.addCiteMention({ ...m, media: m.media.trim(), title: m.title.trim() || null, seen_on: todayKey() }); return '기록했습니다.' }).then(ok => { if (ok) { setFound(null); setUrl('') } })
  return (
    <div className="ct-box">
      <h3>더위클리를 인용한 매체 <span className="ct-sub">{num(list.length)}건</span></h3>
      <form className="ct-form" onSubmit={e => { e.preventDefault(); void look() }}>
        <input type="url" value={url} placeholder="더위클리를 적은 페이지 주소" aria-label="더위클리를 인용한 매체 더하기" onChange={e => { setUrl(e.target.value); setFound(null) }} />
        <Button type="submit" size="sm" kind="outline" disabled={looking || !url.trim()}><Search size={13} /> {looking ? '확인하는 중' : '확인하기'}</Button>
      </form>
      {found && <div className="ct-found">
        <p>{found.by ? '직접 적어 주세요.' : found.how === '링크' ? '더위클리 링크가 있습니다.' : found.how ? '더위클리 이름만 있고 링크는 없습니다.' : '이 페이지에서 더위클리를 찾지 못했습니다. 그래도 맞으면 기록하세요.'}</p>
        <div className="ct-form"><input value={found.media} maxLength={80} placeholder="매체 이름" aria-label="매체 이름" onChange={e => setFound({ ...found, media: e.target.value })} /><input value={found.title} maxLength={300} placeholder="제목" aria-label="제목" onChange={e => setFound({ ...found, title: e.target.value })} />
          <select aria-label="지역" value={found.abroad ? '해외' : '국내'} onChange={e => setFound({ ...found, abroad: e.target.value === '해외' })}><option>국내</option><option>해외</option></select>
          <Button size="sm" kind="outline" disabled={busy === 'mention' || !found.media.trim()} onClick={() => void save()}>기록하기</Button></div>
      </div>}
      {!list.length ? <p className="ct-sub">{loading ? '불러오는 중' : '아직 없습니다. 매일 기사와 방문 기록에서 찾습니다.'}</p> : <ul>{list.slice(0, more).map(m => <li key={m.id}><Place m={m} /></li>)}</ul>}
      {list.length > more && <Button size="sm" kind="ghost" onClick={() => setMore(1000)}>{num(list.length - more)}건 더 보기</Button>}
      <p className="ct-sub">해외 글과 네이버 밖의 글은 저절로 찾지 못할 때가 있습니다. 보이면 주소를 넣어 주세요.</p>
    </div>
  )
}

function Pitch({ outlet: o, again, facts, setup, busy, run, copy, onClose }: { outlet: CiteOutlet; again: boolean; facts: CiteFact[]; setup: CiteStatus['setup']; busy: boolean; run: Run; copy: (t: string) => Promise<void>; onClose: () => void }) {
  const { api } = useApp(), [key, setKey] = useState(facts[0]?.key ?? ''), f = facts.find(t => t.key === key)
  const t = f && pitch(o, f, setup, again)
  const sent = () => run(o.id, async () => { await api.setCiteOutlet(o.id, again ? { followed_on: todayKey() } : { status: '보냄', sent_on: todayKey() }); return '보낸 것으로 적었습니다.' }).then(ok => { if (ok) onClose() })
  return (
    <Modal title={`${o.name}에 보낼 글`} onClose={onClose} wide actions={t && <><Button kind="outline" onClick={() => void copy(`${t.subject}\n\n${t.body}`)}><Copy size={14} /> 제목과 글 복사</Button><Button disabled={busy} onClick={() => void sent()}>보냄으로 적기</Button></>}>
      {!t ? <Empty>쓸 수 있는 숫자가 아직 없습니다.</Empty> : <div className="ct-pitch">
        <label>넣을 숫자 <select value={key} onChange={e => setKey(e.target.value)}>{facts.map(x => <option key={x.key} value={x.key}>{x.label} {x.value}</option>)}</select></label>
        <div className="ct-mail" lang={o.lang}><b>{t.subject}</b><p>{t.body}</p></div>
        <p className="ct-sub">여기서는 보내지 않습니다. 복사해서 직접 보낸 뒤 ‘보냄으로 적기’를 누르세요.{o.lang !== 'ko' && ' 외국어 글은 보내기 전에 한 번 읽어 주세요.'}</p>
      </div>}
    </Modal>
  )
}
