/* 畫面操作：所有計算交給 Core */
(() => {
  const P = Core.PRODUCTS;
  const $ = id => document.getElementById(id);
  const store = {
    get: () => { try { return localStorage.getItem(Core.STORAGE_KEY); } catch (e) { return null; } },
    set: v => { try { localStorage.setItem(Core.STORAGE_KEY, v); } catch (e) { /* 無法暫存時照常使用 */ } },
  };
  let S = Core.loadState(store.get()), cur = null, sign = 1, inner = null, armed = null, resetArmed = false, resetTimer = null, lastBlob = null;
  const save = () => store.set(JSON.stringify(S));
  const dateStr = Core.dateStr(new Date());

  $("today").textContent = dateStr;

  /* ---------- 字體大小 ---------- */
  const fontStore = {
    get: () => { try { return localStorage.getItem(Core.FONT_KEY); } catch (e) { return null; } },
    set: v => { try { localStorage.setItem(Core.FONT_KEY, v); } catch (e) { /* 無法暫存時只影響這次 */ } },
  };
  const sampleSize = { s: 17, m: 20, l: 24, xl: 28 };
  function applyFont(id) {
    const f = Core.fontScale(id);
    document.documentElement.style.setProperty("--zoom", String(f.scale));
    document.documentElement.dataset.font = f.id;
    $("sizes").innerHTML = Core.FONT_SCALES.map(o => `<button data-font="${o.id}" aria-pressed="${o.id === f.id}">
      <span style="font-size:${sampleSize[o.id]}px">字</span><small>${o.label}</small></button>`).join("");
  }
  applyFont(fontStore.get());
  const toggleSettings = open => { $("settings").hidden = !open; $("settingsBtn").setAttribute("aria-expanded", String(open)); };
  $("settingsBtn").addEventListener("click", () => toggleSettings($("settings").hidden));
  $("settingsDone").addEventListener("click", () => toggleSettings(false));
  $("sizes").addEventListener("click", e => {
    const b = e.target.closest("button[data-font]"); if (!b) return;
    fontStore.set(b.dataset.font); applyFont(b.dataset.font);
  });
  $("who").value = S.who;
  $("who").addEventListener("input", e => {
    S.who = e.target.value.trim(); save();
    $("who").classList.remove("bad"); $("whoErr").hidden = true;
    dropSummary();
  });

  /* ---------- 選商品 ---------- */
  function renderList() {
    const items = Core.search(P, $("q").value);
    $("plist").innerHTML = items.length
      ? items.map(p => `<button data-id="${p.id}"><span>${p.name}</span>${Core.isCounted(S.entries, p.id) ? '<span class="tag">已盤點</span>' : ""}</button>`).join("")
      : '<p class="empty" id="noMatch" style="padding:14px">找不到這個商品，換個字試試。</p>';
  }
  const closeKb = () => $("q").blur();
  $("q").addEventListener("input", renderList);
  $("q").addEventListener("focus", () => { $("kbDone").hidden = false; setTimeout(() => $("pick").scrollIntoView({ behavior: "smooth", block: "start" }), 300); });
  $("q").addEventListener("blur", () => setTimeout(() => { $("kbDone").hidden = true; }, 150));
  $("q").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); closeKb(); } });
  $("q").addEventListener("search", closeKb);
  $("kbDone").addEventListener("click", closeKb);
  $("plist").addEventListener("touchstart", closeKb, { passive: true });
  $("plist").addEventListener("scroll", closeKb, { passive: true });
  $("plist").addEventListener("click", e => { const b = e.target.closest("button[data-id]"); if (b) choose(+b.dataset.id); });

  function choose(pid) {
    cur = pid; sign = 1; inner = null;
    const p = Core.byId(pid);
    $("chosenName").textContent = p.name;
    $("chosen").hidden = false; $("pickBox").hidden = true; $("plist").hidden = true; $("enter").hidden = false;
    barFor(true);
    const qtyRow = u => `<div class="qty"><span class="u">${u}<span class="now" data-now="${u}"></span></span>
      <button data-step="-1" data-u="${u}" aria-label="${u}減一">−</button>
      <input type="text" inputmode="numeric" id="q-${u}" data-u="${u}" value="0" aria-label="${u}數量">
      <button data-step="1" data-u="${u}" aria-label="${u}加一">＋</button></div>`;
    // 箱子那一格下面選「這幾箱裡面是」袋裝／盒裝（螺旋藻是袋裝／罐裝）
    $("qtys").innerHTML = `<div class="boxgrp">${qtyRow("箱")}
      <p class="inner-q" id="innerQ">這幾箱裡面是：</p>
      <div class="inner" id="inner" role="group" aria-labelledby="innerQ">${p.inners.map(i =>
        `<button data-inner="${i}" aria-pressed="false"><span>${i}裝</span><small data-nowin="${i}"></small></button>`).join("")}</div>
      <p class="hint">兩種箱子都有？先加入一種，再加一筆另一種。</p></div>` + p.units.slice(1).map(qtyRow).join("");
    update();
    $("enter").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  /* 底部固定按鈕跟著步驟換：填數量時是「加入」／「確定減少」，其他時候是「完成，產生摘要圖」。
   * 填完數量順手按最下面的按鈕就是加入，不會誤按到完成 */
  function barFor(entering) {
    $("addBtn").hidden = !entering; $("done").hidden = entering;
  }
  function backToPick() {
    cur = null; $("chosen").hidden = true; $("pickBox").hidden = false; $("plist").hidden = false; $("enter").hidden = true;
    barFor(false);
    $("q").value = ""; renderList();
  }
  $("change").addEventListener("click", backToPick);

  /* ---------- 填數量 ---------- */
  const raw = () => Object.fromEntries(Core.byId(cur).units.map(u => [u, $("q-" + u).value]));
  $("mAdd").addEventListener("click", () => { sign = 1; update(); });
  $("mSub").addEventListener("click", () => { sign = -1; update(); });
  $("qtys").addEventListener("click", e => {
    const ib = e.target.closest("button[data-inner]");
    if (ib) { inner = ib.dataset.inner; document.querySelectorAll("#inner button").forEach(x => x.classList.remove("bad")); update(); return; }
    const b = e.target.closest("button[data-step]"); if (!b) return;
    const i = $("q-" + b.dataset.u); i.value = Core.step(i.value, +b.dataset.step); i.classList.remove("bad"); update();
  });
  $("qtys").addEventListener("input", e => {
    if (!e.target.matches("input")) return;
    e.target.value = Core.sanitizeQty(e.target.value); e.target.classList.remove("bad"); update();
  });
  $("qtys").addEventListener("focusin", e => { if (e.target.matches("input")) setTimeout(() => e.target.select(), 0); });

  function update() {
    if (cur == null) return;
    const p = Core.byId(cur), has = Core.isCounted(S.entries, cur), t = Core.totals(S.entries, p);
    $("mAdd").className = sign > 0 ? "on-add" : ""; $("mSub").className = sign < 0 ? "on-sub" : "";
    $("mAdd").textContent = "＋ 增加";
    $("mSub").textContent = "－ 減少";
    $("mAdd").setAttribute("aria-pressed", String(sign > 0));
    $("mSub").setAttribute("aria-pressed", String(sign < 0));
    $("addBtn").classList.toggle("sub", sign < 0);
    $("addBtn").textContent = sign < 0 ? "確定減少" : "加入";
    const bt = Core.boxTotals(S.entries, p);
    // 箱子的「目前」寫在袋裝／盒裝按鈕上，分開看得比較清楚
    document.querySelectorAll("[data-now]").forEach(el => { el.textContent = has && el.dataset.now !== "箱" ? `目前 ${t[el.dataset.now]}` : ""; });
    document.querySelectorAll("[data-nowin]").forEach(el => { el.textContent = has ? `目前 ${bt[el.dataset.nowin]} 箱` : ""; });
    document.querySelectorAll("#inner button").forEach(b => {
      const on = b.dataset.inner === inner; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
    });
    const r = raw(), anyQty = p.units.some(u => (parseInt(r[u], 10) || 0) > 0);
    if (has && anyQty) {
      const pb = Core.previewBoxes(S.entries, p, r, sign, inner);
      $("result").hidden = false;
      $("result").innerHTML = pb ? `這筆之後：<b>${Core.formatTotals(Core.preview(S.entries, p, r, sign), p.units, pb)}</b>`
        : "這筆之後：選好「這幾箱裡面是」就會算出來";
    } else $("result").hidden = true;
    $("err").hidden = true;
  }

  function showError(err) {
    if (err.field === "who") {
      $("who").classList.add("bad"); $("whoErr").textContent = err.message; $("whoErr").hidden = false;
      $("who").scrollIntoView({ behavior: "smooth", block: "center" }); $("who").focus({ preventScroll: true });
      return;
    }
    $("err").textContent = err.message; $("err").hidden = false;
    if (err.field === "inner") {
      const bs = document.querySelectorAll("#inner button");
      bs.forEach(b => b.classList.add("bad"));
      $("inner").scrollIntoView({ behavior: "smooth", block: "center" }); bs[0].focus({ preventScroll: true });
      return;
    }
    err.units.forEach(u => $("q-" + u).classList.add("bad"));
    const f = $("q-" + err.units[0]);
    f.scrollIntoView({ behavior: "smooth", block: "center" }); f.focus({ preventScroll: true });
  }

  $("addBtn").addEventListener("click", () => {
    const res = Core.validate({ who: $("who").value, product: Core.byId(cur), raw: raw(), sign, entries: S.entries, inner });
    if (!res.ok) { showError(res.error); return; }
    S.entries = Core.addEntry(S.entries, { id: Date.now() + Math.random(), pid: cur, sign, q: res.q, t: Date.now(), inner: res.inner });
    save(); dropSummary(); backToPick(); renderRows();
    $("pick").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  // 資料一改（加入、刪除、改盤點人），舊的摘要圖就不對了：收起來，要再按「完成」重新產生
  const esc = t => String(t).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  // 摘要圖的替代文字：每項商品一行，跟圖上的數量一樣（報讀器、測試都看得到內容）
  const altText = () => "盤點摘要圖：" + Core.summarize(S.entries, P).has.map(pid => {
    const p = Core.byId(pid);
    return `${p.name} ${Core.formatTotals(Core.totals(S.entries, p), p.units, Core.boxTotals(S.entries, p))}`;
  }).join("；");
  function dropSummary() {
    if ($("outCard").hidden) return;
    $("outCard").hidden = true; $("out").innerHTML = "";
  }

  // 合計格子；.sep 是看不到的「　」，讓報讀器和文字內容仍是「2 箱（袋裝）　5 盒　0 袋」
  const tiles = p => {
    const ps = Core.parts(Core.totals(S.entries, p), p.units, Core.boxTotals(S.entries, p));
    // 4 格排成 2×2，其他一排最多 3 格
    const c = ps.length === 4 ? 2 : Math.min(ps.length, 3);
    return [`<div class="tot${ps.length % 2 ? " odd" : ""}" style="--c:${c}">`, ps.map(([n, u], i) => `<span class="pt${n ? "" : " zero"}"><b>${n}</b> <small>${u}</small>${i < ps.length - 1 ? '<span class="sep">　</span>' : ""}</span>`).join(""), "</div>"].join("");
  };

  /* ---------- 已盤點清單 ---------- */
  function renderRows() {
    const ids = Core.countedIds(S.entries);
    $("cnt").textContent = ids.length ? `（${ids.length} 項）` : "";
    if (!ids.length) { $("rows").innerHTML = '<p class="empty">還沒有資料。從上面選一個商品開始。</p>'; return; }
    $("rows").innerHTML = ids.map(pid => {
      const p = Core.byId(pid);
      const es = S.entries.filter(e => e.pid === pid).map(e => {
        const tm = new Date(e.t), hm = `${tm.getHours()}:${String(tm.getMinutes()).padStart(2, "0")}`;
        return `<div class="entry"><span class="${e.sign < 0 ? "sub" : ""}"><span class="nw">${hm}　${e.sign < 0 ? "減少" : "增加"}</span> ${Object.keys(e.q).length
          ? Object.entries(e.q).map(([u, v]) => `<span class="nw">${Core.formatEntry({ q: { [u]: v }, inner: e.inner })}</span>`).join(" ")
          : Core.formatEntry(e)}</span>
          <button data-del="${e.id}" class="${armed === e.id ? "sure" : ""}">${armed === e.id ? "確定刪除" : "刪除"}</button></div>`;
      }).join("");
      return `<div class="row" data-pid="${pid}"><div class="row-head"><span class="nm">${p.name}</span>${tiles(p)}</div>${es}</div>`;
    }).join("");
  }
  $("rows").addEventListener("click", e => {
    const b = e.target.closest("button[data-del]"); if (!b) return;
    const id = +b.dataset.del;
    if (armed === id) { S.entries = Core.removeEntry(S.entries, id); armed = null; save(); dropSummary(); renderList(); } else armed = id;
    renderRows();
  });

  /* ---------- 摘要圖 ---------- */
  function draw() {
    const sum = Core.summarize(S.entries, P);
    const W = 1080, pad = 64, rowH = 96, F = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
    const c = document.createElement("canvas"), x = c.getContext("2d");
    const wrap = (txt, max, font) => {
      x.font = font; const out = []; let line = "";
      for (const part of txt.split("、")) { const t = line ? line + "、" + part : part; if (x.measureText(t).width > max && line) { out.push(line + "、"); line = part; } else line = t; }
      if (line) out.push(line); return out;
    };
    const zLines = sum.zero.length ? wrap(sum.zero.map(i => Core.byId(i).name).join("、"), W - pad * 2 - 48, `36px ${F}`) : [];
    // 每列先量好：數量太寬、商品名稱放不下時，數量改放第二行（列變高），名稱不截斷
    const measure = (font, t) => { x.font = font; return x.measureText(t).width; };
    const rowsInfo = sum.has.map(pid => {
      const p = Core.byId(pid), ps = Core.parts(Core.totals(S.entries, p), p.units, Core.boxTotals(S.entries, p));
      const qw = ps.reduce((a, [n, u]) => a + measure(`32px ${F}`, u) + 8 + measure(`bold 52px ${F}`, String(n)) + 28, 0);
      const two = measure(`44px ${F}`, p.name) > W - pad * 2 - 32 - qw - 24;
      return { pid, p, ps, two, h: two ? 160 : rowH };
    });
    let H = pad + 170 + (rowsInfo.reduce((a, r) => a + r.h, 0) || rowH) + 40;
    if (zLines.length) H += 120 + zLines.length * 54;
    c.width = W; c.height = H + pad;
    const roundRect = (a, b, w, h, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.fill(); };
    x.fillStyle = "#ffffff"; x.fillRect(0, 0, W, c.height);
    x.fillStyle = "#0d6b6e"; x.fillRect(0, 0, W, 16);
    let y = pad + 40;
    x.fillStyle = "#15242a"; x.font = `bold 64px ${F}`; x.fillText("倉庫盤點結果", pad, y + 20);
    x.font = `44px ${F}`; x.textAlign = "right"; x.fillStyle = "#52646b"; x.fillText(dateStr, W - pad, y + 20); x.textAlign = "left";
    y += 80; x.font = `36px ${F}`; x.fillText(`共 ${sum.counted.length} 項商品${S.who ? "・盤點人：" + S.who : ""}`, pad, y);
    y += 40; x.fillStyle = "#15242a"; x.fillRect(pad, y, W - pad * 2, 3);
    if (!sum.has.length) { x.fillStyle = "#52646b"; x.font = `40px ${F}`; x.fillText("沒有庫存大於 0 的商品", pad, y + rowH - 30); y += rowH; }
    rowsInfo.forEach(({ p, ps, two, h }, i) => {
      if (i % 2) { x.fillStyle = "#eef4f3"; x.fillRect(pad, y + 3, W - pad * 2, h); }
      const ny = two ? y + 62 : y + rowH / 2 + 18, by = two ? y + 132 : ny;
      x.fillStyle = "#15242a"; x.font = `44px ${F}`;
      let nm = p.name; while (x.measureText(nm).width > W - pad * 2 - 32 && nm.length > 2) nm = nm.slice(0, -1);
      if (nm !== p.name) nm += "…";
      x.fillText(nm, pad + 16, ny);
      x.textAlign = "right"; let rx = W - pad - 16;
      [...ps].reverse().forEach(([n, u]) => {
        x.font = `32px ${F}`; x.fillStyle = "#52646b"; x.fillText(u, rx, by); rx -= x.measureText(u).width + 8;
        x.font = `bold 52px ${F}`; x.fillStyle = n ? "#15242a" : "#9aa9ad"; x.fillText(String(n), rx, by); rx -= x.measureText(String(n)).width + 28;
      });
      x.textAlign = "left"; y += h; x.fillStyle = "#cfd9d8"; x.fillRect(pad, y, W - pad * 2, 2);
    });
    y += 40;
    const box = (lines, title, bg, ink, font, lh) => {
      const h = 90 + lines.length * lh; x.fillStyle = bg; roundRect(pad, y, W - pad * 2, h, 20);
      x.fillStyle = ink; x.font = `bold 38px ${F}`; x.fillText(title, pad + 24, y + 60);
      x.font = font; lines.forEach((l, i) => x.fillText(l, pad + 24, y + 60 + lh * (i + 1))); y += h + 30;
    };
    if (zLines.length) box(zLines, `庫存為 0（${sum.zero.length} 項）`, "#fbefc9", "#6b4c00", `36px ${F}`, 54);
    c.dataset.sections = ["list", ...(zLines.length ? ["zero"] : [])].join(",");
    return c;
  }

  $("done").addEventListener("click", async () => {
    if (!S.entries.length) {
      $("outCard").hidden = false;
      $("out").innerHTML = '<p class="err" id="noData">還沒有盤點資料，先加入至少一項商品。</p>';
      $("outCard").scrollIntoView({ behavior: "smooth" }); return;
    }
    const res = Core.validate({ who: $("who").value, product: { units: [] }, raw: {}, sign: 1, entries: [] });
    if (!res.ok) { showError(res.error); return; }
    try { await Promise.race([document.fonts.load('44px "Noto Sans TC"'), new Promise(r => setTimeout(r, 1500))]); } catch (e) { /* 字型載不到就用系統字 */ }
    const c = draw();
    c.toBlob(b => { lastBlob = b; }, "image/png");
    $("out").innerHTML = `<img id="summaryImg" src="${c.toDataURL("image/png")}" alt="${esc(altText())}" data-sections="${c.dataset.sections}">`;
    $("outCard").hidden = false; $("outCard").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("share").addEventListener("click", async () => {
    try {
      if (!lastBlob || !navigator.canShare) throw 0;
      const f = new File([lastBlob], `盤點_${dateStr.replace(/\//g, "")}.png`, { type: "image/png" });
      if (!navigator.canShare({ files: [f] })) throw 0;
      await navigator.share({ files: [f], title: "倉庫盤點結果" });
    } catch (e) {
      $("share").textContent = "請長按上面的圖片分享";
      setTimeout(() => { $("share").textContent = "分享"; }, 3000);
    }
  });
  $("back").addEventListener("click", () => { $("outCard").hidden = true; $("pick").scrollIntoView({ behavior: "smooth" }); });

  const resetLabel = () => { resetArmed = false; $("reset").textContent = "清空，開始新的盤點"; $("reset").classList.remove("sure"); };
  $("reset").addEventListener("click", () => {
    clearTimeout(resetTimer);
    if (!resetArmed) {
      resetArmed = true; $("reset").textContent = "再按一次確定清空"; $("reset").classList.add("sure");
      resetTimer = setTimeout(resetLabel, 4000); return;
    }
    S.entries = []; save(); resetLabel();
    dropSummary(); backToPick(); renderRows(); window.scrollTo({ top: 0, behavior: "smooth" });
  });

  /* ---------- 開啟時詢問：新的盤點還是繼續上次的 ----------
   * 上次盤點完常常直接關掉，紀錄沒清空，下次就新舊混在一起。
   * 所以每次打開（或重新整理）時，只要還有上次的紀錄，就先問；選新的盤點要再確認一次才清空。 */
  const blockPage = on => { document.querySelector("main").inert = on; document.querySelector(".bar").inert = on; };
  function askStep(sure) {
    $("askStart").hidden = sure; $("askSure").hidden = !sure;
    $(sure ? "askBack" : "askNew").focus();
  }
  function closeAsk() { $("ask").hidden = true; blockPage(false); }
  function openAsk() {
    const n = Core.countedIds(S.entries).length;
    if (!n) return;
    const t = Core.lastEntryTime(S.entries);
    $("askStartD").textContent = `共 ${n} 項商品${t ? `，最後一筆是 ${Core.timeStr(new Date(t))}` : ""}。`;
    $("askSureD").textContent = `上次的 ${n} 項商品紀錄會全部刪掉，刪了就找不回來。`;
    $("ask").hidden = false; blockPage(true); askStep(false);
  }
  $("askKeep").addEventListener("click", closeAsk);
  $("askNew").addEventListener("click", () => askStep(true));
  $("askBack").addEventListener("click", () => askStep(false));
  $("askClear").addEventListener("click", () => {
    S.entries = []; save(); resetLabel();
    dropSummary(); backToPick(); renderRows(); closeAsk(); window.scrollTo({ top: 0 });
  });

  renderList(); renderRows(); openAsk();
})();
