import * as T from 'three'
import type {Item} from './geometry.ts'

// Surface relief is separate from the printed graphics. Reuse the CPU tiles
// across views but give each model its own disposable GPU textures.
type Grain='satin'|'metal'|'timber'|'textile'|'rubber'|'stone'|'coated'
const tiles=new Map<Grain,[HTMLCanvasElement,HTMLCanvasElement]>()
function tile(kind:Grain){
 const old=tiles.get(kind)
 if(old)return old
 const n=256
 let seed=1981
 const noise=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)-.5
 const wave=(x:number)=>Math.sin(Math.PI*2*x/n)
 const normal=document.createElement('canvas'),rough=document.createElement('canvas')
 normal.width=normal.height=rough.width=rough.height=n
 const a=normal.getContext('2d')!,b=rough.getContext('2d')!
 const na=a.createImageData(n,n),rb=b.createImageData(n,n)
 const field=new Float32Array(n*n)
 for(let y=0;y<n;y++){
   const strand=noise()
   for(let x=0;x<n;x++){
     const ripple=wave(x+y*2)+wave(2*x-3*y)
     const swath=wave(17*y+9*ripple+6*wave(2*y+x))
     const v=noise()
     field[n*y+x]=kind==='metal'?.7*strand+.3*v:kind==='timber'?.35*swath+.28*strand+.38*v:
       kind==='textile'?.28*(wave(64*y)+wave(64*x))+.26*v:
       kind==='stone'?.16*ripple+.11*swath+.62*v:v*.7+.05*ripple
   }
 }
 for(let j=0;j<n*n;j++){
   const x=j%n,row=j-x
   const u=field[row+(x+n-1)%n]-field[row+(x+1)%n]
   const v=field[(j+n)%(n*n)]-field[(j+n*n-n)%(n*n)]
   const z=127/Math.hypot(u,v,1)
   na.data.set([128+u*z,128+v*z,128+z,255],4*j)
   const h=213+field[j]*66
   rb.data.set([h,h,h,255],4*j)
 }
 a.putImageData(na,0,0);b.putImageData(rb,0,0)
 const pair:[HTMLCanvasElement,HTMLCanvasElement]=[normal,rough]
 tiles.set(kind,pair);return pair
}
export function microSurface(kind:Grain,count=1){
 return tile(kind).map(img=>{
   const tex=new T.CanvasTexture(img)
   tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.setScalar(count);tex.anisotropy=4
   return tex
 })
}
type Finish=Grain|'clear'|'mirror'|'brass'|'screen'
export function finishFor(name:string,post:number,metal:number,transparent:boolean):Finish{
 if(transparent)return 'clear'
 if(/터치 유리|화면 유리/.test(name))return 'screen'
 if(/돔 거울/.test(name))return 'mirror'
 if(/금속 잔|잔과 안쪽|받침과 기둥|창틀|개구부|금속 테두리/.test(name)||post===175262982&&name==='손잡이')return 'brass'
 if(/패드|타이어|걸레받이/.test(name))return 'rubber'
 if(/커튼|의류|가방|포켓|손잡이 끈|핸들|배색 파이핑/.test(name))return 'textile'
 if(/사례 인쇄면|라벨|설명 벽|인쇄판|커팅 패널|상품 열|진열 상품|진열함/.test(name))return 'coated'
 if(metal>.45||/볼트|행거|지지대|지주|프레임|처마 레일|조절발|경첩|손잡이|레일|브래킷|가새|허브|기둥 몰딩|와이어|스포크|몰딩선/.test(name))return 'metal'
 if([175964205,176068531,175262615,177040131,175810615,177040207].includes(post))return 'timber'
 if(post===175087459||/석재|콘크리트|주두|원주/.test(name))return 'stone'
 return 'satin'
}
export function finishModel(group:T.Group,i:Item,post:number,detail:boolean){
 const polished=new Map<T.MeshStandardMaterial,Map<Finish,T.MeshStandardMaterial>>()
 const maps=new Map<Grain,T.Texture[]>()
 group.traverse(o=>{
   if(!(o instanceof T.Mesh)||!(o.material instanceof T.MeshStandardMaterial))return
   const m=o.material
   if(m.emissiveIntensity>1)return
   const type=finishFor(o.name,post,m.metalness,m.transparent)
   const variants=polished.get(m)||new Map<Finish,T.MeshStandardMaterial>()
   polished.set(m,variants)
   const cached=variants.get(type)
   if(cached){o.material=cached;return}
   const mat=m.clone()
   variants.set(type,mat);o.material=mat;mat.name=type
   if(type==='clear'){
     mat.roughness=.09;mat.metalness=.1;mat.opacity=.19
     if(mat instanceof T.MeshPhysicalMaterial){
       mat.ior=1.49;mat.clearcoat=.94;mat.clearcoatRoughness=.08
     }
     o.castShadow=false;return
   }
   if(type==='mirror'||type==='brass'||type==='screen'){
     mat.metalness=type==='screen'?.31:.92
     mat.roughness=type==='mirror'?.075:type==='brass'?.185:.11
     if(type==='mirror')mat.color.set('#f5f6f8')
     if(type==='brass')mat.color.set('#edb85b')
     return
   }
   const [roughness,metalness,strength]={
     metal:[.37,m.metalness>.45?.81:.44,.095],textile:[.94,0,.37],rubber:[.9,0,.16],
     timber:[.54,0,.19],stone:[.69,.02,.22],coated:[.49,.015,.045],satin:[.46,.055,.075]
   }[type]
   mat.roughness=roughness;mat.metalness=metalness
   if(i.plain&&i.mat===4&&type==='satin'){mat.roughness=.33;mat.metalness=.7}
   if(detail&&o.geometry.attributes.uv){
     if(!maps.has(type))maps.set(type,microSurface(type,type==='coated'?3:2))
     const [normal,rough]=maps.get(type)!
     mat.roughnessMap=rough;mat.normalMap=normal;mat.normalScale.setScalar(strength)
   }
   if(m.map){
     o.castShadow=false
     mat.color.setScalar(.95)
   }
 })
}
