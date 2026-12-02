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
     * 複数タグの金額内訳計算・残額均等按分
     * @param {number} totalAmount 支払合計金額
     * @param {string[]} tags 選択タグ配列
     * @param {Object} rawInputs { [tagName]: "1000" | "" } 手入力値マップ
     * @returns {{ amounts: Object, manualSum: number, autoCount: number, isOver: boolean }}
     */
    computeTagBreakdown: function (totalAmount, tags, rawInputs) {
      var total = Math.max(0, Math.round(Number(totalAmount) || 0));
      var list = Array.isArray(tags) ? tags : [];
      var inputs = rawInputs && typeof rawInputs === "object" ? rawInputs : {};
      var amounts = {};

      if (list.length === 0) {
        return { amounts: amounts, manualSum: 0, autoCount: 0, isOver: false };
      }

      if (list.length === 1) {
        amounts[list[0]] = total;
        return { amounts: amounts, manualSum: 0, autoCount: 1, isOver: false };
      }

      var manualTags = [];
      var autoTags = [];
      var manualSum = 0;

      list.forEach(function (t) {
        var raw = inputs[t];
        var hasVal = raw !== undefined && raw !== null && String(raw).trim() !== "" && !isNaN(Number(raw));
        if (hasVal) {
          var v = Math.max(0, Math.round(Number(raw)));
          manualTags.push({ tag: t, val: v });
          manualSum += v;
        } else {
          autoTags.push(t);
        }
      });

      manualTags.forEach(function (m) {
        amounts[m.tag] = m.val;
      });

      var isOver = manualSum > total;

      if (autoTags.length > 0) {
        var remaining = Math.max(0, total - manualSum);
        var baseShare = Math.floor(remaining / autoTags.length);
        var remainder = remaining % autoTags.length;

        autoTags.forEach(function (t, idx) {
          amounts[t] = baseShare + (idx < remainder ? 1 : 0);
        });
      }

      return {
        amounts: amounts,
        manualSum: manualSum,
        autoCount: autoTags.length,
        isOver: isOver
      };
    },

    /**
     * 既存の支出レコードからタグ別の確定金額マップを取得（過去データ互換）
     */
    getExpenseTagAmountsMap: function (expense) {
      var total = Math.max(0, Math.round(Number(expense.amount) || 0));
      var tags = Array.isArray(expense.tags) ? expense.tags : [];
      if (tags.length === 0) return {};
      if (tags.length === 1) {
        var single = {};
        single[tags[0]] = total;
        return single;
      }
      if (expense.tag
