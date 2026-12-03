(function () {
  var App = window.KakeiboApp;
  var S = App.Store;

  var archiveGranularity = "month";

  function buildPieChartHtml(items, useMyShareOnly) {
    var filtered = (items || []).filter(function (e) {
      var amt = useMyShareOnly ? S.getMyShareAmount(e) : (Number(e.amount) || 0);
      return e.source !== "advance" && amt > 0;
    });

    if (filtered.length === 0) {
      var emptyMsg = S.isPartner()
        ? "支出データがありません（円グラフ）"
        : "立替経費を除いた支出データがありません（円グラフ）";
      return '<div class="pie-wrap-box"><div style="font-size:12px;font-weight:800;color:var(--ink-sub);">' + emptyMsg + '</div></div>';
    }

    var tagTotals = {};
    var grandTotal = 0;
    filtered.forEach(function (e) {
      var amt = useMyShareOnly ? S.getMyShareAmount(e) : (Number(e.amount) || 0);
      grandTotal += amt;
      var tags = Array.isArray(e.tags) && e.tags.length > 0 ? e.tags : ["未分類"];
      if (tags.length === 1 && tags[0] === "未分類") {
        tagTotals["未分類"] = (tagTotals["未分類"] || 0) + amt;
      } else {
        var tagAmtMap = S.getExpenseTagAmountsMap(e, amt);
        tags.forEach(function (t) {
          var key = String(t || "未分類");
          tagTotals[key] = (tagTotals[key] || 0) + (Number(tagAmtMap[key]) || 0);
        });
      }
    });

    var entries = Object.keys(tagTotals)
      .map(function (k) {
        return { tag: k, amount: Math.round(tagTotals[k]), color: S.getTagColor(k) };
      })
      .filter(function (x) { return x.amount > 0; })
      .sort(function (a, b) { return b.amount - a.amount; });

    if (entries.length === 0 || grandTotal <= 0) {
      return '<div class="pie-wrap-box"><div style="font-size:12px;font-weight:800;color:var(--ink-sub);">支出データがありません（円グラフ）</div></div>';
    }

    var cx = 56, cy = 56, r = 46, currentAngle = -Math.PI / 2, svgPaths = "";
    entries.forEach(function (ent) {
      var ratio = ent.amount / grandTotal;
      var sweep = ratio * Math.PI * 2;
      if (entries.length === 1 || ratio >= 0.9999) {
        svgPaths += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + ent.color + '" />';
      } else {
        var x1 = cx + r * Math.cos(currentAngle);
        var y1 = cy + r * Math.sin(currentAngle);
        var endAngle = currentAngle + sweep;
        var x2 = cx + r * Math.cos(endAngle);
        var y2 = cy + r * Math.sin(endAngle);
        var largeArc = sweep > Math.PI ? 1 : 0;
        svgPaths +=
          '<path d="M ' + cx + ' ' + cy + ' L ' + x1.toFixed(2) + ' ' + y1.toFixed(2) +
          ' A ' + r + ' ' + r + ' 0 ' + largeArc + ' 1 ' + x2.toFixed(2) + ' ' + y2.toFixed(2) +
          ' Z" fill="' + ent.color + '" />';
        currentAngle = endAngle;
      }
    });

    var legendHtml = entries.map(function (ent) {
      var pct = Math.round((ent.amount / grandTotal) * 100);
      return (
        '<div class="pie-legend-item">' +
        '<span class="pie-legend-left"><span class="dot" style="background:' + ent.color + ';"></span><span>' + S.escapeHtml(ent.tag) + ' (' + pct + '%)</span></span>' +
        '<span>' + S.formatYen(ent.amount) + '</span></div>'
      );
    }).join("");

    var pieHeaderTitle = (useMyShareOnly && S.isPartner())
      ? "支出タグ内訳（計 " + S.formatYen(grandTotal) + "）"
      : "支出タグ内訳（立替経費除外・計 " + S.formatYen(grandTotal) + "）";

    return (
      '<div class="pie-wrap-box">' +
      '<div style="width:100%;font-size:12px;font-weight:900;color:var(--ink-main);">' + pieHeaderTitle + '</div>' +
      '<div class="pie-chart-row">' +
      '<svg width="112" height="112" viewBox="0 0 112 112" aria-label="支出タグ円グラフ">' + svgPaths + '</svg>' +
      '<div class="pie-legend-list">' + legendHtml + '</div>' +
      '</div></div>'
    );
  }

  function buildPaymentSummaryHtml(items) {
    var totals = {};
    S.getPaymentMethods().forEach(function (pm) { totals[pm] = 0; });
    (items || []).forEach(function (e) {
      var myAmt = S.getMyShareAmount(e);
      if (myAmt <= 0) return;
      var pm = e.paymentMethod || S.getPaymentMethods()[0];
      totals[pm] = (totals[pm] || 0) + myAmt;
    });

    var rows = Object.keys(totals).map(function (pm) {
      return '<div class="memo-summary-row"><span>' + S.escapeHtml(pm) + '</span><span>' + S.formatYen(totals[pm]) + '</span></div>';
    }).join("");

    return '<div class="memo-summary-list">' + rows + '</div>';
  }

  function populateHouseholdMonths() {
    var sel = document.getElementById("householdMonthSelect");
    if (!sel) return;
    var prevVal = sel.value;
    var today = S.getTodayLocal();
    var ymSet = {};
    for (var i = -6; i <= 1; i++) {
      var dt = new Date(today.year, today.month - 1 + i, 1);
      ymSet[dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0")] = true;
    }
    S.expenses.forEach(function (e) {
      if (e.scope === "shared" && e.date) ymSet[String(e.date).slice(0, 7)] = true;
    });

    var sortedYms = Object.keys(ymSet).sort(function (a, b) { return b.localeCompare(a); });
    sel.innerHTML = sortedYms.map(function (ym) {
      var p = ym.split("-");
      return '<option value="' + ym + '">' + Number(p[0]) + '年' + Number(p[1]) + '月</option>';
    }).join("");

    sel.value = (prevVal && ymSet[prevVal]) ? prevVal : today.ym;
  }

  function renderHousehold() {
    populateHouseholdMonths();
    var sel = document.getElementById("householdMonthSelect");
    var ym = sel ? sel.value : S.getTodayLocal().ym;
    var sumArea = document.getElementById("householdSummaryArea");
    var fixedList = document.getElementById("householdFixedList");
    var histList = document.getElementById("householdHistoryList");
    var countEl = document.getElementById("householdItemCount");
    if (!sumArea || !fixedList || !histList) return;

    var meLabel = S.getUserLabel("me");
    var ptLabel = S.getUserLabel("partner");

    var sharedExpenses = S.expenses.filter(function (e) {
      return e.scope === "shared" && String(e.date || "").slice(0, 7) === ym;
    });

    var expTotal = 0, expMe = 0, expPt = 0;
    sharedExpenses.forEach(function (e) {
      var amt = Number(e.amount) || 0;
      var alloc = S.resolveBurdenAllocations(amt, "shared", e.burdenType, e.burdenAmounts, e.owner).allocations;
      expTotal += amt;
      expMe += alloc.me;
      expPt += alloc.partner;
    });

    var mySharedFixed = (S.state.fixedItems || [])
      .filter(function (it) { return it.shared === true; })
      .map(function (it) { return { name: it.name, amount: Number(it.amount) || 0, owner: S.currentUser || "me" }; });
    var allSharedFixed = mySharedFixed.concat(S.partnerSharedFixed || []);

    var fixedMe = 0, fixedPt = 0;
    allSharedFixed.forEach(function (it) {
      if (it.owner === "partner") fixedPt += Number(it.amount) || 0;
      else fixedMe += Number(it.amount) || 0;
    });
    var fixedTotal = fixedMe + fixedPt;

    sumArea.innerHTML =
      '<div class="breakdown-grid-3">' +
      '<div class="breakdown-box"><div class="breakdown-label">家計合計</div><div class="breakdown-val">' + S.formatYen(expTotal + fixedTotal) + '</div></div>' +
      '<div class="breakdown-box"><div class="breakdown-label">' + S.escapeHtml(meLabel) + ' 負担</div><div class="breakdown-val">' + S.formatYen(expMe + fixedMe) + '</div></div>' +
      '<div class="breakdown-box"><div class="breakdown-label">' + S.escapeHtml(ptLabel) + ' 負担</div><div class="breakdown-val">' + S.formatYen(expPt + fixedPt) + '</div></div>' +
      '</div>' +
      '<div class="memo-summary-list">' +
      '<div class="memo-summary-row"><span>変動費（共有支出）</span><span>' + S.formatYen(expTotal) + '（' + S.escapeHtml(meLabel) + ' ' + S.formatYen(expMe) + ' / ' + S.escapeHtml(ptLabel) + ' ' + S.formatYen(expPt) + '）</span></div>' +
      '<div class="memo-summary-row"><span>共有固定費</span><span>' + S.formatYen(fixedTotal) + '（' + S.escapeHtml(meLabel) + ' ' + S.formatYen(fixedMe) + ' / ' + S.escapeHtml(ptLabel) + ' ' + S.formatYen(fixedPt) + '）</span></div>' +
      '</div>' +
      buildPieChartHtml(sharedExpenses, false);

    if (allSharedFixed.length === 0) {
      fixedList.innerHTML = '<div style="color:var(--ink-sub);font-size:13px;">全体設定で固定費の「家計ON」にするとここに表示されます。</div>';
    } else {
      fixedList.innerHTML = allSharedFixed.map(function (it) {
        return (
          '<div class="closing-item">' +
          '<div><span class="shared-badge-chip">' + S.escapeHtml(S.getUserLabel(it.owner)) + '</span> <strong>' + S.escapeHtml(it.name) + '</strong></div>' +
          '<div style="font-weight:900;">' + S.formatYen(it.amount) + '</div>' +
          '</div>'
        );
      }).join("");
    }

    var sorted = sharedExpenses.slice().sort(function (a, b) {
      return String(b.date || "").localeCompare(String(a.date || ""));
    });
    if (countEl) countEl.textContent = sorted.length + "件";

    if (sorted.length === 0) {
      histList.innerHTML = '<div style="color:var(--ink-sub);font-size:14px;">この月の共有支出はまだありません。</div>';
    } else {
      histList.innerHTML = sorted.map(function (it) {
        var alloc = S.resolveBurdenAllocations(it.amount, "shared", it.burdenType, it.burdenAmounts, it.owner).allocations;
        var tagsText = Array.isArray(it.tags) && it.tags.length > 0 ? it.tags.join(", ") : "タグなし";
        return (
          '<div class="closing-item">' +
          '<div>' +
          '<div style="font-weight:800;">' + S.escapeHtml(it.memo || "(メモなし)") + '</div>' +
          '<div style="font-size:11px;color:var(--ink-sub);">' + S.escapeHtml(it.date) + ' / ' + S.escapeHtml(tagsText) + '</div>' +
          '<div style="font-size:11px;font-weight:700;color:#9A3412;">支払：' + S.escapeHtml(S.getUserLabel(it.payer || it.owner)) +
          ' ／ 負担：' + S.escapeHtml(meLabel) + ' ' + S.formatYen(alloc.me) + '・' + S.escapeHtml(ptLabel) + ' ' + S.formatYen(alloc.partner) + '</div>' +
          '</div>' +
          '<div style="font-weight:900;">' + S.formatYen(it.amount) + '</div>' +
          '</div>'
        );
      }).join("");
    }
  }

  function renderArchive() {
    var container = document.getElementById("archiveListContainer");
    var descEl = document.getElementById("archiveDescText");
    var isPt = S.isPartner();

    if (descEl) {
      descEl.textContent = isPt
        ? "日常／特別費タンク、支払い方法別内訳、タグ別集計の円グラフを確認できます（共有支出は自分の負担額で集計）。"
        : "日常／特別費タンク／立替経費、支払い方法別内訳、タグ別集計（立替除外）の円グラフを確認できます（共有支出は自分の負担額で集計）。";
    }
    if (!container) return;

    var myItems = S.expenses.filter(function (e) {
      if (isPt && e.source === "advance") return false;
      return S.getMyShareAmount(e) > 0;
    });

    if (myItems.length === 0) {
      container.innerHTML = '<div style="color:var(--ink-sub);font-size:14px;">まだ過去ログがありません。</div>';
      return;
    }

    var groups = {};
    myItems.forEach(function (e) {
      var d = e.date || "1970-01-01";
      var key = d.slice(0, 7);
      var label = key;
      if (archiveGranularity === "week") {
        var mon = S.getMondayOfWeek(d);
        key = mon;
        label = mon + " 〜 " + S.addDays(mon, 6);
      } else if (archiveGranularity === "day") {
        key = d;
        label = d;
      } else {
        var p = key.split("-");
        if (p.length === 2) label = Number(p[0]) + "年" + Number(p[1]) + "月";
      }

      if (!groups[key]) {
        groups[key] = { key: key, label: label, total: 0, daily: 0, special: 0, advance: 0, items: [] };
      }
      var amt = S.getMyShareAmount(e);
      groups[key].total += amt;
      if (e.source === "special") groups[key].special += amt;
      else if (e.source === "advance") groups[key].advance += amt;
      else groups[key].daily += amt;
      groups[key].items.push(e);
    });

    var sortedKeys = Object.keys(groups).sort(function (a, b) { return b.localeCompare(a); });

    container.innerHTML = sortedKeys.map(function (k) {
      var g = groups[k];
      var sortedItems = g.items.slice().sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });

      var rowsHtml = sortedItems.map(function (it) {
        var myAmt = S.getMyShareAmount(it);
        var pm = it.paymentMethod || S.getPaymentMethods()[0];
        var itemTags = Array.isArray(it.tags) ? it.tags : [];
        var tagMap = S.getExpenseTagAmountsMap(it, myAmt);
        var tagsText = itemTags.length > 0
          ? itemTags.map(function (t) { return itemTags.length >= 2 ? t + "(" + S.formatYen(tagMap[t] || 0) + ")" : t; }).join(", ")
          : "タグなし";

        return (
          '<div class="closing-item">' +
          '<div>' +
          '<div style="font-weight:800;">' + (it.scope === "shared" ? '<span class="shared-badge-chip">家計</span> ' : '') +
          S.escapeHtml(it.memo || "(メモなし)") + ' <span class="payment-badge-chip">' + S.escapeHtml(pm) + '</span></div>' +
          '<div style="font-size:11px;color:var(--ink-sub);">' + S.escapeHtml(it.date) + ' / ' + S.escapeHtml(tagsText) + '</div>' +
          '</div>' +
          '<div style="font-weight:900;">' + S.formatYen(myAmt) + '</div>' +
          '</div>'
        );
      }).join("");

      var breakdownBoxesHtml = isPt
        ? '<div class="breakdown-grid-3 cols-2">' +
          '<div class="breakdown-box"><div class="breakdown-label">日常</div><div class="breakdown-val">' + S.formatYen(g.daily) + '</div></div>' +
          '<div class="breakdown-box"><div class="breakdown-label">特別費タンク</div><div class="breakdown-val">' + S.formatYen(g.special) + '</div></div>' +
          '</div>'
        : '<div class="breakdown-grid-3">' +
          '<div class="breakdown-box"><div class="breakdown-label">日常</div><div class="breakdown-val">' + S.formatYen(g.daily) + '</div></div>' +
          '<div class="breakdown-box"><div class="breakdown-label">特別費タンク</div><div class="breakdown-val">' + S.formatYen(g.special) + '</div></div>' +
          '<div class="breakdown-box"><div class="breakdown-label">立替経費</div><div class="breakdown-val">' + S.formatYen(g.advance) + '</div></div>' +
          '</div>';

      return (
        '<div class="group-card">' +
        '<div class="group-header"><span class="group-title">' + S.escapeHtml(g.label) + '</span><span class="group-total">合計 ' + S.formatYen(g.total) + '</span></div>' +
        breakdownBoxesHtml +
        buildPaymentSummaryHtml(g.items) +
        buildPieChartHtml(g.items, true) +
        '<details><summary style="cursor:pointer;font-size:13px;font-weight:800;color:var(--ink-sub);margin-top:6px;">明細を表示（' + g.items.length + '件）</summary><div style="margin-top:8px;">' + rowsHtml + '</div></details>' +
        '</div>'
      );
    }).join("");
  }

  function populateClosingMonths() {
    var sel = document.getElementById("closingMonthSelect");
    if (!sel) return;
    var prevVal = sel.value;
    var today = S.getTodayLocal();
    var options = [];
    for (var i = -6; i <= 2; i++) {
      var dt = new Date(today.year, today.month - 1 + i, 1);
      var ym = dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0");
      options.push({ ym: ym, label: dt.getFullYear() + "年" + (dt.getMonth() + 1) + "月" });
    }
    sel.innerHTML = options.map(function (o) {
      return '<option value="' + o.ym + '">' + S.escapeHtml(o.label) + '</option>';
    }).join("");
    sel.value = (prevVal && options.some(function (o) { return o.ym === prevVal; })) ? prevVal : today.ym;
  }

  function getCurrentClosingDraftValues(ym) {
    var saved = (S.state.monthlyClosings && S.state.monthlyClosings[ym]) || null;
    if (saved && Array.isArray(saved.fixedItems) && saved.fixedItems.length > 0) {
      return S.normalizeFixedItems(saved.fixedItems);
    }
    return (S.state.fixedItems || []).map(function (it) {
      return { id: it.id, name: it.name, amount: Number(it.amount) || 0, shared: !!it.shared };
    });
  }

  function persistClosingDraftToMonth(ym, items) {
    if (!S.state.monthlyClosings || typeof S.state.monthlyClosings !== "object") S.state.monthlyClosings = {};
    var prev = S.state.monthlyClosings[ym] || {};
    S.state.monthlyClosings[ym] = {
      ym: ym,
      fixedItems: S.normalizeFixedItems(items),
      savingsAmount: typeof prev.savingsAmount === "number" ? prev.savingsAmount : 0,
      confirmedAt: prev.confirmedAt || ""
    };
  }

  function updateClosingPreview(ym, draftItems) {
    var actualFixedTotal = draftItems.reduce(function (sum, it) { return sum + (Number(it.amount) || 0); }, 0);
    var monthlyDailyBudget = S.getMonthlyDailyBudget(ym);
    var specialTank = Number(S.state.specialMonthly) || 0;
    var income = Number(S.state.income) || 0;
    var savingsAmount = income - actualFixedTotal - monthlyDailyBudget - specialTank;

    var prevEl = document.getElementById("closingSavingsPreviewText");
    if (prevEl) prevEl.textContent = S.formatYen(savingsAmount);
    var bdEl = document.getElementById("closingBreakdownText");
    if (bdEl) {
      bdEl.textContent =
        "収入 " + S.formatYen(income) + " − 固定費実績 " + S.formatYen(actualFixedTotal) +
        " − 日常枠(" + S.getDaysInMonth(ym) + "日) " + S.formatYen(monthlyDailyBudget) +
        " − 特別費タンク " + S.formatYen(specialTank);
    }
    var statusBox = document.getElementById("closingStatusBox");
    if (statusBox) {
      var isConfirmed = !!(S.state.monthlyClosings && S.state.monthlyClosings[ym] && S.state.monthlyClosings[ym].confirmedAt);
      statusBox.className = "judge-box " + (savingsAmount >= 0 ? "judge-ok" : "judge-ng");
      statusBox.textContent =
        (isConfirmed ? "【確定済み】" : "【確定前プレビュー】") + ym + " は " +
        S.formatYen(Math.abs(savingsAmount)) + (savingsAmount >= 0 ? " がリング貯金に加算されます。" : " 分リング貯金が減る計算です。");
    }
  }

  function renderClosingHistory() {
    var listEl = document.getElementById("closingHistoryList");
    if (!listEl) return;
    var closings = S.state.monthlyClosings || {};
    var keys = Object.keys(closings).filter(function (k) { return closings[k] && closings[k].confirmedAt; }).sort(function (a, b) { return b.localeCompare(a); });
    if (keys.length === 0) {
      listEl.innerHTML = '<div style="color:var(--ink-sub);font-size:14px;">まだ月次確定はありません。</div>';
      return;
    }
    listEl.innerHTML = keys.map(function (ym) {
      var rec = closings[ym];
      var fixedSum = (rec.fixedItems || []).reduce(function (s, it) { return s + (Number(it.amount) || 0); }, 0);
      return (
        '<div class="closing-item">' +
        '<div><div style="font-weight:900;">' + S.escapeHtml(ym) + '（固定費実績 ' + S.formatYen(fixedSum) + '）</div>' +
        '<div style="font-size:11px;color:var(--ink-sub);">確定日時：' + S.escapeHtml(rec.confirmedAt) + '</div></div>' +
        '<div style="font-weight:900;color:#6D28D9;">' + S.formatSignedYen(rec.savingsAmount) + '</div></div>'
      );
    }).join("");
  }

  function renderCardCheck() {
    if (S.isPartner()) return;
    populateClosingMonths();
    var sel = document.getElementById("closingMonthSelect");
    var ym = sel ? sel.value : S.getTodayLocal().ym;
    var draftItems = getCurrentClosingDraftValues(ym);

    var incLbl = document.getElementById("closingIncomeLabel");
    if (incLbl) incLbl.textContent = S.formatYen(S.state.income);

    var grid = document.getElementById("actualFixedFieldsGrid");
    if (!grid) return;

    grid.innerHTML = draftItems.map(function (item, idx) {
      return (
        '<div class="field-row">' +
        '<span class="field-label">' + S.escapeHtml(item.name) + '</span>' +
        '<div class="fixed-item-actions">' +
        '<input type="number" class="small-num-input closing-actual-input" data-idx="' + idx + '" value="' + (Number(item.amount) || 0) + '" />' +
        '<button type="button" class="fixed-mini-btn rename-closing-fixed-btn" data-idx="' + idx + '">名称</button>' +
        '<button type="button" class="fixed-mini-btn del del-closing-fixed-btn" data-idx="' + idx + '">削除</button>' +
        '</div></div>'
      );
    }).join("");

    grid.querySelectorAll(".closing-actual-input").forEach(function (inp) {
      inp.addEventListener("input", function () {
        var idx = Number(inp.getAttribute("data-idx"));
        if (draftItems[idx]) {
          draftItems[idx].amount = Number(inp.value) || 0;
          updateClosingPreview(ym, draftItems);
        }
      });
    });
    grid.querySelectorAll(".rename-closing-fixed-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-idx"));
        if (!draftItems[idx]) return;
        var nextName = window.prompt("項目名を変更", draftItems[idx].name);
        if (nextName && nextName.trim()) {
          draftItems[idx].name = nextName.trim();
          persistClosingDraftToMonth(ym, draftItems);
          renderCardCheck();
        }
      });
    });
    grid.querySelectorAll(".del-closing-fixed-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-idx"));
        if (draftItems.length <= 1) return;
        draftItems.splice(idx, 1);
        persistClosingDraftToMonth(ym, draftItems);
        renderCardCheck();
      });
    });

    updateClosingPreview(ym, draftItems);
    renderClosingHistory();
  }

  function renderWishlist() {
    var container = document.getElementById("wishListContainer");
    var countEl = document.getElementById("wishCount");
    if (!container || !countEl) return;

    countEl.textContent = S.wishlist.length + "件";
    if (S.wishlist.length === 0) {
      container.innerHTML = '<div style="color:var(--ink-sub);font-size:14px;">欲しいモノはまだ登録されていません。</div>';
      return;
    }

    container.innerHTML = S.wishlist.map(function (w) {
      var safeUrl = /^https?:\/\//i.test(String(w.url || "").trim()) ? String(w.url).trim() : "";
      var linkHtml = safeUrl ? '<a href="' + S.escapeHtml(safeUrl) + '" target="_blank" rel="noopener noreferrer" class="wish-link-btn">開く</a>' : "";
      return (
        '<div class="history-item">' +
        '<div class="history-main"><div class="history-memo">' + S.escapeHtml(w.name || "(名称なし)") + '</div>' +
        '<div class="history-date">' + S.formatYen(w.price || 0) + '</div></div>' +
        '<div class="history-right">' + linkHtml +
        '<button type="button" class="del-btn wish-del-btn" data-id="' + S.escapeHtml(w.id) + '">削除</button></div></div>'
      );
    }).join("");

    container.querySelectorAll(".wish-del-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-id");
        S.wishlist = S.wishlist.filter(function (w) { return String(w.id) !== String(id); });
        S.saveLocalOnly();
        S.enqueueGasAction({ action: "updateState", state: S.state, wishlist: S.wishlist });
        renderWishlist();
      });
    });
  }

  function updateAutoRingPreviewText() {
    var today = S.getTodayLocal();
    var incEl = document.getElementById("incomeInput");
    var dBudEl = document.getElementById("dailyBudgetInput");
    var spMonEl = document.getElementById("specialMonthlyInput");
    var outEl = document.getElementById("autoRingMonthlyText");
    if (!incEl || !dBudEl || !spMonEl || !outEl) return;
    var autoRing = (Number(incEl.value) || 0) - S.getFixedTotal() - ((Number(dBudEl.value) || 0) * S.getDaysInMonth(today.ym)) - (Number(spMonEl.value) || 0);
    outEl.textContent = S.formatYen(autoRing) + " / 月";
  }

  function renderPaymentMethodSettings() {
    var box = document.getElementById("settingsPaymentMethodsList");
    if (!box) return;
    var pms = S.getPaymentMethods();
    box.innerHTML = pms.map(function (pm) {
      return '<button type="button" class="payment-chip-btn selected" data-del-pm="' + S.escapeHtml(pm) + '">' + S.escapeHtml(pm) + ' ×</button>';
    }).join("");

    box.querySelectorAll("[data-del-pm]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var target = btn.getAttribute("data-del-pm");
        var arr = S.getPaymentMethods();
        if (arr.length <= 1) {
          window.alert("最低1つの支払い方法を残してください。");
          return;
        }
        S.state.paymentMethods = arr.filter(function (x) { return x !== target; });
        S.saveLocalOnly();
        S.enqueueGasAction({ action: "updateState", state: S.state, wishlist: S.wishlist });
        renderSettings();
        if (App.DashboardUI && App.DashboardUI.renderEntryRows) App.DashboardUI.renderEntryRows();
      });
    });
  }

  function renderTagSettingsChips(source, containerId) {
    var box = document.getElementById(containerId);
    if (!box) return;
    var tags = (S.state.tagsBySource && S.state.tagsBySource[source]) || [];
    box.innerHTML = tags.map(function (t) {
      return '<button type="button" class="tag-chip-btn selected-' + source + '" data-del-source="' + source + '" data-del-tag="' + S.escapeHtml(t) + '">' + S.escapeHtml(t) + ' ×</button>';
    }).join("");

    box.querySelectorAll("[data-del-tag]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var src = btn.getAttribute("data-del-source");
        var tag = btn.getAttribute("data-del-tag");
        var arr = (S.state.tagsBySource && S.state.tagsBySource[src]) || [];
        if (arr.length <= 1) {
          window.alert("最低1つのタグを残してください。");
          return;
        }
        S.state.tagsBySource[src] = arr.filter(function (x) { return x !== tag; });
        S.saveLocalOnly();
        S.enqueueGasAction({ action: "updateState", state: S.state, wishlist: S.wishlist });
        renderSettings();
        if (App.DashboardUI && App.DashboardUI.renderEntryRows) App.DashboardUI.renderEntryRows();
      });
    });
  }

  function renderSettings() {
    var today = S.getTodayLocal();
    var isPt = S.isPartner();
    var savLabel = S.getSavingsLabel();

    var income = Number(S.state.income) || 0;
    var fixedTotal = S.getFixedTotal();
    var monthlyDailyBudget = S.getMonthlyDailyBudget(today.ym);
    var specialMonthly = Number(S.state.specialMonthly) || 0;
    var autoRing = income - fixedTotal - monthlyDailyBudget - specialMonthly;

    var borrowCard = document.getElementById("borrowSettingsCard");
    if (borrowCard) borrowCard.style.display = isPt ? "none" : "";

    var advTagSec = document.getElementById("advanceTagSettingSection");
    if (advTagSec) advTagSec.style.display = isPt ? "none" : "";

    var spTagSec = document.getElementById("specialTagSettingSection");
    if (spTagSec) spTagSec.style.marginBottom = isPt ? "0" : "14px";

    var tagHead = document.getElementById("tagSettingsHeadingText");
    if (tagHead) {
      tagHead.textContent = isPt
        ? "タグ設定（日常・特別費タンク）"
        : "タグ設定（日常・特別費タンク・立替経費）";
    }

    var budHead = document.getElementById("budgetSettingsHeadingText");
    if (budHead) budHead.textContent = "収入・予算・" + savLabel + "設定";

    var ringFieldLbl = document.getElementById("ringBaseFieldLabel");
    if (ringFieldLbl) ringFieldLbl.textContent = savLabel + " 基準残高";

    var bannerTitle = document.getElementById("autoRingBannerTitle");
    if (bannerTitle) bannerTitle.textContent = "毎月" + savLabel + "に回る金額（基本設定ベース）";

    var pinUserLbl = document.getElementById("pinChangeUserLabel");
    if (pinUserLbl) pinUserLbl.textContent = S.getUserLabel(S.currentUser || "me");

    var flowInc = document.getElementById("flowIncomeText");
    if (flowInc) flowInc.textContent = S.formatYen(income);

    var segments = [
      { label: "固定費", val: Math.max(0, fixedTotal), color: "#38BDF8" },
      { label: "日常予算(" + S.getDaysInMonth(today.ym) + "日)", val: Math.max(0, monthlyDailyBudget), color: "#14B8A6" },
      { label: "特別費タンク", val: Math.max(0, specialMonthly), color: "#FF6B6B" },
      { label: savLabel + "枠", val: Math.max(0, autoRing), color: "#A855F7" }
    ];
    var totalForBar = Math.max(income, segments.reduce(function (s, x) { return s + x.val; }, 0), 1);

    var flowBar = document.getElementById("flowBar");
    if (flowBar) {
      flowBar.innerHTML = segments.map(function (seg) {
        return '<div class="flow-seg" style="width:' + ((seg.val / totalForBar) * 100).toFixed(2) + '%;background:' + seg.color + ';"></div>';
      }).join("");
    }
    var flowLegend = document.getElementById("flowLegend");
    if (flowLegend) {
      flowLegend.innerHTML = segments.map(function (seg) {
        return '<div class="legend-item"><span class="legend-left"><span class="dot" style="background:' + seg.color + ';"></span><span>' + S.escapeHtml(seg.label) + '</span></span><span class="legend-val">' + S.formatYen(seg.val) + '</span></div>';
      }).join("");
    }

    renderPaymentMethodSettings();
    renderTagSettingsChips("daily", "settingsDailyTagsList");
    renderTagSettingsChips("special", "settingsSpecialTagsList");
    if (!isPt) {
      renderTagSettingsChips("advance", "settingsAdvanceTagsList");
    }

    var fixedListEl = document.getElementById("fixedItemsList");
    if (fixedListEl) {
      fixedListEl.innerHTML = (S.state.fixedItems || []).map(function (item, idx) {
        return (
          '<div class="field-row">' +
          '<span class="field-label">' + S.escapeHtml(item.name) + '</span>' +
          '<div class="fixed-item-actions">' +
          '<input type="number" class="small-num-input settings-fixed-input" data-idx="' + idx + '" value="' + (Number(item.amount) || 0) + '" />' +
          '<button type="button" class="fixed-mini-btn toggle-shared-fixed-btn' + (item.shared ? ' shared-on' : '') + '" data-idx="' + idx + '">' + (item.shared ? '家計ON' : '個人') + '</button>' +
          '<button type="button" class="fixed-mini-btn rename-fixed-btn" data-idx="' + idx + '">名称</button>' +
          '<button type="button" class="fixed-mini-btn del del-fixed-btn" data-idx="' + idx + '">削除</button>' +
          '</div></div>'
        );
      }).join("");

      fixedListEl.querySelectorAll(".settings-fixed-input").forEach(function (inp) {
        inp.addEventListener("input", function () {
          var idx = Number(inp.getAttribute("data-idx"));
          if (S.state.fixedItems[idx]) {
            S.state.fixedItems[idx].amount = Number(inp.value) || 0;
            var ftEl = document.getElementById("fixedTotalDisplay");
            if (ftEl) ftEl.textContent = S.formatYen(S.getFixedTotal());
            updateAutoRingPreviewText();
          }
        });
      });
      fixedListEl.querySelectorAll(".toggle-shared-fixed-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var idx = Number(btn.getAttribute("data-idx"));
          if (!S.state.fixedItems[idx]) return;
          S.state.fixedItems[idx].shared = !S.state.fixedItems[idx].shared;
          renderSettings();
        });
      });
      fixedListEl.querySelectorAll(".rename-fixed-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var idx = Number(btn.getAttribute("data-idx"));
          if (!S.state.fixedItems[idx]) return;
          var nextName = window.prompt("固定費の項目名を変更", S.state.fixedItems[idx].name);
          if (nextName && nextName.trim()) {
            S.state.fixedItems[idx].name = nextName.trim();
            renderSettings();
          }
        });
      });
      fixedListEl.querySelectorAll(".del-fixed-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var idx = Number(btn.getAttribute("data-idx"));
          if ((S.state.fixedItems || []).length <= 1) return;
          S.state.fixedItems.splice(idx, 1);
          renderSettings();
        });
      });
    }

    var ftDisp = document.getElementById("fixedTotalDisplay");
    if (ftDisp) ftDisp.textContent = S.formatYen(fixedTotal);

    if (!isPt) {
      document.querySelectorAll("[data-borrow]").forEach(function (inp) {
        var key = inp.getAttribute("data-borrow");
        inp.value = Number((S.state.borrow && S.state.borrow[key]) || 0);
      });
    }

    var incInp = document.getElementById("incomeInput");
    var dBudInp = document.getElementById("dailyBudgetInput");
    var spMonInp = document.getElementById("specialMonthlyInput");
    var ringInp = document.getElementById("ringBaseInput");
    if (incInp) incInp.value = income;
    if (dBudInp) dBudInp.value = Number(S.state.dailyBudget) || 0;
    if (spMonInp) spMonInp.value = specialMonthly;
    if (ringInp) ringInp.value = Number(S.state.ringBase) || 0;

    updateAutoRingPreviewText();
  }

  function bindTabEvents() {
    var hhSel = document.getElementById("householdMonthSelect");
    if (hhSel) hhSel.addEventListener("change", renderHousehold);

    var archTabs = document.getElementById("archiveGranularityTabs");
    if (archTabs) {
      archTabs.addEventListener("click", function (ev) {
        var btn = ev.target.closest(".period-btn");
        if (!btn) return;
        archiveGranularity = btn.getAttribute("data-gran") || "month";
        document.querySelectorAll("#archiveGranularityTabs .period-btn").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        renderArchive();
      });
    }

    var closingSel = document.getElementById("closingMonthSelect");
    if (closingSel) closingSel.addEventListener("change", renderCardCheck);

    var addClosingBtn = document.getElementById("addClosingFixedBtn");
    if (addClosingBtn) {
      addClosingBtn.addEventListener("click", function () {
        var ym = document.getElementById("closingMonthSelect").value;
        var nameInp = document.getElementById("newClosingFixedNameInput");
        var amtInp = document.getElementById("newClosingFixedAmountInput");
        var name = String(nameInp.value || "").trim();
        var amt = Number(amtInp.value) || 0;
        if (!name) return;

        var currentItems = getCurrentClosingDraftValues(ym);
        document.querySelectorAll(".closing-actual-input").forEach(function (inp) {
          var idx = Number(inp.getAttribute("data-idx"));
          if (currentItems[idx]) currentItems[idx].amount = Number(inp.value) || 0;
        });
        currentItems.push({ id: "c_fixed_" + Date.now(), name: name, amount: amt, shared: false });
        persistClosingDraftToMonth(ym, currentItems);
        nameInp.value = "";
        amtInp.value = "";
        renderCardCheck();
      });
    }

    var confirmClosingBtn = document.getElementById("confirmClosingBtn");
    if (confirmClosingBtn) {
      confirmClosingBtn.addEventListener("click", function () {
        var ym = document.getElementById("closingMonthSelect").value;
        var currentItems = getCurrentClosingDraftValues(ym);
        document.querySelectorAll(".closing-actual-input").forEach(function (inp) {
          var idx = Number(inp.getAttribute("data-idx"));
          if (currentItems[idx]) currentItems[idx].amount = Number(inp.value) || 0;
        });

        var actualFixedTotal = currentItems.reduce(function (s, it) { return s + (Number(it.amount) || 0); }, 0);
        var savingsAmount = (Number(S.state.income) || 0) - actualFixedTotal - S.getMonthlyDailyBudget(ym) - (Number(S.state.specialMonthly) || 0);
        var now = new Date();
        var confirmedAt =
          now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" +
          String(now.getDate()).padStart(2, "0") + " " + String(now.getHours()).padStart(2, "0") + ":" +
          String(now.getMinutes()).padStart(2, "0");

        if (!S.state.monthlyClosings || typeof S.state.monthlyClosings !== "object") S.state.monthlyClosings = {};
        S.state.monthlyClosings[ym] = {
          ym: ym,
          fixedItems: S.normalizeFixedItems(currentItems),
          savingsAmount: savingsAmount,
          confirmedAt: confirmedAt
        };
        S.saveLocalOnly();
        S.enqueueGasAction({ action: "updateState", state: S.state, wishlist: S.wishlist });
        App.renderAll();
        window.alert(ym + " の月次貯金額（" + S.formatSignedYen(savingsAmount) + "）を確定しました！");
      });
    }

    var addWishBtn = document.getElementById("addWishBtn");
    if (addWishBtn) {
      addWishBtn.addEventListener("click", function () {
        var nameInp = document.getElementById("wishNameInput");
        var priceInp = document.getElementById("wishPriceInput");
        var urlInp = document.getElementById("wishUrlInput");
        var name = String(nameInp.value || "").trim();
        if (!name) { window.alert("品名を入力してください。"); return; }

        S.wishlist.unshift({
          id: "wish_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
          name: name,
          price: Math.max(0, Math.round(Number(priceInp.value) || 0)),
          url: String(urlInp.value || "").trim(),
          createdAt: Date.now()
        });
        nameInp.value = "";
        priceInp.value = "";
        urlInp.value = "";
        S.saveLocalOnly();
        S.enqueueGasAction({ action: "updateState", state: S.state, wishlist: S.wishlist });
        renderWishlist();
      });
    }

    var addPmBtn = document.getElementById("addPaymentMethodBtn");
    if (addPmBtn) {
      addPmBtn.addEventListener("click", function () {
        var inp = document.getElementById("newPaymentMethodInput");
        var val = String(inp.value || "").trim();
        if (!val) return;
        var arr = S.getPaymentMethods();
        if (arr.indexOf(val) === -1) {
          arr.push(val);
          S.state.paymentMethods = arr;
          S.saveLocalOnly();
          S.enqueueGasAction({ action: "updateState", state: S.state, wishlist: S.wishlist });
          renderSettings();
          if (App.DashboardUI && App.DashboardUI.renderEntryRows) App.DashboardUI.renderEntryRows();
        }
        inp.value = "";
      });
    }

    function bindAddTag(btnId, inputId, source) {
      var btn = document.getElementById(btnId);
      if (!btn) return;
      btn.addEventListener("click", function () {
        var inp = document.getElementById(inputId);
        var val = String(inp.value || "").trim();
        if (!val) return;
        var arr = (S.state.tagsBySource && S.state.tagsBySource[source]) || [];
        if (arr.indexOf(val) === -1) {
          arr.push(val);
          S.state.tagsBySource[source] = arr;
          S.saveLocalOnly();
          S.enqueueGasAction({ action: "updateState", state: S.state, wishlist: S.wishlist });
          renderSettings();
          if (App.DashboardUI && App.DashboardUI.renderEntryRows) App.DashboardUI.renderEntryRows();
        }
        inp.value = "";
      });
    }

    bindAddTag("addDailyTagBtn", "newDailyTagInput", "daily");
    bindAddTag("addSpecialTagBtn", "newSpecialTagInput", "special");
    bindAddTag("addAdvanceTagBtn", "newAdvanceTagInput", "advance");

    var addFixedBtn = document.getElementById("addFixedItemBtn");
    if (addFixedBtn) {
      addFixedBtn.addEventListener("click", function () {
        var nameInp = document.getElementById("newFixedItemNameInput");
        var amtInp = document.getElementById("newFixedItemAmountInput");
        var name = String(nameInp.value || "").trim();
        if (!name) return;
        S.state.fixedItems.push({ id: "fixed_" + Date.now(), name: name, amount: Number(amtInp.value) || 0, shared: false });
        nameInp.value = "";
        amtInp.value = "";
        renderSettings();
      });
    }

    ["incomeInput", "dailyBudgetInput", "specialMonthlyInput"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener("input", updateAutoRingPreviewText);
    });

    var saveSettingsBtn = document.getElementById("saveSettingsBtn");
    if (saveSettingsBtn) {
      saveSettingsBtn.addEventListener("click", function () {
        S.state.income = Number(document.getElementById("incomeInput").value) || 0;
        S.state.dailyBudget = Number(document.getElementById("dailyBudgetInput").value) || 0;
        S.state.specialMonthly = Number(document.getElementById("specialMonthlyInput").value) || 0;
        S.state.ringBase = Number(document.getElementById("ringBaseInput").value) || 0;

        if (!S.isPartner()) {
          document.querySelectorAll("[data-borrow]").forEach(function (inp) {
            S.state.borrow[inp.getAttribute("data-borrow")] = Number(inp.value) || 0;
          });
        }

        S.saveLocalOnly();
        S.enqueueGasAction({ action: "updateState", state: S.state, wishlist: S.wishlist });
        App.renderAll();
        window.alert("設定を保存し、スプレッドシートと同期しました！");
      });
    }

    var changePinBtn = document.getElementById("changePinBtn");
    if (changePinBtn) {
      changePinBtn.addEventListener("click", function () {
        var inp = document.getElementById("newPinSettingInput");
        var nextPin = String((inp && inp.value) || "").trim();
        if (!nextPin) {
          window.alert("新しい暗証番号を入力してください。");
          return;
        }
        changePinBtn.disabled = true;
        S.changeCurrentUserPin(nextPin)
          .then(function () {
            if (inp) inp.value = "";
            window.alert(S.getUserLabel(S.currentUser || "me") + " の暗証番号を変更しました！");
          })
          .catch(function (err) {
            window.alert("暗証番号の変更に失敗しました：" + (err && err.message ? err.message : ""));
          })
          .finally(function () {
            changePinBtn.disabled = false;
          });
      });
    }

    var resetBtn = document.getElementById("resetDefaultsBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        if (!window.confirm("予算や固定費などの全体設定を初期値に戻しますか？（記録済みの支出履歴は消えません）")) return;
        var keptClosings = S.state.monthlyClosings || {};
        var keptAdj = S.state.specialTankAdjustmentByYm || {};
        var keptSunday = S.state.lastWeeklyEvaluatedSunday || "";
        S.state = S.cloneDefaultState();
        S.state.monthlyClosings = keptClosings;
        S.state.specialTankAdjustmentByYm = keptAdj;
        S.state.lastWeeklyEvaluatedSunday = keptSunday;
        S.saveLocalOnly();
        S.enqueueGasAction({ action: "updateState", state: S.state, wishlist: S.wishlist });
        App.renderAll();
      });
    }
  }

  App.TabsUI = {
    renderHousehold: renderHousehold,
    renderArchive: renderArchive,
    renderCardCheck: renderCardCheck,
    renderWishlist: renderWishlist,
    renderSettings: renderSettings,
    bindEvents: bindTabEvents
  };
})();
