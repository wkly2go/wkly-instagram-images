import {inside,radians,type Floor,type Item,type Pt} from './geometry.ts'

// Find a standing view inside the surveyed footprint, not at the bounding-box centre.
// Score visible items, frontal coverage and frame margins. Coordinates here are mm.
export function visitorLens(f:Floor,items:Item[],focusId='',aspect=16/9){
 const outline=f.outline
 const xs=outline.map(p=>p[0]),zs=outline.map(p=>p[1])
 const blocked=(p:Pt)=>!inside(outline,p)||f.blocks.some(b=>b.type!=='access'&&inside(b.poly,p))
 // Account for the whole subject, not just its centre line. Narrow columns can hide
 // half of a cabinet despite a clear line to the centre.
 const blockers=f.blocks.filter(b=>b.type!=='access').map(b=>{
   const xs=b.poly.map(p=>p[0]),zs=b.poly.map(p=>p[1])
   const x=(Math.max(...xs)+Math.min(...xs))/2,z=(Math.max(...zs)+Math.min(...zs))/2
   return {x,z,r:Math.hypot(Math.max(...xs)-x,Math.max(...zs)-z)}
 })
 const inPiece=([x,z]:Pt,i:Item,pad=0)=>{
   const a=radians(i.angle),c=Math.cos(a),s=Math.sin(a)
   return Math.abs((x-i.x)*c+(z-i.y)*s)<i.w/2+pad&&Math.abs((z-i.y)*c-(x-i.x)*s)<i.d/2+pad
 }
 const aim=items.find(i=>i.id===focusId)||items.find(i=>i.k==='desk')||items[0]
 const height=Math.min(1550,f.ceiling-400)
 const targets=items.length?[aim,...items.filter(i=>i!==aim).slice(0,7)]:[]
 const centre:Pt=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...zs)+Math.max(...zs))/2]
 let best=-Infinity,eye:Pt=f.entry,look:Pt=centre
 const tan=Math.tan(Math.PI*28/180)
 for(let x=Math.min(...xs)+350;x<Math.max(...xs);x+=460)
 for(let z=Math.min(...zs)+350;z<Math.max(...zs);z+=460){
   const p:Pt=[x,z]
   if(blocked(p)||items.some(i=>inPiece(p,i,280)))continue
   if([[220,0],[-220,0],[0,220],[0,-220]].some(([a,b])=>blocked([x+a,z+b])))continue
   if(!aim){eye=p;break}
   const target:Pt=[aim.x,aim.y]
   const dist=Math.hypot(target[0]-x,target[1]-z)
   if(dist<950)continue
   const dx=(target[0]-x)/dist,dz=(target[1]-z)/dist
   let score=0
   for(const i of targets){
     const u=i.x-x,v=i.y-z,depth=u*dx+v*dz
     const size=Math.max(i.w,i.h,i.d)
     if(depth<450||Math.abs(u*dz-v*dx)>depth*tan*aspect+size*.1)continue
     let visible=!blockers.some(b=>{
       const t=((b.x-x)*u+(b.z-z)*v)/(u*u+v*v)
       const pad=(i===aim?230:65)+Math.hypot(i.w,i.d)*.38*Math.max(0,t)
       return t>=0&&t<.96&&Math.hypot((b.x-x)-u*t,(b.z-z)-v*t)<b.r+pad
     })
     if(!visible)continue
     for(let t=.018;t<.98;t+=.018){
       const point:Pt=[x+u*t,z+v*t]
       if(blocked(point)||items.some(other=>other!==i&&other.h>height*(1-t)+i.h*.58*t&&inPiece(point,other))){
         visible=false;break
       }
     }
     if(!visible)continue
     if(i===aim&&items.some(o=>o!==i&&Math.hypot(o.x-x,o.y-z)<Math.hypot(o.w,o.d)/2+700))score-=2
     const front=(dx*Math.sin(radians(i.angle))-dz*Math.cos(radians(i.angle)))
     const margin=(Math.abs(u*dz-v*dx)+i.w*.48)/(depth*tan*aspect)
     score+=(i===aim?12:margin<1?2.5:.65)+front*(i===aim?2:.6)
   }
   const ideal=Math.max(2700,aim.h*1.55,aim.w*1.26)+aim.d*.48
   score-=Math.abs(Math.log(dist/ideal))*5+Math.max(0,ideal*.8-dist)/300
   for(const b of blockers)if(Math.hypot(b.x-x,b.z-z)<b.r+1150)score-=2.2
   if(score>best){best=score;eye=p;look=target}
 }
 return {eye:[eye[0]/1000,height/1000,eye[1]/1000] as const,
   look:[look[0]/1000,aim?Math.min(1.4,Math.max(.7,aim.h/1800)):1.1,look[1]/1000] as const}
}
