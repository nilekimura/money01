window.KakeiboApp = window.KakeiboApp || {};

window.KakeiboApp.Config = {
  GAS_WEB_APP_URL: "https://script.google.com/macros/s/AKfycbzLh-zBNzFya8iFlLyMVRaNEgvq4kSSmiYGU9sJiQpc7ovlFLhVgywI6sy5W1BINo9MVA/exec",
  USERS: [
    { id: "me", label: "自分" },
    { id: "partner", label: "パートナー" }
  ],
  STORAGE_KEYS: {
    AUTH: "kakeibo_pop_auth_v1",
    EXPENSES_PREFIX: "kakeibo_pop_expenses_v2_",
    STATE_PREFIX: "kakeibo_pop_state_v2_",
    WISHLIST_PREFIX: "kakeibo_pop_wishlist_v2_",
    PARTNER_FIXED_PREFIX: "kakeibo_pop_partner_fixed_v2_",
    PENDING_QUEUE_PREFIX: "kakeibo_pop_pending_queue_v2_"
  },
  PAYMENT_METHODS: ["三井住友", "PayPay", "現金"],
  PIE_PALETTE: [
    "#14B8A6", "#FF8C42", "#38BDF8", "#F59E0B",
    "#A855F7", "#EC4899", "#22C55E", "#6366F1",
    "#FB7185", "#0EA5E9", "#84CC16", "#D97706"
  ],
  CHARA_ART: {
    daily_ok: "chara-cheer.jpg",
    daily_over: "chara-support.jpg",
    special: "chara-celebrate.jpg",
    advance: "chara-happy.jpg"
  }
};
