import { test, expect } from "@playwright/test";

const APP = new URL("../../dist/index.html", import.meta.url).href;

// 每個測試都是全新的瀏覽器（暫存是空的）；外部字型擋掉，測試不依賴網路
test.beforeEach(async ({ page }) => {
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await page.goto(APP);
});

const pick = async (page, name) => {
  await page.locator("#plist button", { hasText: name }).first().tap();
  await expect(page.locator("#chosenName")).toHaveText(name);
};
const setQty = (page, unit, v) => page.fill(`#q-${unit}`, v);
const add = page => page.locator("#addBtn").tap();
const row = (page, name) => page.locator("#rows .row", { hasText: name });
const innerBtn = (page, i) => page.locator(`#inner button[data-inner="${i}"]`);
const signIn = page => page.fill("#who", "王阿姨");
// 打開時有上次的紀錄會先問；選「繼續上次的盤點」
const keep = async page => { await page.locator("#askKeep").tap(); await expect(page.locator("#ask")).toBeHidden(); };
const record = async (page, name, qty, mode = "add") => {
  await pick(page, name);
  if (mode === "sub") await page.locator("#mSub").tap();
  const { 裡面, ...units } = qty;
  for (const [u, v] of Object.entries(units)) await setQty(page, u, v);
  // 有填箱就要選「這幾箱裡面是」；沒指定時選袋裝
  if (+units.箱 > 0) await innerBtn(page, 裡面 || "袋").tap();
  await add(page);
};

test.describe("初始畫面", () => {
  test("顯示今天日期、38 項商品與空的已盤點區", async ({ page }) => {
    await expect(page.locator("#today")).toHaveText(/^\d{4}\/\d{2}\/\d{2}$/);
    await expect(page.locator("#plist button")).toHaveCount(38);
    await expect(page.locator("#rows")).toContainText("還沒有資料");
    await expect(page.locator("#enter")).toBeHidden();
  });
  test("手機寬度不會左右捲動", async ({ page }) => {
    await signIn(page);
    await pick(page, "淨食番茄");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe("停產商品", () => {
  test("停產的 7 項不會出現在清單，也搜尋不到", async ({ page }) => {
    for (const n of ["禪滴綠原酸濾掛式咖啡", "咖啡拿鐵", "西芹蔬果青汁", "西芹粉", "金剛S膠囊", "恆好睡膠囊", "金剛密碼"]) {
      await expect(page.locator("#plist button", { hasText: n })).toHaveCount(0);
    }
    await page.fill("#q", "西芹");
    await expect(page.locator("#plist button")).toHaveCount(1);
    await expect(page.locator("#plist button")).toContainText("西芹羽衣");
    await page.fill("#q", "金剛");
    await expect(page.locator("#plist button")).toHaveCount(1);
    await expect(page.locator("#plist button")).toContainText("超級金剛");
  });
  test("手機上還有停產商品的舊紀錄：清單與摘要都不顯示，其他紀錄正常", async ({ page }) => {
    await page.evaluate(() => localStorage.setItem("mei-inventory-v2", JSON.stringify({
      who: "王阿姨",
      entries: [{ id: 1, pid: 3, sign: 1, q: { 盒: 5 }, t: 0 }, { id: 2, pid: 20, sign: 1, q: { 箱: 2, 盒: 5 }, t: 0 }],
    })));
    await page.reload();
    await keep(page);
    await expect(page.locator("#rows .row")).toHaveCount(1);
    await expect(row(page, "淨食番茄").locator(".row-head")).toContainText("2 箱　5 盒　0 袋");
    await expect(page.locator("#rows")).not.toContainText("金剛密碼");
    await page.locator("#done").tap();
    await expect(page.locator("#summaryImg")).toHaveAttribute("data-sections", "list");
  });
});

test.describe("搜尋商品", () => {
  test("打「薑」只剩薑一壺", async ({ page }) => {
    await page.fill("#q", "薑");
    await expect(page.locator("#plist button")).toHaveCount(1);
    await expect(page.locator("#plist button")).toContainText("薑一壺");
  });
  test("找不到時顯示提示", async ({ page }) => {
    await page.fill("#q", "不存在的商品");
    await expect(page.locator("#noMatch")).toBeVisible();
  });
  test("「看結果」按鈕收起鍵盤", async ({ page }) => {
    await page.locator("#q").tap();
    await expect(page.locator("#kbDone")).toBeVisible();
    await page.locator("#kbDone").tap();
    await expect(page.locator("#q")).not.toBeFocused();
    await expect(page.locator("#kbDone")).toBeHidden();
  });
  test("按 Enter 收起鍵盤", async ({ page }) => {
    await page.locator("#q").tap();
    await page.keyboard.type("咖啡");
    await page.keyboard.press("Enter");
    await expect(page.locator("#q")).not.toBeFocused();
    await expect(page.locator("#plist button").first()).toBeVisible();
  });
});

test.describe("選商品與輸入格", () => {
  test("三格商品顯示箱、盒、袋，預設都是 0", async ({ page }) => {
    await pick(page, "淨食番茄");
    for (const u of ["箱", "盒", "袋"]) await expect(page.locator(`#q-${u}`)).toHaveValue("0");
    await expect(page.locator("#qtys .qty")).toHaveCount(3);
  });
  test("每項商品都有箱、盒、袋三格，預設都是 0", async ({ page }) => {
    for (const name of ["藻一杯", "布道咖哩", "馬鈴薯脆片（芥末口味）"]) {
      await pick(page, name);
      await expect(page.locator("#qtys .qty")).toHaveCount(3);
      for (const u of ["箱", "盒", "袋"]) await expect(page.locator(`#q-${u}`)).toHaveValue("0");
      await page.locator("#change").tap();
    }
  });
  test("螺旋藻顯示箱、罐、袋", async ({ page }) => {
    await pick(page, "優質螺旋藻");
    for (const u of ["箱", "罐", "袋"]) await expect(page.locator(`#q-${u}`)).toHaveValue("0");
  });
  test("「換商品」回到清單", async ({ page }) => {
    await pick(page, "藻一杯");
    await page.locator("#change").tap();
    await expect(page.locator("#enter")).toBeHidden();
    await expect(page.locator("#plist button")).toHaveCount(38);
  });
  test("＋／− 按鈕增減，不會低於 0", async ({ page }) => {
    await pick(page, "藻一杯");
    const plus = page.locator('button[data-step="1"][data-u="盒"]'), minus = page.locator('button[data-step="-1"][data-u="盒"]');
    await plus.tap(); await plus.tap();
    await expect(page.locator("#q-盒")).toHaveValue("2");
    await minus.tap(); await minus.tap(); await minus.tap();
    await expect(page.locator("#q-盒")).toHaveValue("0");
  });
  test("點格子直接打數字會取代 0，非數字會被忽略", async ({ page }) => {
    await pick(page, "藻一杯");
    await page.locator("#q-盒").tap();
    await page.keyboard.type("2");
    await expect(page.locator("#q-盒")).toHaveValue("2");
    await page.locator("#q-箱").fill("1a");
    await expect(page.locator("#q-箱")).toHaveValue("1");
  });
});

test.describe("錯誤提示", () => {
  test("盤點人沒填：紅框、提示、跳到名字欄，輸入後消失", async ({ page }) => {
    await pick(page, "藻一杯");
    await setQty(page, "盒", "2");
    await add(page);
    await expect(page.locator("#who")).toHaveClass(/bad/);
    await expect(page.locator("#whoErr")).toBeVisible();
    await expect(page.locator("#who")).toBeFocused();
    await expect(page.locator("#rows")).toContainText("還沒有資料");
    await page.locator("#who").type("王");
    await expect(page.locator("#who")).not.toHaveClass(/bad/);
    await expect(page.locator("#whoErr")).toBeHidden();
  });
  test("只填盒、箱保持 0 可以直接送出", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "2" });
    await expect(row(page, "藻一杯")).toContainText("0 箱　2 盒　0 袋");
    await expect(page.locator("#err")).toBeHidden();
  });
  test("清空的格子：紅框、指出哪幾格、跳到第一格，輸入後消失", async ({ page }) => {
    await signIn(page);
    await pick(page, "淨食番茄");
    await setQty(page, "箱", "");
    await setQty(page, "袋", "");
    await add(page);
    await expect(page.locator("#err")).toHaveText("「箱、袋」是空的，沒有的話請填 0。");
    await expect(page.locator("#q-箱")).toHaveClass(/bad/);
    await expect(page.locator("#q-袋")).toHaveClass(/bad/);
    await expect(page.locator("#q-盒")).not.toHaveClass(/bad/);
    await expect(page.locator("#q-箱")).toBeFocused();
    await page.locator("#q-箱").fill("1");
    await expect(page.locator("#q-箱")).not.toHaveClass(/bad/);
    await expect(page.locator("#q-袋")).toHaveClass(/bad/);
  });
  test("用 − 按鈕把空格補成 0 也會清掉紅框", async ({ page }) => {
    await signIn(page);
    await pick(page, "藻一杯");
    await setQty(page, "箱", "");
    await add(page);
    await page.locator('button[data-step="-1"][data-u="箱"]').tap();
    await expect(page.locator("#q-箱")).toHaveValue("0");
    await expect(page.locator("#q-箱")).not.toHaveClass(/bad/);
  });
  test("減少的數量都是 0 不能送出", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "5" });
    await pick(page, "藻一杯");
    await page.locator("#mSub").tap();
    await add(page);
    await expect(page.locator("#err")).toContainText("減少的數量都是 0");
    await expect(row(page, "藻一杯").locator(".entry")).toHaveCount(1);
  });
  test("減少超過現有數量不能送出", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "2" });
    await pick(page, "藻一杯");
    await page.locator("#mSub").tap();
    await setQty(page, "盒", "3");
    await add(page);
    await expect(page.locator("#err")).toHaveText("盒目前只有 2，不能減 3。");
    await expect(page.locator("#q-盒")).toHaveClass(/bad/);
    await expect(row(page, "藻一杯")).toContainText("0 箱　2 盒　0 袋");
  });
});

test.describe("加入與合計", () => {
  test("加入後回到選商品，清單標示已盤點", async ({ page }) => {
    await signIn(page);
    await record(page, "南瓜鬆", { 箱: "1", 盒: "3" });
    await expect(page.locator("#enter")).toBeHidden();
    await expect(page.locator("#plist button", { hasText: "南瓜鬆" }).locator(".tag")).toHaveText("已盤點");
    await expect(page.locator("#cnt")).toHaveText("（1 項）");
  });
  test("分筆輸入合併：先 5 盒再 2 箱 = 2 箱 5 盒", async ({ page }) => {
    await signIn(page);
    await record(page, "淨食番茄", { 盒: "5" });
    await record(page, "淨食番茄", { 箱: "2" });
    await expect(row(page, "淨食番茄").locator(".row-head")).toContainText("2 箱（袋裝）　5 盒　0 袋");
    await expect(row(page, "淨食番茄").locator(".entry")).toHaveCount(2);
  });
  test("已盤點的商品顯示目前數字", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 箱: "1", 盒: "4" });
    await pick(page, "藻一杯");
    await expect(page.locator('[data-now="箱"]')).toHaveText("");
    await expect(page.locator('[data-nowin="袋"]')).toHaveText("目前 1 箱");
    await expect(page.locator('[data-nowin="盒"]')).toHaveText("目前 0 箱");
    await expect(page.locator('[data-now="盒"]')).toHaveText("目前 4");
  });
});

test.describe("增加／減少", () => {
  test("切換按鈕會改變選取狀態與送出按鈕", async ({ page }) => {
    await pick(page, "藻一杯");
    await expect(page.locator("#mAdd")).toHaveClass("on-add");
    await expect(page.locator("#mAdd")).toHaveText("＋ 增加");
    await expect(page.locator("#mAdd")).toHaveAttribute("aria-pressed", "true");
    await page.locator("#mSub").tap();
    await expect(page.locator("#mSub")).toHaveClass("on-sub");
    await expect(page.locator("#mSub")).toHaveText("－ 減少");
    await expect(page.locator("#mSub")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#mAdd")).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator("#mAdd")).toHaveText("＋ 增加");
    await expect(page.locator("#mAdd")).not.toHaveClass("on-add");
    await expect(page.locator("#addBtn")).toHaveText("確定減少");
    await page.locator("#mAdd").tap();
    await expect(page.locator("#mAdd")).toHaveClass("on-add");
    await expect(page.locator("#addBtn")).toHaveText("加入");
  });
  test("每次選商品都從「增加」開始", async ({ page }) => {
    await pick(page, "藻一杯");
    await page.locator("#mSub").tap();
    await page.locator("#change").tap();
    await pick(page, "藻一杯");
    await expect(page.locator("#mAdd")).toHaveClass("on-add");
  });
  test("10 盒有人買走 3 盒：預覽與結果都是 7 盒", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "10" });
    await pick(page, "藻一杯");
    await page.locator("#mSub").tap();
    await setQty(page, "盒", "3");
    await expect(page.locator("#result")).toHaveText("這筆之後：0 箱　7 盒　0 袋");
    await add(page);
    await expect(row(page, "藻一杯").locator(".row-head")).toContainText("0 箱　7 盒　0 袋");
    await expect(row(page, "藻一杯").locator(".entry .sub")).toContainText("減少 3 盒");
  });
});

test.describe("袋的增加／減少", () => {
  test("只填袋：箱盒保持 0 直接送出", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 袋: "6" });
    await expect(page.locator("#err")).toBeHidden();
    await expect(row(page, "藻一杯").locator(".row-head")).toContainText("0 箱　0 盒　6 袋");
    await expect(row(page, "藻一杯").locator(".entry")).toContainText("增加 6 袋");
  });
  test("袋用 ＋／− 按鈕增減", async ({ page }) => {
    await pick(page, "藻一杯");
    const plus = page.locator('button[data-step="1"][data-u="袋"]');
    await plus.tap(); await plus.tap(); await plus.tap();
    await expect(page.locator("#q-袋")).toHaveValue("3");
    await page.locator('button[data-step="-1"][data-u="袋"]').tap();
    await expect(page.locator("#q-袋")).toHaveValue("2");
  });
  test("箱盒袋一次填：1 箱 2 盒 3 袋", async ({ page }) => {
    await signIn(page);
    await record(page, "南瓜鬆", { 箱: "1", 盒: "2", 袋: "3" });
    await expect(row(page, "南瓜鬆").locator(".row-head")).toContainText("1 箱（袋裝）　2 盒　3 袋");
  });
  test("6 袋減 2 袋：預覽與結果都是 4 袋，箱盒不變", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 箱: "1", 袋: "6" });
    await pick(page, "藻一杯");
    await expect(page.locator('[data-now="袋"]')).toHaveText("目前 6");
    await page.locator("#mSub").tap();
    await setQty(page, "袋", "2");
    await expect(page.locator("#result")).toHaveText("這筆之後：1 箱（袋裝）　0 盒　4 袋");
    await add(page);
    await expect(row(page, "藻一杯").locator(".row-head")).toContainText("1 箱（袋裝）　0 盒　4 袋");
    await expect(row(page, "藻一杯").locator(".entry .sub")).toContainText("減少 2 袋");
  });
  test("減少袋超過現有數量：紅框在袋、不送出", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "5", 袋: "1" });
    await pick(page, "藻一杯");
    await page.locator("#mSub").tap();
    await setQty(page, "袋", "2");
    await add(page);
    await expect(page.locator("#err")).toHaveText("袋目前只有 1，不能減 2。");
    await expect(page.locator("#q-袋")).toHaveClass(/bad/);
    await expect(page.locator("#q-袋")).toBeFocused();
    await expect(page.locator("#q-盒")).not.toHaveClass(/bad/);
    await expect(row(page, "藻一杯").locator(".entry")).toHaveCount(1);
  });
  test("袋格被清空：紅框、提示、跳到袋", async ({ page }) => {
    await signIn(page);
    await pick(page, "藻一杯");
    await setQty(page, "盒", "1");
    await setQty(page, "袋", "");
    await add(page);
    await expect(page.locator("#err")).toHaveText("「袋」是空的，沒有的話請填 0。");
    await expect(page.locator("#q-袋")).toHaveClass(/bad/);
    await expect(page.locator("#q-袋")).toBeFocused();
  });
  test("摘要圖納入袋的數量", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 袋: "3" });
    await page.locator("#done").tap();
    await expect(page.locator("#summaryImg")).toBeVisible();
  });
});

test.describe("刪除紀錄", () => {
  test("要按兩次才刪除，刪除後合計重算", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "10" });
    await record(page, "藻一杯", { 盒: "3" }, "sub");
    const del = row(page, "藻一杯").locator(".entry button").nth(1);
    await del.tap();
    await expect(del).toHaveText("確定刪除");
    await expect(row(page, "藻一杯").locator(".entry")).toHaveCount(2);
    await del.tap();
    await expect(row(page, "藻一杯").locator(".entry")).toHaveCount(1);
    await expect(row(page, "藻一杯").locator(".row-head")).toContainText("0 箱　10 盒　0 袋");
  });
  test("刪掉最後一筆，商品回到未盤點", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "1" });
    const del = row(page, "藻一杯").locator(".entry button");
    await del.tap(); await del.tap();
    await expect(page.locator("#rows")).toContainText("還沒有資料");
    await expect(page.locator("#plist button", { hasText: "藻一杯" }).locator(".tag")).toHaveCount(0);
  });
});

test.describe("摘要圖", () => {
  test("摘要圖不列出沒盤點的商品，只有清單與庫存為 0", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "2" });
    await record(page, "南瓜鬆", {});
    await page.locator("#done").tap();
    await expect(page.locator("#summaryImg")).toHaveAttribute("data-sections", "list,zero");
  });
  test("全部有庫存時，摘要圖只有清單", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "2" });
    await page.locator("#done").tap();
    await expect(page.locator("#summaryImg")).toHaveAttribute("data-sections", "list");
  });
  test("摘要圖高度只跟盤點的商品數有關，與沒盤點的 43 項無關", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "2" });
    await page.locator("#done").tap();
    const h = await page.locator("#summaryImg").evaluate(el => el.naturalHeight);
    expect(h).toBeLessThan(600);
  });
  test("沒有資料時提示先加入商品", async ({ page }) => {
    await page.locator("#done").tap();
    await expect(page.locator("#noData")).toBeVisible();
    await expect(page.locator("#summaryImg")).toHaveCount(0);
  });
  test("有資料但盤點人被清掉時，提示名字", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "1" });
    await page.fill("#who", "");
    await page.locator("#done").tap();
    await expect(page.locator("#whoErr")).toBeVisible();
    await expect(page.locator("#summaryImg")).toHaveCount(0);
  });
  test("摘要圖寬 1080，商品越多圖越長", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 箱: "1", 盒: "4" });
    await page.locator("#done").tap();
    const img = page.locator("#summaryImg");
    await expect(img).toBeVisible();
    const size1 = await img.evaluate(el => ({ w: el.naturalWidth, h: el.naturalHeight }));
    expect(size1.w).toBe(1080);
    await page.locator("#back").tap();
    for (const name of ["南瓜鬆", "甘露飲", "青汁達人"]) await record(page, name, { 盒: "1" });
    await page.locator("#done").tap();
    const h4 = await page.locator("#summaryImg").evaluate(el => el.naturalHeight);
    expect(h4).toBeGreaterThan(size1.h);
  });
  test("無法直接分享時提示長按圖片", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "1" });
    await page.locator("#done").tap();
    await expect(page.locator("#summaryImg")).toBeVisible();
    await page.evaluate(() => { Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true }); });
    await page.locator("#share").tap();
    await expect(page.locator("#share")).toHaveText("請長按上面的圖片分享");
  });
  test("「繼續盤點」收起摘要區", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "1" });
    await page.locator("#done").tap();
    await page.locator("#back").tap();
    await expect(page.locator("#outCard")).toBeHidden();
    await expect(row(page, "藻一杯")).toBeVisible();
  });
});

test.describe("清空與暫存", () => {
  test("按一次只提示，按第二次才清空", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "1" });
    await page.locator("#done").tap();
    await page.locator("#reset").tap();
    await expect(page.locator("#reset")).toHaveText("再按一次確定清空");
    await expect(row(page, "藻一杯")).toBeVisible();
    await page.locator("#reset").tap();
    await expect(page.locator("#rows")).toContainText("還沒有資料");
    await expect(page.locator("#outCard")).toBeHidden();
  });
  test("清空不會刪掉盤點人名字", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 盒: "1" });
    await page.locator("#done").tap();
    await page.locator("#reset").tap(); await page.locator("#reset").tap();
    await page.reload();
    await expect(page.locator("#who")).toHaveValue("王阿姨");
  });
  test("重新整理後資料還在", async ({ page }) => {
    await signIn(page);
    await record(page, "淨食番茄", { 箱: "2", 盒: "5", 裡面: "盒" });
    await page.reload();
    await keep(page);
    await expect(page.locator("#who")).toHaveValue("王阿姨");
    await expect(row(page, "淨食番茄").locator(".row-head")).toContainText("2 箱（盒裝）　5 盒　0 袋");
  });
  test("暫存壞掉時照常開啟", async ({ page }) => {
    await page.evaluate(() => localStorage.setItem("mei-inventory-v2", "{壞掉"));
    await page.reload();
    await expect(page.locator("#plist button")).toHaveCount(38);
    await expect(page.locator("#rows")).toContainText("還沒有資料");
  });
});

test.describe("新商品", () => {
  test("酪梨海藻脆片在清單最後，可搜尋、可盤點", async ({ page }) => {
    await expect(page.locator("#plist button").last()).toContainText("酪梨海藻脆片");
    await page.fill("#q", "酪梨");
    await expect(page.locator("#plist button")).toHaveCount(1);
    await signIn(page);
    await record(page, "酪梨海藻脆片", { 盒: "3" });
    await expect(row(page, "酪梨海藻脆片").locator(".row-head")).toContainText("0 箱　3 盒　0 袋");
  });
});

test.describe("這幾箱裡面是袋裝還是盒裝", () => {
  test("箱子下面有袋裝、盒裝兩個選項，一開始都沒選", async ({ page }) => {
    await pick(page, "淨食番茄");
    await expect(page.locator("#innerQ")).toHaveText("這幾箱裡面是：");
    await expect(page.locator("#inner button")).toHaveText(["袋裝", "盒裝"]);
    for (const i of ["袋", "盒"]) await expect(innerBtn(page, i)).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator(".boxgrp .hint")).toHaveText("兩種箱子都有？先加入一種，再加一筆另一種。");
  });
  test("螺旋藻是袋裝、罐裝", async ({ page }) => {
    await pick(page, "優質螺旋藻");
    await expect(page.locator("#inner button")).toHaveText(["袋裝", "罐裝"]);
  });
  test("點一下就選取，再點另一個會換過去（不加打勾）", async ({ page }) => {
    await pick(page, "淨食番茄");
    await innerBtn(page, "盒").tap();
    await expect(innerBtn(page, "盒")).toHaveClass(/on/);
    await expect(innerBtn(page, "盒")).toHaveAttribute("aria-pressed", "true");
    await expect(innerBtn(page, "盒")).not.toContainText("✓");
    await innerBtn(page, "袋").tap();
    await expect(innerBtn(page, "袋")).toHaveAttribute("aria-pressed", "true");
    await expect(innerBtn(page, "盒")).toHaveAttribute("aria-pressed", "false");
    await expect(innerBtn(page, "盒")).not.toHaveClass(/on/);
  });
  test("有填箱但沒選：紅框、說明、跳到選項，不送出", async ({ page }) => {
    await signIn(page);
    await pick(page, "淨食番茄");
    await setQty(page, "箱", "2");
    await add(page);
    await expect(page.locator("#err")).toHaveText("這幾箱裡面是袋裝還是盒裝？請選一個。");
    for (const i of ["袋", "盒"]) await expect(innerBtn(page, i)).toHaveClass(/bad/);
    await expect(innerBtn(page, "袋")).toBeFocused();
    await expect(page.locator("#rows")).toContainText("還沒有資料");
    await innerBtn(page, "盒").tap();
    for (const i of ["袋", "盒"]) await expect(innerBtn(page, i)).not.toHaveClass(/bad/);
    await expect(page.locator("#err")).toBeHidden();
    await add(page);
    await expect(row(page, "淨食番茄").locator(".row-head")).toContainText("2 箱（盒裝）　0 盒　0 袋");
    await expect(row(page, "淨食番茄").locator(".entry")).toContainText("增加 2 箱（盒裝）");
  });
  test("螺旋藻沒選時提示袋裝還是罐裝", async ({ page }) => {
    await signIn(page);
    await pick(page, "優質螺旋藻");
    await setQty(page, "箱", "1");
    await add(page);
    await expect(page.locator("#err")).toHaveText("這幾箱裡面是袋裝還是罐裝？請選一個。");
  });
  test("箱是 0 時不用選也能送出", async ({ page }) => {
    await signIn(page);
    await pick(page, "淨食番茄");
    await setQty(page, "盒", "4");
    await add(page);
    await expect(page.locator("#err")).toBeHidden();
    await expect(row(page, "淨食番茄").locator(".entry")).toContainText("增加 4 盒");
  });
  test("兩種箱子分兩筆加入，合計分開顯示", async ({ page }) => {
    await signIn(page);
    await record(page, "淨食番茄", { 箱: "3", 裡面: "袋" });
    await record(page, "淨食番茄", { 箱: "1", 盒: "5", 裡面: "盒" });
    await expect(row(page, "淨食番茄").locator(".row-head")).toContainText("3 箱（袋裝）　1 箱（盒裝）　5 盒　0 袋");
    await expect(row(page, "淨食番茄").locator(".entry")).toHaveCount(2);
  });
  test("每次選商品、加入之後都要重新選", async ({ page }) => {
    await signIn(page);
    await record(page, "淨食番茄", { 箱: "1", 裡面: "盒" });
    await pick(page, "淨食番茄");
    for (const i of ["袋", "盒"]) await expect(innerBtn(page, i)).toHaveAttribute("aria-pressed", "false");
  });
  test("已盤點的商品：按鈕上顯示各自目前幾箱", async ({ page }) => {
    await signIn(page);
    await record(page, "淨食番茄", { 箱: "3", 裡面: "袋" });
    await pick(page, "淨食番茄");
    await expect(page.locator('[data-nowin="袋"]')).toHaveText("目前 3 箱");
    await expect(page.locator('[data-nowin="盒"]')).toHaveText("目前 0 箱");
  });
  test("這筆之後：沒選時提示，選了就算出來", async ({ page }) => {
    await signIn(page);
    await record(page, "淨食番茄", { 箱: "2", 裡面: "袋" });
    await pick(page, "淨食番茄");
    await setQty(page, "箱", "1");
    await expect(page.locator("#result")).toHaveText("這筆之後：選好「這幾箱裡面是」就會算出來");
    await innerBtn(page, "盒").tap();
    await expect(page.locator("#result")).toHaveText("這筆之後：2 箱（袋裝）　1 箱（盒裝）　0 盒　0 袋");
  });
  test("減少箱子只能從同一種減：盒裝不夠就擋下，紅框在箱", async ({ page }) => {
    await signIn(page);
    await record(page, "淨食番茄", { 箱: "3", 裡面: "袋" });
    await record(page, "淨食番茄", { 箱: "1", 裡面: "盒" });
    await pick(page, "淨食番茄");
    await page.locator("#mSub").tap();
    await setQty(page, "箱", "2");
    await innerBtn(page, "盒").tap();
    await add(page);
    await expect(page.locator("#err")).toHaveText("箱（盒裝）目前只有 1，不能減 2。");
    await expect(page.locator("#q-箱")).toHaveClass(/bad/);
    await innerBtn(page, "袋").tap();
    await add(page);
    await expect(row(page, "淨食番茄").locator(".row-head")).toContainText("1 箱（袋裝）　1 箱（盒裝）　0 盒　0 袋");
    await expect(row(page, "淨食番茄").locator(".entry .sub")).toContainText("減少 2 箱（袋裝）");
  });
  test("舊紀錄沒記裡面是什麼：顯示成「箱」，新的另外列", async ({ page }) => {
    await page.evaluate(() => localStorage.setItem("mei-inventory-v2", JSON.stringify({
      who: "王阿姨", entries: [{ id: 1, pid: 20, sign: 1, q: { 箱: 2 }, t: 0 }],
    })));
    await page.reload();
    await keep(page);
    await record(page, "淨食番茄", { 箱: "1", 裡面: "盒" });
    await expect(row(page, "淨食番茄").locator(".row-head")).toContainText("1 箱（盒裝）　2 箱　0 盒　0 袋");
  });
  test("兩種箱子都有：摘要圖照常產生（寬 1080）", async ({ page }) => {
    await signIn(page);
    await record(page, "馬鈴薯脆片（芥末口味）", { 箱: "12", 盒: "34", 袋: "56", 裡面: "袋" });
    await record(page, "馬鈴薯脆片（芥末口味）", { 箱: "7", 裡面: "盒" });
    await page.locator("#done").tap();
    await expect(page.locator("#summaryImg")).toBeVisible();
    expect(await page.locator("#summaryImg").evaluate(el => el.naturalWidth)).toBe(1080);
  });
  test("數量太寬時改放第二行：名稱不截斷，圖會變高", async ({ page }) => {
    await signIn(page);
    await record(page, "薑一壺", { 盒: "1" });
    await page.locator("#done").tap();
    const h1 = await page.locator("#summaryImg").evaluate(el => el.naturalHeight);
    await page.locator("#back").tap();
    await record(page, "馬鈴薯脆片（芥末口味）", { 箱: "12", 盒: "34", 袋: "56", 裡面: "袋" });
    await record(page, "馬鈴薯脆片（芥末口味）", { 箱: "7", 裡面: "盒" });
    await page.locator("#done").tap();
    // 一般一列高 96；兩行的列比較高
    await expect.poll(() => page.locator("#summaryImg").evaluate(el => el.naturalHeight)).toBeGreaterThan(h1 + 96);
  });
});

test.describe("合計很長時的版面", () => {
  test("兩種箱子＋盒＋袋：合計會換行、不超出卡片，刪除鈕不被擠成兩行", async ({ page }) => {
    await signIn(page);
    await record(page, "馬鈴薯脆片（芥末口味）", { 箱: "12", 盒: "34", 袋: "56", 裡面: "袋" });
    await record(page, "馬鈴薯脆片（芥末口味）", { 箱: "7", 裡面: "盒" });
    const r = row(page, "馬鈴薯脆片（芥末口味）");
    const over = await r.evaluate(el => {
      const card = el.closest(".card").getBoundingClientRect();
      return [...el.querySelectorAll(".tot .pt")].some(s => s.getBoundingClientRect().right > card.right + 1 || s.scrollWidth > s.clientWidth + 1);
    });
    expect(over).toBe(false);
    for (const b of await r.locator(".entry button").all()) {
      const lines = await b.evaluate(el => { const g = document.createRange(); g.selectNodeContents(el); return new Set([...g.getClientRects()].map(x => Math.round(x.top))).size; });
      expect(lines).toBe(1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe("摘要圖跟著資料更新", () => {
  const img = page => page.locator("#summaryImg");
  test("摘要圖的替代文字列出每項商品的數量（兩種箱子都在）", async ({ page }) => {
    await signIn(page);
    await record(page, "酪梨海藻脆片", { 箱: "1", 盒: "1", 裡面: "盒" });
    await record(page, "酪梨海藻脆片", { 箱: "2", 裡面: "袋" });
    await page.locator("#done").tap();
    await expect(img(page)).toHaveAttribute("alt", "盤點摘要圖：酪梨海藻脆片 2 箱（袋裝）　1 箱（盒裝）　1 盒　0 袋");
  });
  test("產生摘要圖後又加入一筆：舊圖收起來，再按完成就有新的", async ({ page }) => {
    await signIn(page);
    await record(page, "酪梨海藻脆片", { 箱: "1", 盒: "1", 裡面: "盒" });
    await page.locator("#done").tap();
    await expect(img(page)).toHaveAttribute("alt", "盤點摘要圖：酪梨海藻脆片 1 箱（盒裝）　1 盒　0 袋");
    await record(page, "酪梨海藻脆片", { 箱: "2", 裡面: "袋" });
    await expect(page.locator("#outCard")).toBeHidden();
    await expect(img(page)).toHaveCount(0);
    await page.locator("#done").tap();
    await expect(img(page)).toHaveAttribute("alt", "盤點摘要圖：酪梨海藻脆片 2 箱（袋裝）　1 箱（盒裝）　1 盒　0 袋");
  });
  test("產生摘要圖後刪除一筆：舊圖收起來", async ({ page }) => {
    await signIn(page);
    await record(page, "酪梨海藻脆片", { 盒: "1" });
    await record(page, "淨食番茄", { 盒: "2" });
    await page.locator("#done").tap();
    await expect(img(page)).toBeVisible();
    const del = row(page, "淨食番茄").locator("button[data-del]");
    await del.tap(); await del.tap();
    await expect(page.locator("#outCard")).toBeHidden();
    await page.locator("#done").tap();
    await expect(img(page)).toHaveAttribute("alt", "盤點摘要圖：酪梨海藻脆片 0 箱　1 盒　0 袋");
  });
  test("只按一次刪除（還沒確定）：摘要圖不動", async ({ page }) => {
    await signIn(page);
    await record(page, "酪梨海藻脆片", { 盒: "1" });
    await page.locator("#done").tap();
    await row(page, "酪梨海藻脆片").locator("button[data-del]").tap();
    await expect(img(page)).toBeVisible();
  });
  test("產生摘要圖後改盤點人名字：舊圖收起來", async ({ page }) => {
    await signIn(page);
    await record(page, "酪梨海藻脆片", { 盒: "1" });
    await page.locator("#done").tap();
    await expect(img(page)).toBeVisible();
    await page.fill("#who", "李伯伯");
    await expect(page.locator("#outCard")).toBeHidden();
  });
});

test.describe("底部按鈕跟著步驟換（避免誤按完成）", () => {
  const bar = page => page.locator(".bar button:visible");
  test("還沒選商品：底部只有「完成，產生摘要圖」", async ({ page }) => {
    await expect(bar(page)).toHaveCount(1);
    await expect(bar(page)).toHaveText("完成，產生摘要圖");
    await expect(page.locator("#addBtn")).toBeHidden();
  });
  test("選了商品在填數量：底部換成「加入」，完成按鈕不見", async ({ page }) => {
    await pick(page, "淨食番茄");
    await expect(bar(page)).toHaveCount(1);
    await expect(bar(page)).toHaveText("加入");
    await expect(page.locator("#done")).toBeHidden();
    // 填數量的卡片裡不再有另一個加入鈕
    await expect(page.locator("#enter #addBtn")).toHaveCount(0);
  });
  test("切到減少：底部變紅色「確定減少」；切回增加又是「加入」", async ({ page }) => {
    await pick(page, "淨食番茄");
    await page.locator("#mSub").tap();
    await expect(bar(page)).toHaveText("確定減少");
    await expect(page.locator("#addBtn")).toHaveClass(/sub/);
    await page.locator("#mAdd").tap();
    await expect(bar(page)).toHaveText("加入");
    await expect(page.locator("#addBtn")).not.toHaveClass(/sub/);
  });
  test("填好數量按底部按鈕：加入成功，底部換回「完成」", async ({ page }) => {
    await signIn(page);
    await pick(page, "淨食番茄");
    await setQty(page, "盒", "3");
    await bar(page).tap();
    await expect(row(page, "淨食番茄").locator(".row-head")).toContainText("0 箱　3 盒　0 袋");
    await expect(bar(page)).toHaveText("完成，產生摘要圖");
    await expect(page.locator("#outCard")).toBeHidden();
  });
  test("按「換商品」回去選：底部換回「完成」", async ({ page }) => {
    await pick(page, "淨食番茄");
    await page.locator("#change").tap();
    await expect(bar(page)).toHaveText("完成，產生摘要圖");
  });
  test("加入被擋下（沒選袋裝／盒裝）：留在填數量，底部還是「加入」", async ({ page }) => {
    await signIn(page);
    await pick(page, "淨食番茄");
    await setQty(page, "箱", "1");
    await bar(page).tap();
    await expect(page.locator("#err")).toBeVisible();
    await expect(bar(page)).toHaveText("加入");
  });
});

test.describe("已盤點清單的合計格子", () => {
  test("每個數量一格：數字和單位分開，0 的格子變淡", async ({ page }) => {
    await signIn(page);
    await record(page, "酪梨海藻脆片", { 箱: "1", 盒: "1", 裡面: "盒" });
    await record(page, "酪梨海藻脆片", { 箱: "1", 裡面: "袋" });
    const t = row(page, "酪梨海藻脆片").locator(".tot .pt");
    await expect(t).toHaveCount(4);
    await expect(t.locator("b")).toHaveText(["1", "1", "1", "0"]);
    await expect(t.locator("small")).toHaveText(["箱（袋裝）", "箱（盒裝）", "盒", "袋"]);
    await expect(t.nth(3)).toHaveClass(/zero/);
    await expect(t.nth(0)).not.toHaveClass(/zero/);
  });
  test("格子不重疊、不超出卡片；同一列的格子一樣高", async ({ page }) => {
    await signIn(page);
    await record(page, "馬鈴薯脆片（芥末口味）", { 箱: "12", 盒: "34", 袋: "56", 裡面: "袋" });
    await record(page, "馬鈴薯脆片（芥末口味）", { 箱: "7", 裡面: "盒" });
    const boxes = await row(page, "馬鈴薯脆片（芥末口味）").locator(".tot .pt").evaluateAll(els => els.map(e => e.getBoundingClientRect()).map(r => ({ l: r.left, r: r.right, t: r.top, b: r.bottom })));
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      expect(a.r <= b.l + 0.5 || b.r <= a.l + 0.5 || a.b <= b.t + 0.5 || b.b <= a.t + 0.5).toBe(true);
    }
    const sameRow = boxes.filter(b => Math.abs(b.t - boxes[0].t) < 1);
    expect(new Set(sameRow.map(b => Math.round(b.b - b.t))).size).toBe(1);
  });
});

test.describe("合計格子的排法", () => {
  const rowsOf = (page, name) => row(page, name).locator(".tot .pt").evaluateAll(els => {
    const tops = [...new Set(els.map(e => Math.round(e.getBoundingClientRect().top)))].sort((a, b) => a - b);
    return tops.map(t => els.filter(e => Math.round(e.getBoundingClientRect().top) === t).length);
  });
  test("3 格：一排三個", async ({ page }) => {
    await signIn(page);
    await record(page, "藻一杯", { 箱: "1" });
    expect(await rowsOf(page, "藻一杯")).toEqual([3]);
  });
  test("4 格（兩種箱子）：排成 2×2，不會剩一格", async ({ page }) => {
    await signIn(page);
    await record(page, "酪梨海藻脆片", { 箱: "1", 盒: "1", 裡面: "盒" });
    await record(page, "酪梨海藻脆片", { 箱: "1", 裡面: "袋" });
    expect(await rowsOf(page, "酪梨海藻脆片")).toEqual([2, 2]);
  });
  test("窄畫面＋特大字：3 格時箱那格橫跨整排，下面兩格並排", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.locator("#settingsBtn").tap();
    await page.locator(".sizes button", { hasText: "特大" }).tap();
    await page.locator("#settingsDone").tap();
    await signIn(page);
    await record(page, "藻一杯", { 箱: "1" });
    expect(await rowsOf(page, "藻一杯")).toEqual([1, 2]);
  });
});

test.describe("每筆紀錄的文字", () => {
  test("特大字窄畫面：「1 箱（袋裝）」不會被拆在兩行", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.locator("#settingsBtn").tap();
    await page.locator(".sizes button", { hasText: "特大" }).tap();
    await page.locator("#settingsDone").tap();
    await signIn(page);
    await record(page, "酪梨海藻脆片", { 箱: "1", 盒: "1", 裡面: "盒" });
    const e = row(page, "酪梨海藻脆片").locator(".entry").first();
    await expect(e).toContainText("增加 1 箱（盒裝） 1 盒");
    for (const nw of await e.locator(".nw").all()) {
      const lines = await nw.evaluate(el => { const g = document.createRange(); g.selectNodeContents(el); return new Set([...g.getClientRects()].map(r => Math.round(r.top))).size; });
      expect(lines).toBe(1);
    }
  });
});

test.describe("打開時先問：新的盤點還是繼續", () => {
  const prev = async page => {
    await signIn(page);
    await record(page, "淨食番茄", { 箱: "2", 盒: "5", 裡面: "盒" });
    await record(page, "藻一杯", { 盒: "3" });
    await page.reload();
  };
  test("沒有上次的紀錄：不問，直接可以用", async ({ page }) => {
    await expect(page.locator("#ask")).toBeHidden();
    await page.reload();
    await expect(page.locator("#ask")).toBeHidden();
    await pick(page, "淨食番茄");
  });
  test("有上次的紀錄：打開就問，說有幾項、最後一筆時間，後面的畫面按不到", async ({ page }) => {
    await prev(page);
    await expect(page.locator("#askStart")).toBeVisible();
    await expect(page.locator("#askStartT")).toHaveText("上次的盤點紀錄還在");
    await expect(page.locator("#askStartD")).toHaveText(/^共 2 項商品，最後一筆是 \d{1,2}\/\d{1,2} \d{1,2}:\d{2}。$/);
    await expect(page.locator("#askNew")).toHaveText("開始新的盤點");
    await expect(page.locator("#askKeep")).toHaveText("繼續上次的盤點");
    await expect(page.locator("#askSure")).toBeHidden();
    expect(await page.evaluate(() => document.querySelector("main").inert && document.querySelector(".bar").inert)).toBe(true);
    await expect(page.locator("#askNew")).toBeFocused();
  });
  test("繼續上次的盤點：紀錄都還在，可以接著加", async ({ page }) => {
    await prev(page);
    await keep(page);
    await expect(page.locator("#rows .row")).toHaveCount(2);
    await expect(row(page, "淨食番茄").locator(".row-head")).toContainText("2 箱（盒裝）　5 盒　0 袋");
    await expect(page.locator("#who")).toHaveValue("王阿姨");
    await record(page, "薑一壺", { 盒: "1" });
    await expect(page.locator("#rows .row")).toHaveCount(3);
  });
  test("選新的盤點：先再問一次，還沒清空", async ({ page }) => {
    await prev(page);
    await page.locator("#askNew").tap();
    await expect(page.locator("#askStart")).toBeHidden();
    await expect(page.locator("#askSureT")).toHaveText("確定要清空上次的紀錄嗎？");
    await expect(page.locator("#askSureD")).toHaveText("上次的 2 項商品紀錄會全部刪掉，刪了就找不回來。");
    await expect(page.locator("#askClear")).toHaveText("確定清空，重新開始");
    await expect(page.locator("#askBack")).toHaveText("不要清空，回上一步");
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("mei-inventory-v2")).entries.length);
    expect(saved).toBe(2);
  });
  test("不要清空，回上一步：回到第一個問題，選繼續紀錄都還在", async ({ page }) => {
    await prev(page);
    await page.locator("#askNew").tap();
    await page.locator("#askBack").tap();
    await expect(page.locator("#askStart")).toBeVisible();
    await expect(page.locator("#askSure")).toBeHidden();
    await keep(page);
    await expect(page.locator("#rows .row")).toHaveCount(2);
  });
  test("確定清空：上次的紀錄刪掉，名字留著，重新整理也不會再問", async ({ page }) => {
    await prev(page);
    await page.locator("#askNew").tap();
    await page.locator("#askClear").tap();
    await expect(page.locator("#ask")).toBeHidden();
    await expect(page.locator("#rows")).toContainText("還沒有資料");
    await expect(page.locator("#plist .tag")).toHaveCount(0);
    await expect(page.locator("#who")).toHaveValue("王阿姨");
    expect(await page.evaluate(() => document.querySelector("main").inert)).toBe(false);
    await page.reload();
    await expect(page.locator("#ask")).toBeHidden();
    await expect(page.locator("#rows")).toContainText("還沒有資料");
  });
  test("清空後新的盤點只有新的紀錄", async ({ page }) => {
    await prev(page);
    await page.locator("#askNew").tap();
    await page.locator("#askClear").tap();
    await record(page, "薑一壺", { 盒: "1" });
    await expect(page.locator("#rows .row")).toHaveCount(1);
    await page.locator("#done").tap();
    await expect(page.locator("#summaryImg")).toHaveAttribute("alt", "盤點摘要圖：薑一壺 0 箱　1 盒　0 袋");
  });
  test("只剩停產商品的舊紀錄：不用問", async ({ page }) => {
    await page.evaluate(() => localStorage.setItem("mei-inventory-v2", JSON.stringify({
      who: "王阿姨", entries: [{ id: 1, pid: 3, sign: 1, q: { 盒: 5 }, t: 0 }],
    })));
    await page.reload();
    await expect(page.locator("#ask")).toBeHidden();
  });
  test("手機寬度不會左右捲動，按鈕都看得到", async ({ page }) => {
    await prev(page);
    await page.locator("#askNew").tap();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.locator("#askClear")).toBeInViewport();
    await expect(page.locator("#askBack")).toBeInViewport();
  });
});
