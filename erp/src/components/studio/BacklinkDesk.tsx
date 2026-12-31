// 콘텐츠 제작실 › 제작 › 백링크 기사 (2026-12-25 대표 '백링크 기사작성 페이지만들어 모든 규칙과 방법을 … 저장된 방법으로 만들고 완전 자동화로')
//  매체 8곳 고정 · 무료만. 쓰기 · 검사 · 고치기 · 링크 확인은 저절로, 승인과 매체에 올리는 일은 사람이. 매체에 저절로 올리는 단추를 만들지 말 것
import { useEffect, useState } from 'react'
import { ArrowLeft, Check as Ok, Copy, ExternalLink, PenLine, X } from 'lucide-react'
import { ask } from '../Ask'
import { Badge, Button, Empty, Field, ViewTabs, type Tone } from '../ui'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { relativeLabel } from '../../lib/date'
import { Link, useRouter } from '../../lib/router'
import { outletPosts, sortBacklinks } from '../../lib/studio/backlinkList'
import { OUTLET_STATES, type BacklinkArticle, type BacklinkOutlet, type BacklinkRule, type BacklinkState, type OutletState } from '../../lib/studio/backlinkApi'
import { blocked, toHtml, unit } from '../../../supabase/functions/backlink-writer/rules.ts'
import './BacklinkDesk.css'

const LANG = { ko: '한국어', en: '영어', ja: '일본어', 'zh-tw': '중국어(번체)' }
const TONE: Record<BacklinkArticle['status'], Tone> = { '쓰는 중': 'gray', '확인 대기': 'yellow', '고칠 것': 'red', 승인: 'green', 게시함: 'gray', 내림: 'gray', 실패: 'red' }
type Run = (name: string, work: () => Promise<string>) => Promise<boolean>
type Tab = 'posts' | 'outlets' | 'rules'

export default function BacklinkDesk() {
  const { api, me, version, bump, toast } = useApp()
  const { query, navigate } = useRouter()
  const [again, setAgain] = useState(0)
  const { data: state, error } = useAsync(() => api.backlinkState(), [api, version], null as BacklinkState | null)
  const { data: list, loading } = useAsync(() => api.listBacklinks(), [api, version, again], [] as BacklinkArticle[])
  const { data: outlets } = useAsync(() => api.listBacklinkOutlets(), [api, version], [] as BacklinkOutlet[])
  const { data: rules } = useAsync(() => api.listBacklinkRules(), [api, version], [] as BacklinkRule[])
  const [busy, setBusy] = useState('')
  const tab: Tab = query.get('bt') === 'outlets' ? 'outlets' : query.get('bt') === 'rules' ? 'rules' : 'posts'
  // 쓰는 동안에만 10초마다 다시 읽는다
  const writing = list.some(a => a.status === '쓰는 중')
  useEffect(() => {
    if (!writing) return
    const t = setInterval(() => { if (!document.hidden) setAgain(n => n + 1) }, 10_000)
    return () => clearInterval(t)
  }, [writing])
  const run: Run = async (name, work) => {
    setBusy(name)
    try { toast(await work()); return true } catch (e) { toast(friendlyError(e)); return false } finally { setBusy(''); bump() }
  }
  if (error) return <p className="rv-sub" role="alert">{error}</p>
  if (!state) return <Empty>불러오는 중</Empty>
  const shown = sortBacklinks(list.filter(a => a.status !== '내림')), id = query.get('a'), open = list.find(a => a.id === id) ?? (id ? null : shown[0] ?? null)
  const wait = list.filter(a => ['확인 대기', '고칠 것', '승인'].includes(a.status)).length
  const flip = async () => {
    if (!state.on && !(await ask('자동 쓰기를 켤까요? 오전 9시부터 밤 9시 사이에 차례가 된 매체의 글을 하루 2편까지 씁니다. 매체에는 저절로 올라가지 않습니다.'))) return
    await run('switch', async () => { await api.switchBacklinks(!state.on); return state.on ? '자동 쓰기를 껐습니다.' : '자동 쓰기를 켰습니다. 한 시간 안에 시작합니다.' })
  }
  const write = (o: BacklinkOutlet) => run(o.key, async () => { const made = await api.writeBacklink(o.key); navigate(`/review?m=backlink&a=${made}`); return `${o.name}에 낼 글을 쓰기 시작했습니다. 1~3분 걸립니다.` })
  const outletOf = (key: string) => outlets.find(o => o.key === key)
  return (
    <div className="bl">
      <section className="bl-top" aria-label="자동 쓰기">
        <div>
          <h2>자동 쓰기 {state.on ? '켜짐' : '꺼짐'}</h2>
          <p className="rv-sub">{state.on ? '차례가 된 매체의 글을 쓰고 검사까지 마치면 알려 드립니다.' : '켜면 매체 8곳의 글을 주기에 맞춰 쓰고 검사합니다.'} 승인과 매체에 올리는 일은 직접 합니다.</p>
          {state.on && state.info?.stop && <p className="bl-bad">{state.info.stop}</p>}
        </div>
        {me.role === 'admin' && <Button kind={state.on ? 'outline' : 'primary'} size="sm" disabled={!!busy} onClick={() => void flip()}>{state.on ? '자동 쓰기 끄기' : '자동 쓰기 켜기'}</Button>}
      </section>
      <div className="bl-bar">
        <ViewTabs<Tab> label="백링크 기사" active={tab} onPick={k => navigate(`/review?m=backlink${k === 'posts' ? '' : `&bt=${k}`}`)} items={[{ key: 'posts', label: '글', count: wait || undefined }, { key: 'outlets', label: '매체 8곳' }, { key: 'rules', label: '규칙' }]} />
        <Link className="bl-old" to="/review?m=text">예전 '글'에서 만든 자료</Link>
      </div>
      {tab === 'outlets' ? <Outlets outlets={outlets} list={list} may={state.may} busy={busy} run={run} write={write} />
        : tab === 'rules' ? <Rules rules={rules} may={state.may} busy={!!busy} run={run} />
        : <div className={`bl-cols${id ? ' has-open' : ''}`}>
          <div className="bl-left"><ul className="bl-list" aria-label="글 목록">
            {shown.map(a => <li key={a.id}><button type="button" className={`rv-row${a.id === open?.id ? ' on' : ''}`} aria-current={a.id === open?.id || undefined} onClick={() => navigate(`/review?m=backlink&a=${a.id}`)}>
              <span><b>{a.title || (a.status === '쓰는 중' ? '쓰는 중' : '쓰지 못한 글')}</b><span className="rv-sub"><span>{outletOf(a.outlet)?.name}</span> · <span>{LANG[a.lang]}</span> · <span>{relativeLabel(a.created_at)}</span></span></span>
              <Badge tone={a.status === '게시함' && a.link_state && a.link_state !== '정상' ? 'red' : TONE[a.status]}>{a.status === '게시함' ? `링크 ${a.link_state ?? '확인 전'}` : a.status}</Badge>
            </button></li>)}
            {!shown.length && <li><Empty>{loading ? '불러오는 중' : "아직 쓴 글이 없습니다. '매체 8곳'에서 '지금 쓰기'를 누르세요."}</Empty></li>}
          </ul>
          <section className="bl-next"><h3>매체별 다음 글</h3><ul>{outlets.map(o => { const { draft, posted } = outletPosts(o.key, list); return <li key={o.key}>
            <div><span>{o.name}</span><span className="rv-sub">{nextOf(o, list)}</span></div>
            <div className="bl-go">
              {draft && <Link to={`/review?m=backlink&a=${draft.id}`} aria-label={`${o.name} 우리 글`}>우리 글</Link>}
              {posted?.posted_url && <a href={posted.posted_url} target="_blank" rel="noreferrer" aria-label={`${o.name} 실린 글`}><ExternalLink size={13} aria-hidden="true" /> 실린 글</a>}
              <a href={o.apply_url} target="_blank" rel="noreferrer" aria-label={`${o.name} 기고 화면`}><ExternalLink size={13} aria-hidden="true" /> 기고 화면</a>
            </div></li> })}</ul></section></div>
          <section className="bl-main" aria-label="글 보기">
            {open ? <Article key={`${open.id}-${open.updated_at}-${open.status}`} a={open} o={outletOf(open.outlet)} may={state.may} busy={busy} run={run} /> : <Empty>{loading ? '불러오는 중' : '왼쪽에서 글을 고르세요.'}</Empty>}
          </section>
        </div>}
    </div>
  )
}

/** 이 매체의 다음 글이 언제인지 (서버 rules.ts dueOutlet 과 같은 셈) */
function nextOf(o: BacklinkOutlet, list: BacklinkArticle[]): string {
  const mine = list.filter(a => a.outlet === o.key && !['내림', '실패'].includes(a.status)), open = mine.find(a => a.status !== '게시함')
  if (o.state === '쉼' || o.state === '유료라 멈춤') return o.state
  if (open) return open.status === '승인' ? '올릴 차례' : open.status
  if (o.state !== '활동') return mine.length ? '신청 답을 기다림' : '견본 쓸 차례'
  const last = Math.max(0, ...mine.map(a => Date.parse(a.created_at))), at = last + o.cadence_days * 86_400_000
  return at <= Date.now() ? '쓸 차례' : `${new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' }).format(at)}부터`
}

function Text({ body, label }: { body: string; label: string }) {
  // toHtml 이 글을 모두 글자로 바꾸고 https 링크만 살린다. 링크는 새 창으로
  return <article className="bl-text" aria-label={label} dangerouslySetInnerHTML={{ __html: toHtml(body) }} onClick={e => { const l = (e.target as HTMLElement).closest('a'); if (l) { e.preventDefault(); window.open(l.href, '_blank', 'noopener') } }} />
}

function Article({ a, o, may, busy, run }: { a: BacklinkArticle; o?: BacklinkOutlet; may: boolean; busy: string; run: Run }) {
  const { api, profiles, toast } = useApp()
  const { navigate } = useRouter()
  const [edit, setEdit] = useState<{ title: string; body: string; korean: string } | null>(null)
  const [note, setNote] = useState(''), [learn, setLearn] = useState(false), [url, setUrl] = useState(a.posted_url ?? '')
  const live = ['확인 대기', '고칠 것', '승인'].includes(a.status), foreign = a.lang !== 'ko', bad = a.checks.filter(c => !c.ok), stop = blocked(a.checks)
  const copy = async () => {
    const html = toHtml(a.body), plain = a.body.replace(/^## /gm, '').replace(/\[([^\]]*)\]\((\S+?)\)/g, '$1 ($2)')
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })])
      toast('본문을 복사했습니다. 매체 편집기에 붙여 넣으세요.')
    } catch { toast('복사하지 못했습니다. 본문을 직접 골라 복사해 주세요.') }
  }
  const revise = async () => {
    if (learn && note.trim() && !(await run('learn', async () => { await api.addBacklinkRule(note.trim().split('\n')[0].slice(0, 40), note.trim().slice(0, 600)); return '규칙으로 저장했습니다.' }))) return
    await run('revise', async () => { await api.reviseBacklink(a.id, note); return '다시 쓰기 시작했습니다. 1~3분 걸립니다.' })
  }
  return (
    <>
      <header className="bl-head">
        <button type="button" className="icon-btn bl-back" aria-label="목록으로" onClick={() => navigate('/review?m=backlink')}><ArrowLeft size={18} /></button>
        <div><h2>{a.title || (a.status === '쓰는 중' ? '글을 쓰고 있습니다' : '쓰지 못했습니다')}</h2>
          <p className="rv-sub"><span>{o?.name}</span> · <span>{o?.form}</span>{a.area && <> · <span>{a.area}</span></>} · <span>{a.created_by ? profiles.find(p => p.id === a.created_by)?.name ?? '팀원' : '자동'}</span></p></div>
        {may && live && !edit && <Button kind="outline" size="sm" disabled={!!busy} onClick={() => setEdit({ title: a.title, body: a.body, korean: a.korean })}><PenLine size={13} /> 직접 고치기</Button>}
      </header>
      {a.error && <p className="bl-bad">{a.error}</p>}
      {a.status === '쓰는 중' ? <p className="rv-sub">홈페이지 글을 읽고 쓴 뒤 검사합니다. 1~3분 걸립니다. 다른 화면으로 가도 계속 씁니다.</p>
        : !a.body ? <div>{may && a.status === '실패' && <Button kind="outline" size="sm" disabled={!!busy} onClick={() => void run('drop', async () => { await api.dropBacklink(a.id); navigate('/review?m=backlink'); return '목록에서 뺐습니다.' })}>목록에서 빼기</Button>}</div>
        : <div className="bl-body">
          {edit ? <div className={`bl-edit${foreign ? ' two' : ''}`}>
            <Field label="제목"><input className="input" value={edit.title} maxLength={300} onChange={e => setEdit({ ...edit, title: e.target.value })} /></Field>
            <Field label={foreign ? `본문 (${LANG[a.lang]})` : '본문'}><textarea className="input" rows={22} value={edit.body} onChange={e => setEdit({ ...edit, body: e.target.value })} /></Field>
            {foreign && <Field label="한국어 번역"><textarea className="input" rows={22} value={edit.korean} onChange={e => setEdit({ ...edit, korean: e.target.value })} /></Field>}
            <div className="bl-btns"><Button kind="outline" size="sm" onClick={() => setEdit(null)}>그만두기</Button><Button kind="primary" size="sm" disabled={!!busy || !edit.title.trim() || !edit.body.trim()} onClick={() => void run('save', async () => { await api.saveBacklink(a.id, edit); return '저장하고 다시 검사했습니다.' })}>저장하고 검사</Button></div>
          </div> : <div className={`bl-read${foreign ? ' two' : ''}`}><Text body={a.body} label="본문" />{foreign && <Text body={a.korean} label="한국어 번역" />}</div>}
          <aside className="bl-side">
            {may && live && <section>
              <h3>{a.status === '승인' ? '매체에 올리기' : '승인'}</h3>
              {a.status !== '승인' ? <><p className="rv-sub">{stop ? '막힌 검사를 고치면 승인할 수 있습니다.' : '끝까지 읽고 사실이 맞는지 본 뒤 승인해 주세요.'}</p>
                <Button kind="primary" size="sm" disabled={!!busy || stop || !!edit} onClick={() => void run('approve', async () => { await api.approveBacklink(a.id); return '승인했습니다. 이제 매체에 올려 주세요.' })}>승인</Button></>
                : <ol className="bl-steps">
                  <li><span>본문을 복사합니다.</span><Button kind="outline" size="sm" onClick={() => void copy()}><Copy size={13} /> 글 복사</Button></li>
                  <li><span>{o?.state === '활동' ? '매체에 붙여 올립니다.' : '이 글을 견본으로 신청합니다.'}</span>{o && <a className="btn btn-outline btn-sm" href={o.apply_url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> {o.name} 열기</a>}</li>
                  {o?.before_post && <li><span>{o.before_post}</span></li>}
                  <li><Field label="올린 글 주소"><input className="input" type="url" value={url} placeholder="https://" onChange={e => setUrl(e.target.value)} /></Field><Button kind="primary" size="sm" disabled={!!busy || !url.trim()} onClick={() => void run('post', async () => `링크 상태: ${await api.postBacklink(a.id, url)}`)}>올렸습니다</Button></li>
                </ol>}
            </section>}
            {a.status === '게시함' && <section><h3>올린 글</h3>
              <p><a href={a.posted_url!} target="_blank" rel="noreferrer"><ExternalLink size={13} aria-hidden="true" /> 올린 글 열기</a></p>
              <p className={a.link_state && a.link_state !== '정상' ? 'bl-bad' : undefined}>링크 {a.link_state ?? '확인 전'}{a.link_state === 'nofollow' && ' (검색에 도움이 적습니다)'}</p>
              {a.link_checked_at && <p className="rv-sub">{relativeLabel(a.link_checked_at)} 확인. 한 주마다 다시 봅니다.</p>}
              {may && <Button kind="outline" size="sm" disabled={!!busy} onClick={() => void run('look', async () => `링크 상태: ${await api.lookBacklink(a.id)}`)}>지금 확인</Button>}</section>}
            <section><h3>검사 <span className="rv-sub">{a.checks.length - bad.length}/{a.checks.length} 통과</span></h3>
              <ul className="bl-checks">{[...bad, ...a.checks.filter(c => c.ok)].map(c => <li key={c.key} className={c.ok ? undefined : 'bad'}>{c.ok ? <Ok size={14} aria-label="통과" /> : <X size={14} aria-label="고칠 것" />}<span>{c.label}{!c.ok && <span className="bl-bad">{c.note}</span>}</span></li>)}</ul></section>
            {may && live && !edit && <section><h3>다시 쓰기</h3>
              <textarea className="input" rows={3} maxLength={600} value={note} aria-label="고칠 점" placeholder="고칠 점을 적습니다. 비워 두면 막힌 검사만 고칩니다." onChange={e => setNote(e.target.value)} />
              <label className="bl-learn"><input type="checkbox" checked={learn} disabled={!note.trim()} onChange={e => setLearn(e.target.checked)} /> 다음 글부터 지킬 규칙으로 저장</label>
              <div className="bl-btns"><Button kind="outline" size="sm" disabled={!!busy} onClick={() => void (async () => { if (await ask('이 글을 내릴까요? 이 매체의 다음 글을 쓸 수 있게 됩니다.')) await run('drop', async () => { await api.dropBacklink(a.id); navigate('/review?m=backlink'); return '글을 내렸습니다.' }) })()}>내리기</Button><Button kind="outline" size="sm" disabled={!!busy || (!note.trim() && !bad.length)} onClick={() => void revise()}>다시 쓰기</Button></div></section>}
            <section><h3>자료로 쓴 글</h3><ul className="bl-src">{a.sources.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ul></section>
          </aside>
        </div>}
    </>
  )
}

function Outlets({ outlets, list, may, busy, run, write }: { outlets: BacklinkOutlet[]; list: BacklinkArticle[]; may: boolean; busy: string; run: Run; write: (o: BacklinkOutlet) => Promise<boolean> }) {
  const { api } = useApp()
  return (
    <>
      <p className="rv-sub">효과가 큰 8곳만 무료로 운영합니다. 매체가 돈을 요구하면 '유료라 멈춤'으로 바꿔 주세요. 그 매체의 글은 더 쓰지 않습니다.</p>
      <ul className="bl-outlets">{outlets.map(o => {
        const mine = list.filter(a => a.outlet === o.key && !['내림', '실패'].includes(a.status)), wait = mine.some(a => a.status !== '게시함'), off = o.state === '쉼' || o.state === '유료라 멈춤'
        return (
          <li key={o.key}>
            <div className="bl-oname"><b>{o.name}</b><span className="rv-sub"><span>{o.region}</span> · <span>{LANG[o.lang]}</span></span></div>
            <div><b>{o.form}</b><span className="rv-sub">{o.structure}</span></div>
            <dl><div><dt>길이</dt><dd>{o.min_len.toLocaleString()}~{o.max_len.toLocaleString()}{unit(o.lang)}</dd></div><div><dt>주기</dt><dd>{o.cadence_days}일에 한 편</dd></div><div><dt>올린 글</dt><dd>{mine.filter(a => a.status === '게시함').length}편</dd></div></dl>
            <div><span>{o.apply_note}</span><a href={o.apply_url} target="_blank" rel="noreferrer"><ExternalLink size={13} aria-hidden="true" /> 신청 화면</a></div>
            <div className="bl-oact"><select className="select" aria-label={`${o.name} 상태`} value={o.state} disabled={!may || !!busy} onChange={e => { const s = e.target.value as OutletState; void run('state', async () => { await api.setBacklinkOutlet(o.key, s); return `${o.name}: ${s}` }) }}>{OUTLET_STATES.map(s => <option key={s}>{s}</option>)}</select>
              {may && <Button kind="outline" size="sm" disabled={!!busy || wait || off} title={wait ? '확인하거나 올리지 않은 글이 있습니다' : undefined} onClick={() => void write(o)}>{busy === o.key ? '시작하는 중' : wait ? '글 있음' : '지금 쓰기'}</Button>}</div>
          </li>)
      })}</ul>
    </>
  )
}

function Rules({ rules, may, busy, run }: { rules: BacklinkRule[]; may: boolean; busy: boolean; run: Run }) {
  const { api } = useApp()
  const [title, setTitle] = useState(''), [body, setBody] = useState('')
  const add = async () => { if (await run('rule', async () => { await api.addBacklinkRule(title, body); return '규칙을 더했습니다. 다음 글부터 지킵니다.' })) { setTitle(''); setBody('') } }
  return (
    <>
      <p className="rv-sub">조사해서 저장한 규칙입니다. '글쓰기 지침'은 글을 쓸 때마다 AI에게 주고, '자동 검사'는 다 쓴 글을 잽니다. 통과하지 못하면 승인할 수 없습니다.</p>
      <div className="bl-rules">
        {['링크', '글', '자료', '매체', '운영', '배운 것'].map(part => { const mine = rules.filter(r => r.part === part); return (mine.length > 0 || part === '배운 것') && <section key={part}><h3>{part}</h3>
          <ul>{mine.map(r => <li key={r.id} className={r.active ? undefined : 'off'}><div><b>{r.title}</b><Badge tone="outline">{r.active ? r.how : '끔'}</Badge></div><p>{r.body}</p>
            <p className="rv-sub">{r.source_url ? <a href={r.source_url} target="_blank" rel="noreferrer">{r.source_name}</a> : <span>{r.source_name}</span>} · <span>{r.checked_on.replace(/-/g, '.')} 확인</span>{part === '배운 것' && may && <button type="button" className="rv-link" disabled={busy} onClick={() => void run('rule', async () => { await api.setBacklinkRule(r.id, !r.active); return r.active ? '규칙을 껐습니다.' : '규칙을 켰습니다.' })}>{r.active ? '끄기' : '켜기'}</button>}</p></li>)}</ul>
          {part === '배운 것' && <>{!mine.length && <p className="rv-sub">다시 쓰기에서 저장하거나 여기에 직접 적은 규칙이 쌓입니다.</p>}
            {may && <div className="bl-add"><Field label="새 규칙 이름"><input className="input" maxLength={80} value={title} onChange={e => setTitle(e.target.value)} /></Field><Field label="지킬 내용"><textarea className="input" rows={3} maxLength={600} value={body} onChange={e => setBody(e.target.value)} /></Field><Button kind="outline" size="sm" disabled={busy || !title.trim() || !body.trim()} onClick={() => void add()}>규칙 더하기</Button></div>}</>}
        </section> })}
      </div>
    </>
  )
}
