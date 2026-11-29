const STATUS_HISTORY = 'https://raw.githubusercontent.com/ledinhduy281/daily-learning-heart-admin/main/history.json';
const ADMIN_PAGE = 'https://ledinhduy281.github.io/daily-learning-heart-admin/';

function countUsage_(rows, day) {
  const totals = {dau:0, wau:0, mau:0, fresh:0, returning:0};
  for (const [,first,last,raw] of rows) {
    if (!Number.isInteger(first) || !Number.isInteger(last) || first > last || last > day) continue;
    let days;
    try { days = JSON.parse(raw); } catch (_) { continue; }
    if (!Array.isArray(days) || !days.includes(last)) continue;
    if (last > day-30) totals.mau++;
    if (last > day-7) totals.wau++;
    if (last !== day) continue;
    totals.dau++;
    if (first === day) totals.fresh++;
    else totals.returning++;
  }
  return totals;
}

function doGet() {
  const date = Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd');
  const day = Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
  const id = PropertiesService.getScriptProperties().getProperty('USAGE_SHEET_ID');
  const sheet = id && SpreadsheetApp.openById(id).getSheetByName('Usage');
  if (!sheet || !sheet.getLastRow()) return HtmlService.createHtmlOutput('Chưa cấu hình trang số liệu. / Usage is not configured.');
  const count = sheet.getLastRow()-1;
  const totals = countUsage_(count ? sheet.getRange(2,1,count,4).getValues() : [],day);
  const rows = [
    ['Hoạt động hôm nay / DAU',totals.dau],['Hoạt động 7 ngày / WAU',totals.wau],['Hoạt động 30 ngày / MAU',totals.mau],
    ['Thiết bị mới hôm nay / New today',totals.fresh],['Quay lại hôm nay / Returning today',totals.returning]
  ].map(([name,value]) => '<dt>'+name+'</dt><dd>'+value+'</dd>').join('');
  return HtmlService.createHtmlOutput('<!doctype html><html lang="vi"><meta charset="utf-8"><title>Sử dụng · Daily Learning Heart</title>' +
    '<style>body{margin:24px auto;max-width:560px;padding:0 16px;font:16px/1.5 system-ui;color:#123031}dl{display:grid;grid-template-columns:1fr auto;gap:12px}dd{margin:0;font-weight:bold}</style>' +
    '<h1>Số liệu sử dụng</h1><p>'+date+' · Giờ Việt Nam</p><dl>'+rows+'</dl><p>Đo ẩn danh mặc định khi dùng app online; có thể tắt trong hồ sơ. Số liệu đếm trình duyệt, không phải số người.</p>' +
    '<a href="'+ADMIN_PAGE+'" target="_top">Trang trạng thái công khai</a></html>').addMetaTag('viewport','width=device-width, initial-scale=1');
}

function pendingAlerts_(history, today, previous, sent) {
  return [previous,today].flatMap(date => ['lesson','evidence'].filter(kind =>
    history.days?.[date]?.[kind]?.slo === 'missed' && !sent[date+':'+kind]
  ).map(kind => ({date,kind,key:date+':'+kind})));
}

function checkSloAlerts() {
  const now = new Date();
  const tz = 'Asia/Ho_Chi_Minh';
  const hour = Number(Utilities.formatDate(now,tz,'HH'));
  if (hour < 8 || hour > 22) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const props = PropertiesService.getScriptProperties();
    const email = props.getProperty('ALERT_EMAIL');
    if (!email) throw new Error('Set ALERT_EMAIL.');
    const response = UrlFetchApp.fetch(STATUS_HISTORY+'?t='+now.getTime(),{muteHttpExceptions:true});
    if (response.getResponseCode() !== 200) throw new Error('Admin history unavailable.');
    const today = Utilities.formatDate(now,tz,'yyyy-MM-dd');
    const previous = Utilities.formatDate(new Date(now.getTime()-86400000),tz,'yyyy-MM-dd');
    const sent = JSON.parse(props.getProperty('SLO_ALERT_SENT') || '{}');
    const pending = pendingAlerts_(JSON.parse(response.getContentText()),today,previous,sent);
    if (!pending.length || MailApp.getRemainingDailyQuota() <= 0) return;
    MailApp.sendEmail(email,'Daily Learning Heart: Trễ SLO',
      pending.map(({date,kind}) => date+' · '+(kind === 'lesson' ? 'Bài học: 07:30' : 'Evidence: 10:00')+' (giờ VN)').join('\n')+'\n\n'+ADMIN_PAGE);
    for (const {key} of pending) sent[key] = true;
    props.setProperty('SLO_ALERT_SENT',JSON.stringify(Object.fromEntries(Object.entries(sent).filter(([key]) => key.slice(0,10) >= previous))));
  } finally {
    lock.releaseLock();
  }
}

function installSloAlerts() {
  if (!ScriptApp.getProjectTriggers().some(trigger => trigger.getHandlerFunction() === 'checkSloAlerts')) {
    ScriptApp.newTrigger('checkSloAlerts').timeBased().everyHours(1).create();
  }
}
