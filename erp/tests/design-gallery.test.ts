import test from 'node:test'
import assert from 'node:assert/strict'
import {catalogPages} from '../src/trial/selection.ts'
import {categories,combineCases,parseListing,refreshCases,searchCases,isCard} from '../src/trial/gallery.ts'
const all=combineCases(catalogPages)
const first=all[0],last=all.at(-1)!
const fresh={post:99911188,brand:'신규 테스트',group:'VMD',img:'20261218/abcdef0123456.jpg'}

test('expanded references are unique and searchable beyond the first 50 source pages',()=>{
 assert(catalogPages.length>=62)
 assert(all.length>=2900)
 assert.equal(all.length,catalogPages.flat().length)
 assert(all.every(isCard))
 for(const group of categories)assert(searchCases(all,'',group).length>0)
 assert.equal(searchCases(all,String(last.post),last.group)[0],last)
 assert(searchCases(all,'아노에틱 vMd','VMD').length>0)
 assert(searchCases(all,'롯데백화점','인포데스크').some(c=>c.post===last.post))
 assert.equal(searchCases(all,'no_such_query_39857','').length,0)
})
test('parse a new listing with new icon, Korean, encoded punctuation and an active page',()=>{
 const s='<a href="/POPUP-ITEMS/?bmode=view&idx=12345&t=board"><div style="background-image:url(&quot;https://cdn.imweb.me/thumbnail/'+first.img+'&quot;)"></div>'+
   '<div class="title title-block"><em class="notice-block" style="display: none">공지</em><span><em>굿즈&amp;기프트</em></span>브랜드 &#039;A&#039; <span class="icons"><em>N</em></span><!-- --></div></a>'+
   '<ul class="pagination"><li class="active"><a href="?x=1&page=59">59</a></li><li><a href="?x=1&page=60">60</a></li></ul>'
 const r=parseListing(s,59)
 assert.equal(r.more,true)
 assert.equal(r.pinned,false)
 assert.equal(r.cards[0].group,'굿즈&기프트')
 assert.equal(r.cards[0].brand,"브랜드 'A'")
 assert.equal(parseListing(s,62).cards.length,0)
})
test('recent sync passes pinned pages and old entries without dropping the tail',async()=>{
 const calls:number[]=[]
 const cards=await refreshCases(all,async p=>{
  calls.push(p)
  return {cards:p<4?catalogPages[p-1]:[fresh,...catalogPages[3]],pinned:p<4,more:true}
 },false)
 assert.deepEqual(calls,[1,2,3,4])
 assert.equal(cards.length,all.length+1)
 assert.equal(cards.at(-1),last)
 assert(cards.includes(fresh))
})
test('full sync ends at the actual last page, checks card metadata and deduplicates images and posts',async()=>{
 const multi=await refreshCases(all,async p=>({cards:p===1?[first,last]:[{...first,img:fresh.img},{...fresh,img:last.img},fresh],pinned:false,more:p===1}),true)
 assert.deepEqual(multi,[first,last,fresh])
 await assert.rejects(refreshCases(all,async()=>({cards:[{...fresh,img:'https://example.org/other.png'}],more:true,pinned:false}),true))
 await assert.rejects(refreshCases(all,async p=>{if(p===2)throw Error('offline');return {cards:[fresh],more:true,pinned:false}},true))
 assert(!all.some(c=>c.post===fresh.post))
})
