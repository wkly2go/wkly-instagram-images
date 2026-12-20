import { useEffect, useState, useCallback } from 'react'
import { AppProvider } from '../lib/app'
import type {Profile} from '../lib/types'
import type {DesignBase,DesignProject} from '../lib/design'
import {DesignPlan} from '../components/DesignPlan'
import {client,room,name} from './store'

const base:DesignBase={trades:[['T01','가설 · 철거'],['T03','목공 · 가벽'],['T04','금속'],['T05','유리'],['T06','도장'],['T07','필름 · 도배'],['T08','타일 · 석재'],['T09','바닥'],['T10','전기'],['T11','조명'],['T12','설비'],['T15','가구 · 집기'],['T20','기타']].map(([code,name],sort)=>({code,name,sort,group_name:'공사'})),units:['m2','m','EA','식','SET']}
const project:DesignProject={id:'trial-v1-'+room,code:'TRIAL-'+room,name,stage:'plan',model_version:0,space_type:'popup',area_m2:null,budget:null,start_date:null,end_date:null,status:'active',drive_url:null,estimate_rules:{},client_name:null,address:null}
export function Trial(){
  const [me,setMe]=useState<Profile|null>(null), [loading,load]=useState(true), [message,say]=useState(''),[err,error]=useState('')
  const [version,tick]=useState(0),bump=useCallback(()=>tick(i=>i+1),[])
  useEffect(()=>{
    let seq=0
    const {data}=client.auth.onAuthStateChange((_ev,session)=>{
      const epoch=++seq
      if(!session){setMe(null);load(false);return}
      setTimeout(async()=>{
        if(epoch!==seq)return
        const r=await client.from('profiles').select('id,name,active,role,is_agent').eq('id',session.user.id).eq('active',true).maybeSingle()
        if(epoch!==seq)return
        if(r.error||!r.data||r.data.is_agent){error('활성 직원 계정을 확인할 수 없습니다. 다시 로그인해 주세요.');setMe(null)}
        else {setMe(r.data as Profile);error('')}
        load(false)
      },0)
    })
    return ()=>{seq++;data.subscription.unsubscribe()}
  },[])
  useEffect(()=>{const t=setTimeout(()=>say(''),4800);return ()=>clearTimeout(t)},[message])
  const changed=()=>{if(document.body.dataset.edited==='yes'){say('먼저 지금 저장을 누르거나 충돌을 해결하세요.');return true}return false}
  const photos=new URLSearchParams(location.search).get('photo')==='1'
  if(!me)return <main className="trial-login"><form onSubmit={async e=>{
    e.preventDefault();const form=new FormData(e.currentTarget)
    load(true);error('')
    try {
      const r=await client.auth.signInWithPassword({email:String(form.get('email')).trim(),password:String(form.get('password'))})
      if(r.error){error('로그인에 실패했습니다. 인트라넷 이메일과 비밀번호를 확인하세요.');load(false)}
    }catch{error('로그인 서버와 연결할 수 없습니다.');load(false)}
  }}>
    <div className="wordmark">ARTERIOR <em>Studio</em></div>
    <div className="trial-tag">WKLY DESK &nbsp; / &nbsp; 직원 전용 시험판</div>
    <h1>{photos?'사진 → 2D·3D':'설계 협업실'}</h1>
    <p>인트라넷 계정으로 로그인하세요. {photos?'로그인하면 더위클리 사례 사진 목록이 열립니다.':'로그인 후 상단의 ‘사진 → 2D·3D’에서 변환할 수 있습니다.'} 시험 도면은 활성 직원끼리 공유합니다.</p>
    <label>회사 이메일<input name="email" type="email" autoComplete="username" placeholder="name@thewklyn.com" required/></label>
    <label>비밀번호<input name="password" type="password" autoComplete="current-password" required/></label>
    {err&&<p role="alert">{err}</p>}
    <button disabled={loading}>{loading?'확인 중…':photos?'로그인하고 사진 고르기 →':'시험 도면 열기  →'}</button>
    <small>운영 견적·발주와 분리된 공간입니다. 가상 자료만 사용하세요.</small>
  </form></main>
  return <AppProvider me={me} profiles={[me]} toast={say} bump={bump} version={version} openQuick={()=>{}}>
    <main className="trial">
    <header className="studio-head"><div className="wordmark">ARTERIOR <em>Studio</em></div>
    <span className="trial-tag">협업 시험판</span>
    <span>활성 직원 공유 · 시험 자료만 사용</span>
    <select aria-label="도면 전환" value={room} onChange={e=>{if(!changed())location.replace(location.pathname+location.search+'#'+e.target.value);else return;location.reload()}}>
      <option value="a">쇼룸 A</option><option value="b">쇼룸 B</option><option value="c">빈 도면 C</option>
    </select>
    <button onClick={()=>void navigator.clipboard.writeText(location.origin+location.pathname+'#'+room).then(()=>say('팀원에게 전달할 주소를 복사했습니다.')).catch(()=>say(location.href))}>주소 복사</button>
    <span>{me.name}</span><button onClick={()=>{if(!changed())void client.auth.signOut({scope:'local'})}}>로그아웃</button>
    </header>
    <DesignPlan project={project} base={base}/>
    {message&&<div className="trial-toast" role="status">{message}</div>}
    </main>
  </AppProvider>
}
