// 아트리어 구글 광고 수치 보내기 — 아트리어 구글 애즈 › 도구 › 일괄 작업 › 스크립트에 붙여 넣고 '매시간'으로 예약
// 하는 일: 최근 90일의 캠페인별 하루 비용 · 노출 · 클릭 · 전환을 인트라넷에 보낸다. 광고는 켜거나 끄거나 바꾸지 않는다.
var URL = '__URL__';
var KEY = '__KEY__';

function main() {
  var account = AdsApp.currentAccount(), tz = account.getTimeZone(), now = new Date();
  var today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var from = Utilities.formatDate(new Date(now.getTime() - 90 * 86400000), tz, 'yyyy-MM-dd');
  var days = [], it = AdsApp.search("SELECT campaign.id, campaign.name, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign WHERE segments.date BETWEEN '" + from + "' AND '" + today + "' AND metrics.impressions > 0");
  while (it.hasNext()) {
    var x = it.next();
    days.push({ date: x.segments.date, id: String(x.campaign.id), name: x.campaign.name, impressions: Number(x.metrics.impressions || 0), clicks: Number(x.metrics.clicks || 0), cost: Number(x.metrics.costMicros || 0) / 1e6, conversions: Number(x.metrics.conversions || 0) });
  }
  var r = UrlFetchApp.fetch(URL, { method: 'post', contentType: 'application/json', headers: { 'x-ad-key': KEY }, payload: JSON.stringify({ account: account.getCustomerId(), days: days }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('인트라넷이 받지 못했습니다 (' + r.getResponseCode() + '): ' + r.getContentText());
  console.log(days.length + '줄을 보냈습니다.');
}
