// 관리 › AI 화이트보드 연결 (2026-11-29 대표 '클로드와 쳇지피티가 화이트보드를 직접 조작 … 가능하게 만들어')
// 연결 주소(열쇠 포함)는 만든 직후 한 번만 보임 — 서버에는 지문만 남음. AI 앱의 커넥터 설정에 그 주소를 붙여 넣는다.
import { useState } from 'react'
import { Copy, Plus, RotateCcw, Unplug } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import type { BoardAiBackup, BoardAiCopy, BoardAiKey } from '../lib/boardAiApi'
import type { Project } from '../lib/types'
import { Modal, SectionHead } from './ui'

// 체험 모드에는 칸을 두지 않음 (화면 확인은 개발 서버 VITE_BOARD_HARNESS=1)
const isDemo = !import.meta.env.VITE_SUPABASE_URL && !(import.meta.env.DEV && (import.meta.env.VITE_BOARD_HARNESS === '1' || import.meta.env.VITE_ADMIN_HARNESS === '1'))

const when = (s: string | null) => (s ? new Date(s).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '아직 없음')

export function AdminBoardAi() {
  const { api, version, bump, toast } = useApp()
  const keys = useAsync<BoardAiKey[]>(() => api.boardAiKeys().catch(() => []), [api, version], [])
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [write, setWrite] = useState(true)
  const [made, setMade] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // 프로젝트별 제한: 고른 프로젝트의 보드만 닿는 연결
  const [scoped, setScoped] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [find, setFind] = useState('')
  const projects = useAsync<Project[]>(() => (open && scoped ? api.listProjects().catch(() => []) : Promise.resolve([])), [api, open, scoped], [])
  const backups = useAsync<BoardAiBackup[]>(() => api.boardAiBackups().catch(() => []), [api, version], [])
  if (isDemo) return null
  const live = keys.data.filter(k => !k.revoked_at)

  const create = async () => {
    setBusy(true)
    try { setMade((await api.createBoardAiKey(name.trim(), write, scoped ? picked : undefined)).url); bump() }
    catch (e) { toast(e instanceof Error ? e.message : '만들지 못했습니다.') } finally { setBusy(false) }
  }
  const revoke = async (k: BoardAiKey) => {
    if (!window.confirm(`'${k.name}' 연결을 거둘까요? 그 AI 앱은 바로 위클리 보드에 접근하지 못합니다.`)) return
    try { await api.revokeBoardAiKey(k.id); toast('연결을 거뒀습니다.'); bump() } catch (e) { toast(e instanceof Error ? e.message : '거두지 못했습니다.') }
  }
  const close = () => { setOpen(false); setMade(null); setName(''); setWrite(true); setScoped(false); setPicked([]); setFind('') }
  const restore = async (b: BoardAiBackup, c: BoardAiCopy) => {
    if (!window.confirm(`'${b.title}' 보드를 ${when(c.hour)} 사본(요소 ${c.elements}개)으로 되돌릴까요? 그 뒤에 사람과 AI 가 고친 것은 사라집니다.`)) return
    try { await api.restoreBoardAi(b.board, c.hour); toast('되돌렸습니다. 열어 둔 보드에는 몇 초 안에 보입니다.'); bump() } catch (e) { toast(e instanceof Error ? e.message : '되돌리지 못했습니다.') }
  }
  const q = find.trim().toLowerCase()
  const shown = projects.data.filter(p => !q || `${p.code ?? ''} ${p.old_code ?? ''} ${p.name}`.toLowerCase().includes(q)).slice(0, 60)

  return (
    <section className="section" id="board-ai" aria-label="AI 위클리 보드 연결">
      <SectionHead title="AI 위클리 보드 연결" right={<button type="button" className="btn btn-outline btn-sm" title="AI 앱 연결 주소 만들기" onClick={() => setOpen(true)}><Plus size={13} /> 연결 만들기</button>} />
      <p className="t-cap" style={{ margin: '0 0 8px' }}>
        Claude · ChatGPT 같은 AI 앱이 인트라넷 위클리 보드를 읽고, 도형 · 글 · 페이지를 직접 넣고 고칩니다. 연결마다 주소가 하나이고, 거두면 바로 끊깁니다.
        AI 는 보드를 그림으로도 볼 수 있고(보드를 열어 둔 화면이 그려 줌), 고치기 전 그림은 시간대마다 사본으로 남아 아래에서 되돌릴 수 있습니다(최근 8시간대).
      </p>
      <table className="table pay-grid admin-keys">
        <thead><tr><th>연결 이름</th><th>권한</th><th>닿는 보드</th><th>만든 사람 · 날</th><th>마지막 사용</th><th>호출</th><th /></tr></thead>
        <tbody>
          {live.length === 0 && <tr><td colSpan={7}>{keys.loading ? '확인 중' : '아직 연결이 없습니다. ‘연결 만들기’로 주소를 만들어 AI 앱에 넣어 주세요.'}</td></tr>}
          {live.map(k => (
            <tr key={k.id}>
              <td>{k.name}</td>
              <td>{k.can_write ? '읽기 · 쓰기' : '읽기만'}</td>
              <td>{k.scoped ? (k.projects?.join(', ') || '고른 프로젝트 없음') : '모든 보드'}</td>
              <td>{k.created_by || '–'} · {when(k.created_at)}</td>
              <td>{when(k.last_used_at)}</td>
              <td>{k.calls.toLocaleString('ko-KR')}</td>
              <td><button type="button" className="btn btn-outline btn-sm" title="이 연결 끊기" onClick={() => void revoke(k)}><Unplug size={13} /> 거두기</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {backups.data.length > 0 && (
        <div className="board-ai-back">
          <h4 className="tx-em" style={{ margin: '14px 0 6px' }}>AI 가 고치기 전으로 되돌리기</h4>
          <table className="table pay-grid admin-keys">
            <thead><tr><th>보드</th><th>프로젝트</th><th>지금 버전</th><th>사본 (누르면 그때로 되돌림)</th></tr></thead>
            <tbody>{backups.data.map(b => (
              <tr key={b.board}>
                <td><a href={`/board?id=${b.board}`}>{b.title}</a></td>
                <td>{b.project}</td>
                <td>{b.version}</td>
                <td>{b.copies.map(c => (
                  <button key={c.hour} type="button" className="btn btn-outline btn-sm" style={{ margin: '0 6px 4px 0' }} title={`${c.by || 'AI'} 이(가) 고치기 직전 모습 · 버전 ${c.version}`} onClick={() => void restore(b, c)}><RotateCcw size={13} /> {when(c.hour)} · 요소 {c.elements}</button>
                ))}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {open && (
        <Modal title={made ? '연결 주소 — 지금 한 번만 보입니다' : 'AI 위클리 보드 연결 만들기'} onClose={close}
          actions={made
            ? <button type="button" className="btn btn-blue" onClick={close}>복사했습니다 · 닫기</button>
            : <button type="button" className="btn btn-blue" disabled={busy || !name.trim() || (scoped && !picked.length)} onClick={() => void create()}>{busy ? '만드는 중' : '주소 만들기'}</button>}>
          {made ? (
            <div>
              <p>아래 주소를 AI 앱의 커넥터 설정에 붙여 넣으세요. 이 주소가 곧 열쇠이니 메신저 · 메일로 보내지 마세요. 창을 닫으면 다시 볼 수 없고, 잃어버리면 거두고 새로 만듭니다.</p>
              <textarea className="input" readOnly rows={3} value={made} onFocus={e => e.currentTarget.select()} style={{ width: '100%', fontFamily: 'var(--font-mono, monospace)' }} />
              <p><button type="button" className="btn btn-outline btn-sm" onClick={() => void navigator.clipboard.writeText(made).then(() => toast('주소를 복사했습니다.'))}><Copy size={13} /> 주소 복사</button></p>
              <ul className="t-cap" style={{ paddingLeft: 18 }}>
                <li>Claude: 커넥터 설정에서 사용자 정의(커스텀) 커넥터를 추가하고, 이름과 이 주소를 넣습니다.</li>
                <li>ChatGPT: 개발자 모드를 켜고 앱(커넥터) 만들기에서 이 주소를 넣습니다. 요금제에 따라 읽기만 될 수 있습니다.</li>
              </ul>
            </div>
          ) : (
            <div>
              <label className="field"><span>연결 이름</span>
                <input className="input" value={name} maxLength={40} placeholder="예: 대표 Claude · 대표 ChatGPT" onChange={e => setName(e.target.value)} />
              </label>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0' }}>
                <input type="checkbox" className="nm-switch" checked={write} onChange={e => setWrite(e.target.checked)} />
                <span>{write ? '읽기 · 쓰기 — 보드를 만들고 요소를 넣고 고치고 지울 수 있음' : '읽기만 — 보드를 읽기만 함'}</span>
              </label>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '10px 0' }}>
                <input type="checkbox" className="nm-switch" checked={scoped} onChange={e => setScoped(e.target.checked)} />
                <span>{scoped ? '고른 프로젝트의 보드만 — 공통 보드 · 다른 프로젝트 보드는 못 봄' : '모든 보드 — 모든 프로젝트 · 공통 보드에 닿음'}</span>
              </label>
              {scoped && (
                <div>
                  <input className="input" value={find} placeholder="프로젝트 찾기 (연번 · 이름)" onChange={e => setFind(e.target.value)} />
                  <div style={{ maxHeight: 180, overflow: 'auto', border: '1px solid var(--fx-stroke)', borderRadius: 6, margin: '6px 0', padding: '4px 8px' }}>
                    {projects.loading && <p className="t-cap">불러오는 중</p>}
                    {shown.map(p => (
                      <label key={p.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '3px 0' }}>
                        <input type="checkbox" checked={picked.includes(p.id)} onChange={e => setPicked(v => (e.target.checked ? [...v, p.id] : v.filter(x => x !== p.id)))} />
                        <span>{p.code ? `${p.code} ` : ''}{p.name}</span>
                      </label>
                    ))}
                  </div>
                  <p className="t-cap">고른 프로젝트 {picked.length}곳</p>
                </div>
              )}
              <p className="t-cap">AI 앱 하나마다 따로 만들면 누가 무엇을 썼는지 구분됩니다. 범위는 만든 뒤에 바꿀 수 없으니, 바꾸려면 거두고 새로 만듭니다.</p>
            </div>
          )}
        </Modal>
      )}
    </section>
  )
}
