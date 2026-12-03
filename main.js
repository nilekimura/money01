(function () {
  var App = window.KakeiboApp;
  var C = App.Config;
  var S = App.Store;

  var TAB_IDS = ["dashboard", "household", "archive", "cardcheck", "wishlist", "settings"];
  var selectedAuthUser = "me";
  var currentTabId = "dashboard";

  function renderHeaderAndTabVisibility() {
    var today = S.getTodayLocal();
    var el = document.getElementById("todayDisplay");
    if (el) {
      el.textContent = today.year + "年" + today.month + "月" + today.day + "日（" + today.dowLabel + "）";
    }
    var userPill = document.getElementById("currentUserPill");
    if (userPill) {
      userPill.textContent = S.currentUser ? S.getUserLabel(S.currentUser) : "未ログイン";
    }

    var isPt = S.isPartner();
    var nav = document.getElementById("mainTabsNav");
    var cardBtn = document.getElementById("cardcheckTabBtn");
    if (nav) {
      nav.classList.toggle("tabs-5", isPt);
    }
    if (cardBtn) {
      cardBtn.style.display = isPt ? "none" : "";
    }
    if (isPt && currentTabId === "cardcheck") {
      switchMainTab("dashboard");
    }
  }

  function evaluateWeeklyTankSettlement() {
    if (!S.currentUser) return;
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
        weekSpent += S.getDailySpentOnDate(S.addDays(weekMon, i));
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
    if (S.isPartner() && targetTab === "cardcheck") {
      targetTab = "dashboard";
    }
    currentTabId = targetTab;

    document.querySelectorAll("#mainTabsNav .main-tab-btn").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-tab") === targetTab);
    });

    TAB_IDS.forEach(function (id) {
      var sec = document.getElementById("tab-" + id);
      if (sec) sec.style.display = id === targetTab ? "block" : "none";
    });

    App.renderAll();
  }

  function renderAuthUserButtons() {
    var wrap = document.getElementById("authUserToggle");
    if (!wrap) return;
    wrap.innerHTML = (C.USERS || []).map(function (u) {
      var cls = u.id === selectedAuthUser ? "scope-btn active-personal" : "scope-btn";
      return '<button type="button" class="' + cls + '" data-auth-user="' + S.escapeHtml(u.id) + '">' + S.escapeHtml(u.label) + '</button>';
    }).join("");

    wrap.querySelectorAll("[data-auth-user]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectedAuthUser = btn.getAttribute("data-auth-user");
        renderAuthUserButtons();
      });
    });
  }

  function openAuthModal(errMsg) {
    var backdrop = document.getElementById("authBackdrop");
    var errEl = document.getElementById("authErrorMsg");
    var pinInp = document.getElementById("authPinInput");
    if (!backdrop) return;
    selectedAuthUser = S.currentUser || "me";
    renderAuthUserButtons();
    if (errEl) errEl.textContent = errMsg || "";
    if (pinInp) pinInp.value = "";
    backdrop.classList.add("show");
  }

  function closeAuthModal() {
    var backdrop = document.getElementById("authBackdrop");
    if (backdrop) backdrop.classList.remove("show");
  }

  function startSession() {
    if (App.DashboardUI && App.DashboardUI.resetDrafts) App.DashboardUI.resetDrafts();
    evaluateWeeklyTankSettlement();
    App.renderAll();

    S.loadInitialData(
      function () {
        closeAuthModal();
        if (App.DashboardUI && App.DashboardUI.resetDrafts) App.DashboardUI.resetDrafts();
        evaluateWeeklyTankSettlement();
        App.renderAll();
        S.syncDailySnapshotIfNeeded();
      },
      function (errMsg) {
        S.clearAuth();
        openAuthModal(errMsg);
      }
    );
  }

  function bindMainNavigation() {
    var nav = document.getElementById("mainTabsNav");
    if (nav) {
      nav.addEventListener("click", function (ev) {
        var btn = ev.target.closest(".main-tab-btn");
        if (!btn) return;
        var targetTab = btn.getAttribute("data-tab");
        if (targetTab) switchMainTab(targetTab);
      });
    }

    var userPill = document.getElementById("currentUserPill");
    if (userPill) {
      userPill.addEventListener("click", function () {
        openAuthModal("");
      });
    }

    var authSubmit = document.getElementById("authSubmitBtn");
    if (authSubmit) {
      authSubmit.addEventListener("click", function () {
        var pinInp = document.getElementById("authPinInput");
        var pin = String((pinInp && pinInp.value) || "").trim();
        if (!pin) {
          var errEl = document.getElementById("authErrorMsg");
          if (errEl) errEl.textContent = "暗証番号を入力してください。";
          return;
        }
        S.setAuth(selectedAuthUser, pin);
        startSession();
      });
    }
  }

  App.renderAll = function () {
    renderHeaderAndTabVisibility();

    if (App.DashboardUI) {
      if (App.DashboardUI.renderBudgetGraphics) App.DashboardUI.renderBudgetGraphics();
      if (App.DashboardUI.renderStockCards) App.DashboardUI.renderStockCards();
      if (App.DashboardUI.renderPeriodReport) App.DashboardUI.renderPeriodReport();
      if (App.DashboardUI.renderEntryRows) App.DashboardUI.renderEntryRows();
      if (App.DashboardUI.renderHistory) App.DashboardUI.renderHistory();
    }

    if (App.TabsUI) {
      if (App.TabsUI.renderHousehold) App.TabsUI.renderHousehold();
      if (App.TabsUI.renderArchive) App.TabsUI.renderArchive();
      if (!S.isPartner() && App.TabsUI.renderCardCheck) App.TabsUI.renderCardCheck();
      if (App.TabsUI.renderWishlist) App.TabsUI.renderWishlist();
      if (App.TabsUI.renderSettings) App.TabsUI.renderSettings();
    }
  };

  document.addEventListener("DOMContentLoaded", function () {
    bindMainNavigation();
    if (App.DashboardUI && App.DashboardUI.bindEvents) App.DashboardUI.bindEvents();
    if (App.TabsUI && App.TabsUI.bindEvents) App.TabsUI.bindEvents();

    if (S.loadAuth()) {
      startSession();
    } else {
      App.renderAll();
      openAuthModal("");
    }
  });
})();
