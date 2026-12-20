import * as T from 'three'
import {mat,box} from './fixtures'
import {asset} from './places'
import {projectPoint} from './grounds'
import {surveys} from './viewIndex'
import type {Floor} from './geometry'

// Visible elevation corners measured as percentages of the linked source.
// Do not mirror a visible side onto the unphotographed side.
type ReturnWall={file:number;side:-1|1;quad:number[];bottom:number}
const returns:Record<number,ReturnWall>={
 176896915:{file:1,side:-1,quad:[39.6,32.1,46.7,17.6,46.1,64,38.1,66.1],bottom:.295},
 175307919:{file:0,side:1,quad:[56,0,99,23,99,96,56,98],bottom:0},
 175521461:{file:0,side:-1,quad:[1,43,41,1,41,99,1,91],bottom:0},
 176914119:{file:0,side:1,quad:[46,6,72,44,72,86,46,89],bottom:0},
 175275553:{file:1,side:-1,quad:[0,27,27,19,27,89,0,91],bottom:0}
}
export const photographedSide=(f:Floor)=>f.front&&!f.backdrop?returns[f.post]?.side:undefined
const sample=(f:Floor,n:number)=>asset(surveys[f.id].files[n])
export function elevations(f:Floor){
 const end=photographedSide(f)
 return end?[sample(f,returns[f.post].file)]:f.id==='v24-fpm1'?surveys[f.id].files.map(asset):[]
}

function patch(g:T.Group,image:HTMLImageElement,q:number[],width:number,height:number,x:number,y:number,z:number,angle:number,light:number){
 const geo=new T.PlaneGeometry(width,height,32,24)
 const uv=geo.attributes.uv
 for(let i=0;i<uv.count;i++){
   const [s,t]=projectPoint(q,uv.getX(i),1-uv.getY(i))
   uv.setXY(i,s,1-t)
 }
 const tex=new T.Texture(image);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;tex.needsUpdate=true
 const face=mat('#ffffff',.78,0)
 face.map=tex;face.emissiveMap=tex;face.emissive.set('#ffffff');face.emissiveIntensity=light
 const unit=new T.Mesh(geo,face)
 unit.position.set(x,y,z);unit.rotation.y=angle;unit.receiveShadow=true
 g.add(unit)
}
export function sideWall(g:T.Group,f:Floor,cache:Map<string,HTMLImageElement>,edge:number,h:number,z:number,d:number){
 const sign=photographedSide(f)
 if(!sign)return
 const {file,quad,bottom}=returns[f.post]
 const image=cache.get(sample(f,file))
 if(!image)return
 patch(g,image,quad,d,h*(1-bottom),edge+sign*.023,h*(1+bottom)/2,z,sign*Math.PI/2,.17)
 if(bottom){
   const stone=mat('#777770',.86)
   box(g,stone,.074,h*bottom,d,edge,h*bottom/2,z)
   box(g,mat('#393c3b'),.19,.08,d,edge,h*bottom,z)
 }
}

// The three Hongdae photos look along the long axis in opposite directions
// and across the first bay. Each projection belongs to one face of the plan.
export function arcadeWall(g:T.Group,f:Floor,j:number,len:number,h:number,cache:Map<string,HTMLImageElement>){
 if(f.id!=='v24-fpm1')return false
 const ref:Record<number,[number,number[],number,number]>={
   1:[0,[39.5,42.7,56.5,42.7,56.5,53.2,39.5,53.2],.92,0],
   7:[1,[34.8,26.7,60.1,26.7,60.1,39.3,34.8,39.3],1,0],
   0:[2,[40.3,31.5,60.1,31.5,60.1,48.6,40.3,48.6],.304,-.342]
 }
 if(!ref[j])return false
 const [k,quad,ratio,offset]=ref[j],image=cache.get(sample(f,k))
 if(!image)return false
 patch(g,image,quad,len*ratio,h*.94,len*offset,h*.47,.063,0,j===1?.48:.17)
 return true
}
