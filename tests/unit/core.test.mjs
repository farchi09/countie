import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// core.js 是給瀏覽器用的一般 script，這裡在沙盒裡執行後取出 Core
const ctx = {};
vm.runInNewContext(readFileSync(new URL("../../src/core.js", import.meta.url), "utf8") + "\nthis.Core = Core;", ctx);
const Core = ctx.Core;
const P = Core.PRODUCTS;
const byName = n => P.find(p => p.name === n);
const tomato = byName("淨食番茄"); // 箱盒袋
const algae = byName("藻一杯");    // 箱盒袋（原本只有箱盒，現在也有袋）
const spirulina = byName("優質螺旋藻"); // 箱罐袋
const entry = (pid, sign, q, id = Math.random()) => ({ id, pid, sign, q, t: 0 });
const plain = v => JSON.parse(JSON.stringify(v)); // vm 物件與本地物件比較前先轉成一般物件

describe("商品清單", () => {
  test("盤點清單共 38 項，名稱不重複", () => {
    assert.equal(P.length, 38);
    assert.equal(new Set(P.map(p => p.name)).size, 38);
  });
  test("每項都能用編號找回自己", () => P.forEach(p => assert.equal(Core.byId(p.id), p)));
  test("12 種菌仍在清單上", () => {
    assert.ok(byName("12 種菌"));
  });
  test("每項商品都有箱、盒、袋三格（螺旋藻為箱、罐、袋）", () => {
    P.forEach(p => assert.deepEqual(plain(p.units), p.name === "優質螺旋藻" ? ["箱", "罐", "袋"] : ["箱", "盒", "袋"], p.name));
  });
  test("原本只有箱袋的商品也有盒", () => {
    for (const n of ["布道咖哩", "寒天咖啡", "禪滴米蛋白"]) assert.deepEqual(plain(byName(n).units), ["箱", "盒", "袋"]);
  });
  test("每項都以箱開頭", () => P.forEach(p => assert.equal(p.units[0], "箱")));
  test("新商品：酪梨海藻脆片（編號 44，排在最後，箱盒袋）", () => {
    const p = byName("酪梨海藻脆片");
    assert.equal(p.id, 44);
    assert.equal(P[P.length - 1], p);
    assert.deepEqual(plain(p.units), ["箱", "盒", "袋"]);
    assert.equal(Core.search(P, "酪梨").length, 1);
  });
});

describe("箱子裡面是什麼", () => {
  const w = { who: "王", entries: [] };
  test("箱子裡面可選袋裝、盒裝；螺旋藻是袋裝、罐裝", () => {
    assert.deepEqual(plain(tomato.inners), ["袋", "盒"]);
    assert.deepEqual(plain(spirulina.inners), ["袋", "罐"]);
  });
  test("有填箱但沒選裡面是什麼：擋下並說明", () => {
    const r = Core.validate({ ...w, product: tomato, sign: 1, raw: { 箱: "2", 盒: "0", 袋: "0" } });
    assert.equal(r.ok, false);
    assert.equal(r.error.field, "inner");
    assert.equal(r.error.message, "這幾箱裡面是袋裝還是盒裝？請選一個。");
  });
  test("螺旋藻的提示是袋裝還是罐裝", () => {
    const r = Core.validate({ ...w, product: spirulina, sign: 1, raw: { 箱: "1", 罐: "0", 袋: "0" } });
    assert.equal(r.error.message, "這幾箱裡面是袋裝還是罐裝？請選一個。");
  });
  test("不合的選項也擋下", () => {
    assert.equal(Core.validate({ ...w, product: spirulina, sign: 1, inner: "盒", raw: { 箱: "1", 罐: "0", 袋: "0" } }).error.field, "inner");
  });
  test("箱是 0 時不用選，也不記裡面是什麼", () => {
    const r = Core.validate({ ...w, product: tomato, sign: 1, inner: "盒", raw: { 箱: "0", 盒: "3", 袋: "0" } });
    assert.equal(r.ok, true);
    assert.equal(r.inner, undefined);
    assert.deepEqual(plain(Core.addEntry([], { id: 1, pid: tomato.id, sign: 1, q: r.q, t: 0, inner: r.inner })[0]).inner, undefined);
  });
  test("選好就能送出，並記下裡面是什麼", () => {
    const r = Core.validate({ ...w, product: tomato, sign: 1, inner: "袋", raw: { 箱: "2", 盒: "0", 袋: "0" } });
    assert.equal(r.ok, true);
    assert.equal(r.inner, "袋");
    assert.equal(Core.addEntry([], { id: 1, pid: tomato.id, sign: 1, q: r.q, t: 0, inner: r.inner })[0].inner, "袋");
  });
  test("袋裝箱、盒裝箱分開合計，箱的總數不變", () => {
    const es = [{ ...entry(tomato.id, 1, { 箱: 2 }), inner: "袋" }, { ...entry(tomato.id, 1, { 箱: 1, 盒: 5 }), inner: "盒" }];
    assert.deepEqual(plain(Core.boxTotals(es, tomato)), { 袋: 2, 盒: 1 });
    assert.equal(Core.totals(es, tomato).箱, 3);
    assert.equal(Core.formatTotals(Core.totals(es, tomato), tomato.units, Core.boxTotals(es, tomato)), "2 箱（袋裝）　1 箱（盒裝）　5 盒　0 袋");
  });
  test("只有一種箱子時只顯示那一種；沒有箱子顯示 0 箱", () => {
    const es = [{ ...entry(tomato.id, 1, { 箱: 1 }), inner: "盒" }];
    assert.equal(Core.formatTotals(Core.totals(es, tomato), tomato.units, Core.boxTotals(es, tomato)), "1 箱（盒裝）　0 盒　0 袋");
    assert.equal(Core.formatTotals(Core.totals([], tomato), tomato.units, Core.boxTotals([], tomato)), "0 箱　0 盒　0 袋");
  });
  test("減少箱子：只能從同一種裡面減", () => {
    const es = [{ ...entry(tomato.id, 1, { 箱: 3 }), inner: "袋" }, { ...entry(tomato.id, 1, { 箱: 1 }), inner: "盒" }];
    const base = { ...w, product: tomato, sign: -1, entries: es };
    assert.equal(Core.validate({ ...base, inner: "袋", raw: { 箱: "3", 盒: "0", 袋: "0" } }).ok, true);
    const bad = Core.validate({ ...base, inner: "盒", raw: { 箱: "2", 盒: "0", 袋: "0" } });
    assert.equal(bad.ok, false);
    assert.deepEqual(plain(bad.error.units), ["箱"]);
    assert.equal(bad.error.message, "箱（盒裝）目前只有 1，不能減 2。");
  });
  test("這筆之後的箱子分項；還沒選時回傳 null", () => {
    const es = [{ ...entry(tomato.id, 1, { 箱: 2 }), inner: "袋" }];
    assert.deepEqual(plain(Core.previewBoxes(es, tomato, { 箱: "1" }, 1, "盒")), { 袋: 2, 盒: 1 });
    assert.deepEqual(plain(Core.previewBoxes(es, tomato, { 箱: "1" }, -1, "袋")), { 袋: 1, 盒: 0 });
    assert.equal(Core.previewBoxes(es, tomato, { 箱: "1" }, 1, undefined), null);
    assert.deepEqual(plain(Core.previewBoxes(es, tomato, { 箱: "0" }, 1, undefined)), { 袋: 2, 盒: 0 });
  });
  test("舊紀錄的箱子沒記裡面是什麼：另外顯示成「箱」，放在最後", () => {
    const es = [entry(tomato.id, 1, { 箱: 2, 盒: 5 }), { ...entry(tomato.id, 1, { 箱: 1 }), inner: "袋" }];
    assert.deepEqual(plain(Core.boxTotals(es, tomato)), { 袋: 1, 盒: 0, "": 2 });
    assert.equal(Core.formatTotals(Core.totals(es, tomato), tomato.units, Core.boxTotals(es, tomato)), "1 箱（袋裝）　2 箱　5 盒　0 袋");
  });
  test("每筆紀錄的文字帶出箱子裡面是什麼", () => {
    assert.equal(Core.formatEntry({ q: { 箱: 2, 盒: 3 }, inner: "袋" }), "2 箱（袋裝） 3 盒");
    assert.equal(Core.formatEntry({ q: { 箱: 2 } }), "2 箱");
  });
});

describe("停產與固定編號", () => {
  const OFF = ["禪滴綠原酸濾掛式咖啡", "咖啡拿鐵", "西芹蔬果青汁", "西芹粉", "金剛S膠囊", "恆好睡膠囊", "金剛密碼"];
  test("7 項停產商品不在盤點清單、搜尋不到", () => {
    for (const n of OFF) {
      assert.equal(byName(n), undefined, n);
      assert.equal(Core.search(P, n).filter(p => p.name === n).length, 0, n);
    }
  });
  test("停產商品仍保留在程式清單，之後可恢復", () => {
    for (const n of OFF) assert.equal(Core.CATALOG.find(p => p.name === n)?.停產, true, n);
    assert.equal(Core.CATALOG.length, 45);
  });
  test("固定編號不重複", () => assert.equal(new Set(Core.CATALOG.map(p => p.id)).size, Core.CATALOG.length));
  test("留下來的商品編號沒變（舊的盤點紀錄仍對得上）", () => {
    assert.equal(byName("藻一杯").id, 0);
    assert.equal(byName("12 種菌").id, 4);
    assert.equal(byName("淨食番茄").id, 20);
    assert.equal(byName("馬鈴薯脆片（芥末口味）").id, 43);
  });
  test("用編號找商品", () => {
    assert.equal(Core.byId(20).name, "淨食番茄");
    assert.equal(Core.byId(3), undefined);
  });
  test("手機上還留著停產商品的紀錄：不計入已盤點與摘要", () => {
    const es = [entry(3, 1, { 盒: 5 }), entry(algae.id, 1, { 盒: 1 })];
    assert.deepEqual(plain(Core.countedIds(es)), [algae.id]);
    const s = Core.summarize(es, P);
    assert.deepEqual(plain(s.counted), [algae.id]);
    assert.ok(!s.none.includes(3));
  });
  test("已盤點清單依商品清單順序，不是依編號", () => {
    const es = [entry(tomato.id, 1, { 盒: 1 }), entry(algae.id, 1, { 盒: 1 })];
    assert.deepEqual(plain(Core.countedIds(es)), [algae.id, tomato.id]);
  });
});

describe("搜尋", () => {
  test("空白回傳全部", () => assert.equal(Core.search(P, "  ").length, 38));
  test("打「薑」只剩薑一壺", () => assert.deepEqual(plain(Core.search(P, "薑").map(p => p.name)), ["薑一壺"]));
  test("英文不分大小寫", () => assert.deepEqual(plain(Core.search(P, "sod").map(p => p.name)), ["Super SOD-like"]));
  test("找不到回傳空陣列", () => assert.equal(Core.search(P, "不存在").length, 0));
});

describe("數量輸入整理", () => {
  test("去掉非數字", () => assert.equal(Core.sanitizeQty("1a2盒"), "12"));
  test("去掉開頭的 0", () => assert.equal(Core.sanitizeQty("02"), "2"));
  test("單一 0 保留", () => assert.equal(Core.sanitizeQty("0"), "0"));
  test("清空保持空白", () => assert.equal(Core.sanitizeQty(""), ""));
  test("最多 4 位", () => assert.equal(Core.sanitizeQty("123456"), "1234"));
  test("+ 從 0 變 1", () => assert.equal(Core.step("0", 1), "1"));
  test("− 不會低於 0", () => assert.equal(Core.step("0", -1), "0"));
  test("空格按 − 變 0", () => assert.equal(Core.step("", -1), "0"));
});

describe("合計", () => {
  test("沒有紀錄時全部是 0", () => assert.deepEqual(plain(Core.totals([], tomato)), { 箱: 0, 盒: 0, 袋: 0 }));
  test("分筆輸入合併：先 5 盒再 2 箱 = 2 箱 5 盒", () => {
    const es = [entry(tomato.id, 1, { 盒: 5 }), entry(tomato.id, 1, { 箱: 2 })];
    assert.deepEqual(plain(Core.totals(es, tomato)), { 箱: 2, 盒: 5, 袋: 0 });
  });
  test("10 盒減 3 盒 = 7 盒", () => {
    const es = [entry(algae.id, 1, { 盒: 10 }), entry(algae.id, -1, { 盒: 3 })];
    assert.deepEqual(plain(Core.totals(es, algae)), { 箱: 0, 盒: 7, 袋: 0 });
  });
  test("不會算到別的商品", () => {
    const es = [entry(algae.id, 1, { 盒: 10 }), entry(tomato.id, 1, { 盒: 1 })];
    assert.equal(Core.totals(es, algae).盒, 10);
  });
  test("預覽這筆之後的結果", () => {
    const es = [entry(algae.id, 1, { 盒: 10 })];
    assert.deepEqual(plain(Core.preview(es, algae, { 箱: "0", 盒: "3", 袋: "0" }, -1)), { 箱: 0, 盒: 7, 袋: 0 });
  });
});

describe("袋的增加與減少", () => {
  test("只填袋，箱盒保持 0：可送出，只記袋", () => {
    const r = Core.validate({ who: "王", product: algae, sign: 1, entries: [], raw: { 箱: "0", 盒: "0", 袋: "6" } });
    assert.equal(r.ok, true);
    assert.deepEqual(plain(r.q), { 袋: 6 });
  });
  test("箱、盒、袋同時增加後合計", () => {
    const es = [entry(algae.id, 1, { 箱: 1, 盒: 2, 袋: 3 }), entry(algae.id, 1, { 袋: 4 })];
    assert.deepEqual(plain(Core.totals(es, algae)), { 箱: 1, 盒: 2, 袋: 7 });
  });
  test("減少袋：6 袋減 2 袋 = 4 袋，箱盒不變", () => {
    const es = [entry(algae.id, 1, { 箱: 1, 袋: 6 }), entry(algae.id, -1, { 袋: 2 })];
    assert.deepEqual(plain(Core.totals(es, algae)), { 箱: 1, 盒: 0, 袋: 4 });
  });
  test("減少袋超過現有數量 → 指出袋", () => {
    const es = [entry(algae.id, 1, { 盒: 5, 袋: 1 })];
    const r = Core.validate({ who: "王", product: algae, sign: -1, entries: es, raw: { 箱: "0", 盒: "0", 袋: "2" } });
    assert.equal(r.ok, false);
    assert.deepEqual(plain(r.error.units), ["袋"]);
    assert.match(r.error.message, /袋目前只有 1，不能減 2/);
  });
  test("同時減盒和袋，兩格都檢查", () => {
    const es = [entry(algae.id, 1, { 盒: 5, 袋: 1 })];
    assert.equal(Core.validate({ who: "王", product: algae, sign: -1, entries: es, raw: { 箱: "0", 盒: "3", 袋: "1" } }).ok, true);
    const bad = Core.validate({ who: "王", product: algae, sign: -1, entries: es, raw: { 箱: "0", 盒: "3", 袋: "5" } });
    assert.deepEqual(plain(bad.error.units), ["袋"]);
  });
  test("袋格被清空 → 指出袋", () => {
    const r = Core.validate({ who: "王", product: algae, sign: 1, entries: [], raw: { 箱: "0", 盒: "1", 袋: "" } });
    assert.deepEqual(plain(r.error.units), ["袋"]);
  });
  test("螺旋藻的第二格是罐，可增可減", () => {
    const es = [entry(spirulina.id, 1, { 罐: 8 }), entry(spirulina.id, -1, { 罐: 3 })];
    assert.deepEqual(plain(Core.totals(es, spirulina)), { 箱: 0, 罐: 5, 袋: 0 });
  });
  test("舊版只有箱盒的紀錄，換成三格後仍可正確合計", () => {
    const es = [{ id: 1, pid: algae.id, sign: 1, q: { 箱: 2, 盒: 5 }, t: 0 }];
    assert.deepEqual(plain(Core.totals(es, algae)), { 箱: 2, 盒: 5, 袋: 0 });
  });
});

describe("檢查輸入", () => {
  const base = { who: "王阿姨", product: tomato, sign: 1, entries: [] };
  test("盤點人空白 → 指向名字欄", () => {
    const r = Core.validate({ ...base, who: "  ", raw: { 箱: "0", 盒: "2", 袋: "0" } });
    assert.equal(r.ok, false);
    assert.equal(r.error.field, "who");
  });
  test("預設 0 的格子可以直接送出", () => {
    const r = Core.validate({ ...base, raw: { 箱: "0", 盒: "2", 袋: "0" } });
    assert.equal(r.ok, true);
    assert.deepEqual(plain(r.q), { 盒: 2 });
  });
  test("清空的格子 → 列出是哪幾格", () => {
    const r = Core.validate({ ...base, raw: { 箱: "", 盒: "2", 袋: "" } });
    assert.equal(r.ok, false);
    assert.equal(r.error.field, "qty");
    assert.deepEqual(plain(r.error.units), ["箱", "袋"]);
    assert.match(r.error.message, /箱、袋/);
  });
  test("增加模式全部 0 可送出（代表庫存 0）", () => {
    const r = Core.validate({ ...base, raw: { 箱: "0", 盒: "0", 袋: "0" } });
    assert.equal(r.ok, true);
    assert.deepEqual(plain(r.q), {});
  });
  test("減少模式全部 0 → 錯誤", () => {
    const r = Core.validate({ ...base, sign: -1, raw: { 箱: "0", 盒: "0", 袋: "0" } });
    assert.equal(r.ok, false);
    assert.match(r.error.message, /減少的數量都是 0/);
  });
  test("減少超過現有數量 → 指出那一格", () => {
    const es = [entry(tomato.id, 1, { 盒: 2 })];
    const r = Core.validate({ ...base, sign: -1, entries: es, raw: { 箱: "0", 盒: "3", 袋: "0" } });
    assert.equal(r.ok, false);
    assert.deepEqual(plain(r.error.units), ["盒"]);
    assert.match(r.error.message, /盒目前只有 2，不能減 3/);
  });
  test("減少剛好等於現有數量可以", () => {
    const es = [entry(tomato.id, 1, { 盒: 3 })];
    assert.equal(Core.validate({ ...base, sign: -1, entries: es, raw: { 箱: "0", 盒: "3", 袋: "0" } }).ok, true);
  });
  test("名字檢查優先於空格檢查", () => {
    const r = Core.validate({ ...base, who: "", raw: { 箱: "", 盒: "", 袋: "" } });
    assert.equal(r.error.field, "who");
  });
});

describe("新增與刪除紀錄", () => {
  test("新增不改動原陣列", () => {
    const a = [];
    const b = Core.addEntry(a, { id: 1, pid: 0, sign: 1, q: { 盒: 1 }, t: 0 });
    assert.equal(a.length, 0);
    assert.equal(b.length, 1);
  });
  test("刪除單筆後合計重算", () => {
    const es = [entry(algae.id, 1, { 盒: 10 }, 1), entry(algae.id, -1, { 盒: 3 }, 2)];
    assert.equal(Core.totals(Core.removeEntry(es, 2), algae).盒, 10);
  });
  test("已盤點判斷", () => {
    assert.equal(Core.isCounted([entry(algae.id, 1, {})], algae.id), true);
    assert.equal(Core.isCounted([], algae.id), false);
  });
});

describe("摘要", () => {
  test("分成有庫存、庫存 0、沒盤點三區", () => {
    const es = [entry(algae.id, 1, { 盒: 4 }), entry(tomato.id, 1, {}), entry(1, 1, { 盒: 2 }), entry(1, -1, { 盒: 2 })];
    const s = Core.summarize(es, P);
    assert.deepEqual(plain(s.has), [algae.id]);
    assert.deepEqual(plain(s.zero).sort((a, b) => a - b), [1, tomato.id]);
    assert.equal(s.none.length, 38 - 3);
    assert.ok(!s.none.includes(algae.id));
  });
  test("依商品清單順序排列", () => {
    const es = [entry(tomato.id, 1, { 盒: 1 }), entry(algae.id, 1, { 盒: 1 })];
    assert.deepEqual(plain(Core.summarize(es, P).has), [algae.id, tomato.id]);
  });
});

describe("字體大小", () => {
  test("四個等級：小、標準、大、特大，由小到大", () => {
    assert.deepEqual(plain(Core.FONT_SCALES.map(f => f.label)), ["小", "標準", "大", "特大"]);
    const sc = Core.FONT_SCALES.map(f => f.scale);
    assert.deepEqual(plain(sc), plain([...sc].sort((a, b) => a - b)));
  });
  test("沒設定過是標準（1 倍）", () => assert.equal(Core.fontScale(null).scale, 1));
  test("壞掉的設定回到標準", () => assert.equal(Core.fontScale("亂碼").id, "m"));
  test("特大是 1.3 倍、小是 0.85 倍", () => {
    assert.equal(Core.fontScale("xl").scale, 1.3);
    assert.equal(Core.fontScale("s").scale, 0.85);
  });
  test("字體設定與盤點資料分開存", () => assert.notEqual(Core.FONT_KEY, Core.STORAGE_KEY));
});

describe("格式與暫存", () => {
  test("合計文字", () => assert.equal(Core.formatTotals({ 箱: 2, 盒: 5 }, ["箱", "盒"]), "2 箱　5 盒"));
  test("全部 0 的紀錄顯示「全部 0」", () => assert.equal(Core.formatEntry({ q: {} }), "全部 0"));
  test("日期補零", () => assert.equal(Core.dateStr(new Date(2026, 0, 5)), "2026/01/05"));
  test("壞掉的暫存當作空的", () => assert.deepEqual(plain(Core.loadState("{壞掉")), { who: "", entries: [] }));
  test("沒有暫存", () => assert.deepEqual(plain(Core.loadState(null)), { who: "", entries: [] }));
  test("正常暫存讀回", () => {
    const s = Core.loadState(JSON.stringify({ who: "王", entries: [{ id: 1 }] }));
    assert.equal(s.who, "王");
    assert.equal(s.entries.length, 1);
  });
});

describe("開啟時詢問用的時間", () => {
  test("沒有紀錄時是 null", () => assert.equal(Core.lastEntryTime([]), null));
  test("取最後一筆的時間（不管順序）", () => {
    assert.equal(Core.lastEntryTime([{ t: 5 }, { t: 30 }, { t: 12 }]), 30);
  });
  test("時間沒記到時當作 0", () => assert.equal(Core.lastEntryTime([{}]), 0));
  test("顯示成 月/日 時:分", () => {
    assert.equal(Core.timeStr(new Date(2026, 11, 24, 15, 5)), "12/24 15:05");
    assert.equal(Core.timeStr(new Date(2026, 0, 3, 9, 30)), "1/3 9:30");
  });
});
