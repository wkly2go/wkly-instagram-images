import * as T from 'three'
import {box,mat,type Surface} from './fixtures'
import {edges,type Floor,type Pt} from './geometry'
import {materialStudy} from './survey'

// Clip each ceiling span to the plan, including recessed and concave edges.
// These architectural details are visual estimates, not clearance constraints.
export function rafters(g:T.Group,f:Floor,outline:Pt[],h:number,shine:Surface){
 const {style}=materialStudy(f)
 if(!['한옥','목구조','노출 철골','산업형'].includes(style))return
 const wood=style==='한옥'||style==='목구조',arcade=style==='노출 철골'
 const beam=mat(/^a[12]$/.test(f.id)?'#563e2a':wood?'#955831':arcade?'#cccac5':'#6e7071',wood?.66:.48,wood?.01:.21)
 const dark=mat(wood?'#633a22':'#363a3c',.56,.31)
 const xs=outline.map(v=>v[0]),left=Math.min(...xs),span=Math.max(...xs)-left
 const count=Math.min(18,Math.max(2,Math.ceil(span/(wood?1.23:3.62))))
 const frame=arcade?[.315,.668]:Array.from({length:count},(_,i)=>(i+.5)/count)
 for(const u of frame){
  const x=left+span*u
  const z=edges(outline).flatMap(([[a,b],[c,d]])=>(a<=x&&c>x||a>x&&c<=x)?[b+(d-b)*(x-a)/(c-a)]:[]).sort((a,b)=>a-b)
  for(let j=0;j+1<z.length;j+=2){
   const len=z[j+1]-z[j],mid=(z[j]+z[j+1])/2
   if(len<.55)continue
   if(wood){
     box(g,beam,.145,.166,len,x,h-.083,mid,.008)
     for(const sign of [-1,1])box(g,dark,.183,.08,.32,x,h-.205,mid+sign*(len/2-.18))
   }else{
     box(g,beam,.048,.225,len,x,h-.12,mid)
     for(const y of [.02,.23])box(g,beam,.19,.024,len,x,h-y,mid)
     if(arcade)for(const sign of [-1,1]){
       box(g,dark,.049,.022,len-.1,x+sign*.33,h-.023,mid)
       box(g,shine,.029,.012,len-.1,x+sign*.33,h-.039,mid)
     }
   }
  }
 }
 if(arcade){
   const zs=outline.map(v=>v[1]),z=Math.min(...zs)+(Math.max(...zs)-Math.min(...zs))*.46
   for(const u of [.16,.49,.84]){
     const x=left+span*u
     const duct=new T.Mesh(new T.CylinderGeometry(.356,.356,.171,40),dark)
     duct.position.set(x,h-.09,z);g.add(duct)
     const trim=new T.Mesh(new T.CylinderGeometry(.388,.369,.062,40),beam)
     trim.position.set(x,h-.189,z);g.add(trim)
     for(const r of [.31,.27,.23,.19,.15,.11,.07]){
       const ring=new T.Mesh(new T.TorusGeometry(r,.011,5,40),dark)
       ring.rotation.x=Math.PI/2;ring.position.set(x,h-.224,z);g.add(ring)
     }
   }
 }
}
