import { Fragment, useState } from 'react'
import { Pencil } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import { todayKey } from '../lib/date'
import { leaveBalance } from '../lib/leave'
import type { Department, HrRecord, LeaveRecord, Profile } from '../lib/types'
import { ask } from './Ask'
import { EMPTY_HR, HrForm, PersonName } from './Person'
import { Button, Field, Modal } from './ui'
import '../pages/Admin.css'

/** 팀원 계정과 인사 정보 표 (2027-01-02 관리 화면에서 인사관리로 옮김) */
export function HrMembers() {
  const { api, me, profiles, version } = useApp()
  const { busy, run } = useAction()
  const [f, setF] = useState({ name: '', email: '', password: '', title: '', is_agent: false, dept: '' })
  const active = profiles.filter(p => p.active)
  const { data: depts } = useAsync(() => api.listDepartments(), [version], [] as Department[])
  // 인사 정보도 이 표에서 보고 고침 (대표 지시 2026-11-06 "이 창에 정보가 다 보일 수 있게 · 이 창에서 수정 가능하게")
  const { data: hrData, reload: reloadHr } = useAsync(
    async () => {
      const [hr, leaves] = await Promise.all([api.listHrRecords(), api.listLeave()])
      return { hr, leaves }
    },
    [version],
    { hr: [] as HrRecord[], leaves: [] as LeaveRecord[] },
  )
  const hrOf = (id: string) => hrData.hr.find(h => h.profile_id === id) ?? EMPTY_HR(id)
  const saveHr = (id: string, patch: Partial<HrRecord>, msg: string) => run(async () => {
    await api.saveHrRecord({ ...hrOf(id), ...patch })
    reloadHr()
  }, msg)
  const [openHr, setOpenHr] = useState<string | null>(null)
  const todayK = todayKey()
  const deptOf = (id: string) => depts.find(d => d.member_ids.includes(id)) ?? null
  /** 부서 바꾸기: 다른 부서에서는 빼고 고른 부서에 넣음 (한 사람은 한 부서) */
  const moveTo = async (personId: string, deptId: string) => {
    for (const d of depts) {
      const has = d.member_ids.includes(personId)
      if (d.id === deptId && !has) await api.saveDepartment({ ...d, member_ids: [...d.member_ids, personId] })
      else if (d.id !== deptId && has) await api.saveDepartment({ ...d, member_ids: d.member_ids.filter(x => x !== personId) })
    }
  }
  const add = async () => {
    if (!f.name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim()) || f.password.length < 8) return
    const email = f.email.trim()
    const ok = await run(async () => {
      await api.createMember({ name: f.name.trim(), email, password: f.password, title: f.title.trim() || null, role: 'member', is_agent: f.is_agent })
      if (f.dept) {
        const p = (await api.listProfiles()).find(x => (x.email ?? '').toLowerCase() === email.toLowerCase())
        if (p) await moveTo(p.id, f.dept)
      }
    }, `${f.name.trim()} 님을 추가했습니다. 임시 비밀번호를 전달해 주세요.`)
    if (ok) setF({ name: '', email: '', password: '', title: '', is_agent: false, dept: '' })
  }
  const update = (p: Profile, patch: Partial<Pick<Profile, 'role' | 'active' | 'is_agent'>>, msg: string) => run(() => api.updateProfile(p.id, patch), msg)
  const [resetFor, setResetFor] = useState<Profile | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  return (
    <section className="section">
      {resetFor && <ResetPassword p={resetFor} onClose={() => setResetFor(null)} />}
      <div className="section-h">
        <span className="t-bodyb">팀원 관리</span>
        <span className="cap">
          활성 {active.length} · AI 팀원 {active.filter(p => p.is_agent).length}
        </span>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>이름</th>
              <th>이메일</th>
              <th>부서</th>
              <th>직함</th>
              <th className="adm-opt">사원번호</th>
              <th className="adm-opt">직급</th>
              <th>입사일</th>
              <th className="adm-opt">연락처</th>
              <th className="num">남은 연차</th>
              <th>권한</th>
              <th>구분</th>
              <th>상태</th>
              <th>비밀번호</th>
              <th>삭제</th>
            </tr>
          </thead>
          <tbody>
            {/* 사람 팀원은 입사일 순 (입사일 없으면 맨 아래 · 대표 지시 2026-11-06) · 사람 팀원과 AI 팀원을 나눠서 (대표 지시 2026-11-06 "AI 팀원끼리 구분해줘") */}
            {([['사람 팀원', profiles.filter(x => !x.is_agent).sort((a, b) => (hrOf(a.id).joined_on ?? '9999').localeCompare(hrOf(b.id).joined_on ?? '9999') || a.name.localeCompare(b.name))], ['AI 팀원', profiles.filter(x => x.is_agent)]] as const).flatMap(([label, group]) => [
              <tr key={`grp-${label}`} className="grp-row">
                <td colSpan={14}>
                  {label === 'AI 팀원' ? '🤖 ' : ''}
                  <b>{label}</b> <span className="t-cap">{group.filter(x => x.active).length}명</span>
                </td>
              </tr>,
              ...group.map(p => {
              const self = p.id === me.id
              return (
                <Fragment key={p.id}>
                <tr className={p.active ? '' : 'muted'}>
                  <td className="nowrap">
                    <span className="row" style={{ gap: 6 }}>
                      {renaming === p.id ? (
                        <input
                          className="input"
                          style={{ width: 120, padding: '2px 6px' }}
                          autoFocus
                          defaultValue={p.name}
                          maxLength={40}
                          aria-label={`${p.name} 새 이름`}
                          onKeyDown={e => {
                            if (e.key === 'Enter' && !e.nativeEvent.isComposing) (e.target as HTMLInputElement).blur()
                            if (e.key === 'Escape') setRenaming(null)
                          }}
                          onBlur={e => {
                            const v = e.target.value.trim()
                            setRenaming(null)
                            if (v && v !== p.name) run(() => api.updateProfile(p.id, { name: v }), `이름을 '${v}'(으)로 바꿨습니다.`)
                          }}
                        />
                      ) : (
                        <>
                          <PersonName id={p.id} />
                          <button type="button" className="icon-btn sm" onClick={() => setRenaming(p.id)} disabled={busy} aria-label={`${p.name} 이름 바꾸기`} title="이름 바꾸기">
                            <Pencil size={12} />
                          </button>
                          {!p.is_agent && (
                            <button type="button" className={`hr-toggle ${openHr === p.id ? 'on' : ''}`} onClick={() => setOpenHr(openHr === p.id ? null : p.id)} aria-expanded={openHr === p.id} title="인사 정보 전체 보기 · 고치기">
                              인사 {openHr === p.id ? '▲' : '▼'}
                            </button>
                          )}
                        </>
                      )}
                    </span>
                  </td>
                  <td className="nowrap">{p.email ?? '–'}</td>
                  <td>
                    <select
                      className="select"
                      style={{ padding: '2px 6px', fontSize: 'var(--fs-cap)', width: 110 }}
                      value={deptOf(p.id)?.id ?? ''}
                      disabled={busy || !depts.length}
                      onChange={e => run(() => moveTo(p.id, e.target.value), e.target.value ? `${p.name} 님을 ${depts.find(d => d.id === e.target.value)?.name ?? ''} 부서로 옮겼습니다.` : `${p.name} 님을 부서에서 뺐습니다.`)}
                      aria-label={`${p.name} 부서`}
                      title={depts.length ? '부서 선택' : '프로젝트 › 조직 현황에서 부서를 먼저 만들어 주세요'}
                    >
                      <option value="">미지정</option>
                      {depts.map(d => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      key={`t-${p.title ?? ''}`}
                      className="input mem-in"
                      style={{ width: 96 }}
                      defaultValue={p.title ?? ''}
                      placeholder="–"
                      disabled={busy}
                      aria-label={`${p.name} 직함`}
                      onKeyDown={e => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.target as HTMLInputElement).blur()}
                      onBlur={e => {
                        const v = e.target.value.trim() || null
                        if (v !== (p.title ?? null)) void run(() => api.updateProfile(p.id, { title: v }), `${p.name} 님 직함을 저장했습니다.`)
                      }}
                    />
                  </td>
                  {p.is_agent ? (
                    <>
                      <td colSpan={2} className="t-cap adm-opt">AI 팀원 · 인사 정보 없음</td>
                      <td className="t-cap">–</td>
                      <td className="t-cap adm-opt">–</td>
                      <td className="num t-cap">–</td>
                    </>
                  ) : (
                    (() => {
                      const h = hrOf(p.id)
                      const b = h.joined_on ? leaveBalance(h.joined_on, todayK, hrData.leaves.filter(l => l.profile_id === p.id), Number(h.leave_adjust ?? 0)) : null
                      const cell = (k: 'employee_no' | 'rank' | 'phone', w: number, ph: string, label: string, list?: string) => (
                        <input
                          key={`${k}-${h[k] ?? ''}`}
                          className="input mem-in"
                          style={{ width: w }}
                          defaultValue={h[k] ?? ''}
                          placeholder={ph}
                          list={list}
                          disabled={busy}
                          aria-label={`${p.name} ${label}`}
                          onKeyDown={e => e.key === 'Enter' && !e.nativeEvent.isComposing && (e.target as HTMLInputElement).blur()}
                          onBlur={e => {
                            const v = e.target.value.trim() || null
                            if (v !== (h[k] ?? null)) void saveHr(p.id, { [k]: v }, `${p.name} 님 ${label}을(를) 저장했습니다.`)
                          }}
                        />
                      )
                      return (
                        <>
                          <td className="adm-opt">{cell('employee_no', 96, '–', '사원번호')}</td>
                          <td className="adm-opt">{cell('rank', 70, '–', '직급', 'mem-ranks')}</td>
                          <td>
                            <input
                              key={`j-${h.joined_on ?? ''}`}
                              className="input mem-in"
                              type="date"
                              style={{ width: 128 }}
                              defaultValue={h.joined_on ?? ''}
                              disabled={busy}
                              aria-label={`${p.name} 입사일`}
                              onBlur={e => {
                                const v = e.target.value || null
                                if (v !== (h.joined_on ?? null)) void saveHr(p.id, { joined_on: v }, `${p.name} 님 입사일을 저장했습니다.`)
                              }}
                            />
                          </td>
                          <td className="adm-opt">{cell('phone', 116, '010-', '연락처')}</td>
                          <td className={`num ${b && b.remaining < 0 ? 'red' : ''}`} title={b ? `${b.rule} · 사용 ${b.used}일 · 대기 ${b.pending}일` : '입사일을 넣으면 계산'}>
                            {b ? `${b.remaining}일` : '–'}
                          </td>
                        </>
                      )
                    })()
                  )}
                  <td>
                    <select className="select" style={{ padding: '2px 6px', fontSize: 'var(--fs-cap)', width: 84 }} value={p.role} disabled={busy || self} onChange={e => update(p, { role: e.target.value as Profile['role'] }, '권한을 바꿨습니다.')} aria-label={`${p.name} 권한`}>
                      <option value="member">멤버</option>
                      <option value="admin">관리자</option>
                    </select>
                  </td>
                  <td>
                    <button type="button" className={`badge ${p.is_agent ? 'blue' : 'outline'}`} style={{ cursor: 'pointer' }} disabled={busy || self} onClick={() => update(p, { is_agent: !p.is_agent }, p.is_agent ? '사람 팀원으로 바꿨습니다.' : 'AI 팀원으로 표시했습니다.')} title="눌러서 사람/AI 바꾸기">
                      {p.is_agent ? 'AI' : '사람'}
                    </button>
                  </td>
                  <td>
                    {/* 인턴 계정은 늘 비활성 — 승인 · 멈추기는 인턴 탭에서 (2027-01-02) */}
                    {p.title?.includes('인턴') && p.role !== 'admin' && !p.is_agent ? <a className="badge paper" href="/hr?tab=intern" title="승인한 프로젝트만 봅니다. 프로젝트 승인과 이용 멈추기는 인턴 탭에서">인턴 · 승인 보기</a> : (
                    <button
                      type="button"
                      className={`badge ${p.active ? 'acid' : 'paper'}`}
                      style={{ cursor: self ? 'default' : 'pointer' }}
                      disabled={busy || self}
                      onClick={async () => (await ask(p.active ? `${p.name} 님을 비활성화할까요? 로그인해도 데이터를 볼 수 없게 됩니다.` : `${p.name} 님을 다시 활성화할까요?`)) && update(p, { active: !p.active }, p.active ? '비활성화했습니다.' : '활성화했습니다.')}
                      title={self ? '본인은 바꿀 수 없어요' : '눌러서 활성/비활성'}
                    >
                      {p.active ? '활성' : '비활성'}
                    </button>
                    )}
                  </td>
                  <td>
                    {!p.is_agent && (
                      <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => setResetFor(p)}>
                        재설정
                      </button>
                    )}
                  </td>
                  <td>
                    {!self && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm del-btn"
                        disabled={busy || p.role === 'admin'}
                        title={p.role === 'admin' ? '관리자는 먼저 멤버로 바꾼 뒤 삭제할 수 있습니다' : '계정 삭제'}
                        onClick={async () =>
                          (await ask(`${p.name} 님 계정을 삭제할까요?\n\n로그인할 수 없게 되고 되돌릴 수 없습니다. 업무 기록·결제 등은 남고 작성자는 '알 수 없음'으로 표시됩니다.\n잠시 쉬는 경우에는 '활성'을 눌러 비활성화하세요.`)) &&
                          run(() => api.deleteMember(p.id), `${p.name} 님 계정을 삭제했습니다.`)
                        }
                      >
                        삭제
                      </button>
                    )}
                  </td>
                </tr>
                {openHr === p.id && (
                  <tr className="mem-detail">
                    <td colSpan={14}>
                      <HrForm initial={hrOf(p.id)} onDone={() => { setOpenHr(null); reloadHr() }} />
                    </td>
                  </tr>
                )}
                </Fragment>
              )
            }),
            ])}
          </tbody>
        </table>
        <datalist id="mem-ranks">
          {['인턴', '사원', '주임', '선임', '대리', '과장', '차장', '부장', '실장', '이사', '대표'].map(r => (
            <option key={r} value={r} />
          ))}
        </datalist>
      </div>
      <div className="row wrap">
        <input className="input" style={{ flex: '1 1 90px' }} placeholder="이름" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} aria-label="새 팀원 이름" />
        <input className="input" style={{ flex: '2 1 160px' }} placeholder="이메일" type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} aria-label="새 팀원 이메일" />
        <input className="input" style={{ flex: '1 1 120px' }} placeholder="임시 비밀번호 (8자+)" type="text" autoComplete="off" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} aria-label="임시 비밀번호" />
        <select className="select" style={{ flex: '1 1 110px' }} value={f.dept} onChange={e => setF({ ...f, dept: e.target.value })} aria-label="부서">
          <option value="">부서 (미지정)</option>
          {depts.map(d => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <input className="input" style={{ flex: '1 1 90px' }} placeholder="직함" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} aria-label="직함" />
        <select className="select" style={{ width: 80 }} value={f.is_agent ? 'ai' : 'human'} onChange={e => setF({ ...f, is_agent: e.target.value === 'ai' })} aria-label="구분">
          <option value="human">사람</option>
          <option value="ai">AI</option>
        </select>
        <Button onClick={add} disabled={busy || !f.name.trim() || !f.email.trim() || f.password.length < 8}>
          팀원 추가
        </Button>
      </div>
      <span className="t-cap">AI 팀원(예: WKLY 총괄)은 로그인하지 않고 관리 화면의 '에이전트 연결 키'로 일일 보고·할 일 배정을 합니다. 계정은 이름 표시와 기록용입니다.</span>
    </section>
  )
}

/** 로그인 못 하는 팀원: 관리자가 임시 비밀번호를 정해 본인에게 전달 → 본인은 팀 › 내 정보에서 바꿈 */
function ResetPassword({ p, onClose }: { p: Profile; onClose: () => void }) {
  const { api } = useApp()
  const { busy, run } = useAction()
  const [pw, setPw] = useState(tempPassword)
  const [done, setDone] = useState(false)
  const submit = async () => {
    if (await run(() => api.resetMemberPassword(p.id, pw), `${p.name} 님 비밀번호를 바꿨습니다.`)) setDone(true)
  }
  return (
    <Modal
      title={`${p.name} 님 비밀번호 재설정`}
      onClose={onClose}
      actions={
        done ? (
          <Button onClick={onClose}>닫기</Button>
        ) : (
          <>
            <Button kind="ghost" onClick={onClose}>
              취소
            </Button>
            <Button disabled={busy || pw.length < 8} onClick={submit}>
              재설정
            </Button>
          </>
        )
      }
    >
      {done ? (
        <div className="col gap-6">
          <span className="t-body">아래 내용을 {p.name} 님에게만 전달하세요.</span>
          <div className="note">
            이메일 <b className="t-blue">{p.email}</b>
            <br />
            임시 비밀번호 <b className="t-blue">{pw}</b>
          </div>
          <span className="t-cap">로그인한 뒤 팀·근태 › 내 정보에서 본인 비밀번호로 바꾸도록 안내해 주세요.</span>
        </div>
      ) : (
        <>
          <Field label="로그인 이메일">
            <input className="input" value={p.email ?? ''} readOnly />
          </Field>
          <Field label="임시 비밀번호 (8자 이상)">
            <input className="input" type="text" autoComplete="off" value={pw} onChange={e => setPw(e.target.value)} />
          </Field>
          <span className="t-cap">지금 비밀번호는 바로 바뀝니다. 이 사람의 다른 기기 로그인은 유지됩니다.</span>
        </>
      )}
    </Modal>
  )
}

/** 읽고 전달하기 쉬운 임시 비밀번호: wkly- + 헷갈리는 글자(0/o, 1/l) 뺀 8자 */
function tempPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789'
  const b = new Uint8Array(8)
  crypto.getRandomValues(b)
  return 'wkly-' + Array.from(b, x => chars[x % chars.length]).join('')
}
