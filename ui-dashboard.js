(function () {
  var App = window.KakeiboApp;
  var C = App.Config;
  var S = App.Store;

  var currentPeriod = "today";
  var periodOffset = 0;
  var historyDisplayLimit = 10;
  var editingExpenseId = null;
  var editDraft = null;
  var popupTimer = null;
  var entryDrafts = [];

  function initDrafts() {
    if (entryDrafts.length === 0) {
      entryDrafts = [S.createEmptyDraft()];
    }
  }

  function resetDrafts() {
    entryDrafts = [S.createEmptyDraft()];
    editingExpenseId = null;
    editDraft = null;
  }

  function getTagSplitMeta(tags, totalAmount, tagAmountsMap) {
    var map = (tagAmountsMap && typeof tagAmountsMap === "object") ? tagAmountsMap : {};
    var res = S.resolveTagAllocations(totalAmount, tags, map);
    var noteText = "";
    var isError = false;

    if (!res.valid && res.reason === "over_total") {
      noteText = "内訳合計（" + S.formatYen(res.explicitSum) + "）が支払額を超えています";
      isError = true;
    } else if (!res.valid && res.reason === "mismatch_total") {
      noteText = "内訳合計（" + S.formatYen(res.explicitSum) + "）が支払額と一致していません";
      isError = true;
    } else if (res.unspecifiedCount === tags.length) {
      noteText = "空欄：タグ数で自動均等按分";
    } else if (res.unspecifiedCount > 0) {
      noteText = "未入力タグに残額（" + S.formatYen(res.remainingForAuto) + "）を均等按分";
    } else {
      noteText = "全タグ金額指定済み（計 " + S.formatYen(res.explicitSum) + "）";
    }

    return { res: res, noteText: noteText, isError: isError };
  }

  function buildBurdenBoxHtml(scope, payer, burdenType, totalAmount, burdenAmounts, attrPrefix, rowIdx) {
    if (scope !== "shared") return "";
    var rowAttr = typeof rowIdx === "number" ? ' data-row-idx="' + rowIdx + '"' : "";
    var meLabel = S.getUserLabel("me");
    var ptLabel = S.getUserLabel("partner");
    var map = (burdenAmounts && typeof burdenAmounts === "object") ? burdenAmounts : {};
    var res = S.resolveBurdenAllocations(totalAmount, "shared", burdenType || "split", map);

    var splitInputsHtml = "";
    if ((burdenType || "split") === "split") {
      var rawMe = map.me !== undefined && map.me !== null ? String(map.me) : "";
      var rawPt = map.partner !== undefined && map.partner !== null ? String(map.partner) : "";
      var phMe = rawMe === "" ? ("自動 " + res.allocations.me) : "0";
      var phPt = rawPt === "" ? ("自動 " + res.allocations.partner) : "0";
      var noteText = !res.valid
        ? "負担合計が支払額と一致していません"
        : "空欄は半額／残額を自動計算";
      var noteCls = !res.valid ? "tag-split-note burden-note error" : "tag-split-note burden-note";

      splitInputsHtml =
        '<div class="burden-split-area" style="margin-top:8px;">' +
        '<div class="tag-split-header"><span>割り勘の負担額</span><span class="' + noteCls + '">' + S.escapeHtml(noteText) + '</span></div>' +
        '<div class="tag-split-row"><span class="tag-split-name">' + S.escapeHtml(meLabel) + '</span>' +
        '<input type="number" inputmode="numeric" class="tag-split-input ' + attrPrefix + '-burden-amt"' + rowAttr + ' data-buser="me" placeholder="' + S.escapeHtml(phMe) + '" value="' + S.escapeHtml(rawMe) + '" /></div>' +
        '<div class="tag-split-row"><span class="tag-split-name">' + S.escapeHtml(ptLabel) + '</span>' +
        '<input type="number" inputmode="numeric" class="tag-split-input ' + attrPrefix + '-burden-amt"' + rowAttr + ' data-buser="partner" placeholder="' + S.escapeHtml(phPt) + '" value="' + S.escapeHtml(rawPt) + '" /></div>' +
        '</div>';
    }

    return (
      '<div class="tag-split-box burden-box"' + rowAttr + '>' +
      '<div class="tag-split-header"><span>支払った人</span></div>' +
      '<div class="scope-toggle" style="margin-bottom:8px;">' +
      '<button type="button" class="payment-chip-btn ' + (payer === "me" ? "selected" : "") + ' ' + attrPrefix + '-payer-btn"' + rowAttr + ' data-payer="me">' + S.escapeHtml(meLabel) + '</button>' +
      '<button type="button" class="payment-chip-btn ' + (payer === "partner" ? "selected" : "") + ' ' + attrPrefix + '-payer-btn"' + rowAttr + ' data-payer="partner">' + S.escapeHtml(ptLabel) + '</button>' +
      '</div>' +
      '<div class="tag-split-header"><span>費用負担</span></div>' +
      '<div class="source-toggle" style="margin-bottom:0;">' +
      '<button type="button" class="payment-chip-btn ' + (burdenType === "me" ? "selected" : "") + ' ' + attrPrefix + '-btype-btn"' + rowAttr + ' data-btype="me">' + S.escapeHtml(meLabel) + 'のみ</button>' +
      '<button type="button" class="payment-chip-btn ' + (burdenType === "partner" ? "selected" : "") + ' ' + attrPrefix + '-btype-btn"' + rowAttr + ' data-btype="partner">' + S.escapeHtml(ptLabel) + 'のみ</button>' +
      '<button type="button" class="payment-chip-btn ' + ((burdenType || "split") === "split" ? "selected" : "") + ' ' + attrPrefix + '-btype-btn"' + rowAttr + ' data-btype="split">割り勘</button>' +
      '</div>' +
      splitInputsHtml +
      '</div>'
    );
  }

  function buildTagSplitBoxHtml(tags, totalAmount, tagAmountsMap, attrPrefix, rowIdx) {
    if (!Array.isArray(tags) || tags.length < 2) return "";
    var map = (tagAmountsMap && typeof tagAmountsMap === "object") ? tagAmountsMap : {};
    var meta = getTagSplitMeta(tags, totalAmount, map);
    var rowAttr = typeof rowIdx === "number" ? ' data-row-idx="' + rowIdx + '"' : "";
    var noteCls = "tag-split-note tag-only-note" + (meta.isError ? " error" : "");

    var rowsHtml = tags.map(function (t) {
      var rawVal = map[t] !== undefined && map[t] !== null ? String(map[t]) : "";
      var autoVal = meta.res.allocations[t] !== undefined ? meta.res.allocations[t] : 0;
      var ph = rawVal === "" ? ("自動 " + autoVal) : "0";
      return (
        '<div class="tag-split-row">' +
        '<span class="tag-split-name">' + S.escapeHtml(t) + '</span>' +
        '<input type="number" inputmode="numeric" class="tag-split-input ' + attrPrefix + '-tag-amt"' +
        rowAttr + ' data-tag="' + S.escapeHtml(t) + '" placeholder="' + S.escapeHtml(ph) + '" value="' + S.escapeHtml(rawVal) + '" />' +
        '</div>'
      );
    }).join("");

    return (
      '<div class="tag-split-box tag-only-box"' + rowAttr + '>' +
      '<div class="tag-split-header">' +
      '<span>タグ別内訳（空欄は残額を均等按分）</span>' +
      '<span class="' + noteCls + '">' + S.escapeHtml(meta.noteText) + '</span>' +
      '</div>' +
      rowsHtml +
      '</div>'
    );
  }

  /**
   * DOM要素を破棄せず注記テキストとplaceholderのみ更新（カーソル飛び防止）
   */
  function updateTagSplitDomInPlace(boxEl, tags, totalAmount, tagAmountsMap, attrPrefix) {
    if (!boxEl || !Array.isArray(tags) || tags.length < 2) return;
    var map = (tagAmountsMap && typeof tagAmountsMap === "object") ? tagAmountsMap : {};
    var meta = getTagSplitMeta(tags, totalAmount, map);

    var noteEl = boxEl.querySelector(".tag-only-note");
    if (noteEl) {
      noteEl.textContent = meta.noteText;
      noteEl.className = "tag-split-note tag-only-note" + (meta.isError ? " error" : "");
    }

    boxEl.querySelectorAll("." + attrPrefix + "-tag-amt").forEach(function (inp) {
      var t = inp.getAttribute("data-tag");
      var rawVal = map[t] !== undefined && map[t] !== null ? String(map[t]) : "";
      var autoVal = meta.res.allocations[t] !== undefined ? meta.res.allocations[t] : 0;
      inp.placeholder = rawVal === "" ? ("自動 " + autoVal) : "0";
    });
  }

  function updateBurdenSplitDomInPlace(boxEl, totalAmount, burdenType, burdenAmountsMap, attrPrefix) {
    if (!boxEl || (burdenType || "split") !== "split") return;
    var map = (burdenAmountsMap && typeof burdenAmountsMap === "object") ? burdenAmountsMap : {};
    var res = S.resolveBurdenAllocations(totalAmount, "shared", "split", map);

    var noteEl = boxEl.querySelector(".burden-note");
    if (noteEl) {
      noteEl.textContent = !res.valid ? "負担合計が支払額と一致していません" : "空欄は半額／残額を自動計算";
      noteEl.className = !res.valid ? "tag-split-note burden-note error" : "tag-split-note burden-note";
    }

    boxEl.querySelectorAll("." + attrPrefix + "-burden-amt").forEach(function (inp) {
      var u = inp.getAttribute("data-buser");
      var rawVal = map[u] !== undefined && map[u] !== null ? String(map[u]) : "";
      var autoVal = res.allocations[u] !== undefined ? res.allocations[u] : 0;
      inp.placeholder = rawVal === "" ? ("自動 " + autoVal) : "0";
    });
  }

  function refreshDraftSplitBox(rowIdx) {
    var draft = entryDrafts[rowIdx];
    if (!draft) return;
    var rowEl = document.querySelector('.entry-row[data-row-idx="' + rowIdx + '"]');
    if (!rowEl) return;

    var tagBox = rowEl.querySelector(".tag-only-box");
    if (tagBox) {
      updateTagSplitDomInPlace(tagBox, draft.selectedTags, draft.amount, draft.tagAmounts, "draft");
    }

    var bBox = rowEl.querySelector(".burden-box");
    if (bBox && draft.scope === "shared") {
      updateBurdenSplitDomInPlace(bBox, draft.amount, draft.burdenType, draft.burdenAmounts, "draft");
    }
  }

  function bindSplitInputsForDraft(scopeEl, rowIdx) {
    scopeEl.querySelectorAll(".draft-tag-amt").forEach(function (inp) {
      inp.addEventListener("input", function () {
        var tName = inp.getAttribute("data-tag");
        if (!entryDrafts[rowIdx]) return;
        if (!entryDrafts[rowIdx].tagAmounts) entryDrafts[rowIdx].tagAmounts = {};
        if (inp.value === "") {
          delete entryDrafts[rowIdx].tagAmounts[tName];
        } else {
          entryDrafts[rowIdx].tagAmounts[tName] = inp.value;
        }
        refreshDraftSplitBox(rowIdx);
      });
    });
  }

  function bindBurdenEventsForDraft(scopeEl, rowIdx) {
    scopeEl.querySelectorAll(".draft-payer-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!entryDrafts[rowIdx]) return;
        entryDrafts[rowIdx].payer = btn.getAttribute("data-payer");
        renderEntryRows();
      });
    });
    scopeEl.querySelectorAll(".draft-btype-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!entryDrafts[rowIdx]) return;
        entryDrafts[rowIdx].burdenType = btn.getAttribute("data-btype");
        entryDrafts[rowIdx].burdenAmounts = {};
        renderEntryRows();
      });
    });
    scopeEl.querySelectorAll(".draft-burden-amt").forEach(function (inp) {
      inp.addEventListener("input", function () {
        if (!entryDrafts[rowIdx]) return;
        var u = inp.getAttribute("data-buser");
        if (!entryDrafts[rowIdx].burdenAmounts) entryDrafts[rowIdx].burdenAmounts = {};
        if (inp.value === "") {
          delete entryDrafts[rowIdx].burdenAmounts[u];
        } else {
          entryDrafts[rowIdx].burdenAmounts[u] = inp.value;
        }
        refreshDraftSplitBox(rowIdx);
      });
    });
  }

  function getPeriodWindow() {
    var today = S.getTodayLocal();
    if (currentPeriod === "today") {
      return {
        start: today.dateStr,
        end: today.dateStr,
        label: "今日（" + today.dateStr + "）"
      };
    }
    if (currentPeriod === "week") {
      var thisMon = S.getMondayOfWeek(today.dateStr);
      var start = S.addDays(thisMon, periodOffset * 7);
      var end = S.addDays(start, 6);
      var suffix = periodOffset === 0 ? "今週" : (periodOffset < 0 ? Math.abs(periodOffset) + "週前" : periodOffset + "週後");
      return {
        start: start,
        end: end,
        label: suffix + "（" + start.slice(5) + " 〜 " + end.slice(5) + "）"
      };
    }
    var baseDate = new Date(today.year, today.month - 1 + periodOffset, 1);
    var y = baseDate.getFullYear();
    var m = baseDate.getMonth() + 1;
    var ym = y + "-" + String(m).padStart(2, "0");
    var range = S.getMonthRange(ym);
    var mSuffix = periodOffset === 0 ? "今月" : (periodOffset < 0 ? Math.abs(periodOffset) + "ヶ月前" : periodOffset + "ヶ月後");
    return {
      start: range.start,
      end: range.end,
      ym: ym,
      daysInMonth: range.daysInMonth,
      label: mSuffix + "（" + y + "年" + m + "月）"
    };
  }

  function renderBudgetGraphics() {
    var today = S.getTodayLocal();
    var monthRange = S.getMonthRange(today.ym);
    var specialBalance = S.getSpecialTankBalance(today.ym);
    var specialTotalCapacity = Math.max(1, (Number(S.state.specialMonthly) || 0) + S.getSpecialTankAdjustment(today.ym));
    var specialSpent = S.getSpecialSpentInMonth(today.ym);
    var specialPct = Math.round((specialSpent / specialTotalCapacity) * 100);
    var specialBarPct = Math.min(100, Math.max(0, (specialSpent / specialTotalCapacity) * 100));

    var spBadge = document.getElementById("monthlySpecialPctBadge");
    if (spBadge) {
      spBadge.textContent = specialPct + "%";
      spBadge.className = "progress-pct-badge" + (specialPct > 100 ? " over" : specialPct >= 80 ? " warn" : "");
    }
    var spPeriod = document.getElementById("monthlySpecialPeriodText");
    if (spPeriod) spPeriod.textContent = today.year + "年" + today.month + "月（" + monthRange.start.slice(5) + "〜" + monthRange.end.slice(5) + "）";
    var spBudget = document.getElementById("monthlySpecialBudgetText");
    if (spBudget) spBudget.textContent = "枠：" + S.formatYen(specialTotalCapacity);
    var spSpent = document.getElementById("monthlySpecialSpentText");
    if (spSpent) spSpent.textContent = "使用：" + S.formatYen(specialSpent);
    var spBar = document.getElementById("monthlySpecialBar");
    if (spBar) {
      spBar.style.width = specialBarPct + "%";
      spBar.className = "graphic-bar-fill " + (specialSpent > specialTotalCapacity ? "over-fill" : "special-fill");
    }
    var spRemainPill = document.getElementById("monthlySpecialRemainPill");
    if (spRemainPill) {
      if (specialBalance >= 0) {
        spRemainPill.textContent = "残り " + S.formatYen(specialBalance);
        spRemainPill.className = "remain-pill";
      } else {
        spRemainPill.textContent = S.formatYen(Math.abs(specialBalance)) + " オーバー";
        spRemainPill.className = "remain-pill over";
      }
    }

    var thisMon = S.getMondayOfWeek(today.dateStr);
    var thisSun = S.addDays(thisMon, 6);
    var weeklyBudget = (Number(S.state.dailyBudget) || 0) * 7;
    var weeklyDailySpent = S.expenses
      .filter(function (e) { return e.source === "daily" && e.date >= thisMon && e.date <= thisSun; })
      .reduce(function (sum, e) { return sum + S.getMyShareAmount(e); }, 0);
    var weeklyRemain = weeklyBudget - weeklyDailySpent;
    var weeklyPct = weeklyBudget > 0 ? Math.round((weeklyDailySpent / weeklyBudget) * 100) : 0;
    var weeklyBarPct = weeklyBudget > 0 ? Math.min(100, Math.max(0, (weeklyDailySpent / weeklyBudget) * 100)) : 0;

    var wkBadge = document.getElementById("weeklyDailyPctBadge");
    if (wkBadge) {
      wkBadge.textContent = weeklyPct + "%";
      wkBadge.className = "progress-pct-badge" + (weeklyPct > 100 ? " over" : weeklyPct >= 80 ? " warn" : "");
    }
    var wkPeriod = document.getElementById("weeklyDailyPeriodText");
    if (wkPeriod) wkPeriod.textContent = "月〜日（" + thisMon.slice(5) + "〜" + thisSun.slice(5) + "）";
    var wkBudget = document.getElementById("weeklyDailyBudgetText");
    if (wkBudget) wkBudget.textContent = "枠：" + S.formatYen(weeklyBudget);
    var wkSpent = document.getElementById("weeklyDailySpentText");
    if (wkSpent) wkSpent.textContent = "使用：" + S.formatYen(weeklyDailySpent);
    var wkBar = document.getElementById("weeklyDailyBar");
    if (wkBar) {
      wkBar.style.width = weeklyBarPct + "%";
      wkBar.className = "graphic-bar-fill " + (weeklyDailySpent > weeklyBudget ? "over-fill" : "weekly-fill");
    }
    var wkRemainPill = document.getElementById("weeklyDailyRemainPill");
    if (wkRemainPill) {
      if (weeklyRemain >= 0) {
        wkRemainPill.textContent = "残り " + S.formatYen(weeklyRemain);
        wkRemainPill.className = "remain-pill";
      } else {
        wkRemainPill.textContent = S.formatYen(Math.abs(weeklyRemain)) + " オーバー";
        wkRemainPill.className = "remain-pill over";
      }
    }
  }

  function renderStockCards() {
    var today = S.getTodayLocal();
    var balance = S.getSpecialTankBalance(today.ym);
    var adj = S.getSpecialTankAdjustment(today.ym);

    var tankLbl = document.getElementById("specialTankCardLabel");
    if (tankLbl) tankLbl.textContent = today.month + "月 特別費タンク残高";
    var tankVal = document.getElementById("specialTankVal");
    if (tankVal) tankVal.textContent = S.formatYen(balance);
    var tankSub = document.getElementById("specialTankSub");
    if (tankSub) {
      tankSub.textContent = "月初 " + S.formatYen(S.state.specialMonthly) + " ＋ 日曜週次調整 " + S.formatSignedYen(adj);
    }

    var ringCardLbl = document.getElementById("ringSavingsCardLabel");
    if (ringCardLbl) ringCardLbl.textContent = S.getSavingsLabel();

    var ringBal = S.computeRingSavingsBalance();
    var income = Number(S.state.income) || 0;
    var fixedTotal = S.getFixedTotal();
    var monthlyDailyBudget = S.getMonthlyDailyBudget(today.ym);
    var autoRing = income - fixedTotal - monthlyDailyBudget - (Number(S.state.specialMonthly) || 0);

    var ringVal = document.getElementById("ringSavingsVal");
    if (ringVal) ringVal.textContent = S.formatYen(ringBal);
    var ringSub = document.getElementById("ringSavingsSub");
    if (ringSub) ringSub.textContent = "基本設定 " + S.formatSignedYen(autoRing) + " / 月";
  }

  function renderPeriodReport() {
    var win = getPeriodWindow();
    var dailyBudgetPerDay = Number(S.state.dailyBudget) || 0;
    var daysCount = currentPeriod === "week" ? 7 : (currentPeriod === "month" ? (win.daysInMonth || 30) : 1);
    var budget = dailyBudgetPerDay * daysCount;

    var dailySpent = 0;
    var advanceSpent = 0;
    S.expenses.forEach(function (e) {
      if (e.date >= win.start && e.date <= win.end) {
        var myAmt = S.getMyShareAmount(e);
        if (e.source === "daily") dailySpent += myAmt;
        if (e.source === "advance") advanceSpent += myAmt;
      }
    });

    var remain = budget - dailySpent;
    var pct = budget > 0 ? Math.min(100, Math.max(0, (dailySpent / budget) * 100)) : 0;

    var nav = document.getElementById("offsetNav");
    if (nav) {
      if (currentPeriod === "today") {
        nav.style.display = "none";
      } else {
        nav.style.display = "flex";
        var nextBtn = document.getElementById("nextPeriodBtn");
        if (nextBtn) nextBtn.disabled = (periodOffset >= 0);
      }
    }

    var rangeLbl = document.getElementById("periodRangeLabel");
    if (rangeLbl) rangeLbl.textContent = win.label;
    var gauge = document.getElementById("periodGauge");
    if (gauge) gauge.style.width = pct + "%";
    var spentText = document.getElementById("periodSpentText");
    if (spentText) spentText.textContent = "日常支出：" + S.formatYen(dailySpent) + " / 予算 " + S.formatYen(budget);

    var pill = document.getElementById("periodRemainPill");
    if (pill) {
      if (remain >= 0) {
        pill.textContent = "残り " + S.formatYen(remain);
        pill.className = "remain-pill";
      } else {
        pill.textContent = S.formatYen(Math.abs(remain)) + " オーバー";
        pill.className = "remain-pill over";
      }
    }

    var advNote = document.getElementById("periodAdvanceNote");
    if (advNote) {
      if (!S.isPartner() && advanceSpent > 0) {
        advNote.style.display = "flex";
        advNote.innerHTML =
          "<span>※立替経費は日常予算から除外して集計中</span>" +
          "<span>期間内立替：" + S.formatYen(advanceSpent) + "</span>";
      } else {
        advNote.style.display = "none";
      }
    }

    renderMonthSpecialCalendar(win);
    renderWeeklyBreakdown(win);
  }

  function renderMonthSpecialCalendar(win) {
    var box = document.getElementById("monthSpecialSection");
    if (!box) return;
    if (currentPeriod !== "month" || !win.ym) {
      box.style.display = "none";
      box.innerHTML = "";
      return;
    }

    box.style.display = "block";
    var ym = win.ym;
    var parts = ym.split("-");
    var y = Number(parts[0]);
    var m = Number(parts[1]);
    var firstDow = new Date(y, m - 1, 1).getDay();
    var daysInMonth = win.daysInMonth;
    var todayStr = S.getTodayLocal().dateStr;

    var dayMap = {};
    var monthSpecialTotal = 0;
    S.expenses.forEach(function (e) {
      if (e.source === "special" && String(e.date || "").slice(0, 7) === ym) {
        var amt = S.getMyShareAmount(e);
        if (amt <= 0) return;
        monthSpecialTotal += amt;
        if (!dayMap[e.date]) dayMap[e.date] = { amount: 0, memos: [] };
        dayMap[e.date].amount += amt;
        var labelText = e.memo || (Array.isArray(e.tags) && e.tags[0]) || "特別費";
        dayMap[e.date].memos.push(labelText);
      }
    });

    var tankRemain = S.getSpecialTankBalance(ym);
    var html =
      '<div class="weekly-breakdown-title">' +
      '<span>' + m + '月の特別費カレンダー（使用計：' + S.formatYen(monthSpecialTotal) + '）</span>' +
      '<span style="color:#BE123C;">タンク残：' + S.formatYen(tankRemain) + '</span>' +
      '</div><div class="special-cal-grid">';

    ["日", "月", "火", "水", "木", "金", "土"].forEach(function (dLabel) {
      html += '<div class="special-cal-dow">' + dLabel + '</div>';
    });
    for (var b = 0; b < firstDow; b++) {
      html += '<div class="special-cal-cell empty"></div>';
    }
    for (var dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      var dStr = ym + "-" + String(dayNum).padStart(2, "0");
      var info = dayMap[dStr];
      var cls = "special-cal-cell" + (dStr === todayStr ? " is-today" : "") + (info && info.amount > 0 ? " has-special" : "");
      html += '<div class="' + cls + '"><div class="special-cal-day">' + dayNum + '</div>';
      if (info && info.amount > 0) {
        var joinedMemo = info.memos.join("・");
        html += '<div class="special-cal-amt">' + S.formatYen(info.amount) + '</div>';
        html += '<div class="special-cal-memo" title="' + S.escapeHtml(joinedMemo) + '">' + S.escapeHtml(joinedMemo) + '</div>';
      }
      html += '</div>';
    }
    html += '</div>';
    box.innerHTML = html;
  }

  function renderWeeklyBreakdown(win) {
    var box = document.getElementById("weeklyBreakdownBox");
    if (!box) return;
    if (currentPeriod !== "week") {
      box.style.display = "none";
      box.innerHTML = "";
      return;
    }

    box.style.display = "block";
    var dailyBudgetPerDay = Number(S.state.dailyBudget) || 0;
    var todayStr = S.getTodayLocal().dateStr;
    var dowNames = ["月", "火", "水", "木", "金", "土", "日"];
    var maxScale = Math.max(dailyBudgetPerDay, 1);

    var rowsData = [];
    for (var i = 0; i < 7; i++) {
      var dStr = S.addDays(win.start, i);
      var spent = S.getDailySpentOnDate(dStr);
      if (spent > maxScale) maxScale = spent;
      rowsData.push({
        dateStr: dStr,
        label: dowNames[i] + " " + dStr.slice(5),
        spent: spent,
        diff: dailyBudgetPerDay - spent
      });
    }

    var html =
      '<div class="weekly-breakdown-title">' +
      '<span>日別の日常支出内訳（1日予算 ' + S.formatYen(dailyBudgetPerDay) + '）</span>' +
      '<span>日曜に週次過不足を特別費タンクへ反映</span>' +
      '</div>';

    rowsData.forEach(function (r) {
      var pct = Math.min(100, Math.round((r.spent / maxScale) * 100));
      var isOver = r.spent > dailyBudgetPerDay;
      var diffCls = r.diff >= 0 ? "plus" : "minus";
      html +=
        '<div class="week-day-row">' +
        '<span class="week-day-label' + (r.dateStr === todayStr ? " is-today" : "") + '">' + S.escapeHtml(r.label) + '</span>' +
        '<div class="week-day-bar-wrap"><div class="week-day-bar-fill' + (isOver ? " is-over" : "") + '" style="width:' + pct + '%;"></div></div>' +
        '<div class="week-day-right"><span>' + S.formatYen(r.spent) + '</span><span class="week-day-diff ' + diffCls + '">' + S.formatSignedYen(r.diff) + '</span></div>' +
        '</div>';
    });

    box.innerHTML = html;
  }

  function renderEntryRows() {
    initDrafts();
    var wrap = document.getElementById("entryRowsContainer");
    if (!wrap) return;

    var pms = S.getPaymentMethods();
    var isPt = S.isPartner();

    wrap.innerHTML = entryDrafts.map(function (draft, index) {
      var scope = draft.scope === "shared" ? "shared" : "personal";
      if (isPt && draft.source === "advance") {
        draft.source = "daily";
        var dPool = (S.state.tagsBySource && S.state.tagsBySource.daily) || [];
        draft.selectedTags = dPool.length > 0 ? [dPool[0]] : [];
        draft.tagAmounts = {};
      }
      var source = draft.source || "daily";
      var pm = S.normalizePaymentMethod(draft.paymentMethod);
      var availableTags = (S.state.tagsBySource && S.state.tagsBySource[source]) || [];
      var selectedTags = Array.isArray(draft.selectedTags) ? draft.selectedTags : [];
      if (!draft.tagAmounts) draft.tagAmounts = {};
      if (!draft.burdenAmounts) draft.burdenAmounts = {};

      var paymentChipsHtml = pms.map(function (methodName) {
        var isSel = pm === methodName;
        return (
          '<button type="button" class="payment-chip-btn ' + (isSel ? "selected" : "") +
          '" data-row-idx="' + index + '" data-payment="' + S.escapeHtml(methodName) + '">' +
          S.escapeHtml(methodName) + '</button>'
        );
      }).join("");

      var tagChipsHtml = availableTags.map(function (tagName) {
        var isSel = selectedTags.indexOf(tagName) !== -1;
        return (
          '<button type="button" class="tag-chip-btn ' + (isSel ? "selected-" + source : "") +
          '" data-row-idx="' + index + '" data-tag="' + S.escapeHtml(tagName) + '">' +
          S.escapeHtml(tagName) + '</button>'
        );
      }).join("");

      var sourceButtonsHtml =
        '<div class="source-toggle' + (isPt ? ' cols-2' : '') + '">' +
        '<button type="button" class="source-btn ' + (source === "daily" ? "active-daily" : "") + '" data-row-idx="' + index + '" data-source="daily">日常予算</button>' +
        '<button type="button" class="source-btn ' + (source === "special" ? "active-special" : "") + '" data-row-idx="' + index + '" data-source="special">特別費タンク</button>' +
        (isPt ? '' : '<button type="button" class="source-btn ' + (source === "advance" ? "active-advance" : "") + '" data-row-idx="' + index + '" data-source="advance">立替経費</button>') +
        '</div>';

      var burdenBoxHtml = buildBurdenBoxHtml(
        scope,
        draft.payer || S.currentUser || "me",
        draft.burdenType || "split",
        draft.amount,
        draft.burdenAmounts,
        "draft",
        index
      );
      var splitBoxHtml = buildTagSplitBoxHtml(selectedTags, draft.amount, draft.tagAmounts, "draft", index);

      return (
        '<div class="entry-row" data-row-idx="' + index + '">' +
        '<div class="entry-row-top">' +
        '<span class="row-badge">支払い ' + (index + 1) + '</span>' +
        (entryDrafts.length > 1
          ? '<button type="button" class="remove-row-btn" data-row-idx="' + index + '">削除</button>'
          : '') +
        '</div>' +
        '<div class="scope-toggle">' +
        '<button type="button" class="scope-btn ' + (scope === "personal" ? "active-personal" : "") + '" data-row-idx="' + index + '" data-scope="personal">個人（非公開）</button>' +
        '<button type="button" class="scope-btn ' + (scope === "shared" ? "active-shared" : "") + '" data-row-idx="' + index + '" data-scope="shared">家計（二人で共有）</button>' +
        '</div>' +
        sourceButtonsHtml +
        '<div class="big-input-group">' +
        '<label class="big-label">支払い方法</label>' +
        '<div class="payment-toggle">' + paymentChipsHtml + '</div>' +
        '</div>' +
        '<div class="big-input-group">' +
        '<label class="big-label">金額（円）</label>' +
        '<input type="number" inputmode="numeric" class="amount-input draft-amount" data-row-idx="' + index + '" placeholder="0" value="' + S.escapeHtml(draft.amount) + '" />' +
        '</div>' +
        burdenBoxHtml +
        '<div class="big-input-group" style="margin-top:10px;">' +
        '<label class="big-label">メモ</label>' +
        '<input type="text" class="memo-input draft-memo" data-row-idx="' + index + '" placeholder="例：ランチ、コーヒー、電車" value="' + S.escapeHtml(draft.memo) + '" />' +
        '</div>' +
        '<div>' +
        '<label class="big-label">タグ（複数選択で内訳入力可）</label>' +
        '<div class="tag-selector-wrap">' + tagChipsHtml + '</div>' +
        splitBoxHtml +
        '</div>' +
        '</div>'
      );
    }).join("");

    wrap.querySelectorAll(".remove-row-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-row-idx"));
        if (entryDrafts.length > 1) {
          entryDrafts.splice(idx, 1);
          renderEntryRows();
        }
      });
    });

    wrap.querySelectorAll(".scope-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-row-idx"));
        if (!entryDrafts[idx]) return;
        entryDrafts[idx].scope = btn.getAttribute("data-scope");
        if (entryDrafts[idx].scope === "shared") {
          entryDrafts[idx].payer = entryDrafts[idx].payer || S.currentUser || "me";
          entryDrafts[idx].burdenType = entryDrafts[idx].burdenType || "split";
        }
        renderEntryRows();
      });
    });

    wrap.querySelectorAll(".source-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-row-idx"));
        var nextSource = btn.getAttribute("data-source");
        if (!entryDrafts[idx]) return;
        entryDrafts[idx].source = nextSource;
        var pool = (S.state.tagsBySource && S.state.tagsBySource[nextSource]) || [];
        entryDrafts[idx].selectedTags = pool.length > 0 ? [pool[0]] : [];
        entryDrafts[idx].tagAmounts = {};
        renderEntryRows();
      });
    });

    wrap.querySelectorAll(".payment-chip-btn[data-payment]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-row-idx"));
        var pm = btn.getAttribute("data-payment");
        if (!entryDrafts[idx]) return;
        entryDrafts[idx].paymentMethod = S.normalizePaymentMethod(pm);
        renderEntryRows();
      });
    });

    wrap.querySelectorAll(".draft-amount").forEach(function (inp) {
      inp.addEventListener("input", function () {
        var idx = Number(inp.getAttribute("data-row-idx"));
        if (entryDrafts[idx]) {
          entryDrafts[idx].amount = inp.value;
          refreshDraftSplitBox(idx);
        }
      });
    });

    wrap.querySelectorAll(".draft-memo").forEach(function (inp) {
      inp.addEventListener("input", function () {
        var idx = Number(inp.getAttribute("data-row-idx"));
        if (entryDrafts[idx]) entryDrafts[idx].memo = inp.value;
      });
    });

    wrap.querySelectorAll(".tag-chip-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-row-idx"));
        var tagName = btn.getAttribute("data-tag");
        if (!entryDrafts[idx]) return;
        var arr = entryDrafts[idx].selectedTags || [];
        if (!entryDrafts[idx].tagAmounts) entryDrafts[idx].tagAmounts = {};
        var pos = arr.indexOf(tagName);
        if (pos === -1) {
          arr.push(tagName);
        } else {
          arr.splice(pos, 1);
          delete entryDrafts[idx].tagAmounts[tagName];
        }
        entryDrafts[idx].selectedTags = arr;
        renderEntryRows();
      });
    });

    wrap.querySelectorAll(".entry-row").forEach(function (rowEl) {
      var idx = Number(rowEl.getAttribute("data-row-idx"));
      bindSplitInputsForDraft(rowEl, idx);
      bindBurdenEventsForDraft(rowEl, idx);
    });
  }

  function getSourceLabel(source) {
    if (source === "special") return "特別費タンク";
    if (source === "advance") return "立替経費";
    return "日常予算";
  }

  function refreshEditSplitBox() {
    if (!editDraft) return;
    var editBox = document.querySelector("#historyList .edit-box");
    if (!editBox) return;

    var tagBox = editBox.querySelector(".tag-only-box");
    if (tagBox) {
      updateTagSplitDomInPlace(tagBox, editDraft.tags, editDraft.amount, editDraft.tagAmounts, "edit");
    }

    var bBox = editBox.querySelector(".burden-box");
    if (bBox && editDraft.scope === "shared") {
      updateBurdenSplitDomInPlace(bBox, editDraft.amount, editDraft.burdenType, editDraft.burdenAmounts, "edit");
    }
  }

  function bindSplitInputsForEdit(editBoxEl) {
    editBoxEl.querySelectorAll(".edit-tag-amt").forEach(function (inp) {
      inp.addEventListener("input", function () {
        if (!editDraft) return;
        var tName = inp.getAttribute("data-tag");
        if (!editDraft.tagAmounts) editDraft.tagAmounts = {};
        if (inp.value === "") delete editDraft.tagAmounts[tName];
        else editDraft.tagAmounts[tName] = inp.value;
        refreshEditSplitBox();
      });
    });
  }

  function bindBurdenEventsForEdit(editBoxEl, syncFn) {
    editBoxEl.querySelectorAll(".edit-payer-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!editDraft) return;
        if (syncFn) syncFn();
        editDraft.payer = btn.getAttribute("data-payer");
        renderHistory();
      });
    });
    editBoxEl.querySelectorAll(".edit-btype-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!editDraft) return;
        if (syncFn) syncFn();
        editDraft.burdenType = btn.getAttribute("data-btype");
        editDraft.burdenAmounts = {};
        renderHistory();
      });
    });
    editBoxEl.querySelectorAll(".edit-burden-amt").forEach(function (inp) {
      inp.addEventListener("input", function () {
        if (!editDraft) return;
        var u = inp.getAttribute("data-buser");
        if (!editDraft.burdenAmounts) editDraft.burdenAmounts = {};
        if (inp.value === "") delete editDraft.burdenAmounts[u];
        else editDraft.burdenAmounts[u] = inp.value;
        refreshEditSplitBox();
      });
    });
  }

  function renderHistory() {
    var listEl = document.getElementById("historyList");
    var countEl = document.getElementById("historyCount");
    var moreWrap = document.getElementById("historyLoadMoreWrap");
    if (!listEl || !countEl || !moreWrap) return;

    var sorted = S.expenses.slice().sort(function (a, b) {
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

    var pms = S.getPaymentMethods();
    var isPt = S.isPartner();
    var visible = sorted.slice(0, historyDisplayLimit);

    listEl.innerHTML = visible.map(function (item) {
      var isEditing = String(editingExpenseId) === String(item.id);
      if (isEditing && editDraft) {
        var dScope = editDraft.scope === "shared" ? "shared" : "personal";
        var dSource = editDraft.source || "daily";
        var dPm = S.normalizePaymentMethod(editDraft.paymentMethod);
        var dTags = Array.isArray(editDraft.tags) ? editDraft.tags : [];
        var pool = (S.state.tagsBySource && S.state.tagsBySource[dSource]) || [];

        var editPmChips = pms.map(function (mName) {
          return (
            '<button type="button" class="payment-chip-btn ' + (dPm === mName ? "selected" : "") +
            '" data-edit-pm="' + S.escapeHtml(mName) + '">' + S.escapeHtml(mName) + '</button>'
          );
        }).join("");

        var editTagChips = pool.map(function (tName) {
          var isSel = dTags.indexOf(tName) !== -1;
          return (
            '<button type="button" class="tag-chip-btn ' + (isSel ? "selected-" + dSource : "") +
            '" data-edit-tag="' + S.escapeHtml(tName) + '">' + S.escapeHtml(tName) + '</button>'
          );
        }).join("");

        var showAdvInEdit = !isPt || dSource === "advance";
        var editSourceHtml =
          '<div class="source-toggle' + (showAdvInEdit ? '' : ' cols-2') + '" style="margin-bottom:8px;">' +
          '<button type="button" class="source-btn ' + (dSource === "daily" ? "active-daily" : "") + '" data-edit-source="daily">日常予算</button>' +
          '<button type="button" class="source-btn ' + (dSource === "special" ? "active-special" : "") + '" data-edit-source="special">特別費タンク</button>' +
          (showAdvInEdit ? '<button type="button" class="source-btn ' + (dSource === "advance" ? "active-advance" : "") + '" data-edit-source="advance">立替経費</button>' : '') +
          '</div>';

        var editBurdenHtml = buildBurdenBoxHtml(
          dScope,
          editDraft.payer || S.currentUser || "me",
          editDraft.burdenType || "split",
          editDraft.amount,
          editDraft.burdenAmounts,
          "edit"
        );
        var editSplitHtml = buildTagSplitBoxHtml(dTags, editDraft.amount, editDraft.tagAmounts, "edit");

        return (
          '<div class="history-item"><div class="edit-box">' +
          '<span class="edit-sub-label" style="margin-top:0;">公開範囲</span>' +
          '<div class="scope-toggle" style="margin-bottom:8px;">' +
          '<button type="button" class="scope-btn ' + (dScope === "personal" ? "active-personal" : "") + '" data-edit-scope="personal">個人（非公開）</button>' +
          '<button type="button" class="scope-btn ' + (dScope === "shared" ? "active-shared" : "") + '" data-edit-scope="shared">家計（二人で共有）</button>' +
          '</div>' +
          '<span class="edit-sub-label">区分</span>' +
          editSourceHtml +
          '<span class="edit-sub-label">支払い方法</span>' +
          '<div class="payment-toggle" style="margin-bottom:8px;">' + editPmChips + '</div>' +
          '<div class="edit-row-grid">' +
          '<div><span class="edit-sub-label">日付</span><input type="date" class="edit-input" id="editDateInput" value="' + S.escapeHtml(editDraft.date || "") + '" /></div>' +
          '<div><span class="edit-sub-label">金額（円）</span><input type="number" inputmode="numeric" class="edit-input" id="editAmountInput" value="' + S.escapeHtml(String(editDraft.amount || "")) + '" /></div>' +
          '</div>' +
          editBurdenHtml +
          '<span class="edit-sub-label">メモ</span>' +
          '<input type="text" class="edit-input" id="editMemoInput" placeholder="メモ" value="' + S.escapeHtml(editDraft.memo || "") + '" />' +
          '<span class="edit-sub-label">タグ（複数選択で内訳入力可）</span>' +
          '<div class="tag-selector-wrap">' + editTagChips + '</div>' +
          editSplitHtml +
          '<div class="edit-actions">' +
          '<button type="button" class="edit-cancel-btn" id="cancelEditBtn">キャンセル</button>' +
          '<button type="button" class="edit-save-btn" data-id="' + S.escapeHtml(item.id) + '">保存</button>' +
          '</div></div></div>'
        );
      }

      var source = item.source || "daily";
      var tagClass = source === "special" ? "tag-special" : (source === "advance" ? "tag-advance" : "tag-daily");
      var pm = item.paymentMethod || "三井住友";
      var itemTags = Array.isArray(item.tags) ? item.tags : [];
      var resolved = S.resolveTagAllocations(item.amount, itemTags, item.tagAmounts);
      var tagsHtml = itemTags.map(function (t) {
        var subAmt = (itemTags.length >= 2 && resolved.allocations[t] !== undefined)
          ? (" " + S.formatYen(resolved.allocations[t]))
          : "";
        return '<span class="tag-badge-chip">' + S.escapeHtml(t + subAmt) + '</span>';
      }).join("");

      var sharedBadge = "";
      var shareNote = "";
      if (item.scope === "shared") {
        sharedBadge = '<span class="shared-badge-chip">家計</span>';
        var bRes = S.resolveBurdenAllocations(item.amount, "shared", item.burdenType, item.burdenAmounts, item.owner).allocations;
        shareNote =
          '<div style="font-size:11px;font-weight:700;color:#9A3412;margin-top:2px;">支払：' +
          S.escapeHtml(S.getUserLabel(item.payer || item.owner)) +
          ' ／ 負担：' + S.escapeHtml(S.getUserLabel("me")) + ' ' + S.formatYen(bRes.me) +
          '・' + S.escapeHtml(S.getUserLabel("partner")) + ' ' + S.formatYen(bRes.partner) + '</div>';
      }

      return (
        '<div class="history-item">' +
        '<div class="history-main">' +
        '<div class="history-top">' +
        sharedBadge +
        '<span class="tag-pill ' + tagClass + '">' + getSourceLabel(source) + '</span>' +
        '<span class="payment-badge-chip">' + S.escapeHtml(pm) + '</span>' +
        tagsHtml +
        '<span class="history-date">' + S.escapeHtml(item.date || "") + '</span>' +
        '</div>' +
        '<div class="history-memo">' + S.escapeHtml(item.memo || "(メモなし)") + '</div>' +
        shareNote +
        '</div>' +
        '<div class="history-right">' +
        '<span class="history-amount">' + S.formatYen(item.amount) + '</span>' +
        '<button type="button" class="edit-btn" data-id="' + S.escapeHtml(item.id) + '">編集</button>' +
        '<button type="button" class="del-btn" data-id="' + S.escapeHtml(item.id) + '">削除</button>' +
        '</div>' +
        '</div>'
      );
    }).join("");

    if (sorted.length > historyDisplayLimit) {
      moreWrap.innerHTML =
        '<button type="button" class="reset-btn" id="loadMoreHistoryBtn">もっと見る（残り ' +
        (sorted.length - historyDisplayLimit) + '件）</button>';
      document.getElementById("loadMoreHistoryBtn").addEventListener("click", function () {
        historyDisplayLimit += 15;
        renderHistory();
      });
    } else {
      moreWrap.innerHTML = "";
    }

    listEl.querySelectorAll(".edit-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-id");
        var target = S.expenses.find(function (e) { return String(e.id) === String(id); });
        if (!target) return;
        editingExpenseId = target.id;
        var clonedTagAmounts = {};
        if (target.tagAmounts && typeof target.tagAmounts === "object") {
          Object.keys(target.tagAmounts).forEach(function (k) {
            if (target.tagAmounts[k] !== "" && target.tagAmounts[k] !== null && target.tagAmounts[k] !== undefined) {
              clonedTagAmounts[k] = String(target.tagAmounts[k]);
            }
          });
        }
        var clonedBurden = {};
        if (target.burdenAmounts && typeof target.burdenAmounts === "object") {
          if (target.burdenAmounts.me !== undefined) clonedBurden.me = String(target.burdenAmounts.me);
          if (target.burdenAmounts.partner !== undefined) clonedBurden.partner = String(target.burdenAmounts.partner);
        }
        editDraft = {
          id: target.id,
          date: target.date || S.getTodayLocal().dateStr,
          amount: Number(target.amount) || 0,
          memo: target.memo || "",
          source: target.source || "daily",
          paymentMethod: S.normalizePaymentMethod(target.paymentMethod),
          tags: Array.isArray(target.tags) ? target.tags.slice() : [],
          tagAmounts: clonedTagAmounts,
          owner: target.owner || S.currentUser || "me",
          scope: target.scope === "shared" ? "shared" : "personal",
          payer: target.payer || target.owner || S.currentUser || "me",
          burdenType: target.burdenType || "split",
          burdenAmounts: clonedBurden
        };
        renderHistory();
      });
    });

    listEl.querySelectorAll(".del-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-id");
        if (!window.confirm("この記録を削除しますか？")) return;
        S.expenses = S.expenses.filter(function (e) { return String(e.id) !== String(id); });
        if (String(editingExpenseId) === String(id)) {
          editingExpenseId = null;
          editDraft = null;
        }
        S.saveLocalOnly();
        S.enqueueGasAction({ action: "deleteExpense", id: id });
        App.renderAll();
      });
    });

    function syncEditInputsToDraft() {
      if (!editDraft) return;
      var dEl = document.getElementById("editDateInput");
      var aEl = document.getElementById("editAmountInput");
      var mEl = document.getElementById("editMemoInput");
      if (dEl && dEl.value) editDraft.date = dEl.value;
      if (aEl) editDraft.amount = Number(aEl.value) || 0;
      if (mEl) editDraft.memo = mEl.value;
    }

    var editAmtInp = document.getElementById("editAmountInput");
    if (editAmtInp) {
      editAmtInp.addEventListener("input", function () {
        if (!editDraft) return;
        editDraft.amount = Number(editAmtInp.value) || 0;
        refreshEditSplitBox();
      });
    }

    var activeEditBox = listEl.querySelector(".edit-box");
    if (activeEditBox) {
      bindSplitInputsForEdit(activeEditBox);
      bindBurdenEventsForEdit(activeEditBox, syncEditInputsToDraft);
    }

    listEl.querySelectorAll("[data-edit-scope]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!editDraft) return;
        syncEditInputsToDraft();
        editDraft.scope = btn.getAttribute("data-edit-scope");
        renderHistory();
      });
    });

    listEl.querySelectorAll("[data-edit-source]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!editDraft) return;
        syncEditInputsToDraft();
        var nextSrc = btn.getAttribute("data-edit-source");
        editDraft.source = nextSrc;
        var pool = (S.state.tagsBySource && S.state.tagsBySource[nextSrc]) || [];
        editDraft.tags = pool.length > 0 ? [pool[0]] : [];
        editDraft.tagAmounts = {};
        renderHistory();
      });
    });

    listEl.querySelectorAll("[data-edit-pm]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!editDraft) return;
        syncEditInputsToDraft();
        editDraft.paymentMethod = S.normalizePaymentMethod(btn.getAttribute("data-edit-pm"));
        renderHistory();
      });
    });

    listEl.querySelectorAll("[data-edit-tag]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!editDraft) return;
        syncEditInputsToDraft();
        var tName = btn.getAttribute("data-edit-tag");
        var arr = editDraft.tags || [];
        if (!editDraft.tagAmounts) editDraft.tagAmounts = {};
        var pos = arr.indexOf(tName);
        if (pos === -1) arr.push(tName);
        else {
          arr.splice(pos, 1);
          delete editDraft.tagAmounts[tName];
        }
        editDraft.tags = arr;
        renderHistory();
      });
    });

    var cancelBtn = document.getElementById("cancelEditBtn");
    if (cancelBtn) {
      cancelBtn.addEventListener("click", function () {
        editingExpenseId = null;
        editDraft = null;
        renderHistory();
      });
    }

    listEl.querySelectorAll(".edit-save-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-id");
        var target = S.expenses.find(function (e) { return String(e.id) === String(id); });
        if (!target || !editDraft) return;
        syncEditInputsToDraft();

        var nextAmt = Math.round(Number(editDraft.amount) || 0);
        if (nextAmt <= 0) {
          window.alert("金額は1円以上で入力してください。");
          return;
        }

        var bRes = S.resolveBurdenAllocations(nextAmt, editDraft.scope, editDraft.burdenType, editDraft.burdenAmounts, editDraft.owner);
        if (!bRes.valid) {
          window.alert("割り勘の負担合計が支払額（" + S.formatYen(nextAmt) + "）と一致していません。");
          return;
        }

        var nextTags = Array.isArray(editDraft.tags) ? editDraft.tags.slice() : [];
        var splitRes = S.resolveTagAllocations(nextAmt, nextTags, editDraft.tagAmounts);
        if (!splitRes.valid) {
          window.alert("タグ内訳の合計が支払額（" + S.formatYen(nextAmt) + "）と一致していません。");
          return;
        }

        target.date = editDraft.date || target.date;
        target.amount = nextAmt;
        target.memo = String(editDraft.memo || "").trim();
        target.source = editDraft.source || "daily";
        target.paymentMethod = S.normalizePaymentMethod(editDraft.paymentMethod);
        target.tags = nextTags;
        target.tagAmounts = nextTags.length >= 2 ? splitRes.allocations : {};
        target.scope = editDraft.scope === "shared" ? "shared" : "personal";
        target.payer = target.scope === "shared" ? (editDraft.payer || target.owner || "me") : (target.owner || "me");
        target.burdenType = target.scope === "shared" ? (editDraft.burdenType || "split") : (target.owner || "me");
        target.burdenAmounts = bRes.allocations;

        editingExpenseId = null;
        editDraft = null;
        S.saveLocalOnly();
        S.enqueueGasAction({ action: "updateExpense", expense: target });
        App.renderAll();
      });
    });
  }

  function showCheerPopup(mode, badgeText, mainMsg, subMsg) {
    var backdrop = document.getElementById("popupBackdrop");
    var wrap = document.getElementById("charaWrap");
    var img = document.getElementById("charaImg");
    if (!backdrop || !wrap || !img) return;

    img.src = C.CHARA_ART[mode] || C.CHARA_ART.daily_ok;
    wrap.className = "chara-wrap " + (
      mode === "special" ? "anim-celebrate" :
      mode === "daily_over" ? "anim-support" :
      mode === "advance" ? "anim-cheer" : "anim-bounce"
    );
    document.getElementById("popupBadge").textContent = badgeText;
    document.getElementById("popupMsg").textContent = mainMsg;
    document.getElementById("popupSub").textContent = subMsg;

    backdrop.classList.add("show");
    if (popupTimer) clearTimeout(popupTimer);
    popupTimer = setTimeout(function () {
      backdrop.classList.remove("show");
    }, 3600);
  }

  function handleSubmitExpenses() {
    initDrafts();
    var today = S.getTodayLocal();
    var uid = S.currentUser || "me";
    var validEntries = [];
    var validationError = "";

    entryDrafts.forEach(function (d, idx) {
      if (validationError) return;
      var amt = Math.round(Number(d.amount) || 0);
      if (amt > 0) {
        var scope = d.scope === "shared" ? "shared" : "personal";
        var bRes = S.resolveBurdenAllocations(amt, scope, d.burdenType || "split", d.burdenAmounts, uid);
        if (!bRes.valid) {
          validationError = "支払い" + (idx + 1) + "：割り勘の負担合計が支払額（" + S.formatYen(amt) + "）と一致していません。";
          return;
        }
        var tags = Array.isArray(d.selectedTags) ? d.selectedTags.slice() : [];
        var splitRes = S.resolveTagAllocations(amt, tags, d.tagAmounts);
        if (!splitRes.valid) {
          validationError = "支払い" + (idx + 1) + "：タグ内訳の合計が支払額（" + S.formatYen(amt) + "）と一致していません。";
          return;
        }
        validEntries.push({
          id: "exp_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8),
          date: today.dateStr,
          amount: amt,
          memo: String(d.memo || "").trim(),
          source: (S.isPartner() && d.source === "advance") ? "daily" : (d.source || "daily"),
          paymentMethod: S.normalizePaymentMethod(d.paymentMethod),
          tags: tags,
          tagAmounts: tags.length >= 2 ? splitRes.allocations : {},
          owner: uid,
          scope: scope,
          payer: scope === "shared" ? (d.payer || uid) : uid,
          burdenType: scope === "shared" ? (d.burdenType || "split") : uid,
          burdenAmounts: bRes.allocations,
          createdAt: Date.now()
        });
      }
    });

    if (validationError) {
      window.alert(validationError);
      return;
    }
    if (validEntries.length === 0) {
      window.alert("金額を1円以上入力してください。");
      return;
    }

    validEntries.forEach(function (ent) { S.expenses.push(ent); });
    entryDrafts = [S.createEmptyDraft()];
    S.saveLocalOnly();
    S.enqueueGasAction({ action: "addExpenses", expenses: validEntries });
    App.renderAll();

    var hasSpecial = validEntries.some(function (x) { return x.source === "special"; });
    var hasDaily = validEntries.some(function (x) { return x.source === "daily"; });
    var todayDailySpent = S.getDailySpentOnDate(today.dateStr);
    var dailyRemain = (Number(S.state.dailyBudget) || 0) - todayDailySpent;
    var tankRemain = S.getSpecialTankBalance(today.ym);

    if (hasDaily && dailyRemain < 0) {
      showCheerPopup("daily_over", "記録おつかれさま！", "今日はちょっとオーバーだけど、ちゃんと記録できてえらい！", "今日の日常残り：" + S.formatYen(dailyRemain));
    } else if (hasSpecial && !hasDaily) {
      showCheerPopup("special", "特別費を記録したよ！", "楽しいことに使えたかな？タンク残高もバッチリ管理中！", "今月の特別費タンク残り：" + S.formatYen(tankRemain));
    } else if (!hasDaily && !hasSpecial) {
      showCheerPopup("advance", "立替経費を記録！", "立替分もしっかりメモ完了！回収忘れ防止だね！", "日常予算にはカウントされていません");
    } else {
      showCheerPopup("daily_ok", "ナイス記録！", "予算内でバッチリ！この調子でいこう！", "今日の日常予算の残り：" + S.formatYen(dailyRemain));
    }
  }

  function bindDashboardEvents() {
    var periodTabs = document.getElementById("periodTabs");
    if (periodTabs) {
      periodTabs.addEventListener("click", function (ev) {
        var btn = ev.target.closest(".period-btn");
        if (!btn) return;
        currentPeriod = btn.getAttribute("data-period") || "today";
        periodOffset = 0;
        document.querySelectorAll("#periodTabs .period-btn").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        renderPeriodReport();
      });
    }

    var prevBtn = document.getElementById("prevPeriodBtn");
    if (prevBtn) prevBtn.addEventListener("click", function () { periodOffset -= 1; renderPeriodReport(); });
    var nextBtn = document.getElementById("nextPeriodBtn");
    if (nextBtn) nextBtn.addEventListener("click", function () { if (periodOffset < 0) { periodOffset += 1; renderPeriodReport(); } });

    var addRowBtn = document.getElementById("addRowBtn");
    if (addRowBtn) {
      addRowBtn.addEventListener("click", function () {
        entryDrafts.push(S.createEmptyDraft());
        renderEntryRows();
      });
    }

    var submitBtn = document.getElementById("submitExpensesBtn");
    if (submitBtn) submitBtn.addEventListener("click", handleSubmitExpenses);

    var popupBackdrop = document.getElementById("popupBackdrop");
    if (popupBackdrop) popupBackdrop.addEventListener("click", function () { popupBackdrop.classList.remove("show"); });
  }

  App.DashboardUI = {
    resetDrafts: resetDrafts,
    renderBudgetGraphics: renderBudgetGraphics,
    renderStockCards: renderStockCards,
    renderPeriodReport: renderPeriodReport,
    renderEntryRows: renderEntryRows,
    renderHistory: renderHistory,
    bindEvents: bindDashboardEvents
  };
})();
