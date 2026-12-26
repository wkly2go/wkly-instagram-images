// 추가한 파일 (AGPL-3.0): 열린 문서의 바뀐 횟수가 달라질 때마다 인트라넷에 알린다
(function () {
  var last = null
  var to = new URLSearchParams(location.search).get('embedOrigin') || location.origin
  setInterval(function () {
    try {
      var f = document.querySelector('iframe'), w = f && f.contentWindow, H = w && w.AscCommon && w.AscCommon.History
      if (!H || !H.Points) { last = null; return }
      var n = 0
      for (var i = 0; i <= H.Index; i++) n += ((H.Points[i] && H.Points[i].Items) || []).length
      if (last !== null && n !== last) parent.postMessage({ type: 'document:revision', payload: { revision: n } }, to)
      last = n
    } catch (e) { /* 문서를 바꾸는 중 */ }
  }, 500)
})()
