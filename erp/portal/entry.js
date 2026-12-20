// The regular planner and the portal are built in the same trial deployment.
// Only public IDs or the active floor's validated geometry go into the fragment.
const WKEntry=(()=>{
 const site=(query={})=>{
   const params=new URLSearchParams(query)
   return '/#web'+(params.size?'?'+params:'')
 }
 const jump=(url,copy)=>'<a class="cloudJump" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+copy+' ↗</a>'
 function position(hash){
   const link=document.getElementById('cloudPlan')
   if(!link)return
   if(!hash.startsWith('#pick?')||hash.length>4800){link.removeAttribute('href');link.textContent='배치 파일을 저장해 주세요';return}
   link.href='/'+hash
   link.textContent=parts.length?'현재 층 3D로 열기 ↗':'빈 도면 3D로 열기 ↗'
 }
 function mount({route,page,d,article}){
   document.getElementById('cloudBar')?.remove()
   const main=document.getElementById('main')
   if(!main)return
   const bar=document.createElement('aside')
   bar.className='wrap cloudBar'
   bar.id='cloudBar'
   bar.setAttribute('aria-label','방문자 체험')
   const post=article?.id||(d?new URL(d.url).searchParams.get('idx'):'')
   const valid=/^[1-9]\d{1,9}$/.test(post)
   if(route==='home'){
     bar.innerHTML='<div><b>시험판</b><span>로그인 없이 공간을 고르고 도면에 아이템을 놓아보세요.</span></div><a class="cloudJump" href="#studio">팝업 기획실 체험 →</a>'
   }else if(route==='studio'){
     bar.innerHTML='<div><b>3D</b><span>공간 28곳에서 사진 합성, 조명과 렌더링을 체험해 보세요.</span></div>'+jump(site(),'공간 사진에 배치하기')
   }else if(route==='layout'){
     bar.innerHTML='<div><b>3D</b><span>현재 층의 배치를 새 탭에서 확인하세요. 변경사항은 별도 사본에 저장됩니다.</span></div><a id="cloudPlan" class="cloudJump" target="_blank" rel="noopener noreferrer">현재 층 3D로 열기 ↗</a>'
   }else if(page==='items'&&valid){
     bar.innerHTML='<div><b>3D</b><span>선택한 아이템을 공간 사진에 놓아보세요.</span></div><div><select aria-label="미리 볼 공간과 층"><option value="">기획실에서 공간 선택</option>'+Object.entries(locationsLab).map(([key,f])=>'<option value="'+key+'">'+esc(f.label)+'</option>').join('')+'</select>'+jump(site({post}),'이 아이템으로 열기')+'</div>'
     bar.querySelector('select').onchange=e=>{
       const floor=e.target.value
       bar.querySelector('a').href=site(floor?{post,space:locationsLab[floor].src,floor}:{post})
     }
   }else if(page==='space'&&valid||route==='maison'||route==='den'){
     const space=route==='maison'?locationsLab.a1.src:route==='den'?locationsLab.d1.src:post
     bar.innerHTML='<div><b>3D</b><span>공간 사진과 도면에서 직접 확인하세요.</span></div>'+jump(site({space}),'이 공간으로 열기')
   }else if(route==='space'||route==='items'){
     bar.innerHTML='<div><b>3D</b><span>공간과 아이템을 조합해 보세요.</span></div>'+jump(route==='items'?'/#items':site(),route==='items'?'대표 모델 80종 보기':'공간 사진에 배치하기')
   }else return
   main.before(bar)
 }
 return {mount,position}
})()
