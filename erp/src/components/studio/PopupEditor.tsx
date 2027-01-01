// 제작실 › 팝업 하나 쓰기 (2026-12-25): 팝업 정보 · 스케줄 글 · 아이템. 규칙과 글 모양은 lib/studio/popup.ts
//  이미지 허락 메일은 검수자가 글을 보고 '허락하기'를 누른 것만 평일 10시에 나감(PermitSend). 검수 · 승인 · 홈페이지 게시도 사람이
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Copy, ExternalLink, ImagePlus, Mail, Send, Trash2, TriangleAlert } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp } from '../../lib/app'
import { copyText } from '../../lib/board'
import { uploadProblem, type Review } from '../../lib/contentReview'
import { shortDate, toDateKey } from '../../lib/date'
import { todayKst } from '../../lib/interviews'
import { useRouter } from '../../lib/router'
import { emptyItem, gmailUrl, homeHtml, homeIssues, homeText, ITEM_CATS, itemFile, itemIssues, itemOfFile, ITEMS_MAX, itemsText, longRange, nextItems, openItems, partTitle, permitMail, PERMITS, place, POPUP_TAGS, REGIONS, shownName, type Permit, type PopupDoc, type PopupItem } from '../../lib/studio/popup'
import type { PopupPart, PopupRow } from '../../lib/studio/popupApi'
import { addPopupPicture, cropOf, drawItem, ITEM_H, ITEM_W, itemJpg, popupBitmap } from '../../lib/studio/popupPhoto'
import { PHOTO_ACCEPT, photoProblem } from '../../lib/studio/pictures'
import { TONES } from '../../lib/studio/tone'
import { ask } from '../Ask'
import { Badge, Button, Empty, ViewTabs } from '../ui'
import { PermitStepOf } from './PermitSend'
import { stateOf } from './StudioMake'
import { useAutosave } from './useAutosave'
import './Interview.css'
import './Popup.css'

type Tab = 'info' | 'home' | 'item' | 'view'
type Put = (fn: (d: PopupDoc) => PopupDoc) => void
/** 잇기만 끊기면 같은 것이 둘 생김. 한 번 더 */
const twice = (fn: () => Promise<void>) => fn().catch(() => new Promise(ok => window.setTimeout(ok, 1500)).then(fn))

export function PopupEditor({ id, part, reviews }: { id: string; part: PopupPart; reviews: Review[] }) {
  const { api } = useApp()
  const { navigate } = useRouter()
  const [round, setRound] = useState(0)
  const [got, setGot] = useState<{ row: PopupRow; round: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const back = part === 'item' ? '/review?m=item' : '/review?m=popup'
  useEffect(() => {
    let live = true
    api.popup(id).then(row => { if (!row) throw new Error('지웠거나 없는 팝업입니다.'); if (live) setGot({ row, round }) }).catch(e => { if (live) setError(friendlyError(e)) })
    return () => { live = false }
  }, [api, id, round])
  if (error) return <Empty>{error} <Button kind="outline" size="sm" onClick={() => navigate(back)}>목록으로</Button></Empty>
  if (got?.round !== round) return <Empty>불러오는 중</Empty>
  return <Editor key={round} row={got.row} first={!got.row.doc.title ? 'info' : part} back={back} reviews={reviews} onReload={() => setRound(round + 1)} />
}

function Editor({ row, first, back, reviews, onReload }: { row: PopupRow; first: Tab; back: string; reviews: Review[]; onReload: () => void }) {
  const { api, bump, toast } = useApp()
  const { navigate } = useRouter()
  const [tab, setTab] = useState<Tab>(first)
  const [work, setWork] = useState<string | null>(null)
  const { doc, setDoc, saved, flush, settle, drop, latest } = useAutosave<PopupDoc>({ doc: row.doc, revision: row.revision }, (rev, d) => api.savePopup(row.id, rev, d), toast)
  const [permit, setPermit] = useState({ permit: row.permit, note: row.permit_note, at: row.permit_at })
  const live = (id: string | null) => reviews.find(r => r.id === id && r.status !== '내림') ?? null
  const home = live(row.home_review_id), sent = live(row.item_review_id)
  // 앞의 묶음을 다 올렸으면 남은 것은 다음 묶음으로 새로 보냄
  const batch = sent?.status === '게시함' ? null : sent, held = { ...row.item_hand, ...row.links }, left = openItems(doc.items, held), next = nextItems(doc.items, held), hand = openItems(doc.items, row.links).length - left.length
  const item = tab === 'item', r = item ? batch : home, posted = !item && !!row.links.home
  const locked = r?.status === '승인' || r?.status === '게시함' || posted
  const s = posted || (item && !batch && doc.items.length > 0 && !left.length && !hand) ? { text: '배포완료', tone: 'gray' as const } : stateOf({ review_id: r?.id ?? null }, reviews)
  const issues = useMemo(() => (item ? itemIssues(doc, next) : homeIssues(doc, permit.permit, todayKst())), [item, doc, next, permit.permit])
  const asked = r?.status === '수정 요청' ? [...r.notes].reverse().find(n => n.kind === '수정 요청')?.body : undefined
  const off = !!work || saved === '겹침'

  const doing = async (label: string, fn: () => Promise<void>) => { setWork(label); try { await fn() } catch (e) { toast(friendlyError(e)) } finally { setWork(null) } }
  const send = async () => {
    const bad = issues.find(x => x.block)
    if (bad) { toast(bad.text); return }
    await doing('저장하는 중', async () => {
      if (!(await settle())) return
      const d = latest(), list = nextItems(d.items, held), title = partTitle(d.title, item ? 'item' : 'home').slice(0, 80)
      setWork('사진을 준비하는 중')
      const files: File[] = []
      if (item) for (const [n, i] of list.entries()) files.push(await itemJpg(await popupBitmap(api, i.photo), i, itemFile(n, i)))
      else {
        const [p] = await api.popupPhotos([d.cover])
        if (!p) throw new Error('대표 사진을 찾지 못했습니다.')
        files.push(new File([await api.popupPhotoFile(p)], '01_대표.jpg', { type: 'image/jpeg' }))
      }
      const problem = uploadProblem(title, files)
      if (problem) { toast(problem); return }
      const rid = r?.id ?? crypto.randomUUID()
      await api.submitReview({ id: rid, version: (r?.version ?? 0) + 1, title, kind: '홈페이지', caption: item ? itemsText(d, list) : homeText(d), files }, (a, b) => setWork(`올리는 중 ${a + 1} / ${b}`))
      await twice(() => api.linkPopup(row.id, item ? 'item' : 'home', rid, item ? { ...d, items: list } : { ...d, items: [] }))
      bump()
      toast('배포로 보냈습니다.')
      onReload()
    })
  }
  const remove = async () => {
    if (!(await ask("이 팝업을 지울까요? 스케줄 글과 아이템이 함께 지워지고, '드랍한 게시물'에서 되살릴 수 있습니다."))) return
    await doing('지우는 중', async () => { drop(); await api.removePopup(row.id); bump(); navigate(back) })
  }
  const kept = !!home || !!sent || Object.keys(row.links).length > 0
  return (
    <div className="iva-edit">
      <header className="st-ehead">
        <button type="button" className="icon-btn" aria-label="목록으로" onClick={() => void flush().then(ok => { if (ok) navigate(back) })}><ArrowLeft size={18} /></button>
        <h2>{shownName(doc.title) || '새 팝업'}</h2>
        <span className="rv-sub st-saved iva-state" role="status">{work ?? (saved === '겹침' ? '저장 멈춤' : saved === '실패' ? '저장하지 못함' : saved)}</span>
      </header>
      {saved === '겹침' && <p className="st-note" role="alert">그사이 다른 사람이 고쳤습니다. 지금 화면의 글을 따로 복사해 둔 뒤 새로 불러와 주세요. <Button kind="outline" size="sm" onClick={onReload}>새로 불러오기</Button></p>}
      <ViewTabs label="팝업 쓰기" active={tab} onPick={setTab} items={[{ key: 'info' as Tab, label: '팝업 정보' }, { key: 'home' as Tab, label: '스케줄 글' }, { key: 'view' as Tab, label: '스케줄 미리 보기' }, { key: 'item' as Tab, label: '아이템', count: doc.items.length || undefined }]} />
      <div className="iva-cols">
        {tab === 'view' ? <Preview doc={doc} /> : <fieldset className="iva-form" disabled={off || (tab !== 'info' && locked && !item)}>
          {tab === 'info' ? <InfoForm doc={doc} setDoc={setDoc} /> : tab === 'home' ? <HomeForm id={row.id} doc={doc} setDoc={setDoc} /> : <ItemsForm id={row.id} doc={doc} links={row.links} locked={locked} setDoc={setDoc} />}
        </fieldset>}
        <aside className="iva-side">
          <section>
            <h3>{item ? '팝업 아이템' : '팝업 스케줄'} <Badge tone={s.tone}>{s.text}</Badge></h3>
            {asked && <p className="rv-asked"><b>수정 요청</b> {asked}</p>}
            {posted ? <p className="rv-sub">홈페이지에 올라가 있습니다.</p> : locked && <p className="rv-sub">{r?.status === '승인' ? '승인된 글입니다. 고치려면 배포 화면에서 수정 요청을 해 주세요.' : '배포한 글이라 고칠 수 없습니다.'}</p>}
            {item && <p className="rv-sub">{doc.items.length - left.length - hand > 0 && `홈페이지에 올린 것 ${doc.items.length - left.length - hand}건. `}{hand > 0 && `개발실에서 직접 올리는 것 ${hand}건. `}{left.length ? `올리지 않은 것 ${left.length}건.` : '새로 보낼 아이템이 없습니다.'}</p>}
            <div className="iva-btns">
              {!locked && (!item || left.length > 0) && <Button kind="primary" disabled={off} onClick={() => void send()}><Send size={14} /> {r ? '고친 버전 보내기' : item ? `${next.length}건 배포로 보내기` : '배포로 보내기'}</Button>}
              {(r ?? (item ? sent : null)) && <Button kind="outline" onClick={() => navigate(`/review?id=${(r ?? sent)!.id}`)}>배포 화면 보기</Button>}
              {posted && <a className="btn btn-outline" href={row.links.home} target="_blank" rel="noreferrer"><ExternalLink size={14} /> 홈페이지에서 보기</a>}
            </div>
          </section>
          {!locked && (!item || left.length > 0) && <section>
            <h3>보내기 전 확인</h3>
            {issues.length ? <ul className="iva-issues">{issues.map(x => <li key={x.text} className={x.block ? 'block' : undefined}><TriangleAlert size={14} aria-hidden="true" /><span>{x.text}</span></li>)}</ul> : <p className="rv-sub">걸리는 것이 없습니다.</p>}
          </section>}
          {!item && <PermitBox id={row.id} doc={doc} row={row} value={permit} onChange={setPermit} />}
          {!kept && <section><Button kind="ghost" size="sm" disabled={!!work} onClick={() => void remove()}><Trash2 size={13} /> 팝업 지우기</Button></section>}
        </aside>
      </div>
    </div>
  )
}

function PermitBox({ id, doc, row, value, onChange }: { id: string; doc: PopupDoc; row: PopupRow; value: { permit: Permit; note: string; at: string | null }; onChange: (v: { permit: Permit; note: string; at: string | null }) => void }) {
  const { api, bump, toast } = useApp()
  const [note, setNote] = useState(value.note)
  const url = row.links.home ?? '', mail = permitMail(doc, url)
  const put = async (permit: Permit, text: string) => {
    if (permit === value.permit && text.trim() === value.note) return
    try { await api.setPopupPermit(id, permit, text); onChange({ permit, note: text.trim(), at: permit === value.permit ? value.at : new Date().toISOString() }); bump() } catch (e) { toast(friendlyError(e)) }
  }
  return <section className="pop-permit">
    <h3>이미지 사용 허락</h3>
    <label>상태<select className="select" value={value.permit} onChange={e => void put(e.target.value as Permit, note)}>{PERMITS.map(p => <option key={p}>{p}</option>)}</select></label>
    <label>메모<input className="input" value={note} maxLength={300} placeholder="출처 표기 조건 등" onChange={e => setNote(e.target.value)} onBlur={() => void put(value.permit, note)} /></label>
    {value.at && <p className="rv-sub">{shortDate(toDateKey(new Date(value.at)))}에 바꿈</p>}
    <PermitStepOf id={id} row={{ permit: value.permit, permit_note: value.note, links: row.links, starts: row.starts, ends: row.ends }} />
    <div className="iva-btns">
      <a className="btn btn-outline btn-sm" href={gmailUrl(doc, url)} target="_blank" rel="noreferrer"><Mail size={13} /> 메일 쓰기 창 열기</a>
      <Button kind="outline" size="sm" onClick={() => void copyText(`${mail.subject}\n\n${mail.body}`).then(ok => toast(ok ? '메일 글을 복사했습니다.' : '복사하지 못했습니다. 다시 눌러 주세요.'))}><Copy size={13} /> 메일 글 복사</Button>
    </div>
    <p className="rv-sub">스케줄 글은 허락을 기다리지 않고 올리고, 올린 뒤에 허락을 받습니다. 거절하면 바로 내립니다.</p>
    <p className="rv-sub">올린 글은 &apos;허락하기&apos;를 누르면 평일 10시에 메일이 나가고 상태가 저절로 &apos;요청함&apos;이 됩니다. 직접 보냈으면 상태를 바꿔 주세요.</p>
    <p className="rv-sub">&apos;허락&apos;으로 바꾸면 한 주 자동 생성의 팝업 이미지 허락에도 함께 적힙니다.</p>
  </section>
}

type TextKey = { [K in keyof PopupDoc]: PopupDoc[K] extends string ? K : never }[keyof PopupDoc]
const boxOf = (doc: PopupDoc, setDoc: Put) => (k: TextKey, label: string, rows = 1, hint = '') => <label>{label}<textarea className="input" rows={rows} value={doc[k]} placeholder={hint} onChange={e => { const v = rows > 1 ? e.target.value : e.target.value.replace(/\n/g, ' '); setDoc(d => ({ ...d, [k]: v })) }} /></label>

function InfoForm({ doc, setDoc }: { doc: PopupDoc; setDoc: Put }) {
  const box = boxOf(doc, setDoc), pick = (k: 'region' | 'tag', label: string, all: readonly string[]) => <label>{label}<select className="select" value={doc[k]} onChange={e => { const v = e.target.value; setDoc(d => ({ ...d, [k]: v })) }}>{(all.includes(doc[k]) ? all : [doc[k], ...all]).map(x => <option key={x}>{x}</option>)}</select></label>
  const date = (k: 'start' | 'end', label: string) => <label>{label}<input className="input" type="date" value={doc[k]} onChange={e => { const v = e.target.value; setDoc(d => ({ ...d, [k]: v })) }} /></label>
  return <>
    <section>
      <h3>스케줄과 아이템에 함께 들어가는 내용</h3>
      <div className="iva-two">{box('title', '팝업 이름')}{box('en', '영어 이름')}</div>
      <div className="iva-two">{box('venue', '장소', 1, '롯데월드몰 1층 아트리움')}{box('address', '주소', 1, '서울 송파구 올림픽로 300')}</div>
      <div className="iva-two">{date('start', '시작일')}{date('end', '종료일')}</div>
      <div className="iva-two">{box('industry', '업종', 1, '교육·캐릭터')}{box('keywords', '해시태그')}</div>
    </section>
    <section>
      <h3>스케줄에만 들어가는 내용</h3>
      <div className="iva-two">{pick('region', '지역 분류', REGIONS)}{pick('tag', '종류', POPUP_TAGS)}</div>
      <div className="iva-two">{box('district', '구', 1, '서울 송파구')}{box('hours', '운영 시간', 1, '매일 10:30 – 22:00')}</div>
      <div className="iva-two">{box('reserve', '예약', 1, '비우면 싣지 않습니다')}{box('reserveUrl', '예약 주소', 1, 'https://')}</div>
    </section>
  </>
}

function HomeForm({ id, doc, setDoc }: { id: string; doc: PopupDoc; setDoc: Put }) {
  const { api, toast } = useApp()
  const [busy, setBusy] = useState(false)
  const box = boxOf(doc, setDoc), each = '한 줄에 하나씩. 비우면 싣지 않습니다'
  const cover = async (f: File) => {
    const why = photoProblem(f)
    if (why) { toast(why); return }
    setBusy(true)
    try { const p = await addPopupPicture(api, id, f); setDoc(d => ({ ...d, cover: p.id })) } catch (e) { toast(friendlyError(e)) } finally { setBusy(false) }
  }
  return <>
    <section>
      <h3>대표 사진</h3>
      <div className="pop-cover">{doc.cover ? <Cover id={doc.cover} /> : <span className="pop-none">사진 없음</span>}
        <div><p className="rv-sub">공식 채널의 포스터나 대표 이미지를 원본 그대로 넣습니다. 자르거나 색을 바꾸거나 글자를 얹지 마세요. 가져온 곳은 '정보' 마지막 줄에 '이미지 출처: …'로 적습니다.</p>
          <label className="btn btn-outline btn-sm st-pick"><ImagePlus size={13} /> {busy ? '넣는 중' : doc.cover ? '사진 바꾸기' : '사진 넣기'}<input type="file" accept={PHOTO_ACCEPT} disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void cover(f) }} /></label></div></div>
    </section>
    <section>
      <h3>글</h3>
      {box('intro', '도입 글', 2, '40~140자')}
      {box('info', '정보', 5, '한 줄이 한 문단입니다')}
      {box('note', 'WKLY NOTE', 3, '공간에서 눈여겨볼 점을 두세 문장으로')}
      <div className="iva-two">{box('programs', '프로그램', 3, each)}{box('benefits', '구매 고객 혜택', 3, each)}</div>
    </section>
    <section>
      <h3>주소와 출처</h3>
      <div className="iva-two">{box('instagram', '인스타그램 주소', 1, 'https://www.instagram.com/')}{box('official', '공식 안내 주소', 1, 'https://')}</div>
      {box('sources', '출처', 3, '확인한 공식 안내와 기사 주소. 한 줄에 하나씩')}
      {box('contact', '허락을 물을 공식 창구', 1, '회사가 공개한 대표 메일만. 개인 연락처는 적지 않습니다')}
    </section>
  </>
}

/** 사진 번호 → 화면 주소 */
function usePhotoUrl(id: string) {
  const { api } = useApp()
  const [url, setUrl] = useState('')
  useEffect(() => {
    let live = true, made = ''
    if (id) void (async () => { const [p] = await api.popupPhotos([id]); if (!p) return; made = URL.createObjectURL(await api.popupPhotoFile(p)); if (live) setUrl(made); else URL.revokeObjectURL(made) })().catch(() => undefined)
    return () => { live = false; if (made) URL.revokeObjectURL(made) }
  }, [api, id])
  return url
}
function Cover({ id }: { id: string }) { const url = usePhotoUrl(id); return url ? <img src={url} alt="대표 사진" /> : <span className="pop-none">불러오는 중</span> }

function Preview({ doc }: { doc: PopupDoc }) {
  const url = usePhotoUrl(doc.cover)
  const html = useMemo(() => { const h = homeHtml(doc); return url ? h.replace('<p>[대표 사진 넣기]</p>', `<img src="${url}" alt="">`) : h }, [doc, url])
  return <article className="iva-view pop-view">
    <p className="rv-sub">글의 순서와 내용을 보는 화면입니다. 글꼴과 간격은 홈페이지 디자인을 따릅니다.</p>
    {/* homeHtml 은 글을 모두 이스케이프한 뒤 정해진 태그만 붙임 */}
    <div dangerouslySetInnerHTML={{ __html: html }} />
  </article>
}

function ItemsForm({ id, doc, links, locked, setDoc }: { id: string; doc: PopupDoc; links: Record<string, string>; locked: boolean; setDoc: Put }) {
  const { api, toast } = useApp()
  const [busy, setBusy] = useState<string | null>(null)
  const put = (key: string, v: Partial<PopupItem>) => setDoc(d => ({ ...d, items: d.items.map(i => i.id === key ? { ...i, ...v } : i) }))
  const add = async (files: File[]) => {
    const why = files.map(photoProblem).find(Boolean)
    if (why) { toast(why); return }
    let done = 0
    try {
      for (const f of files) {
        setBusy(`사진 넣는 중 ${++done} / ${files.length}`)
        const p = await addPopupPicture(api, id, f)
        // 글 목록으로 먼저 넣은 아이템이면 이름이 같은 자리에, 아니면 새 아이템으로
        setDoc(d => { const at = itemOfFile(d.items, f.name); return { ...d, items: at ? d.items.map(i => i === at ? { ...i, photo: p.id } : i) : [...d.items, emptyItem(p.id.slice(0, 8), p.id)] } })
      }
    } catch (e) { toast(friendlyError(e)) } finally { setBusy(null) }
  }
  const move = (key: string, by: number) => setDoc(d => { const items = [...d.items], a = items.findIndex(i => i.id === key), b = a + by; if (b < 0 || b >= items.length) return d; [items[a], items[b]] = [items[b], items[a]]; return { ...d, items } })
  const open = openItems(doc.items, links), done = doc.items.filter(i => links[i.id])
  return <>
    <section>
      <h3>{doc.title || '이름 없는 팝업'}</h3>
      <p className="rv-sub pop-facts">{place(doc) ? <>{place(doc)} · <span>{longRange(doc.start, doc.end) || '기간 미정'}</span></> : "'팝업 정보'에서 이름, 장소, 기간을 먼저 적어 주세요."}</p>
      {!locked && <label className="btn btn-primary st-pick"><ImagePlus size={14} /> {busy ?? '현장 사진 여러 장 넣기'}<input type="file" multiple accept={PHOTO_ACCEPT} disabled={!!busy} onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void add(f) }} /></label>}
      {open.length > ITEMS_MAX && <p className="rv-sub">한 번에 {ITEMS_MAX}건씩 올라갑니다. 앞의 {ITEMS_MAX}건이 홈페이지에 다 올라가면 나머지 {open.length - ITEMS_MAX}건을 보낼 수 있습니다.</p>}
    </section>
    {open.map((i, n) => <section key={i.id} className="pop-item">
      <Shot item={i} locked={locked} put={v => put(i.id, v)} />
      <div>
        <h3>{n + 1}번</h3>
        <label>분류<select className="select" value={i.cat} disabled={locked} onChange={e => put(i.id, { cat: e.target.value })}>{ITEM_CATS.map(c => <option key={c}>{c}</option>)}</select></label>
        <label>소제목<input className="input" value={i.heading} disabled={locked} maxLength={60} onChange={e => put(i.id, { heading: e.target.value })} /></label>
        <label>설명<textarea className="input" rows={4} value={i.body} disabled={locked} placeholder="무엇을 어떻게 만들었는지 사진에 보이는 사실만" onChange={e => put(i.id, { body: e.target.value })} /></label>
        <p className="rv-sub">끝에 &apos;사진: 더위클리 촬영.&apos;이 저절로 붙습니다.</p>
        {!locked && <div className="iva-btns"><Button kind="ghost" size="sm" disabled={!n} onClick={() => move(i.id, -1)}>위로</Button><Button kind="ghost" size="sm" disabled={n === open.length - 1} onClick={() => move(i.id, 1)}>아래로</Button><Button kind="ghost" size="sm" onClick={() => void ask('이 아이템을 뺄까요?').then(ok => { if (ok) setDoc(d => ({ ...d, items: d.items.filter(x => x.id !== i.id) })) })}><Trash2 size={13} /> 빼기</Button></div>}
      </div>
    </section>)}
    {done.length > 0 && <section><h3>홈페이지에 올린 아이템 {done.length}</h3>
      <ul className="pop-grid">{done.map(i => <li key={i.id}><a href={links[i.id]} target="_blank" rel="noreferrer">{i.photo ? <Thumb item={i} /> : i.img ? <img src={i.img} alt="" loading="lazy" decoding="async" width={504} height={630} /> : <span className="pop-none">{i.cat}</span>}<b>{i.heading}</b><span className="rv-sub">{i.cat}</span></a></li>)}</ul></section>}
  </>
}

const VIEW = 540
function useShot(item: PopupItem) {
  const { api } = useApp()
  const [im, setIm] = useState<ImageBitmap | null>(null)
  useEffect(() => { let live = true; if (item.photo) popupBitmap(api, item.photo).then(b => { if (live) setIm(b) }).catch(() => undefined); return () => { live = false } }, [api, item.photo])
  const put = (c: HTMLCanvasElement | null) => {
    if (!c || !im) return
    const d = drawItem(im, item, VIEW)
    c.width = d.width; c.height = d.height
    c.getContext('2d')!.drawImage(d, 0, 0)
  }
  return { im: item.photo ? im : null, put }
}
function Thumb({ item }: { item: PopupItem }) { const { im, put } = useShot(item); return im ? <canvas ref={put} width={VIEW} height={VIEW * ITEM_H / ITEM_W} /> : <span className="pop-none">불러오는 중</span> }

function Shot({ item, locked, put }: { item: PopupItem; locked: boolean; put: (v: Partial<PopupItem>) => void }) {
  const { im, put: paint } = useShot(item)
  const [hide, setHide] = useState(false), [size, setSize] = useState(0.06)
  const [zoom, x, y] = item.crop
  const slide = (label: string, value: number, min: number, max: number, step: number, set: (v: number) => void) => <label className="pop-slide"><span>{label}</span><input type="range" min={min} max={max} step={step} value={value} disabled={locked} onChange={e => set(Number(e.target.value))} /></label>
  /** 누른 자리를 원본 사진의 자리로. 이미 가린 얼굴을 누르면 뺌 */
  const tap = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!hide || !im || locked) return
    const b = e.currentTarget.getBoundingClientRect(), at = cropOf(im.width, im.height, item.crop)
    const fx = (at.x + (e.clientX - b.left) / b.width * at.w) / im.width, fy = (at.y + (e.clientY - b.top) / b.height * at.h) / im.height
    const hit = item.faces.findIndex(f => Math.hypot(f[0] - fx, (f[1] - fy) * im.height / im.width) < f[2] / 2)
    put({ faces: hit >= 0 ? item.faces.filter((_, n) => n !== hit) : [...item.faces, [fx, fy, size]] })
  }
  return <div className="pop-shot">
    {im ? <canvas ref={paint} width={VIEW} height={VIEW * ITEM_H / ITEM_W} className={hide ? 'is-hide' : undefined} aria-label={`${item.heading || '아이템'} 사진`} onClick={tap} /> : <span className="pop-none">{item.photo ? '불러오는 중' : '사진 없음'}</span>}
    {im && !locked && <>
      <div className="pop-tones" role="group" aria-label="사진 보정">{TONES.filter(t => t.name !== '흑백').map(t => <button key={t.name} type="button" aria-pressed={t.tone.join() === item.tone.join()} onClick={() => put({ tone: t.tone })}>{t.name}</button>)}</div>
      {slide('확대', zoom, 1, 3, 0.02, v => put({ crop: [v, x, y] }))}
      {slide('가로', x, 0, 1, 0.01, v => put({ crop: [zoom, v, y] }))}
      {slide('세로', y, 0, 1, 0.01, v => put({ crop: [zoom, x, v] }))}
      <button type="button" className="btn btn-outline btn-sm" aria-pressed={hide} onClick={() => setHide(!hide)}>{hide ? '얼굴 가리기 끝내기' : `얼굴 가리기${item.faces.length ? ` ${item.faces.length}` : ''}`}</button>
      {hide && <>{slide('크기', size, 0.02, 0.2, 0.005, setSize)}<p className="rv-sub">사진에서 방문객 얼굴을 누르면 흐려지고, 다시 누르면 풀립니다.</p></>}
    </>}
  </div>
}
