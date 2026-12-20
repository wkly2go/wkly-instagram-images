import {edition} from "./editions"
import {finishModel} from "./finishes"
import {byKind} from './archive'
import {surface} from './surfaces'
import {assembly} from './assembly'
import {infer} from './infer'
import {guides} from './shape'
import {swatches} from './palette'
import type {Item} from './geometry'

export function capture(i:Item,detail:boolean,showArt=true){
 const entry=byKind.get(i.k)!,d=surface(i.k)
 const a=infer(i,entry,d)
 const guide=!i.crop&&guides[entry.post]
 const colors=guide?guide.slice(4) as string[]:d?.image?swatches(d.image,d,a.box,a.cut):['#d4cabb','#596660']
 const model=assembly(i,a,d,colors,detail,showArt?d?.image:undefined,entry.post)
 if(showArt&&edition(i,entry.post))finishModel(model,i,entry.post,detail)
 return model
}
