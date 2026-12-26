/* 日迹 · 图表：全部用内联 SVG 手绘，无外部依赖 */
window.Charts = (function () {
  'use strict';

  var UID = 0;
  var MONTH_LABELS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
  var WEEK_LABELS = ['一', '二', '三', '四', '五', '六', '日'];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function textOn(hex) {
    var c = String(hex).replace('#', '');
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    var r = parseInt(c.slice(0, 2), 16);
    var g = parseInt(c.slice(2, 4), 16);
    var b = parseInt(c.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 158 ? '#241d15' : '#ffffff';
  }

  function mix(hex, alpha) {
    var c = String(hex).replace('#', '');
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    var r = parseInt(c.slice(0, 2), 16);
    var g = parseInt(c.slice(2, 4), 16);
    var b = parseInt(c.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }

  function emptyCell(isDark) { return isDark ? '#2b241c' : '#ece4d7'; }

  /* ---------- 全年热力图 ---------- */

  function heatmap(entries, year, opts) {
    opts = opts || {};
    var cell = opts.cell || 12;
    var gap = opts.gap || 3;
    var step = cell + gap;
    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    var left = 24;
    var top = 18;

    var first = new Date(year, 0, 1);
    var offset = (first.getDay() + 6) % 7; // 周一为一周起点
    var days = ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0) ? 366 : 365;
    var weeks = Math.ceil((offset + days) / 7);
    var width = left + weeks * step;
    var height = top + 7 * step;

    var todayStr = Store.today();
    var out = [];
    out.push('<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + year + ' 年记录热力图" xmlns="http://www.w3.org/2000/svg">');

    // 月标签
    for (var m = 0; m < 12; m++) {
      var doy = Math.floor((Date.UTC(year, m, 1) - Date.UTC(year, 0, 1)) / 86400000);
      var wk = Math.floor((offset + doy) / 7);
      out.push('<text x="' + (left + wk * step) + '" y="11" font-size="10.5" fill="var(--muted)" letter-spacing=".05em">' + MONTH_LABELS[m] + '</text>');
    }

    // 星期标签
    for (var r = 0; r < 7; r++) {
      if (r === 0 || r === 2 || r === 4) {
        out.push('<text x="0" y="' + (top + r * step + cell * 0.82) + '" font-size="9.5" fill="var(--muted)">' + WEEK_LABELS[r] + '</text>');
      }
    }

    // 日期格子
    for (var i = 0; i < days; i++) {
      var d = new Date(year, 0, 1 + i);
      var ds = year + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
      var col = Math.floor((offset + i) / 7);
      var row = (offset + i) % 7;
      var x = left + col * step;
      var y = top + row * step;
      var e = entries[ds];
      var fill = emptyCell(isDark);
      var tip = ds;
      var opacity = 1;

      if (e && e.mood) {
        var meta = Store.moodMeta(e.mood);
        fill = meta.color;
        tip = ds + ' · ' + meta.label + (e.note ? ' · ' + e.note.slice(0, 24) : '');
      } else if (ds > todayStr) {
        opacity = 0.34;
      } else if (e) {
        fill = isDark ? '#3a3128' : '#e2d6c4';
        tip = ds + ' · 有记录';
      }

      out.push('<rect x="' + x + '" y="' + y + '" width="' + cell + '" height="' + cell + '" rx="2.4" fill="' + fill + '"' +
        (opacity < 1 ? ' opacity="' + opacity + '"' : '') +
        (ds === todayStr ? ' stroke="var(--accent)" stroke-width="1.4"' : '') +
        '><title>' + esc(tip) + '</title></rect>');
    }

    out.push('</svg>');
    return out.join('');
  }

  /* ---------- 趋势折线（心情 / 精力共用） ---------- */

  function lineChart(points, opts) {
    opts = opts || {};
    var width = opts.width || 840;
    var height = opts.height || 230;
    var pad = { l: 30, r: 16, t: 16, b: 30 };
    var iw = width - pad.l - pad.r;
    var ih = height - pad.t - pad.b;
    var min = opts.min != null ? opts.min : 1;
    var max = opts.max != null ? opts.max : 10;
    var color = opts.color || 'var(--accent)';
    var gridValues = opts.gridValues || [1, 4, 7, 10];
    var pointColor = opts.pointColor || function (v) {
      var meta = Store.moodMeta(v);
      return meta ? meta.color : color;
    };
    var n = points.length;

    function xFor(i) { return pad.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw); }
    function yFor(v) { return pad.t + ih - ((v - min) / (max - min)) * ih; }

    var out = [];
    var gid = 'lineGrad' + (++UID);
    out.push('<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="' + color + '" stop-opacity=".28"/>' +
      '<stop offset="100%" stop-color="' + color + '" stop-opacity="0"/></linearGradient></defs>');
    out.push('<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="' + esc(opts.label || '趋势曲线') + '" xmlns="http://www.w3.org/2000/svg">');

    // 水平参考线
    gridValues.forEach(function (v) {
      var y = yFor(v);
      out.push('<line x1="' + pad.l + '" y1="' + y + '" x2="' + (width - pad.r) + '" y2="' + y +
        '" stroke="var(--line)" stroke-dasharray="1 5" stroke-width="1"/>');
      out.push('<text x="' + (pad.l - 8) + '" y="' + (y + 3.5) + '" font-size="9.5" fill="var(--muted)" text-anchor="end">' + v + '</text>');
    });

    // 分段路径（空缺断开）
    var segs = [];
    var cur = [];
    points.forEach(function (p, i) {
      if (p.value == null) {
        if (cur.length) { segs.push(cur); cur = []; }
      } else {
        cur.push({ x: xFor(i), y: yFor(p.value), v: p.value });
      }
    });
    if (cur.length) segs.push(cur);

    segs.forEach(function (seg) {
      if (seg.length >= 2) {
        var d = seg.map(function (p, i) { return (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1); }).join(' ');
        var area = d + ' L' + seg[seg.length - 1].x.toFixed(1) + ' ' + (pad.t + ih) +
          ' L' + seg[0].x.toFixed(1) + ' ' + (pad.t + ih) + ' Z';
        out.push('<path d="' + area + '" fill="url(#' + gid + ')"/>');
        out.push('<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>');
      }
      if (n <= 62) {
        seg.forEach(function (p) {
          out.push('<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="2.8" fill="' + pointColor(p.v) +
            '" stroke="var(--surface)" stroke-width="1.2"/>');
        });
      }
    });

    // X 轴标签
    var idxs = [0, Math.floor((n - 1) / 3), Math.floor(((n - 1) * 2) / 3), n - 1];
    var seen = {};
    idxs.forEach(function (i) {
      if (i < 0 || i >= n || seen[i]) return;
      seen[i] = 1;
      var anchor = i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle');
      out.push('<text x="' + xFor(i).toFixed(1) + '" y="' + (height - 9) + '" font-size="10" fill="var(--muted)" text-anchor="' + anchor + '">' +
        esc(points[i].label || '') + '</text>');
    });

    out.push('</svg>');
    return out.join('');
  }

  function moodLine(points, opts) {
    opts = opts || {};
    return lineChart(points, {
      width: opts.width,
      min: 1, max: 10, gridValues: [1, 4, 7, 10],
      color: 'var(--accent)', label: '心情曲线',
      height: opts.height || (opts.width && opts.width < 480 ? 180 : 230)
    });
  }

  function energyLine(points, opts) {
    opts = opts || {};
    return lineChart(points, {
      width: opts.width,
      min: 1, max: 10, gridValues: [1, 4, 7, 10],
      color: 'var(--green)', label: '精力曲线',
      height: opts.height || (opts.width && opts.width < 480 ? 170 : 200),
      pointColor: function () { return 'var(--green)'; }
    });
  }

  /* ---------- 星期规律 ---------- */

  function weekdayBars(items, opts) {
    opts = opts || {};
    var width = opts.width || 840;
    var height = opts.height || (width < 480 ? 180 : 220);
    var pad = { l: 36, r: 16, t: 26, b: 34 };
    var iw = width - pad.l - pad.r;
    var ih = height - pad.t - pad.b;
    var min = 1, max = 10;
    var slot = iw / Math.max(1, items.length);
    var barW = Math.min(46, slot * 0.5);

    function yFor(v) { return pad.t + ih - ((v - min) / (max - min)) * ih; }

    var out = ['<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="星期规律" xmlns="http://www.w3.org/2000/svg">'];

    [1, 4, 7, 10].forEach(function (v) {
      var y = yFor(v);
      out.push('<line x1="' + pad.l + '" y1="' + y + '" x2="' + (width - pad.r) + '" y2="' + y +
        '" stroke="var(--line-soft)" stroke-dasharray="1 5" stroke-width="1"/>');
      out.push('<text x="' + (pad.l - 9) + '" y="' + (y + 3.5) + '" font-size="9.5" fill="var(--muted)" text-anchor="end">' + v + '</text>');
    });

    items.forEach(function (it, i) {
      var cx = pad.l + slot * i + slot / 2;
      out.push('<text x="' + cx + '" y="' + (height - 10) + '" font-size="11" fill="var(--muted)" text-anchor="middle">' + esc(it.label) + '</text>');
      if (it.avgMood == null) {
        out.push('<rect x="' + (cx - barW / 2) + '" y="' + (pad.t + ih - 3) + '" width="' + barW + '" height="3" rx="1.5" fill="var(--line-soft)"/>');
        return;
      }
      var meta = Store.moodMeta(Math.round(it.avgMood));
      var y = yFor(it.avgMood);
      out.push('<rect x="' + (cx - barW / 2) + '" y="' + y.toFixed(1) + '" width="' + barW + '" height="' + (pad.t + ih - y).toFixed(1) +
        '" rx="' + Math.min(8, barW / 2) + '" fill="' + meta.color + '"><title>' +
        esc(it.label + ' · 平均心情 ' + it.avgMood.toFixed(1) + ' · ' + it.count + ' 天') + '</title></rect>');
      out.push('<text x="' + cx + '" y="' + (y - 8).toFixed(1) + '" font-size="12" font-weight="600" fill="var(--ink-2)" text-anchor="middle">' + it.avgMood.toFixed(1) + '</text>');
    });

    out.push('</svg>');
    return out.join('');
  }

  /* ---------- 环形分布 ---------- */

  function donut(items, opts) {
    opts = opts || {};
    var size = 210;
    var thickness = 26;
    var r = (size - thickness) / 2;
    var c = 2 * Math.PI * r;
    var total = items.reduce(function (s, it) { return s + it.count; }, 0);
    var cx = size / 2, cy = size / 2;

    var out = ['<svg viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="心情分布" xmlns="http://www.w3.org/2000/svg">'];
    out.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="var(--line-soft)" stroke-width="' + thickness + '"/>');

    if (!total) {
      out.push('<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="13" fill="var(--muted)">暂无数据</text>');
    } else {
      var offset = 0;
      items.forEach(function (it) {
        if (!it.count) return;
        var len = (it.count / total) * c;
        out.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + it.color + '" stroke-width="' + thickness +
          '" stroke-dasharray="' + len.toFixed(2) + ' ' + (c - len).toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) +
          '" transform="rotate(-90 ' + cx + ' ' + cy + ')" stroke-linecap="butt"><title>' + esc(it.label + ' ' + it.count + ' 天') + '</title></circle>');
        offset += len;
      });
      out.push('<text x="' + cx + '" y="' + (cy + 2) + '" text-anchor="middle" font-size="26" font-weight="700" fill="var(--ink)">' + total + '</text>');
      out.push('<text x="' + cx + '" y="' + (cy + 21) + '" text-anchor="middle" font-size="10.5" fill="var(--muted)" letter-spacing=".1em">天有记录</text>');
    }
    out.push('</svg>');
    return out.join('');
  }

  /* ---------- 习惯排行 ---------- */

  function habitBars(items, opts) {
    opts = opts || {};
    var width = opts.width || 840;
    var rowH = 42;
    var labelW = width < 480 ? 74 : 92;
    var valueW = width < 480 ? 46 : 54;
    var barMax = width - labelW - valueW - 10;
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([1]));
    var height = Math.max(60, items.length * rowH + 10);

    var out = ['<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="习惯完成次数" xmlns="http://www.w3.org/2000/svg">'];
    items.forEach(function (it, i) {
      var y = i * rowH + 12;
      var w = Math.max(0, (it.value / max) * barMax);
      out.push('<text x="0" y="' + (y + 12) + '" font-size="12.5" fill="var(--ink-2)">' + esc(it.label) + '</text>');
      out.push('<rect x="' + labelW + '" y="' + (y + 2) + '" width="' + barMax + '" height="14" rx="7" fill="var(--line-soft)"/>');
      if (w > 0) {
        out.push('<rect x="' + labelW + '" y="' + (y + 2) + '" width="' + w.toFixed(1) + '" height="14" rx="7" fill="var(--green)" opacity=".82"><title>' +
          esc(it.label + ' ' + it.value + ' 次') + '</title></rect>');
      }
      out.push('<text x="' + (width - 4) + '" y="' + (y + 14) + '" font-size="12" fill="var(--muted)" text-anchor="end">' + it.value + ' 次</text>');
    });
    if (!items.length) {
      out.push('<text x="' + width / 2 + '" y="40" text-anchor="middle" font-size="13" fill="var(--muted)">还没有设置习惯</text>');
    }
    out.push('</svg>');
    return out.join('');
  }

  /* ---------- 月度柱状 ---------- */

  function monthBars(months, opts) {
    opts = opts || {};
    var width = opts.width || 840;
    var height = opts.height || (width < 480 ? 200 : 240);
    var pad = { l: 26, r: 12, t: 18, b: 28 };
    var iw = width - pad.l - pad.r;
    var ih = height - pad.t - pad.b;
    var min = 0, max = 10;
    var slot = iw / Math.max(1, months.length);
    var barW = Math.min(40, slot * 0.52);

    function yFor(v) { return pad.t + ih - ((v - min) / (max - min)) * ih; }

    var out = ['<svg viewBox="0 0 ' + width + ' ' + height + '" role="img" aria-label="月度心情" xmlns="http://www.w3.org/2000/svg">'];
    [0, 5, 10].forEach(function (v) {
      var y = yFor(v);
      out.push('<line x1="' + pad.l + '" y1="' + y + '" x2="' + (width - pad.r) + '" y2="' + y +
        '" stroke="var(--line-soft)" stroke-width="1"/>');
      out.push('<text x="' + (pad.l - 7) + '" y="' + (y + 3.5) + '" font-size="9.5" fill="var(--muted)" text-anchor="end">' + v + '</text>');
    });

    months.forEach(function (m, i) {
      var monthNo = m.month || (i + 1);
      var cx = pad.l + slot * i + slot / 2;
      var label = '<text x="' + cx + '" y="' + (height - 9) + '" font-size="9.5" fill="var(--muted)" text-anchor="middle">' + monthNo + '</text>';
      if (m.avg == null) {
        out.push('<rect x="' + (cx - barW / 2) + '" y="' + (pad.t + ih - 4) + '" width="' + barW + '" height="4" rx="2" fill="var(--line-soft)"/>');
      } else {
        var y = yFor(m.avg);
        var meta = Store.moodMeta(Math.round(m.avg));
        out.push('<rect x="' + (cx - barW / 2) + '" y="' + y.toFixed(1) + '" width="' + barW + '" height="' + (pad.t + ih - y).toFixed(1) +
          '" rx="' + Math.min(6, barW / 2) + '" fill="' + meta.color + '"><title>' + esc(monthNo + '月 · 平均 ' + m.avg.toFixed(1) + ' · ' + m.count + ' 天') + '</title></rect>');
        out.push('<text x="' + cx + '" y="' + (y - 6).toFixed(1) + '" font-size="10" fill="var(--muted)" text-anchor="middle">' + m.avg.toFixed(1) + '</text>');
      }
      out.push(label);
    });

    out.push('</svg>');
    return out.join('');
  }

  return {
    esc: esc,
    textOn: textOn,
    heatmap: heatmap,
    moodLine: moodLine,
    energyLine: energyLine,
    weekdayBars: weekdayBars,
    donut: donut,
    habitBars: habitBars,
    monthBars: monthBars
  };
})();
