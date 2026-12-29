// Load once after wk-mobile-recovery-v1. No network calls other than the
// allowlisted image repairs below. No changes to the audit or its counters.
(() => {
  'use strict';
  const page = new URL(location.href);
  const path = page.pathname.replace(/\/+$/, '').toLowerCase();
  const query = page.searchParams;
  const id = 'wk-public-repairs';
  if (window !== window.top || page.origin !== 'https://www.thewklyn.com' ||
      !window.__wkMobileRecovery || document.getElementById(id) ||
      [...query.keys()].some(k => query.getAll(k).length !== 1)) return;

  const home = page.pathname === '/' && !page.search;
  // A shared popup opens on top of the same board, with the same controls.
  const list = path === '/popup-items' && (!page.search ||
    (query.size === 1 && /^[1-9]\d*$/.test(query.get('popup') || '')));
  const lang = query.get('ln');
  const translated = ['en', 'ja', 'zh-cn', 'zh-tw'].includes(lang) &&
    query.has('post') && query.size === 2;
  const korean = query.get('bmode') === 'view' && query.has('idx') && query.size === 2;
  const article = query.get(translated ? 'post' : 'idx');
  // Each of these translated reports links to the same related article.
  // Recheck the actual card URL, failed image and title in textCard too.
  const relatedReports = ['174916500', '174929713', '176112259', '175510247',
    '172244084', '172131700', '172136760'];
  const trend = path === '/trend' && (
    (translated && relatedReports.includes(article)) ||
    (korean && article === '174916500')
  );
  if (!home && !list && !trend) return;

  const style = document.createElement('style');
  style.id = id;
  document.head.appendChild(style);
  if (home) {
    // The desktop layout reserves a fixed width beside the subscription
    // button. Let the event title wrap while keeping the deadline intact.
    style.textContent = `
      @media screen and (min-width:992px) {
        #wkv2 .c-hero .wk-pillg > a.wk-urgent {
          white-space:normal !important;
          overflow-wrap:anywhere;
          height:auto !important;
        }
        #wkv2 .c-hero .wk-pillg > a.wk-urgent > b { flex:none }
      }`;
    return;
  }
  if (list) {
    // The rotated board button has a 10px hit extension. Leave it intact.
    // Paint the shine inside a stationary box instead of sliding that box
    // beyond the bar. Keep the original duration and reduced-motion setting.
    style.textContent = `
      @media screen and (max-width:767px) {
        #wki .wi-rg > a.wi-card > button.wi-add { right:16px; top:16px }
      }
      @media screen and (min-width:768px) {
        html body:has(#wki) .wi-bar .wi-bt::after {
          left:0; width:100%; transform:none;
          background-size:22% 100%; background-repeat:no-repeat;
          background-position:-39% 0; animation-name:wkBoardShine;
        }
        @keyframes wkBoardShine {
          0% { background-position:-39% 0 }
          40%,100% { background-position:148% 0 }
        }
      }
      @media (prefers-reduced-motion:reduce) {
        html body:has(#wki) .wi-bar .wi-bt::after { animation:none }
      }`;
    return;
  }

  const mobile = matchMedia('screen and (max-width:767px)');
  const current = () => mobile.matches && location.origin === page.origin &&
    location.pathname === page.pathname && location.search === page.search;
  const oldPoster = 'https://popply.co.kr/_next/image?url=https%3A%2F%2Fd8nffddmkwqeq.cloudfront.net%2Fstore%2F7b92a48a%252C8c5f%252C4648%252C8ff9%252Cb7e3c90738bd&w=3840&q=75';
  // Same poster in the Korean article and its image metadata, third slide.
  const poster = 'https://cdn.imweb.me/upload/S2026012182920f2481b27/52646ec28464f.jpg';
  const thumbnail = 'https://origin.bgf.co.kr/assets/upload/image/editor/20260915081908811059534.jpg';
  const originals = new Set([
    'https://about.starbucks.com/uploads/2023/12/SBX20240103-PersonalCup-FeatureHorizontal.jpg',
    'https://about.starbucks.com/uploads/2023/12/SBX20240104-PersonalCup-US_DT.gif',
    'https://www.ikea.com/images/frakta-bag-with-personalised-initials-in-yellow-0bb6f902d2f622d1c879a26543af9bb0.jpg?imbypass=true'
  ]);
  const attempted = new WeakSet();
  // wk-read-all can fold a related link before its thumbnail finishes loading.
  // Only the matching text fallback may run in that folded link. Keep it
  // collapsed and never start a hidden image request.
  const usable = img => current() && img.isConnected && !img.onerror &&
    !img.closest('picture,form,dialog,[contenteditable]') &&
    (!img.closest('[hidden]') || (translated && img.src === thumbnail &&
      img.closest('[hidden]').matches('a.wkln-card[data-w3-fold][hidden="until-found"]') &&
      !img.closest('[hidden]').parentElement?.closest('[hidden]'))) &&
    !img.matches('[srcset],[onerror]') && (!img.currentSrc || img.currentSrc === img.src);

  // Keep the real link, full translated title and date if this secondary
  // thumbnail fails. This is a text card, never a recovered photograph.
  style.textContent = `
    #wkln .wkln-card[data-wk-media="text-only"] .tx {
      flex:1; display:flex; flex-direction:column; justify-content:center;
      overflow-wrap:anywhere; background:#f3f3f3
    }
    #wkln .wkln-card[data-wk-media="text-only"] .nm {
      display:block; overflow:visible; -webkit-line-clamp:unset
    }`;
  function textCard(img) {
    const card = img.closest('#wkln .wkln-grid a.wkln-card');
    const photo = img.parentElement;
    if (!card || card.href !== page.origin + '/trend?ln=' + lang + '&post=174917063' ||
        !photo.matches('.ph') || photo.childElementCount !== 1 ||
        !card.querySelector('.tx .nm')?.textContent.trim()) return;
    card.dataset.wkMedia = 'text-only';
    photo.remove();
  }

  function repair(img) {
    if (!(img instanceof HTMLImageElement) || attempted.has(img) ||
        !img.complete || img.naturalWidth || !img.getAttribute('src') || !usable(img)) return;
    const src = img.src;
    if (translated && src === thumbnail) return textCard(img);
    const replace = translated && article === '174929713' && src === oldPoster &&
      img.matches('#wkln .wkln-car > img');
    const retry = article === '174916500' && originals.has(src) &&
      img.closest(translated ? '#wkln .wkln-car, #wkln .wkln-photo' : '.board_txt_area');
    if (!replace && !retry) return;

    attempted.add(img);
    const target = replace ? poster : src;
    function load() {
      if (!usable(img) || img.src !== src || !img.complete || img.naturalWidth ||
          !navigator.onLine) return;
      const done = () => {
        img.removeEventListener('load', done);
        img.removeEventListener('error', done);
        if (usable(img) && img.src === target && img.currentSrc === target &&
            img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
          img.dataset.wkMedia = replace ? 'original-poster' : 'retry-loaded';
        }
      };
      img.addEventListener('load', done);
      img.addEventListener('error', done);
      img.src = target;
    }
    // Let the original error finish dispatching to the target before
    // registering listeners for the replacement request.
    setTimeout(load, replace ? 0 : 850);
  }

  function scan() {
    if (!current()) return;
    document.querySelectorAll(translated ? '#wkln img' : '.board_txt_area img').forEach(repair);
  }
  document.addEventListener('error', event => repair(event.target), true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan, {once:true});
  else scan();
  mobile.addEventListener('change', scan);
  window.addEventListener('pageshow', scan);
})();
