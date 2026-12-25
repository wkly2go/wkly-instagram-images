// 더위클리 광고비 한도 지키기 — 구글 애즈 › 도구 › 일괄 작업 › 스크립트에 넣고 '매시간'으로 예약 (열쇠 없음)
// 하는 일: 캠페인별 하루 비용을 회사 드라이브의 시트에 적고(인트라넷이 거기서 읽음), 승인한 한도에 닿았는지 인트라넷에 물어 켜진 캠페인을 멈춘다. 예산 · 입찰 · 문구는 바꾸지 않는다.
var SHEET = '__SHEET__';
var URL = '__URL__';
var START = '__START__', END = '__END__', CAP = Number('__CAP__'); // 인트라넷에 닿지 못할 때 스스로 지키는 기간과 구글 몫(부가세 전)

function main() {
  var tz = AdsApp.currentAccount().getTimeZone(), now = new Date(), today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var sheet = SpreadsheetApp.openById(SHEET).getSheets()[0], memo = {}, s;
  try { memo = JSON.parse(sheet.getRange(1, 5).getValue() || '{}'); } catch (e) { console.log('앞서 적은 기록이 없습니다.'); }
  var mine = memo.paused || [], days = days_(START, today);
  write_(sheet, now, days, memo);
  try { s = state_(); memo.on = memo.on || s.active; } catch (e) { console.log('인트라넷에 닿지 못했습니다: ' + e); s = { active: true, stop: false, resume: false }; }
  // 집행안이 끝났거나 멈춤: 켜진 것을 한 번 모두 멈추고 손을 뗀다(그 뒤 따로 켠 광고는 건드리지 않음)
  if (!s.active) { if (memo.on) { pauseAll_(); mine = []; memo.on = enabled_().length > 0; } }
  else if (s.stop || today > END || total_(days) >= CAP) mine = mine.concat(pauseAll_());
  // 다시 켜는 것은 이 스크립트가 멈춘 것만
  else if (s.resume && mine.length) { var back = set_(mine, 'ENABLED'); mine = mine.filter(function (id) { return back.indexOf(id) < 0; }); }
  memo.paused = mine;
  write_(sheet, now, days, memo);
  console.log(days.length + '줄을 적었습니다. ' + JSON.stringify(s));
}

function days_(start, today) {
  var out = [], it = AdsApp.search("SELECT campaign.id, campaign.name, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign WHERE segments.date BETWEEN '" + (start < today ? start : today) + "' AND '" + today + "' AND metrics.impressions > 0");
  while (it.hasNext()) {
    var x = it.next(), m = x.metrics;
    out.push([x.segments.date, x.campaign.id, x.campaign.name, m.impressions || 0, m.clicks || 0, Number(m.costMicros || 0) / 1e6, m.conversions || 0].map(String));
  }
  return out;
}
function total_(days) { return days.reduce(function (n, d) { return n + (d[0] >= START ? Number(d[5]) : 0); }, 0); }
// 첫 줄: 표식 · 계정 · 적은 때 · 줄 수(쓰다 만 시트를 읽지 않게) · 이 스크립트의 기억
function write_(sheet, now, days, memo) {
  var rows = [['wkly-ads-1', AdsApp.currentAccount().getCustomerId(), now.toISOString(), String(days.length), JSON.stringify(memo), '', '']].concat(days);
  if (sheet.getMaxRows() < rows.length) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length - sheet.getMaxRows());
  sheet.getRange(1, 1, rows.length, 7).setNumberFormat('@').setValues(rows);
}
function enabled_() {
  var out = [], it = AdsApp.search("SELECT campaign.id FROM campaign WHERE campaign.status = 'ENABLED'");
  while (it.hasNext()) out.push(String(it.next().campaign.id));
  return out;
}
function pauseAll_() { return set_(enabled_(), 'PAUSED'); }
function set_(ids, status) {
  var customer = AdsApp.currentAccount().getCustomerId().replace(/-/g, '');
  return ids.filter(function (id) {
    var m = AdsApp.mutate({ campaignOperation: { update: { resourceName: 'customers/' + customer + '/campaigns/' + id, status: status }, updateMask: 'status' } });
    if (!m.isSuccessful()) console.log(id + ' 바꾸지 못함: ' + m.getErrorMessages().join(' '));
    return m.isSuccessful();
  });
}
// 멈출지만 묻는다 — 보내는 숫자도, 받는 숫자도 없음
function state_() {
  var r = UrlFetchApp.fetch(URL, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ action: 'google_state' }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('응답 ' + r.getResponseCode());
  return JSON.parse(r.getContentText());
}
