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
    // Each material only references its own vertices. Skip zero-area seam
    // triangles on surfaces of revolution before exporting the mesh.
    const positions:number[]=[],uv:number[]=[],ids=new Map<number,number>(),index:number[]=[]
    const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
    for(let i=start;i<end;i+=3){
      a.fromArray(out.positions,out.faces[i]*3)
      b.fromArray(out.positions,out.faces[i+1]*3).sub(a)
      c.fromArray(out.positions,out.faces[i+2]*3).sub(a)
      if(b.cross(c).lengthSq()<=1e-27)continue
      for(let j=i;j<i+3;j++){
        const k=out.faces[j]
        if(!ids.has(k)){
          ids.set(k,ids.size)
          positions.push(out.positions[3*k],out.positions[3*k+1],out.positions[3*k+2])
          uv.push(out.uv[2*k],out.uv[2*k+1])
        }
        index.push(ids.get(k)!)
      }
    }
    if(!index.length)return
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(index)
    g.computeVertexNormals();k.put(g,mat)
 }
 add(0,out.count,front);add(out.count,out.count*2,finish);add(out.count*2,out.faces.length,finish)
 k.body.userData.size=[w,h,d]
 return k
}
