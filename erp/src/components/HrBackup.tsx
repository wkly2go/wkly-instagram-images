import { useState } from 'react'
import { useAction, useApp, useAsync } from '../lib/app'
import { gisReady } from '../lib/gdrive'
import type { HrBackup, HrBackupAsk } from '../lib/hrDesk'
import { Badge, Button, Field } from './ui'
import './HrDesk.css'

/** 백업용 구글 로그인: 인트라넷이 올린 파일만 다루는 권한(drive.file) 하나만 묻는다 */
async function backupCode(client_id: string): Promise<string> {
  const g = await gisReady()
  return new Promise((resolve, reject) => g.accounts.oauth2.initCodeClient({
    client_id, scope: 'https://www.googleapis.com/auth/drive.file', ux_mode: 'popup', access_type: 'offline', include_granted_scopes: false, prompt: 'select_account consent',
    callback: (r: { code?: string }) => (r.code ? resolve(r.code) : reject(new Error('구글 연결을 마치지 못했습니다.'))),
    error_callback: () => reject(new Error('구글 연결 창이 닫혔습니다.')),
  }).requestCode())
}
const when = (iso: string) => new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** 인사 서류 · 보낸 급여명세서 · 교육 기록을 대표 개인 드라이브로 자동 백업 (2027-01-02 대표 '대표 드라이브로') */
export function HrBackupCard() {
  const { api } = useApp()
  const { busy, run } = useAction()
  const [id, setId] = useState(''), [secret, setSecret] = useState(''), [setup, setSetup] = useState(false)
  const { data: got, reload } = useAsync(async (): Promise<{ b: HrBackup | null; bad: string }> => {
    try { return { b: await (await api.hrDesk()).backup({ action: 'status' }), bad: '' } } catch (e) { return { b: null, bad: e instanceof Error ? e.message : '백업 상태를 확인하지 못했습니다.' } }
  }, [], { b: null, bad: '' })
  const send = async (a: HrBackupAsk, done: string) => { const ok = await run(async () => { await (await api.hrDesk()).backup(a) }, done); reload(); return ok }
  const save = async () => { if (await send({ action: 'setup', client_id: id.trim(), client_secret: secret.trim() }, '저장했습니다. 이제 대표 드라이브를 연결해 주세요.')) { setSetup(false); setId('') } setSecret('') }
  const connect = () => run(async () => { const code = await backupCode(b!.client_id!); await (await api.hrDesk()).backup({ action: 'connect', code }) }, '연결했습니다. 10분 안에 저절로 백업을 시작합니다.').then(reload)
  const { b, bad } = got, on = !!b?.connected_at
  return (
    <section className="hrd-card">
      <div className="hrd-top">
        <h3>대표 드라이브 백업</h3>{b && <Badge>{on ? '연결됨' : '연결 전'}</Badge>}
        {b && <span className="end">
          {on && <Button kind="outline" size="sm" disabled={busy} onClick={() => void send({ action: 'run' }, '백업을 확인했습니다.')}>지금 백업</Button>}
          {b.client_id && <Button kind={on ? 'ghost' : 'blue'} size="sm" disabled={busy} onClick={() => void connect()}>{on ? '다시 연결' : '대표 드라이브 연결'}</Button>}
          <Button kind={b.client_id ? 'ghost' : 'blue'} size="sm" aria-expanded={setup} onClick={() => setSetup(!setup)}>{setup ? '닫기' : '연결 준비'}</Button>
        </span>}
      </div>
      {bad && <p className="hrd-sub">{bad}</p>}
      {b && <p className="hrd-sub">{on ? `${b.account} · 백업 ${b.done}건 · 남은 것 ${b.left}건${b.ran_at ? ` · 마지막 ${when(b.ran_at)}` : ''}` : `인사 서류, 보낸 급여명세서, 교육 기록을 대표 개인 드라이브에 복사합니다. 기다리는 것 ${b.left}건`}</p>}
      {b?.last_error && <p className="hrd-note">{b.last_error}</p>}
      {on && b.folders.length > 0 && <p className="my-slips">{b.folders.map(f => <a key={f.url} href={f.url} target="_blank" rel="noreferrer">{f.name} 폴더</a>)}</p>}
      {setup && (
        <form className="hrd-form" autoComplete="off" onSubmit={e => { e.preventDefault(); void save() }}>
          <Field label="구글 클라이언트 ID" className="half"><input className="input" value={id} onChange={e => setId(e.target.value)} placeholder="….apps.googleusercontent.com" /></Field>
          <Field label="클라이언트 보안 비밀번호" className="half"><input className="input" type="password" autoComplete="new-password" value={secret} onChange={e => setSecret(e.target.value)} /></Field>
          <div className="wide"><Button disabled={busy || !id.trim() || !secret.trim()}>저장</Button></div>
        </form>
      )}
    </section>
  )
}
