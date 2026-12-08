/* 工账 GONGZHANG · 轻量图表（内联 SVG / HTML，零第三方依赖）
   GZ-RB-028 毛利管控：费用构成环形图、成本分布堆叠条、贡献横向条、预算实际柱状、趋势折线。
   约定：
     1) 颜色一律走 tokens.css 的 CSS 变量，不写死色值，深色/高对比模式自动跟随；
     2) 每个图形都带 role="img" 与 <title>，屏幕阅读器可读；
     3) 不使用 i.ic 类名——icons.js 的 hydrate 会替换所有 <i class="ic ics">，图表用 .chart-* 命名；
     4) 空数据统一返回占位，调用方不必判空。
   回滚：删除本文件与 index.html 的引用，毛利页回退为纯数字展示。 */
(function (root) {
  'use strict';
  var GZ = root.GZ = root.GZ || {};
  var CH = GZ.chart = {};

  /* 成本类型配色：与 domain.costTypeLabel 的五个类型一一对应 */
  var TYPE_COLOR = {
    LABOR: 'var(--world-800)',
    MATERIAL: 'var(--world-400)',
    MACHINE: 'var(--warn)',
    SUBCONTRACT: 'var(--accent)',
    OTHER: 'var(--muted-2)'
  };
  /* 成本三段配色：已付 / 未结清 / 未付结算单 */
  var SEG_COLOR = {
    cash: 'var(--ok)',
    unsettled: 'var(--warn)',
    bill: 'var(--accent)'
  };
  var SERIES = ['var(--world-800)', 'var(--world-400)', 'var(--warn)', 'var(--accent)', 'var(--muted-2)'];

  CH.typeColor = function (t) { return TYPE_COLOR[t] || TYPE_COLOR.OTHER; };
  CH.segColor = function (k) { return SEG_COLOR[k] || SERIES[0]; };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(cents) {
    if (GZ.money0) return GZ.money0(cents);
    return String(Math.round((cents || 0) / 100));
  }
  /* 百分比文案：null → —；大于 999% 截断，避免极值撑破布局 */
  function pct(v) {
    if (v == null || !isFinite(v)) return '—';
    var n = Math.abs(v) > 9.995 ? Math.round(v) : Math.round(v * 10) / 10;
    return n + '%';
  }
  CH.pct = pct;

  function empty(text, h) {
    return '<div class="chart-empty" style="min-height:' + (h || 120) + 'px">' + esc(text || '暂无数据') + '</div>';
  }

  /* 金额 + 占比的图例（HTML，配在 SVG 下方；条形与环形共用） */
  function legend(items, total, opts) {
    opts = opts || {};
    if (!items.length) return '';
    return '<ul class="chart-legend">' + items.map(function (i, idx) {
      var color = i.color || TYPE_COLOR[i.key] || SERIES[idx % SERIES.length];
      var share = total ? (i.value / total * 100) : 0;
      return '<li><i class="chart-dot" style="background:' + color + '"></i>' +
        '<span class="chart-lg-lb">' + esc(i.label) + '</span>' +
        '<b class="chart-lg-v num">' + money(i.value) + '</b>' +
        (opts.pct === false ? '' : '<span class="chart-lg-p num">' + pct(share) + '</span>') +
        '</li>';
    }).join('') + '</ul>';
  }
  CH.legend = legend;

  /* ── 环形占比图（费用/成本构成） ──────────────────────────────
     items: [{ label, value, key?, color? }]
     opts:  { size, thick, center: '总额' | '占比' , title } */
  CH.donut = function (items, opts) {
    opts = opts || {};
    var list = (items || []).filter(function (i) { return i && i.value > 0; });
    var total = list.reduce(function (s, i) { return s + i.value; }, 0);
    if (!total) return empty(opts.empty || '暂无占比数据', opts.size || 180);

    var size = opts.size || 168;
    var thick = opts.thick || 22;
    var r = (size - thick) / 2 - 2;
    var c = 2 * Math.PI * r;
    var cx = size / 2, cy = size / 2;
    var offset = 0;
    var segs = list.map(function (i, idx) {
      var frac = i.value / total;
      var len = c * frac;
      var color = i.color || TYPE_COLOR[i.key] || SERIES[idx % SERIES.length];
      var g = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + color + '"' +
        ' stroke-width="' + thick + '" stroke-dasharray="' + len.toFixed(2) + ' ' + Math.max(c - len, 0).toFixed(2) + '"' +
        ' stroke-dashoffset="' + (-offset).toFixed(2) + '"></circle>';
      offset += len;
      return g;
    }).join('');

    var centerTop = opts.center === 'pct' ? '100%' : money(total);
    var centerSub = opts.centerSub || (opts.center === 'pct' ? '合计' : '合计');
    var svg = '<svg class="chart-svg chart-svg--donut" viewBox="0 0 ' + size + ' ' + size + '" width="100%"' +
      ' role="img" aria-label="' + esc(opts.title || '占比图') + '">' +
      '<title>' + esc(opts.title || '占比图') + '</title>' +
      '<g transform="rotate(-90 ' + cx + ' ' + cy + ')">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--line-soft)" stroke-width="' + thick + '"></circle>' +
      segs + '</g>' +
      '<text class="chart-c1" x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle">' + esc(centerTop) + '</text>' +
      '<text class="chart-c2" x="' + cx + '" y="' + (cy + 18) + '" text-anchor="middle">' + esc(centerSub) + '</text>' +
      '</svg>';

    return '<div class="chart chart--donut">' + svg + legend(list, total) + '</div>';
  };

  /* ── 堆叠条（成本构成：已付 / 未结清 / 未付结算单） ─────────────
     parts: [{ key, label, value, color? }]
     opts:  { height, title } */
  CH.stacked = function (parts, opts) {
    opts = opts || {};
    var list = (parts || []).filter(function (p) { return p && p.value > 0; });
    var total = list.reduce(function (s, p) { return s + p.value; }, 0);
    if (!total) return empty(opts.empty || '暂无成本数据', 72);

    var bars = list.map(function (p, idx) {
      var share = p.value / total * 100;
      var color = p.color || SEG_COLOR[p.key] || SERIES[idx % SERIES.length];
      return '<span class="chart-seg" style="width:' + share.toFixed(3) + '%;background:' + color + '"' +
        ' title="' + esc(p.label + ' ' + money(p.value)) + '"></span>';
    }).join('');

    return '<div class="chart chart--stacked">' +
      '<div class="chart-stack" role="img" aria-label="' + esc(opts.title || '成本构成') +
      '：' + esc(list.map(function (p) { return p.label + ' ' + money(p.value); }).join('，')) + '"' +
      ' style="height:' + (opts.height || 14) + 'px">' + bars + '</div>' +
      legend(list, total) + '</div>';
  };

  /* ── 横向条形（毛利贡献，按工序 / 按分包单位） ─────────────────
     items: [{ label, value, sub?, color? }]
     opts:  { max, unit: 'money'|'pct', showValue } */
  CH.bars = function (items, opts) {
    opts = opts || {};
    var list = (items || []).filter(function (i) { return i; });
    if (!list.length) return empty(opts.empty || '暂无贡献数据', 80);
    var max = opts.max;
    if (max == null) {
      max = list.reduce(function (m, i) { return Math.max(m, Math.abs(i.value) || 0); }, 0);
    }
    if (!max) max = 1;
    return '<div class="chart chart--bars">' + list.map(function (i, idx) {
      var w = Math.min(Math.abs(i.value) / max * 100, 100);
      var color = i.color || SERIES[idx % SERIES.length];
      var v = opts.unit === 'pct' ? pct(i.value) : money(i.value);
      return '<div class="chart-bar">' +
        '<span class="chart-bar-lb">' + esc(i.label) + '</span>' +
        '<span class="chart-bar-track"><i style="width:' + w.toFixed(2) + '%;background:' + color + '"></i></span>' +
        '<b class="chart-bar-v num">' + v + '</b>' +
        '</div>' +
        (i.sub ? '<div class="chart-bar-sub">' + esc(i.sub) + '</div>' : '');
    }).join('') + '</div>';
  };

  /* ── 竖向柱状（预算 vs 实际对比） ──────────────────────────────
     cats:   [{ label }]
     series: [{ name, values: [v1, v2, ...], color? }] */
  CH.columns = function (cats, series, opts) {
    opts = opts || {};
    var cs = (cats || []).filter(function (x) { return x; });
    var ss = (series || []).filter(function (s) { return s && s.values && s.values.length; });
    if (!cs.length || !ss.length) return empty(opts.empty || '暂无对比数据', 140);

    var W = opts.width || 320, H = opts.height || 156;
    var padT = 12, padB = 22, padL = 4, padR = 4;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var max = 0;
    ss.forEach(function (s) {
      s.values.forEach(function (v) { max = Math.max(max, Math.abs(v || 0)); });
    });
    if (!max) max = 1;

    var groupW = plotW / cs.length;
    var barW = Math.min(14, (groupW - 8) / Math.max(ss.length, 1));
    var gap = 2;
    var body = '';
    var xt = '';
    cs.forEach(function (c, gi) {
      var gx = padL + groupW * gi;
      var totalW = barW * ss.length + gap * (ss.length - 1);
      var startX = gx + (groupW - totalW) / 2;
      ss.forEach(function (s, si) {
        var v = Math.abs(s.values[gi] || 0);
        var h = Math.max(v / max * plotH, v > 0 ? 2 : 0);
        var x = startX + si * (barW + gap);
        var y = padT + plotH - h;
        var color = s.color || SERIES[si % SERIES.length];
        body += '<rect x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" width="' + barW.toFixed(2) + '"' +
          ' height="' + h.toFixed(2) + '" rx="2" fill="' + color + '"></rect>';
      });
      /* x 轴文字：过密时隔几个显示 */
      var skip = Math.ceil(cs.length / 6);
      if (gi % skip === 0) {
        xt += '<text class="chart-ax" x="' + (gx + groupW / 2).toFixed(2) + '" y="' + (H - 6) + '" text-anchor="middle">' +
          esc(String(c.label).slice(0, 6)) + '</text>';
      }
    });

    var svg = '<svg class="chart-svg chart-svg--cols" viewBox="0 0 ' + W + ' ' + H + '" width="100%"' +
      ' role="img" aria-label="' + esc(opts.title || '对比图') + '">' +
      '<title>' + esc(opts.title || '对比图') + '</title>' +
      '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (W - padR) + '" y2="' + (padT + plotH) + '"' +
      ' stroke="var(--line)" stroke-width="1"></line>' +
      body + xt + '</svg>';

    var lg = '<ul class="chart-legend chart-legend--row">' + ss.map(function (s, si) {
      var color = s.color || SERIES[si % SERIES.length];
      return '<li><i class="chart-dot" style="background:' + color + '"></i><span class="chart-lg-lb">' +
        esc(s.name) + '</span></li>';
    }).join('') + '</ul>';

    return '<div class="chart chart--cols">' + svg + lg + '</div>';
  };

  /* ── 折线（毛利趋势 / 现金流联动） ────────────────────────────
     series: [{ name, points: [{ label, value }], color?, dash? }] */
  CH.line = function (series, opts) {
    opts = opts || {};
    var ss = (series || []).filter(function (s) { return s && s.points && s.points.length; });
    if (!ss.length) return empty(opts.empty || '暂无趋势数据', 140);

    var W = opts.width || 320, H = opts.height || 148;
    var padT = 14, padB = 20, padL = 10, padR = 10;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var n = ss.reduce(function (m, s) { return Math.max(m, s.points.length); }, 0);
    var min = 0, max = 0;
    ss.forEach(function (s) {
      s.points.forEach(function (p) {
        var v = p.value || 0;
        min = Math.min(min, v); max = Math.max(max, v);
      });
    });
    if (max === min) { max = min + 1; }

    function px(i) { return padL + (n <= 1 ? plotW / 2 : plotW * i / (n - 1)); }
    function py(v) { return padT + plotH * (1 - (v - min) / (max - min)); }

    var zeroY = (min < 0 && max > 0) ? py(0) : null;
    var body = '';
    if (zeroY != null) {
      body += '<line x1="' + padL + '" y1="' + zeroY.toFixed(2) + '" x2="' + (W - padR) + '" y2="' + zeroY.toFixed(2) + '"' +
        ' stroke="var(--line)" stroke-width="1" stroke-dasharray="3 3"></line>';
    }
    ss.forEach(function (s, si) {
      var color = s.color || SERIES[si % SERIES.length];
      var pts = s.points.map(function (p, i) { return px(i).toFixed(2) + ',' + py(p.value || 0).toFixed(2); }).join(' ');
      body += '<polyline points="' + pts + '" fill="none" stroke="' + color + '" stroke-width="2"' +
        ' stroke-linejoin="round" stroke-linecap="round"' +
        (s.dash ? ' stroke-dasharray="4 3"' : '') + '></polyline>';
      s.points.forEach(function (p, i) {
        body += '<circle cx="' + px(i).toFixed(2) + '" cy="' + py(p.value || 0).toFixed(2) + '" r="2.2" fill="' + color + '"></circle>';
      });
    });

    var labels = (ss[0].points || []).map(function (p) { return p.label; });
    var xt = '';
    labels.forEach(function (lb, i) {
      if (!lb) return;
      var skip = Math.ceil(labels.length / 5);
      if (i % skip !== 0 && i !== labels.length - 1) return;
      xt += '<text class="chart-ax" x="' + px(i).toFixed(2) + '" y="' + (H - 5) + '" text-anchor="middle">' +
        esc(String(lb).slice(0, 5)) + '</text>';
    });

    var svg = '<svg class="chart-svg chart-svg--line" viewBox="0 0 ' + W + ' ' + H + '" width="100%"' +
      ' role="img" aria-label="' + esc(opts.title || '趋势图') + '">' +
      '<title>' + esc(opts.title || '趋势图') + '</title>' + body + xt + '</svg>';

    var lg = ss.length > 1
      ? '<ul class="chart-legend chart-legend--row">' + ss.map(function (s, si) {
        var color = s.color || SERIES[si % SERIES.length];
        return '<li><i class="chart-dot" style="background:' + color + '"></i><span class="chart-lg-lb">' +
          esc(s.name) + '</span></li>';
      }).join('') + '</ul>'
      : '';

    return '<div class="chart chart--line">' + svg + lg + '</div>';
  };

  /* 一行「标签 + 数值 + 进度条」，用于看板里最轻量的比率展示 */
  CH.gauge = function (label, ratio, text, opts) {
    opts = opts || {};
    var w = Math.max(0, Math.min(ratio == null ? 0 : ratio, 1)) * 100;
    var tone = opts.tone || '';
    return '<div class="chart-gauge">' +
      '<div class="chart-gauge-hd"><span>' + esc(label) + '</span><b class="num">' + esc(text == null ? pct(w) : text) + '</b></div>' +
      '<div class="chart-gauge-track"><i class="' + tone + '" style="width:' + w.toFixed(2) + '%"></i></div>' +
      '</div>';
  };
})(typeof window !== 'undefined' ? window : globalThis);
