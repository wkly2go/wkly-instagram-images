import * as T from 'three'
import {byKind,frame,strength} from './archive'
import {surface,rounded,type SurfaceData} from './surfaces'
import {materials,type Item,type Crop} from './geometry'

function sample(field:Uint8Array|Float32Array,n:number,u:number,v:number){
 const x=Math.max(0,Math.min(n-1.001,u*n-.5)),y=Math.max(0,Math.min(n-1.001,v*n-.5))
 const a=Math.floor(x),b=Math.floor(y),t=b*n+a,fx=x-a,fy=y-b
 return (field[t]*(1-fx)+field[t+1]*fx)*(1-fy)+(field[t+n]*(1-fx)+field[t+n+1]*fx)*fy
}

// Clip the depth field against the saliency contour. Shared intersections
// keep the irregular silhouette, internal openings and perimeter seams aligned.
export function relief(data:SurfaceData,box:Crop,cut:boolean,amount:number,detailed:boolean,round=false){
 const [l,t,r,b]=box
 const side=detailed?128:56,N=side+1
 const front:number[]=[],uv:number[]=[],faces:number[]=[],values:number[]=[]
 const rim=new Map<number,number>(),cross=new Map<number,number>()
 const stride=N*N*5
 const alpha:number[]=[]
 function point(x:number,y:number){
   const u=(l+x*(r-l))/128,v=(t+y*(b-t))/128
   uv.push(u,1-v)
   alpha.push(cut?sample(data.mask,128,u,v)-.485:1)
   values.push(sample(data.depth,56,u,v))
   front.push(x-.5,1-y,0)
   return values.length-1
 }
 for(let y=0;y<N;y++)for(let x=0;x<N;x++)point(x/side,y/side)
 function intersect(a:number,b:number){
   const id=Math.min(a,b)*stride+Math.max(a,b)
   const prev=cross.get(id)
   if(prev!==undefined)return prev
   const k=alpha[a]/(alpha[a]-alpha[b])
   const p=point(.5+front[3*a]*(1-k)+front[3*b]*k,1-front[3*a+1]*(1-k)-front[3*b+1]*k)
   cross.set(id,p);return p
 }
 function edge(a:number,b:number){
   if(!rim.delete(b*stride+a))rim.set(a*stride+b,b)
 }
 function face(a:number,b:number,c:number){
   faces.push(a,b,c);edge(a,b);edge(b,c);edge(c,a)
 }
 function tri(a:number,b:number,c:number){
   const ia=alpha[a]>0,ib=alpha[b]>0,ic=alpha[c]>0
   if(ia&&ib&&ic)return face(a,b,c)
   if(!ia&&!ib&&!ic)return
   const shape:number[]=[]
   if(ia)shape.push(a)
   if(ia!==ib)shape.push(intersect(a,b))
   if(ib)shape.push(b)
   if(ib!==ic)shape.push(intersect(b,c))
   if(ic)shape.push(c)
   if(ic!==ia)shape.push(intersect(c,a))
   face(shape[0],shape[1],shape[2])
   if(shape.length===4)face(shape[0],shape[2],shape[3])
 }
 for(let y=0;y<side;y++)for(let x=0;x<side;x++){
   const a=y*N+x
   tri(a,a+N,a+1);tri(a+1,a+N,a+N+1)
 }
 if(!faces.length&&cut)return relief(data,box,false,amount,detailed)
 const used=new Set(faces)
 const sorted=Array.from(used,p=>values[p]).sort((a,b)=>a-b)
 const low=sorted[Math.floor(sorted.length*.02)],range=Math.max(5,sorted[Math.floor(sorted.length*.98)]-low)
 const positions:number[]=[],tex:number[]=[],wall:number[]=[],rear:number[]=[]
 const ids=new Map<number,number>(),back:number[]=[]
 // Relative inverse depth is local to the selected crop. Keep a minimum
 // thickness even for the farthest samples. The unseen back is a design assumption.
 for(const id of used){
   const h=Math.min(1,Math.max(0,(values[id]-low)/range))
   ids.set(id,positions.length/3)
   const x=front[id*3],y=front[id*3+1],u=uv[id*2],v=1-uv[id*2+1]
   const arc=round?(cut?sample(data.curve,128,u,v):Math.sqrt(Math.max(0,1-4*x*x))):1
   const bulge=.055+.445*arc
   const z=round?bulge*(1-.62*(1-h)*amount/100):.5-(1-h)*amount*.0086
   positions.push(x,y,z);back.push(-bulge)
   tex.push(uv[id*2],uv[id*2+1])
 }
 const count=positions.length/3
 for(let i=0;i<faces.length;i+=3){
   for(let j=i;j<i+3;j++)faces[j]=ids.get(faces[j])!
   rear.push(count+faces[i+2],count+faces[i+1],count+faces[i])
 }
 for(let i=0;i<count;i++){
   positions.push(positions[3*i],positions[3*i+1],back[i])
   tex.push(tex[2*i],tex[2*i+1])
 }
 // Duplicate side vertices for crisp edges at the front and back.
 for(const [key,val] of rim){
   const a=ids.get((key-val)/stride)!,b=ids.get(val)!,offset=positions.length/3
   for(const n of [a,a+count,b+count,b]){
     positions.push(positions[3*n],positions[3*n+1],positions[3*n+2])
     tex.push(tex[2*n],tex[2*n+1])
   }
   wall.push(offset,offset+1,offset+2,offset,offset+2,offset+3)
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
 geo.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
 geo.setIndex(faces.concat(rear,wall))
 geo.addGroup(0,faces.length,0)
 geo.addGroup(faces.length,rear.length+wall.length,1)
 geo.computeVertexNormals()
 return geo
}

export function capture(i:Item,detail:boolean){
 const g=new T.Group(),m=byKind.get(i.k)!,data=surface(i.k)
 const body=new T.MeshStandardMaterial({color:materials[i.mat].color,roughness:i.mat===4?.29:.56,metalness:i.mat===4?.64:.02,side:T.DoubleSide})
 let mesh:T.Mesh
 if(data){
   const geo=relief(data,i.crop||m.box||frame,!!m.box&&!i.crop,strength(i),detail,rounded(i))
   const skin=body.clone()
   if(data.image&&!i.plain){
     const texture=new T.Texture(data.image)
     texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;texture.needsUpdate=true
     skin.map=texture;skin.color.set('#ffffff');skin.metalness=0;skin.roughness=.78
     skin.emissiveMap=texture;skin.emissive.set('#ffffff');skin.emissiveIntensity=.15
   }
   // Use separate meshes for the path tracer, which combines geometry groups.
   const index=geo.index!,side=geo.groups[1].start
   const sides=geo.clone()
   geo.clearGroups();sides.clearGroups()
   geo.setIndex(new T.BufferAttribute(index.array.slice(0,side),1))
   sides.setIndex(new T.BufferAttribute(index.array.slice(side),1))
   const back=new T.Mesh(sides,body)
   back.castShadow=back.receiveShadow=true;g.add(back)
   mesh=new T.Mesh(geo,skin)
 }else{
   mesh=new T.Mesh(new T.BoxGeometry(1,1,1),body)
   mesh.position.y=.5
 }
 mesh.castShadow=mesh.receiveShadow=true;g.add(mesh)
 g.scale.set(i.w/1000,i.h/1000,i.d/1000);g.userData.id=i.id
 return g
}
