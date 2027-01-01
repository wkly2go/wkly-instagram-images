import { useEffect, useState } from 'react'
import { studioStatement, type Statement } from '../lib/studioEditor'
import './StudioPair.css'

const amount = (n:number) => '$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:9})
export function StudioMeter({ revision=0, link=false }:{revision?:number; link?:boolean}) {
  const [data,setData]=useState<Statement|null>(null)
  const [refresh,setRefresh]=useState(0)
  const [fail,setFail]=useState(false)
  useEffect(()=>{
    let alive=true
    setFail(false)
    studioStatement().then(x=>{if(alive)setData(x)}).catch(()=>{if(alive)setFail(true)})
    return ()=>{alive=false}
  },[refresh,revision])
  const total=data?.rows.reduce((v,r)=>v+r.usd,0)??0
  return <section className="pair-meter" aria-label="AI 협업 사용량">
    <div className="pair-row"><h3>AI 협업 · 교정 사용량</h3><div className="pair-actions">
      {link&&<a href="/review?s=pair">AI 협업 열기</a>}
      <button type="button" onClick={()=>setRefresh(v=>v+1)}>사용량 새로고침</button></div></div>
    {fail?<p role="alert">사용 기록을 불러오지 못했습니다. 잠시 뒤 다시 확인하세요.</p>:data?<>{data.rows.map(r=>
      <div className="pair-line" key={r.provider}><b>{r.provider==='chatgpt'?'ChatGPT':'Claude'}</b><span>{r.model}</span>
        <span>{r.calls}회</span><span>입력 {r.input.toLocaleString()} (캐시 읽기 {r.cached.toLocaleString()} 포함)</span>
        <span>출력 {r.output.toLocaleString()}</span><strong>{amount(r.usd)}</strong>{!r.ready&&<b>기간 종료 또는 일시 중지</b>}</div>)}
      <p>시범 누적 <strong>{amount(total)} / {amount(data.limit)}</strong> · 정산 대기 {amount(data.reserved)} · 종료 {new Date(data.until).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</p>
      <small>서버에 기록한 토큰의 환산액입니다. 두 회사의 크레딧은 각각 차감됩니다. 상단의 전체 AI 사용량과 중복해 더하지 마세요.</small>
      {total+data.reserved>=data.limit*.7&&<p role="status">시범 한도의 70% 이상 사용했습니다.</p>}</>:<p>사용량 확인 중…</p>}
  </section>
}
