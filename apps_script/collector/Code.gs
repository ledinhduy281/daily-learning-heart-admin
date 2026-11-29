const USAGE_RETENTION = 90;
const USAGE_MAX_DEVICES = 10000;
const USAGE_HEADER = ['usage_key', 'first_day', 'last_day', 'active_days'];

function usageDay_(now) {
  const date = Utilities.formatDate(now, 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd');
  return Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000);
}

function usageSheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('USAGE_SHEET_ID');
  const sheet = id && SpreadsheetApp.openById(id).getSheetByName('Usage');
  if (!sheet) throw new Error('Usage sheet is not configured.');
  return sheet;
}

function usageReply_(ok) {
  return ContentService.createTextOutput(JSON.stringify({ok:ok})).setMimeType(ContentService.MimeType.JSON);
}

function doPost(event) {
  let lock;
  try {
    const body = event?.postData?.contents;
    if (typeof body !== 'string' || body.length > 160) return usageReply_(false);
    const data = JSON.parse(body);
    if (!data || Object.keys(data).length !== 2 ||
        typeof data.id !== 'string' || !/^[0-9a-f]{32}$/.test(data.id) ||
        typeof data.date !== 'string') return usageReply_(false);
    const now = new Date();
    if (data.date !== Utilities.formatDate(now, 'Asia/Ho_Chi_Minh', 'yyyy-MM-dd')) return usageReply_(false);
    const day = usageDay_(now);
    const pepper = PropertiesService.getScriptProperties().getProperty('USAGE_PEPPER');
    if (!pepper || pepper.length < 32) return usageReply_(false);
    const key = 'u:' + Utilities.computeHmacSha256Signature(data.id, pepper, Utilities.Charset.UTF_8)
      .map(byte => (byte & 255).toString(16).padStart(2,'0')).join('');
    lock = LockService.getScriptLock();
    if (!lock.tryLock(500)) return usageReply_(false);
    const cache = CacheService.getScriptCache();
    const bucket = 'usage-rate:' + Math.floor(now.getTime()/60000);
    const attempts = Number(cache.get(bucket)) || 0;
    if (attempts >= 60) return usageReply_(false);
    cache.put(bucket,String(attempts+1),120);
    const sheet = usageSheet_();
    const rows = sheet.getLastRow();
    if (!rows) return usageReply_(false);
    const found = rows > 1 && sheet.getRange(2,1,rows-1,1).createTextFinder(key).matchEntireCell(true).findNext();
    if (!found && rows > USAGE_MAX_DEVICES) return usageReply_(false);
    const row = found ? found.getRow() : rows + 1;
    if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(),100);
    const saved = found ? sheet.getRange(row,1,1,4).getValues()[0] : null;
    if (saved && saved[2] === day) return usageReply_(true);
    const previous = saved && saved[2] > day-USAGE_RETENTION ? saved : null;
    const active = previous ? JSON.parse(previous[3]).filter(d => Number.isInteger(d) && d > day-30 && d < day) : [];
    sheet.getRange(row,1,1,4).setValues([[key,previous ? previous[1] : day,day,JSON.stringify([...active,day])]]);
    SpreadsheetApp.flush();
    return usageReply_(true);
  } catch (_) {
    return usageReply_(false);
  } finally {
    if (lock?.hasLock()) lock.releaseLock();
  }
}

function setupCollector() {
  const sheet = usageSheet_();
  if (!sheet.getLastRow()) sheet.getRange(1,1,1,4).setValues([USAGE_HEADER]);
  if (!ScriptApp.getProjectTriggers().some(trigger => trigger.getHandlerFunction() === 'purgeUsage')) {
    ScriptApp.newTrigger('purgeUsage').timeBased().everyDays(1).atHour(3).inTimezone('Asia/Ho_Chi_Minh').create();
  }
}

function purgeUsage() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const sheet = usageSheet_();
    const count = sheet.getLastRow() - 1;
    if (count <= 0) return;
    const cutoff = usageDay_(new Date()) - USAGE_RETENTION;
    const days = sheet.getRange(2,3,count,1).getValues();
    for (let end = days.length-1; end >= 0;) {
      if (!Number.isInteger(days[end][0]) || days[end][0] > cutoff) { end--; continue; }
      let start = end;
      while (start > 0 && Number.isInteger(days[start-1][0]) && days[start-1][0] <= cutoff) start--;
      sheet.deleteRows(start+2,end-start+1);
      end = start-1;
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}
