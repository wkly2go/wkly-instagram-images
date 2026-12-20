import {useEffect,useRef,useState} from 'react'
import {Layer} from './catalog'
import {installLab,cases,type Capture} from './archive'
import {item,size,type Floor,type Item} from './geometry'
import {labSource} from './trialKit'
import {modelNow} from './early'
import {loadPhotos} from './surfaces'
import {FormControls} from './formControls'
import Turntable from './turntable'
import './items.css'

async function localJpeg(file:File){
 if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>20000000)throw Error('20MB 이하 JPG, PNG, WebP를 사용하세요.')
 const img=await createImageBitmap(file)
 const canvas=document.createElement('canvas')
 const scale=Math.min(1,800/Math.max(img.width,img.height))
 canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale))
 const ctx=canvas.getContext('2d')!
 ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
 ctx.drawImage(img,0,0,canvas.width,canvas.height);img.close()
 return canvas.toDataURL('image/jpeg',.84)
}
function reviewImage(w:number,h:number,values:Uint8Array,depth=false){
 const c=document.createElement('canvas')
 c.width=w;c.height=h
 const ctx=c.getContext('2d')!,pix=ctx.createImageData(w,h)
 for(let i=0;i<values.length;i++){
   const v=values[i]
   pix.data.set(depth?[15+v*.84,48+.77*v,86+v*.21,255]:v>106?[207,241,141,255]:[31,64,56,255],4*i)
 }
 ctx.putImageData(pix,0,0)
 return c.toDataURL()
}
export default function Rehearsal({floor,close,apply}:{floor:Floor;close:()=>void;apply:(i:Item)=>string}){
 const [photo,pick]=useState(labSource(floor)),[src,show]=useState(photo.photo)
 const [maps,display]=useState<string[]>([]),[log,set]=useState<string[]>([]),[progress,begin]=useState(false)
 const [sample,result]=useState<Item>(),[problem,warn]=useState('')
 const mounted=useRef(true),lock=useRef(false)
 useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[])
 async function convert(m:Capture,file?:File){
   if(lock.current)return
   lock.current=true;begin(true);warn('');set([]);display([]);result(undefined)
   try{
     const jpeg=file?await localJpeg(file):undefined
     show(jpeg||m.photo)
     const shape=await modelNow({post:m.post,group:m.group,brand:m.brand,img:m.img},text=>set(old=>old.concat(text)),jpeg,(w,h,mask,z)=>display([reviewImage(w,h,mask),reviewImage(w,h,z,true)]))
     if(!mounted.current)return
     const model=installLab({code:Date.now()*1000+crypto.getRandomValues(new Uint32Array(1))[0]%1000,source:jpeg?0:m.post,jpeg,aspect:shape.aspect,encoded:shape.encoded,box:shape.box})
     const next=item(model,'lab',floor.width*floor.scale/2,floor.height*floor.scale/2)
     await loadPhotos([next])
     set(old=>[...old,shape.box.length?'숨은 면과 입체 구조 추정 완료':'분류와 비례로 추정 · 구조 유형을 확인하세요.'])
     result(next)
   }catch(e){warn(e instanceof Error&&/[가-힣]/.test(e.message)?e.message:'사진 변환 실패 · 연결과 사진 형식을 확인하고 다시 시도하세요.')}
   finally{begin(false);lock.current=false}
 }
 const choices=[...new Set([photo,...cases.filter(c=>c.part===-1).slice(0,3),...([175262968,175262982,175262958,175262962,175263013,175263008,175262977].map(post=>cases.find(c=>c.post===post)!)).filter(Boolean)])]
 return <Layer title="사진 자동 변환 체험" close={close}>
   <section className="labBody">
    <div className="labBar"><select aria-label="변환할 사례" disabled={progress} value={photo.post} onChange={e=>{
      const a=choices.find(c=>c.post===+e.target.value)!
      pick(a);show(a.photo);display([]);result(undefined);set([]);warn('')
    }}>{choices.map(m=><option key={m.post} value={m.post}>{m.brand} · {m.name}</option>)}</select>
    <button className="primary" disabled={progress} onClick={()=>void convert(photo)}>사례 사진으로 변환 시작</button>
    <label className="labFile">내 사진 선택<input aria-label="내 사진 선택" type="file" disabled={progress} accept="image/jpeg,image/png,image/webp" onChange={e=>{
      const file=e.target.files?.[0];e.target.value=''
      if(file)void convert(photo,file)
    }}/></label></div>
    <p>기존 사례로 새 사진이 감지됐을 때의 브라우저 변환을 시험합니다. 내 사진을 고르면 바로 시작합니다. 첫 실행 시 약 43MB를 받습니다.</p>
    <div className="labGrid">
     <div className="labOriginal"><img src={src} alt="분석 원본"/><b>01　원본</b></div>
     <div className="labMaps">{['윤곽','상대 깊이'].map((label,i)=><div key={i}>{maps[i]&&<img alt={label} src={maps[i]}/>}<b>0{i+2}　{label}</b></div>)}</div>
     <div className="modelPane turnPane">{sample?<Turntable source={sample}/>:<p>{progress?log.at(-1)||'준비 중…':'변환 후 돌려 볼 수 있습니다.'}</p>}<b>04　3D 모형</b></div>
    </div>
    {sample&&<FormControls value={sample} change={result}/>}
    <ol aria-live="polite">{log.map((line,i)=><li key={i}>{line}</li>)}</ol>
    {problem&&<p role="alert">{problem}</p>}
    <div className="labBar"><strong>{floor.venue} · {floor.name}</strong>{sample&&<span>추정 {size(sample)} mm</span>}
    <button className="primary" disabled={!sample||progress} onClick={()=>sample&&warn(apply(sample))}>이 공간에 배치</button></div>
    <small>숨은 면은 추정값입니다. 체험 결과는 홈페이지에 등록되지 않습니다. 테스트 모드에서 배치를 보관하려면 편집 화면에서 사본을 저장하세요. 사용 권한이 있는 사진만 선택하세요.</small>
   </section>
 </Layer>
}
