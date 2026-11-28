// 관리 › AI 화이트보드 연결 (2026-11-29 대표 '클로드와 쳇지피티가 화이트보드를 직접 조작 … 가능하게 만들어')
// 연결 주소(열쇠 포함)는 만든 직후 한 번만 보임 — 서버에는 지문만 남음. AI 앱의 커넥터 설정에 그 주소를 붙여 넣는다.
import { useState } from 'react'
import { Copy, Plus, Unplug } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import type { BoardAiKey } from '../lib/boardAiApi'
import { Modal, SectionHead } from './ui'

// 체험 모드에는 칸을 두지 않음 (화면 확인은 개발 서버 VITE_BOARD_HARNESS=1)
const isDemo = !import.meta.env.VITE_SUPABASE_URL && !(import.meta.env.DEV && import.meta.env.VITE_BOARD_HARNESS === '1')

const when = (s: string | null) => (s ? new Date(s).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '아직 없음')

export function AdminBoardAi() {
  const { api, version, bump, toast } = useApp()
  const keys = useAsync<BoardAiKey[]>(() => api.boardAiKeys().catch(() => []), [api, version], [])
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [write, setWrite] = useState(true)
  const [made, setMade] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (isDemo) return null
  const live = keys.data.filter(k => !k.revoked_at)

  const create = async () => {
    setBusy(true)
    try { setMade((await api.createBoardAiKey(name.trim(), write)).url); bump() }
    catch (e) { toast(e instanceof Error ? e.message : '만들지 못했습니다.') } finally { setBusy(false) }
  }
  const revoke = async (k: BoardAiKey) => {
    if (!window.confirm(`'${k.name}' 연결을 거둘까요? 그 AI 앱은 바로 화이트보드에 접근하지 못합니다.`)) return
    try { await api.revokeBoardAiKey(k.id); toast('연결을 거뒀습니다.'); bump() } catch (e) { toast(e instanceof Error ? e.message : '거두지 못했습니다.') }
  }
  const close = () => { setOpen(false); setMade(null); setName(''); setWrite(true) }

  return (
    <section className="section" id="board-ai" aria-label="AI 화이트보드 연결">
      <SectionHead title="AI 화이트보드 연결" right={<button type="button" className="btn btn-outline btn-sm" title="AI 앱 연결 주소 만들기" onClick={() => setOpen(true)}><Plus size={13} /> 연결 만들기</button>} />
      <p className="t-cap" style={{ margin: '0 0 8px' }}>
        Claude · ChatGPT 같은 AI 앱이 인트라넷 화이트보드를 읽고, 도형 · 글 · 페이지를 직접 넣고 고칩니다. 연결마다 주소가 하나이고, 거두면 바로 끊깁니다.
        AI 가 고치기 전 그림은 시간대마다 사본으로 남습니다(최근 8시간대).
      </p>
      <table className="table pay-grid admin-keys">
        <thead><tr><th>연결 이름</th><th>권한</th><th>만든 사람 · 날</th><th>마지막 사용</th><th>호출</th><th /></tr></thead>
        <tbody>
          {live.length === 0 && <tr><td colSpan={6}>{keys.loading ? '확인 중' : '아직 연결이 없습니다. ‘연결 만들기’로 주소를 만들어 AI 앱에 넣어 주세요.'}</td></tr>}
          {live.map(k => (
            <tr key={k.id}>
              <td>{k.name}</td>
              <td>{k.can_write ? '읽기 · 쓰기' : '읽기만'}</td>
              <td>{k.created_by || '–'} · {when(k.created_at)}</td>
              <td>{when(k.last_used_at)}</td>
              <td>{k.calls.toLocaleString('ko-KR')}</td>
              <td><button type="button" className="btn btn-outline btn-sm" title="이 연결 끊기" onClick={() => void revoke(k)}><Unplug size={13} /> 거두기</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {open && (
        <Modal title={made ? '연결 주소 — 지금 한 번만 보입니다' : 'AI 화이트보드 연결 만들기'} onClose={close}
          actions={made
            ? <button type="button" className="btn btn-blue" onClick={close}>복사했습니다 · 닫기</button>
            : <button type="button" className="btn btn-blue" disabled={busy || !name.trim()} onClick={() => void create()}>{busy ? '만드는 중' : '주소 만들기'}</button>}>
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
              <p className="t-cap">이 연결은 모든 프로젝트의 화이트보드에 닿습니다. AI 앱 하나마다 따로 만들면 누가 무엇을 썼는지 구분됩니다.</p>
            </div>
          )}
        </Modal>
      )}
    </section>
  )
}
