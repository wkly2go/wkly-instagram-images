import {useRef,type PointerEvent} from 'react'
import {check,materials,numbers,type Floor,type Item,type Pt} from './geometry'
import {asset} from './places'
export const original=(f:Floor)=>asset(f.file||f.image+'.jpg')
const points=(p:Pt[])=>p.map(v=>v.join(',')).join(' ')
const zone=(f:Floor)=>f.outline.map(p=>p.join(',')).join(' ')
export function Plan({floor:f,items,active,choose,move,done,underlay,onError,place}:{
 floor:Floor;items:Item[];active:string;choose:(id:string)=>void;move:(id:string,x:number,y:number)=>void;done:()=>void;underlay:boolean;onError:()=>void;place?:(x:number,y:number)=>void
}){
 const ref=useRef<SVGSVGElement>(null)
 const drag=useRef<{id:string;dx:number;dy:number}|null>(null)
 const get=(e:PointerEvent)=>new DOMPoint(e.clientX,e.clientY).matrixTransform(ref.current!.getScreenCTM()!.inverse())
 const a=f.width*f.scale,b=f.height*f.scale,unit=f.scale*f.width/1024
 const start=(e:PointerEvent<SVGGElement>,i:Item)=>{
   if(place)return
   e.stopPropagation();choose(i.id)
   const p=get(e);drag.current={id:i.id,dx:p.x-i.x,dy:p.y-i.y};ref.current!.setPointerCapture(e.pointerId)
 }
 const end=()=>{if(drag.current){drag.current=null;done()}}
 return <svg ref={ref} className={'plan'+(place?' placing':'')} role="application" aria-label="2D 배치도" viewBox={'0 0 '+a+' '+b}
 onPointerDown={e=>{const p=get(e);if(place)place(p.x,p.y);else choose('')}}
 onPointerMove={e=>{const d=drag.current;if(!d)return;const p=get(e);move(d.id,p.x-d.dx,p.y-d.dy)}} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
 <defs><pattern id="metre" width={1000} height={1000} patternUnits="userSpaceOnUse"><path d="M0 1000V0H1000" stroke="#d7ded7" fill="none" strokeWidth="21"/></pattern>
 <pattern id="restricted" width="155" height="155" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><path d="M0 0V155" stroke="#cf9664" strokeWidth="48"/></pattern></defs>
 {underlay&&f.image?<image key={f.image} aria-label={f.venue+' '+f.name+' 원본 평면도'} href={original(f)} width={a} height={b} preserveAspectRatio="none" onError={onError}/>:<>
 <polygon points={zone(f)} strokeLinejoin="round" fill="white" stroke="#334741" strokeWidth={130}/>
 <polygon points={zone(f)} fill="url(#metre)"/>
 <text x={a/2} y={f.front?550:b*.061} textAnchor="middle" fill="#41564e" fontSize={f.front?Math.min(310,22*unit):22*unit}>{f.front?'건물 정면':f.name}　·　{f.approximate?'추정 폭 '+numbers(f.ref):f.image?'기준선 '+numbers(f.ref):numbers(f.ref)+' × '+numbers(f.outline[2][1]-f.outline[0][1])} mm</text>
 <g transform={'translate('+a*.07+' '+b*.925+')'}><path d="M0 -70V0H1000V-70" stroke="#284c45" strokeWidth="30" fill="none"/><text x="500" y="-140" fontSize={18*unit} textAnchor="middle">1 m</text></g></>}
 {underlay&&f.approximate&&<polygon points={zone(f)} fill="#33be8521" stroke="#087557" strokeWidth={unit*3} strokeDasharray={unit*8+' '+unit*4}/>}
 {f.front&&<g>
   <rect x={800} width={f.front.width} y={f.entry[1]-400} height={400} fill="#435c57" rx={50}/>
   <rect x={f.entry[0]-700} y={f.entry[1]-400} width={1400} height={400} fill="#cce5db"/>
   <text x={a/2} y={b-370} textAnchor="middle" fill="#40564f" fontSize={22*unit}>도로 방향　·　앞 공간 깊이 {numbers(f.front.depth)} mm</text>
 </g>}
 {f.blocks.map((x,j)=>{
   const mid=(k:number)=>x.poly.reduce((s,v)=>s+v[k],0)/x.poly.length
   return <g key={j}><polygon points={points(x.poly)} fill={x.type==='column'?'#4d6057':'url(#restricted)'} fillOpacity={underlay?.22:.5} stroke="#c68d5c" strokeWidth={18}/>
   {!underlay&&x.type!=='column'&&<text x={mid(0)} y={mid(1)+88} fill="#7e4721" fontWeight="650" textAnchor="middle" fontSize={220}>{x.type==='access'?'출입':x.label}</text>}</g>
 })}
 {items.map((i,j)=>{
   const round=i.k==='island'||i.k==='rail',focus=i.id===active,err=check(f,i,items),color=err?'#d43321':focus?'#006d58':'#304942'
   return <g key={i.id} data-desk={i.id} transform={'translate('+i.x+' '+i.y+')'} style={{cursor:place?'crosshair':'grab'}} onPointerDown={e=>start(e,i)}>
    <g transform={'rotate('+i.angle+')'}>
     <rect x={-i.w/2} y={-i.d/2} width={i.w} height={i.d} rx={round?i.w/2:48} ry={round?i.d/2:48} fill={materials[i.mat].color} stroke={color} strokeWidth={focus?60:26}/>
     {focus&&<rect x={-i.w/2-90} y={-i.d/2-90} width={i.w+180} height={i.d+180} stroke={color} strokeWidth={27} strokeDasharray="77 52" fill="none"/>}
     {!round&&<path d={'M'+(-i.w*.4)+' '+(i.d*.29)+' h'+(i.w*.8)} stroke="#31473e" strokeOpacity=".6" strokeWidth="32"/>}
    </g>
    <circle r={unit*15.5} fill={color} stroke="white" strokeWidth={unit*1.6}/><text y={unit*6.8} textAnchor="middle" fontSize={unit*19} fill="white" fontWeight="700">{j+1}</text>
   </g>
 })}
 </svg>
}
