import { useEffect, useState } from 'react'
import { studioStatement, type Statement } from '../lib/studioEditor'
import './StudioPair.css'

const amount = (n:number) => '$'+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:9})
export function StudioMeter({ revision=0, link=false, onState }:{revision?:number; link?:boolean; onState?:(value:Statement|null)=>void}) {
  const [data,setData]=useState<Statement|null>(null)
  const [refresh,setRefresh]=useState(0)
  const [fail,setFail]=useState(false)
  useEffect(()=>{
    let alive=true
    setFail(false);onState?.(null)
    studioStatement().then(x=>{if(alive){setData(x);onState?.(x)}}).catch(()=>{if(alive)setFail(true)})
    return ()=>{alive=false}
  },[refresh,revision,onState])
  const total=data?.rows.reduce((v,r)=>v+r.usd,0)??0
  return <section className="pair-meter" aria-label="AI 협업 사용량">
    <div className="pair-row"><h3>공동 사용량 · 인트라넷과 제작소</h3><div className="pair-actions">
      {link&&<a href="/review?s=pair">AI 협업 열기</a>}
      <button type="button" onClick={()=>setRefresh(v=>v+1)}>사용량 새로고침</button></div></div>
    {fail?<p role="alert">사용 기록을 불러오지 못했습니다. 잠시 뒤 다시 확인하세요.</p>:data?<>{data.rows.map(r=>
      <div className="pair-line" key={r.provider}><b>{r.provider==='chatgpt'?'ChatGPT':'Claude'}</b><span>{r.model}</span>
        <span>{r.calls}회</span><span>입력 {r.input.toLocaleString()} (캐시 읽기 {r.cached.toLocaleString()} 포함)</span>
        <span>출력 {r.output.toLocaleString()}</span><strong>{amount(r.usd)}</strong>{!r.ready&&<b>기간 종료 또는 일시 중지</b>}</div>)}
      <p>시범 누적 <strong>{amount(total)} / {amount(data.limit)}</strong> · 정산 대기 {amount(data.reserved)} · 종료 {new Date(data.until).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</p>
      <small>사용량은 서버가 계산한 크레딧 차감 추정치입니다. 각 회사의 잔액은 별도로 관리합니다.</small>
      <p role="status">{data.gptStop?'ChatGPT · '+data.gptStop:data.checkedUntil?'GPT 지급 잔액 및 결제 차단 확인 유효 기한 · '+new Date(Date.parse(data.checkedUntil)-120000).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}):'GPT 지급 상태 확인 필요'}</p>
      {data.otherStop&&<p role="status">Claude · {data.otherStop}</p>}
      {total+data.reserved>=data.limit*.7&&<p role="status">시범 한도의 70% 이상 사용했습니다.</p>}</>:<p>사용량 확인 중…</p>}
  </section>
}
