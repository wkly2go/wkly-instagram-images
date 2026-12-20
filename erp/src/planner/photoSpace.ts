import * as T from 'three'
import {rig,receiver} from './radiance'
import {contact} from './contact'
import {build,clear} from './fixtures'
import {radians,type Floor,type Item} from './geometry'
import {cols,rows,unpack,lens,frameLayout} from './survey'
import {surveys} from './viewIndex'
import {asset} from './places'

export type Pose={x:number;y:number;u:number;v:number;yaw:number;size:number;ev:number;show:boolean;wire:boolean;occlude:boolean}
export const rest=(f:Floor,i:number):Pose=>{
 const p=lens(f,i,1.33)
 return {x:0,y:0,u:.5,v:p.base,yaw:p.yaw,size:f.id==='v24-fpm1'?1.20:1,ev:.83,show:true,wire:false,occlude:false}
}

const bundles=import.meta.glob<{default:Record<string,string>}>('./angles*.ts')
export async function source(f:Floor,i:number){
 const {files,batch}=surveys[f.id],file=files[i]
 const image=new Image()
 image.crossOrigin='anonymous';image.referrerPolicy='no-referrer'
 image.src=asset(file)
 const [pack]=await Promise.all([bundles['./angles'+batch+'.ts'](),image.decode()])
 const bytes=Uint8Array.from(atob(pack.default[file]),x=>x.charCodeAt(0))
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))
 return {image,field:unpack(new Uint8Array(await new Response(stream).arrayBuffer()))}
}

export function install(canvas:HTMLCanvasElement,f:Floor,i:number,items:Item[],data:Awaited<ReturnType<typeof source>>){
 const {image,field}=data
 const aspect=image.width/image.height,L=lens(f,i,aspect)
 const scale=Math.min(2,Math.min(innerWidth<700?1400:2560,Math.max(1440,image.width,image.height))/Math.max(image.width,image.height))
 const w=Math.round(image.width*scale),h=Math.round(image.height*scale)
 const r=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
 r.setSize(w,h,false);r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap
 r.toneMapping=T.ACESFilmicToneMapping;r.autoClear=false
 const camera=new T.PerspectiveCamera(360*Math.atan(L.tan)/Math.PI,aspect,.02,180)
 const base=new T.Scene(),objects=new T.Scene()
 const photo=new T.Texture(image)
 photo.colorSpace=T.SRGBColorSpace;photo.needsUpdate=true;photo.anisotropy=Math.min(8,r.capabilities.getMaxAnisotropy())
 const geo=new T.PlaneGeometry(1,1,cols-1,rows-1)
 const pos=geo.getAttribute('position')
 for(let j=0;j<pos.count;j++){
   const u=j%cols/(cols-1),v=Math.floor(j/cols)/(rows-1)
   pos.setXYZ(j,...L.vertex(u,v,field[j]))
 }
 geo.computeBoundingSphere()
 const skin=new T.MeshBasicMaterial({map:photo,toneMapped:false,side:T.DoubleSide})
 const surface=new T.Mesh(geo,skin)
 const grid=new T.Mesh(geo,new T.MeshBasicMaterial({wireframe:true,transparent:true,opacity:.42,color:0x83ffbf,depthWrite:false,toneMapped:false}))
 base.add(surface,grid)
 const {env,sun,direction,gain,fill,shadow}=rig(f,image)
 objects.environment=env;objects.environmentIntensity=.81*gain
 const set=new T.Group(),layout=frameLayout(items)
 const {plane:ground}=receiver(shadow,f.openAir?.23:.84)
 for(const item of items){
   const piece=build(item,items.length<=8)
   piece.position.set(item.x/1000-layout.x,0,item.y/1000-layout.z)
   piece.rotation.y=-radians(item.angle);set.add(piece)
   const shade=contact(piece,item,items.length<=8)
   shade.rotation.order='YXZ';shade.rotation.y=piece.rotation.y
   shade.position.x=piece.position.x;shade.position.z=piece.position.z;set.add(shade)
 }
 objects.add(set,ground,sun,sun.target,fill)
 sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);sun.shadow.normalBias=.0025;sun.shadow.bias=-.00009
 function draw(p:Pose){
   // Translate parallel to the sensor, re-center on the middle distance.
   // Crop only the overscan needed by this particular translation.
   const tx=p.x*L.near*L.tan*aspect*.14,ty=p.y*L.near*L.tan*.12
   const convergence=2/(1/L.near+1/L.far)
   const crop=1/(1+.087*Math.max(Math.abs(p.x),Math.abs(p.y)))
   camera.position.set(tx,ty,0)
   camera.setViewOffset(w,h,w*((1-crop)/2-tx/(2*L.tan*aspect*convergence)),h*(1-L.horizon-crop/2+ty/(2*L.tan*convergence)),w*crop,h*crop)
   grid.visible=p.wire;skin.color.set(p.wire?'#747f7e':'#ffffff')
   r.clear();r.render(base,camera)
   if(!p.show||!items.length)return
   // Camera-space fit of a rigid plan group. No mutations to saved plan positions.
   const d=L.height/((p.v-L.horizon)*2*L.tan)
   const fit=Math.min(1,d*L.tan*Math.min(.84,aspect*.78)/Math.max(.1,layout.radius))*p.size
   set.scale.setScalar(fit);set.rotation.y=radians(p.yaw)
   set.position.set((p.u-.5)*2*d*L.tan*aspect,-L.height,-d)
   ground.position.copy(set.position)
   const size=Math.max(.7,(layout.radius+Math.max(...items.map(i=>i.h))*.00085)*fit)
   sun.target.position.copy(set.position)
   sun.position.copy(set.position).addScaledVector(direction,3*size)
   Object.assign(sun.shadow.camera,{left:-size,right:size,top:size,bottom:-size,near:.05,far:size*9})
   sun.shadow.camera.updateProjectionMatrix()
   if(!p.occlude)r.clearDepth()
   r.toneMappingExposure=p.ev;r.render(objects,camera)
 }
 return {draw,dispose(){clear(base);clear(objects);sun.shadow.dispose();env.dispose();photo.dispose();r.dispose();r.forceContextLoss()}}
}
