import { useState } from 'react'
import { useApp, useAsync } from '../../../lib/app'
import { filesOf, isVideo, type Review } from '../../../lib/contentReview'
import { dateTimeLabel } from '../../../lib/date'
import { bodyFor, SERVICES, SERVICE_NAME, type Service } from '../../../lib/reelPublish'
import { preview, storyRow } from '../../../lib/studio/homePost'
import { checks, localTime, newCopy, relations, toInstant, usable, type Article, type Brief, type Copy, type Draft } from '../../../lib/studio/newsDesk'
import type { StoryRow } from '../../../lib/studio/storyApi'
import { Button } from '../../ui'

interface Inputs { value: Draft; story: StoryRow; reviews: Review[]; disabled: boolean; onChange: (d: Draft) => void }
export function Settings({ value: d, story, reviews, disabled, onChange }: Inputs) {
  const { profiles } = useApp()
  const b = d.brief
  const patch = (v: Partial<Brief>) => onChange({ ...d, brief: { ...b, ...v } })
  const copy = (service: Service, update?: Partial<Copy>) => {
    const current = d.social.find(c => c.service === service) ?? newCopy(service, story.doc)
    const rest = d.social.filter(c => c.service !== service)
    onChange({ ...d, social: update ? [...rest, { ...current, ...update }] : rest })
  }
  return <fieldset className="nd-fields nd-grid nd-form" disabled={disabled}>
    <div className="nd-box">
      <h3>취재 근거와 공개 범위</h3>
      <label>출처·확인 시각·반론 기록<textarea rows={4} maxLength={3000} placeholder="확인한 자료의 위치와 날짜, 입장 차이와 답변 여부" value={b.evidence} onChange={e => patch({ evidence: e.target.value })} /></label>
      <label>사진·영상 출처와 허용 채널<textarea rows={2} maxLength={1000} placeholder="촬영자, 사용 허락 근거, 채널별 범위" value={b.credit} onChange={e => patch({ credit: e.target.value })}/></label>
      <label>사용 기한 · 무기한은 비워 두세요<input type="date" value={d.rights_until ?? ''} onChange={e => onChange({ ...d, rights_until: e.target.value || null })}/></label>
      <label>이해관계<select value={b.relation} onChange={e => patch({ relation: e.target.value as Brief['relation'] })}>
        <option value="">선택하세요</option>{Object.entries(relations).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>관련 영업 담당자 · 승인 제외<select value={b.business_id} onChange={e => patch({ business_id: e.target.value })}>
        <option value="">없음</option>{profiles.filter(p => p.active && !p.is_agent).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      {b.relation && b.relation !== 'none' && <label>기사와 SNS 첫 문장에 표시할 공시<input value={b.disclosure} maxLength={300} onChange={e => patch({ disclosure: e.target.value })}/></label>}
      {(Object.keys(checks) as (keyof typeof checks)[]).map(k => <label key={k} className="nd-check"><input type="checkbox" checked={b[k]} onChange={e => patch({ [k]: e.target.checked })}/>{checks[k]}</label>)}
    </div>
    <div className="nd-stack">
      <section className="nd-box">
        <h3>홈페이지 먼저 발행</h3>
        <label>예약 시각 · 한국 시간<input type="datetime-local" value={localTime(d.publish_at)} onChange={e => onChange({ ...d, publish_at: toInstant(e.target.value) })}/></label>
        <p className="nd-quiet">기존 홈페이지 작업기가 10시부터 21시 전까지 처리합니다. 지난 시각은 다음 실행에 발행합니다. 기사 작성에서 원고를 검수함에 먼저 저장하세요.</p>
      </section>
      <section className="nd-box">
        <h3>원문 확인 뒤 자동 발행</h3>
        <p className="nd-quiet">기존 배포에서 승인한 릴스 또는 피드를 고릅니다. 문구의 {'{{url}}'} 자리에 확인한 원문 주소가 들어갑니다.</p>
        {SERVICES.map(service => {
          const c = d.social.find(x => x.service === service)
          const choices = reviews.filter(r => usable(r, service))
          return <div className="nd-channel" key={service}>
            <label className="nd-check"><input type="checkbox" checked={!!c} onChange={e => copy(service, e.target.checked ? {} : undefined)}/><b>{SERVICE_NAME[service]}</b></label>
            {c && <>
              <label>승인한 소재<select value={c.review_id + ':' + c.version} onChange={e => {
                const r = choices.find(v => v.id + ':' + v.version === e.target.value)
                copy(service, { review_id: r?.id ?? '', version: r?.version ?? 0 })
              }}><option value=":0">{choices.length ? '소재 선택' : '승인된 소재 없음'}</option>
                {choices.map(r => <option key={r.id} value={r.id + ':' + r.version}>{r.title} · {r.version}판</option>)}</select></label>
              {service === 'youtube' && <label>영상 제목<input maxLength={100} value={c.title} onChange={e => copy(service, { title: e.target.value })}/></label>}
              <label>공개 문구<textarea rows={5} maxLength={service === 'youtube' ? 5000 : 2200} value={c.body} onChange={e => copy(service, { body: e.target.value })}/></label>
              <div><Button type="button" size="sm" kind="outline" onClick={() => copy(service, { body: newCopy(service, story.doc).body })}>현재 기사로 문구 다시 만들기</Button></div>
            </>}
          </div>
        })}
      </section>
    </div>
  </fieldset>
}

function Media({ review, version, story }: { review: Review; version: number; story?: StoryRow }) {
  const { api } = useApp()
  const files = filesOf(review, version)
  const links = useAsync(() => Promise.all(files.map(f => api.reviewFileUrl(f))), [api, review.id, version], [] as string[])
  if (links.error) return <p role="alert">검수 파일을 열 수 없습니다. {links.error} <Button kind="outline" onClick={links.reload}>다시 불러오기</Button></p>
  if (links.loading) return <p>검수 파일을 불러오는 중</p>
  // 저장된 HTML을 직접 렌더링하지 않는다. 기존 기사 생성기가 텍스트와 속성을 이스케이프한다.
  if (story) return <article className="stry-view"><div dangerouslySetInnerHTML={{ __html: preview(storyRow(story.id, story.doc, []).html, links.data) }} /></article>
  return <div className="nd-media">{files.map((f, i) => isVideo(f)
    ? <video key={f.id} src={links.data[i]} controls preload="metadata" aria-label={f.name}/>
    : <img key={f.id} src={links.data[i]} loading="lazy" alt={f.name}/>)}</div>
}

export default function Proof({ article, draft: d, story, reviews }: { article: Article; draft: Draft; story: StoryRow; reviews: Review[] }) {
  const { profileName } = useApp()
  const home = reviews.find(r => r.id === story.home_review_id)
  const [show, setShow] = useState(true)
  return <div className="nd-grid nd-proof">
    <div className="nd-box">
      <h3>홈페이지 원고 <Button kind="outline" size="sm" onClick={() => setShow(v => !v)}>{show ? '접기' : '펼치기'}</Button></h3>
      {home ? <><p>{home.title} · {home.version}판 · {home.status}</p>{show && <Media review={home} version={article.home_version ?? home.version} story={story}/>}</> : <p>기사 작성에서 검수함에 원고를 저장하세요.</p>}
    </div>
    <div className="nd-stack">
      <div className="nd-box">
        <h3>발행 계획과 검증 기록</h3>
        <p>발행　{d.publish_at ? dateTimeLabel(d.publish_at) + ' KST' : '미정'}</p>
        <p>취재　{profileName(article.created_by)} · 방문 {d.visits.length}건</p>
        <p>근거　{d.brief.evidence || '미입력'}</p>
        <p>권리　{d.brief.credit || '미입력'} · {d.rights_until || '기한 미지정'}</p>
        <p>관계　{d.brief.relation ? relations[d.brief.relation] : '미선택'}{d.brief.business_id && ' · ' + profileName(d.brief.business_id)}</p>
        {d.brief.relation !== 'none' && <p>공시　{d.brief.disclosure || '미입력'}</p>}
        <p>사전 확인　{(Object.keys(checks) as (keyof typeof checks)[]).filter(k => d.brief[k]).length} / 4</p>
        {!!article.approved_at && <p>승인　{profileName(article.approved_by)} · {dateTimeLabel(article.approved_at)}</p>}
        {!d.social.length && <b>홈페이지만 발행합니다.</b>}
      </div>
      {d.social.map(c => {
        const review = reviews.find(r => r.id === c.review_id)
        return <div className="nd-box" key={c.service}>
          <h3>{SERVICE_NAME[c.service]} · {review ? review.title + ' ' + c.version + '판' : '소재 미선택'}</h3>
          {c.title && <b>{c.title}</b>}<p className="nd-copy">{bodyFor(c.service, c.body)}</p>
          {review && <Media review={review} version={c.version} />}
        </div>
      })}
    </div>
  </div>
}
