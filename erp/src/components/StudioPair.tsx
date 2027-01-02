import { sealed } from '../../supabase/functions/wkly-studio-ai/privacy.ts'
import { useRef, useState } from 'react'
import { studioText, type Statement, type Task, type ResponseText, providers, tasks } from '../lib/studioEditor'
import type { Review } from '../lib/contentReview'
import { StudioMeter } from './StudioMeter'
import { fixable } from '../lib/grantCheck'
import './StudioPair.css'

const sample='가상 행사 ‘종이 정원’은 1월 10일부터 15일까지 성수에서 열립니다. 마지막 날은 오후 5시에 마칩니다. 입장료는 미정입니다.'
const guide='제공된 사실만 반영하고, 확인되지 않은 정보는 단정하지 마세요.'
export default function StudioPair({reviews}:{reviews?:Review[]}) {
 const [task,setTask]=useState<Task>(reviews?'draft':'plan')
 const target=tasks[task].provider
 const name=providers[target]
 const manualDefault=reviews?'':'manual'
 const [language,setLanguage]=useState('영어')
 const [before,setBefore]=useState('')
 const [instruction,setInstruction]=useState(guide)
 const [item,setItem]=useState(manualDefault)
 const [draft,setDraft]=useState<ResponseText|null>(null)
 const [choice,setChoice]=useState('')
 const [busy,setBusy]=useState(false)
 const [consent,setConsent]=useState(false)
 const [note,setNote]=useState('')
 const [revision,refresh]=useState(0)
 const [state,meter]=useState<Statement|null>(null)
 const lock=useRef(false)
 const selected=reviews?.find(r=>r.id+'@'+r.version===item)
 const manual=item==='manual'
 const stale=!!item&&!manual&&(!selected||selected.status!=='게시함')
 const secret=sealed(before+' '+instruction)
 const stop=!state?'사용 한도를 확인해 주세요.':(target==='chatgpt'?state.gptStop:state.otherStop)||(!state.rows.some(r=>r.provider===target&&r.ready)?'사용 기간 또는 잔액을 확인해 주세요.':null)
 const reset=()=>{setDraft(null);setChoice('');setConsent(false);setNote('')}
 const load=(value:string)=>{
   const r=reviews?.find(x=>x.id+'@'+x.version===value)
   setInstruction(guide);setItem(value==='example'?'':value);setBefore(r?[r.title,r.caption].filter(Boolean).join('\n'):value==='example'?sample:'')
   reset()
 }
 async function run(){
   if(stop||lock.current||!consent||stale||draft||secret||!before.trim()||!instruction.trim())return
   lock.current=true; setBusy(true);setNote('')
   try{
    const result=await studioText({provider:target,task,ref:item||'example',confirmed:consent,confirmedFor:target,before:before.trim(),instruction:(task==='translate'?language+' 번역. ':'')+instruction.trim()})
    setDraft(result);setChoice(result.after)
    setNote(name+' 작업을 마쳤습니다. 원본은 그대로입니다.')
   }catch(e){setNote(e instanceof Error?e.message:'요청을 완료하지 못했습니다.')}
   finally{setConsent(false);setBusy(false);lock.current=false;refresh(n=>n+1)}
 }
 return <div className="pair-studio"><div className="pair-wrap">
   <div className="pair-row"><h2>AI 업무</h2><button type="button" disabled={busy} onClick={()=>load(manualDefault)}>새 작업</button></div>
   <p className="pair-hint">업무를 선택하면 담당 AI 한 곳에만 원문과 지시를 보냅니다. 결과는 자동 저장되거나 게시되지 않습니다.</p>
   <div className="pair-grid" role="group" aria-label="담당 AI별 업무">
     {Object.entries(providers).map(([id,title])=><div key={id} className={'pair-col task-group'+(target===id?' task-current':'')}>
       <h3>{title}</h3>
       <div className="pair-actions">{(Object.keys(tasks) as Task[]).filter(k=>tasks[k].provider===id).map(k=>
         <button type="button" disabled={busy} key={k} aria-pressed={task===k} onClick={()=>{if(k!==task){setTask(k);reset()}}}>{tasks[k].label}</button>)}</div>
     </div>)}
   </div>
   <div className="pair-grid">
    <div className="pair-col">
      <div className="pair-row"><h3>자료 준비</h3><div className="pair-actions"><button type="button" disabled={busy||manual} onClick={()=>load('manual')}>직접 입력</button><button type="button" disabled={busy} onClick={()=>load('example')}>가상 예제</button></div></div>
      {reviews&&<select aria-label="공개된 자료 선택" value={item} disabled={busy} onChange={e=>load(e.target.value)}>
        <option value="">게시한 글 불러오기</option><option value="manual">직접 입력</option>
        {reviews.filter(r=>r.status==='게시함'&&r.posted_at&&r.caption&&r.title.length+r.caption.length<3000&&/^https:\/\/(www\.)?(thewklyn\.com|instagram\.com|youtube\.com|tiktok\.com)\//i.test(r.posted_url||'')).map(r=><option key={r.id} value={r.id+'@'+r.version}>{r.kind} · {r.title}</option>)}
      </select>}
      <label>보낼 원문 · {before.length.toLocaleString()}자<textarea rows={6} maxLength={3000} value={before} placeholder={manual?"주제나 공개 가능한 자료를 입력하세요.":"직접 입력, 가상 예제 또는 공개 게시물을 선택하세요."} readOnly={!manual||busy} onChange={e=>{setBefore(e.target.value);reset()}}/></label>
      <small>급여·손익·계약서·개인정보·비밀 키와 기밀 자료는 입력하거나 전송하지 마세요.</small>
    </div>
    <div className="pair-col">
      <div className="pair-actions">
       <h3 aria-live="polite">{name} · {tasks[task].label}</h3>
       {task==='translate'&&<select aria-label="번역 언어" value={language} disabled={busy} onChange={e=>{setLanguage(e.target.value);reset()}}>{['영어','일본어','중국어 간체','중국어 번체'].map(x=><option key={x}>{x}</option>)}</select>}
      </div>
      <label>작업 지시<textarea rows={3} maxLength={470} value={instruction} readOnly={!manual||busy} onChange={e=>{setInstruction(e.target.value);reset()}}/></label>
      {stale&&<p className="pair-warn">원본 버전이 바뀌었습니다. 다시 선택하세요.</p>}
      {secret&&<p className="pair-warn" role="alert">{secret} 관련 내용을 삭제하세요.</p>}
      {!draft&&<><label><input type="checkbox" checked={consent} disabled={busy||!!secret||!before.trim()} onChange={e=>setConsent(e.target.checked)}/> 민감한 정보가 없으며 원문과 작업 지시를 {target==='chatgpt'?'OpenAI':'Anthropic'}에 보내는 데 동의합니다.</label>
      {stop&&<p className="pair-warn" role="status">{name} · {stop.replace(/^(Claude|GPT)의? /,'')} {fixable(stop)&&<button type="button" onClick={()=>document.getElementById('grant-check')?.scrollIntoView({behavior:'smooth',block:'center'})}>크레딧 확인하기</button>}</p>}
      <button className="pair-primary" type="button" disabled={!!stop||!!secret||!consent||busy||stale||!before.trim()||!instruction.trim()||before.length>3000} onClick={()=>void run()}>{busy?'처리 중…':name+'에 요청하기'}</button></>}
      <p role="status" className="pair-hint">{note}</p>
    </div>
   </div>
   {draft&&<div className="pair-col"><label>{name} · {tasks[task].label} 결과<textarea value={choice} rows={8} onChange={e=>setChoice(e.target.value)}/></label>
    <small>{draft.model} · 입력 {draft.input} · 출력 {draft.output} · ${draft.usd.toFixed(9)}</small>
    <div className="pair-row"><small>작업이나 원문을 바꾸거나 화면을 나가면 결과가 사라집니다.</small>
    <button type="button" disabled={!choice.trim()} onClick={()=>void navigator.clipboard.writeText(choice).then(()=>setNote('결과를 복사했습니다.')).catch(()=>setNote('문구를 선택해 복사하세요.'))}>결과 복사</button></div></div>}
   <StudioMeter revision={revision} onState={meter}/>
 </div></div>
}
