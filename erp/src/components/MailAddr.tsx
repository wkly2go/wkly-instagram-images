// 받는 사람 칸 (메일 쓰기 · 2026-12-31) — 넣은 사람은 이름표로, 아래에 이 프로젝트 담당자가 바로 누를 수 있게 보임
//  목록은 칸 아래에 그대로 펼침(떠 있는 목록이 아님) — 휴대폰에서 단추를 가리거나 잘리지 않게
import { useMemo, useState, type ReactNode } from 'react'
import { Plus, X } from 'lucide-react'
import { breakAddr } from '../lib/breakName'
import { parseAddrs } from '../lib/mailRules'

export interface MailPerson { addr: string; name: string | null; /** 직함 · 거래처 · '메일에서 찾음' */ note: string; /** 이 프로젝트 · 거래처 사람이라 치지 않아도 먼저 보임 */ near: boolean }

export function MailAddr({ label, value, onChange, typing, onTyping, people, used, autoFocus, children }: { label: string; value: string[]; onChange: (l: string[]) => void; /** 아직 주소가 되지 않은 글 */ typing: string; onTyping: (s: string) => void; people: MailPerson[]; /** 다른 칸에 이미 있는 주소 */ used: string[]; autoFocus?: boolean; children?: ReactNode }) {
  const [bad, setBad] = useState(false)
  const nameOf = (a: string) => people.find(p => p.addr === a)?.name
  const q = typing.trim().toLowerCase()
  const list = useMemo(() => {
    const free = people.filter(p => !used.includes(p.addr))
    return q ? free.filter(p => `${p.name ?? ''} ${p.addr} ${p.note}`.toLowerCase().includes(q)).slice(0, 6) : free.filter(p => p.near).slice(0, 5)
  }, [people, used, q])
  const add = (addrs: string[]) => onChange([...value, ...addrs.filter(a => !value.includes(a))])
  /** 친 글 → 이름표. 읽지 못한 조각은 지우지 않고 남김 */
  const commit = (text = typing) => {
    if (!text.trim()) return onTyping('')
    const { list: got, bad: left } = parseAddrs(text)
    if (got.length) add(got.map(x => x.addr))
    onTyping(left.join(', '))
    setBad(left.length > 0)
  }
  const take = (p: MailPerson) => {
    add([p.addr])
    onTyping('')
    setBad(false)
  }
  return (
    <div className="mcp-row">
      <span className="mcp-l">{label}</span>
      <div className="mcp-addr">
        <div className={`mcp-chips${bad && typing ? ' bad' : ''}`}>
          {value.map(a => (
            <span key={a} className="mcp-who" title={a}>
              <span>{nameOf(a) && <b>{nameOf(a)}</b>} <span className="mcp-mail">{breakAddr(a)}</span></span>
              <button type="button" onClick={() => onChange(value.filter(x => x !== a))} aria-label={`${nameOf(a) ?? a} 빼기`}><X size={12} /></button>
            </span>
          ))}
          <input
            value={typing}
            autoFocus={autoFocus}
            inputMode="email"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder={value.length ? '더 넣기' : '이름이나 메일 주소'}
            aria-label={label}
            aria-invalid={bad && !!typing}
            onChange={e => {
              setBad(false)
              const v = e.target.value
              if (/[,;\n]$/.test(v)) commit(v)
              else onTyping(v)
            }}
            onPaste={e => {
              const t = e.clipboardData.getData('text')
              if (!t.includes('@')) return
              e.preventDefault()
              // 고른 글자는 바꾸고, 커서 자리에 넣음 (이름을 쳐 둔 뒤 주소를 붙이면 한 사람으로 읽음)
              const el = e.currentTarget, from = el.selectionStart ?? typing.length
              commit(`${typing.slice(0, from)}${/^\s*@/.test(t) ? '' : ' '}${t} ${typing.slice(el.selectionEnd ?? from)}`)
            }}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Enter') {
                e.preventDefault()
                if (!typing.includes('@') && list[0] && q) take(list[0])
                else commit()
              } else if (e.key === 'Backspace' && !typing && value.length) onChange(value.slice(0, -1))
              else if (e.key === 'Escape' && typing) {
                e.preventDefault()
                onTyping('')
                setBad(false)
              }
            }}
            onBlur={() => commit()}
          />
          {children}
        </div>
        {bad && typing && <span className="mcp-warn" role="alert">메일 주소가 아닙니다. 고치거나 지워 주세요.</span>}
        {list.length > 0 && (
          <div className="mcp-sugs" aria-label={`${label} 고르기`}>
            {list.map(p => (
              // 누르는 동안 칸이 먼저 닫히며(blur) 친 글이 '주소 아님'이 되지 않게
              <button key={p.addr} type="button" onMouseDown={e => e.preventDefault()} onClick={() => take(p)} title={`${p.addr} 넣기`}>
                <Plus size={12} aria-hidden="true" /> <b>{p.name ?? breakAddr(p.addr)}</b> {p.note && <span>{p.note}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
