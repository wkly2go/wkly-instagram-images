// 제작 첫 화면의 '준비된 N건 확인하고 배포': 승인만 남은 것을 종류와 상관없이 한 줄로 이어 본다
//  (2027-01-01 대표 '모든 컨테츠는 간단하게 승인 배포 버튼만 눌러서 배포하게 만들어') · 차례는 lib/studio/readyLine.ts 한 곳
//  한 건씩 보고 누른다. 누르면 다음 것이 저절로 열린다
import { useEffect, useMemo, useState } from 'react'
import { useApp, useAsync } from '../../lib/app'
import type { Review } from '../../lib/contentReview'
import { addDays } from '../../lib/date'
import type { AutoSlot } from '../../lib/studio/autoWeekApi'
import type { HomePost } from '../../lib/studio/homePostApi'
import { mondayFrom } from '../../lib/studio/letter'
import { apartHome, homeTodo, letterDue, letterNow, READY_NAME, readyCounts, readyHome, readyLine, readyPermits, readySlots, type HomeHeads, type HomeTodo, type PermitTodo, type Ready } from '../../lib/studio/readyLine'
import { canSend, sortOutreach, type Outreach } from '../../lib/studio/outreachApi'
import { Button } from '../ui'

export function useReadyLine(slots: AutoSlot[], reviews: Review[], today: string, /** 레터는 관리자만 확인할 수 있음 */ boss: boolean) {
  const { api, version } = useApp()
  const ahead = useAsync(() => api.autoSlots(today, addDays(today, 13)), [api, version, today], [] as AutoSlot[])
  const heads = useAsync(async () => { const [popups, trends, stories, drafts] = await Promise.all([api.listPopups(), api.listTrends(), api.listStories(), api.listDrafts()]); return { popups, trends, stories, drafts } }, [api, version], null as HomeHeads | null)
  const items = useAsync(() => api.listItemPosts(), [api, version], null as HomePost[] | null)
  const issue = mondayFrom(today), sent = useAsync(() => api.letterSend(issue), [api, version, issue], undefined as Awaited<ReturnType<typeof api.letterSend>> | undefined)
  const mails = useAsync(() => api.listOutreach(), [api, version], [] as Outreach[])
  // 홈페이지 글은 채울 것이 남지 않은 것만. 목록이 달라졌을 때만 다시 살펴봄
  const home = useMemo(() => (heads.data && reviews.length ? homeTodo(heads.data, reviews, items.data, today) : []), [heads.data, reviews, items.data, today])
  const keys = home.map(t => t.key).join(' '), [good, setGood] = useState<string[]>([])
  useEffect(() => {
    let live = true
    void readyHome(api, home, today).then(list => { if (live) setGood(list.map(t => t.key)) })
    return () => { live = false }
  }, [api, keys, today]) // eslint-disable-line react-hooks/exhaustive-deps
  // 레터도 저절로 채워 보고 빠진 곳이 없을 때만. 빠진 곳은 '채워 주시면 만들어지는 것'에
  const due = !boss || sent.data === undefined || sent.error ? null : letterDue(today, Date.now(), sent.data)
  const mine = useAsync(async () => (due ? { issue: due, block: (await letterNow(api, due, reviews)).block } : null), [api, due, reviews], null as { issue: string; block: string[] } | null)
  const letter = due && mine.data?.issue === due ? mine.data : null, go = letter && !letter.block.length ? letter.issue : null
  // 먼저 올린 팝업 스케줄의 이미지 허락 메일: 받는 곳이 있는 것만
  const permits = useAsync(async () => (heads.data ? readyPermits(api, heads.data.popups, today) : []), [api, heads.data, today], [] as PermitTodo[])
  const queue = useMemo(() => sortOutreach(mails.data).filter(canSend), [mails.data])
  const line = useMemo(() => { const list = readySlots([slots, ahead.data], reviews, today); return readyLine(list, apartHome(home.filter((t: HomeTodo) => good.includes(t.key)), list, heads.data?.trends ?? []), go, queue.length, permits.data) }, [heads.data, slots, ahead.data, reviews, today, home, good, go, queue.length, permits.data])
  // 방금 누른 것은 다시 읽기 전에도 바로 빠짐. 목록에서 사라지면 잊음(다시 만들어 올라오면 또 보이게)
  const [gone, setGone] = useState<string[]>([])
  useEffect(() => { setGone(v => (v.some(k => !line.some(x => x.key === k)) ? v.filter(k => line.some(x => x.key === k)) : v)) }, [line])
  return { line: useMemo(() => line.filter(x => !gone.includes(x.key)), [line, gone]), slots: ahead.data, mails: queue, letter: letter?.block.length ? letter : null, hide: (key: string) => setGone(v => [...v, key]), reload: ahead.reload }
}

/** 종류마다 몇 건인지. 누르면 그것부터 */
export function ReadyCounts({ line, onOpen }: { line: Ready[]; onOpen: (x: Ready) => void }) {
  const counts = readyCounts(line)
  if (!counts.length) return null
  return <div className="aw-ready" role="group" aria-label="승인만 남은 것">{counts.map(c => <Button key={c.kind} kind="outline" size="sm" onClick={() => onOpen(line.find(x => x.key === c.first)!)}>{READY_NAME[c.kind][0]} <b>{c.n}{READY_NAME[c.kind][1]}</b></Button>)}</div>
}
