(function () {
  var App = window.KakeiboApp;
  var S = App.Store;

  App.renderAll = function () {
    var today = S.getTodayLocal();
    var todayDisp = document.getElementById("todayDisplay");
    if (todayDisp) {
      todayDisp.textContent = today.year + "/" + today.month + "/" + today.day + "（" + today.dowLabel + "）";
    }

    if (App.DashboardUI) {
      App.DashboardUI.renderBudgetGraphics();
      App.DashboardUI.renderStockCards();
      App.DashboardUI.renderPeriodReport();
      App.DashboardUI.renderEntryRows();
      App.DashboardUI.renderHistory();
    }
    if (App.TabsUI) {
      App.TabsUI.renderArchive();
      App.TabsUI.renderCardCheck();
      App.TabsUI.renderWishlist();
      App.TabsUI.renderSettings();
    }
  };

  function bindGlobalEvents() {
    var mainTabs = document.getElementById("mainTabsNav");
    if (mainTabs) {
      mainTabs.addEventListener("click", function (ev) {
        var btn = ev.target.closest(".main-tab-btn");
        if (!btn) return;
        var targetTab = btn.getAttribute("data-tab");
        document.querySelectorAll(".main-tab-btn").forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        ["dashboard", "archive", "cardcheck", "wishlist", "settings"].forEach(function (tName) {
          var sec = document.getElementById("tab-" + tName);
          if (sec) sec.style.display = (tName === targetTab) ? "block" : "none";
        });
        if (targetTab === "archive" && App.TabsUI) App.TabsUI.renderArchive();
        if (targetTab === "cardcheck" && App.TabsUI) App.TabsUI.renderCardCheck();
        if (targetTab === "wishlist" && App.TabsUI) App.TabsUI.renderWishlist();
        if (targetTab === "settings" && App.TabsUI) App.TabsUI.renderSettings();
      });
    }

    if (App.DashboardUI) App.DashboardUI.bindEvents();
    if (App.TabsUI) App.TabsUI.bindEvents();
  }

  bindGlobalEvents();
  S.loadInitialData(function () {
    App.renderAll();
  });
  App.renderAll();
  S.syncDailySnapshotIfNeeded();
})();
