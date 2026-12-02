window.PopBudget = window.PopBudget || {};

(function (App) {
  "use strict";

  App.GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbz8Q2nX7H5T288rW6xQ_2N0h3kC1W7X0wI1mO1tV2Y_d8hU1v1d1j5bX5p_7u1x0Y1o9y6/exec";

  App.STORAGE_KEYS = {
    STATE: "pop_kakeibo_state_v4",
    EXPENSES: "pop_kakeibo_expenses_v4",
    WISHLIST: "pop_kakeibo_wishlist_v4",
    QUEUE: "pop_kakeibo_gas_queue_v4"
  };

  App.PAYMENT_METHODS = ["三井住友", "PayPay", "現金"];

  App.PIE_COLORS = [
    "#14B8A6", "#FF6B6B", "#38BDF8", "#FBBF24",
    "#A855F7", "#FB923C", "#34D399", "#F472B6",
    "#60A5FA", "#A3E635"
  ];

  App.DEFAULT_FIXED_ITEMS = [
    { id: "rent", name: "家賃", amount: 70000 },
    { id: "transport", name: "交通費", amount: 10000 },
    { id: "electric", name: "電気代", amount: 10000 },
    { id: "gasWater", name: "ガス・水道代", amount: 5000 },
    { id: "appleMusic", name: "Apple Music", amount: 1080 },
    { id: "googleOne", name: "Google One", amount: 1680 },
    { id: "card1", name: "カード1（分割・リボ）", amount: 30000 },
    { id: "card2", name: "カード2（固定費分）", amount: 40000 },
    { id: "card3", name: "カード3（固定費分）", amount: 20000 }
  ];

  App.DEFAULT_TAGS_BY_SOURCE = {
    daily: ["ごはん", "カフェ", "買い物", "交通", "その他"],
    special: ["旅行", "交際費", "服", "プレゼント", "医療", "趣味", "その他"],
    advance: ["ひより", "会社", "友人", "その他"]
  };

  App.DEFAULT_STATE = {
    income: 300000,
    dailyBudget: 1500,
    specialMonthly: 15000,
    ringBase: 0,
    fixedItems: App.DEFAULT_FIXED_ITEMS,
    tagsBySource: App.DEFAULT_TAGS_BY_SOURCE,
    borrow: {
      smbcRevo: 0,
      smbcInstallment: 0,
      smbcCardLoan: 0
    },
    specialTankAdjustmentByYm: {},
    lastWeeklyEvaluatedSunday: "",
    monthlyClosings: {}
  };

  function buildCharaSvg(type) {
    var bg = "#FEF3C7";
    var mouth = '<path d="M52 72 Q60 82 68 72" stroke="#232333" stroke-width="3.5" fill="none" stroke-linecap="round"/>';
    var eyes = '<circle cx="48" cy="58" r="4.5" fill="#232333"/><circle cx="72" cy="58" r="4.5" fill="#232333"/>';
    var deco = '<circle cx="26" cy="30" r="5" fill="#FBBF24"/><circle cx="94" cy="28" r="4" fill="#38BDF8"/>';

    if (type === "special") {
      bg = "#FFE4E6";
      eyes = '<path d="M43 58 L48 53 L53 58" stroke="#232333" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M67 58 L72 53 L77 58" stroke="#232333" stroke-width="3.5" fill="none" stroke-linecap="round"/>';
      mouth = '<path d="M50 70 Q60 85 70 70 Z" fill="#FF6B6B" stroke="#232333" stroke-width="3"/>';
      deco = '<text x="18" y="34" font-size="18">✨</text><text x="86" y="34" font-size="18">🎉</text>';
    } else if (type === "daily_over") {
      bg = "#E0F2FE";
      eyes = '<circle cx="48" cy="60" r="4" fill="#232333"/><circle cx="72" cy="60" r="4" fill="#232333"/><path d="M42 52 L53 55" stroke="#232333" stroke-width="2.5" stroke-linecap="round"/><path d="M78 52 L67 55" stroke="#232333" stroke-width="2.5" stroke-linecap="round"/>';
      mouth = '<path d="M53 75 Q60 70 67 75" stroke="#232333" stroke-width="3.2" fill="none" stroke-linecap="round"/>';
      deco = '<text x="20" y="34" font-size="16">💪</text><text x="88" y="34" font-size="16">🍀</text>';
    } else if (type === "advance") {
      bg = "#E0F2FE";
      deco = '<text x="20" y="34" font-size="16">📝</text><text x="88" y="34" font-size="16">👍</text>';
    }

    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">' +
      '<rect width="120" height="120" fill="' + bg + '"/>' +
      deco +
      '<circle cx="40" cy="30" r="11" fill="#FFB703" stroke="#232333" stroke-width="3.5"/>' +
      '<circle cx="80" cy="30" r="11" fill="#FFB703" stroke="#232333" stroke-width="3.5"/>' +
      '<circle cx="60" cy="62" r="34" fill="#FFD166" stroke="#232333" stroke-width="3.5"/>' +
      '<ellipse cx="40" cy="67" rx="6" ry="4" fill="#FF8FA3" opacity="0.75"/>' +
      '<ellipse cx="80" cy="67" rx="6" ry="4" fill="#FF8FA3" opacity="0.75"/>' +
      eyes +
      '<ellipse cx="60" cy="65" rx="4" ry="3" fill="#232333"/>' +
      mouth +
      '</svg>';
    return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
  }

  App.CHARA_ART = {
    daily_ok: buildCharaSvg("daily_ok"),
    daily_over: buildCharaSvg("daily_over"),
    special: buildCharaSvg("special"),
    advance: buildCharaSvg("advance")
  };
})(window.PopBudget);
