# 血壓紀錄網頁（取代 AppSheet）

放在原本的 Apps Script 專案「血壓App 後端」裡，不用登入。
資料寫進同一張試算表的 Records 表，再用原本的 `sendBloodPressureNotification()` 依 UserConfig 的群組發 LINE。

- `表單.gs`：新增到 Apps Script 的程式檔（記得改 `FORM_USER_EMAIL`）
- `Form.html`：新增到 Apps Script 的 HTML 檔，檔名必須是 `Form`

原本的 `程式碼.gs`（`doPost`、`sendLinePush`、`sendBloodPressureNotification`）不用改。
部署時更新「現有的」網頁應用程式部署作業（新版本），網址不變，LINE webhook 也不受影響。
