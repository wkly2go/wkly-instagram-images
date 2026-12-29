// Offline Chromium tests. No changes to public scan inputs or classification.
// From site-check after npm ci: node --test wk-public-repairs.test.cjs
const {before, after, test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {chromium} = require('playwright-core');
const patch = path.resolve(__dirname, '../erp/supabase/homepage/wk-public-repairs.js');
const origin = 'https://www.thewklyn.com';
const oldPoster = 'https://popply.co.kr/_next/image?url=https%3A%2F%2Fd8nffddmkwqeq.cloudfront.net%2Fstore%2F7b92a48a%252C8c5f%252C4648%252C8ff9%252Cb7e3c90738bd&w=3840&q=75';
const poster = 'https://cdn.imweb.me/upload/S2026012182920f2481b27/52646ec28464f.jpg';
const thumb = 'https://origin.bgf.co.kr/assets/upload/image/editor/20260915081908811059534.jpg';
const coffee = 'https://about.starbucks.com/uploads/2023/12/SBX20240103-PersonalCup-FeatureHorizontal.jpg';
let browser;
before(async () => {
  browser = await chromium.launch(process.env.CHROME_BIN ?
    {executablePath:process.env.CHROME_BIN} : {channel:'chrome'});
});
after(async () => browser?.close());

async function open(t, route, {width=360, html='', status=()=>404, active=true}={}) {
  const page = await browser.newPage({viewport:{width,height:780}});
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  const requests = [];
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', async request => {
    const url = request.request().url();
    if (url === origin + route) return request.fulfill({contentType:'text/html;charset=utf-8',
      body:'<!doctype html><script id="wk-mobile-recovery-v1">window.__wkMobileRecovery='+active+'</script><body>'+html});
    requests.push(url);
    const code = status(url, requests.filter(u => u === url).length);
    return request.fulfill({status:code, contentType:'image/svg+xml', headers:{'Cache-Control':'no-store'},
      body:code === 200 ? '<svg xmlns="http://www.w3.org/2000/svg" width="33" height="44"/>' : ''});
  });
  await page.goto(origin + route);
  await page.addScriptTag({path:patch});
  await page.addScriptTag({path:patch});
  t.after(() => assert.deepEqual(errors, []));
  return {page,requests};
}

const article = '/trend?ln=en&post=174929713';
const slide = '<div id="wkln"><div class="wkln-car"><img alt="Slide 3" src="'+oldPoster+'"></div></div>';
test('a late poster failure loads the Korean original once and preserves the slide', async t => {
  const {page, requests} = await open(t, article, {status:url => url === poster ? 200 : 400});
  await page.evaluate(html => {document.body.innerHTML=html}, slide);
  await page.waitForSelector('[data-wk-media="original-poster"]');
  assert.deepEqual(requests,[oldPoster,poster]);
  assert.equal(await page.locator('img').getAttribute('alt'),'Slide 3');
  assert.equal(await page.locator('img').evaluate(img=>img.naturalWidth),33);
  assert.equal(await page.locator('#wk-public-repairs').count(),1);
});
test('a second failure stays visible and no recovery is reported', async t => {
  const {page,requests} = await open(t,article,{html:slide});
  await page.waitForFunction(u=>document.images[0].src===u && document.images[0].complete,poster);
  assert.deepEqual(requests,[oldPoster,poster]);
  assert.equal(await page.locator('[data-wk-media]').count(),0);
  assert.equal(await page.locator('img').count(),1);
  assert.equal(await page.locator('#wk-mobile-recovery-v1').getAttribute('data-image-restored'),null);
});
test('missing secondary photo leaves a full readable link, not a recovered image',async t=>{
  const card = id => '<a class="wkln-card" href="/trend?ln=ja&post='+id+'"><div class="ph"><img src="'+thumb+'"></div><div class="tx"><div class="nm">Book marks</div><div>2026</div></div></a>';
  const {page} = await open(t,'/trend?ln=ja&post=174916500',{
    html:'<div id="wkln"><div class="wkln-grid">'+card(174917063)+card(123)+'</div></div>'
  });
  assert.equal(await page.locator('a[data-wk-media="text-only"]').count(),1);
  assert.equal(await page.locator('a').first().getAttribute('href'),'/trend?ln=ja&post=174917063');
  assert.equal(await page.locator('a').first().textContent(),'Book marks2026');
  assert.equal(await page.locator('a').last().locator('img').count(),1);
  assert.equal(await page.locator('#wk-mobile-recovery-v1').getAttribute('data-image-restored'),null);
});
test('a related report preserves its own main image and the full text link if the thumbnail fails',async t=>{
  const html = '<div id="wkln"><div class="wkln-car"><img src="'+oldPoster+'"></div>'+
    '<div class="wkln-grid"><a class="wkln-card" href="/trend?ln=zh-tw&post=174917063">'+
    '<div class="ph"><img src="'+thumb+'"></div><div class="tx"><div class="nm">書籤麵包</div></div></a></div></div>';
  const {page,requests}=await open(t,'/trend?ln=zh-tw&post=172244084',{html});
  await page.locator('a[data-wk-media="text-only"]').waitFor();
  assert.equal(await page.locator('a').innerText(),'書籤麵包');
  assert.equal(await page.locator('.wkln-car img').getAttribute('src'),oldPoster);
  assert.ok(!requests.includes(poster));
});

test('a thumbnail error before expanding a related story preserves the disclosure and link',async t=>{
  const href='/trend?ln=en&post=174917063';
  const html='<div id="wkln"><div class="wkln-grid"><a class="wkln-card" data-w3-fold hidden="until-found" href="'+href+'">'+
    '<div class="ph"><img src="'+thumb+'"></div><div class="tx"><div class="nm">Related title</div></div></a></div>'+
    '<div class="wkln-car" hidden><img src="'+oldPoster+'"></div></div>';
  const {page,requests}=await open(t,article,{html});
  const link=page.locator('a');
  assert.equal(await link.getAttribute('hidden'),'until-found');
  assert.equal(await link.getAttribute('href'),href);
  assert.equal(await link.getAttribute('data-wk-media'),'text-only');
  assert.equal(await link.locator('img').count(),0);
  await link.evaluate(a=>a.removeAttribute('hidden'));
  assert.equal(await link.innerText(),'Related title');
  assert.ok(!requests.includes(poster));
});

test('a transient article failure gets a single retry, not an endless loop',async t=>{
  const {page,requests} = await open(t,'/trend/?bmode=view&idx=174916500',{
    html:'<div class="board_txt_area"><img src="'+coffee+'"></div>',status:(_,n)=>n===2?200:503
  });
  await page.waitForSelector('[data-wk-media="retry-loaded"]');
  assert.deepEqual(requests,[coffee,coffee]);
});
test('a persistent error is bounded and navigation cancels stale work',async t=>{
  const html='<div class="board_txt_area"><img src="'+coffee+'"></div>';
  const a=await open(t,'/trend/?bmode=view&idx=174916500',{html});
  const b=await open(t,'/trend/?bmode=view&idx=174916500',{html});
  await b.page.evaluate(()=>history.replaceState(null,'','/trend'));
  await a.page.waitForTimeout(1900);
  assert.deepEqual(a.requests,[coffee,coffee]);
  assert.deepEqual(b.requests,[coffee]);
  assert.equal(await a.page.locator('[data-wk-media]').count(),0);
});
test('the repair does not take over a picture, an error handler or a changed URL',async t=>{
  const html=slide.replace('<img','<img onerror="void 0"')+
    '<div id="outside"><img src="'+oldPoster+'"></div>';
  const {page,requests}=await open(t,article,{html});
  await page.evaluate(src=>{
    const holder=document.querySelector('.wkln-car');
    const picture=document.createElement('picture');
    const image=new Image();
    picture.append(image);
    holder.append(picture);
    image.src=src;
    const other=new Image();
    holder.append(other);
    other.src=src+'&extra=1';
  },oldPoster);
  await page.waitForFunction(()=>Array.from(document.images).every(e=>e.complete));
  assert.ok(!requests.includes(poster));
  assert.equal(await page.locator('[data-wk-media]').count(),0);
});
test('healthy images, PC articles, previews, disabled guards and other articles stay untouched',async t=>{
  for(const [url,options] of [[article,{status:()=>200}],[article,{width:1366}],
      [article+'&mode=edit',{}], [article,{active:false}], ['/trend?ln=en&post=111',{}],
      ['/trend?ln=en&post=174929713&post=111',{}]]) {
    const {page,requests}=await open(t,url,{html:slide,...options});
    await page.waitForTimeout(60);
    assert.deepEqual(requests,[oldPoster]);
    assert.equal(await page.locator('img').getAttribute('src'),oldPoster);
  }
});
test('long home event titles wrap beside the subscription button on desktop only',async t=>{
  const title='현대백화점 무역센터점 크리스마스 - Christmas in New York City →';
  const {page,requests}=await open(t,'/',{width:1366,html:`
    <meta charset="utf-8">
    <style>
      .wk-pillg{display:flex;gap:8px;align-items:center}
      .wk-urgent{display:flex;align-items:center;gap:8px;box-sizing:border-box;
        font:800 14px/1.2 sans-serif;white-space:nowrap;padding:7px 14px 7px 10px;
        border:1px solid;flex:0 0 423px;overflow:hidden!important}
      .wk-urgent i{flex:none;width:9px;height:9px}
      .wk-urgent b{white-space:nowrap;padding:1px 7px}
      @media (max-width:991px) {
        .wk-urgent{display:block;flex:1;min-width:0;text-overflow:ellipsis}
      }
    </style>
    <div id="wkv2"><section class="c-hero">
      <span class="wk-pillg">
        <a href="#event" class="wk-urgent"><i></i><b>D-2 종료</b>${title}</a>
        <button class="wk-sub-btn">구독</button>
      </span><h1>팝업</h1>
    </section></div>`});
  await page.setViewportSize({width:1366,height:900});
  const badge=page.locator('.wk-urgent');
  assert.equal(await page.locator('#wk-public-repairs').count(),1);
  const measure=disabled=>badge.evaluate((a,disabled)=>{
    const sheet=document.getElementById('wk-public-repairs').sheet;
    sheet.disabled=disabled;
    const r=a.getBoundingClientRect(), range=document.createRange();
    range.selectNodeContents(a.lastChild);
    const lines=[...range.getClientRects()];
    return {
      fits:lines.every(l=>l.left>=r.left && l.right<=r.right && l.top>=r.top && l.bottom<=r.bottom),
      clear:r.right<document.querySelector('.wk-sub-btn').getBoundingClientRect().left &&
        r.bottom<=document.querySelector('h1').getBoundingClientRect().top,
      overflow:a.scrollWidth-a.clientWidth, lines:lines.length,
      wrap:getComputedStyle(a).whiteSpace, height:r.height, width:r.width
    };
  },disabled);
  const before=await measure(true);
  assert.ok(!before.fits && before.overflow>4);
  const after=await measure(false);
  assert.ok(after.fits && after.clear && after.lines>1);
  assert.equal(after.overflow,0);
  assert.equal(after.width,before.width);
  assert.equal(await badge.evaluate(a=>a.lastChild.data),title);
  assert.equal(await badge.getAttribute('href'),'#event');
  for(const width of [360,767,991]) {
    await page.setViewportSize({width,height:780});
    const original=await measure(true);
    assert.equal(original.wrap,'nowrap');
    assert.deepEqual(await measure(false),original);
  }
  assert.deepEqual(requests,[]);
});
test('non-public board parameters leave the page unchanged',async t=>{
  for(const query of ['popup=xx','popup=1&mode=edit','popup=1&popup=2','bmode=view&idx=123']){
    const {page}=await open(t,'/POPUP-ITEMS/?'+query);
    assert.equal(await page.locator('#wk-public-repairs').count(),0);
  }
});

for(const route of ['/POPUP-ITEMS','/POPUP-ITEMS/?popup=175634372']){
test('preserve tap targets and contain the PC shine on '+route,async t=>{
  const {page}=await open(t,route,{html:`
    <style>.wi-card{display:block;position:relative;width:144px;height:180px;overflow:hidden}
    .wi-add{position:absolute;top:6px;right:6px;rotate:-4deg;width:58px;height:32px}
    .wi-add::before{content:"";position:absolute;inset:-10px}
    html body .wi-bar .wi-bt{position:relative;width:98%;overflow:hidden}
    html body .wi-bar .wi-bt::after{content:"";position:absolute;left:115%;width:22%;top:0;bottom:0;animation:oldShine 4s infinite}
    </style>
    <div id="wki"><div class="wi-rg"><a class="wi-card" href="#view"><button class="wi-add">+ 보드</button></a></div></div>
    <div class="wi-bar"><button class="wi-bt">기획 보드</button></div>`});
  for (const width of [320,360,390,767]) {
    await page.setViewportSize({width,height:780});
    assert.equal(await page.locator('.wi-card').evaluate(a=>a.scrollWidth-a.clientWidth),0);
    assert.equal(await page.locator('.wi-add').evaluate(b=>getComputedStyle(b,'::before').right),'-10px');
    assert.equal(await page.locator('.wi-add').evaluate(b=>{
      const r=b.getBoundingClientRect();
      return document.elementFromPoint(r.right+4,r.top+r.height/2)===b;
    }),true);
  }
  await page.setViewportSize({width:1366,height:900});
  assert.equal(await page.locator('.wi-bt').evaluate(b=>b.scrollWidth-b.clientWidth),0);
  assert.equal(await page.locator('.wi-add').evaluate(b=>getComputedStyle(b).right),'6px');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('.wi-bt').evaluate(b=>getComputedStyle(b,'::after').animationName),'none');
});
}
