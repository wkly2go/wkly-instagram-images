import {useEffect,useRef,useState,type PointerEvent} from 'react'
import {Layer} from './catalog'
import type {Floor} from './geometry'
import {street} from './grounds'
import {asset,facade,facades} from './places'

const themes=[['라임','#d6ff46','#122725'],['코발트','#183eef','#fff4c4'],['오렌지','#fa542c','#251622'],['모노','#16232a','#f9f6e9']]
const regular=[22,22,78,22,78,68,22,68]
const clamp=(n:number)=>Math.min(100,Math.max(0,n))
const dist=(p:number[],i:number,j:number)=>Math.hypot(p[i]-p[j],p[i+1]-p[j+1])
function design(ratio:number,title:string,copy:string,style:number,art:HTMLImageElement|null){
 const board=document.createElement('canvas'),ctx=board.getContext('2d')!
 const w=board.width=Math.max(100,Math.round(1536*Math.min(1,ratio))),h=board.height=Math.max(100,Math.round(1536*Math.min(1,1/ratio)))
 if(art){ctx.drawImage(art,0,0,w,h);return board}
 const [,paper,ink]=themes[style]
 ctx.fillStyle=paper;ctx.fillRect(0,0,w,h)
 ctx.fillStyle=ink;ctx.textBaseline='middle'
 const tall=ratio<.73
 const label=(s:string,x:number,y:number,sz:number,width:number)=>{
   ctx.save();ctx.font='900 '+sz+'px Arial, sans-serif';ctx.translate(x,y)
   ctx.scale(width/Math.max(1,ctx.measureText(s).width),1);ctx.fillText(s,0,0);ctx.restore()
 }
 function burst(x:number,y:number,size:number){
   ctx.save();ctx.translate(x,y)
   for(let i=0;i<12;i++){ctx.rotate(Math.PI/12);ctx.fillRect(-size/2,-size*.037,size,size*.074)}
   ctx.restore()
 }
 if(tall){
   burst(w*.5,w*.43,w*.62)
   ctx.save();ctx.translate(w*.51,h*.87);ctx.rotate(-Math.PI/2)
   label(title,0,0,w*.73,h*.86-w*.89);ctx.restore()
   label(copy,w*.09,h*.937,Math.min(w*.11,h*.05),w*.82)
 }else{
   const r=Math.min(w*.265,h*.70)
   burst(w-r*.65,h/2,r)
   if(ratio<2.35&&title.includes(' ')){
     const words=title.trim().split(' '),mid=Math.ceil(words.length/2)
     label(words.slice(0,mid).join(' '),w*.04,h*.216,h*.39,w*.9-r*1.18)
     label(words.slice(mid).join(' '),w*.04,h*.543,h*.39,w*.9-r*1.18)
   }else label(title,w*.04,h*.421,h*.65,w*.9-r*1.2)
   ctx.fillRect(w*.045,h*.731,w*.89-r*1.2,Math.max(2,h*.009))
   label(copy,w*.045,h*.866,h*.135,Math.min(w*.7-r*.75,h*2.45))
 }
 return board
}
// Invert the projective map once and sample its pixels inside the quadrilateral.
function compose(c:HTMLCanvasElement,photo:HTMLImageElement,quad:number[],title:string,copy:string,style:number,art:HTMLImageElement|null,alpha:number,light:boolean){
 const ratio=Math.min(1,1920/Math.max(photo.width,photo.height))
 const w=c.width=Math.round(photo.width*ratio),h=c.height=Math.round(photo.height*ratio)
 const ctx=c.getContext('2d',{willReadFrequently:true})!
 ctx.drawImage(photo,0,0,w,h)
 const p=quad.map((n,i)=>n*(i%2?h:w)/100)
 const [x,y,b,e,cx,cy,j,k]=p
 const sx=b-cx,sy=e-cy,tx=j-cx,ty=k-cy,dx=x-b+cx-j,dy=y-e+cy-k
 const det=sx*ty-tx*sy
 if(!det)return
 const a=(dx*ty-tx*dy)/det,d=(sx*dy-dx*sy)/det
 const A=(1+a)*(b-x),B=(1+d)*(j-x),C=(1+a)*(e-y),D=(1+d)*(k-y)
 const board=design((dist(p,0,2)+dist(p,6,4))/(dist(p,0,6)+dist(p,2,4)),title,copy,style,art)
 const source=board.getContext('2d')!.getImageData(0,0,board.width,board.height).data
 const left=Math.floor(Math.min(x,b,cx,j)),top=Math.floor(Math.min(y,e,cy,k))
 const W=Math.max(1,Math.ceil(Math.max(x,b,cx,j))-left),H=Math.max(1,Math.ceil(Math.max(y,e,cy,k))-top)
 const frame=ctx.getImageData(left,top,W,H),pixels=frame.data
 for(let v=0;v<H;v++)for(let u=0;u<W;u++){
   const X=u+left-x,Y=v+top-y
   const ru=D*X-B*Y,rv=A*Y-C*X,z=A*D-B*C-a*ru-d*rv
   const s=ru/z,t=rv/z
   if(!(s>=0&&s<1&&t>=0&&t<1))continue
   const l=4*(u+v*W),m=4*(Math.floor(s*board.width)+Math.floor(t*board.height)*board.width)
   const mix=alpha*source[m+3]/25500
   const value=light?1.1:.965+.02*s+.014*Math.sin(14*s+2*t)+.009*Math.sin(31*s+t)
   for(let i=0;i<3;i++)pixels[l+i]=pixels[l+i]*(1-mix)+mix*source[m+i]*value
 }
 ctx.putImageData(frame,left,top)
}
export default function Outdoor({floor,close,apply}:{floor:Floor;close:()=>void;apply?:(src:string,custom:boolean)=>void}){
 const [v,site]=useState(facade(floor)!)
 const [custom,setCustom]=useState(''),[artwork,setArt]=useState('')
 const [photo,background]=useState<HTMLImageElement|null>(null),[art,graphic]=useState<HTMLImageElement|null>(null)
 const [title,headline]=useState('OPEN STUDIO'),[copy,caption]=useState('THE WKLY   /   POP-UP   01')
 const [style,theme]=useState(0),[alpha,opacity]=useState(100),[light,lighting]=useState(false)
 const [quad,shape]=useState(v.quad),[error,note]=useState(''),[ready,enable]=useState(false)
 const canvas=useRef<HTMLCanvasElement>(null)
 const base=custom||asset(v.photo)
 useEffect(()=>{
   const a=new Image();a.crossOrigin='anonymous';background(null);enable(false);note('')
   a.onload=()=>background(a);a.onerror=()=>note('사진 로드 실패 · 직접 촬영한 외관 사진을 선택할 수 있습니다.')
   a.src=base
   return ()=>{a.onload=a.onerror=null;if(custom)URL.revokeObjectURL(custom)}
 },[base])
 useEffect(()=>{
   graphic(null)
   if(!artwork)return
   const a=new Image();a.onload=()=>graphic(a);a.onerror=()=>note('광고 파일을 확인하세요.');a.src=artwork
   return ()=>{a.onload=a.onerror=null;URL.revokeObjectURL(artwork)}
 },[artwork])
 useEffect(()=>{
   if(!photo)return
   const id=requestAnimationFrame(()=>{
     try{compose(canvas.current!,photo,quad,title,copy,style,art,alpha,light);enable(true)}
     catch{note('사진 합성에 실패했습니다. 다른 이미지를 선택해 주세요.');enable(false)}
   })
   return ()=>cancelAnimationFrame(id)
 },[photo,quad,title,copy,style,art,alpha,light])
 function move(e:PointerEvent<HTMLButtonElement>,index:number){
   if(!e.currentTarget.hasPointerCapture(e.pointerId))return
   const b=canvas.current!.getBoundingClientRect(),p=quad.slice()
   p[index]=clamp(100*(e.clientX-b.left)/b.width);p[index+1]=clamp(100*(e.clientY-b.top)/b.height)
   for(let i=0;i<8;i+=2){
    const j=(i+2)%8,k=(i+4)%8
    if((p[j]-p[i])*(p[k+1]-p[i+1])-(p[j+1]-p[i+1])*(p[k]-p[i])<6)return
   }
   shape(p)
 }
 function upload(file:File|undefined,isAd:boolean){
   if(!file)return
   if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>20000000){note('20 MB 이하의 JPG, PNG, WebP를 선택하세요.');return}
   note('')
   if(isAd)setArt(URL.createObjectURL(file))
   else{setCustom(URL.createObjectURL(file));shape(regular)}
 }
 return <Layer title="옥외광고 시안" close={close}>
 <div className="xpLayout">
  <section className="xpMain">
   <div className="adStage">
    <div className="adFrame">
     <canvas ref={canvas} aria-label="건물 광고 합성" style={{visibility:photo?'visible':'hidden'}}/>
     {photo&&[0,2,4,6].map((i,n)=><button key={n} aria-label={'모서리 '+(n+1)} className="handle" style={{left:quad[i]+'%',top:quad[i+1]+'%'}}
       onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>move(e,i)}/>)}
    </div>
   </div>
   <div className="xpCaption">{error||(!ready?'사진 준비 중…':'네 점을 끌어 간판이나 유리면 모서리에 맞추세요.')}<button onClick={()=>shape(custom?regular:v.quad)}>위치 초기화</button></div>
  </section>
  <aside className="xpSide">
    {floor.front&&!street(floor)&&!custom&&<small>외관 사진이 없는 공간입니다. ‘배경 사진’에서 건물 정면 사진을 선택하면 3D에 적용할 수 있습니다.</small>}
    {apply?<h3>{v.venue}</h3>:<label>공간 사진<select value={v.post} onChange={e=>{const next=facades.find(f=>f.post===+e.target.value)!;setCustom('');site(next);shape(next.quad)}}>
     {facades.map(s=><option key={s.post} value={s.post}>{s.venue} · {s.kind}</option>)}</select></label>}
    <a target="_blank" rel="noreferrer" href={'https://www.thewklyn.com/space/?bmode=view&idx='+v.post}>{custom?'직접 올린 사진':v.kind+' · 더위클리 공간 원문 ↗'}</a>
    <div className="uploads"><label>배경 사진<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>upload(e.target.files?.[0],false)}/></label>
    <label>광고 이미지<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>upload(e.target.files?.[0],true)}/></label></div>
    {custom&&floor.front&&apply&&<button disabled={!photo} onClick={()=>{
      if(!photo)return
      const c=document.createElement('canvas')
      const scale=Math.min(1,1920/Math.max(photo.width,photo.height))
      c.width=photo.width*scale;c.height=photo.height*scale
      c.getContext('2d')!.drawImage(photo,0,0,c.width,c.height)
      apply(c.toDataURL('image/jpeg',.94),true)
    }}>광고 없이 3D 외관에 적용</button>}
    {custom&&<button onClick={()=>{setCustom('');shape(v.quad)}}>공간 사진 복원</button>}
    {art?<button onClick={()=>setArt('')}>문구로 디자인하기</button>:<>
     <label>헤드라인<input maxLength={28} value={title} onChange={e=>headline(e.target.value)}/></label>
     <label>보조 문구<input maxLength={52} value={copy} onChange={e=>caption(e.target.value)}/></label>
     <div className="themes">{themes.map(([name,paper,ink],j)=><button aria-pressed={style===j} key={name} style={{background:paper,color:ink}} onClick={()=>theme(j)}>{name}</button>)}</div></>}
    <label>불투명도 {alpha}%<input type="range" min="10" max="100" value={alpha} onChange={e=>opacity(+e.target.value)}/></label>
    <div className="xpButtons"><button className={!light?'on':''} onClick={()=>lighting(false)}>현수막 · 시트</button><button className={light?'on':''} onClick={()=>lighting(true)}>발광 간판</button></div>
    <button className="primary" disabled={!ready} onClick={()=>{const a=document.createElement('a');a.download=v.venue+'-광고시안.png';a.href=canvas.current!.toDataURL();a.click()}}>광고 PNG 저장</button>
    {apply&&<button disabled={!ready} onClick={()=>apply(canvas.current!.toDataURL('image/jpeg',.93),!!custom)}>{floor.front&&(custom||street(floor))?'외부 3D와 기획서에 적용':'기획서에 광고 추가'}</button>}
    <small>각 사진의 광고 위치는 기획 예시입니다. 외부 사용 전 이미지 사용 권한과 설치 조건을 확인하세요. 파일은 이 브라우저에서만 처리합니다.</small>
  </aside>
 </div></Layer>
}
