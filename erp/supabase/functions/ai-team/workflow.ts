import { firstAsk, mergeAsk, privateIn, readMerged, reviewAsk, type Kind, type Provider, type Turn } from './rules.ts'
import { seats, type Plan } from './roles.ts'

type Ask = (p: Provider, q: ReturnType<typeof firstAsk>, ms: number) => Promise<{ text: string; model: string; usd: 0 }>
type Patch = Record<string, unknown>
interface Request { question: string; kind: Kind; who: Provider[]; plan?: Plan }
interface Ports { free: (p: Provider) => boolean; ask: Ask; persist: (patch: Patch) => Promise<void>; problem: (e: unknown) => string }

// 답변과 검토는 각 단계 안에서만 병렬로 실행한다. 매번 독립적인 스냅샷을 순서대로 보관한다.
export async function runTeam({ question, kind, who, plan }: Request, { free, ask: invoke, persist, problem }: Ports) {
  const turns = seats(who, plan)
  let line = Promise.resolve()
  const ask: Ask = async (p, q, ms) => {
    if (free(p) !== true) throw new Error('무료 확인 실패')
    const r = await invoke(p, q, ms)
    if (r.usd !== 0) throw new Error('무료 조건 위반')
    return r
  }
  const save = (patch: Patch = {}) => {
    const snapshot = { answers: structuredClone(turns), usd: 0, ...patch }
    line = line.catch(() => {}).then(() => persist(snapshot))
    return line
  }
  const end = (patch: Patch) => save({ ...patch, done_at: new Date().toISOString() })
  const failed = (error: string) => end({ status: '실패', error })
  if (!who.length || who.some(p => free(p) !== true)) return failed('무료 참여 조건을 충족하지 못했습니다.')
  if (plan) await save()
  await Promise.all(turns.map(async t => {
    try {
      const r = await ask(t.provider, firstAsk(kind, question, t.assignment), 50_000)
      t.first = r.text; t.model = r.model
    } catch (e) { t.error = problem(e) }
    await save()
  }))
  const good = turns.filter(t => t.first)
  if (!good.length) return failed('답한 AI가 없습니다. AI별 오류를 확인해 주세요.')
  if (good.length === 1) return end({ status: '완료', merged: { by: good[0].provider, answer: good[0].first, agree: [], differ: [], check: ['한 곳만 답해 서로 검토하지 못했습니다.'] } })
  // 생성된 답에 새로 등장한 민감 정보도 다른 회사로 전달하지 않는다.
  const sensitive = (t: Turn) => privateIn(t.first ?? '') || privateIn(t.second ?? '')
  if (good.some(sensitive)) return failed('첫 답에 민감한 내용이 감지되어 다른 AI에게 전달하기 전에 중단했습니다.')
  await save({ status: '서로 검토 중' })
  await Promise.all(good.map(async t => {
    try {
      const others = good.filter(o => o !== t).map(o => o.first!)
      const r = await ask(t.provider, reviewAsk(question, t.first!, others, t.assignment), 45_000)
      t.second = r.text
    } catch (e) { t.error = '검토하지 못했습니다. ' + problem(e) }
    await save()
  }))
  if (good.some(sensitive)) return failed('검토 의견에 민감한 내용이 감지되어 종합을 중단했습니다.')
  await save({ status: '정리 중' })
  const q = mergeAsk(question, good)
  const candidates = [...good].sort((a, b) => Number(!!b.assignment?.lead) - Number(!!a.assignment?.lead))
  for (const t of candidates) {
    try {
      const r = await ask(t.provider, q, 45_000)
      const merged = readMerged(r.text, t.provider)
      if (merged?.answer) return end({ status: '완료', merged })
    } catch (e) { problem(e) }
  }
  return failed('답은 받았지만 한 답으로 정리하지 못했습니다. 각자의 답을 확인해 주세요.')
}
