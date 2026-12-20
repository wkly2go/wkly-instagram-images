import {useEffect,useRef,useState} from 'react'
import {FileDown,X} from 'lucide-react'
import {manifest} from './service'
import type {Studio} from './service'
import {summary,type Floor,type Project} from './geometry'
import {makePages,pdf} from './document'
export default function Report({data,project,save,close,captures}:{captures:(f:Floor)=>string[];data:Studio;project:Project;save:(p:Project)=>void;close:()=>void}){
 const f=data.floors.find(x=>x.id===project.floor)!
 const options=data.floors.filter(x=>x.post===f.post)
 const [selected,set]=useState(options.filter(a=>a===f||(f.openAir||options.some(b=>b.openAir&&project.blocks[b.id].length))&&project.blocks[a.id].length>0).map(a=>a.id)),[pages,update]=useState<Awaited<ReturnType<typeof makePages>>>([])
 const [error,fail]=useState(''),[pending,busy]=useState(false),[dirty,change]=useState(false)
 const [purpose,consult]=useState('공간 대관')
 const [feedback,inform]=useState('')
 const lock=useRef(false)
 const total=selected.reduce((n,k)=>n+project.blocks[k].length,0)
 const synopsis=[
   '['+purpose+' 상담] '+(project.title.trim()||'팝업 기획안'),
   f.district+' '+f.venue+' · 집기 총 '+total+'개',
   project.intent,project.flow,
   ...options.filter(x=>selected.includes(x.id)).flatMap(x=>[x.name,...summary(project.blocks[x.id],data.library).map(q=>'- '+q.name+' '+q.spec+' mm · '+q.mat+' · '+q.count+'개')]),
   purpose==='공간 대관'?'대관 가능한 일정과 설치 제약을 확인하고 싶습니다.':'제작 가능 여부와 설치 일정, 예상 비용을 상담받고 싶습니다.'
 ].filter(Boolean).join('\n')
 useEffect(()=>inform(''),[synopsis])
 async function generate(){
  if(lock.current)return
  if(!total){fail('집기를 배치한 구역을 선택하세요.');return}
  lock.current=true;busy(true);fail('')
  try{
    const ordered=options.filter(a=>selected.includes(a.id))
    const rows=manifest(data,ordered.map(a=>({id:a.id,items:project.blocks[a.id]})))
    const files=await makePages(data,project,rows,captures)
    update(files);change(false)
  }catch(e){fail((e as Error).message)}
  finally{busy(false);lock.current=false}
 }
 useEffect(()=>{void generate()
  const esc=(e:KeyboardEvent)=>{if(e.key==='Escape')close()}
  window.addEventListener('keydown',esc);return ()=>window.removeEventListener('keydown',esc)
 },[])
 function download(){
   if(dirty||pending||!pages.length)return
   const a=document.createElement('a')
   a.href=URL.createObjectURL(pdf(pages));a.download=(project.title||'팝업 기획안').replace(/[^\w가-힣 -]/g,'_')+'-'+f.venue+'-기획서.pdf';a.click()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }
 const text=(k:'intent'|'title'|'flow',s:string)=>{save({...project,[k]:s});change(true);fail('')}
 return <div className="veil"><section className="report" role="dialog" aria-modal="true" aria-label="기획서 미리보기">
 <div className="line"><h2>팝업 기획서</h2><div className="end">
 <button className="primary" onClick={download} disabled={pending||dirty||!pages.length||!!error}><FileDown/>PDF 저장 {pages.length>0&&!dirty&&'· '+pages.length+'쪽'}</button>
 <button onClick={close} aria-label="기획서 닫기"><X/></button></div></div>
 <div className="reportgrid"><form onSubmit={e=>{e.preventDefault();void generate()}}>
 <h3>{f.venue} · {total}개</h3>
 <div className="row">{options.map(x=><label key={x.id}><input type="checkbox" disabled={pending} checked={selected.includes(x.id)} onChange={e=>{set(e.target.checked?[...selected,x.id]:selected.filter(k=>k!==x.id));change(true);fail('')}}/>{x.name} ({project.blocks[x.id].length}개)</label>)}</div>
 <label>기획명<input disabled={pending} maxLength={46} value={project.title} onChange={e=>text('title',e.target.value)}/></label>
 <label>기획 목적<textarea disabled={pending} value={project.intent} maxLength={138} onChange={e=>text('intent',e.target.value)}/></label>
 <label>방문 동선과 운영<textarea disabled={pending} value={project.flow} maxLength={138} onChange={e=>text('flow',e.target.value)}/></label>
 <button disabled={pending||!total} type="submit" className={dirty?'primary':''}>{pending?'배치 검토 중…':'미리보기 갱신'}</button>
 {error&&<div role="alert" className="alert">{error}</div>}
 <details className="synopsis"><summary>상담 문구 미리보기</summary>
 <label>상담 종류<select value={purpose} onChange={e=>consult(e.target.value)}><option>공간 대관</option><option>집기 제작·시공</option></select></label>
 <textarea readOnly value={synopsis} aria-label="상담 문구" onFocus={e=>e.target.select()}/>
 <button type="button" disabled={!total} onClick={async()=>{
    try{await navigator.clipboard.writeText(synopsis);inform('문구를 복사했습니다.')}
    catch{inform('위 문구를 선택해 복사하세요.')}
 }}>문구 복사</button> <span role="status">{feedback}</span><p>시험판에서는 문의를 전송하지 않습니다.</p>
 </details>
 <div className="hint">선택한 실내외 구역별로 PDF에 2D·3D 배치와 집기별 규격, 마감, 수량을 담습니다. 사례 사진은 집기표에서 원문 링크로 열 수 있습니다.</div>
 </form><div className="sheets">{pending?<p>기획서 준비 중…</p>:dirty?<p>수정 내용을 반영하려면 ‘미리보기 갱신’을 누르세요.</p>:pages.map((s,i)=><img key={i} alt={'기획서 '+(i+1)+'쪽'} src={s.src}/>)}</div></div>
 </section></div>
}
