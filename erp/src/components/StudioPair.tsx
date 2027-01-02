import { FreePartners } from './FreePartners'
import { useRef, useState } from 'react'
import { studioText, type Statement, type Task, type ResponseText, type Provider } from '../lib/studioEditor'
import type { Review } from '../lib/contentReview'
import { StudioMeter } from './StudioMeter'
import { fixable } from '../lib/grantCheck'
import './StudioPair.css'

const titles:Record<Task,string>={draft:'기사 초안',check:'게시 전 점검',facts:'행사 정보 정리',translate:'번역',reel:'릴스 · 피드',seo:'검색 최적화',summary:'자료 요약'}
const names={chatgpt:'ChatGPT',claude:'Claude'}
const sample='가상 행사 ‘종이 정원’은 1월 10일부터 15일까지 성수에서 열립니다. 마지막 날은 오후 5시에 마칩니다. 입장료는 미정입니다.'
const guide='제공된 사실만 반영하고, 확인되지 않은 정보는 단정하지 마세요.'
function selectedText(answer:string, first:boolean){
 const parts=answer.split(/^[ \t]*(?:#{1,6}[ \t]*)?(?:\*{1,2})?\[수정안\](?:\*{1,2})?[ \t]*[：:]?[ \t]*/m)
 const body=first||parts.length===1?answer:parts.at(-1)||''
 return body.replace(/\*\*([^\n]+?)\*\*/g,'$1').trim()
}
export default function StudioPair({reviews}:{reviews:Review[]}) {
 const [provider,setProvider]=useState<Provider>('chatgpt')
 const [task,setTask]=useState<Task>('draft')
 const [language,setLanguage]=useState('영어')
 const [before,setBefore]=useState('')
 const [instruction,setInstruction]=useState(guide)
 const [item,setItem]=useState('')
 const [draft,setDraft]=useState<ResponseText|null>(null)
 const [review,setReview]=useState<ResponseText|null>(null)
 const [choice,setChoice]=useState('')
 const [busy,setBusy]=useState(false)
 const [consent,setConsent]=useState(false)
 const [note,setNote]=useState('')
 const [revision,refresh]=useState(0)
 const [state,meter]=useState<Statement|null>(null)
 const lock=useRef(false)
 const selected=reviews.find(r=>r.id+'@'+r.version===item)
 const manual=item==='manual'
 const stale=!!item&&!manual&&(!selected||selected.status!=='게시함')
 const other:Provider=provider==='chatgpt'?'claude':'chatgpt'
 const target=draft?other:provider
 const stop=!state?'사용 한도를 확인해 주세요.':(target==='chatgpt'?state.gptStop:state.otherStop)||(!state.rows.some(r=>r.provider===target&&r.ready)?'사용 기간 또는 잔액을 확인해 주세요.':null)
 const reset=()=>{setDraft(null);setReview(null);setChoice('');setConsent(false);setNote('')}
 const load=(value:string)=>{
   const r=reviews.find(x=>x.id+'@'+x.version===value)
   setInstruction(guide);setItem(r||value==='manual'?value:'');setBefore(r?[r.title,r.caption].filter(Boolean).join('\n'):value==='example'?sample:'')
   reset()
 }
 async function run(){
   if(stop||lock.current||!consent||stale||review||!before.trim()||!instruction.trim())return
   lock.current=true; setBusy(true);setNote('')
   try{
    const result=await studioText({provider:target,task,ref:item||'example',confirmed:consent,confirmedFor:manual?target:undefined,before:before.trim(),instruction:(task==='translate'?language+' 번역. ':'')+instruction.trim(),prior:draft?.after})
    if(draft)setReview(result);else setDraft(result)
    setNote(names[target]+' 작업을 마쳤습니다. 원본은 그대로입니다.')
   }catch(e){setNote(e instanceof Error?e.message:'요청을 완료하지 못했습니다.')}
   finally{setConsent(false);setBusy(false);lock.current=false;refresh(n=>n+1)}
 }
 const output=(r:ResponseText|null,p:Provider,first:boolean)=><article className="pair-col">
   <div className="pair-row"><h3>{first?'1. 초안':'2. 교차 검토'} · {names[p]}</h3>
    {r&&<button type="button" disabled={busy} onClick={()=>setChoice(selectedText(r.after,first))}>{first?'초안':'수정안'} 선택</button>}</div>
   {r?<><div className="pair-output">{r.after}</div><small>{r.model} · 입력 {r.input} · 출력 {r.output} · ${r.usd.toFixed(9)}</small></>:<p className="pair-empty">{first?'자료와 작업을 선택한 뒤 전송 내용을 확인하세요.':'첫 답변을 확인하고 직접 요청하면 다른 모델이 원문과 대조합니다.'}</p>}
 </article>
 return <div className="pair-studio"><div className="pair-wrap">
   <div className="pair-row"><h2>AI 협업</h2><button type="button" disabled={busy} onClick={()=>load('')}>새 작업</button></div>
   <p className="pair-hint">관리자 시범 운영 · 직접 입력한 초안, 공개 게시물 또는 가상 예제를 사용합니다. ChatGPT는 인트라넷과 한도를 공유하며 무료 지급분 다음에 승인한 기존 구매분을 씁니다. 교차 검토를 눌러야 두 번째 AI에 전송합니다. 추가 결제 가능성이 있으면 중단하세요. 자동 저장·발행되지 않습니다.</p>
   <div className="pair-grid">
    <div className="pair-col">
      <div className="pair-row"><b>자료 준비</b><div className="pair-actions"><button type="button" disabled={busy||manual} onClick={()=>load('manual')}>초안 직접 입력</button><button type="button" disabled={busy} onClick={()=>load('example')}>가상 예제 불러오기</button></div></div>
      <select aria-label="공개된 자료 선택" value={item} disabled={busy} onChange={e=>load(e.target.value)}>
        <option value="">게시한 글 불러오기</option><option value="manual">초안 직접 입력</option>
        {reviews.filter(r=>r.status==='게시함'&&r.posted_at&&r.caption&&r.title.length+r.caption.length<3000&&/^https:\/\/(www\.)?(thewklyn\.com|instagram\.com|youtube\.com|tiktok\.com)\//i.test(r.posted_url||'')).map(r=><option key={r.id} value={r.id+'@'+r.version}>{r.kind} · {r.title}</option>)}
      </select>
      <label>보낼 원문 · {before.length.toLocaleString()}자<textarea rows={6} maxLength={3000} value={before} placeholder={manual?"외부로 보낼 수 있는 초안만 입력하세요.":"초안 직접 입력, 가상 예제 또는 공개 게시물을 선택하세요."} readOnly={!manual||busy} onChange={e=>{setBefore(e.target.value);reset()}}/></label>
      <small>급여·손익·계약서·개인정보·비밀 키와 기밀 자료는 입력하거나 전송하지 마세요.</small>
    </div>
    <div className="pair-col">
      <div className="pair-actions">
       <select aria-label="AI 작업" value={task} disabled={busy} onChange={e=>{setTask(e.target.value as Task);reset()}}>{Object.entries(titles).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select>
       <select aria-label="협업 순서" value={provider} disabled={busy} onChange={e=>{setProvider(e.target.value as Provider);reset()}}><option value="chatgpt">ChatGPT → Claude</option><option value="claude">Claude → ChatGPT</option></select>
       {task==='translate'&&<select aria-label="번역 언어" value={language} disabled={busy} onChange={e=>{setLanguage(e.target.value);reset()}}>{['영어','일본어','중국어 간체','중국어 번체'].map(x=><option key={x}>{x}</option>)}</select>}
      </div>
      <label>작업 지시<textarea rows={3} maxLength={470} value={instruction} readOnly={!manual||busy} onChange={e=>{setInstruction(e.target.value);reset()}}/></label>
      {stale&&<p className="pair-warn">원본 버전이 바뀌었습니다. 다시 선택하세요.</p>}
      {!review?<><label><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> 원문과 작업 지시{draft?', 첫 답변':''}에 민감한 정보가 없으며 {target==='chatgpt'?'OpenAI':'Anthropic'}에 보내도 됨을 확인했습니다.</label>
      {stop&&<p className="pair-warn" role="status">{names[target]} · {stop.replace(/^(Claude|GPT)의? /,'')} {fixable(stop)&&<button type="button" onClick={()=>document.getElementById('grant-check')?.scrollIntoView({behavior:'smooth',block:'center'})}>크레딧 확인하기</button>}</p>}
      <button className="pair-primary" type="button" disabled={!!stop||!consent||busy||stale||!before.trim()||!instruction.trim()||before.length>3000} onClick={()=>void run()}>{busy?'처리 중…':names[target]+(draft?' 교차 검토':' 초안 만들기')}</button></>:<p>두 결과 중 채택할 문구를 선택하세요.</p>}
      <p role="status" className={note&&!note.includes('마쳤습니다')?'pair-warn':'pair-hint'}>{note}</p>
    </div>
   </div>
   <FreePartners source={stale ? '' : choice || draft?.after || before} limit={3000} disabled={busy || stale} onApply={v=>{setItem('manual');setBefore(v);reset()}} />
   <div className="pair-grid">{output(draft,provider,true)}{output(review,other,false)}</div>
   {(draft||review)&&<div className="pair-col"><label>선택한 최종 문구<textarea value={choice} placeholder="초안 또는 수정안을 선택하고 필요하면 편집하세요." rows={4} onChange={e=>setChoice(e.target.value)}/></label>
    <div className="pair-row"><small>이 화면을 나가면 작업 내용이 사라집니다.</small>
    <button type="button" disabled={!choice.trim()} onClick={()=>void navigator.clipboard.writeText(choice).then(()=>setNote('최종 문구를 복사했습니다.')).catch(()=>setNote('문구를 선택해 복사하세요.'))}>최종 문구 복사</button></div></div>}
   <StudioMeter revision={revision} onState={meter}/>
 </div></div>
}
