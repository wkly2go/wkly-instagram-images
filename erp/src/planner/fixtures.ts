import {capture} from './capture'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import {materials,type Item} from './geometry'

export type Surface=T.MeshStandardMaterial
export function mat(color:string,roughness=.55,metalness=.015){return new T.MeshStandardMaterial({color,roughness,metalness,side:T.DoubleSide})}
export function box(parent:T.Group,m:Surface,w:number,h:number,d:number,x:number,y:number,z:number,r=0){
 const g=r?new RoundedBoxGeometry(w,h,d,2,Math.min(r,w/3,h/3,d/3)):new T.BoxGeometry(w,h,d)
 const part=new T.Mesh(g,m)
 part.position.set(x,y,z);part.castShadow=part.receiveShadow=true;parent.add(part)
 return part
}
export function clear(obj:T.Object3D){
 const mats=new Set<T.Material>(),textures=new Set<T.Texture>()
 obj.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Line){o.geometry.dispose();if(Array.isArray(o.material))o.material.forEach(m=>mats.add(m));else mats.add(o.material)}})
 for(const m of mats){
   if(m instanceof T.MeshBasicMaterial&&m.map)textures.add(m.map)
   if(m instanceof T.MeshStandardMaterial)for(const tex of [m.map,m.bumpMap,m.roughnessMap,m.normalMap])if(tex)textures.add(tex)
   m.dispose()
 }
 for(const t of textures)t.dispose()
 obj.clear()
}
function enamel(text:string,bg:string,fg:string){
 const canvas=document.createElement('canvas');canvas.width=768;canvas.height=224
 const c=canvas.getContext('2d')!
 c.fillStyle=bg;c.fillRect(0,0,768,224);c.fillStyle=fg;c.textAlign='center';c.textBaseline='middle'
 c.font='700 96px Arial';c.fillText(text,384,118,705)
 const m=mat('#ffffff',.37);m.map=new T.CanvasTexture(canvas);m.map.colorSpace=T.SRGBColorSpace
 return m
}
function batch(g:T.Group){
 const groups=new Map<Surface,T.Mesh<T.BufferGeometry,Surface>[]>()
 for(const part of g.children){
   if(!(part instanceof T.Mesh)||!part.material.isMeshStandardMaterial||part.material.transparent)continue
   const parts=groups.get(part.material)||[]
   parts.push(part);groups.set(part.material,parts)
 }
 for(const [material,items] of groups){
   if(items.length<3)continue
   const all=items.map(o=>{
     o.updateMatrix()
     const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
     geo.applyMatrix4(o.matrix);return geo
   })
   const joined=mergeGeometries(all,false)
   all.forEach(q=>q.dispose())
   if(!joined)continue
   for(const o of items){o.geometry.dispose();g.remove(o)}
   const mesh=new T.Mesh(joined,material);mesh.castShadow=mesh.receiveShadow=true;g.add(mesh)
 }
}

// Local space is one unit across the footprint. Changing the dimensions
// scales the full assembly including trim, product props and graphics.
export function build(i:Item,detail=false){
 if(i.k.startsWith('case-'))return capture(i,detail)
 const g=new T.Group(),color=materials[i.mat].color
 const m=mat(color,i.mat===4?.26:.46,i.mat===4?.73:.025)
 const steel=mat('#bcc5c7',.23,.78),black=mat('#1c2124',.36,.26),cream=mat('#fffaf0',.34),gold=mat('#e4ab53',.22,.74)
 const light=mat('#fff1cb');light.emissive.set('#ffe4ad');light.emissiveIntensity=2.5
 const glass=detail?new T.MeshPhysicalMaterial({color:'#eefbff',roughness:.065,transmission:.94,ior:1.46,thickness:.006}):mat('#cde8f4',.15,.25)
 if(!detail){glass.transparent=true;glass.opacity=.14;glass.depthWrite=false}
 const B=(m:Surface,w:number,h:number,d:number,x:number,y:number,z:number,r=0)=>box(g,m,w,h,d,x,y,z,r)
 function P(geo:T.BufferGeometry,m:Surface,x:number,y:number,z:number){
   const a=new T.Mesh(geo,m);a.position.set(x,y,z);a.receiveShadow=true;a.castShadow=m!==glass;g.add(a);return a
 }
 function C(m:Surface,w:number,h:number,d:number,x:number,y:number,z:number){
   const a=P(new T.CylinderGeometry(.5,.5,h,detail?52:24),m,x,y,z);a.scale.set(w,1,d);return a
 }
 function label(str:string,bg:string,fg:string,x:number,y:number,z:number,w:number,h:number){
   return P(new T.PlaneGeometry(w,h),enamel(str,bg,fg),x,y,z)
 }
 function products(x:number,y:number,z:number,s=1){
   for(let j=-1;j<=1;j++){
     const h=(j===0?.115:j===1?.083:.065)*s,u=x+j*.073*s
     C(j===1?gold:cream,.049*s,h,.086*s,u,y+h/2,z)
     C(j===0?black:gold,.033*s,.018*s,.059*s,u,y+h+.009*s,z)
     if(detail){
       C(j===0?gold:black,.05*s,.007*s,.087*s,u,y+h*.39,z)
       if(!j)B(black,.049*s,.009*s,.025*s,u+.012*s,y+h+.021*s,z)
     }
   }
 }
 function drape(x:number,y:number,z:number,w:number,h:number,cloth:Surface,n:number){
   const geo=new T.PlaneGeometry(w,h,n*7,6),pos=geo.attributes.position
   for(let j=0;j<pos.count;j++){
     const q=(pos.getX(j)/w+.5)*Math.PI*n*2,u=pos.getY(j)/h+.5
     pos.setZ(j,.036*Math.cos(q+.24*Math.sin(q*.4)*u)+.006*Math.cos(q*2))
     pos.setY(j,pos.getY(j)+.004*Math.sin(q*.5)*(1-u))
   }
   geo.computeVertexNormals();P(geo,cloth,x,y,z)
 }
 switch(i.k){
  case 'sign':{
   B(black,1,.028,1,0,.014,0,.009)
   const face=mat('#706b65',.28,.48)
   for(const side of [-1,1]){
     const q=B(m,.994,.97,.08,0,.508,.208*side,.008)
     q.rotation.x=-side*.37
     const panel=B(face,.912,.9,.014,0,.508,.255*side)
     panel.rotation.x=q.rotation.x
     if(side===1){
      const stamp=label('A T E L I E R','#6d6860','#fffbec',0,.55,.253,.9,.117)
      stamp.rotation.x=q.rotation.x
      label('COLLECTION  01','#706b65','#fffbec',0,.29,.456,.53,.055).rotation.x=q.rotation.x
     }
   }
   B(gold,.9,.007,.065,0,.982,0)
   break}
  case 'desk':{
   const green=mat('#396535',.38)
   B(black,.93,.055,.9,0,.032,0);B(m,.985,.55,.95,0,.325,0,.013)
   B(cream,.993,.19,.023,0,.485,.478)
   B(cream,1,.024,1,0,.614,0,.008)
   B(m,.94,.16,.36,0,.704,-.247,.012)
   B(green,.95,.013,.37,0,.79,-.247)
   for(let j=0;j<4;j++){
    const x=(j-1.5)*.226
    products(x,.798,-.22,.86)
    for(let k=-2;k<=2;k++){
     B(cream,.031,.121,.096,x+k*.036,.687,.176,.002)
     B(green,.029,.019,.006,x+k*.036,.672,.226)
    }
    if(j!==2)B(gold,.004,.175,.007,x-.106,.481,.494)
   }
   B(green,.99,.027,.02,0,.551,.48)
   B(green,.99,.024,.02,0,.402,.48)
   for(let u=0;u<22;u++)B(green,.002,.31,.01,(u-10.5)*.044,.228,.479)
   label('SKIN   /   LAB','#ffffff','#213820',0,.489,.495,.30,.14)
   break}
  case 'island':{
   C(black,.86,.045,.86,0,.024,0);C(m,.96,.75,.96,0,.414,0)
   C(gold,1,.024,1,0,.796,0);C(cream,.998,.045,.998,0,.827,0)
   C(gold,.57,.039,.57,0,.868,0);products(0,.888,0,.76)
   B(gold,.48,.16,.018,0,.633,.478,.008)
   label('No. 1','#deb572','#322415',0,.633,.489,.453,.118);break}
  case 'arch':{
   const front=new T.Shape()
   front.moveTo(-.5,.003);front.lineTo(.5,.003);front.lineTo(.5,1);front.lineTo(-.5,1);front.closePath()
   const voidPath=new T.Path()
   voidPath.moveTo(-.411,.357);voidPath.lineTo(-.411,.655)
   voidPath.absellipse(0,.655,.411,.285,Math.PI,0,true,0)
   voidPath.lineTo(.411,.357);voidPath.closePath();front.holes.push(voidPath)
   const panel=P(new T.ExtrudeGeometry(front,{depth:.72,bevelEnabled:true,bevelThickness:.006,bevelSize:.003,bevelSegments:3,curveSegments:36}),m,0,0,-.46)
   panel.castShadow=true
   B(cream,.987,.99,.03,0,.5,-.479)
   B(m,.99,.308,.88,0,.185,.041,.008);B(black,.89,.03,.76,0,.018,.05)
   B(gold,.993,.006,.971,0,.338,0);B(cream,.996,.021,.98,0,.35,0,.006)
   B(light,.78,.009,.33,0,.367,-.255)
   B(black,.002,.304,.01,0,.184,.485)
   products(-.215,.362,.21,.74);products(.18,.362,.18,.98)
   const halo=P(new T.TorusGeometry(.057,.004,8,48),gold,0,.657,-.45);halo.scale.y=.68
   C(light,.06,.013,.14,0,.927,0);break}
  case 'shelf':{
   const lines=mat('#a3a7a2',.29,.75)
   for(const x of [-.482,.482])for(const z of [-.46,.46])B(steel,.016,.968,.038,x,.50,z)
   for(const y of [.045,.263,.482,.7,.927]){
     B(m,.986,.018,.94,0,y,0);B(steel,.998,.013,.036,0,y,.473)
     if(y>.9)break
     for(let k=0;k<6;k++){
       const x=(k-2.5)*.151
       B([cream,gold,m,black][(k+Math.round(y*7))%4],.115,.12,.49,x,y+.071,.105,.005)
       B(cream,.081,.034,.01,x,y+.078,.355)
     }
     B(light,.948,.004,.03,0,y+.208,.32)
   }
   for(let j=0;j<=20;j++)B(lines,.003,.903,.009,(j-10)*.047,.487,-.458)
   B(steel,.993,.082,.945,0,.956,0)
   label('OBJECT     MARKET','#474844','#f7f3e8',0,.958,.478,.49,.065);break}
  case 'rail':{
   C(m,.998,.155,.998,0,.08,0);C(light,.966,.012,.966,0,.162,0)
   C(steel,.99,.021,.99,0,.988,0)
   P(new T.CylinderGeometry(.493,.493,.81,72,1,true),glass,0,.571,0)
   C(steel,.011,.75,.011,0,.541,-.1)
   for(const side of [-1,1])B(black,.334,.012,.018,side*.148,.802,.001).rotation.z=-.32*side
   const shape=new T.Shape()
   shape.moveTo(-.095,.842);shape.quadraticCurveTo(0,.763,.095,.842)
   for(const [x,y] of [[.259,.784],[.373,.613],[.257,.572],[.208,.647],[.212,.305],[-.212,.305],[-.208,.647],[-.257,.572],[-.373,.613],[-.259,.784]])shape.lineTo(x,y)
   shape.closePath()
   const shirt=new T.ExtrudeGeometry(shape,{depth:.05,bevelSize:.009,bevelThickness:.022,bevelSegments:3})
   const a=shirt.attributes.position
   for(let j=0;j<a.count;j++)a.setZ(j,a.getZ(j)+.014*Math.sin(a.getX(j)*50)*(.95-a.getY(j)))
   shirt.computeVertexNormals();P(shirt,cream,0,0,.04)
   label('01','#fbf7ec','#bb2c26',.107,.712,.129,.095,.048);break}
  case 'photo':{
   B(black,.96,.037,1,0,.019,0);B(m,.96,.88,.082,0,.455,-.442)
   for(const x of [-.446,.446]){
    B(m,.076,.89,.96,x,.448,0)
    B(black,.031,.885,.035,x*.94,.448,.476)
   }
   B(m,.971,.15,.982,0,.815,0,.009)
   label('PHOTO    BOOTH','#fbf8ee','#182d22',0,.814,.495,.808,.135)
   B(m,.56,.11,.13,0,.944,0,.046)
   drape(-.235,.397,.308,.317,.681,cream,8);drape(.245,.397,.308,.307,.681,cream,8)
   B(black,.41,.33,.07,0,.56,-.362)
   B(light,.37,.282,.018,0,.56,-.319)
   B(light,.767,.011,.033,0,.724,.32);break}
  case 'info':{
   B(steel,.95,.046,.91,0,.026,0)
   B(m,.987,.643,.94,0,.362,0,.008)
   for(const x of [-.48,-.166,.166,.48])B(cream,.014,.599,.027,x,.359,.48)
   for(const y of [.075,.646])B(cream,.968,.018,.02,0,y,.482)
   B(light,.96,.009,.017,0,.677,.48);B(cream,1,.041,.999,0,.703,0,.008)
   for(const x of [-.244,.177]){
    B(black,.17,.012,.199,x,.732,-.1);B(steel,.027,.138,.024,x,.802,-.1)
    B(black,.196,.17,.025,x,.901,-.084,.008).rotation.x=-.18
    B(cream,.164,.16,.11,x+.14,.81,.29,.007)
   }break}
  case 'event':{
   drape(0,.47,-.405,.966,.927,m,23)
   B(gold,1,.026,.078,0,.929,-.405)
   for(const x of [-.239,.239]){
    B(cream,.431,.67,.094,x,.345,-.349,.017)
    C(cream,.365,.401,.512,x,.212,.145)
    C(gold,.372,.022,.524,x,.417,.145)
    products(x,.43,.14,.87)
   }
   B(cream,.538,.215,.086,0,.881,-.281,.034)
   label('BEST  PICKS','#fff9ea','#cc791d',0,.885,-.231,.49,.157)
   label('No. 1','#fff9ea','#254b3b',-.239,.562,-.299,.24,.074)
   label('No. 2','#fff9ea','#254b3b',.239,.562,-.299,.24,.074);break}
 }
 batch(g)
 g.scale.set(i.w/1000,i.h/1000,i.d/1000);g.userData.id=i.id
 return g
}
