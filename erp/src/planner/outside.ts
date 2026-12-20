import * as T from 'three'
import {elevations,photographedSide,sideWall} from './elevations'
import {materialStudy} from './survey'
import {mat,box} from './fixtures'
import {asset,facade} from './places'
import {fronts} from './frontage'
import {projectPoint,street} from './grounds'
import {edges,type Floor} from './geometry'

export const images=new Map<string,HTMLImageElement>()
const loading=new Map<string,Promise<boolean>>()
const url=(f:Floor)=>f.backdrop||(street(f)?asset(facade(f)!.photo):'')
async function loadElevation(src:string){
 if(!src||images.has(src))return true
 if(loading.has(src))return loading.get(src)!
 const image=new Image()
 image.crossOrigin='anonymous';image.referrerPolicy='no-referrer'
 const job=new Promise<boolean>(resolve=>{
   const timer=setTimeout(()=>{image.onload=image.onerror=null;resolve(false)},14000)
   image.onload=()=>{
     clearTimeout(timer)
     images.set(src,image)
     if(images.size>12)images.delete(images.keys().next().value!)
     resolve(true)
   }
   image.onerror=()=>{clearTimeout(timer);resolve(false)}
   image.src=src
 }).finally(()=>loading.delete(src))
 loading.set(src,job)
 return job
}
export async function loadFront(f:Floor){
 const [ok]=await Promise.all([url(f),...elevations(f)].map(loadElevation))
 return ok
}
export function frontReady(f:Floor){return [url(f),...elevations(f)].every(key=>!key||images.has(key))}

function frontWall(g:T.Group,f:Floor,w:number,h:number,x:number,z:number){
 const image=images.get(url(f))
 if(!image)return false
 const [, , , ,corners,code]=fronts[f.post]
 const quad=f.customPhoto?[0,0,100,0,100,100,0,100]:corners
 const field=f.customPhoto?'':atob(code)
 const strength=f.front!.relief/1000
 const geom=new T.PlaneGeometry(w,h,47,35)
 const {position,uv}=geom.attributes
 for(let j=0;j<position.count;j++){
   const u=(j%48)/47,v=Math.floor(j/48)/35
   const [s,t]=projectPoint(quad,u,v)
   uv.setXY(j,s,1-t)
   const b=field.charCodeAt(j>>1)
   const depth=(j%2?b&15:b>>4)/15
   const edge=Math.min(1,u*20,(1-u)*20,v*19,(1-v)*19)
   position.setZ(j,field?strength*depth*edge:0)
 }
 geom.computeVertexNormals()
 const tex=new T.Texture(image);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;tex.needsUpdate=true
 const skin=mat('#ffffff',.79,0);skin.map=tex;skin.emissiveMap=tex;skin.emissive.set('#ffffff');skin.emissiveIntensity=.12
 const mesh=new T.Mesh(geom,skin)
 mesh.name='전면 사진 · 원근 보정';mesh.position.set(x,h/2,z-.012)
 mesh.receiveShadow=true;g.add(mesh)
 return true
}
function planter(g:T.Group,x:number,z:number){
 const pot=mat('#a49f92'),soil=mat('#615844'),leaf=[mat('#486b50'),mat('#73854f'),mat('#8b9e63')]
 box(g,pot,.68,.48,1.15,x,.24,z,.032)
 box(g,soil,.605,.03,1.07,x,.48,z)
 for(let i=0;i<18;i++){
  const part=new T.Mesh(new T.IcosahedronGeometry(.19+(i%4)*.02,1),leaf[i%3])
  part.scale.set(.83,1.21+(i%5)*.17,.9)
  part.position.set(x+.155*Math.sin(i*2.4),.65+Math.sin(i*3.41)*.09,z+((i*7)%18-8.5)*.053)
  part.castShadow=part.receiveShadow=true;g.add(part)
 }
}
export function external(f:Floor,hidden=false,wood=false,warm=false){
 const g=new T.Group()
 const poly=f.outline.map(([x,z])=>[x/1000,z/1000] as [number,number])
 const xs=poly.map(p=>p[0]),zs=poly.map(p=>p[1])
 const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...zs),b=Math.max(...zs)
 const x=(l+r)/2,z=(t+b)/2,w=r-l,d=b-t
 const shape=(poly:T.Vector2[],h:number,y:number,color:string)=>{
   const slab=new T.Mesh(new T.ExtrudeGeometry(new T.Shape(poly),{depth:h,bevelEnabled:false}),mat(color,.85))
   slab.position.y=y;slab.rotation.x=-Math.PI/2;slab.castShadow=slab.receiveShadow=true;g.add(slab)
 }
 const study=materialStudy(f)
 const iron=mat('#4b5353',.53,.41),stone=mat('#cecac1',.81),grout=mat(wood?'#876949':'#a7a8a0',.72)
 shape(poly.map(([a,c])=>new T.Vector2(a,-c)),.18,-.18,wood?'#bc9266':f.openAir==='garden'?'#a3b480':study.ground||'#dad7ce')
 if(f.front){
   const h=f.front.height/1000,D=f.front.returnDepth/1000
   const side=mat(warm?'#c2a48c':study.wall||'#b3afa5',.78)
   const shell=new T.Group();shell.name='건물';g.add(shell)
   const front=t-f.front.relief/1000
   if(!hidden){
     box(shell,side,w,h,D,x,h/2,front-.023-D/2)
     box(shell,iron,w+.12,.115,D+.16,x,h+.057,front-D/2)
     box(shell,stone,w-.2,.045,D-.2,x,h+.125,front-D/2)
     for(const edge of [l,r]){
       if(photographedSide(f)===(edge===l?-1:1)){
         sideWall(shell,f,images,edge,h,front-.02-D/2,D)
         continue
       }
       const n=Math.ceil(D/1.15)
       for(let j=0;j<=n;j++)box(shell,iron,.028,h,.028,edge,h/2,front-.035-j*D/n)
       for(let y=3.1;y<h-.22;y+=3.1)box(shell,iron,.035,.065,D,edge,y,front-.02-D/2)
     }
     const mapped=frontWall(shell,f,w,h,x,front)
     if(mapped&&f.post===176896915&&!f.customPhoto){
       // The wrap stops above the visible storefront. Leave the walkway clear.
       const seam=h*.295
       const cap=mat('#454b49',.42,.54)
       box(shell,cap,w+.05,.073,.41,x,seam,front+.122)
       for(const side of [-1,1]){
         box(shell,cap,.055,h-seam,.20,x+side*(w/2-.021),(h+seam)/2,front+.054)
         box(shell,iron,.07,seam,.18,x+side*w*.22,seam/2,front+.105)
       }
       const glow=mat('#fff6dd');glow.emissive.set('#ffeec6');glow.emissiveIntensity=1.2
       for(let i=0;i<8;i++){
         const px=l+(i+.5)*w/8
         box(shell,iron,.048,.055,.54,px,h+.23,front+.16)
         box(shell,iron,.045,.33,.065,px,h+.1,front-.04)
         box(shell,iron,.31,.12,.13,px,h+.18,front+.42).rotation.x=.4
         box(shell,glow,.24,.025,.08,px,h+.123,front+.39).rotation.x=.4
       }
     }
     if(!mapped){
       const glass=mat('#627d86',.16,.36)
       box(shell,glass,w-.45,2.45,.064,x,1.225,front)
       const n=Math.ceil(w/1.3)
       for(let j=0;j<=n;j++)box(shell,iron,.05,2.45,.14,l+.22+j*(w-.44)/n,1.225,front)
       box(shell,iron,w,.09,.4,x,2.48,front+.13)
     }
   }
   box(g,stone,w,.04,.5,x,-.02,t-.25)
   for(let i=l+.92;i<r;i+=.92)box(g,grout,.012,.002,d,i,0,z)
   for(let i=t+.62;i<b;i+=wood?.19:.62)box(g,grout,w,.002,.012,x,0,i)
   const road=mat('#858781',.95)
   box(g,stone,w+.16,.19,.19,x,-.09,b+.095)
   box(g,road,w+.16,.07,1.37,x,-.155,b+.875)
   for(let j=l+.65;j<r-.24;j+=1.8)box(g,mat('#ebe9d3'),.85,.005,.065,j,-.118,b+1.14)
   for(const u of [l-.41,r+.41]){box(g,stone,.82,.18,d+.18,u,-.09,z+.09);planter(g,u,t+d*.32)}
   const px=f.entry[0]/1000
   const guide=mat('#f9f4df')
   for(const sign of [-1,1]){
     for(let v=t+.25;v<b-.16;v+=.445)box(g,guide,.036,.004,.235,px+sign*.7,.003,v)
     box(g,guide,.045,.006,.37,px+sign*.12,.005,b-.52).rotation.y=sign*.72
   }
 }else{
   for(const [[a,c],[u,v]] of edges(poly)){
     const len=Math.hypot(u-a,v-c),n=Math.ceil(len/1.4)
     const rot=-Math.atan2(v-c,u-a)
     box(g,stone,len,.18,.108,(a+u)/2,.09,(v+c)/2).rotation.y=rot
     if(f.openAir==='garden'||hidden)continue
     for(let j=0;j<n;j++)box(g,iron,.038,1.1,.038,a+(u-a)*j/n,.55,c+(v-c)*j/n)
     for(const y of [.52,1.1])box(g,iron,len,.045,.045,(a+u)/2,y,(v+c)/2).rotation.y=rot
   }
   if(f.openAir==='garden')box(g,stone,.8,.18,d,l-.4,-.09,z)
   if(f.openAir==='garden')for(const pos of [t+d*.27,t+d*.7])planter(g,l-.4,pos)
   for(const p of f.blocks)if(p.type!=='access')shape(p.poly.map(([a,c])=>new T.Vector2(a/1000,-c/1000)),hidden?.3:2.45,0,'#bbb5a7')
 }
 return g
}
