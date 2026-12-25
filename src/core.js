/* 盤點核心邏輯：不碰畫面，只處理資料，方便單元測試 */
const Core = (() => {
  // 每項商品預設三格：箱、盒、袋（沒有的包裝保持 0）
  const UNITS = ["箱", "盒", "袋"];

  /* 商品清單（順序 = 下拉選單與摘要圖的順序）
   * - id：固定編號，用來對應盤點紀錄。不可修改、不可重複使用。
   * - 新增商品：加一行，id 用「目前最大的 id + 1」，放在想要的位置。
   * - 停產：加上「停產: true」，盤點清單就不會出現；要恢復就拿掉。
   * - 少數商品包裝不同：加上 units，例如 units: ["箱", "罐", "袋"]。
   * - 改名：直接改 name，盤點紀錄不受影響。
   */
  const CATALOG = [
    { id: 0, name: "藻一杯" },
    { id: 1, name: "抹茶 YOUNG 菌" },
    { id: 2, name: "Super SOD-like" },
    { id: 3, name: "金剛密碼", 停產: true },
    { id: 4, name: "12 種菌" },
    { id: 5, name: "超級金剛" },
    { id: 6, name: "金剛S膠囊", 停產: true },
    { id: 7, name: "蔓越莓酵素" },
    { id: 8, name: "顏亮亮膠囊" },
    { id: 9, name: "恆好睡膠囊", 停產: true },
    { id: 10, name: "優質螺旋藻", units: ["箱", "罐", "袋"] },
    { id: 11, name: "優質 MCT 椰子油" },
    { id: 12, name: "西芹蔬果青汁", 停產: true },
    { id: 13, name: "西芹羽衣" },
    { id: 14, name: "西芹粉", 停產: true },
    { id: 15, name: "台灣香檬飲" },
    { id: 16, name: "青汁達人" },
    { id: 17, name: "甘露飲" },
    { id: 18, name: "鈣離子養生湯" },
    { id: 19, name: "布道咖哩" },
    { id: 20, name: "淨食番茄" },
    { id: 21, name: "薑一壺" },
    { id: 22, name: "禪滴咖啡" },
    { id: 23, name: "禪滴紅茶拿鐵" },
    { id: 24, name: "寒天咖啡" },
    { id: 25, name: "咖啡拿鐵", 停產: true },
    { id: 26, name: "咖啡達人" },
    { id: 27, name: "黑藜麥拿鐵" },
    { id: 28, name: "禪滴米蛋白" },
    { id: 29, name: "綠咖啡 30 入" },
    { id: 30, name: "禪滴綠原酸濾掛式咖啡", 停產: true },
    { id: 31, name: "神奇米胜肽" },
    { id: 32, name: "覓玉黃金元素" },
    { id: 33, name: "禪滴安心堅果" },
    { id: 34, name: "南瓜鬆" },
    { id: 35, name: "鈣離子養生餅" },
    { id: 36, name: "明日葉脆餅" },
    { id: 37, name: "雪蓮子穀麥脆片" },
    { id: 38, name: "小米松子酥" },
    { id: 39, name: "覓玉爆米花（芥末）" },
    { id: 40, name: "覓玉爆米花（巧克力）" },
    { id: 41, name: "覓玉爆米花（檸檬）" },
    { id: 42, name: "檸檬薄片" },
    { id: 43, name: "馬鈴薯脆片（芥末口味）" },
    { id: 44, name: "酪梨海藻脆片" },
  ];
  // inners：箱子裡面可能裝的包裝（例如 袋、盒），整箱時要選是哪一種
  const PRODUCTS = CATALOG.filter(p => !p.停產).map(p => {
    const units = (p.units || UNITS).slice();
    return { id: p.id, name: p.name, units, inners: units.slice(1).reverse() };
  });
  const BY_ID = new Map(PRODUCTS.map(p => [p.id, p]));
  const POS = new Map(PRODUCTS.map((p, i) => [p.id, i]));
  const byId = id => BY_ID.get(id);
  // 商品用固定 id 對應，增刪商品不必再改版本號
  const STORAGE_KEY = "mei-inventory-v2";

  const search = (products, text) => {
    const q = String(text || "").trim().toLowerCase();
    return q ? products.filter(p => p.name.toLowerCase().includes(q)) : products.slice();
  };

  const totals = (entries, product) => {
    const t = {};
    product.units.forEach(u => { t[u] = 0; });
    entries.filter(e => e.pid === product.id).forEach(e => {
      for (const u in e.q) t[u] = (t[u] || 0) + e.sign * e.q[u];
    });
    return t;
  };

  /* 箱子依「裡面裝什麼」分開算：{ 袋: 1, 盒: 2 }
   * 舊紀錄的箱子沒有記裡面是什麼，放在 "" 底下（有才出現） */
  const boxTotals = (entries, product) => {
    const b = {};
    product.inners.forEach(i => { b[i] = 0; });
    entries.filter(e => e.pid === product.id && e.q && e.q.箱).forEach(e => {
      const k = product.inners.includes(e.inner) ? e.inner : "";
      b[k] = (b[k] || 0) + e.sign * e.q.箱;
    });
    return b;
  };
  const innerLabel = i => `箱（${i}裝）`;

  const isCounted = (entries, pid) => entries.some(e => e.pid === pid);

  // 輸入框內容整理：只留數字、去掉開頭多餘的 0、最多 4 位
  const sanitizeQty = s => String(s ?? "").replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 4);

  const step = (s, delta) => String(Math.max(0, (parseInt(s, 10) || 0) + delta));

  /* 顯示用的分項：[[數量, 單位], …]
   * 有分箱子裡面是什麼（bt）時，箱拆成「箱（袋裝）」「箱（盒裝）」，只列不是 0 的；都沒有就顯示 0 箱 */
  const parts = (t, units, bt) => units.flatMap(u => {
    if (u !== "箱" || !bt) return [[t[u] || 0, u]];
    const bx = Object.keys(bt).filter(k => bt[k]).sort((a, b) => (a === "") - (b === ""));
    return bx.length ? bx.map(k => [bt[k], k ? innerLabel(k) : "箱"]) : [[0, "箱"]];
  });
  const formatTotals = (t, units, bt) => parts(t, units, bt).map(([n, u]) => `${n} ${u}`).join("　");

  const formatEntry = e => Object.entries(e.q).map(([u, v]) => `${v} ${u === "箱" && e.inner ? innerLabel(e.inner) : u}`).join(" ") || "全部 0";

  /**
   * 檢查一筆輸入。raw = { 箱: "2", 盒: "" }（輸入框原始字串）
   * 回傳 { ok, q, error: { field: "who" | "qty", units?, message } }
   */
  const validate = ({ who, product, raw, sign, entries, inner }) => {
    if (!String(who || "").trim()) {
      return { ok: false, error: { field: "who", message: "請先填寫盤點人的名字。" } };
    }
    const empty = product.units.filter(u => String(raw[u] ?? "").trim() === "");
    if (empty.length) {
      return { ok: false, error: { field: "qty", units: empty, message: `「${empty.join("、")}」是空的，沒有的話請填 0。` } };
    }
    const q = {};
    product.units.forEach(u => { const v = parseInt(raw[u], 10) || 0; if (v) q[u] = v; });
    const boxIn = q.箱 ? inner : undefined;
    if (q.箱 && !(product.inners || []).includes(inner)) {
      const names = product.inners.map(i => i + "裝").join("還是");
      return { ok: false, error: { field: "inner", message: `這幾箱裡面是${names}？請選一個。` } };
    }
    if (sign < 0) {
      if (!Object.keys(q).length) {
        return { ok: false, error: { field: "qty", units: product.units.slice(), message: "減少的數量都是 0，請填要減少幾個。" } };
      }
      const t = totals(entries, product);
      if (q.箱) {
        const have = boxTotals(entries, product)[boxIn];
        if (q.箱 > have) {
          return { ok: false, error: { field: "qty", units: ["箱"], message: `${innerLabel(boxIn)}目前只有 ${have}，不能減 ${q.箱}。` } };
        }
      }
      for (const u of product.units) {
        if (u === "箱") continue;
        if ((q[u] || 0) > t[u]) {
          return { ok: false, error: { field: "qty", units: [u], message: `${u}目前只有 ${t[u]}，不能減 ${q[u]}。` } };
        }
      }
    }
    return boxIn ? { ok: true, q, inner: boxIn } : { ok: true, q };
  };

  const preview = (entries, product, raw, sign) => {
    const t = totals(entries, product), after = {};
    product.units.forEach(u => { after[u] = t[u] + sign * (parseInt(raw[u], 10) || 0); });
    return after;
  };
  // 這筆之後的箱子分項；箱有填但還沒選裡面是什麼時回傳 null
  const previewBoxes = (entries, product, raw, sign, inner) => {
    const n = parseInt(raw.箱, 10) || 0, b = boxTotals(entries, product);
    if (!n) return b;
    if (!product.inners.includes(inner)) return null;
    b[inner] += sign * n;
    return b;
  };

  const addEntry = (entries, { pid, sign, q, t, id, inner }) => entries.concat([inner ? { id, pid, sign, q, inner, t } : { id, pid, sign, q, t }]);
  const removeEntry = (entries, id) => entries.filter(e => e.id !== id);

  // 只算目前在清單上的商品，依清單順序排列
  const countedIds = entries => [...new Set(entries.map(e => e.pid))].filter(id => POS.has(id)).sort((a, b) => POS.get(a) - POS.get(b));

  // 摘要圖的三個區塊
  const summarize = (entries, products) => {
    const ids = countedIds(entries);
    const has = ids.filter(id => Object.values(totals(entries, byId(id))).some(v => v > 0));
    const zero = ids.filter(id => !has.includes(id));
    const none = products.filter(p => !ids.includes(p.id)).map(p => p.id);
    return { counted: ids, has, zero, none };
  };

  // 開啟時詢問用：最後一筆紀錄的時間（沒有紀錄是 null）
  const lastEntryTime = entries => entries.length ? Math.max(...entries.map(e => +e.t || 0)) : null;
  const timeStr = d => `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;

  const dateStr = d => `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;

  // 字體大小：整個版面一起縮放（按鈕、間距也跟著變），存在手機上，清空盤點不會重設
  const FONT_KEY = "mei-inventory-font";
  const FONT_SCALES = [
    { id: "s", label: "小", scale: 0.85 },
    { id: "m", label: "標準", scale: 1 },
    { id: "l", label: "大", scale: 1.15 },
    { id: "xl", label: "特大", scale: 1.3 },
  ];
  const fontScale = id => FONT_SCALES.find(f => f.id === id) || FONT_SCALES[1];

  const loadState = raw => {
    try {
      const s = JSON.parse(raw || "null");
      if (s && Array.isArray(s.entries)) return { who: typeof s.who === "string" ? s.who : "", entries: s.entries };
    } catch (e) { /* 壞掉的暫存就當作沒有 */ }
    return { who: "", entries: [] };
  };

  return { CATALOG, PRODUCTS, byId, UNITS, STORAGE_KEY, FONT_KEY, FONT_SCALES, fontScale, search, totals, boxTotals, innerLabel, parts, isCounted, sanitizeQty, step, formatTotals, formatEntry,
    validate, preview, previewBoxes, addEntry, removeEntry, countedIds, summarize, dateStr, loadState, lastEntryTime, timeStr };
})();
if (typeof module !== "undefined") module.exports = Core;
