window.PopBudget = window.PopBudget || {};

(function (App) {
  "use strict";

  App.showCheerPopup = function (mode, badgeText, mainMsg, subMsg) {
    var backdrop = document.getElementById("popupBackdrop");
    var wrap = document.getElementById("charaWrap");
    var img = document.getElementById("charaImg");
    if (!backdrop || !wrap || !img) return;

    img.src = App.CHARA_ART[mode] || App.CHARA_ART.daily_ok;
    wrap.className = "chara-wrap " + (
      mode === "special" ? "anim-celebrate" :
      mode === "daily_over" ? "anim-support" :
      mode === "advance" ? "anim-cheer" : "anim-bounce"
    );
    document.getElementById("popupBadge").textContent = badgeText;
    document.getElementById("popupMsg").textContent = mainMsg;
    document.getElementById("popupSub").textContent = subMsg;

    backdrop.classList.add("show");
    if (App.store.popupTimer) clearTimeout(App.store.popupTimer);
    App.store.popupTimer = setTimeout(function () {
      backdrop.classList.remove("show");
    }, 3600);
  };

  App.handleSubmitExpenses = function () {
    var today = App.getTodayLocal();
    var entryDrafts = App.store.entryDrafts;
    var validEntries = [];

    for (var i = 0; i < entryDrafts.length; i++) {
      var d = entryDrafts[i];
      var amt = Math.round(Number(d.amount) || 0);
      if (amt > 0) {
        var selTags = Array.isArray(d.selectedTags) ? d.selectedTags.slice() : [];
        if (selTags.length > 1) {
          var splitCheck = App.computeTagBreakdown(amt, selTags, d.customTagAmounts);
          if (splitCheck.isOver) {
            window.alert((i + 1) + "件目のタグ内訳合計が支出金額（" + App.formatYen(amt) + "）を超えています。");
            return;
          }
        }
        validEntries.push({
          id: "exp_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8),
          date: today.dateStr,
          amount: amt,
          memo: String(d.memo || "").trim(),
          source: d.source || "daily",
          paymentMethod: App.normalizePaymentMethod(d.paymentMethod),
          tags: selTags,
          tagAmounts: App.sanitizeCustomTagAmounts(selTags, d.customTagAmounts),
          createdAt: Date.now()
        });
      }
    }

    if (validEntries.length === 0) {
      window.alert("金額を1円以上入力してください。");
      return;
    }

    validEntries.forEach(function (ent) {
      App.store.expenses.push(ent);
    });

    App.store.entryDrafts = [App.createEmptyDraft()];
    App.saveLocalOnly();
    App.enqueueGasAction({
      action: "addExpenses",
      expenses: validEntries
    });

    App.renderAll();

    var hasSpecial = validEntries.some(function (x) { return x.source === "special"; });
    var hasDaily = validEntries.some(function (x) { return x.source === "daily"; });
    var todayDailySpent = App.getDailySpentOnDate(today.dateStr);
    var dailyRemain = (Number(App.store.state.dailyBudget) || 0) - todayDailySpent;
    var tankRemain = App.getSpecialTankBalance(today.ym);

    if (hasDaily && dailyRemain < 0) {
      App.showCheerPopup(
        "daily_over",
        "記録おつかれさま！",
        "今日はちょっとオーバーだけど、ちゃんと記録できてえらい！",
        "今日の日常残り：" + App.formatYen(dailyRemain)
      );
    } else if (hasSpecial && !hasDaily) {
      App.showCheerPopup(
        "special",
        "特別費を記録したよ！",
        "楽しいことに使えたかな？タンク残高もバッチリ管理中！",
        "今月の特別費タンク残り：" + App.formatYen(tankRemain)
      );
    } else if (!hasDaily && !hasSpecial) {
      App.showCheerPopup(
        "advance",
        "立替経費を記録！",
        "立替分もしっかりメモ完了！回収忘れ防止だね！",
        "日常予算にはカウントされていません"
      );
    } else {
      App.showCheerPopup(
        "daily_ok",
        "ナイス記録！",
        "予算内でバッチリ！この調子でいこう！",
        "今日の日常予算の残り：" + App.formatYen(dailyRemain)
      );
    }
  };

  App.renderAll = function () {
    var today = App.getTodayLocal();
    document.getElementById("todayDisplay").textContent =
      today.year + "/" + today.month + "/" + today.day + "（" + today.dowLabel + "）";

    App.renderBudgetGraphics();
    App.renderStockCards();
    App.renderPeriodReport();
    App.renderEntryRows();
    App.renderHistory();
    App.renderArchive();
    App.renderCardCheck();
    App.renderWishlist();
    App.renderSettings();
  };

  App.bindEvents = function () {
    document.getElementById("mainTabsNav").addEventListener("click", function (ev) {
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
      if (targetTab === "archive") App.renderArchive();
      if (targetTab === "cardcheck") App.renderCardCheck();
      if (targetTab === "wishlist") App.renderWishlist();
      if (targetTab === "settings") App.renderSettings();
    });

    document.getElementById("periodTabs").addEventListener("click", function (ev) {
      var btn = ev.target.closest(".period-btn");
      if (!btn) return;
      App.store.currentPeriod = btn.getAttribute("data-period") || "today";
      App.store.periodOffset = 0;
      document.querySelectorAll("#periodTabs .period-btn").forEach(function (b) {
        b.classList.toggle("active", b === btn);
      });
      App.renderPeriodReport();
    });

    document.getElementById("prevPeriodBtn").addEventListener("click", function () {
      App.store.periodOffset -= 1;
      App.renderPeriodReport();
    });

    document.getElementById("nextPeriodBtn").addEventListener("click", function () {
      if (App.store.periodOffset < 0) {
        App.store.periodOffset += 1;
        App.renderPeriodReport();
      }
    });

    document.getElementById("archiveGranularityTabs").addEventListener("click", function (ev) {
      var btn = ev.target.closest(".period-btn");
      if (!btn) return;
      App.store.archiveGranularity = btn.getAttribute("data-gran") || "month";
      document.querySelectorAll("#archiveGranularityTabs .period-btn").forEach(function (b) {
        b.classList.toggle("active", b === btn);
      });
      App.renderArchive();
    });

    document.getElementById("addRowBtn").addEventListener("click", function () {
      App.store.entryDrafts.push(App.createEmptyDraft());
      App.renderEntryRows();
    });

    document.getElementById("submitExpensesBtn").addEventListener("click", App.handleSubmitExpenses);

    document.getElementById("popupBackdrop").addEventListener("click", function () {
      document.getElementById("popupBackdrop").classList.remove("show");
    });

    document.getElementById("closingMonthSelect").addEventListener("change", function () {
      App.renderCardCheck();
    });

    document.getElementById("addClosingFixedBtn").addEventListener("click", function () {
      var ym = document.getElementById("closingMonthSelect").value;
      var nameInp = document.getElementById("newClosingFixedNameInput");
      var amtInp = document.getElementById("newClosingFixedAmountInput");
      var name = String(nameInp.value || "").trim();
      var amt = Number(amtInp.value) || 0;
      if (!name) return;

      var currentItems = App.getCurrentClosingDraftValues(ym);
      document.querySelectorAll(".closing-actual-input").forEach(function (inp) {
        var idx = Number(inp.getAttribute("data-idx"));
        if (currentItems[idx]) currentItems[idx].amount = Number(inp.value) || 0;
      });

      currentItems.push({
        id: "c_fixed_" + Date.now(),
        name: name,
        amount: amt
      });
      App.persistClosingDraftToMonth(ym, currentItems);
      nameInp.value = "";
      amtInp.value = "";
      App.renderCardCheck();
    });

    document.getElementById("confirmClosingBtn").addEventListener("click", function () {
      var state = App.store.state;
      var ym = document.getElementById("closingMonthSelect").value;
      var currentItems = App.getCurrentClosingDraftValues(ym);
      document.querySelectorAll(".closing-actual-input").forEach(function (inp) {
        var idx = Number(inp.getAttribute("data-idx"));
        if (currentItems[idx]) currentItems[idx].amount = Number(inp.value) || 0;
      });

      var actualFixedTotal = currentItems.reduce(function (s, it) {
        return s + (Number(it.amount) || 0);
      }, 0);
      var savingsAmount =
        (Number(state.income) || 0) -
        actualFixedTotal -
        App.getMonthlyDailyBudget(ym) -
        (Number(state.specialMonthly) || 0);

      var now = new Date();
      var confirmedAt =
        now.getFullYear() + "-" +
        String(now.getMonth() + 1).padStart(2, "0") + "-" +
        String(now.getDate()).padStart(2, "0") + " " +
        String(now.getHours()).padStart(2, "0") + ":" +
        String(now.getMinutes()).padStart(2, "0");

      if (!state.monthlyClosings || typeof state.monthlyClosings !== "object") {
        state.monthlyClosings = {};
      }
      state.monthlyClosings[ym] = {
        ym: ym,
        fixedItems: App.normalizeFixedItems(currentItems),
        savingsAmount: savingsAmount,
        confirmedAt: confirmedAt
      };

      App.saveLocalOnly();
      App.enqueueGasAction({
        action: "updateState",
        state: state,
        wishlist: App.store.wishlist
      });
      App.renderAll();
      window.alert(ym + " の月次貯金額（" + App.formatSignedYen(savingsAmount) + "）を確定しました！");
    });

    document.getElementById("addWishBtn").addEventListener("click", function () {
      var nameInp = document.getElementById("wishNameInput");
      var priceInp = document.getElementById("wishPriceInput");
      var urlInp = document.getElementById("wishUrlInput");

      var name = String(nameInp.value || "").trim();
      var price = Math.max(0, Math.round(Number(priceInp.value) || 0));
      var url = String(urlInp.value || "").trim();

      if (!name) {
        window.alert("品名を入力してください。");
        return;
      }

      App.store.wishlist.unshift({
        id: "wish_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        name: name,
        price: price,
        url: url,
        createdAt: Date.now()
      });

      nameInp.value = "";
      priceInp.value = "";
      urlInp.value = "";

      App.saveLocalOnly();
      App.enqueueGasAction({
        action: "updateState",
        state: App.store.state,
        wishlist: App.store.wishlist
      });
      App.renderWishlist();
    });

    function bindAddTag(btnId, inputId, source) {
      document.getElementById(btnId).addEventListener("click", function () {
        var state = App.store.state;
        var inp = document.getElementById(inputId);
        var val = String(inp.value || "").trim();
        if (!val) return;
        var arr = (state.tagsBySource && state.tagsBySource[source]) || [];
        if (arr.indexOf(val) === -1) {
          arr.push(val);
          state.tagsBySource[source] = arr;
          App.saveLocalOnly();
          App.enqueueGasAction({ action: "updateState", state: state, wishlist: App.store.wishlist });
          App.renderSettings();
          App.renderEntryRows();
        }
        inp.value = "";
      });
    }

    bindAddTag("addDailyTagBtn", "newDailyTagInput", "daily");
    bindAddTag("addSpecialTagBtn", "newSpecialTagInput", "special");
    bindAddTag("addAdvanceTagBtn", "newAdvanceTagInput", "advance");

    document.getElementById("addFixedItemBtn").addEventListener("click", function () {
      var nameInp = document.getElementById("newFixedItemNameInput");
      var amtInp = document.getElementById("newFixedItemAmountInput");
      var name = String(nameInp.value || "").trim();
      var amt = Number(amtInp.value) || 0;
      if (!name) return;

      App.store.state.fixedItems.push({
        id: "fixed_" + Date.now(),
        name: name,
        amount: amt
      });
      nameInp.value = "";
      amtInp.value = "";
      App.renderSettings();
    });

    ["incomeInput", "dailyBudgetInput", "specialMonthlyInput"].forEach(function (id) {
      document.getElementById(id).addEventListener("input", App.updateAutoRingPreviewText);
    });

    document.getElementById("saveSettingsBtn").addEventListener("click", function () {
      var state = App.store.state;
      state.income = Number(document.getElementById("incomeInput").value) || 0;
      state.dailyBudget = Number(document.getElementById("dailyBudgetInput").value) || 0;
      state.specialMonthly = Number(document.getElementById("specialMonthlyInput").value) || 0;
      state.ringBase = Number(document.getElementById("ringBaseInput").value) || 0;

      document.querySelectorAll("[data-borrow]").forEach(function (inp) {
        var k = inp.getAttribute("data-borrow");
        state.borrow[k] = Number(inp.value) || 0;
      });

      App.saveLocalOnly();
      App.enqueueGasAction({
        action: "updateState",
        state: state,
        wishlist: App.store.wishlist
      });
      App.renderAll();
      window.alert("設定を保存し、スプレッドシートと同期しました！");
    });

    document.getElementById("resetDefaultsBtn").addEventListener("click", function () {
      if (!window.confirm("予算や固定費などの全体設定を初期値に戻しますか？（記録済みの支出履歴は消えません）")) {
        return;
      }
      var oldState = App.store.state;
      var keptClosings = oldState.monthlyClosings || {};
      var keptAdj = oldState.specialTankAdjustmentByYm || {};
      var keptSunday = oldState.lastWeeklyEvaluatedSunday || "";
      var fresh = App.cloneDefaultState();
      fresh.monthlyClosings = keptClosings;
      fresh.specialTankAdjustmentByYm = keptAdj;
      fresh.lastWeeklyEvaluatedSunday = keptSunday;
      App.store.state = fresh;

      App.saveLocalOnly();
      App.enqueueGasAction({
        action: "updateState",
        state: App.store.state,
        wishlist: App.store.wishlist
      });
      App.renderAll();
    });
  };

  App.bindEvents();
  App.loadInitialData();
  App.renderAll();
  App.syncDailySnapshotIfNeeded();
})(window.PopBudget);
