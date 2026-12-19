import * as T from 'three'
import {Kit} from '../lib/designPlan3dParts'
import {materialOf} from './catalog'
import {solid,tintPixels,TW,TH} from './scan'
import type {PlanItem} from '../lib/designPlan'
export function sculpt(it:PlanItem,w:number,d:number,h:number){
 const k=new Kit(),s=it.fixture!.scan!,m=materialOf(it),out=solid(s,w,d,h)
 const finish=k.mat(m.color,{rough:m.rough,metal:m.metal,name:m.name})
 let front=finish
 if(s.print){
   const c=document.createElement('canvas');c.width=TW;c.height=TH
   c.getContext('2d')!.putImageData(new ImageData(tintPixels(s.print),TW,TH),0,0)
   const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace
   front=k.mat('#ffffff',{map:tex,rough:.55,name:'사진 전면'})
   front.addEventListener('dispose',()=>tex.dispose())
 }
 const add=(start:number,end:number,mat:T.Material)=>{
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(out.positions,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(out.uv,2));g.setIndex(out.faces.slice(start,end))
    g.computeVertexNormals();k.put(g,mat)
 }
 add(0,out.count,front);add(out.count,out.count*2,finish);add(out.count*2,out.faces.length,finish)
 k.body.userData.size=[w,h,d]
 return k
}
