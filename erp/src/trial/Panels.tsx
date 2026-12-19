import { useState } from 'react'
import type {PlanGeometry,PlanItem} from '../lib/designPlan'
import type {PriceRef} from '../lib/design'
import {searchPrices} from './store'
import {examples,finishes,materialOf,modelOf,photo,source,takeoff,type Example,type Rate,type Line} from './catalog'
const kr=(n:number)=>n.toLocaleString('ko-KR')
const label=(s:string)=>s==='m2'?'㎡':s
const size=(e:{w:number;d:number;h:number})=>[e.w,e.d,e.h].join(' × ')+' mm'
export function Catalog({choose}:{choose(e:Example):void}){
  const [open,toggle]=useState(false)
  return <><button className="trial-primary" onClick={()=>toggle(true)}>＋ 더위클리 사례</button>
  {open&&<div className="trial-shade" onClick={()=>toggle(false)}><section className="trial-modal" role="dialog" aria-label="사례 사진" onClick={e=>e.stopPropagation()}>
    <div className="studio-title"><h2>팝업 아이템</h2><button onClick={()=>toggle(false)}>닫기</button></div>
    <p>사진 속 집기를 선택하고 평면에서 놓을 위치를 누르세요. 초기 치수와 재료는 사진을 참고한 추정치입니다.</p>
    <div className="case-grid">{examples.map(e=><article key={e.id}>
      <button onClick={()=>{choose(e);toggle(false)}}>
        <img src={photo(e)} alt={e.brand+' '+e.name} referrerPolicy="no-referrer"/>
        <b>{e.name}</b><small>{size(e)}</small><strong>도면에 놓기 ↗</strong></button>
      <a href={source(e)} target="_blank" rel="noreferrer">{e.brand} · 사진 출처</a>
    </article>)}</div>
  </section></div>}</>
}
export function Material({item,patch}:{item:PlanItem;patch(p:Partial<PlanItem>):void}){
 const e=modelOf(item)!,m=materialOf(item)
 return <div className="case-material">{e.post?<a target="_blank" rel="noreferrer" href={source(e)}><img src={photo(e)} referrerPolicy="no-referrer" alt={e.brand}/><span>{e.brand} ↗<b>{e.name}</b><small>사례 참고 · 실측 확인 필요</small></span></a>:<strong>내 사진 · {item.name}</strong>}
 {e.scan&&<small>{e.scan.ai?'사진 윤곽·깊이 추정':'간편 윤곽'} · 제작 전 실측 필요{e.scan.print?' · 사진 전면 유지, 재료는 측·후면 적용':''}</small>}
 <p>주재료 · {m.name}</p><div>{finishes.map(f=><button key={f.id} title={f.name} aria-label={f.name} aria-pressed={f.id===m.id} style={{background:f.color}} onClick={()=>{
   if(f.id===m.id)return
   const rates={...item.fixture!.rates};delete rates.panel
   patch({finish:f.text,fixture:{...item.fixture!,material:f.id,rates}})
 }}/>)}</div>
 <small>주재료 변경 시 해당 판재만 예시 단가로 돌아갑니다.</small></div>
}
type Detail={item:PlanItem;row:Line}
function RateEditor({item,row,close,apply}:{item:PlanItem;row:Line;close():void;apply(r:Rate):void}){
  const [text,edit]=useState(row.key==='panel'?materialOf(item).key:row.name)
  const [options,set]=useState<PriceRef[]>([]),[state,msg]=useState(''),[value,enter]=useState(String(row.rate.won))
  const [chosen,select]=useState<PriceRef|null>(null),[checked,check]=useState(false),[busy,wait]=useState(false)
  async function find(){
    wait(true);set([]);select(null);check(false);msg('물가 기준 검색 중…')
    try{
      const res=await searchPrices(text)
      const matches=res.rows.filter(x=>x.price>0&&x.unit_std===row.unit&&Number.isSafeInteger(x.price)).slice(0,25)
      set(matches);msg(matches.length?'규격과 고시일을 확인하세요.':'일치하는 단위의 후보가 없습니다. 다른 검색어를 사용하세요.')
    }catch{msg('물가 조회가 불가능합니다. 기준을 확인한 직접 단가를 사용할 수 있습니다.')}finally{wait(false)}
  }
  return <div className="trial-shade"><section role="dialog" className="trial-modal small">
    <div className="studio-title"><h2>{row.name}</h2><button onClick={close}>닫기</button></div>
    <p>{item.name} · {row.qty} {label(row.unit)} · {row.method}</p>
    <div className="trial-input"><input aria-label="품명 또는 기호" value={text} onChange={e=>edit(e.target.value)}/><button onClick={()=>void find()} disabled={busy||text.trim().length<2}>물가 조회</button></div>
    <p>{state}</p>
    <div className="ref-list">{options.map(r=><button key={r.id} aria-pressed={r.id===chosen?.id} onClick={()=>{select(r);enter(String(r.price));check(false)}}>
      <b>{r.item} · {r.spec} · {kr(r.price)}원/{r.unit}</b>
      <small>{r.code} · {r.region} · {r.source_name} · {r.notice_date??'고시일 미상'}</small></button>)}</div>
    <label className="trial-input">단가 (원/{label(row.unit)})<input type="number" min="1" max="1000000000" value={value} onChange={e=>{enter(e.target.value);select(null);check(false)}} /></label>
    <p><label><input type="checkbox" checked={checked} onChange={e=>check(e.target.checked)}/> 규격과 단위를 대조했고 부가세 별도 금액을 확인했습니다.</label></p>
    <button className="trial-primary" disabled={busy||!checked||!Number.isSafeInteger(+value)||+value<=0||+value>1e9} onClick={()=>apply({won:+value,source:chosen?[chosen.code,chosen.source_name,chosen.notice_date,chosen.region].filter(Boolean).join(' · '):'직접 입력',label:chosen?[chosen.item,chosen.spec,chosen.unit].join(' '):row.name})}>이 집기에 적용</button>
    <p>팀 시험 도면에만 저장합니다. 운영 판매가와 발주에는 반영되지 않습니다.</p>
  </section></div>
}
function download(rows:Detail[]){
  const table=[['집기','규격','재료·공정','수량','단위','단가(원)','금액(원)','근거','물가 규격','산식','사례 주소'],...rows.map(({item:i,row:r})=>[i.name,size(i),r.name,r.qty,label(r.unit),r.rate.won,r.amount,r.rate.source,r.rate.label??'',r.method,source(modelOf(i)!)]),['사례 집기 소계','','','','','',rows.reduce((s,x)=>s+x.row.amount,0),'부가세·현장비·로스 제외']]
  const csv=table.map(r=>r.map(v=>'"'+String(v).replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n')
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));a.download='시험용-집기-물량과-예비견적.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
export function Budget({plan,patch}:{plan:PlanGeometry;patch(id:string,p:Partial<PlanItem>):void}){
 const [edit,set]=useState<Detail|null>(null)
 const rows=plan.items.flatMap(item=>takeoff(item).map(row=>({item,row})))
 const counts=new Map<string,number>()
 for(const {row:r} of rows)if(r.unit!=='EA')counts.set(r.unit,(counts.get(r.unit)??0)+r.qty)
 const sum=rows.reduce((s,x)=>s+x.row.amount,0)
 return <section id="trial-budget">
   <div className="studio-title"><h2>사례 집기 물량 · 예비견적</h2><button disabled={!rows.length} onClick={()=>download(rows)}>CSV 저장</button></div>
   <div className="totals"><span>사례 집기 <b>{plan.items.filter(modelOf).length}대</b></span><span>면적 합계 <b>{kr(counts.get('m2')??0)}㎡</b></span><span>길이 합계 <b>{kr(counts.get('m')??0)}m</b></span><strong>{kr(sum)}원</strong></div>
   {plan.items.some(it=>it.fixture?.scan)&&<p>사진 변환 모델의 주재료 수량은 추정 외피 면적입니다. 내부 보강재와 절단 손실은 포함하지 않습니다.</p>}
   <p>예시 단가 {rows.filter(x=>x.row.rate.source==='예시 단가').length}건 포함 · 사례 집기만 집계합니다. 로스, 현장 설치·운송, 부가세, 전시 소품은 제외합니다. 전체 평면 수량은 아래에서 확인하세요.</p>
   <div className="trial-scroll"><table><thead><tr>{['집기 / 규격','재료·공정 / 산식','순물량','원 단가','금액','단가 출처'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>
    {rows.map(({item,row:r})=><tr key={item.id+r.key}><td>{item.name}<small>{size(item)}</small></td><td>{r.name}<small>{r.method}</small></td><td>{kr(r.qty)} {label(r.unit)}</td><td><button onClick={()=>set({item,row:r})}>{kr(r.rate.won)} · 변경</button></td><td>{kr(r.amount)}원</td><td>{r.rate.source}<small>{r.rate.label}</small></td></tr>)}
   </tbody></table></div>
   {edit&&<RateEditor {...edit} close={()=>set(null)} apply={r=>{
     const f=edit.item.fixture!,live=plan.items.find(i=>i.id===edit.item.id)
     if(JSON.stringify(live)!==JSON.stringify(edit.item)){set(null);window.alert('집기가 변경됐습니다. 최신 치수로 다시 확인해 주세요.');return}
     patch(edit.item.id,{fixture:{...f,rates:{...f.rates,[edit.row.key]:r}}});set(null)
   }}/>}
 </section>
}
