/* 日迹 · 年度报告分享卡片（Canvas → PNG，1080 × 1350） */
window.Share = (function () {
  'use strict';

  var W = 1080, H = 1350;
  var FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif';

  function hexA(hex, a) {
    var c = String(hex).replace('#', '');
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    return 'rgba(' + parseInt(c.slice(0, 2), 16) + ',' + parseInt(c.slice(2, 4), 16) + ',' +
      parseInt(c.slice(4, 6), 16) + ',' + a + ')';
  }

  function rr(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function setFont(ctx, weight, size) {
    ctx.font = weight + ' ' + size + 'px ' + FONT;
  }

  function moodColor(v) {
    var meta = Store.moodMeta(v);
    return meta ? meta.color : '#cfc4b4';
  }

  function exportYearReport(d) {
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    /* 背景 */
    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#f9f4ea');
    bg.addColorStop(0.55, '#f4ede0');
    bg.addColorStop(1, '#efe6d6');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    var glow = ctx.createRadialGradient(950, 90, 10, 950, 90, 520);
    glow.addColorStop(0, 'rgba(226,100,63,.20)');
    glow.addColorStop(1, 'rgba(226,100,63,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    var glow2 = ctx.createRadialGradient(80, 1280, 10, 80, 1280, 460);
    glow2.addColorStop(0, 'rgba(63,125,110,.16)');
    glow2.addColorStop(1, 'rgba(63,125,110,0)');
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, W, H);

    /* 卡片面板 */
    var px = 40, py = 40, pw = W - 80, ph = H - 80;
    ctx.save();
    ctx.shadowColor = 'rgba(70,52,32,.18)';
    ctx.shadowBlur = 48;
    ctx.shadowOffsetY = 18;
    rr(ctx, px, py, pw, ph, 34);
    ctx.fillStyle = '#fffdf8';
    ctx.fill();
    ctx.restore();

    var x = 104;
    var cw = W - 208;

    /* 顶部标签 */
    ctx.fillStyle = '#b0a293';
    setFont(ctx, '600', 19);
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('DAYTRACE · ANNUAL REPORT', x, 128);

    /* 年份 */
    ctx.fillStyle = '#221d17';
    setFont(ctx, '700', 118);
    ctx.fillText(String(d.year), x - 4, 250);

    /* 署名 */
    setFont(ctx, '400', 24);
    ctx.fillStyle = '#6f6559';
    var who = (d.name ? d.name : '我') + '的这一年，每一个格子里都有一天';
    ctx.fillText(who, x, 300);

    /* 分割线 */
    ctx.strokeStyle = '#e6dbc9';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 6]);
    ctx.beginPath();
    ctx.moveTo(x, 332);
    ctx.lineTo(x + cw, 332);
    ctx.stroke();
    ctx.setLineDash([]);

    /* 三个大数字 */
    var stats = [
      { n: d.recorded, unit: '天', t: '记录天数' },
      { n: d.longest, unit: '天', t: '最长连续' },
      { n: d.avgMood == null ? '—' : d.avgMood.toFixed(1), unit: d.avgMood == null ? '' : '/10', t: '平均心情' }
    ];
    var colX = [x, x + 288, x + 576];
    stats.forEach(function (s, i) {
      ctx.fillStyle = '#221d17';
      setFont(ctx, '700', 56);
      var val = String(s.n);
      ctx.fillText(val, colX[i], 412);
      var vw = ctx.measureText(val).width;
      if (s.unit) {
        setFont(ctx, '500', 17);
        ctx.fillStyle = '#8b8175';
        ctx.fillText(s.unit, colX[i] + vw + 6, 412);
      }
      setFont(ctx, '400', 17);
      ctx.fillStyle = '#8b8175';
      ctx.fillText(s.t, colX[i], 442);
    });

    /* 热力图 */
    setFont(ctx, '600', 19);
    ctx.fillStyle = '#3a332b';
    ctx.fillText('全年热力图', x, 508);
    setFont(ctx, '400', 15);
    ctx.fillStyle = '#a3968a';
    ctx.fillText('颜色越暖，那天的心情越好', x + 120, 508);

    var first = new Date(d.year, 0, 1);
    var offset = (first.getDay() + 6) % 7;
    var days = ((d.year % 4 === 0 && d.year % 100 !== 0) || d.year % 400 === 0) ? 366 : 365;
    var weeks = Math.ceil((offset + days) / 7);
    var gridTop = 528;
    var gridLeft = x + 28;
    var avail = cw - 28;
    var gap = 3;
    var step = avail / weeks;
    var cell = Math.max(6, Math.floor(step - gap));
    if (cell + gap > step) cell = step - gap;
    var usedW = weeks * step;

    var todayStr = Store.today();
    for (var i = 0; i < days; i++) {
      var dt = new Date(d.year, 0, 1 + i);
      var ds = d.year + '-' + ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2);
      var col = Math.floor((offset + i) / 7);
      var row = (offset + i) % 7;
      var cx = gridLeft + col * step + (step - cell) / 2;
      var cy = gridTop + row * (cell + gap);
      var e = d.entries[ds];
      if (e && e.mood) {
        ctx.fillStyle = moodColor(e.mood);
      } else if (ds > todayStr) {
        ctx.fillStyle = 'rgba(233,224,210,.45)';
      } else {
        ctx.fillStyle = '#ece2d2';
      }
      rr(ctx, cx, cy, cell, cell, 2.4);
      ctx.fill();
    }

    /* 月份标签 */
    setFont(ctx, '400', 11);
    ctx.fillStyle = '#b0a293';
    for (var m = 0; m < 12; m++) {
      var doy = Math.floor((Date.UTC(d.year, m, 1) - Date.UTC(d.year, 0, 1)) / 86400000);
      var wk = Math.floor((offset + doy) / 7);
      ctx.fillText((m + 1) + '月', gridLeft + wk * step, gridTop - 10);
    }

    /* 心情曲线 */
    var curveTop = 690;
    setFont(ctx, '600', 19);
    ctx.fillStyle = '#3a332b';
    ctx.fillText('心情曲线', x, curveTop + 6);

    var cTop = curveTop + 34;
    var cH = 170;
    var cW = cw;

    [1, 4, 7, 10].forEach(function (v) {
      var yy = cTop + cH - ((v - 1) / 9) * cH;
      ctx.strokeStyle = '#eee3d3';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 6]);
      ctx.beginPath();
      ctx.moveTo(x, yy);
      ctx.lineTo(x + cW, yy);
      ctx.stroke();
      ctx.setLineDash([]);
      setFont(ctx, '400', 11);
      ctx.fillStyle = '#b3a698';
      ctx.fillText(String(v), x - 16, yy + 4);
    });

    var xs = function (idx) { return x + (idx / Math.max(1, days - 1)) * cW; };
    var ys = function (v) { return cTop + cH - ((v - 1) / 9) * cH; };

    var segments = [], seg = [];
    for (var k = 0; k < days; k++) {
      var dk = new Date(d.year, 0, 1 + k);
      var sk = d.year + '-' + ('0' + (dk.getMonth() + 1)).slice(-2) + '-' + ('0' + dk.getDate()).slice(-2);
      var ek = d.entries[sk];
      if (!ek || !ek.mood) {
        if (seg.length) { segments.push(seg); seg = []; }
      } else {
        seg.push({ x: xs(k), y: ys(ek.mood) });
      }
    }
    if (seg.length) segments.push(seg);

    segments.forEach(function (s) {
      if (s.length < 2) return;
      var linePath = new Path2D();
      s.forEach(function (p, idx) { idx ? linePath.lineTo(p.x, p.y) : linePath.moveTo(p.x, p.y); });

      var area = new Path2D(linePath);
      area.lineTo(s[s.length - 1].x, cTop + cH);
      area.lineTo(s[0].x, cTop + cH);
      area.closePath();
      var grad = ctx.createLinearGradient(0, cTop, 0, cTop + cH);
      grad.addColorStop(0, 'rgba(226,100,63,.22)');
      grad.addColorStop(1, 'rgba(226,100,63,0)');
      ctx.fillStyle = grad;
      ctx.fill(area);

      ctx.strokeStyle = '#e2643f';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke(linePath);
    });

    /* 底部三件事 */
    var factTop = 1000;
    ctx.strokeStyle = '#e6dbc9';
    ctx.beginPath();
    ctx.moveTo(x, factTop - 38);
    ctx.lineTo(x + cw, factTop - 38);
    ctx.stroke();

    var facts = [
      { t: '最常出现的心情', v: d.dominant ? (d.dominant.emoji + '  ' + d.dominant.label) : '—' },
      { t: '最坚持的习惯', v: d.topHabit ? (d.topHabit.label + ' · ' + d.topHabit.value + ' 次') : '—' },
      { t: '最常标记的词', v: d.topTag ? ('#' + d.topTag.label) : '—' }
    ];
    facts.forEach(function (f, i) {
      setFont(ctx, '400', 15);
      ctx.fillStyle = '#a3968a';
      ctx.fillText(f.t, colX[i], factTop);
      setFont(ctx, '600', 24);
      ctx.fillStyle = '#2b241c';
      ctx.fillText(f.v, colX[i], factTop + 36);
    });

    /* 底部签名 */
    var footY = H - 78;
    setFont(ctx, '400', 15);
    ctx.fillStyle = '#b0a293';
    ctx.fillText('这一年，有 ' + d.noteCount + ' 天留下了文字。', x, footY);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#a3968a';
    ctx.fillText('每一天都算数 · 日迹', x + cw, footY);
    ctx.textAlign = 'left';

    /* 下载 */
    var filename = '日迹-' + d.year + '-年度报告.png';
    canvas.toBlob(function (blob) {
      if (!blob) return;
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 1200);
    }, 'image/png');

    return filename;
  }

  return { exportYearReport: exportYearReport };
})();
