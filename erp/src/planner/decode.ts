import type {Field} from './infer.ts'
export function unpackField(data:Uint8Array):Field{
 if(data.length!==5184)throw Error('깊이 데이터를 확인하세요.')
 const depth=data.slice(0,3136)
 for(let n=1;n<depth.length;n++)if(n%56)depth[n]+=depth[n-1]
 const mask=new Float32Array(16384)
 for(let j=0;j<mask.length;j++)mask[j]=(data[3136+(j>>3)]>>(7-j%8))&1
 return {depth,mask:blur(blur(mask))}
}
function blur(field:Float32Array){
 const n=128,tmp=field.slice()
 for(let i=0;i<field.length;i++)tmp[i]=((i%n?field[i-1]:0)+2*field[i]+(i%n<127?field[i+1]:0))*.25
 for(let i=0;i<field.length;i++)field[i]=((tmp[i-n]||0)+2*tmp[i]+(tmp[i+n]||0))*.25
 return field
}
