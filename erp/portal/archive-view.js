const WkDirectory = (() => {
 const idx=new Map(WK_ARCHIVE.map((x,i)=>[x.id,i]))
 const labels={ja:'日本語','zh-cn':'简体中文','zh-tw':'繁體中文'}
 const photoPath=x=>x.example&&byId[x.example]?byId[x.example].photos[cover(byId[x.example])||0]:x.im
 const jump={schedule:['map','팝업 지도'],interview:['report','인터뷰 리포트'],items:['studio','팝업 기획실 소개'],space:['compare','공간 비교'],trend:['guide','에디터 추천'],project:['crew','실행 크루']}
 const tips={schedule:'운영 날짜와 장소, 입장 조건을 원문에서 확인하고 주변 팝업과 함께 방문 순서를 정해 보세요.',interview:'고객이 제품을 만나는 첫 장면을 떠올려 보세요. 브랜드의 기획 의도와 현장의 선택을 비교할 수 있습니다.',items:'사진에서 가장 먼저 보이는 요소와 방문자가 멈추는 지점을 눈여겨보세요.',space:'전용 면적과 대관 층, 외부 노출 범위를 같은 기준으로 비교해 보세요.',trend:'이 주제가 현장에서는 어떤 참여 방식으로 나타나는지 사례와 함께 확인해 보세요.',project:'현장을 구성하는 집기와 마감 방식을 살펴보고 필요한 작업을 정리해 보세요.'}
 function detail(x){
 const k=x.k,ident=IDENTITY[k],ex=byId[x.example]
 const group=WK_ARCHIVE.filter(d=>d.k===k&&d.tag===x.tag),i=group.indexOf(x)
 const related=group.length>1?Array.from({length:Math.min(group.length-1,4)},(_,j)=>group[(i+j+1)%group.length]):[]
 const dest=x.id==='175421371'?'maison':x.id==='175521461'?'den':ex?ex.id:''
 return `<div class="crumb">${go('home','WKLY')} / ${go(k,ident.name)} / <b>${esc(x.tag)}</b></div>
 <article class="recordPage"><div class="recordPhoto"><img src="${esc(photoPath(x))}" referrerpolicy="no-referrer" alt="${esc(x.title)}"><span>WKLY　/　${ident.en}</span></div>
 <div class="recordInfo"><div class="recLabel">${sticker(k)}<span>${esc(x.tag)}</span></div><h1>${esc(x.title)}</h1>
 ${x.detail?'<p>'+esc(x.detail)+'</p>':''}
 <dl>${[['발행',x.date],['운영 기간',x.when],['출처','더위클리 · '+ident.name]].filter(a=>a[1]).map(([a,b])=>'<div><dt>'+a+'</dt><dd>'+esc(b)+'</dd></div>').join('')}</dl>
 <div class="actions"><a class="btn dark" href="${esc(x.url)}" target="_blank" rel="noreferrer">원문 전체 읽기 ↗</a>${k==="items"?link("layout/item/"+x.id,"이 아이템 도면에 놓기"):""}${dest?link(dest,ex?'상세 보기':'층별 도면 보기'):link(...jump[k])}
 ${x.group?`<a class="btn" href="${esc(x.group)}" target="_blank" rel="noreferrer">이 팝업의 아이템 ↗</a>`:''}</div>
 <div class="langlist">${Object.entries(x.lang).map(([l,u])=>`<a href="${esc(u)}" target="_blank" rel="noreferrer">${labels[l]} ↗</a>`).join(' ')}</div>
 <div class="recNote"><b>살펴볼 점</b><p>${esc(ex?.desc||tips[k])}</p></div></div></article>
 ${related.length?`<section>${sectionHead('같은 분류에서 이어 보기')}<div class="recordLinks">${related.map(r=>`<a href="#post/${r.id}"><img src="${esc(photoPath(r))}" alt="" referrerpolicy="no-referrer"><b>${esc(r.title)}</b></a>`).join('')}</div></section>`:''}`
 }
 return {detail}
})()
function archiveDetail(x){return WkDirectory.detail(x)}
document.addEventListener('error',e=>{const target=e.target;if(target.tagName==='IMG'&&target.closest('.recordPhoto,.recordLinks')&&!target.dataset.replaced){target.dataset.replaced=1;target.src='icons/'+familyOf(page)+'.svg';target.style.objectFit='contain';target.style.background='#f4f3ed';target.style.padding='15%'}},true)
