// 크레딧 확인: 결제 화면을 열어 보고, 남은 금액과 '자동 충전 꺼짐'을 적으면 24시간 열린다.
// 값을 미리 채우지 않는다. 보지 않고 누르는 길이 된다.
import { useEffect, useId, useRef, useState } from 'react'
import { BILLING, compare, dollars, dollarText, dollarValue, grantConfirm, separateBalance, openUntil, staleTick, type GrantState } from '../lib/grantCheck'
import type { Provider } from '../lib/studioEditor'

const when = (at: number | string) => new Date(at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

export function GrantCheck({ data, onSaved }: { data: GrantState; onSaved: () => void }) {
  return <div className="grant" id="grant-check">
    <h4>크레딧 확인</h4>
    <p className="grant-cap">무료 지급분과 결제 차단을 확인한 뒤 최대 24시간 사용합니다. 시범 기간이 끝났거나 한도를 다 썼으면 적어도 열리지 않습니다.</p>
    <div className="grant-grid">{(['chatgpt', 'claude'] as Provider[]).map(p => <One key={p} provider={p} data={data} onSaved={onSaved} />)}</div>
  </div>
}
function One({ provider, data, onSaved }: { provider: Provider; data: GrantState; onSaved: () => void }) {
  const b = BILLING[provider], check = data.checks[provider], live = openUntil(check)
  const stop = (provider === 'chatgpt' ? data.gptStop : data.otherStop) ?? (live ? null : '24시간이 지났습니다. 다시 확인해 주세요.')
  const [edit, setEdit] = useState(false)
  const [text, setText] = useState('')
  const [paidText, setPaidText] = useState('')
  const [totalText, setTotalText] = useState('')
  const [blocked, setBlocked] = useState(false)
  const [off, setOff] = useState(0) // 누른 때. 오래된 것은 쓰지 않는다
  const [fresh, setFresh] = useState(false)
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const id = useId(), opener = useRef<HTMLButtonElement>(null), link = useRef<HTMLAnchorElement>(null)
  const value = dollarValue(text), { more: over, same, gap } = compare(value, check), more = over || ask
  const paid = dollarValue(paidText), total = dollarValue(totalText)
  const matches = separateBalance(value, paid, total)
  const changed = () => { setOff(0); setBlocked(false); setFresh(false); setAsk(false); setError('') }
  const ready = matches && paid === 0 && blocked && !!off && (!more || fresh)
  useEffect(() => { if (edit) link.current?.focus(); else if (note) opener.current?.focus() }, [edit, note])
  const close = () => { setEdit(false); setText(''); setPaidText(''); setTotalText(''); setBlocked(false); setOff(0); setFresh(false); setAsk(false); setError('') }
  const save = async () => {
    if (busy || value == null || paid == null || total == null || !ready) return
    if (staleTick(off)) { setOff(0); setFresh(false); setError('시간이 지났습니다. 결제 화면을 다시 보고 눌러 주세요.'); return }
    setBusy(true); setError('')
    try { await grantConfirm(provider, value, paid, total, blocked, more && fresh); setNote(import.meta.env.VITE_SUPABASE_URL ? '확인을 저장했습니다.' : '체험용 확인입니다. 운영에는 저장되지 않습니다.'); close(); onSaved() }
    catch (e) {
      const why = e instanceof Error ? e.message : '저장하지 못했습니다.'
      if (why.includes('기록보다 많이')) setAsk(true)
      setError(why)
    } finally { setBusy(false) }
  }
  return <section className="grant-one" aria-label={`${b.name} 크레딧 확인`}>
    <div className="pair-row"><b>{b.name}</b><span className={stop ? 'grant-off' : 'grant-on'}>{stop ? '멈춤' : '열림'}</span></div>
    <p role="status">{note && `${note} `}{stop ?? (live && `${when(live.at)}까지 열려 있습니다.${live.soon ? ' 곧 끝납니다.' : ''}`)}</p>
    {check?.at && <p className="grant-cap">지난 확인 {when(check.at)}{check.by ? ` · ${check.by}` : ''}{!edit && check.balance != null && !stop ? ` · 남은 크레딧 $${dollarText(check.balance)}` : ''}</p>}
    {!edit ? <button type="button" ref={opener} onClick={() => { setNote(''); setEdit(true) }}>{stop ? '확인하기' : '다시 확인하기'}</button> :
      <form onSubmit={e => { e.preventDefault(); void save() }}>
        <a ref={link} href={b.page} target="_blank" rel="noreferrer">{b.label} ↗</a>
        {provider === 'chatgpt' && data.org && <p className="grant-cap">조직 번호의 끝 네 자리가 {data.org}인지 먼저 봅니다.</p>}
        <label htmlFor={id}>무료로 지급받은 잔액만 (달러)</label>
        <input id={id} inputMode="decimal" autoComplete="off" placeholder="0.00" value={text} disabled={busy} onChange={e => { setText(dollars(e.target.value)); changed() }} />
        <label>구매한 잔액 (없으면 0)<input inputMode="decimal" autoComplete="off" value={paidText} disabled={busy} onChange={e => { setPaidText(dollars(e.target.value)); changed() }} /></label>
        <label>전체 미사용 잔액<input inputMode="decimal" autoComplete="off" value={totalText} disabled={busy} onChange={e => { setTotalText(dollars(e.target.value)); changed() }} /></label>
        <p className="grant-cap">최초 지급액 대신 남은 금액을 확인하세요. 구분이 어렵거나 다른 프로젝트의 사용으로 구매분이 소진될 수 있으면 확인을 중단하세요.</p>
        {value != null && paid != null && total != null && !matches && <p role="alert" className="grant-error">무료 잔액과 구매 잔액의 합이 전체 잔액과 다릅니다.</p>}
        {paid != null && paid > 0 && <p role="alert" className="grant-error">구매 잔액이 섞인 계정은 참여할 수 없습니다. 구매 잔액을 임의로 0으로 입력하지 마세요.</p>}
        <label><input type="checkbox" checked={blocked} disabled={busy} onChange={e => setBlocked(e.target.checked)} />공급사에서 후불 결제와 유료 전환이 차단되고 무료분이 소진되면 요청이 거절되는 것을 확인했습니다.</label>
        {gap >= 1 && <p className="grant-cap">인트라넷 기록보다 ${dollarText(gap)} 더 줄었습니다. 다른 곳에서 쓴 것이 있는지 봐 주세요.</p>}
        {same && <p className="grant-cap">지난번과 같은 금액입니다. 결제 화면의 숫자가 맞는지 다시 봐 주세요.</p>}
        {more && <label><input type="checkbox" checked={fresh} disabled={busy} onChange={e => setFresh(e.target.checked)} />기록보다 많이 남아 있습니다. 무료 지급분만 늘어난 것을 확인했습니다.</label>}
        <label><input type="checkbox" checked={!!off} disabled={busy} onChange={e => setOff(e.target.checked ? Date.now() : 0)} />{b.auto}이 꺼져 있는 것을 보았습니다.</label>
        {!!check?.open && <p className="grant-cap">결과를 모르는 요청 {check.open}건은 가장 많이 나왔을 금액으로 셉니다.</p>}
        {error && <p className="grant-error" role="alert">{error}</p>}
        <div className="pair-actions"><button type="submit" className="grant-save" disabled={busy || !ready}>{busy ? '저장 중' : '확인 저장'}</button><button type="button" disabled={busy} onClick={close}>닫기</button></div>
      </form>}
  </section>
}
