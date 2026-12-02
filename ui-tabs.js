window.PopBudget = window.PopBudget || {};

(function (App) {
  "use strict";

  App.renderArchive = function () {
    var container = document.getElementById("archiveContainer");
    if (!container) return;

    var expenses = App.store.expenses;
    if (expenses.length === 0) {
      container.innerHTML = '<div style="color:var(--ink-sub);font-size:14px;font-weight:800;">まだ記録がありません。</div>';
      return;
    }

    var groupsMap = {};
    expenses.forEach(function (e) {
      var dStr = String(e.date || "");
      if (!dStr) return;
      var key = "";
      var label = "";

      if (App.store.archiveGranularity === "week") {
        var dObj = App.parseDateStr(dStr);
        var mon = App.getMondayOfWeek(dObj);
        var sun = App.addDays(mon, 6);
        key = App.formatDateStr(mon);
        label = mon.getFullYear() + "/" + (mon.getMonth() + 1) + "/" + mon.getDate() +
          " 〜 " + (sun.getMonth() + 1) + "/" + sun.getDate();
      } else {
        key = dStr.slice(0, 7);
        var p = key.split("-");
        label = p[0] + "年" + Number(p[1]) + "月";
      }

      if (!groupsMap[key]) {
        groupsMap[key] = { key: key, label: label, items: [] };
      }
      groupsMap[key].items.push(e);
    });

    var keys = Object.keys(groupsMap).sort().reverse();

    container.innerHTML = keys.map(function (k) {
      var grp = groupsMap[k];
      var dailySum = 0;
      var specialSum = 0;
      var advanceSum = 0;
      var memoMap = {};

      grp.items.forEach(function (it) {
        var amt = Number(it.amount) || 0;
        if (it.source === "special") specialSum += amt;
        else if (it.source === "advance") advanceSum += amt;
        else dailySum += amt;

        var mKey = String(it.memo || "").trim() || "(メモなし)";
        memoMap[mKey] = (memoMap[mKey] || 0) + amt;
      });

      var totalAll = dailySum + specialSum + advanceSum;

      var topMemos = Object.keys(memoMap)
        .map(function (m) { return { memo: m, amount: memoMap[m] }; })
        .sort(function (a, b) { return b.amount - a.amount; })
        .slice(0, 5);

      var memoRowsHtml = topMemos.map(function (m) {
        return (
          '<div class="memo-summary-row">' +
          '<span>' + App.escapeHtml(m.memo) + '</span>' +
          '<span>' + App.formatYen(m.amount) + '</span>' +
          '</div>'
        );
      }).join("");

      var nonAdvanceItems = grp.items.filter(function (x) { return x.source !== "advance"; });
      var pieHtml = App.buildTagBreakdownPieHtml(nonAdvanceItems, grp.label + " タグ別内訳（日常＋特別費）");

      return (
        '<div class="group-card">' +
        '<div class="group-header">' +
        '<span class="group-title">' + App.escapeHtml(grp.label) + '（' + grp.items.length + '件）</span>' +
        '<span class="group-total">' + App.formatYen(totalAll) + '</span>' +
        '</div>' +
        '<div class="breakdown-grid-3">' +
        '<div class="breakdown-box" style="background:var(--accent-daily-soft);">' +
        '<div class="breakdown-label">日常予算</div>' +
        '<div class="breakdown-val">' + App.formatYen(dailySum) + '</div>' +
        '</div>' +
        '<div class="breakdown-box" style="background:var(--accent-special-soft);">' +
        '<div class="breakdown-label">特別費タンク</div>' +
        '<div class="breakdown-val">' + App.formatYen(specialSum) + '</div>' +
        '</div>' +
        '<div class="breakdown-box" style="background:var(--accent-advance-soft);">' +
        '<div class="breakdown-label">立替経費</div>' +
        '<div class="breakdown-val">' + App.formatYen(advanceSum) + '</div>' +
        '</div>' +
        '</div>' +
        pieHtml +
        '<div class="memo-summary-list">' +
        '<div style="font-size:11px;font-weight:900;color:var(--ink-sub);margin-bottom:4px;">主な支出メモ（上位）</div>' +
        memoRowsHtml +
        '</div>' +
        '</div>'
      );
    }).join("");
  };

  App.getCurrentClosingDraftValues = function (ym) {
    var state = App.store.state;
    var closings = state.monthlyClosings || {};
    if (closings[ym] && Array.isArray(closings[ym].fixedItems) && closings[ym].fixedItems.length > 0) {
      return App.normalizeFixedItems(closings[ym].fixedItems);
    }
    return App.normalizeFixedItems(state.fixedItems);
  };

  App.persistClosingDraftToMonth = function (ym, items) {
    var state = App.store.state;
    if (!state.monthlyClosings || typeof state.monthlyClosings !== "object") {
      state.monthlyClosings = {};
    }
    var existing = state.monthlyClosings[ym] || {};
    state.monthlyClosings[ym] = {
      ym: ym,
      fixedItems: App.normalizeFixedItems(items),
      savingsAmount: Number(existing.savingsAmount) || 0,
      confirmedAt: existing.confirmedAt || ""
    };
  };

  App.renderCardCheck = function () {
    var selEl = document.getElementById("closingMonthSelect");
    if (!selEl) return;

    var state = App.store.state;
    var yms = App.getAllActiveYearMonths().reverse();
    var prevSelected = selEl.value;
    selEl.innerHTML = yms.map(function (ym) {
      var p = ym.split("-");
      return '<option value="' + ym + '">' + p[0] + '年' + Number(p[1]) + '月</option>';
    }).join("");

    if (prevSelected && yms.indexOf(prevSelected) !== -1) {
      selEl.value = prevSelected;
    }
    var targetYm = selEl.value || yms[0];

    var monthExps = App.store.expenses.filter(function (e) {
      return String(e.date || "").indexOf(targetYm) === 0;
    });

    var smbcSum = 0;
    var paypaySum = 0;
    var cashSum = 0;
    monthExps.forEach(function (e) {
      var pm = App.normalizePaymentMethod(e.paymentMethod);
      var amt = Number(e.amount) || 0;
      if (pm === "PayPay") paypaySum += amt;
      else if (pm === "現金") cashSum += amt;
      else smbcSum += amt;
    });

    document.getElementById("smbcAppTotalText").textContent = App.formatYen(smbcSum);
    document.getElementById("paypayAppTotalText").textContent = App.formatYen(paypaySum);
    document.getElementById("cashAppTotalText").textContent = App.formatYen(cashSum);

    var items = App.getCurrentClosingDraftValues(targetYm);
    var listEl = document.getElementById("closingFixedList");

    listEl.innerHTML = items.map(function (it, idx) {
      return (
        '<div class="field-row">' +
        '<span class="field-label">' + App.escapeHtml(it.name) + '</span>' +
        '<div class="fixed-item-actions">' +
        '<input type="number" class="small-num-input closing-actual-input" data-idx="' + idx + '" value="' + (Number(it.amount) || 0) + '" />' +
        '<button type="button" class="fixed-mini-btn del del-closing-fixed-btn" data-idx="' + idx + '">削除</button>' +
        '</div>' +
        '</div>'
      );
    }).join("");

    function updateClosingSummaryPreview() {
      var actualFixedSum = 0;
      listEl.querySelectorAll(".closing-actual-input").forEach(function (inp) {
        actualFixedSum += Number(inp.value) || 0;
      });
      var inc = Number(state.income) || 0;
      var dBud = App.getMonthlyDailyBudget(targetYm);
      var spBud = Number(state.specialMonthly) || 0;
      var calcSavings = inc - actualFixedSum - dBud - spBud;

      var summaryBox = document.getElementById("closingCalcSummaryBox");
      var cls = calcSavings >= 0 ? "judge-box judge-ok" : "judge-box judge-ng";
      summaryBox.innerHTML =
        '<div class="' + cls + '">' +
        '<div style="display:flex;justify-content:space-between;margin-bottom:4px;">' +
        '<span>手取り月収</span><span>' + App.formatYen(inc) + '</span>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;margin-bottom:4px;">' +
        '<span>固定費実績 合計</span><span>-' + App.formatYen(actualFixedSum) + '</span>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;margin-bottom:4px;">' +
        '<span>日常予算枠（' + App.getDaysInMonth(targetYm) + '日分）</span><span>-' + App.formatYen(dBud) + '</span>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;margin-bottom:8px;padding-bottom:6px;border-bottom:1.5px solid currentColor;">' +
        '<span>特別費積立枠</span><span>-' + App.formatYen(spBud) + '</span>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;font-size:16px;font-weight:900;">' +
        '<span>この月の確定貯金額</span><span>' + App.formatSignedYen(calcSavings) + '</span>' +
        '</div>' +
        '</div>';
    }

    listEl.querySelectorAll(".closing-actual-input").forEach(function (inp) {
      inp.addEventListener("input", updateClosingSummaryPreview);
    });

    listEl.querySelectorAll(".del-closing-fixed-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-idx"));
        var cur = App.getCurrentClosingDraftValues(targetYm);
        listEl.querySelectorAll(".closing-actual-input").forEach(function (inp) {
          var i = Number(inp.getAttribute("data-idx"));
          if (cur[i]) cur[i].amount = Number(inp.value) || 0;
        });
        cur.splice(idx, 1);
        App.persistClosingDraftToMonth(targetYm, cur);
        App.renderCardCheck();
      });
    });

    updateClosingSummaryPreview();

    var confirmedListEl = document.getElementById("confirmedClosingsList");
    var closings = state.monthlyClosings || {};
    var confirmedKeys = Object.keys(closings)
      .filter(function (k) { return Boolean(closings[k] && closings[k].confirmedAt); })
      .sort()
      .reverse();

    if (confirmedKeys.length === 0) {
      confirmedListEl.innerHTML = '<div style="font-size:13px;color:var(--ink-sub);font-weight:800;">まだ確定済みの月次データはありません。</div>';
    } else {
      confirmedListEl.innerHTML = confirmedKeys.map(function (k) {
        var c = closings[k];
        var p = k.split("-");
        return (
          '<div class="closing-item">' +
          '<div>' +
          '<div style="font-weight:900;">' + p[0] + '年' + Number(p[1]) + '月</div>' +
          '<div style="font-size:11px;color:var(--ink-sub);">確定日時: ' + App.escapeHtml(c.confirmedAt) + '</div>' +
          '</div>' +
          '<div style="font-size:16px;font-weight:900;color:#6D28D9;">' + App.formatSignedYen(c.savingsAmount) + '</div>' +
          '</div>'
        );
      }).join("");
    }
  };

  App.renderWishlist = function () {
    var today = App.getTodayLocal();
    var tankBal = App.getSpecialTankBalance(today.ym);
    document.getElementById("wishlistTankHint").textContent = "タンク残高: " + App.formatYen(tankBal);

    var container = document.getElementById("wishlistContainer");
    if (!container) return;

    var wishlist = App.store.wishlist;
    if (!Array.isArray(wishlist) || wishlist.length === 0) {
      container.innerHTML = '<div style="font-size:13px;color:var(--ink-sub);font-weight:800;">まだ欲しいものが登録されていません。</div>';
      return;
    }

    container.innerHTML = wishlist.map(function (w, idx) {
      var price = Number(w.price) || 0;
      var canBuy = tankBal >= price;
      return (
        '<div class="history-item">' +
        '<div class="history-main">' +
        '<div class="history-top">' +
        '<span class="tag-pill ' + (canBuy ? "tag-daily" : "tag-special") + '">' +
        (canBuy ? "タンクで購入OK" : "あと " + App.formatYen(price - tankBal)) +
        '</span>' +
        (w.url ? '<a class="wish-link-btn" href="' + App.escapeHtml(w.url) + '" target="_blank" rel="noopener noreferrer">リンクを開く ↗</a>' : '') +
        '</div>' +
        '<div class="history-memo">' + App.escapeHtml(w.name) + '</div>' +
        '</div>' +
        '<div class="history-right">' +
        '<span class="history-amount">' + App.formatYen(price) + '</span>' +
        '<button type="button" class="del-btn wish-del-btn" data-idx="' + idx + '">削除</button>' +
        '</div>' +
        '</div>'
      );
    }).join("");

    container.querySelectorAll(".wish-del-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-idx"));
        wishlist.splice(idx, 1);
        App.saveLocalOnly();
        App.enqueueGasAction({
          action: "updateState",
          state: App.store.state,
          wishlist: wishlist
        });
        App.renderWishlist();
      });
    });
  };

  App.renderTagSettingsChips = function (source, containerId) {
    var box = document.getElementById(containerId);
    if (!box) return;
    var state = App.store.state;
    var tags = (state.tagsBySource && state.tagsBySource[source]) || [];
    box.innerHTML = tags.map(function (t) {
      return (
        '<button type="button" class="tag-chip-btn selected-' + source +
        '" data-del-source="' + source + '" data-del-tag="' + App.escapeHtml(t) + '">' +
        App.escapeHtml(t) + ' ×</button>'
      );
    }).join("");

    box.querySelectorAll("[data-del-tag]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var src = btn.getAttribute("data-del-source");
        var tag = btn.getAttribute("data-del-tag");
        var arr = (state.tagsBySource && state.tagsBySource[src]) || [];
        if (arr.length <= 1) {
          window.alert("最低1つのタグを残してください。");
          return;
        }
        state.tagsBySource[src] = arr.filter(function (x) { return x !== tag; });
        App.saveLocalOnly();
        App.enqueueGasAction({ action: "updateState", state: state, wishlist: App.store.wishlist });
        App.renderSettings();
        App.renderEntryRows();
      });
    });
  };

  App.updateAutoRingPreviewText = function () {
    var today = App.getTodayLocal();
    var inc = Number(document.getElementById("incomeInput").value) || 0;
    var dBud = Number(document.getElementById("dailyBudgetInput").value) || 0;
    var spMon = Number(document.getElementById("specialMonthlyInput").value) || 0;
    var autoRing = inc - App.getFixedTotal() - (dBud * App.getDaysInMonth(today.ym)) - spMon;
    document.getElementById("autoRingMonthlyText").textContent = App.formatYen(autoRing) + " / 月";
  };

  App.renderSettings = function () {
    var today = App.getTodayLocal();
    var state = App.store.state;
    var income = Number(state.income) || 0;
    var fixedTotal = App.getFixedTotal();
    var monthlyDailyBudget = App.getMonthlyDailyBudget(today.ym);
    var specialMonthly = Number(state.specialMonthly) || 0;
    var autoRing = income - fixedTotal - monthlyDailyBudget - specialMonthly;

    document.getElementById("flowIncomeText").textContent = App.formatYen(income);

    var segments = [
      { label: "固定費", val: Math.max(0, fixedTotal), color: "#38BDF8" },
      { label: "日常予算(" + App.getDaysInMonth(today.ym) + "日)", val: Math.max(0, monthlyDailyBudget), color: "#14B8A6" },
      { label: "特別費タンク", val: Math.max(0, specialMonthly), color: "#FF6B6B" },
      { label: "リング貯金枠", val: Math.max(0, autoRing), color: "#A855F7" }
    ];
    var totalForBar = Math.max(income, segments.reduce(function (s, x) { return s + x.val; }, 0), 1);

    document.getElementById("flowBar").innerHTML = segments.map(function (seg) {
      var w = (seg.val / totalForBar) * 100;
      return '<div class="flow-seg" style="width:' + w.toFixed(2) + '%;background:' + seg.color + ';"></div>';
    }).join("");

    document.getElementById("flowLegend").innerHTML = segments.map(function (seg) {
      return (
        '<div class="legend-item">' +
        '<span class="legend-left"><span class="dot" style="background:' + seg.color + ';"></span><span>' + App.escapeHtml(seg.label) + '</span></span>' +
        '<span class="legend-val">' + App.formatYen(seg.val) + '</span>' +
        '</div>'
      );
    }).join("");

    App.renderTagSettingsChips("daily", "settingsDailyTagsList");
    App.renderTagSettingsChips("special", "settingsSpecialTagsList");
    App.renderTagSettingsChips("advance", "settingsAdvanceTagsList");

    var fixedListEl = document.getElementById("fixedItemsList");
    fixedListEl.innerHTML = (state.fixedItems || []).map(function (item, idx) {
      return (
        '<div class="field-row">' +
        '<span class="field-label">' + App.escapeHtml(item.name) + '</span>' +
        '<div class="fixed-item-actions">' +
        '<input type="number" class="small-num-input settings-fixed-input" data-idx="' + idx + '" value="' + (Number(item.amount) || 0) + '" />' +
        '<button type="button" class="fixed-mini-btn rename-fixed-btn" data-idx="' + idx + '">名称</button>' +
        '<button type="button" class="fixed-mini-btn del del-fixed-btn" data-idx="' + idx + '">削除</button>' +
        '</div>' +
        '</div>'
      );
    }).join("");

    document.getElementById("fixedTotalDisplay").textContent = App.formatYen(fixedTotal);

    fixedListEl.querySelectorAll(".settings-fixed-input").forEach(function (inp) {
      inp.addEventListener("input", function () {
        var idx = Number(inp.getAttribute("data-idx"));
        if (state.fixedItems[idx]) {
          state.fixedItems[idx].amount = Number(inp.value) || 0;
          document.getElementById("fixedTotalDisplay").textContent = App.formatYen(App.getFixedTotal());
          App.updateAutoRingPreviewText();
        }
      });
    });

    fixedListEl.querySelectorAll(".rename-fixed-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-idx"));
        if (!state.fixedItems[idx]) return;
        var nextName = window.prompt("固定費の項目名を変更", state.fixedItems[idx].name);
        if (nextName && nextName.trim()) {
          state.fixedItems[idx].name = nextName.trim();
          App.renderSettings();
        }
      });
    });

    fixedListEl.querySelectorAll(".del-fixed-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-idx"));
        if ((state.fixedItems || []).length <= 1) return;
        state.fixedItems.splice(idx, 1);
        App.renderSettings();
      });
    });

    document.querySelectorAll("[data-borrow]").forEach(function (inp) {
      var key = inp.getAttribute("data-borrow");
      inp.value = Number((state.borrow && state.borrow[key]) || 0);
    });

    document.getElementById("incomeInput").value = income;
    document.getElementById("dailyBudgetInput").value = Number(state.dailyBudget) || 0;
    document.getElementById("specialMonthlyInput").value = specialMonthly;
    document.getElementById("ringBaseInput").value = Number(state.ringBase) || 0;

    App.updateAutoRingPreviewText();
  };
})(window.PopBudget);
