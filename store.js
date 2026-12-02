window.PopBudget = window.PopBudget || {};

(function (App) {
  "use strict";

  App.cloneDefaultState = function () {
    return JSON.parse(JSON.stringify(App.DEFAULT_STATE));
  };

  App.normalizePaymentMethod = function (pm) {
    if (App.PAYMENT_METHODS.indexOf(pm) !== -1) return pm;
    return "三井住友";
  };

  App.normalizeFixedItems = function (rawItems) {
    if (Array.isArray(rawItems) && rawItems.length > 0) {
      return rawItems.map(function (it, idx) {
        return {
          id: it.id || ("fixed_" + idx + "_" + Date.now()),
          name: String(it.name || "固定費").trim(),
          amount: Number(it.amount) || 0
        };
      });
    }
    return JSON.parse(JSON.stringify(App.DEFAULT_FIXED_ITEMS));
  };

  App.normalizeTagsBySource = function (rawTags) {
    var base = JSON.parse(JSON.stringify(App.DEFAULT_TAGS_BY_SOURCE));
    if (!rawTags || typeof rawTags !== "object") return base;
    ["daily", "special", "advance"].forEach(function (src) {
      if (Array.isArray(rawTags[src]) && rawTags[src].length > 0) {
        base[src] = rawTags[src].map(function (t) { return String(t).trim(); }).filter(Boolean);
      }
    });
    return base;
  };

  App.computeTagBreakdown = function (totalAmount, tags, customMap) {
    var total = Math.max(0, Math.round(Number(totalAmount) || 0));
    var list = Array.isArray(tags) && tags.length > 0 ? tags.slice() : ["未分類"];
    var map = (customMap && typeof customMap === "object") ? customMap : {};

    if (list.length === 1) {
      var singleRes = {};
      singleRes[list[0]] = total;
      return {
        amounts: singleRes,
        manualSum: 0,
        remaining: 0,
        autoEach: total,
        autoCount: 0,
        isOver: false
      };
    }

    var manualSum = 0;
    var autoTags = [];
    var amounts = {};

    list.forEach(function (tag) {
      var raw = map[tag];
      if (raw !== undefined && raw !== null && String(raw).trim() !== "" && !isNaN(Number(raw))) {
        var val = Math.max(0, Math.round(Number(raw)));
        amounts[tag] = val;
        manualSum += val;
      } else {
        autoTags.push(tag);
      }
    });

    var remaining = total - manualSum;
    var isOver = remaining < 0;
    var autoCount = autoTags.length;
    var autoEach = 0;

    if (autoCount > 0) {
      if (remaining > 0) {
        var baseEach = Math.floor(remaining / autoCount);
        var mod = remaining % autoCount;
        autoEach = Math.round(remaining / autoCount);
        autoTags.forEach(function (tag, idx) {
          amounts[tag] = baseEach + (idx < mod ? 1 : 0);
        });
      } else {
        autoEach = 0;
        autoTags.forEach(function (tag) {
          amounts[tag] = 0;
        });
      }
    }

    return {
      amounts: amounts,
      manualSum: manualSum,
      remaining: remaining,
      autoEach: autoEach,
      autoCount: autoCount,
      isOver: isOver
    };
  };

  App.sanitizeCustomTagAmounts = function (tags, customMap) {
    var res = {};
    if (!Array.isArray(tags) || tags.length <= 1 || !customMap || typeof customMap !== "object") {
      return res;
    }
    tags.forEach(function (tag) {
      var raw = customMap[tag];
      if (raw !== undefined && raw !== null && String(raw).trim() !== "" && !isNaN(Number(raw))) {
        res[tag] = Math.max(0, Math.round(Number(raw)));
      }
    });
    return res;
  };

  App.normalizeExpenseItem = function (e) {
    var tags = Array.isArray(e.tags) ? e.tags.map(String) : [];
    return {
      id: e.id || ("exp_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7)),
      date: String(e.date || ""),
      amount: Number(e.amount) || 0,
      memo: String(e.memo || ""),
      source: e.source || "daily",
      paymentMethod: App.normalizePaymentMethod(e.paymentMethod),
      tags: tags,
      tagAmounts: App.sanitizeCustomTagAmounts(tags, e.tagAmounts),
      createdAt: Number(e.createdAt) || Date.now()
    };
  };

  App.store = {
    state: App.cloneDefaultState(),
    expenses: [],
    wishlist: [],
    syncQueue: [],
    isSyncing: false,
    currentPeriod: "today",
    periodOffset: 0,
    archiveGranularity: "month",
    historyDisplayLimit: 15,
    editingExpenseId: null,
    editDraft: null,
    popupTimer: null,
    entryDrafts: []
  };

  App.createEmptyDraft = function () {
    var defaultTags = (App.store.state.tagsBySource && App.store.state.tagsBySource.daily) || App.DEFAULT_TAGS_BY_SOURCE.daily;
    return {
      id: "draft_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      source: "daily",
      paymentMethod: "三井住友",
      amount: "",
      memo: "",
      selectedTags: defaultTags.length > 0 ? [defaultTags[0]] : [],
      customTagAmounts: {}
    };
  };

  App.store.entryDrafts = [App.createEmptyDraft()];

  App.updateSyncBadge = function (status, label) {
    var el = document.getElementById("syncStatusPill");
    if (!el) return;
    el.className = "sync-pill" + (status ? " " + status : "");
    el.textContent = label;
  };

  App.saveLocalOnly = function () {
    try {
      localStorage.setItem(App.STORAGE_KEYS.STATE, JSON.stringify(App.store.state));
      localStorage.setItem(App.STORAGE_KEYS.EXPENSES, JSON.stringify(App.store.expenses));
      localStorage.setItem(App.STORAGE_KEYS.WISHLIST, JSON.stringify(App.store.wishlist));
      localStorage.setItem(App.STORAGE_KEYS.QUEUE, JSON.stringify(App.store.syncQueue));
    } catch (err) {
      console.error("LocalStorage save failed:", err);
    }
  };

  App.enqueueGasAction = function (payloadObj) {
    App.store.syncQueue.push({
      qid: "q_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      payload: payloadObj
    });
    App.saveLocalOnly();
    App.flushGasQueue();
  };

  App.flushGasQueue = function () {
    if (App.store.isSyncing) return;
    if (!App.GAS_WEB_APP_URL || App.GAS_WEB_APP_URL.indexOf("http") !== 0) {
      App.updateSyncBadge("dirty", "GAS URL未設定");
      return;
    }
    if (App.store.syncQueue.length === 0) {
      App.updateSyncBadge("", "スプレッドシート同期済");
      return;
    }

    App.store.isSyncing = true;
    App.updateSyncBadge("syncing", "同期中（残り" + App.store.syncQueue.length + "件）...");
    var currentJob = App.store.syncQueue[0];

    fetch(App.GAS_WEB_APP_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(currentJob.payload)
    })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        if (data && data.ok === false) throw new Error(data.error || "GAS error");
        App.store.syncQueue.shift();
        App.saveLocalOnly();
        App.store.isSyncing = false;
        if (App.store.syncQueue.length > 0) {
          App.flushGasQueue();
        } else {
          App.updateSyncBadge("", "スプレッドシート同期済");
        }
      })
      .catch(function (err) {
        console.warn("GAS sync postponed:", err);
        App.store.isSyncing = false;
        App.updateSyncBadge("dirty", "未同期あり（再試行待機）");
      });
  };

  App.loadInitialData = function () {
    try {
      var rawState = localStorage.getItem(App.STORAGE_KEYS.STATE);
      if (rawState) {
        App.store.state = Object.assign(App.cloneDefaultState(), JSON.parse(rawState));
      }
      App.store.state.fixedItems = App.normalizeFixedItems(App.store.state.fixedItems);
      App.store.state.tagsBySource = App.normalizeTagsBySource(App.store.state.tagsBySource);
      App.store.state.borrow = Object.assign(
        { smbcRevo: 0, smbcInstallment: 0, smbcCardLoan: 0 },
        App.store.state.borrow || {}
      );
      if (!App.store.state.specialTankAdjustmentByYm || typeof App.store.state.specialTankAdjustmentByYm !== "object") {
        App.store.state.specialTankAdjustmentByYm = {};
      }
      if (!App.store.state.monthlyClosings || typeof App.store.state.monthlyClosings !== "object") {
        App.store.state.monthlyClosings = {};
      }

      var rawExp = localStorage.getItem(App.STORAGE_KEYS.EXPENSES);
      if (rawExp) {
        var expList = JSON.parse(rawExp);
        if (Array.isArray(expList)) {
          App.store.expenses = expList.map(App.normalizeExpenseItem);
        }
      }

      var rawWish = localStorage.getItem(App.STORAGE_KEYS.WISHLIST);
      if (rawWish) {
        var wList = JSON.parse(rawWish);
        if (Array.isArray(wList)) {
          App.store.wishlist = wList;
        }
      }

      var rawQueue = localStorage.getItem(App.STORAGE_KEYS.QUEUE);
      if (rawQueue) {
        var qList = JSON.parse(rawQueue);
        if (Array.isArray(qList)) {
          App.store.syncQueue = qList;
        }
      }
    } catch (err) {
      console.error("Local load error:", err);
    }

    if (App.store.entryDrafts.length > 0 && App.store.entryDrafts[0].selectedTags.length === 0) {
      var dt = App.store.state.tagsBySource.daily || [];
      if (dt.length > 0) App.store.entryDrafts[0].selectedTags = [dt[0]];
    }

    if (!App.GAS_WEB_APP_URL || App.GAS_WEB_APP_URL.indexOf("http") !== 0) {
      App.updateSyncBadge("dirty", "GAS URL未設定");
      return;
    }

    App.updateSyncBadge("syncing", "シートから読込中...");
    fetch(App.GAS_WEB_APP_URL + "?action=getAll&t=" + Date.now())
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || data.ok === false) return;

        if (App.store.syncQueue.length === 0) {
          if (data.state && typeof data.state === "object" && Object.keys(data.state).length > 0) {
            App.store.state = Object.assign(App.cloneDefaultState(), data.state);
            App.store.state.fixedItems = App.normalizeFixedItems(App.store.state.fixedItems);
            App.store.state.tagsBySource = App.normalizeTagsBySource(App.store.state.tagsBySource);
            if (!App.store.state.specialTankAdjustmentByYm) App.store.state.specialTankAdjustmentByYm = {};
            if (!App.store.state.monthlyClosings) App.store.state.monthlyClosings = {};
          }
          if (Array.isArray(data.expenses)) {
            App.store.expenses = data.expenses.map(App.normalizeExpenseItem);
          }
          if (Array.isArray(data.wishlist)) {
            App.store.wishlist = data.wishlist;
          }
          App.saveLocalOnly();
          if (typeof App.renderAll === "function") App.renderAll();
          App.updateSyncBadge("", "スプレッドシート同期済");
        } else {
          App.flushGasQueue();
        }
      })
      .catch(function (err) {
        console.warn("Initial fetch fallback to local:", err);
        if (App.store.syncQueue.length > 0) {
          App.flushGasQueue();
        } else {
          App.updateSyncBadge("dirty", "オフライン表示中");
        }
      });
  };

  App.pad2 = function (n) {
    return n < 10 ? "0" + n : String(n);
  };

  App.formatDateStr = function (d) {
    return d.getFullYear() + "-" + App.pad2(d.getMonth() + 1) + "-" + App.pad2(d.getDate());
  };

  App.parseDateStr = function (str) {
    var parts = String(str || "").split("-");
    if (parts.length !== 3) return new Date();
    return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  };

  App.getTodayLocal = function () {
    var now = new Date();
    var dows = ["日", "月", "火", "水", "木", "金", "土"];
    return {
      dateObj: now,
      dateStr: App.formatDateStr(now),
      ym: now.getFullYear() + "-" + App.pad2(now.getMonth() + 1),
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
      dowIndex: now.getDay(),
      dowLabel: dows[now.getDay()]
    };
  };

  App.getDaysInMonth = function (ym) {
    var parts = String(ym || "").split("-");
    if (parts.length !== 2) return 30;
    return new Date(Number(parts[0]), Number(parts[1]), 0).getDate();
  };

  App.getMonthlyDailyBudget = function (ym) {
    return (Number(App.store.state.dailyBudget) || 0) * App.getDaysInMonth(ym);
  };

  App.addDays = function (dateObj, diff) {
    var d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
    d.setDate(d.getDate() + diff);
    return d;
  };

  App.getMondayOfWeek = function (dateObj) {
    var day = dateObj.getDay();
    var diffToMon = (day === 0) ? -6 : (1 - day);
    return App.addDays(dateObj, diffToMon);
  };

  App.formatYen = function (num) {
    var n = Math.round(Number(num) || 0);
    if (n < 0) return "-¥" + Math.abs(n).toLocaleString("ja-JP");
    return "¥" + n.toLocaleString("ja-JP");
  };

  App.formatSignedYen = function (num) {
    var n = Math.round(Number(num) || 0);
    if (n > 0) return "+¥" + n.toLocaleString("ja-JP");
    if (n < 0) return "-¥" + Math.abs(n).toLocaleString("ja-JP");
    return "¥0";
  };

  App.escapeHtml = function (str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  };

  App.getSourceLabel = function (src) {
    if (src === "special") return "特別費タンク";
    if (src === "advance") return "立替経費";
    return "日常予算";
  };

  App.getFixedTotal = function () {
    return (App.store.state.fixedItems || []).reduce(function (sum, item) {
      return sum + (Number(item.amount) || 0);
    }, 0);
  };

  App.getDailySpentOnDate = function (dateStr) {
    return App.store.expenses
      .filter(function (e) { return (e.source || "daily") === "daily" && e.date === dateStr; })
      .reduce(function (sum, e) { return sum + (Number(e.amount) || 0); }, 0);
  };

  App.getDailySpentInRange = function (startStr, endStr) {
    return App.store.expenses
      .filter(function (e) {
        return (e.source || "daily") === "daily" && e.date >= startStr && e.date <= endStr;
      })
      .reduce(function (sum, e) { return sum + (Number(e.amount) || 0); }, 0);
  };

  App.getSpecialSpentInYm = function (ym) {
    return App.store.expenses
      .filter(function (e) {
        return e.source === "special" && String(e.date || "").indexOf(ym) === 0;
      })
      .reduce(function (sum, e) { return sum + (Number(e.amount) || 0); }, 0);
  };

  App.getAdvanceSpentInRange = function (startStr, endStr) {
    return App.store.expenses
      .filter(function (e) {
        return e.source === "advance" && e.date >= startStr && e.date <= endStr;
      })
      .reduce(function (sum, e) { return sum + (Number(e.amount) || 0); }, 0);
  };

  App.syncDailySnapshotIfNeeded = function () {
    var today = App.getTodayLocal();
    if (today.dowIndex === 0 && App.store.state.lastWeeklyEvaluatedSunday !== today.dateStr) {
      var mon = App.getMondayOfWeek(today.dateObj);
      var sun = App.addDays(mon, 6);
      var weekSpent = App.getDailySpentInRange(App.formatDateStr(mon), App.formatDateStr(sun));
      var weekBudget = (Number(App.store.state.dailyBudget) || 0) * 7;
      var weekDiff = weekBudget - weekSpent;

      if (!App.store.state.specialTankAdjustmentByYm || typeof App.store.state.specialTankAdjustmentByYm !== "object") {
        App.store.state.specialTankAdjustmentByYm = {};
      }
      var prevAdj = Number(App.store.state.specialTankAdjustmentByYm[today.ym]) || 0;
      App.store.state.specialTankAdjustmentByYm[today.ym] = prevAdj + weekDiff;
      App.store.state.lastWeeklyEvaluatedSunday = today.dateStr;

      App.saveLocalOnly();
      App.enqueueGasAction({
        action: "updateState",
        state: App.store.state,
        wishlist: App.store.wishlist
      });
    }
  };

  App.getAllActiveYearMonths = function () {
    var today = App.getTodayLocal();
    var set = {};
    set[today.ym] = true;
    App.store.expenses.forEach(function (e) {
      if (e.date && e.date.length >= 7) set[e.date.slice(0, 7)] = true;
    });
    Object.keys(App.store.state.specialTankAdjustmentByYm || {}).forEach(function (k) { set[k] = true; });
    Object.keys(App.store.state.monthlyClosings || {}).forEach(function (k) { set[k] = true; });
    return Object.keys(set).sort();
  };

  App.getSpecialTankBalance = function (upToYm) {
    var yms = App.getAllActiveYearMonths().filter(function (ym) { return ym <= upToYm; });
    if (yms.length === 0) yms = [upToYm];
    var monthly = Number(App.store.state.specialMonthly) || 0;
    var total = 0;
    yms.forEach(function (ym) {
      var spent = App.getSpecialSpentInYm(ym);
      var adj = Number((App.store.state.specialTankAdjustmentByYm && App.store.state.specialTankAdjustmentByYm[ym]) || 0);
      total += (monthly - spent + adj);
    });
    return total;
  };

  App.getCumulativeConfirmedSavings = function () {
    var closings = App.store.state.monthlyClosings || {};
    var sum = Number(App.store.state.ringBase) || 0;
    Object.keys(closings).forEach(function (ym) {
      sum += Number(closings[ym].savingsAmount) || 0;
    });
    return sum;
  };
})(window.PopBudget);
