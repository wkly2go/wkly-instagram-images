/* 문의하기 쪽 맨 위를 매거진과 비즈니스 두 칸으로. 단추는 wk-plan 이 만든 것을 그대로 옮겨 씀(양식 열기 · 종류 고르기 · 기록이 그대로 이어짐) */
function(D){var H=D.querySelector('#wkz-a .hero');if(!H||H.classList.contains('wq'))return !!H;
var k=function(x){return H.querySelector('[data-kd="'+x+'"]')},A={};['대행','대관','홍보','기사','크루'].forEach(function(x){A[x]=k(x)});if(!A['대관']||!A['기사'])return false;
var qs=H.querySelector('.qs'),qk=H.querySelector('.qk'),el=function(t,c,h){var e=D.createElement(t);e.className=c;if(h)e.innerHTML=h;return e},
tx=function(t,s,e){return '<span class="wq-t"><b>'+t+(e?'<em>'+e+'</em>':'')+'</b><small>'+s+'</small></span>'},
m=el('section','wq-p m','<div class="wq-h"><h2>매거진</h2><p>더위클리가 소개할 팝업과 취재거리를 보내는 곳입니다.</p></div>'),
b=el('section','wq-p b','<div class="wq-h"><h2>비즈니스</h2><p>팝업을 여는 일을 맡기는 유료 서비스입니다. 상담은 무료입니다.</p></div>'),
sc=el('a','wq-l','<i>1</i>'+tx('팝업 제보·일정 등록','팝업 이름, 기간, 주소와 키비주얼을 보내시면 확인 후 목록과 지도에 올립니다.','무료')+'<s aria-hidden="true">→</s>'),
g=el('div','wq-g'),set=function(x,c,h){var e=A[x];e.className=c;e.innerHTML=h;return e};
m.id='magazine';b.id='business';sc.href='/schedule#add';
m.appendChild(sc);m.appendChild(set('기사','wq-l','<i>2</i>'+tx('인터뷰·취재 제안','브랜드 담당자 인터뷰와 공간 취재를 제안합니다. 기사로 실을지는 편집팀이 정합니다.')+'<s aria-hidden="true">→</s>'));
[['대관','공간 대관','지역, 면적, 기간에 맞는 공간을 추리고 답사에 동행합니다.'],['대행','기획·설계·시공','공간 구성과 3D 시안부터 제작, 시공, 철거까지 맡습니다.'],['홍보','홍보·광고','오픈 전 홍보 게시물과 인스타그램 광고를 운영합니다.']].forEach(function(r){b.appendChild(set(r[0],'wq-r',tx(r[1],r[2])+'<span class="go">상담하기</span>'))});
g.appendChild(m);g.appendChild(b);H.appendChild(g);qs.classList.add('wq-e');H.appendChild(qs);if(qk)qk.remove();
H.classList.add('wq');D.body.classList.add('wq-on');
var p=H.querySelector('h1+p');if(p)p.textContent='알리고 싶은 팝업은 매거진에, 맡기고 싶은 일은 비즈니스에 남겨 주세요.';return true}
