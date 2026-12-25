// 아트리어 구글 광고 수치 적어 두기 — 아트리어 구글 애즈 › 도구 › 일괄 작업 › 스크립트에 넣고 '매시간'으로 예약
// 하는 일: 최근 90일의 캠페인별 하루 비용 · 노출 · 클릭 · 전환을 회사 드라이브의 시트에 적는다(인트라넷이 거기서 읽음). 광고는 켜거나 끄거나 바꾸지 않는다.
var SHEET = '__SHEET__';

function main() {
  var account = AdsApp.currentAccount(), tz = account.getTimeZone(), now = new Date();
  var today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var from = Utilities.formatDate(new Date(now.getTime() - 90 * 86400000), tz, 'yyyy-MM-dd');
  var days = [], it = AdsApp.search("SELECT campaign.id, campaign.name, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign WHERE segments.date BETWEEN '" + from + "' AND '" + today + "' AND metrics.impressions > 0");
  while (it.hasNext()) {
    var x = it.next(), m = x.metrics;
    days.push([x.segments.date, x.campaign.id, x.campaign.name, m.impressions || 0, m.clicks || 0, Number(m.costMicros || 0) / 1e6, m.conversions || 0].map(String));
  }
  // 첫 줄에 줄 수를 적어, 인트라넷이 쓰다 만 시트를 읽지 않게 한다
  var rows = [['wkly-ads-1', account.getCustomerId(), now.toISOString(), String(days.length), '', '', '']].concat(days);
  var sheet = SpreadsheetApp.openById(SHEET).getSheets()[0];
  if (sheet.getMaxRows() < rows.length) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length - sheet.getMaxRows());
  sheet.getRange(1, 1, rows.length, 7).setNumberFormat('@').setValues(rows);
  console.log(days.length + '줄을 적었습니다.');
}
