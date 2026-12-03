(function () {
  var App = window.KakeiboApp;
  var C = App.Config;

  var DEFAULT_FIXED_ITEMS = [
    { id: "fixed_rent", name: "家賃", amount: 70000 },
    { id: "fixed_transit", name: "交通費", amount: 10000 },
    { id: "fixed_elec", name: "電気代", amount: 10000 },
    { id: "fixed_gas_water", name: "ガス・水道代", amount: 5000 },
    { id: "fixed_sub", name: "通信・サブスク", amount: 2760 },
    { id: "fixed_card1", name: "カード1", amount: 30000 },
    { id: "fixed_card2", name: "カード2", amount: 20000 },
    { id: "fixed_card3", name: "カード3", amount: 10000 }
  ];

  var DEFAULT_TAGS = {
    daily: ["食費", "カフェ", "日用品", "交通", "交際・娯楽", "その他"],
    special: ["衣服・美容", "家電・家具", "旅行・レジャー", "医療・健康", "特別イベント", "その他特別"],
    advance: ["仕事・備品", "立て替え", "その他立替"]
  };

  function cloneDefaultState() {
    return {
      income: 300000,
      dailyBudget: 1500,
      specialMonthly: 40000,
      ringBase: 180000,
      fixedItems: DEFAULT_FIXED_ITEMS.map(function (x) { return { id: x.id, name: x.name, amount: x.amount }; }),
      tagsBySource: {
        daily: DEFAULT_TAGS.daily.slice(),
        special: DEFAULT_TAGS.special.slice(),
        advance: DEFAULT_TAGS.advance.slice()
      },
      borrow: { MS: 0, MB: 0, PP: 0, MO: 0 },
      monthlyClosings: {},
      specialTankAdjustmentByYm: {},
      lastWeeklyEvaluatedSunday: ""
    };
  }

  function loadJsonStorage(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (e) {
      return fallback;
    }
  }

  var Store = {
    expenses: loadJsonStorage(C.STORAGE_KEYS.EXPENSES, []),
    state: Object.assign(cloneDefaultState(), loadJsonStorage(C.STORAGE_KEYS.STATE, {})),
    wishlist: loadJsonStorage(C.STORAGE_KEYS.WISHLIST, []),
    pendingQueue: loadJsonStorage(C.STORAGE_KEYS.PENDING_QUEUE, []),

    cloneDefaultState: cloneDefaultState,

    setSyncBadge: function (mode, text) {
      var el = document.getElementById("syncStatusPill");
      if (!el) return;
      el.className = "sync-pill" + (mode ? " " + mode : "");
      el.textContent = text;
    },

    escapeHtml: function (str) {
      return String(str == null ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    },

    formatYen: function (num) {
      var n = Math.round(Number(num) || 0);
      return (n < 0 ? "-¥" : "¥") + Math.abs(n).toLocaleString("ja-JP");
    },

    formatSignedYen: function (num) {
      var n = Math.round(Number(num) || 0);
      if (n > 0) return "+¥" + n.toLocaleString("ja-JP");
      if (n < 0) return "-¥" + Math.abs(n).toLocaleString("ja-JP");
      return "¥0";
    },

    normalizePaymentMethod: function (pm) {
      var val = String(pm || "").trim();
      return C.PAYMENT_METHODS.indexOf(val) !== -1 ? val : "三井住友";
    },

    normalizeFixedItems: function (arr) {
      if (!Array.isArray(arr) || arr.length === 0) {
        return cloneDefaultState().fixedItems;
      }
      return arr.map(function (it, idx) {
        return {
          id: String(it.id || "fixed_" + idx),
          name: String(it.name || "固定費" + (idx + 1)),
          amount: Number(it.amount) || 0
        };
      });
    },

    /**
     * ui-dashboard.js 用の複数タグ按分・バリデーション関数
     */
    resolveTagAllocations: function (totalAmount, tags, rawMap) {
      var total = Math.max(0, Math.round(Number(totalAmount) || 0));
      var list = Array.isArray(tags) ? tags : [];
      var map = (rawMap && typeof rawMap === "object") ? rawMap : {};
      var allocations = {};

      if (list.length === 0) {
        return {
          valid: true,
          reason: "",
          allocations: allocations,
          explicitSum: 0,
          unspecifiedCount: 0,
          remainingForAuto: total
        };
      }

      if (list.length === 1) {
        allocations[list[0]] = total;
        return {
          valid: true,
          reason: "",
          allocations: allocations,
          explicitSum: 0,
          unspecifiedCount: 1,
          remainingForAuto: total
        };
      }

      var explicitTags = [];
      var autoTags = [];
      var explicitSum = 0;

      list.forEach(function (t) {
        var raw = map[t];
        var hasVal = raw !== undefined && raw !== null && String(raw).trim() !== "" && !isNaN(Number(raw));
        if (hasVal) {
          var v = Math.max(0, Math.round(Number(raw)));
          explicitTags.push({ tag: t, val: v });
          explicitSum += v;
        } else {
          autoTags.push(t);
        }
      });

      explicitTags.forEach(function (item) {
        allocations[item.tag] = item.val;
      });

      var remainingForAuto = Math.max(0, total - explicitSum);

      if (autoTags.length > 0) {
        var baseShare = Math.floor(remainingForAuto / autoTags.length);
        var remainder = remainingForAuto % autoTags.length;
        autoTags.forEach(function (t, idx) {
          allocations[t] = baseShare + (idx < remainder ? 1 : 0);
        });
      }

      if (explicitSum > total) {
        return {
          valid: false,
          reason: "over_total",
          allocations: allocations,
          explicitSum: explicitSum,
          unspecifiedCount: autoTags.length,
          remainingForAuto: 0
        };
      }

      if (autoTags.length === 0 && explicitSum !== total) {
        return {
          valid: false,
          reason: "mismatch_total",
          allocations: allocations,
          explicitSum: explicitSum,
          unspecifiedCount: 0,
          remainingForAuto: 0
        };
      }

      return {
        valid: true,
        reason: "",
        allocations: allocations,
        explicitSum: explicitSum,
        unspecifiedCount: autoTags.length,
        remainingForAuto: remainingForAuto
      };
    },

    /**
     * ui-tabs.js（過去ログ円グラフ・明細）用のタグ別金額マップ取得
     */
    getExpenseTagAmountsMap: function (expense) {
      var total = Math.max(0, Math.round(Number(expense.amount) || 0));
      var tags = Array.isArray(expense.tags) ? expense.tags : [];
      return Store.resolveTagAllocations(total, tags, expense.tagAmounts).allocations;
    },

    getTodayLocal: function () {
      var now = new Date();
      var y = now.getFullYear();
      var m = now.getMonth() + 1;
      var d = now.getDate();
      var dows = ["日", "月", "火", "水", "木", "金", "土"];
      var ym = y + "-" + String(m).padStart(2, "0");
      var dateStr = ym + "-" + String(d).padStart(2, "0");
      return {
        year: y,
        month: m,
        day: d,
        ym: ym,
        dateStr: dateStr,
        dowLabel: dows[now.getDay()]
      };
    },

    addDays: function (dateStr, delta) {
      var p = String(dateStr).split("-");
      var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + delta);
      return (
        dt.getFullYear() + "-" +
        String(dt.getMonth() + 1).padStart(2, "0") + "-" +
        String(dt.getDate()).padStart(2, "0")
      );
    },

    getMondayOfWeek: function (dateStr) {
      var p = String(dateStr).split("-");
      var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
      var day = dt.getDay();
      var diff = day === 0 ? -6 : 1 - day;
      return Store.addDays(dateStr, diff);
    },

    getDaysInMonth: function (ym) {
      var p = String(ym).split("-");
      return new Date(Number(p[0]), Number(p[1]), 0).getDate();
    },

    getMonthRange: function (ym) {
      var days = Store.getDaysInMonth(ym);
      return {
        start: ym + "-01",
        end: ym + "-" + String(days).padStart(2, "0"),
        daysInMonth: days
      };
    },

    getFixedTotal: function () {
      return (Store.state.fixedItems || []).reduce(function (sum, it) {
        return sum + (Number(it.amount) || 0);
      }, 0);
    },

    getMonthlyDailyBudget: function (ym) {
      return (Number(Store.state.dailyBudget) || 0) * Store.getDaysInMonth(ym);
    },

    getDailySpentOnDate: function (dateStr) {
      return Store.expenses
        .filter(function (e) { return e.source === "daily" && e.date === dateStr; })
        .reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
    },

    getSpecialSpentInMonth: function (ym) {
      return Store.expenses
        .filter(function (e) { return e.source === "special" && String(e.date || "").slice(0, 7) === ym; })
        .reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
    },

    getSpecialTankAdjustment: function (ym) {
      var map = Store.state.specialTankAdjustmentByYm || {};
      return Number(map[ym]) || 0;
    },

    getSpecialTankBalance: function (ym) {
      var base = Number(Store.state.specialMonthly) || 0;
      var adj = Store.getSpecialTankAdjustment(ym);
      var spent = Store.getSpecialSpentInMonth(ym);
      return base + adj - spent;
    },

    computeRingSavingsBalance: function () {
      var base = Number(Store.state.ringBase) || 0;
      var closings = Store.state.monthlyClosings || {};
      var confirmedSum = Object.keys(closings).reduce(function (sum, k) {
        var rec = closings[k];
        if (rec && rec.confirmedAt) {
          return sum + (Number(rec.savingsAmount) || 0);
        }
        return sum;
      }, 0);
      return base + confirmedSum;
    },

    getTagColor: function (tag) {
      var hash = 0;
      var str = String(tag || "");
      for (var i = 0; i < str.length; i++) {
        hash = str.charCodeAt(i) + ((hash << 5) - hash);
      }
      var idx = Math.abs(hash) % C.PIE_PALETTE.length;
      return C.PIE_PALETTE[idx];
    },

    createEmptyDraft: function () {
      var pool = (Store.state.tagsBySource && Store.state.tagsBySource.daily) || [];
      return {
        source: "daily",
        paymentMethod: "三井住友",
        amount: "",
        memo: "",
        selectedTags: pool.length > 0 ? [pool[0]] : [],
        tagAmounts: {}
      };
    },

    saveLocalOnly: function () {
      try {
        localStorage.setItem(C.STORAGE_KEYS.EXPENSES, JSON.stringify(Store.expenses));
        localStorage.setItem(C.STORAGE_KEYS.STATE, JSON.stringify(Store.state));
        localStorage.setItem(C.STORAGE_KEYS.WISHLIST, JSON.stringify(Store.wishlist));
        localStorage.setItem(C.STORAGE_KEYS.PENDING_QUEUE, JSON.stringify(Store.pendingQueue));
      } catch (e) {}
    },

    enqueueGasAction: function (payload) {
      Store.pendingQueue.push(payload);
      Store.saveLocalOnly();
      Store.flushPendingQueue();
    },

    flushPendingQueue: function () {
      var url = C.GAS_WEB_APP_URL;
      if (!url || url.indexOf("YOUR_GAS_DEPLOYMENT_ID") !== -1) {
        Store.setSyncBadge("dirty", "GAS未設定");
        return Promise.resolve();
      }
      if (Store.pendingQueue.length === 0) return Promise.resolve();

      Store.setSyncBadge("syncing", "同期中...");
      var nextItem = Store.pendingQueue[0];

      return fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(nextItem)
      })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then(function (data) {
          if (!data || data.ok === false) throw new Error((data && data.error) || "GAS error");
          Store.pendingQueue.shift();
          Store.saveLocalOnly();
          if (Store.pendingQueue.length > 0) {
            return Store.flushPendingQueue();
          } else {
            Store.setSyncBadge("", "シート同期済");
          }
        })
        .catch(function () {
          Store.setSyncBadge("error", "オフライン（待機" + Store.pendingQueue.length + "件）");
        });
    },

    loadInitialData: function (onComplete) {
      var url = C.GAS_WEB_APP_URL;
      if (!url || url.indexOf("YOUR_GAS_DEPLOYMENT_ID") !== -1) {
        Store.setSyncBadge("dirty", "ローカル保存");
        if (onComplete) onComplete();
        return;
      }

      Store.setSyncBadge("syncing", "読込中...");
      var fetchUrl = url + (url.indexOf("?") === -1 ? "?" : "&") + "action=getAll&t=" + Date.now();

      fetch(fetchUrl, { method: "GET", redirect: "follow" })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then(function (data) {
          if (!data || data.ok === false) throw new Error("Invalid GAS response");
          if (Array.isArray(data.expenses)) {
            Store.expenses = data.expenses;
          }
          if (data.state && typeof data.state === "object") {
            Store.state = Object.assign(cloneDefaultState(), data.state);
            Store.state.fixedItems = Store.normalizeFixedItems(Store.state.fixedItems);
          }
          if (Array.isArray(data.wishlist)) {
            Store.wishlist = data.wishlist;
          }
          Store.saveLocalOnly();
          if (Store.pendingQueue.length > 0) {
            Store.flushPendingQueue();
          } else {
            Store.setSyncBadge("", "シート同期済");
          }
          if (onComplete) onComplete();
        })
        .catch(function () {
          Store.setSyncBadge("error", "オフライン");
          if (onComplete) onComplete();
        });
    },

    syncDailySnapshotIfNeeded: function () {
      var today = Store.getTodayLocal();
      var snapKey = "kakeibo_pop_last_snap_v1";
      if (localStorage.getItem(snapKey) === today.dateStr) return;

      var dailySpent = Store.getDailySpentOnDate(today.dateStr);
      var specialSpent = Store.expenses
        .filter(function (e) { return e.source === "special" && e.date === today.dateStr; })
        .reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
      var advanceSpent = Store.expenses
        .filter(function (e) { return e.source === "advance" && e.date === today.dateStr; })
        .reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);

      localStorage.setItem(snapKey, today.dateStr);
      Store.enqueueGasAction({
        action: "upsertSnapshot",
        snapshot: {
          date: today.dateStr,
          dailySpent: dailySpent,
          dailyBudget: Number(Store.state.dailyBudget) || 0,
          specialSpent: specialSpent,
          advanceSpent: advanceSpent,
          specialTankBalance: Store.getSpecialTankBalance(today.ym),
          ringSavingsBalance: Store.computeRingSavingsBalance()
        }
      });
    }
  };

  App.Store = Store;
})();
