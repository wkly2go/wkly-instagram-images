import * as T from 'three'
import type {Item} from './geometry.ts'

// Orthographic lower envelope of the actual triangles, in model metres.
// The underside of a wheel blocks more light near its point of contact.
// Neither an open frame nor a gap between the legs should cast a solid blob.
export function clearance(root:T.Group,w:number,d:number,n:number,limit:number){
 const map=new Float32Array(n*n).fill(limit)
 root.updateWorldMatrix(true,true)
 const inv=new T.Matrix4().makeScale(root.scale.x,root.scale.y,root.scale.z).multiply(root.matrixWorld.clone().invert())
 const transform=new T.Matrix4(),v=new T.Vector3()
 root.traverse(m=>{
   if(!(m instanceof T.Mesh)||m.material.transparent||!m.castShadow||m.name==='사례 인쇄면')return
   const pos=m.geometry.getAttribute('position'),idx=m.geometry.index
   transform.multiplyMatrices(inv,m.matrixWorld)
   if(!m.geometry.boundingBox)m.geometry.computeBoundingBox()
   if(m.geometry.boundingBox!.clone().applyMatrix4(transform).min.y>limit)return
   const data=new Float32Array(3*pos.count)
   for(let j=0;j<pos.count;j++){
     v.fromBufferAttribute(pos,j).applyMatrix4(transform)
     data[j*3]=(v.x/w+.5)*n-.5;data[j*3+1]=(v.z/d+.5)*n-.5;data[j*3+2]=v.y
   }
   for(let j=0;j<(idx?.count||pos.count);j+=3){
     const a=(idx?idx.getX(j):j)*3,b=(idx?idx.getX(j+1):j+1)*3,c=(idx?idx.getX(j+2):j+2)*3
     const x=data[a],y=data[a+1],u=data[b]-x,t=data[b+1]-y,l=data[c]-x,r=data[c+1]-y
     const det=u*r-l*t
     if(Math.abs(det)<1e-7)continue
     const left=Math.max(0,Math.ceil(x+Math.min(0,u,l))),right=Math.min(n-1,Math.floor(x+Math.max(0,u,l)))
     const top=Math.max(0,Math.ceil(y+Math.min(0,t,r))),bottom=Math.min(n-1,Math.floor(y+Math.max(0,t,r)))
     for(let py=top;py<=bottom;py++)for(let px=left;px<=right;px++){
       const s=((px-x)*r-(py-y)*l)/det,h=(u*(py-y)-t*(px-x))/det
       if(s<-.0001||h<-.0001||s+h>1.0001)continue
       const dy=data[a+2]*(1-s-h)+s*data[b+2]+h*data[c+2]
       map[py*n+px]=Math.min(map[py*n+px],Math.max(0,dy))
     }
   }
 })
 return map
}
function blur(src:Float32Array,n:number,rx:number,ry:number){
 let data=src,copy=new Float32Array(n*n)
 for(let pass=0;pass<6;pass++){
   const step=pass%2?n:1,r=Math.max(1,Math.round(pass%2?ry:rx))
   for(let j=0;j<n;j++){
     const origin=step===1?j*n:j
     let total=0
     for(let k=-r;k<n;k++){
       if(k+r<n)total+=data[origin+(k+r)*step]
       if(k-r>0)total-=data[origin+(k-r-1)*step]
       if(k>=0)copy[origin+k*step]=total/(2*r+1)
     }
   }
   const tmp=data;data=copy;copy=tmp
 }
 return data
}
export function contact(piece:T.Group,i:Item,full=true){
 const n=full?192:96
 const size=Math.min(2,Math.max(.18,Math.max(i.w,i.d)*.001))
 const w=i.w*.001+size*.92,d=i.d*.001+size*.92
 const height=clearance(piece,w,d,n,size*.64)
 const sum=new Float32Array(n*n)
 for(const [radius,falloff,power] of [[.012,.035,.52],[.049,.14,.36],[.139,.32,.29]]){
   const src=height.map(y=>Math.max(0,Math.exp(-y/(size*falloff))-Math.exp(-.64/falloff)))
   const level=blur(src,n,n*radius*size/w,n*radius*size/d)
   for(let j=0;j<sum.length;j++)sum[j]+=level[j]*power
 }
 const bytes=new Uint8Array(n*n*4)
 for(let j=0;j<sum.length;j++){
   const pixel=((n-1-Math.floor(j/n))*n+j%n)*4
   bytes[pixel]=bytes[pixel+1]=bytes[pixel+2]=255
   bytes[pixel+3]=Math.min(211,Math.round(sum[j]*240))
 }
 const tex=new T.DataTexture(bytes,n,n)
 tex.magFilter=tex.minFilter=T.LinearFilter;tex.needsUpdate=true
 const m=new T.MeshBasicMaterial({map:tex,color:'#151319',transparent:true,toneMapped:false,depthWrite:false})
 const shadow=new T.Mesh(new T.PlaneGeometry(w,d),m)
 shadow.rotation.x=-Math.PI/2;shadow.position.y=.0018;shadow.renderOrder=-3
 shadow.name='바닥 접촉 그림자';shadow.raycast=()=>{}
 return shadow
}
