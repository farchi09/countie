// ===== 血壓填寫網頁（取代 AppSheet）=====
// 這個檔案是「新增」的，不用改原本的 程式碼.gs。
// 填寫的資料寫進 Records 表，再呼叫原本的 sendBloodPressureNotification() 發 LINE。

// ★ 唯一要改的地方：填 UserConfig 表 A 欄裡那個人的 Email（要一模一樣）
//   程式會用它在 UserConfig 找到原本設定的 LINE 群組。
var FORM_USER_EMAIL = "請改成UserConfig裡的Email";

var FORM_TIMEZONE = "Asia/Taipei";

// 打開網址時顯示填寫畫面
function doGet() {
  return HtmlService.createHtmlOutputFromFile("Form")
    .setTitle("血壓紀錄")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

// 網頁按「送出」時呼叫
function saveRecord(data) {
  data = data || {};
  var sys = toInt_(data.sys, "收縮壓（上）", 50, 260);
  var dia = toInt_(data.dia, "舒張壓（下）", 30, 200);
  var pulse = toInt_(data.pulse, "心跳", 30, 220);
  var note = String(data.note || "").trim().slice(0, 200);
  var time = new Date();
  if (data.time) {
    time = Utilities.parseDate(String(data.time), FORM_TIMEZONE, "yyyy-MM-dd'T'HH:mm");
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Records");
    var id = Utilities.getUuid().slice(0, 8);
    // A:ID  B:時間  C:收縮壓  D:舒張壓  E:心跳  F:備註  G:使用者Email  H:發送狀態
    sheet.appendRow([id, time, sys, dia, pulse, note, FORM_USER_EMAIL, ""]);
    SpreadsheetApp.flush();

    var lineError = "";
    try {
      sendBloodPressureNotification(); // 原本的函式：查群組、發 LINE、標記 Done
    } catch (err) {
      lineError = String(err && err.message || err);
      console.log("LINE 發送失敗：" + lineError);
    }
    var sent = sheet.getRange(sheet.getLastRow(), 8).getValue() === "Done";
    return { ok: true, sent: sent, lineError: lineError };
  } finally {
    lock.releaseLock();
  }
}

// 網頁下方顯示最近 5 筆
function getRecentRecords() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Records");
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var n = Math.min(5, last - 1);
  var rows = sheet.getRange(last - n + 1, 1, n, 6).getValues();
  return rows.reverse().filter(function (r) { return r[0] !== ""; }).map(function (r) {
    var t = r[1] instanceof Date ? Utilities.formatDate(r[1], FORM_TIMEZONE, "MM/dd HH:mm") : String(r[1]);
    return { time: t, sys: r[2], dia: r[3], pulse: r[4], note: String(r[5] || "") };
  });
}

function toInt_(value, label, min, max) {
  var n = Number(value);
  if (value === "" || value === null || value === undefined || !Number.isInteger(n)) {
    throw new Error("請填寫" + label + "（整數）");
  }
  if (n < min || n > max) {
    throw new Error(label + "的數字好像不對，請再確認一次");
  }
  return n;
}
