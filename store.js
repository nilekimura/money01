(function () {
  var App = window.KakeiboApp;
  var C = App.Config;

  var DEFAULT_FIXED_ITEMS = [
    { id: "fixed_rent", name: "家賃", amount: 70000, shared: true },
    { id: "fixed_transit", name: "交通費", amount: 10000, shared: false },
    { id: "fixed_elec", name: "電気代", amount: 10000, shared: true },
    { id: "fixed_gas_water", name: "ガス・水道代", amount: 5000, shared: true },
    { id: "fixed_sub", name: "通信・サブスク", amount: 2760, shared: false },
    { id: "fixed_card1", name: "カード1", amount: 30000, shared: false },
    { id: "fixed_card2", name: "カード2", amount: 20000, shared: false },
    { id: "fixed_card3", name: "カード3", amount: 10000, shared: false }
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
      paymentMethods: C.PAYMENT_METHODS.slice(),
      fixedItems: DEFAULT_FIXED_ITEMS.map(function (x) {
        return { id: x.id, name: x.name, amount: x.amount, shared: !!x.shared };
      }),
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
    currentUser: "",
    currentPin: "",
    expenses: [],
    state: cloneDefaultState(),
    wishlist: [],
    partnerSharedFixed: [],
    pendingQueue: [],

    cloneDefaultState: cloneDefaultState,

    isPartner: function () {
      return Store.currentUser === "partner";
    },

    getSavingsLabel: function () {
      return Store.isPartner() ? "貯金" : "リング貯金";
    },

    getUserLabel: function (uid) {
      var found = (C.USERS || []).find(function (u) { return u.id === uid; });
      return found ? found.label : (uid === "partner" ? "Hi!" : "Na!");
    },

    loadAuth: function () {
      var saved = loadJsonStorage(C.STORAGE_KEYS.AUTH, null);
      if (saved && saved.user && saved.pin) {
        Store.currentUser = String(saved.user);
        Store.currentPin = String(saved.pin);
        Store.loadLocalForCurrentUser();
        return true;
      }
      return false;
    },

    setAuth: function (user, pin) {
      Store.currentUser = String(user || "");
      Store.currentPin = String(pin || "");
      try {
        localStorage.setItem(C.STORAGE_KEYS.AUTH, JSON.stringify({
          user: Store.currentUser,
          pin: Store.currentPin
        }));
      } catch (e) {}
      Store.loadLocalForCurrentUser();
    },

    clearAuth: function () {
      Store.currentUser = "";
      Store.currentPin = "";
      try {
        localStorage.removeItem(C.STORAGE_KEYS.AUTH);
      } catch (e) {}
    },

    changeCurrentUserPin: function (newPin) {
      var next = String(newPin || "").trim();
      var url = C.GAS_WEB_APP_URL;
      if (!next) return Promise.reject(new Error("暗証番号を入力してください。"));
      if (!url || url.indexOf("YOUR_GAS_DEPLOYMENT_ID") !== -1) {
        Store.setAuth(Store.currentUser || "me", next);
        return Promise.resolve();
      }
      Store.setSyncBadge("syncing", "変更中...");
      return fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "changePin",
          user: Store.currentUser,
          pin: Store.currentPin,
          newPin: next
        })
      })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then(function (data) {
          if (!data || data.ok === false) {
            throw new Error((data && data.error) || "変更に失敗しました");
          }
          Store.currentPin = next;
          try {
            localStorage.setItem(C.STORAGE_KEYS.AUTH, JSON.stringify({
              user: Store.currentUser,
              pin: Store.currentPin
            }));
          } catch (e) {}
          Store.setSyncBadge("", "シート同期済");
        })
        .catch(function (err) {
          Store.setSyncBadge("error", "変更失敗");
          throw err;
        });
    },

    loadLocalForCurrentUser: function () {
      var u = Store.currentUser || "me";
      Store.expenses = loadJsonStorage(C.STORAGE_KEYS.EXPENSES_PREFIX + u, []);
      var st = loadJsonStorage(C.STORAGE_KEYS.STATE_PREFIX + u, {});
      Store.state = Object.assign(cloneDefaultState(), st);
      Store.state.fixedItems = Store.normalizeFixedItems(Store.state.fixedItems);
      Store.state.paymentMethods = Store.getPaymentMethods();
      Store.wishlist = loadJsonStorage(C.STORAGE_KEYS.WISHLIST_PREFIX + u, []);
      Store.partnerSharedFixed = loadJsonStorage(C.STORAGE_KEYS.PARTNER_FIXED_PREFIX + u, []);
      Store.pendingQueue = loadJsonStorage(C.STORAGE_KEYS.PENDING_QUEUE_PREFIX + u, []);
    },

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

    getPaymentMethods: function () {
      var arr = Store.state && Array.isArray(Store.state.paymentMethods) && Store.state.paymentMethods.length > 0
        ? Store.state.paymentMethods
        : C.PAYMENT_METHODS;
      return arr.slice();
    },

    normalizePaymentMethod: function (pm) {
      var list = Store.getPaymentMethods();
      var val = String(pm || "").trim();
      return list.indexOf(val) !== -1 ? val : list[0];
    },

    normalizeFixedItems: function (arr) {
      if (!Array.isArray(arr) || arr.length === 0) {
        return cloneDefaultState().fixedItems;
      }
      return arr.map(function (it, idx) {
        return {
          id: String(it.id || "fixed_" + idx),
          name: String(it.name || "固定費" + (idx + 1)),
          amount: Number(it.amount) || 0,
          shared: !!it.shared
        };
      });
    },

    resolveBurdenAllocations: function (totalAmount, scope, burdenType, rawBurden, owner) {
      var total = Math.max(0, Math.round(Number(totalAmount) || 0));
      var ow = owner || Store.currentUser || "me";
      if (scope !== "shared") {
        return {
          valid: true,
          reason: "",
          allocations: ow === "partner" ? { me: 0, partner: total } : { me: total, partner: 0 }
        };
      }
      if (burdenType === "me") {
        return { valid: true, reason: "", allocations: { me: total, partner: 0 } };
      }
      if (burdenType === "partner") {
        return { valid: true, reason: "", allocations: { me: 0, partner: total } };
      }

      var map = (rawBurden && typeof rawBurden === "object") ? rawBurden : {};
      var hasMe = map.me !== undefined && map.me !== null && String(map.me).trim() !== "" && !isNaN(Number(map.me));
      var hasPt = map.partner !== undefined && map.partner !== null && String(map.partner).trim() !== "" && !isNaN(Number(map.partner));

      if (!hasMe && !hasPt) {
        var halfMe = Math.floor(total / 2);
        return { valid: true, reason: "", allocations: { me: halfMe, partner: total - halfMe } };
      }
      if (hasMe && !hasPt) {
        var mVal = Math.max(0, Math.round(Number(map.me)));
        if (mVal > total) {
          return { valid: false, reason: "over_total", allocations: { me: mVal, partner: 0 } };
        }
        return { valid: true, reason: "", allocations: { me: mVal, partner: total - mVal } };
      }
      if (!hasMe && hasPt) {
        var pVal = Math.max(0, Math.round(Number(map.partner)));
        if (pVal > total) {
          return { valid: false, reason: "over_total", allocations: { me: 0, partner: pVal } };
        }
        return { valid: true, reason: "", allocations: { me: total - pVal, partner: pVal } };
      }

      var mBoth = Math.max(0, Math.round(Number(map.me)));
      var pBoth = Math.max(0, Math.round(Number(map.partner)));
      if (mBoth + pBoth !== total) {
        return { valid: false, reason: "mismatch_total", allocations: { me: mBoth, partner: pBoth } };
      }
      return { valid: true, reason: "", allocations: { me: mBoth, partner: pBoth } };
    },

    getUserShareAmount: function (expense, uid) {
      var targetUid = uid || Store.currentUser || "me";
      var total = Math.max(0, Math.round(Number(expense.amount) || 0));
      if (expense.scope === "shared") {
        var res = Store.resolveBurdenAllocations(
          total,
          "shared",
          expense.burdenType || "split",
          expense.burdenAmounts,
          expense.owner
        );
        return Number(res.allocations[targetUid]) || 0;
      }
      var ow = expense.owner || "me";
      return ow === targetUid ? total : 0;
    },

    getMyShareAmount: function (expense) {
      return Store.getUserShareAmount(expense, Store.currentUser || "me");
    },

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

    getExpenseTagAmountsMap: function (expense, overrideTotal) {
      var origTotal = Math.max(0, Math.round(Number(expense.amount) || 0));
      var tags = Array.isArray(expense.tags) ? expense.tags : [];
      var baseMap = Store.resolveTagAllocations(origTotal, tags, expense.tagAmounts).allocations;
      if (overrideTotal === undefined || overrideTotal === null || overrideTotal === origTotal) {
        return baseMap;
      }
      var targetTotal = Math.max(0, Math.round(Number(overrideTotal) || 0));
      if (origTotal <= 0 || targetTotal <= 0) {
        var zeroMap = {};
        tags.forEach(function (t) { zeroMap[t] = 0; });
        return zeroMap;
      }
      var ratio = targetTotal / origTotal;
      var scaled = {};
      tags.forEach(function (t) {
        scaled[t] = Math.round((Number(baseMap[t]) || 0) * ratio);
      });
      return scaled;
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
        .reduce(function (s, e) { return s + Store.getMyShareAmount(e); }, 0);
    },

    getSpecialSpentInMonth: function (ym) {
      return Store.expenses
        .filter(function (e) { return e.source === "special" && String(e.date || "").slice(0, 7) === ym; })
        .reduce(function (s, e) { return s + Store.getMyShareAmount(e); }, 0);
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
      if (Store.isPartner()) {
        return base;
      }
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
      var pms = Store.getPaymentMethods();
      var uid = Store.currentUser || "me";
      return {
        scope: "personal",
        payer: uid,
        burdenType: "split",
        burdenAmounts: {},
        source: "daily",
        paymentMethod: pms[0],
        amount: "",
        memo: "",
        selectedTags: pool.length > 0 ? [pool[0]] : [],
        tagAmounts: {}
      };
    },

    saveLocalOnly: function () {
      var u = Store.currentUser || "me";
      try {
        localStorage.setItem(C.STORAGE_KEYS.EXPENSES_PREFIX + u, JSON.stringify(Store.expenses));
        localStorage.setItem(C.STORAGE_KEYS.STATE_PREFIX + u, JSON.stringify(Store.state));
        localStorage.setItem(C.STORAGE_KEYS.WISHLIST_PREFIX + u, JSON.stringify(Store.wishlist));
        localStorage.setItem(C.STORAGE_KEYS.PARTNER_FIXED_PREFIX + u, JSON.stringify(Store.partnerSharedFixed));
        localStorage.setItem(C.STORAGE_KEYS.PENDING_QUEUE_PREFIX + u, JSON.stringify(Store.pendingQueue));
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
      if (!Store.currentUser || !Store.currentPin) return Promise.resolve();
      if (Store.pendingQueue.length === 0) return Promise.resolve();

      Store.setSyncBadge("syncing", "同期中...");
      var nextItem = Object.assign({}, Store.pendingQueue[0], {
        user: Store.currentUser,
        pin: Store.currentPin
      });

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

    loadInitialData: function (onComplete, onAuthError) {
      var url = C.GAS_WEB_APP_URL;
      if (!url || url.indexOf("YOUR_GAS_DEPLOYMENT_ID") !== -1) {
        Store.setSyncBadge("dirty", "ローカル保存");
        if (onComplete) onComplete();
        return;
      }
      if (!Store.currentUser || !Store.currentPin) {
        if (onAuthError) onAuthError("ログインしてください");
        return;
      }

      Store.setSyncBadge("syncing", "読込中...");
      var fetchUrl =
        url +
        (url.indexOf("?") === -1 ? "?" : "&") +
        "action=getAll&user=" + encodeURIComponent(Store.currentUser) +
        "&pin=" + encodeURIComponent(Store.currentPin) +
        "&t=" + Date.now();

      fetch(fetchUrl, { method: "GET", redirect: "follow" })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then(function (data) {
          if (!data || data.ok === false) {
            if (data && data.error === "AUTH_FAILED") {
              Store.setSyncBadge("error", "暗証番号エラー");
              if (onAuthError) onAuthError("暗証番号が正しくありません。");
              return;
            }
            throw new Error("Invalid GAS response");
          }
          if (Array.isArray(data.expenses)) {
            Store.expenses = data.expenses;
          }
          if (data.state && typeof data.state === "object") {
            Store.state = Object.assign(cloneDefaultState(), data.state);
            Store.state.fixedItems = Store.normalizeFixedItems(Store.state.fixedItems);
            Store.state.paymentMethods = Store.getPaymentMethods();
          }
          if (Array.isArray(data.wishlist)) {
            Store.wishlist = data.wishlist;
          }
          if (Array.isArray(data.partnerSharedFixed)) {
            Store.partnerSharedFixed = data.partnerSharedFixed;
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
      var u = Store.currentUser || "me";
      var snapKey = "kakeibo_pop_last_snap_v2_" + u;
      if (localStorage.getItem(snapKey) === today.dateStr) return;

      var dailySpent = Store.getDailySpentOnDate(today.dateStr);
      var specialSpent = Store.expenses
        .filter(function (e) { return e.source === "special" && e.date === today.dateStr; })
        .reduce(function (s, e) { return s + Store.getMyShareAmount(e); }, 0);
      var advanceSpent = Store.expenses
        .filter(function (e) { return e.source === "advance" && e.date === today.dateStr; })
        .reduce(function (s, e) { return s + Store.getMyShareAmount(e); }, 0);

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
