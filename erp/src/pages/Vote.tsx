// 팀 투표 /vote (2026-12-22 대표 '팀원들과 투표할 수 있게 인트라넷에 투표환경을 만들어' — 첫 투표는 캐릭터 이름)
// 홈 한 줄 → 이름을 눌러 고름 → 투표. 결과는 투표한 뒤에 보이고 누가 골랐는지는 보이지 않음(서버가 보내지 않음).
// 관리자는 같은 화면에서 그림 · 후보를 바꾸고 직접 엶('준비' 동안 팀원에게는 안 보임).
import { useState } from 'react'
import { ArrowLeft, Check, ImagePlus, Pencil, Plus } from 'lucide-react'
import { ask } from '../components/Ask'
import { useAction, useApp, useAsync } from '../lib/app'
import { friendlyError } from '../lib/api'
import { addDays, todayKey } from '../lib/date'
import { fitImage } from '../lib/image'
import { closeLabel, ranked, togglePick, type Poll, type PollOption, type PollOptionInput } from '../lib/polls'
import { Link } from '../lib/router'
import './Vote.css'

export default function Vote() {
  const { api, me, version } = useApp()
  const { data: poll, loading, error } = useAsync(() => api.currentPoll(), [api, version], null as Poll | null)
  return (
    <div className="vote" data-no-fold>
      <Link to="/" className="btn btn-outline btn-sm vote-back"><ArrowLeft size={12} /> 홈</Link>
      {poll ? <PollView poll={poll} admin={me.role === 'admin'} /> : (
        <p className="vote-sub">{loading ? '불러오는 중…' : error ?? '지금 열려 있는 투표가 없습니다.'}</p>
      )}
    </div>
  )
}

function PollView({ poll, admin }: { poll: Poll; admin: boolean }) {
  const { api } = useApp()
  const { run, busy } = useAction()
  const [draft, setDraft] = useState<string[] | null>(null)
  const [again, setAgain] = useState(false)
  const [adding, setAdding] = useState(false)
  const open = poll.status === '진행'
  const voted = poll.my_votes.length > 0
  const shown = poll.options.filter(o => !o.hidden)
  // 고르는 사이 빠진 후보는 저절로 빼고 셈
  const picks = (draft ?? poll.my_votes).filter(id => shown.some(o => o.id === id))
  const choosing = open && (!voted || again)
  const full = picks.length >= poll.max_choices
  const myAdds = poll.options.filter(o => o.mine).length

  const vote = async () => {
    if (await run(() => api.votePoll(poll.id, picks), '투표했습니다.')) { setAgain(false); setDraft(null) }
  }

  return (
    <>
      <header className="vote-head">
        {poll.image && <img src={poll.image} alt="투표할 캐릭터" />}
        <div>
          <h1>{poll.title}</h1>
          {poll.description && <p>{poll.description}</p>}
          <p className="vote-sub">
            {poll.status === '준비' ? '준비 중입니다. 팀원에게는 아직 보이지 않습니다.'
              : <><span>{poll.status === '마감' ? '마감했습니다' : `${closeLabel(poll.closes_at)} 마감`}</span> · <span>{poll.eligible}명 중 {poll.voters}명 참여</span></>}
          </p>
          {choosing && <p className="vote-sub">최대 {poll.max_choices}개까지 고를 수 있고, 누가 골랐는지는 아무에게도 보이지 않습니다.</p>}
        </div>
      </header>

      {poll.cast.length > 0 && (
        <section className="vote-cast" aria-labelledby="vote-cast-h">
          <h2 id="vote-cast-h">캐릭터 가족</h2>
          <p className="vote-sub">이번 투표는 {poll.cast.find(c => c.voting)?.name ?? '주인공'}의 이름만 정합니다. 다른 캐릭터 이름은 가칭입니다.</p>
          <ul>
            {poll.cast.map(c => (
              <li key={c.name} className={c.voting ? 'on' : ''}>
                <img src={c.image} alt={`${c.name}, ${c.motif} 캐릭터`} width={460} height={440} />
                <b>{c.name}</b>
                <span className="vote-cast-tag">{c.voting ? '이름 투표 중' : c.motif}</span>
                <span className="vote-note">{c.note}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {admin && <AdminBox key={poll.id} poll={poll} />}

      {poll.status === '준비' ? null : choosing ? (
        <>
          <h2 className="vote-h2">이름 후보</h2>
          <ul className="vote-list" aria-label="후보">
            {shown.map(o => {
              const on = picks.includes(o.id)
              return (
                <li key={o.id}>
                  <button type="button" className={`vote-opt${on ? ' on' : ''}`} aria-pressed={on} disabled={busy || (!on && full)} onClick={() => setDraft(togglePick(picks, o.id, poll.max_choices))}>
                    {o.image && <img src={o.image} alt="" />}
                    <OptionText o={o} />
                    <span className="vote-mark" aria-hidden="true">{on && <Check size={16} />}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {!admin && poll.max_adds > myAdds && (adding
            ? <OptionForm poll={poll} admin={false} onClose={() => setAdding(false)} />
            : <button type="button" className="btn btn-outline vote-add" onClick={() => setAdding(true)}><Plus size={14} /> 다른 이름 제안하기</button>)}
          <div className="vote-bar">
            <span aria-live="polite"><b>{picks.length} / {poll.max_choices}</b> 선택{full ? ' · 바꾸려면 고른 것을 다시 누르세요' : ''}</span>
            {voted && <button type="button" className="btn btn-outline" onClick={() => { setAgain(false); setDraft(null) }}>취소</button>}
            <button type="button" className="btn btn-primary" disabled={busy || !picks.length} onClick={() => void vote()}>{voted ? '바꿔서 투표' : '투표하기'}</button>
          </div>
        </>
      ) : (
        <>
          <ol className="vote-list" aria-label="투표 결과">
            {ranked(shown).map(o => (
              <li key={o.id} className={`vote-res${o.rank === 1 && o.votes ? ' top' : ''}`}>
                {o.image && <img src={o.image} alt="" />}
                <OptionText o={o} mine={poll.my_votes.includes(o.id)} />
                <span className="vote-n">{o.votes ?? 0}표</span>
                <span className="vote-gauge" aria-hidden="true"><i style={{ width: `${poll.voters ? ((o.votes ?? 0) / poll.voters) * 100 : 0}%` }} /></span>
              </li>
            ))}
          </ol>
          {open && <button type="button" className="btn btn-outline vote-add" onClick={() => setAgain(true)}>다시 고르기</button>}
        </>
      )}
    </>
  )
}

function OptionText({ o, mine }: { o: PollOption; mine?: boolean }) {
  return (
    <span className="vote-text">
      <span className="vote-name"><b>{o.name}</b>{o.name_en && <span>{o.name_en}</span>}{mine && <span className="vote-mine">내 선택</span>}</span>
      {o.note && <span className="vote-note">{o.note}</span>}
    </span>
  )
}

/** 그림 고르기 — 이 화면에 보일 작은 사본만 저장 (원본은 드라이브 · Figma) */
function ImagePick({ value, onChange, label }: { value: string | null; onChange: (v: string | null) => void; label: string }) {
  const { toast } = useApp()
  const pick = async (file?: File) => {
    if (!file) return
    try { onChange(await fitImage(file)) } catch (e) { toast(friendlyError(e)) }
  }
  return (
    <span className="vote-img">
      {value && <img src={value} alt={label} />}
      <label className="btn btn-sm btn-outline"><ImagePlus size={13} /> {value ? '그림 바꾸기' : label}
        <input type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void pick(f) }} />
      </label>
      {value && <button type="button" className="btn btn-sm btn-outline" onClick={() => onChange(null)}>그림 빼기</button>}
    </span>
  )
}

function OptionForm({ poll, option, admin, onClose }: { poll: Poll; option?: PollOption; admin: boolean; onClose: () => void }) {
  const { api } = useApp()
  const { run, busy } = useAction()
  const [v, setV] = useState<PollOptionInput>({ id: option?.id, name: option?.name ?? '', name_en: option?.name_en ?? '', note: option?.note ?? '', image: option?.image ?? null })
  const save = async () => {
    if (await run(() => api.savePollOption(poll.id, v), option ? '후보를 고쳤습니다.' : '후보를 더했습니다.')) onClose()
  }
  return (
    <form className="vote-form" onSubmit={e => { e.preventDefault(); void save() }}>
      <label>이름<input type="text" className="input" value={v.name} maxLength={20} required onChange={e => setV({ ...v, name: e.target.value })} /></label>
      <label>영문 (선택)<input type="text" className="input" value={v.name_en} maxLength={20} onChange={e => setV({ ...v, name_en: e.target.value })} /></label>
      <label className="wide">뜻 (선택)<input type="text" className="input" value={v.note} maxLength={80} onChange={e => setV({ ...v, note: e.target.value })} /></label>
      {admin && <div className="wide"><ImagePick label="이 후보 그림 넣기" value={v.image} onChange={image => setV({ ...v, image })} /></div>}
      <div className="wide vote-btns">
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !v.name.trim()}>저장</button>
        <button type="button" className="btn btn-sm btn-outline" onClick={onClose}>취소</button>
      </div>
    </form>
  )
}

/** 관리자 칸: 그림 · 글 · 후보 바꾸기, 열기 · 마감 */
function AdminBox({ poll }: { poll: Poll }) {
  const { api } = useApp()
  const { run, busy } = useAction()
  const today = todayKey()
  const [close, setClose] = useState(() => addDays(today, 7))
  const [notify, setNotify] = useState(true)
  const [edit, setEdit] = useState<string | null>(null)
  const [head, setHead] = useState<{ title: string; description: string; max: number } | null>(null)
  const ready = poll.status === '준비'
  const saveHead = (patch: Partial<Pick<Poll, 'title' | 'description' | 'image' | 'max_choices'>>) =>
    run(() => api.savePoll({ id: poll.id, title: poll.title, description: poll.description, image: poll.image, max_choices: poll.max_choices, ...patch }), '저장했습니다.')
  const start = async () => {
    const msg = ready ? `팀원에게 투표를 열까요? ${closeLabel(`${close}T18:00:00+09:00`)}에 마감합니다.${notify ? ' 팀원에게 알림이 한 번 갑니다.' : ''}` : `마감을 ${closeLabel(`${close}T18:00:00+09:00`)}로 바꿀까요?`
    if (await ask(msg)) await run(() => api.openPoll(poll.id, close, ready && notify), ready ? '투표를 열었습니다.' : '마감일을 바꿨습니다.')
  }
  return (
    <details className="vote-admin" open={ready}>
      <summary>관리자 설정</summary>
      <div className="vote-admin-row">
        <ImagePick label="대표 그림 넣기" value={poll.image} onChange={image => void saveHead({ image })} />
        <button type="button" className="btn btn-sm btn-outline" onClick={() => setHead(head ? null : { title: poll.title, description: poll.description ?? '', max: poll.max_choices })}><Pencil size={12} /> 제목 · 설명 고치기</button>
      </div>
      {head && (
        <form className="vote-form" onSubmit={e => { e.preventDefault(); void saveHead({ title: head.title, description: head.description, max_choices: head.max }).then(ok => { if (ok) setHead(null) }) }}>
          <label>제목<input type="text" className="input" value={head.title} maxLength={60} required onChange={e => setHead({ ...head, title: e.target.value })} /></label>
          <label>한 사람이 고를 수 있는 수<select className="select" value={head.max} disabled={!ready} onChange={e => setHead({ ...head, max: Number(e.target.value) })}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}개</option>)}</select></label>
          <label className="wide">설명<input type="text" className="input" value={head.description} maxLength={300} onChange={e => setHead({ ...head, description: e.target.value })} /></label>
          <div className="wide vote-btns"><button type="submit" className="btn btn-sm btn-primary" disabled={busy || !head.title.trim()}>저장</button><button type="button" className="btn btn-sm btn-outline" onClick={() => setHead(null)}>취소</button></div>
        </form>
      )}
      <ul className="vote-edit" aria-label="후보 고치기">
        {poll.options.map(o => edit === o.id ? <li key={o.id}><OptionForm poll={poll} option={o} admin onClose={() => setEdit(null)} /></li> : (
          <li key={o.id} className={o.hidden ? 'off' : ''}>
            {o.image && <img src={o.image} alt="" />}
            <OptionText o={o} />
            <span className="vote-btns">
              {ready && !o.hidden && <button type="button" className="btn btn-sm btn-outline" onClick={() => setEdit(o.id)}>고치기</button>}
              <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => void run(() => api.hidePollOption(o.id, !o.hidden), o.hidden ? '되살렸습니다.' : '후보에서 뺐습니다.')}>{o.hidden ? '되살리기' : '빼기'}</button>
            </span>
          </li>
        ))}
      </ul>
      {poll.status !== '마감' && (edit === 'new' ? <OptionForm poll={poll} admin onClose={() => setEdit(null)} /> : <button type="button" className="btn btn-sm btn-outline vote-add" onClick={() => setEdit('new')}><Plus size={13} /> 후보 더하기</button>)}
      <div className="vote-admin-row vote-open">
        <label>마감일 <input type="date" className="input" value={close} min={today} onChange={e => setClose(e.target.value)} /></label><span className="vote-sub">18:00까지</span>
        {ready && <label className="vote-notify"><input type="checkbox" checked={notify} onChange={e => setNotify(e.target.checked)} /> 팀원에게 알림 보내기</label>}
        <button type="button" className={`btn ${ready ? 'btn-primary' : 'btn-outline btn-sm'}`} disabled={busy || !close} onClick={() => void start()}>{ready ? '투표 열기' : poll.status === '마감' ? '다시 열기' : '마감일 바꾸기'}</button>
        {poll.status === '진행' && <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => void ask('지금 투표를 마감할까요?').then(ok => ok && run(() => api.closePoll(poll.id), '마감했습니다.'))}>지금 마감</button>}
      </div>
    </details>
  )
}
