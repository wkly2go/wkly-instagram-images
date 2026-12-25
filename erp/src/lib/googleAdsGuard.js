// 더위클리 광고비 한도 지키기 — 구글 애즈 › 도구 › 일괄 작업 › 스크립트에 붙여 넣고 '매시간'으로 예약
// 하는 일: 캠페인별 하루 비용을 인트라넷에 보내고, 승인한 총액이나 하루 한도에 닿으면 캠페인을 멈춘다. 예산 · 입찰 · 문구는 바꾸지 않는다.
var URL = '__URL__';
var KEY = '__KEY__';

function main() {
  var store = open_(), saved = store.get();
  var tz = AdsApp.currentAccount().getTimeZone();
  var today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  var r;
  try {
    // 처음에는 시작하는 날을 물어보고, 그날부터의 비용을 보낸다
    var hello = call_({ step: 'hello' });
    if (!hello.active) { store.set(null); return; }
    store.set({ start: hello.start, cap: hello.google_cap });
    r = call_({ step: 'report', days: days_(hello.start, today) });
  } catch (e) {
    console.log('인트라넷에 닿지 못했습니다: ' + e);
    // 닿지 못해도 구글 몫을 다 썼으면 스스로 멈춘다
    if (saved && total_(days_(saved.start, today)) >= saved.cap) pauseAll_();
    return;
  }
  var paused = r.stop ? pauseAll_() : [];
  var resumed = r.stop ? [] : set_(r.resume || [], 'ENABLED');
  // 마지막 멈춤은 켜진 것이 하나도 남지 않았을 때만 끝났다고 알린다
  if (r.stop || resumed.length) call_({ step: 'done', paused: paused, resumed: resumed, final: !!r.final && enabled_().length === 0 });
}

function days_(start, today) {
  var out = [], it = AdsApp.search("SELECT campaign.id, campaign.name, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign WHERE segments.date BETWEEN '" + start + "' AND '" + today + "' AND metrics.cost_micros > 0");
  while (it.hasNext()) {
    var x = it.next();
    out.push({ date: x.segments.date, id: String(x.campaign.id), name: x.campaign.name, impressions: Number(x.metrics.impressions || 0), clicks: Number(x.metrics.clicks || 0), cost: Number(x.metrics.costMicros || 0) / 1e6, conversions: Number(x.metrics.conversions || 0) });
  }
  return out;
}
function total_(days) { return days.reduce(function (n, d) { return n + d.cost; }, 0); }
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
function call_(body) {
  body.action = 'google';
  var r = UrlFetchApp.fetch(URL, { method: 'post', contentType: 'application/json', headers: { 'x-ad-key': KEY }, payload: JSON.stringify(body), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('응답 ' + r.getResponseCode());
  return JSON.parse(r.getContentText());
}
function open_() {
  try {
    var p = PropertiesService.getScriptProperties();
    return { get: function () { return JSON.parse(p.getProperty('trial') || 'null'); }, set: function (v) { p.setProperty('trial', JSON.stringify(v)); } };
  } catch (e) { return { get: function () { return null; }, set: function () {} }; }
}
