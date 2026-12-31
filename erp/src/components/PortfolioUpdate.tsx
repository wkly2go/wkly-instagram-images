// 포트폴리오 자동 업데이트 (2026-12-27 대표 '새로운 프로젝트를 업데이트 할 수 있도록 자동 업데이트 버튼을 넣어서 자동으로 제작되고 수정되게 만들어')
//  - 열면 홈페이지에서 새 현장을 찾고 최근 세 곳의 글을 저절로 쓴다. 사람은 글과 사진을 보고 '이대로 만들기'만 누른다
//  - 만드는 일은 맥 처리기가 한다. 같은 카드의 파일만 바뀌므로 이미 보낸 공유 링크가 새 버전으로 이어진다
//  - PPT 는 만들지 않는다 (대표 규칙)
//  - 준공 사진이 있는데 홈페이지에 글이 없는 끝난 현장도 알려 준다 (2026-12-31 · 이름과 사진 수만. 사진이나 글을 저절로 옮기지 않음)
import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, RefreshCw } from 'lucide-react'
import { Loading, Modal } from './ui'
import { useApp } from '../lib/app'
import type { DoneSite } from '../lib/followApi'
import { CATS, MAX_ITEMS, MAX_PHOTOS, isSite, sameSite, type Draft, type PostRow, type State } from '../../supabase/functions/portfolio-update/rules'
import './PortfolioUpdate.css'

const AUTO = 3
const yearOf = (p: PostRow) => Math.max(0, ...(`${p.info.period ?? ''}`.match(/20\d\d/g) ?? []).map(Number))
const day = (at: string) => { const d = new Date(at); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}` }
const dot = (d: string) => d.replaceAll('-', '.')
const making = (s: State | null) => s?.job?.status === '대기' || s?.job?.status === '만드는 중'

export default function PortfolioUpdate({ onClose }: { onClose: () => void }) {
  const { api, toast, bump, me } = useApp()
  const [state, setState] = useState<State | null>(null)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<DoneSite[] | 'bad' | null>(null)
  const alive = useRef(true), was = useRef(false)
  const call = useCallback(async (action: string, body: Record<string, unknown> = {}) => {
    const s = await api.portfolioUpdate<State>({ action, ...body })
    if (alive.current) setState(s)
    return s
  }, [api])
  const tell = useCallback((e: unknown) => toast(e instanceof Error ? e.message : '처리하지 못했습니다.'), [toast])
  const order = (s: State) => s.posts.filter(p => p.state === '후보').sort((a, b) => yearOf(b) - yearOf(a) || b.idx - a.idx)

  // 홈페이지 글과 견주므로 새 글을 찾은 뒤에 읽는다
  const loadDone = useCallback(async () => {
    if (me.role !== 'admin') return
    try { const d = await api.doneSites(); if (alive.current) setDone(d) } catch { if (alive.current) setDone('bad') }
  }, [api, me.role])
  const skipSite = async (s: DoneSite) => {
    try { await api.skipDoneSite(s.id, true); await loadDone() } catch (e) { return tell(e) }
    toast(`'${s.name}' 을 목록에서 뺐습니다.`, () => void api.skipDoneSite(s.id, false).then(loadDone, tell))
  }

  useEffect(() => {
    alive.current = true
    void (async () => {
      try {
        const s = await call('find')
        void loadDone()
        if (making(s)) return
        const first = order(s).slice(0, AUTO)
        setPicked(first.map(p => p.idx))
        const blank = first.filter(p => !p.draft_state).map(p => p.idx)
        if (blank.length) await call('draft', { idxs: blank })
      } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : '새 현장을 찾지 못했습니다.') }
    })()
    return () => { alive.current = false }
  }, [call, loadDone])

  const waiting = making(state), writing = !!state?.posts.some(p => p.draft_state === '쓰는 중')
  useEffect(() => {
    if (!waiting && !writing) return
    const t = window.setInterval(() => { if (!document.hidden) void call('state').catch(() => undefined) }, 5000)
    return () => window.clearInterval(t)
  }, [waiting, writing, call])
  // 다 만들면 자료실 카드도 새로 읽는다
  useEffect(() => { if (was.current && !waiting && state?.job?.status === '완료') { bump(); setPicked([]) } was.current = waiting }, [waiting, state, bump])

  const toggle = (p: PostRow) => {
    if (picked.includes(p.idx)) { setPicked(picked.filter(i => i !== p.idx)); return }
    if (picked.length >= MAX_ITEMS) { toast(`한 번에 ${MAX_ITEMS}곳까지 넣을 수 있습니다.`); return }
    setPicked([...picked, p.idx])
    if (!p.draft_state) void call('draft', { idxs: [p.idx] }).catch(tell)
  }
  const go = async (idxs: number[]) => {
    setBusy(true)
    try { await call('build', { idxs }); toast('만들기를 시작했습니다. 창을 닫아도 계속 만듭니다.') } catch (e) { tell(e) } finally { setBusy(false) }
  }
  const list = state ? order(state) : [], chosen = list.filter(p => picked.includes(p.idx)), ready = chosen.length > 0 && chosen.every(p => p.draft_state === '준비' && !p.note)
  const sites = Array.isArray(done) ? done.filter(d => isSite({ title: d.name, category: d.category, scope: d.scope }) && !state?.posts.some(p => sameSite(p.title, d.name))) : []
  const job = state?.job, left = state?.link_until ? Math.ceil((Date.parse(state.link_until) - Date.now()) / 86400_000) : null

  return (
    <Modal title="포트폴리오 자동 업데이트" wide onClose={onClose}
      actions={!state || waiting ? undefined : <button type="button" className="btn btn-blue" disabled={!ready || busy} onClick={() => void go(chosen.map(p => p.idx))}>
        {!chosen.length ? '넣을 현장을 골라 주세요' : ready ? `${chosen.length}곳 넣어 이대로 만들기` : chosen.some(p => p.draft_state === '쓰는 중' || !p.draft_state) ? '글을 쓰는 중입니다' : `고칠 현장 ${chosen.filter(p => p.note).length}곳이 남았습니다`}</button>}>
      <div className="pfu">
        {error ? <p className="pfu-line">{error}</p> : !state ? <Loading /> : <>
          {job && waiting && <div className="pfu-job" role="status"><b>{job.status === '대기' ? '맥미니가 맡기를 기다리는 중' : job.step || '만드는 중'}</b>
            <span>{job.items.length ? `새 현장 ${job.items.length}곳: ${job.items.map(i => i.ko).join(', ')}` : '링크와 PDF 새로 만들기'}</span>
            <span>{job.status === '대기' && Date.now() - Date.parse(job.created_at) > 300_000 ? '5분 넘게 시작하지 않았습니다. 맥미니가 켜져 있는지 확인해 주세요.' : '효과 버전 세 개와 PDF 세 개를 함께 만듭니다. 창을 닫아도 계속됩니다.'}</span>
            {job.status === '대기' && <button type="button" className="btn btn-sm" onClick={() => void call('cancel').catch(tell)}>만들기 취소</button>}</div>}
          {job && !waiting && job.status === '완료' && <p className="pfu-line"><b>지난 업데이트</b> {day(job.updated_at)} · 모두 {job.result.count}건</p>}
          {job?.status === '실패' && <p className="pfu-line pfu-bad" role="alert"><b>만들지 못했습니다</b> {job.error} 지금 카드는 그대로입니다.</p>}
          {left !== null && !waiting && <p className="pfu-line"><b>PDF 첫 장 버튼</b> {day(state.link_until!)}까지 열립니다. 새로 만들면 그날부터 90일로 늘어납니다.
            {left <= 30 && <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void go([])}>링크만 새로</button>}</p>}
          {!waiting && <>
            <h3 className="pfu-h">홈페이지에 있고 포트폴리오에 없는 현장 <span>{list.length}</span></h3>
            {!list.length && <p className="pfu-line">새 현장이 없습니다. 홈페이지 포트폴리오에 글을 올리면 여기에 나옵니다.</p>}
            <ul className="pfu-list">{list.map(p => {
              const on = picked.includes(p.idx)
              return <li key={p.idx} className={on ? 'on' : ''}>
                <div className="pfu-row">
                  <label><input type="checkbox" checked={on} onChange={() => toggle(p)} />{p.info.thumb && <img src={p.info.thumb} alt="" loading="lazy" />}
                    <span><b>{p.title}</b><small>{[p.info.period, p.info.place].filter(Boolean).join(' · ') || '장소 미기재'}</small></span></label>
                  <button type="button" className="btn btn-sm" title="다음부터 후보에 올리지 않습니다" onClick={() => { setPicked(x => x.filter(i => i !== p.idx)); void call('skip', { idx: p.idx }).catch(tell) }}>빼기</button>
                </div>
                {on && (p.draft_state === '준비' && p.draft ? <Page key={p.idx} post={p} draft={p.draft} save={d => call('edit', { idx: p.idx, draft: d }).catch(tell)} again={() => void call('draft', { idxs: [p.idx] }).catch(tell)} />
                  : p.draft_state === '실패' ? <p className="pfu-line pfu-bad">{p.note} <button type="button" className="btn btn-sm" onClick={() => void call('draft', { idxs: [p.idx] }).catch(tell)}><RefreshCw size={13} /> 다시 쓰기</button></p>
                  : <p className="pfu-line" role="status">홈페이지 글과 사진을 읽고 포트폴리오 글을 쓰는 중입니다.</p>)}
              </li>
            })}</ul>
            {state.posts.some(p => p.state === '빼기') && <details className="pfu-off"><summary>뺀 현장 {state.posts.filter(p => p.state === '빼기').length}</summary><ul>{state.posts.filter(p => p.state === '빼기').map(p =>
              <li key={p.idx}><span>{p.title}</span><button type="button" className="btn btn-sm" onClick={() => void call('skip', { idx: p.idx, on: false }).catch(tell)}>되돌리기</button></li>)}</ul></details>}
            {done === 'bad' && <p className="pfu-line">끝난 현장을 불러오지 못했습니다. <button type="button" className="btn btn-sm" onClick={() => void loadDone()}>다시 불러오기</button></p>}
            {sites.length > 0 && <><h3 className="pfu-h">홈페이지에 아직 없는 끝난 현장 <span>{sites.length}</span></h3>
              <p className="pfu-line">준공 사진이 있는 현장입니다. 홈페이지 포트폴리오에 글을 올리면 위 목록에 저절로 나옵니다. 이름이 달라 이미 올린 현장이 보이면 빼 주세요.</p>
              <ul className="pfu-list">{sites.map(s => <li key={s.id}><div className="pfu-row pfu-site">
                <span><b>{s.name}</b><small>{[s.start && s.end ? `${dot(s.start)} ~ ${dot(s.end)}` : s.end ? dot(s.end) : '', s.place, `준공\u00a0사진\u00a0${s.photos}개`].filter(Boolean).join(' · ')}</small></span>
                {s.folder && <a className="btn btn-sm" href={`https://drive.google.com/drive/folders/${s.folder}`} target="_blank" rel="noreferrer">사진 폴더</a>}
                <button type="button" className="btn btn-sm" title="다음부터 여기에 올리지 않습니다" onClick={() => void skipSite(s)}>빼기</button>
              </div></li>)}</ul></>}
          </>}
        </>}
      </div>
    </Modal>
  )
}

function Page({ post, draft, save, again }: { post: PostRow; draft: Draft; save: (d: Draft) => Promise<unknown>; again: () => void }) {
  const [d, setD] = useState(draft)
  const keep = (next: Draft) => { if (JSON.stringify(next) !== JSON.stringify(draft)) void save(next) }
  const set = (v: Partial<Draft>, now = false) => { const next = { ...d, ...v }; setD(next); if (now) keep(next) }
  const line = (label: string, value: string, put: (v: string) => Partial<Draft>, max: number) =>
    <label className="pfu-f"><span>{label}</span><input className="input" value={value} maxLength={max} onChange={e => set(put(e.target.value))} onBlur={() => keep(d)} /></label>
  const pick = (u: string) => set({ photos: d.photos.includes(u) ? d.photos.filter(x => x !== u) : [...d.photos, u].slice(0, MAX_PHOTOS) }, true)
  return (
    <div className="pfu-page">
      {post.note && <ul className="pfu-fix" role="alert">{post.note.split('\n').map(n => <li key={n}>{n}</li>)}</ul>}
      <div className="pfu-cols">
        <div className="pfu-text">
          <div className="pfu-two">{line('큰 이름', d.en, en => ({ en }), 22)}{line('한글 이름', d.ko, ko => ({ ko }), 28)}</div>
          <div className="pfu-two">{line('한 일과 장소', d.meta, meta => ({ meta }), 60)}
            <label className="pfu-f"><span>분야</span><select className="input" value={d.cat} onChange={e => set({ cat: Number(e.target.value) }, true)}>{CATS[d.cat] ? null : <option value={d.cat}>골라 주세요</option>}{CATS.map((c, i) => <option key={c} value={i}>{c}</option>)}</select></label></div>
          <label className="pfu-f"><span>더위클리의 시선 <i>{d.why.length}자</i></span><textarea className="input" rows={2} value={d.why} maxLength={42} onChange={e => set({ why: e.target.value.replace(/\n/g, ' ') })} onBlur={() => keep(d)} /></label>
          {d.p.map((p, i) => <label key={i} className="pfu-f"><span>글 {i + 1} <i>{p.length}자</i></span><textarea className="input" rows={4} value={p} maxLength={192} onChange={e => set({ p: d.p.map((x, n) => (n === i ? e.target.value : x)) as [string, string] })} onBlur={() => keep(d)} /></label>)}
          <fieldset className="pfu-how"><legend>만든 방법</legend>{d.how.map((h, i) => <div key={i}>
            {[0, 1].map(k => <input key={k} className="input" aria-label={`만든 방법 ${i + 1} ${k ? '내용' : '이름'}`} maxLength={k ? 26 : 4} value={h[k]} onChange={e => set({ how: d.how.map((x, n) => (n === i ? x.map((y, m) => (m === k ? e.target.value : y)) : x)) as [string, string][] })} onBlur={() => keep(d)} />)}</div>)}</fieldset>
        </div>
        <div className="pfu-side"><span>사진 {d.photos.length}장 <i>눌러서 넣고 뺍니다. {MAX_PHOTOS}장까지</i></span>
          <div className="pfu-photos">{d.all.map((u, i) => { const n = d.photos.indexOf(u); return <button type="button" key={u} className={n >= 0 ? 'on' : ''} aria-pressed={n >= 0} aria-label={`사진 ${i + 1}`} onClick={() => pick(u)}><img src={u} alt="" loading="lazy" />{n >= 0 && <em><Check size={12} />{n + 1}</em>}</button> })}</div></div>
      </div>
      <div className="pfu-foot"><a href={post.url} target="_blank" rel="noreferrer">홈페이지 글 보기</a><button type="button" className="btn btn-sm" onClick={again}><RefreshCw size={13} /> 글 다시 쓰기</button></div>
    </div>
  )
}
