window.PopBudget = window.PopBudget || {};

(function (App) {
  "use strict";

  App.buildTagBreakdownPieHtml = function (filteredExpenses, titleText) {
    var totalsByTag = {};
    var grandTotal = 0;

    filteredExpenses.forEach(function (e) {
      var amt = Number(e.amount) || 0;
      if (amt <= 0) return;
      var tags = (Array.isArray(e.tags) && e.tags.length > 0) ? e.tags : ["未分類"];
      var split = App.computeTagBreakdown(amt, tags, e.tagAmounts);
      tags.forEach(function (t) {
        var part = Number(split.amounts[t]) || 0;
        if (part > 0) {
          totalsByTag[t] = (totalsByTag[t] || 0) + part;
          grandTotal += part;
        }
      });
    });

    var entries = Object.keys(totalsByTag)
      .map(function (k) { return { tag: k, amount: totalsByTag[k] }; })
      .sort(function (a, b) { return b.amount - a.amount; });

    if (entries.length === 0 || grandTotal <= 0) {
      return '<div class="pie-wrap-box" style="font-size:12px;color:var(--ink-sub);font-weight:800;">' +
        App.escapeHtml(titleText) + '：記録なし</div>';
    }

    var cx = 60, cy = 60, r = 46;
    var currentAngle = -Math.PI / 2;
    var slicesSvg = "";

    if (entries.length === 1) {
      slicesSvg = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + App.PIE_COLORS[0] + '" stroke="#232333" stroke-width="2" />';
    } else {
      entries.forEach(function (item, idx) {
        var sliceAngle = (item.amount / grandTotal) * Math.PI * 2;
        var endAngle = currentAngle + sliceAngle;
        var x1 = cx + r * Math.cos(currentAngle);
        var y1 = cy + r * Math.sin(currentAngle);
        var x2 = cx + r * Math.cos(endAngle);
        var y2 = cy + r * Math.sin(endAngle);
        var largeArc = sliceAngle > Math.PI ? 1 : 0;
        var color = App.PIE_COLORS[idx % App.PIE_COLORS.length];

        slicesSvg +=
          '<path d="M ' + cx + ' ' + cy + ' L ' + x1.toFixed(2) + ' ' + y1.toFixed(2) +
          ' A ' + r + ' ' + r + ' 0 ' + largeArc + ' 1 ' + x2.toFixed(2) + ' ' + y2.toFixed(2) + ' Z"' +
          ' fill="' + color + '" stroke="#232333" stroke-width="1.8" />';
        currentAngle = endAngle;
      });
    }

    slicesSvg += '<circle cx="' + cx + '" cy="' + cy + '" r="20" fill="#FFFFFF" stroke="#232333" stroke-width="2" />';

    var legendHtml = entries.map(function (item, idx) {
      var color = App.PIE_COLORS[idx % App.PIE_COLORS.length];
      var pct = Math.round((item.amount / grandTotal) * 100);
      return (
        '<div class="pie-legend-item">' +
        '<span class="pie-legend-left"><span class="dot" style="background:' + color + ';"></span><span>' + App.escapeHtml(item.tag) + '</span></span>' +
        '<span>' + App.formatYen(item.amount) + ' (' + pct + '%)</span>' +
        '</div>'
      );
    }).join("");

    return (
      '<div class="pie-wrap-box">' +
      '<div style="width:100%;font-size:12px;font-weight:900;color:var(--ink-sub);display:flex;justify-content:space-between;">' +
      '<span>' + App.escapeHtml(titleText) + '</span><span>合計 ' + App.formatYen(grandTotal) + '</span>' +
      '</div>' +
      '<div class="pie-chart-row">' +
      '<svg width="120" height="120" viewBox="0 0 120 120">' + slicesSvg + '</svg>' +
      '<div class="pie-legend-list">' + legendHtml + '</div>' +
      '</div>' +
      '</div>'
    );
  };

  App.renderBudgetGraphics = function () {
    var today = App.getTodayLocal();
    var state = App.store.state;

    var specialMonthlyBudget = Math.max(0, Number(state.specialMonthly) || 0);
    var specialAdj = Number((state.specialTankAdjustmentByYm && state.specialTankAdjustmentByYm[today.ym]) || 0);
    var specialMonthAvailable = Math.max(0, specialMonthlyBudget + specialAdj);
    var specialMonthSpent = App.getSpecialSpentInYm(today.ym);
    var specialMonthRemain = specialMonthAvailable - specialMonthSpent;
    var specialPct = specialMonthAvailable > 0
      ? Math.round((specialMonthSpent / specialMonthAvailable) * 100)
      : (specialMonthSpent > 0 ? 100 : 0);

    var spBadge = document.getElementById("specialGaugePctBadge");
    var spFill = document.getElementById("specialGaugeFill");
    if (spBadge && spFill) {
      spBadge.textContent = specialPct + "%";
      spBadge.className = "progress-pct-badge" +
        (specialPct > 100 ? " over" : (specialPct >= 80 ? " warn" : ""));
      spFill.style.width = Math.min(100, Math.max(0, specialPct)) + "%";
      spFill.className = "graphic-bar-fill " + (specialPct > 100 ? "over-fill" : "special-fill");
      document.getElementById("specialGaugeSubText").textContent =
        "使用 " + App.formatYen(specialMonthSpent) + " / 枠 " + App.formatYen(specialMonthAvailable);
      var daysInM = App.getDaysInMonth(today.ym);
      document.getElementById("specialGaugeDaysText").textContent =
        "残り" + Math.max(0, daysInM - today.day) + "日";
      document.getElementById("specialGaugeRemainText").textContent = App.formatYen(specialMonthRemain);
    }

    var mon = App.getMondayOfWeek(today.dateObj);
    var sun = App.addDays(mon, 6);
    var weekSpent = App.getDailySpentInRange(App.formatDateStr(mon), App.formatDateStr(sun));
    var weekBudget = Math.max(0, (Number(state.dailyBudget) || 0) * 7);
    var weekRemain = weekBudget - weekSpent;
    var weekPct = weekBudget > 0
      ? Math.round((weekSpent / weekBudget) * 100)
      : (weekSpent > 0 ? 100 : 0);
    var elapsedDays = today.dowIndex === 0 ? 7 : today.dowIndex;
    var idealPct = Math.round((elapsedDays / 7) * 100);

    var wkBadge = document.getElementById("weeklyGaugePctBadge");
    var wkFill = document.getElementById("weeklyGaugeFill");
    if (wkBadge && wkFill) {
      wkBadge.textContent = weekPct + "%";
      wkBadge.className = "progress-pct-badge" +
        (weekPct > 100 ? " over" : (weekPct > idealPct + 10 ? " warn" : ""));
      wkFill.style.width = Math.min(100, Math.max(0, weekPct)) + "%";
      wkFill.className = "graphic-bar-fill " + (weekPct > 100 ? "over-fill" : "weekly-fill");
      document.getElementById("weeklyGaugeSubText").textContent =
        "使用 " + App.formatYen(weekSpent) + " / 週枠 " + App.formatYen(weekBudget);
      document.getElementById("weeklyGaugePaceText").textContent =
        "経過目安 " + idealPct + "%";
      document.getElementById("weeklyGaugeRemainText").textContent = App.formatYen(weekRemain);
    }
  };

  App.renderStockCards = function () {
    var today = App.getTodayLocal();
    var state = App.store.state;
    var tankBal = App.getSpecialTankBalance(today.ym);
    var ringBal = App.getCumulativeConfirmedSavings();

    document.getElementById("tankBalanceDisplay").textContent = App.formatYen(tankBal);
    var adjThisMonth = Number((state.specialTankAdjustmentByYm && state.specialTankAdjustmentByYm[today.ym]) || 0);
    document.getElementById("tankSubDisplay").textContent =
      "月+" + App.formatYen(state.specialMonthly) +
      (adjThisMonth !== 0 ? "（今月週次反映 " + App.formatSignedYen(adjThisMonth) + "）" : "（日曜に週収支を反映）");

    document.getElementById("ringBalanceDisplay").textContent = App.formatYen(ringBal);
    var confirmedCount = Object.keys(state.monthlyClosings || {}).length;
    document.getElementById("ringSubDisplay").textContent =
      "確定済み " + confirmedCount + "ヶ月分の累計（月目安 " + App.formatYen(
        (Number(state.income) || 0) - App.getFixedTotal() - App.getMonthlyDailyBudget(today.ym) - (Number(state.specialMonthly) || 0)
      ) + "）";
  };

  App.buildMonthSpecialCalendarHtml = function (ym) {
    var parts = ym.split("-");
    var y = Number(parts[0]);
    var m = Number(parts[1]);
    var firstDay = new Date(y, m - 1, 1);
    var daysInM = App.getDaysInMonth(ym);
    var startOffset = (firstDay.getDay() === 0) ? 6 : (firstDay.getDay() - 1);
    var todayStr = App.getTodayLocal().dateStr;

    var monthSpecialExps = App.store.expenses.filter(function (e) {
      return e.source === "special" && String(e.date || "").indexOf(ym) === 0;
    });

    var byDate = {};
    monthSpecialExps.forEach(function (e) {
      if (!byDate[e.date]) byDate[e.date] = { amount: 0, memos: [] };
      byDate[e.date].amount += Number(e.amount) || 0;
      if (e.memo) byDate[e.date].memos.push(e.memo);
    });

    var monthSpecialTotal = monthSpecialExps.reduce(function (s, e) {
      return s + (Number(e.amount) || 0);
    }, 0);

    var dows = ["月", "火", "水", "木", "金", "土", "日"];
    var cells = dows.map(function (d) {
      return '<div class="special-cal-dow">' + d + '</div>';
    }).join("");

    for (var blank = 0; blank < startOffset; blank++) {
      cells += '<div class="special-cal-cell empty"></div>';
    }

    for (var day = 1; day <= daysInM; day++) {
      var dStr = ym + "-" + App.pad2(day);
      var info = byDate[dStr];
      var cls = "special-cal-cell";
      if (dStr === todayStr) cls += " is-today";
      if (info && info.amount > 0) cls += " has-special";

      cells +=
        '<div class="' + cls + '">' +
        '<div class="special-cal-day">' + day + '</div>' +
        (info && info.amount > 0
          ? '<div class="special-cal-amt">' + App.formatYen(info.amount) + '</div>' +
            '<div class="special-cal-memo">' + App.escapeHtml(info.memos.join(" / ")) + '</div>'
          : '<div></div>') +
        '</div>';
    }

    return (
      '<div class="weekly-breakdown-title">' +
      '<span>今月の特別費カレンダー</span>' +
      '<span>特別費合計 ' + App.formatYen(monthSpecialTotal) + '</span>' +
      '</div>' +
      '<div class="special-cal-grid">' + cells + '</div>' +
      '<div style="margin-top:10px;">' +
      App.buildTagBreakdownPieHtml(monthSpecialExps, ym + " 特別費タグ内訳") +
      '</div>'
    );
  };

  App.renderPeriodReport = function () {
    var today = App.getTodayLocal();
    var state = App.store.state;
    var currentPeriod = App.store.currentPeriod;
    var periodOffset = App.store.periodOffset;
    var dailyB = Number(state.dailyBudget) || 0;
    var spent = 0;
    var budget = 0;
    var rangeLabel = "";
    var startStr = "";
    var endStr = "";
    var extraHtml = "";
    var specialSectionEl = document.getElementById("periodSpecialSection");
    specialSectionEl.style.display = "none";
    specialSectionEl.innerHTML = "";

    if (currentPeriod === "today") {
      var targetDate = App.addDays(today.dateObj, periodOffset);
      startStr = App.formatDateStr(targetDate);
      endStr = startStr;
      spent = App.getDailySpentOnDate(startStr);
      budget = dailyB;
      rangeLabel = targetDate.getFullYear() + "年" + (targetDate.getMonth() + 1) + "月" + targetDate.getDate() + "日" +
        (periodOffset === 0 ? "（今日）" : "");
    } else if (currentPeriod === "week") {
      var baseMon = App.getMondayOfWeek(today.dateObj);
      var targetMon = App.addDays(baseMon, periodOffset * 7);
      var targetSun = App.addDays(targetMon, 6);
      startStr = App.formatDateStr(targetMon);
      endStr = App.formatDateStr(targetSun);
      spent = App.getDailySpentInRange(startStr, endStr);
      budget = dailyB * 7;
      rangeLabel = (targetMon.getMonth() + 1) + "/" + targetMon.getDate() + "（月）〜 " +
        (targetSun.getMonth() + 1) + "/" + targetSun.getDate() + "（日）" +
        (periodOffset === 0 ? "（今週）" : "");

      var dows = ["月", "火", "水", "木", "金", "土", "日"];
      var rowsHtml = "";
      var maxScale = Math.max(dailyB * 1.5, 1);

      for (var i = 0; i < 7; i++) {
        var dObj = App.addDays(targetMon, i);
        var dStr = App.formatDateStr(dObj);
        var daySpent = App.getDailySpentOnDate(dStr);
        var dayDiff = dailyB - daySpent;
        var isToday = (dStr === today.dateStr);
        var pct = Math.min(100, Math.round((daySpent / maxScale) * 100));
        var diffClass = dayDiff >= 0 ? "plus" : "minus";

        rowsHtml +=
          '<div class="week-day-row">' +
          '<span class="week-day-label ' + (isToday ? "is-today" : "") + '">' +
          (dObj.getMonth() + 1) + "/" + dObj.getDate() + "(" + dows[i] + ")" +
          '</span>' +
          '<div class="week-day-bar-wrap">' +
          '<div class="week-day-bar-fill ' + (daySpent > dailyB ? "is-over" : "") + '" style="width:' + pct + '%;"></div>' +
          '</div>' +
          '<div class="week-day-right">' +
          '<span>' + App.formatYen(daySpent) + '</span>' +
          '<span class="week-day-diff ' + diffClass + '">' + App.formatSignedYen(dayDiff) + '</span>' +
          '</div>' +
          '</div>';
      }

      var weekDailyExps = App.store.expenses.filter(function (e) {
        return (e.source || "daily") === "daily" && e.date >= startStr && e.date <= endStr;
      });

      extraHtml =
        '<div class="weekly-breakdown">' +
        '<div class="weekly-breakdown-title">' +
        '<span>日別の日常支出 ＆ 1日予算差額</span>' +
        '<span>日曜終了時に週残高をタンクへ自動反映</span>' +
        '</div>' +
        rowsHtml +
        '<div style="margin-top:8px;">' +
        App.buildTagBreakdownPieHtml(weekDailyExps, "今週の日常タグ内訳") +
        '</div>' +
        '</div>';
    } else {
      var targetMonthDate = new Date(today.year, today.month - 1 + periodOffset, 1);
      var ym = targetMonthDate.getFullYear() + "-" + App.pad2(targetMonthDate.getMonth() + 1);
      var daysInM = App.getDaysInMonth(ym);
      startStr = ym + "-01";
      endStr = ym + "-" + App.pad2(daysInM);
      spent = App.getDailySpentInRange(startStr, endStr);
      budget = App.getMonthlyDailyBudget(ym);
      rangeLabel = targetMonthDate.getFullYear() + "年" + (targetMonthDate.getMonth() + 1) + "月（" + daysInM + "日間）" +
        (periodOffset === 0 ? "（今月）" : "");

      specialSectionEl.style.display = "block";
      specialSectionEl.innerHTML = App.buildMonthSpecialCalendarHtml(ym);

      var monthDailyExps = App.store.expenses.filter(function (e) {
        return (e.source || "daily") === "daily" && e.date >= startStr && e.date <= endStr;
      });
      extraHtml =
        '<div style="margin-top:12px;">' +
        App.buildTagBreakdownPieHtml(monthDailyExps, ym + " 日常予算タグ内訳") +
        '</div>';
    }

    var remain = budget - spent;
    var ratio = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : (spent > 0 ? 100 : 0);

    document.getElementById("periodRangeLabel").textContent = rangeLabel;
    document.getElementById("periodGaugeFill").style.width = ratio + "%";
    document.getElementById("periodSpentText").textContent = App.formatYen(spent);
    document.getElementById("periodBudgetText").textContent = App.formatYen(budget);

    var pill = document.getElementById("periodRemainPill");
    if (remain >= 0) {
      pill.textContent = "残り " + App.formatYen(remain);
      pill.classList.remove("over");
    } else {
      pill.textContent = "超過 " + App.formatYen(Math.abs(remain));
      pill.classList.add("over");
    }

    var advSpent = App.getAdvanceSpentInRange(startStr, endStr);
    var advNoteEl = document.getElementById("periodAdvanceNote");
    if (advSpent > 0) {
      advNoteEl.style.display = "flex";
      document.getElementById("periodAdvanceText").textContent = App.formatYen(advSpent);
    } else {
      advNoteEl.style.display = "none";
    }

    document.getElementById("periodExtraContent").innerHTML = extraHtml;
    document.getElementById("nextPeriodBtn").disabled = (periodOffset >= 0);
  };

  App.buildTagSplitHtml = function (prefix, indexOrId, totalAmount, selectedTags, customMap) {
    if (!Array.isArray(selectedTags) || selectedTags.length <= 1) {
      return "";
    }
    var split = App.computeTagBreakdown(totalAmount, selectedTags, customMap);
    var statusText = split.isOver
      ? "合計を超過（" + App.formatYen(Math.abs(split.remaining)) + "オーバー）"
      : (split.autoCount > 0
        ? "未入力 " + split.autoCount + "タグに自動按分中"
        : "内訳合計 " + App.formatYen(split.manualSum));

    var rows = selectedTags.map(function (tName) {
      var rawVal = (customMap && customMap[tName] !== undefined && customMap[tName] !== null)
        ? String(customMap[tName])
        : "";
      var isManual = rawVal.trim() !== "";
      var resolvedVal = Number(split.amounts[tName]) || 0;

      return (
        '<div class="tag-split-row">' +
        '<span class="tag-split-name">' + App.escapeHtml(tName) + '</span>' +
        '<div class="tag-split-input-wrap">' +
        '<input type="number" inputmode="numeric" class="tag-split-input ' + prefix + '-split-input" ' +
        'data-row="' + App.escapeHtml(String(indexOrId)) + '" data-tag="' + App.escapeHtml(tName) + '" ' +
        'placeholder="' + resolvedVal + '" value="' + App.escapeHtml(rawVal) + '" />' +
        '<span class="tag-split-auto-hint">' + (isManual ? "手入力" : "自動 ¥" + resolvedVal.toLocaleString("ja-JP")) + '</span>' +
        '</div>' +
        '</div>'
      );
    }).join("");

    return (
      '<div class="tag-split-box" id="' + prefix + '-split-box-' + App.escapeHtml(String(indexOrId)) + '">' +
      '<div class="tag-split-head">' +
      '<span>タグごとの金額内訳（空欄は残額を均等按分）</span>' +
      '<span class="tag-split-status ' + (split.isOver ? "warn" : "") + '">' + App.escapeHtml(statusText) + '</span>' +
      '</div>' +
      rows +
      '</div>'
    );
  };

  App.renderEntryRows = function () {
    var container = document.getElementById("entryRowsContainer");
    var entryDrafts = App.store.entryDrafts;
    var state = App.store.state;

    container.innerHTML = entryDrafts.map(function (draft, idx) {
      var src = draft.source || "daily";
      var pm = App.normalizePaymentMethod(draft.paymentMethod);
      var tagPool = (state.tagsBySource && state.tagsBySource[src]) || [];
      var selTags = Array.isArray(draft.selectedTags) ? draft.selectedTags : [];

      var pmButtonsHtml = App.PAYMENT_METHODS.map(function (mName) {
        var isSel = (pm === mName);
        return (
          '<button type="button" class="payment-chip-btn ' + (isSel ? "selected" : "") +
          '" data-idx="' + idx + '" data-pm="' + App.escapeHtml(mName) + '">' + App.escapeHtml(mName) + '</button>'
        );
      }).join("");

      var tagsHtml = tagPool.map(function (tName) {
        var isSel = selTags.indexOf(tName) !== -1;
        var selClass = isSel ? ("selected-" + src) : "";
        return (
          '<button type="button" class="tag-chip-btn ' + selClass +
          '" data-idx="' + idx + '" data-tag="' + App.escapeHtml(tName) + '">' + App.escapeHtml(tName) + '</button>'
        );
      }).join("");

      var splitHtml = App.buildTagSplitHtml("entry", idx, draft.amount, selTags, draft.customTagAmounts);

      return (
        '<div class="entry-row">' +
        '<div class="entry-row-top">' +
        '<span class="row-badge">' + (idx + 1) + '件目</span>' +
        (entryDrafts.length > 1
          ? '<button type="button" class="remove-row-btn" data-remove-idx="' + idx + '">削除</button>'
          : '') +
        '</div>' +
        '<div class="source-toggle">' +
        '<button type="button" class="source-btn ' + (src === "daily" ? "active-daily" : "") + '" data-idx="' + idx + '" data-source="daily">日常予算</button>' +
        '<button type="button" class="source-btn ' + (src === "special" ? "active-special" : "") + '" data-idx="' + idx + '" data-source="special">特別費タンク</button>' +
        '<button type="button" class="source-btn ' + (src === "advance" ? "active-advance" : "") + '" data-idx="' + idx + '" data-source="advance">立替経費</button>' +
        '</div>' +
        '<div class="big-input-group">' +
        '<label class="big-label">支払い方法</label>' +
        '<div class="payment-toggle">' + pmButtonsHtml + '</div>' +
        '</div>' +
        '<div class="big-input-group">' +
        '<label class="big-label">金額（円）</label>' +
        '<input type="number" inputmode="numeric" class="amount-input" data-idx="' + idx + '" placeholder="0" value="' + App.escapeHtml(draft.amount) + '" />' +
        '</div>' +
        '<div class="big-input-group">' +
        '<label class="big-label">メモ（何に使った？）</label>' +
        '<input type="text" class="memo-input" data-idx="' + idx + '" placeholder="例：ランチ、カフェ、新幹線チケット" value="' + App.escapeHtml(draft.memo) + '" />' +
        '</div>' +
        '<div>' +
        '<label class="big-label">タグ（複数選択OK）</label>' +
        '<div class="tag-selector-wrap">' + tagsHtml + '</div>' +
        splitHtml +
        '</div>' +
        '</div>'
      );
    }).join("");

    container.querySelectorAll(".source-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-idx"));
        var nextSrc = btn.getAttribute("data-source");
        entryDrafts[idx].source = nextSrc;
        var pool = (state.tagsBySource && state.tagsBySource[nextSrc]) || [];
        entryDrafts[idx].selectedTags = pool.length > 0 ? [pool[0]] : [];
        entryDrafts[idx].customTagAmounts = {};
        App.renderEntryRows();
      });
    });

    container.querySelectorAll(".payment-chip-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-idx"));
        entryDrafts[idx].paymentMethod = App.normalizePaymentMethod(btn.getAttribute("data-pm"));
        App.renderEntryRows();
      });
    });

    container.querySelectorAll(".tag-chip-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-idx"));
        var tagName = btn.getAttribute("data-tag");
        var arr = entryDrafts[idx].selectedTags || [];
        var pos = arr.indexOf(tagName);
        if (pos === -1) {
          arr.push(tagName);
        } else {
          arr.splice(pos, 1);
          if (entryDrafts[idx].customTagAmounts) {
            delete entryDrafts[idx].customTagAmounts[tagName];
          }
        }
        entryDrafts[idx].selectedTags = arr;
        App.renderEntryRows();
      });
    });

    container.querySelectorAll(".amount-input").forEach(function (inp) {
      inp.addEventListener("input", function () {
        var idx = Number(inp.getAttribute("data-idx"));
        entryDrafts[idx].amount = inp.value;
        var box = document.getElementById("entry-split-box-" + idx);
        if (box) {
          box.outerHTML = App.buildTagSplitHtml(
            "entry",
            idx,
            entryDrafts[idx].amount,
            entryDrafts[idx].selectedTags,
            entryDrafts[idx].customTagAmounts
          );
          bindEntrySplitInputs();
        }
      });
    });

    container.querySelectorAll(".memo-input").forEach(function (inp) {
      inp.addEventListener("input", function () {
        var idx = Number(inp.getAttribute("data-idx"));
        entryDrafts[idx].memo = inp.value;
      });
    });

    container.querySelectorAll(".remove-row-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-remove-idx"));
        entryDrafts.splice(idx, 1);
        App.renderEntryRows();
      });
    });

    bindEntrySplitInputs();
  };

  function bindEntrySplitInputs() {
    var container = document.getElementById("entryRowsContainer");
    var entryDrafts = App.store.entryDrafts;
    if (!container) return;

    container.querySelectorAll(".entry-split-input").forEach(function (inp) {
      inp.addEventListener("input", function () {
        var idx = Number(inp.getAttribute("data-row"));
        var tag = inp.getAttribute("data-tag");
        if (!entryDrafts[idx].customTagAmounts) entryDrafts[idx].customTagAmounts = {};
        entryDrafts[idx].customTagAmounts[tag] = inp.value;

        var split = App.computeTagBreakdown(
          entryDrafts[idx].amount,
          entryDrafts[idx].selectedTags,
          entryDrafts[idx].customTagAmounts
        );
        var box = document.getElementById("entry-split-box-" + idx);
        if (!box) return;

        var statusEl = box.querySelector(".tag-split-status");
        if (statusEl) {
          statusEl.className = "tag-split-status" + (split.isOver ? " warn" : "");
          statusEl.textContent = split.isOver
            ? "合計を超過（" + App.formatYen(Math.abs(split.remaining)) + "オーバー）"
            : (split.autoCount > 0
              ? "未入力 " + split.autoCount + "タグに自動按分中"
              : "内訳合計 " + App.formatYen(split.manualSum));
        }

        box.querySelectorAll(".entry-split-input").forEach(function (peerInp) {
          var pTag = peerInp.getAttribute("data-tag");
          var resolvedVal = Number(split.amounts[pTag]) || 0;
          peerInp.placeholder = String(resolvedVal);
          var hintEl = peerInp.parentElement.querySelector(".tag-split-auto-hint");
          if (hintEl) {
            var isManual = String(peerInp.value || "").trim() !== "";
            hintEl.textContent = isManual ? "手入力" : ("自動 ¥" + resolvedVal.toLocaleString("ja-JP"));
          }
        });
      });
    });
  }

  App.renderHistory = function () {
    var listEl = document.getElementById("historyList");
    var countEl = document.getElementById("historyCount");
    var moreWrap = document.getElementById("historyLoadMoreWrap");
    if (!listEl || !countEl || !moreWrap) return;

    var state = App.store.state;
    var sorted = App.store.expenses.slice().sort(function (a, b) {
      var dCmp = String(b.date || "").localeCompare(String(a.date || ""));
      if (dCmp !== 0) return dCmp;
      return Number(b.createdAt || 0) - Number(a.createdAt || 0);
    });

    countEl.textContent = "全" + sorted.length + "件";

    if (sorted.length === 0) {
      listEl.innerHTML = '<div style="color:var(--ink-sub);font-size:14px;">まだ記録がありません。上のフォームから入力しよう！</div>';
      moreWrap.innerHTML = "";
      return;
    }

    var visible = sorted.slice(0, App.store.historyDisplayLimit);

    listEl.innerHTML = visible.map(function (item) {
      var isEditing = String(App.store.editingExpenseId) === String(item.id);
      var editDraft = App.store.editDraft;
      if (isEditing && editDraft) {
        var dSource = editDraft.source || "daily";
        var dPm = App.normalizePaymentMethod(editDraft.paymentMethod);
        var dTags = Array.isArray(editDraft.tags) ? editDraft.tags : [];
        var pool = (state.tagsBySource && state.tagsBySource[dSource]) || [];

        var editPmChips = App.PAYMENT_METHODS.map(function (mName) {
          return (
            '<button type="button" class="payment-chip-btn ' + (dPm === mName ? "selected" : "") +
            '" data-edit-pm="' + App.escapeHtml(mName) + '">' + App.escapeHtml(mName) + '</button>'
          );
        }).join("");

        var editTagChips = pool.map(function (tName) {
          var isSel = dTags.indexOf(tName) !== -1;
          return (
            '<button type="button" class="tag-chip-btn ' + (isSel ? "selected-" + dSource : "") +
            '" data-edit-tag="' + App.escapeHtml(tName) + '">' + App.escapeHtml(tName) + '</button>'
          );
        }).join("");

        var editSplitHtml = App.buildTagSplitHtml("edit", item.id, editDraft.amount, dTags, editDraft.customTagAmounts);

        return (
          '<div class="history-item">' +
          '<div class="edit-box">' +
          '<span class="edit-sub-label" style="margin-top:0;">区分</span>' +
          '<div class="source-toggle" style="margin-bottom:8px;">' +
          '<button type="button" class="source-btn ' + (dSource === "daily" ? "active-daily" : "") + '" data-edit-source="daily">日常予算</button>' +
          '<button type="button" class="source-btn ' + (dSource === "special" ? "active-special" : "") + '" data-edit-source="special">特別費タンク</button>' +
          '<button type="button" class="source-btn ' + (dSource === "advance" ? "active-advance" : "") + '" data-edit-source="advance">立替経費</button>' +
          '</div>' +
          '<span class="edit-sub-label">支払い方法</span>' +
          '<div class="payment-toggle" style="margin-bottom:8px;">' + editPmChips + '</div>' +
          '<div class="edit-row-grid">' +
          '<div><span class="edit-sub-label">日付</span><input type="date" class="edit-input" id="editDateInput" value="' + App.escapeHtml(editDraft.date || "") + '" /></div>' +
          '<div><span class="edit-sub-label">金額（円）</span><input type="number" inputmode="numeric" class="edit-input" id="editAmountInput" value="' + App.escapeHtml(String(editDraft.amount || "")) + '" /></div>' +
          '</div>' +
          '<span class="edit-sub-label">メモ</span>' +
          '<input type="text" class="edit-input" id="editMemoInput" placeholder="メモ" value="' + App.escapeHtml(editDraft.memo || "") + '" />' +
          '<span class="edit-sub-label">タグ（複数選択OK）</span>' +
          '<div class="tag-selector-wrap">' + editTagChips + '</div>' +
          editSplitHtml +
          '<div class="edit-actions">' +
          '<button type="button" class="edit-cancel-btn" id="cancelEditBtn">キャンセル</button>' +
          '<button type="button" class="edit-save-btn" data-id="' + App.escapeHtml(item.id) + '">保存</button>' +
          '</div>' +
          '</div>' +
          '</div>'
        );
      }

      var source = item.source || "daily";
      var tagClass = source === "special" ? "tag-special" : (source === "advance" ? "tag-advance" : "tag-daily");
      var pm = App.normalizePaymentMethod(item.paymentMethod);
      var itemTags = Array.isArray(item.tags) ? item.tags : [];
      var splitInfo = itemTags.length > 1 ? App.computeTagBreakdown(item.amount, itemTags, item.tagAmounts) : null;

      var tagsHtml = itemTags.map(function (t) {
        var labelText = t;
        if (splitInfo && splitInfo.amounts[t] !== undefined) {
          labelText = t + " " + App.formatYen(splitInfo.amounts[t]);
        }
        return '<span class="tag-badge-chip">' + App.escapeHtml(labelText) + '</span>';
      }).join("");

      return (
        '<div class="history-item">' +
        '<div class="history-main">' +
        '<div class="history-top">' +
        '<span class="tag-pill ' + tagClass + '">' + App.getSourceLabel(source) + '</span>' +
        '<span class="payment-badge-chip">' + App.escapeHtml(pm) + '</span>' +
        tagsHtml +
        '<span class="history-date">' + App.escapeHtml(item.date || "") + '</span>' +
        '</div>' +
        '<div class="history-memo">' + App.escapeHtml(item.memo || "(メモなし)") + '</div>' +
        '</div>' +
        '<div class="history-right">' +
        '<span class="history-amount">' + App.formatYen(item.amount) + '</span>' +
        '<button type="button" class="edit-btn" data-id="' + App.escapeHtml(item.id) + '">編集</button>' +
        '<button type="button" class="del-btn" data-id="' + App.escapeHtml(item.id) + '">削除</button>' +
        '</div>' +
        '</div>'
      );
    }).join("");

    if (sorted.length > App.store.historyDisplayLimit) {
      moreWrap.innerHTML =
        '<button type="button" class="reset-btn" id="loadMoreHistoryBtn">もっと見る（残り ' +
        (sorted.length - App.store.historyDisplayLimit) + '件）</button>';
      document.getElementById("loadMoreHistoryBtn").addEventListener("click", function () {
        App.store.historyDisplayLimit += 15;
        App.renderHistory();
      });
    } else {
      moreWrap.innerHTML = "";
    }

    listEl.querySelectorAll(".edit-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-id");
        var target = App.store.expenses.find(function (e) { return String(e.id) === String(id); });
        if (!target) return;
        App.store.editingExpenseId = target.id;
        var copiedCustom = {};
        if (target.tagAmounts && typeof target.tagAmounts === "object") {
          Object.keys(target.tagAmounts).forEach(function (k) {
            copiedCustom[k] = String(target.tagAmounts[k]);
          });
        }
        App.store.editDraft = {
          id: target.id,
          date: target.date || App.getTodayLocal().dateStr,
          amount: Number(target.amount) || 0,
          memo: target.memo || "",
          source: target.source || "daily",
          paymentMethod: App.normalizePaymentMethod(target.paymentMethod),
          tags: Array.isArray(target.tags) ? target.tags.slice() : [],
          customTagAmounts: copiedCustom
        };
        App.renderHistory();
      });
    });

    listEl.querySelectorAll(".del-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-id");
        if (!window.confirm("この記録を削除しますか？")) return;
        App.store.expenses = App.store.expenses.filter(function (e) { return String(e.id) !== String(id); });
        if (String(App.store.editingExpenseId) === String(id)) {
          App.store.editingExpenseId = null;
          App.store.editDraft = null;
        }
        App.saveLocalOnly();
        App.enqueueGasAction({ action: "deleteExpense", id: id });
        App.renderAll();
      });
    });

    function syncEditInputsToDraft() {
      var ed = App.store.editDraft;
      if (!ed) return;
      var dEl = document.getElementById("editDateInput");
      var aEl = document.getElementById("editAmountInput");
      var mEl = document.getElementById("editMemoInput");
      if (dEl && dEl.value) ed.date = dEl.value;
      if (aEl) ed.amount = Number(aEl.value) || 0;
      if (mEl) ed.memo = mEl.value;
      listEl.querySelectorAll(".edit-split-input").forEach(function (inp) {
        var tName = inp.getAttribute("data-tag");
        if (!ed.customTagAmounts) ed.customTagAmounts = {};
        ed.customTagAmounts[tName] = inp.value;
      });
    }

    function refreshEditSplitBox() {
      var ed = App.store.editDraft;
      if (!ed) return;
      var box = document.getElementById("edit-split-box-" + ed.id);
      if (!box) return;
      var split = App.computeTagBreakdown(ed.amount, ed.tags, ed.customTagAmounts);
      var statusEl = box.querySelector(".tag-split-status");
      if (statusEl) {
        statusEl.className = "tag-split-status" + (split.isOver ? " warn" : "");
        statusEl.textContent = split.isOver
          ? "合計を超過（" + App.formatYen(Math.abs(split.remaining)) + "オーバー）"
          : (split.autoCount > 0
            ? "未入力 " + split.autoCount + "タグに自動按分中"
            : "内訳合計 " + App.formatYen(split.manualSum));
      }
      box.querySelectorAll(".edit-split-input").forEach(function (peerInp) {
        var pTag = peerInp.getAttribute("data-tag");
        var resolvedVal = Number(split.amounts[pTag]) || 0;
        peerInp.placeholder = String(resolvedVal);
        var hintEl = peerInp.parentElement.querySelector(".tag-split-auto-hint");
        if (hintEl) {
          var isManual = String(peerInp.value || "").trim() !== "";
          hintEl.textContent = isManual ? "手入力" : ("自動 ¥" + resolvedVal.toLocaleString("ja-JP"));
        }
      });
    }

    var editAmtEl = document.getElementById("editAmountInput");
    if (editAmtEl) {
      editAmtEl.addEventListener("input", function () {
        if (!App.store.editDraft) return;
        App.store.editDraft.amount = Number(editAmtEl.value) || 0;
        refreshEditSplitBox();
      });
    }

    listEl.querySelectorAll(".edit-split-input").forEach(function (inp) {
      inp.addEventListener("input", function () {
        if (!App.store.editDraft) return;
        var tName = inp.getAttribute("data-tag");
        if (!App.store.editDraft.customTagAmounts) App.store.editDraft.customTagAmounts = {};
        App.store.editDraft.customTagAmounts[tName] = inp.value;
        refreshEditSplitBox();
      });
    });

    listEl.querySelectorAll("[data-edit-source]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var ed = App.store.editDraft;
        if (!ed) return;
        syncEditInputsToDraft();
        var nextSrc = btn.getAttribute("data-edit-source");
        ed.source = nextSrc;
        var pool = (state.tagsBySource && state.tagsBySource[nextSrc]) || [];
        ed.tags = pool.length > 0 ? [pool[0]] : [];
        ed.customTagAmounts = {};
        App.renderHistory();
      });
    });

    listEl.querySelectorAll("[data-edit-pm]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var ed = App.store.editDraft;
        if (!ed) return;
        syncEditInputsToDraft();
        ed.paymentMethod = App.normalizePaymentMethod(btn.getAttribute("data-edit-pm"));
        App.renderHistory();
      });
    });

    listEl.querySelectorAll("[data-edit-tag]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var ed = App.store.editDraft;
        if (!ed) return;
        syncEditInputsToDraft();
        var tName = btn.getAttribute("data-edit-tag");
        var arr = ed.tags || [];
        var pos = arr.indexOf(tName);
        if (pos === -1) {
          arr.push(tName);
        } else {
          arr.splice(pos, 1);
          if (ed.customTagAmounts) {
            delete ed.customTagAmounts[tName];
          }
        }
        ed.tags = arr;
        App.renderHistory();
      });
    });

    var cancelBtn = document.getElementById("cancelEditBtn");
    if (cancelBtn) {
      cancelBtn.addEventListener("click", function () {
        App.store.editingExpenseId = null;
        App.store.editDraft = null;
        App.renderHistory();
      });
    }

    listEl.querySelectorAll(".edit-save-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-id");
        var target = App.store.expenses.find(function (e) { return String(e.id) === String(id); });
        var ed = App.store.editDraft;
        if (!target || !ed) return;
        syncEditInputsToDraft();

        var nextAmt = Number(ed.amount) || 0;
        if (nextAmt <= 0) {
          window.alert("金額は1円以上で入力してください。");
          return;
        }

        var dTags = Array.isArray(ed.tags) ? ed.tags.slice() : [];
        if (dTags.length > 1) {
          var splitCheck = App.computeTagBreakdown(nextAmt, dTags, ed.customTagAmounts);
          if (splitCheck.isOver) {
            window.alert("タグ内訳の合計が支出金額（" + App.formatYen(nextAmt) + "）を超えています。");
            return;
          }
        }

        target.date = ed.date || target.date;
        target.amount = nextAmt;
        target.memo = String(ed.memo || "").trim();
        target.source = ed.source || "daily";
        target.paymentMethod = App.normalizePaymentMethod(ed.paymentMethod);
        target.tags = dTags;
        target.tagAmounts = App.sanitizeCustomTagAmounts(dTags, ed.customTagAmounts);

        App.store.editingExpenseId = null;
        App.store.editDraft = null;
        App.saveLocalOnly();
        App.enqueueGasAction({ action: "updateExpense", expense: target });
        App.renderAll();
      });
    });
  };
})(window.PopBudget);
