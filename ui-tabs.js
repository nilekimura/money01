function buildPieChartHtml(items) {
    var filtered = (items || []).filter(function (e) {
      return e.source !== "advance" && (Number(e.amount) || 0) > 0;
    });

    if (filtered.length === 0) {
      return '<div class="pie-wrap-box"><div style="font-size:12px;font-weight:800;color:var(--ink-sub);">立替経費を除いた支出データがありません（円グラフ）</div></div>';
    }

    var tagTotals = {};
    var grandTotal = 0;
    filtered.forEach(function (e) {
      var amt = Number(e.amount) || 0;
      grandTotal += amt;
      var tags = Array.isArray(e.tags) && e.tags.length > 0 ? e.tags : ["未分類"];
      var resolved = S.resolveTagAllocations(amt, tags, e.tagAmounts);
      tags.forEach(function (t) {
        var key = String(t || "未分類");
        var share = resolved.allocations[key] !== undefined
          ? resolved.allocations[key]
          : (amt / tags.length);
        tagTotals[key] = (tagTotals[key] || 0) + share;
      });
    });

    var entries = Object.keys(tagTotals)
      .map(function (k) {
        return {
          tag: k,
          amount: Math.round(tagTotals[k]),
          color: S.getTagColor(k)
        };
      })
      .filter(function (x) { return x.amount > 0; })
      .sort(function (a, b) { return b.amount - a.amount; });

    if (entries.length === 0 || grandTotal <= 0) {
      return '<div class="pie-wrap-box"><div style="font-size:12px;font-weight:800;color:var(--ink-sub);">立替経費を除いた支出データがありません（円グラフ）</div></div>';
    }

    var cx = 56;
    var cy = 56;
    var r = 46;
    var currentAngle = -Math.PI / 2;
    var svgPaths = "";

    entries.forEach(function (ent) {
      var ratio = ent.amount / grandTotal;
      var sweep = ratio * Math.PI * 2;
      if (entries.length === 1 || ratio >= 0.9999) {
        svgPaths += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + ent.color + '" />';
      } else {
        var x1 = cx + r * Math.cos(currentAngle);
        var y1 = cy + r * Math.sin(currentAngle);
        var endAngle = currentAngle + sweep;
        var x2 = cx + r * Math.cos(endAngle);
        var y2 = cy + r * Math.sin(endAngle);
        var largeArc = sweep > Math.PI ? 1 : 0;
        svgPaths +=
          '<path d="M ' + cx + ' ' + cy + ' L ' + x1.toFixed(2) + ' ' + y1.toFixed(2) +
          ' A ' + r + ' ' + r + ' 0 ' + largeArc + ' 1 ' + x2.toFixed(2) + ' ' + y2.toFixed(2) +
          ' Z" fill="' + ent.color + '" />';
        currentAngle = endAngle;
      }
    });

    var legendHtml = entries.map(function (ent) {
      var pct = Math.round((ent.amount / grandTotal) * 100);
      return (
        '<div class="pie-legend-item">' +
        '<span class="pie-legend-left"><span class="dot" style="background:' + ent.color + ';"></span><span>' + S.escapeHtml(ent.tag) + ' (' + pct + '%)</span></span>' +
        '<span>' + S.formatYen(ent.amount) + '</span>' +
        '</div>'
      );
    }).join("");

    return (
      '<div class="pie-wrap-box">' +
      '<div style="width:100%;font-size:12px;font-weight:900;color:var(--ink-main);">支出タグ内訳（立替経費除外・計 ' + S.formatYen(grandTotal) + '）</div>' +
      '<div class="pie-chart-row">' +
      '<svg width="112" height="112" viewBox="0 0 112 112" aria-label="支出タグ円グラフ">' + svgPaths + '</svg>' +
      '<div class="pie-legend-list">' + legendHtml + '</div>' +
      '</div>' +
      '</div>'
    );
  }
