import {oakWall,ceilingDetail} from './visitorArchitecture'
import {microSurface} from './finishes'
import * as T from 'three'
import {materialStudy} from './survey'
import {rafters} from './rafters'
import {arcadeWall} from './elevations'
import {external,images} from './outside'
import {ShapedAreaLight} from 'three-gpu-pathtracer'
import {build,box,mat} from './fixtures'
import {edges,radians,inside,type Floor,type Item} from './geometry'

function surface(wood:boolean,terrazzo:boolean){
 const canvas=document.createElement('canvas'),n=canvas.width=canvas.height=768
 const c=canvas.getContext('2d')!,p=c.createImageData(n,n)
 let seed=216;const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 const grain=Array.from({length:n},()=>random())
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const j=(y*n+x)*4
   const ripple=Math.sin(x*.015+y*.02)+Math.cos(y*.022-x*.011)
   const v=terrazzo?(random()<.12?125+random()*85:222+random()*30):wood?217+grain[Math.floor(y+5+2*ripple)%n]*31+random()*6:228+4*ripple+random()*18
   const k=terrazzo?(x<19||y<19):wood?y%96<2||(x+Math.floor(y/96)*155)%768<2:x%384<1||y%384<1
   p.data[j]=p.data[j+1]=p.data[j+2]=k?v*.72:v;p.data[j+3]=255
 }
 c.putImageData(p,0,0)
 const tex=new T.CanvasTexture(canvas);tex.wrapS=tex.wrapT=T.RepeatWrapping
 tex.repeat.set(wood?.35:.53,wood?.55:.53)
 tex.colorSpace=T.SRGBColorSpace
 return tex
}
export function room(f:Floor,items:Item[],warm:boolean,wood:boolean,solo?:Item){
 const g=new T.Group()
 const h=solo?Math.max(3.6,solo.h*.001+1.25):f.ceiling/1000
 const outline=solo?[[-4,-4],[4,-4],[4,4],[-4,4]] as [number,number][]:f.outline.map(([x,y])=>[x/1000,y/1000] as [number,number])
 if(!solo&&f.openAir){
   const shell=external(f,false,wood,warm)
   const bounds=new T.Box3().setFromObject(shell)
   const extent=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3())
   g.add(shell)
   for(const i of items){
     const obj=build(i,true)
     obj.position.set(i.x/1000,0,i.y/1000);obj.rotation.y=-radians(i.angle);g.add(obj)
   }
   const pavement=mat(warm?'#bba795':'#b5b5b1',.86)
   box(g,pavement,840,.15,840,center.x,-.28,center.z)
   if(f.front){
     const roadZ=outline[2][1]+.88
     box(g,mat('#686e73',.84),200,.09,4.4,center.x,-.175,roadZ+1.6)
     const curb=mat('#ccc6bb',.81)
     const line=mat('#ebe9d3')
     for(const side of [-1,1]){
       box(g,curb,72,.19,f.front.depth/1000,center.x+side*(f.front.width/2000+36.84),-.095,roadZ-.88-f.front.depth/2000)
       for(let i=0;i<12;i++)box(g,line,.85,.005,.065,center.x+side*(f.front.width/2000+.62+1.8*i),-.12,roadZ+.25)
     }
   }
   const sky=new ShapedAreaLight(warm?'#ffd2a4':'#fff6e5',warm?8:14,7,6)
   sky.position.copy(center).add(new T.Vector3(-6,10,7));sky.lookAt(center)
   return {g,lights:[sky],outline,h:Math.max(4,extent.y),center,extent}
 }
 const cast=(geo:T.BufferGeometry,m:T.MeshStandardMaterial)=>{
   const part=new T.Mesh(geo,m);part.castShadow=part.receiveShadow=true;g.add(part);return part
 }
 const study=materialStudy(f)
 const match=!solo&&!!study.count
 const plaster=mat(warm?'#f4ecdd':'#f4f4f1',.76),black=mat('#333435',.4,.55),rim=mat('#ad9f8a',.35,.4)
 if(match)plaster.color.lerp(new T.Color(study.wall),.72)
 const shine=mat('#fff8e8');shine.emissive.set(warm?'#ffd59d':'#fff6e9');shine.emissiveIntensity=1.3
 const base=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,-y)))
 const floor=mat(wood?'#c99e72':'#b9b5ad',wood?.44:.36)
 if(match&&wood===study.wood)floor.color.lerp(new T.Color(study.ground),.84)
 floor.map=surface(wood,match&&!wood&&study.style==='노출 철골');floor.map.anisotropy=8;const grain=microSurface(wood?'timber':'stone',wood?.87:1.2)
 floor.normalMap=grain[0];floor.roughnessMap=grain[1];floor.normalScale.setScalar(wood?.127:.084)
 floor.roughness=wood?.44:.41
 const stucco=microSurface('satin',3)
 plaster.normalMap=stucco[0];plaster.normalScale.setScalar(.08);plaster.roughnessMap=stucco[1]
 const bottom=cast(new T.ShapeGeometry(base),floor);bottom.rotation.x=-Math.PI/2
 const alley=match&&['a1','a2'].includes(f.id)
 const den=match&&f.id==='d1'
 const lid=alley?mat('#584234',.89):plaster
 if(alley){lid.normalMap=stucco[0];lid.normalScale.setScalar(.38)}
 const ceiling=cast(new T.ShapeGeometry(base),lid);ceiling.rotation.x=-Math.PI/2;ceiling.position.y=h;ceiling.castShadow=false
 const bounds=new T.Box3().setFromPoints(outline.map(([x,y])=>new T.Vector3(x,0,y)))
 const center=bounds.getCenter(new T.Vector3()),extent=bounds.getSize(new T.Vector3())
 if(match)rafters(g,f,outline,h,shine)
 if(alley)ceilingDetail(g,9.8,5.5,h)
 const lights:ShapedAreaLight[]=[]
 const panel=(x:number,y:number,z:number,width:number,height:number,power:number,towards:T.Vector3,day=false)=>{
   const light=new ShapedAreaLight(day?'#e8f1ff':warm?'#ffdaab':'#fff5e6',power,width,height)
   light.position.set(x,y,z);light.lookAt(towards);lights.push(light)
 }
 let longest=-1
 const walls=edges(outline)
 const lens=walls.map(([[x,y],[u,v]])=>Math.hypot(x-u,y-v))
 for(let a=0;a<lens.length;a++)if(longest<0||lens[a]>lens[longest])longest=a
 for(const [j,[[x,z],[u,v]]] of walls.entries()){
   const len=lens[j],angle=-Math.atan2(v-z,u-x),mx=(x+u)/2,mz=(z+v)/2
   const wall=new T.Group();wall.position.set(mx,0,mz);wall.rotation.y=angle;g.add(wall)
   const openings=solo?[]:f.doors.flatMap(([a,b,w])=>{
     const dx=a/1000-mx,dz=b/1000-mz
     const sx=dx*Math.cos(angle)-dz*Math.sin(angle)
     return Math.abs(dx*Math.sin(angle)+dz*Math.cos(angle))<.09&&Math.abs(sx)<len/2?[[sx-w/2,sx+w/2]]:[]
   })
   const photoWall=match&&arcadeWall(wall,f,j,len,h,images)
   if(match&&f.id==='a1'&&j===7){
     oakWall(wall,len,h)
     for(let i=0;i<9;i++){
       const k=(i+.5)/9,wx=x+(u-x)*k,wz=z+(v-z)*k
       const spot=new T.SpotLight('#ffebc7',13,3.4,.32,.85,2)
       spot.position.set(wx+Math.sin(angle)*.72,h-.26,wz+Math.cos(angle)*.72)
       spot.target.position.set(wx,1.14,wz);g.add(spot,spot.target)
       const head=cast(new T.CylinderGeometry(.048,.051,.155,20),black)
       head.position.copy(spot.position);head.quaternion.setFromUnitVectors(new T.Vector3(0,-1,0),spot.target.position.clone().sub(spot.position).normalize())
       spot.position.lerp(spot.target.position,.083)
     }
     const side=new T.Vector3(Math.sin(angle),0,Math.cos(angle))
     const daylight=new T.Vector3(mx,h-.32,mz).addScaledVector(side,2.65)
     panel(daylight.x,daylight.y,daylight.z,3.8,1.15,5.6,new T.Vector3(mx,1,mz))
   }else if(photoWall){
     box(wall,plaster,len+.014,h,.05,0,h/2,-.025)
     if(j===1){
       panel(mx-.14,h*.58,mz,len*.83,h*.74,warm?2.4:4.5,center,true)
       for(const sign of [-1,1])box(wall,rim,.076,h,.142,sign*len*.46,h/2,.097)
     }
   }else if(!solo&&((!alley&&!den&&j===longest)||(alley?(f.id==='a1'?j===2:j===7):openings.length>0))){
     const glass=mat('#d9edff',.16,.19)
     glass.transparent=true;glass.opacity=.12;glass.depthWrite=false
     const area=box(wall,glass,len,h,.012,0,h/2,0);area.castShadow=false
     const pitch=len/Math.ceil(len/1.45)
     for(let i=0;i<=Math.ceil(len/1.45);i++)box(wall,black,.044,h,.069,-len/2+pitch*i,h/2,.01)
     box(wall,black,len,.054,.069,0,h*.81,.01)
     box(wall,black,len,.06,.069,0,.03,.01)
     box(wall,black,len,.055,.069,0,h-.03,.01)
     const target=new T.Vector3(mx+Math.sin(angle),h*.35,mz+Math.cos(angle))
     panel(mx+Math.sin(angle)*.07,h*.58,mz+Math.cos(angle)*.07,Math.min(8,len*.86),Math.min(3,h*.8),warm?2.3:5.2,target,true)
   }else{
     box(wall,plaster,len+.018,h,.046,0,h/2,-.024)
     box(wall,alley?black:rim,len,.072,.02,0,.036,.011)
     if(!alley&&len>2.8){
      box(wall,plaster,len,.11,.17,0,h-.082,.07)
      box(wall,shine,len-.06,.012,.032,0,h-.143,.098)
     }
   }
 }
 if(!solo)for(const patch of f.blocks){
   if(patch.type==='access')continue
   const poly=patch.poly.map(([x,y])=>new T.Vector2(x/1000,-y/1000))
   if(patch.type==='stairs'||f.id==='v24-fpm1'&&patch.type==='room'){
     // Preserve the saved blocked footprint. The open stair faces the retail floor.
     if(f.id==='v24-fpm1'){
       const [a,b,c,d]=poly
       poly.splice(0,4,d,c,b,a)
     }
     const [a,b,,d]=poly,wide=b.distanceTo(a),deep=d.distanceTo(a)
     if(f.id==='a2'){
       const mid=a.clone().lerp(b,.5).addScaledVector(d.clone().sub(a),.5)
       const railing=new T.Group()
       railing.position.set(mid.x,0,-mid.y);railing.rotation.y=Math.atan2(b.y-a.y,b.x-a.x);g.add(railing)
       box(railing,black,wide,.01,deep,0,.006,0)
       for(const edge of [-1,1]){
         box(railing,rim,wide,.04,.042,0,.98,edge*deep*.48)
         for(let k=0;k<=4;k++)box(railing,rim,.032,.96,.032,wide*(k/4-.5),.48,edge*deep*.48)
         const glass=mat('#bfd1cc',.18,.18);glass.transparent=true;glass.opacity=.16
         box(railing,glass,wide,.77,.012,0,.53,edge*deep*.48).castShadow=false
       }
       continue
     }
     const mid=a.clone().lerp(b,.5).addScaledVector(d.clone().sub(a),.053)
     if(alley)mid.addScaledVector(d.clone().sub(a),.89)
     const rail=box(g,black,Math.hypot(wide,h*14/15),.04,.037,mid.x,h/2+.8,-mid.y)
     rail.rotation.order='YXZ';rail.rotation.y=Math.atan2(b.y-a.y,b.x-a.x);rail.rotation.z=Math.atan2(h*14/15,wide)
     for(let j=0;j<14;j++){
       const p=a.clone().lerp(b,(j+.5)/14).addScaledVector(d.clone().sub(a),.5),y=(j+1)*h/15
       const rot=Math.atan2(b.y-a.y,b.x-a.x)
       box(g,rim,wide/14,.049,deep,p.x,y,-p.y).rotation.y=rot
       box(g,plaster,wide/14,y-.026,deep-.016,p.x,(y-.026)/2,-p.y).rotation.y=rot
       if(j%2===0)box(g,black,.022,.80,.022,p.x+(d.x-a.x)*(alley?.44:-.45),y+.4,-p.y-(d.y-a.y)*(alley?.44:-.45))
     }
   }else{
     const part=cast(new T.ExtrudeGeometry(new T.Shape(poly),{depth:h,bevelEnabled:false}),plaster)
     part.rotation.x=-Math.PI/2
   }
 }
 if(!solo&&f.id==='v24-fpm1'){
   const steel=mat('#aaa9a5',.46,.32)
   for(const [x,z] of [outline[3],outline[5],outline[6]]){
     box(g,steel,.19,h,.062,x,h/2,z)
     for(const side of [-1,1])box(g,steel,.025,h,.21,x+side*.087,h/2,z)
   }
 }
 const rows=solo?[solo]:items
 for(const i of rows){
   const obj=build(i,true)
   if(!solo){obj.position.set(i.x/1000,0,i.y/1000);obj.rotation.y=-radians(i.angle)}
   g.add(obj)
 }
 const nx=Math.min(6,Math.max(2,Math.ceil(extent.x/3))),nz=Math.min(6,Math.max(2,Math.ceil(extent.z/3)))
 for(let k=0;k<nx;k++)for(let j=0;j<nz;j++){
   const x=bounds.min.x+extent.x*(k+.5)/nx,z=bounds.min.z+extent.z*(j+.5)/nz
   if(!inside(outline,[x,z])||match&&study.style==='노출 철골')continue
   box(g,black,.045,.032,Math.min(extent.z/nz,2.7),x,h-.09,z)
   if(alley){
     box(g,black,.062,.049,1.68,x+.23,h-.111,z)
     box(g,shine,.049,.017,1.66,x+.23,h-.14,z)
   }
   for(const dz of [-.28,.28]){
     const body=cast(new T.CylinderGeometry(.054,.054,.109,16),black)
     body.position.set(x,h-.162,z+dz)
     const led=cast(new T.CylinderGeometry(.047,.047,.008,16),shine);led.position.set(x,h-.22,z+dz)
   }
 }
 const anchor=solo||!items.length?center:new T.Vector3(items[0].x/1000,0,items[0].y/1000)
 // A wide soft key and narrow rim near the chosen subject. Keep emitters
 // inside the plan so corners do not accidentally block both sources.
 const facing=(solo?0:-radians(items[0]?.angle||0))
 const radius=Math.max(.7,Math.min(2.25,(rows[0]?.w||1600)*.0012))
 const aim=anchor.clone();aim.y=Math.min(h*.66,(rows[0]?.h||1600)*.00059)
 for(const [bearing,power,width] of [[-.89,warm?7.4:7,1.35],[2.37,warm?4.7:5.8,.7]]){
   const angle=facing+bearing*(study.side<0?-1:1)
   for(const step of [1,.65,.3]){
     const x=anchor.x+Math.sin(angle)*step*radius,z=anchor.z+Math.cos(angle)*step*radius
     if(!inside(outline,[x,z]))continue
     const y=Math.min(h-.35,aim.y+.98+radius*.54)
     panel(x,y,z,width,Math.min(1.5,radius*.92),power,aim)
     break
   }
 }
 const X=center.x,Z=center.z,dx=Math.min(3,extent.x*.21),dz=Math.min(3,extent.z*.24)
 for(const sign of [1,-1]){
   panel(X+sign*dx,h-.24,Z+sign*dz,Math.min(4,extent.x*.32),Math.min(4,extent.z*.35),(warm?7:6.2)*(1-sign*(match?study.side:0)*.58),new T.Vector3(X,0,Z))
 }

 return {g,lights,outline,h,center,extent}
}
