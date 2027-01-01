import { nextReady, type Ready } from '../../lib/studio/readyLine'
import type { Outreach } from '../../lib/studio/outreachApi'
import { HomeCheck } from './HomeCheck'
import { LetterCheck } from './LetterCheck'
import { MailCheck } from './OutreachDesk'
import { PermitCheck } from './PermitSend'

/** 편성이 아닌 것의 확인 창 (편성은 AutoWeek 의 Look) */
export default function ReadyWindow({ now, line, mails, today, may, go, done, close }: { now: Exclude<Ready, { kind: 'sns' }>; line: Ready[]; mails: Outreach[]; today: string; may: boolean; go: (x: Ready) => void; done: (x: Ready) => void; close: () => void }) {
  const at = line.findIndex(x => x.key === now.key), next = nextReady(line, now.key)
  const same = { place: at < 0 ? '' : `${at + 1} / ${line.length}`, onSkip: next ? () => go(next) : null, onClose: close, onDone: () => done(now) }
  if (now.kind === 'home') return <HomeCheck todo={now.todo} today={today} may={may} {...same} />
  if (now.kind === 'letter') return <LetterCheck issue={now.issue} today={today} {...same} />
  if (now.kind === 'permit') return <PermitCheck todo={now.todo} {...same} />
  return <MailCheck list={mails} {...same} />
}
