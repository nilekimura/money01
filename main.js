(function () {
  var App = window.KakeiboApp;
  var S = App.Store;

  var TAB_IDS = ["dashboard", "archive", "cardcheck", "wishlist", "settings"];

  function renderHeaderDate() {
    var today = S.getTodayLocal();
    var el = document.getElementById("todayDisplay");
    if (el) {
      el.textContent = today.year + "年" + today.month + "月" + today.day + "日（" + today.dowLabel + "）";
    }
  }

  function evaluateWeeklyTankSettlement() {
    var today = S.getTodayLocal();
    var thisMon = S.getMondayOfWeek(today.dateStr);
    var prevSun = S.addDays(thisMon, -1);

    if (!S.state.lastWeeklyEvaluatedSunday) {
      S.state.lastWeeklyEvaluatedSunday = prevSun;
      S.saveLocalOnly();
      return;
    }

    var cursor = S.addDays(S.state.lastWeeklyEvaluatedSunday, 7);
    var changed = false;

    while (cursor <= prevSun) {
      var weekMon = S.addDays(cursor, -6);
      var weekBudget = (Number(S.state.dailyBudget) || 0) * 7;
      var weekSpent = 0;

      for (var i = 0; i < 7; i++) {
        var dStr = S.addDays(weekMon, i);
        weekSpent += S.getDailySpentOnDate(dStr);
      }

      var diff = weekBudget - weekSpent;
      var targetYm = cursor.slice(0, 7);

      if (!S.state.specialTankAdjustmentByYm || typeof S.state.specialTankAdjustmentByYm !== "object") {
        S.state.specialTankAdjustmentByYm = {};
      }
      S.state.specialTankAdjustmentByYm[targetYm] =
        (Number(S.state.specialTankAdjustmentByYm[targetYm]) || 0) + diff;

      S.state.lastWeeklyEvaluatedSunday = cursor;
      changed = true;
      cursor = S.addDays(cursor, 7);
    }

    if (changed) {
      S.saveLocalOnly();
      S.enqueueGasAction({
        action: "updateState",
        state: S.state,
        wishlist: S.wishlist
      });
    }
  }

  function switchMainTab(targetTab) {
    document.querySelectorAll("#mainTabsNav .main-tab-btn").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-tab") === targetTab);
    });

    TAB_IDS.forEach(function (id) {
      var sec = document.getElementById("tab-" + id);
      if (sec) {
        sec.style.display = id === targetTab ? "block" : "none";
      }
    });

    App.renderAll();
  }

  function bindMainNavigation() {
    var nav = document.getElementById("mainTabsNav");
    if (!nav) return;

    nav.addEventListener("click", function (ev) {
      var btn = ev.target.closest(".main-tab-btn");
      if (!btn) return;
      var targetTab = btn.getAttribute("data-tab");
      if (!targetTab) return;
      switchMainTab(targetTab);
    });
  }

  App.renderAll = function () {
    renderHeaderDate();

    if (App.DashboardUI) {
      if (App.DashboardUI.renderBudgetGraphics) App.DashboardUI.renderBudgetGraphics();
      if (App.DashboardUI.renderStockCards) App.DashboardUI.renderStockCards();
      if (App.DashboardUI.renderPeriodReport) App.DashboardUI.renderPeriodReport();
      if (App.DashboardUI.renderEntryRows) App.DashboardUI.renderEntryRows();
      if (App.DashboardUI.renderHistory) App.DashboardUI.renderHistory();
    }

    if (App.TabsUI) {
      if (App.TabsUI.renderArchive) App.TabsUI.renderArchive();
      if (App.TabsUI.renderCardCheck) App.TabsUI.renderCardCheck();
      if (App.TabsUI.renderWishlist) App.TabsUI.renderWishlist();
      if (App.TabsUI.renderSettings) App.TabsUI.renderSettings();
    }
  };

  document.addEventListener("DOMContentLoaded", function () {
    bindMainNavigation();
    if (App.DashboardUI && App.DashboardUI.bindEvents) App.DashboardUI.bindEvents();
    if (App.TabsUI && App.TabsUI.bindEvents) App.TabsUI.bindEvents();

    evaluateWeeklyTankSettlement();
    App.renderAll();

    S.loadInitialData(function () {
      evaluateWeeklyTankSettlement();
      App.renderAll();
      S.syncDailySnapshotIfNeeded();
    });
  });
})();
