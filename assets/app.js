/* 日迹 · 应用：路由 / 页面渲染 / 交互 */
(function () {
  'use strict';

  var S = window.Store;
  var C = window.Charts;

  var view = document.getElementById('view');
  var toastEl = document.getElementById('toast');
  var ROUTES = ['today', 'calendar', 'stats', 'report', 'settings'];

  var currentDate = S.today();
  var calYear = latestRecordedYear();
  var statsRange = 30;
  var recapPeriod = 'week';
  var reportYear = latestRecordedYear();
  var moreOpen = false;
  var noteTimer = null;
  var savedTimer = null;
  var toastTimer = null;

  var SCALE_META = [
    { key: 'sleep', label: '睡眠质量', low: '很差', high: '很好', color: '#7c8fb0' },
    { key: 'focus', label: '专注程度', low: '涣散', high: '专注', color: '#e2a05c' },
    { key: 'social', label: '社交能量', low: '消耗', high: '充电', color: '#c07a9e' },
    { key: 'efficiency', label: '效率评分', low: '低效', high: '高效', color: '#3f7d6e' }
  ];

  var EXTRA_META = [
    { key: 'avgSleep', label: '睡眠', color: '#7c8fb0' },
    { key: 'avgFocus', label: '专注', color: '#e2a05c' },
    { key: 'avgSocial', label: '社交', color: '#c07a9e' },
    { key: 'avgEfficiency', label: '效率', color: '#3f7d6e' }
  ];

  /* ---------- 基础 ---------- */

  function esc(s) { return C.esc(s); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function el(id) { return document.getElementById(id); }

  function latestRecordedYear() {
    var keys = Object.keys(S.getState().entries);
    var max = 0;
    keys.forEach(function (k) {
      var y = Number(k.slice(0, 4));
      if (y > max) max = y;
    });
    return max || new Date().getFullYear();
  }

  function elapsedDaysInYear(year) {
    var now = new Date();
    if (year !== now.getFullYear()) {
      return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
    }
    var start = Date.UTC(year, 0, 1);
    var today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.floor((today - start) / 86400000) + 1;
  }

  function hasMonthEntry(year, m0) {
    var prefix = year + '-' + pad(m0 + 1);
    return Object.keys(S.getState().entries).some(function (k) {
      return k.indexOf(prefix) === 0;
    });
  }

  // 让图表的 viewBox 宽度贴近实际显示宽度，手机上文字才不会被缩得看不清
  function chartWidth() {
    var w = window.innerWidth || document.documentElement.clientWidth || 360;
    if (w <= 900) return Math.max(260, w - 68);
    var side = Math.min(60, Math.max(22, w * 0.04));
    return Math.max(520, Math.min(840, w - 232 - side * 2 - 52));
  }

  /* ---------- 更多记录 ---------- */

  function scoreButtonsHTML(field, value) {
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(function (v) {
      var on = value === v;
      return '<button class="scale-btn' + (on ? ' selected' : '') + '" data-action="set-scale" data-field="' + field +
        '" data-value="' + v + '" aria-pressed="' + on + '">' + v + '</button>';
    }).join('');
  }

  function scaleRowHTML(meta, value) {
    return '<div class="metric-row">' +
      '<div class="metric-label"><strong>' + meta.label + '</strong><span>' + meta.low + ' — ' + meta.high + '</span></div>' +
      '<div class="scale-row">' + scoreButtonsHTML(meta.key, value) + '</div>' +
      '</div>';
  }

  function weatherRowHTML(value) {
    var btns = S.WEATHERS.map(function (w) {
      var on = value === w.id;
      return '<button class="weather-btn' + (on ? ' selected' : '') + '" data-action="set-weather" data-weather="' + w.id +
        '" aria-pressed="' + on + '" title="' + w.label + '">' + w.emoji + '<span>' + w.label + '</span></button>';
    }).join('');
    return '<div class="metric-row">' +
      '<div class="metric-label"><strong>天气</strong><span>当天的天气</span></div>' +
      '<div class="weather-row">' + btns + '</div>' +
      '</div>';
  }

  function mealRowHTML(meals) {
    meals = meals || {};
    var btns = S.MEALS.map(function (m) {
      var on = !!meals[m.id];
      return '<button class="weather-btn meal-btn' + (on ? ' selected' : '') + '" data-action="toggle-meal" data-meal="' + m.id +
        '" aria-pressed="' + on + '"><span class="meal-check">✓</span>' + m.label + '</button>';
    }).join('');
    return '<div class="metric-row">' +
      '<div class="metric-label"><strong>饮食打卡</strong><span>吃了什么、喝了什么</span></div>' +
      '<div class="weather-row">' + btns + '</div>' +
      '</div>';
  }

  function extraSummary(e) {
    e = e || {};
    var parts = [];
    var w = S.weatherMeta(e.weather);
    if (w) parts.push(w.emoji + ' ' + w.label);
    var mc = 0;
    if (e.meals) S.MEALS.forEach(function (m) { if (e.meals[m.id]) mc++; });
    if (mc) parts.push('饮食 ' + mc + '/' + S.MEALS.length);
    if (e.sleep) parts.push('睡眠 ' + e.sleep);
    if (e.focus) parts.push('专注 ' + e.focus);
    if (e.social) parts.push('社交 ' + e.social);
    if (e.efficiency) parts.push('效率 ' + e.efficiency);
    return parts.length ? parts.join(' · ') : '睡眠、天气、专注、社交、效率、饮食';
  }

  function updateMoreSummary() {
    var node = document.querySelector('.more-summary');
    if (node) node.textContent = extraSummary(S.getEntry(currentDate));
  }

  function moreCardHTML(e) {
    e = e || {};
    return '<div class="card more-card">' +
      '<button class="more-head" data-action="toggle-more" aria-expanded="' + moreOpen + '">' +
        '<span class="more-title">更多记录</span>' +
        '<span class="more-summary">' + esc(extraSummary(e)) + '</span>' +
        '<span class="more-arrow' + (moreOpen ? ' open' : '') + '">▾</span>' +
      '</button>' +
      '<div class="more-body"' + (moreOpen ? '' : ' hidden') + '>' +
        scaleRowHTML(SCALE_META[0], e.sleep) +
        weatherRowHTML(e.weather) +
        SCALE_META.slice(1).map(function (m) { return scaleRowHTML(m, e[m.key]); }).join('') +
        mealRowHTML(e.meals) +
      '</div>' +
      '</div>';
  }

  function metricListHTML(sum) {
    var rows = EXTRA_META.map(function (m) {
      var v = sum[m.key];
      var pct = v == null ? 0 : Math.max(3, ((v - 1) / 9) * 100);
      return '<div class="metric-line">' +
        '<span class="ml-k">' + m.label + '</span>' +
        '<span class="ml-track"><i style="width:' + pct.toFixed(1) + '%;background:' + m.color + '"></i></span>' +
        '<b class="ml-v">' + (v == null ? '—' : v.toFixed(1)) + '</b>' +
        '</div>';
    }).join('');
    return '<div class="metric-list">' + rows + '</div>';
  }

  function weatherStatsHTML(weathers) {
    var items = weathers.filter(function (w) { return w.count; });
    if (!items.length) return '';
    return '<div class="weather-pills">' + items.map(function (w) {
      return '<span class="weather-pill">' + w.emoji + ' ' + w.label + '<b>' + w.count + '</b></span>';
    }).join('') + '</div>';
  }

  function mealStatsHTML(meals, recorded) {
    if (!meals || !recorded) return '';
    var rows = meals.map(function (m) {
      var pct = Math.round((m.count / recorded) * 100);
      return '<div class="meal-line">' +
        '<span class="ml-k">' + m.label + '</span>' +
        '<span class="ml-track"><i style="width:' + pct + '%"></i></span>' +
        '<b class="ml-v">' + m.count + ' 天</b>' +
        '</div>';
    }).join('');
    return '<div class="meal-lines">' + rows + '</div>';
  }

  function moodPickerHTML(value) {
    var has = value != null;
    var v = has ? value : 6;
    var meta = S.moodMeta(v) || S.MOODS[2];
    return '<div class="mood-picker' + (has ? '' : ' is-empty') + '">' +
      '<div class="mood-current">' +
        '<span class="mood-face' + (has ? '' : ' empty') + '">' + (has ? meta.emoji : '·') + '</span>' +
        '<span class="mood-label">' + (has ? v + ' · ' + meta.label : '未记录') + '</span>' +
      '</div>' +
      '<div class="mood-control">' +
        '<input class="mood-slider" type="range" min="1" max="10" step="1" value="' + v + '" aria-label="心情 1 到 10 分">' +
        '<div class="mood-ends"><span>1 低落</span><span>10 很好</span></div>' +
      '</div>' +
      '<button class="mood-clear' + (has ? '' : ' is-hidden') + '" data-action="clear-mood">清除</button>' +
      '</div>';
  }

  function updateMoodUI(value) {
    var v = Number(value);
    var meta = S.moodMeta(v) || S.MOODS[2];
    var face = document.querySelector('.mood-face');
    var label = document.querySelector('.mood-label');
    var clear = document.querySelector('.mood-clear');
    var picker = document.querySelector('.mood-picker');
    if (face) { face.textContent = meta.emoji; face.classList.remove('empty'); }
    if (label) label.textContent = v + ' · ' + meta.label;
    if (clear) clear.classList.remove('is-hidden');
    if (picker) picker.classList.remove('is-empty');
  }

  function clearMoodUI() {
    var face = document.querySelector('.mood-face');
    var label = document.querySelector('.mood-label');
    var clear = document.querySelector('.mood-clear');
    var slider = document.querySelector('.mood-slider');
    var picker = document.querySelector('.mood-picker');
    if (face) { face.textContent = '·'; face.classList.add('empty'); }
    if (label) label.textContent = '未记录';
    if (clear) clear.classList.add('is-hidden');
    if (slider) slider.value = 6;
    if (picker) picker.classList.add('is-empty');
  }

  function recapCardHTML() {
    var r = S.periodRecap(recapPeriod);
    var isWeek = recapPeriod === 'week';
    var label = isWeek ? '本周回顾' : '本月回顾';
    var rangeText = S.monthDayCN(r.start) + ' — ' + S.monthDayCN(r.end);
    var toggle = '<div class="segmented compact">' +
      '<button class="seg-btn' + (isWeek ? ' active' : '') + '" data-action="recap-period" data-period="week">本周</button>' +
      '<button class="seg-btn' + (!isWeek ? ' active' : '') + '" data-action="recap-period" data-period="month">本月</button>' +
      '</div>';

    var body;
    if (!r.recorded) {
      body = '<div class="chart-empty" style="margin-bottom:0">' + (isWeek ? '这一周' : '这个月') + '还没有记录，从今天开始吧</div>';
    } else {
      body =
        '<div class="recap-hero">' +
          '<div><b>' + r.recorded + '</b><span>天有记录</span></div>' +
          '<div><b>' + (r.avgMood == null ? '—' : r.avgMood.toFixed(1)) + '</b><span>平均心情 / 10</span></div>' +
          '<div><b>' + (r.avgEnergy == null ? '—' : r.avgEnergy.toFixed(1)) + '</b><span>平均精力 / 10</span></div>' +
        '</div>' +
        (r.best ? '<p class="recap-line"><span>最好的一天</span>' + S.monthDayCN(r.best.date) +
          ' · 心情 ' + r.best.mood + (r.best.energy ? ' · 精力 ' + r.best.energy : '') + '</p>' : '') +
        (r.worst && (!r.best || r.worst.date !== r.best.date) ? '<p class="recap-line"><span>最需要照顾</span>' +
          S.monthDayCN(r.worst.date) + ' · 心情 ' + r.worst.mood + '</p>' : '') +
        (r.topHabit ? '<p class="recap-line"><span>做得最多</span>' + esc(r.topHabit.label) + ' · ' + r.topHabit.value + ' 次</p>' : '') +
        (r.topWeather ? '<p class="recap-line"><span>天气</span>' + r.topWeather.emoji + ' ' + r.topWeather.label + ' ' + r.topWeather.count + ' 天</p>' : '') +
        (r.coffee ? '<p class="recap-line"><span>咖啡</span>' + r.coffee + ' 天</p>' : '') +
        (r.noteCount ? '<p class="recap-line"><span>写下文字</span>' + r.noteCount + ' 天</p>' : '') +
        (r.moodDelta != null && Math.abs(r.moodDelta) >= 0.05
          ? '<p class="recap-compare">比' + (isWeek ? '上周' : '上月') + (r.moodDelta >= 0 ? '高 ' : '低 ') +
            Math.abs(r.moodDelta).toFixed(1) + ' 分</p>'
          : '');
    }

    return '<div class="card recap-card">' +
      '<div class="card-head"><h2>' + label + '</h2>' + toggle + '</div>' +
      '<p class="recap-range">' + rangeText + '</p>' +
      body +
      '</div>';
  }

  function insightsCardHTML(s) {
    var list = S.insights(s.dates);
    var rangeLabel = statsRange === 365 ? '今年' : '近 ' + statsRange + ' 天';
    var body = list.length
      ? '<div class="insight-list">' + list.map(function (i) {
          return '<div class="insight-item"><span class="insight-dot"></span><div><p>' + esc(i.text) +
            '</p><span>' + esc(i.note) + '</span></div></div>';
        }).join('') + '</div>' +
        '<p class="insight-note">只是同期数据的对照，不代表因果。</p>'
      : '<div class="chart-empty" style="margin-bottom:0">再多记几天，就能看出睡眠、天气、习惯和心情之间的关系</div>';
    return '<div class="card insights-card">' +
      '<div class="card-head"><h2>情绪关联</h2><span class="hint">' + rangeLabel + '</span></div>' +
      body +
      '</div>';
  }

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
  }

  function flashSaved() {
    var node = el('saveState');
    if (!node) return;
    var t = new Date();
    node.textContent = '已保存 · ' + pad(t.getHours()) + ':' + pad(t.getMinutes());
    node.classList.add('saved');
    clearTimeout(savedTimer);
    savedTimer = setTimeout(function () {
      if (node) node.classList.remove('saved');
    }, 1800);
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', S.getSettings().theme);
  }

  function readRoute() {
    var h = location.hash.replace(/^#\/?/, '');
    return ROUTES.indexOf(h) >= 0 ? h : 'today';
  }

  function go(route) {
    if (location.hash === '#/' + route) render();
    else location.hash = '#/' + route;
  }

  /* ---------- 路由 ---------- */

  function render() {
    var route = readRoute();
    document.querySelectorAll('.nav-item').forEach(function (n) {
      var on = n.getAttribute('data-route') === route;
      n.classList.toggle('active', on);
    });
    if (route === 'today') renderToday();
    else if (route === 'calendar') renderCalendar();
    else if (route === 'stats') renderStats();
    else if (route === 'report') renderReport();
    else renderSettings();
    window.scrollTo(0, 0);
  }

  /* ---------- 今天 ---------- */

  function renderToday() {
    if (S.isFuture(currentDate)) currentDate = S.today();
    var date = currentDate;
    var isToday = date === S.today();
    var e = S.getEntry(date) || {};
    var habits = S.getSettings().habits;
    var checked = e.habits || [];
    var streak = S.currentStreak();

    var moodHTML = moodPickerHTML(e.mood);

    var energyHTML = scoreButtonsHTML('energy', e.energy);

    var habitHTML = habits.length ? habits.map(function (h) {
      var on = checked.indexOf(h.id) >= 0;
      return '<button class="chip' + (on ? ' selected' : '') + '" data-action="toggle-habit" data-habit="' + esc(h.id) +
        '" aria-pressed="' + on + '"><span class="dot">✓</span>' + esc(h.name) + '</button>';
    }).join('') : '<p class="empty-inline">还没有习惯，去<a href="#/settings">设置</a>里添加几个。</p>';

    var tags = e.tags || [];
    var memories = S.onThisDay(date);

    view.innerHTML =
      '<section class="view">' +
        '<header class="page-head">' +
          '<div>' +
            '<p class="eyebrow">' + (isToday ? 'TODAY' : 'BACKFILL') + '</p>' +
            '<h1>' + (isToday ? '今天，留下一点痕迹' : '补记 ' + S.monthDayCN(date)) + '</h1>' +
            '<p class="sub">' + (isToday
              ? '连续记录 ' + streak + ' 天 · 一共 ' + S.entryCount() + ' 天'
              : S.weekdayCN(date) + ' · ' + date) + '</p>' +
          '</div>' +
          '<div class="head-tools">' +
            (isToday ? '' : '<button class="today-back" data-action="day-today">回到今天</button>') +
            '<div class="date-nav">' +
              '<button class="icon-btn" data-action="day-prev" aria-label="前一天">‹</button>' +
              '<div class="date-display"><strong>' + S.monthDayCN(date) + '</strong><span>' +
                S.weekdayCN(date) + ' · ' + date.slice(0, 4) + '</span></div>' +
              '<button class="icon-btn" data-action="day-next" aria-label="后一天"' +
                (isToday ? ' disabled' : '') + '>›</button>' +
            '</div>' +
          '</div>' +
        '</header>' +

        '<div class="stack">' +

          '<div class="card">' +
            '<div class="card-head"><h2>今天的心情</h2><span class="hint">拖动选择 1 — 10</span></div>' +
            moodHTML +
          '</div>' +

          '<div class="grid-2">' +
            '<div class="card">' +
              '<div class="card-head"><h2>精力状态</h2><span class="hint">1 — 10</span></div>' +
              '<div class="scale-row energy-scale">' + energyHTML + '</div>' +
            '</div>' +
            '<div class="card">' +
              '<div class="card-head"><h2>做到了什么</h2><span class="hint">' + checked.length + ' / ' + habits.length +
                ' · <a class="hint-link" href="#/settings">管理</a></span></div>' +
              '<div class="chips">' + habitHTML + '</div>' +
            '</div>' +
          '</div>' +

          moreCardHTML(e) +

          '<div class="card">' +
            '<div class="card-head"><h2>写点什么</h2><span class="save-state" id="saveState">内容自动保存在本机</span></div>' +
            '<label class="field-label" for="noteInput">今天发生了什么</label>' +
            '<textarea class="note-input" id="noteInput" maxlength="2000" placeholder="哪怕只有一句话：今天最想记住的瞬间、一个念头、一件没做完的事……">' + esc(e.note || '') + '</textarea>' +
            '<div style="height:14px"></div>' +
            '<label class="field-label" for="tagsInput">标签（用逗号分隔）</label>' +
            '<input class="text-input" id="tagsInput" type="text" placeholder="工作，阅读，朋友" value="' + esc(tags.join('，')) + '">' +
            '<div class="tag-preview" id="tagPreview">' + tagPreviewHTML(tags) + '</div>' +
          '</div>' +

          (memories.length ?
            '<div class="card">' +
              '<div class="card-head"><h2>往年今日</h2><span class="hint">' + S.monthDayCN(date) + ' · 点开可以补记</span></div>' +
              '<div class="memories">' + memories.map(function (m) {
                var mm = m.entry.mood ? S.moodMeta(m.entry.mood) : null;
                return '<button class="memory-row" data-action="go-day" data-date="' + m.date + '">' +
                  '<span class="m-year">' + m.date.slice(0, 4) + '</span>' +
                  '<span class="m-emoji">' + (mm ? mm.emoji : '·') + '</span>' +
                  '<span class="m-body"><strong>' + (mm ? mm.label : '有记录') + '</strong>' +
                    (m.entry.note ? '<p>' + esc(m.entry.note) + '</p>' : '') +
                  '</span>' +
                  '<span class="m-go">›</span>' +
                '</button>';
              }).join('') + '</div>' +
            '</div>' : '') +

          '<div class="today-foot">' +
            '<span class="hint">' + (e.updatedAt ? '上次修改 ' + new Date(e.updatedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '这一天还没有记录') + '</span>' +
            (e.date ? '<button class="btn btn-ghost" data-action="delete-day">删除这天的记录</button>' : '<span></span>') +
          '</div>' +

        '</div>' +
      '</section>';
  }

  function tagPreviewHTML(tags) {
    if (!tags.length) return '';
    return tags.map(function (t) { return '<span class="tag-pill">#' + esc(t) + '</span>'; }).join('');
  }

  /* ---------- 日历 ---------- */

  function renderCalendar() {
    var year = calYear;
    var dates = S.datesInYear(year);
    var nowYear = new Date().getFullYear();
    var todayStr = S.today();
    var recordedMonths = [];
    var mi;
    for (mi = 0; mi < 12; mi++) if (hasMonthEntry(year, mi)) recordedMonths.push(mi);

    var monthsToShow = recordedMonths.slice();
    if (year === nowYear && monthsToShow.indexOf(new Date().getMonth()) < 0) {
      monthsToShow.push(new Date().getMonth());
    }
    monthsToShow.sort(function (a, b) { return a - b; });

    var hiddenMonths = 12 - monthsToShow.length;
    var coverage = dates.length ? Math.round((dates.length / elapsedDaysInYear(year)) * 100) : 0;

    var content;
    if (!dates.length) {
      content = '<div class="card empty-year">' +
        '<p class="eyebrow">A FRESH START</p>' +
        '<h2>' + year + ' 年还没有记录</h2>' +
        '<p>' + (year === nowYear ? '从今天开始，日历会慢慢长出颜色。' : '这一年没有留下记录，可以回到今天继续写。') + '</p>' +
        '<a class="btn btn-primary" href="#/today">去记录今天</a>' +
        '</div>';
    } else {
      content =
        '<div class="card">' +
          '<div class="card-head"><h2>' + year + ' 年的记录密度</h2><span class="hint">' +
            '已过去的时间里，' + coverage + '% 留有痕迹' +
          '</span></div>' +
          '<div class="heatmap-wrap">' + C.heatmap(S.getState().entries, year) + '</div>' +
          '<p class="heatmap-tip">左右滑动查看全年</p>' +
          '<div class="legend">' +
            '<span style="margin-right:2px">少</span>' +
            S.MOODS.map(function (m) { return '<span class="legend-dot" style="background:' + m.color + '"></span>'; }).join('') +
            '<span style="margin-left:2px">多</span>' +
            '<span class="legend-sep"></span>' +
            '<span class="legend-dot" style="background:' + (document.documentElement.getAttribute('data-theme') === 'dark' ? '#2b241c' : '#ece4d7') + '"></span>' +
            '<span>没有记录</span>' +
          '</div>' +
        '</div>' +

        '<div class="months' + (monthsToShow.length === 1 ? ' single' : monthsToShow.length === 2 ? ' few' : '') + '">' +
          monthsToShow.map(function (m) { return monthCard(year, m); }).join('') +
        '</div>' +

        (hiddenMonths > 0 ? '<p class="months-note">另外 ' + hiddenMonths + ' 个月没有记录，已先收起。</p>' : '');
    }

    view.innerHTML =
      '<section class="view">' +
        '<header class="page-head">' +
          '<div>' +
            '<p class="eyebrow">CALENDAR</p>' +
            '<h1>每格一天，一望一年</h1>' +
            '<p class="sub">' + year + ' 年 · 已记录 ' + dates.length + ' 天' +
              (recordedMonths.length ? ' · 分布在 ' + recordedMonths.length + ' 个月' : '') +
              ' · 点击任意一天可以补记</p>' +
          '</div>' +
          '<div class="date-nav">' +
            '<button class="icon-btn" data-action="cal-prev" aria-label="上一年">‹</button>' +
            '<div class="date-display"><strong>' + year + '</strong><span>YEAR</span></div>' +
            '<button class="icon-btn" data-action="cal-next" aria-label="下一年"' + (year >= nowYear ? ' disabled' : '') + '>›</button>' +
          '</div>' +
        '</header>' +

        '<div class="stack">' + content + '</div>' +
      '</section>';

    if (year === nowYear) {
      var heatWrap = view.querySelector('.heatmap-wrap');
      if (heatWrap) heatWrap.scrollLeft = heatWrap.scrollWidth;
    }
  }

  function monthCard(year, m0) {
    var total = S.monthDays(year, m0);
    var first = new Date(year, m0, 1);
    var offset = (first.getDay() + 6) % 7;
    var todayStr = S.today();
    var cells = [];
    var i;

    for (i = 0; i < offset; i++) cells.push('<span class="day-cell blank"></span>');

    var recorded = 0;
    for (var d = 1; d <= total; d++) {
      var ds = year + '-' + pad(m0 + 1) + '-' + pad(d);
      var e = S.getEntry(ds);
      var cls = 'day-cell';
      var style = '';
      var tip = ds;

      if (e && e.mood) {
        var meta = S.moodMeta(e.mood);
        style = 'background:' + meta.color + ';color:' + C.textOn(meta.color);
        cls += ' has-entry';
        tip += ' · ' + meta.label;
      } else if (e) {
        style = 'background:var(--accent-soft);color:var(--accent-ink)';
        cls += ' has-entry';
        tip += ' · 有记录';
      }
      if (e) recorded++;
      if (S.isFuture(ds)) cls += ' future';
      if (ds === todayStr) cls += ' is-today';
      if (e && e.note) tip += ' · ' + e.note.slice(0, 18);

      cells.push('<button class="' + cls + '" style="' + style + '" data-action="go-day" data-date="' + ds +
        '" title="' + esc(tip) + '">' + d + '</button>');
    }

    return '<div class="month-card">' +
      '<div class="month-head"><strong>' + (m0 + 1) + ' 月</strong><span>' + recorded + ' 天</span></div>' +
      '<div class="weekdays"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>' +
      '<div class="month-grid">' + cells.join('') + '</div>' +
      '</div>';
  }

  /* ---------- 统计 ---------- */

  function renderStats() {
    var todayStr = S.today();
    var start;
    if (statsRange === 365) start = todayStr.slice(0, 4) + '-01-01';
    else start = S.addDays(todayStr, -(statsRange - 1));

    var s = S.rangeSummary(start, todayStr);
    var streak = S.currentStreak();
    var coverage = s.moodSeries.length ? Math.round((s.recorded / s.moodSeries.length) * 100) : 0;
    var habitDone = s.habits.reduce(function (a, b) { return a + b.value; }, 0);
    var avg = s.avgMood;
    var avgMeta = avg ? S.moodMeta(Math.round(avg)) : null;
    var maxTag = s.tags.length ? s.tags[0].value : 1;
    var week = S.weekdayStats(s.dates);
    var weekHasData = week.some(function (w) { return w.avgMood != null; });
    var bestWeek = week.reduce(function (a, b) {
      if (b.avgMood == null) return a;
      return !a || b.avgMood > a.avgMood ? b : a;
    }, null);
    var energyHasData = s.energySeries.some(function (p) { return p.value != null; });
    var cmp = S.yearCompare(Number(todayStr.slice(0, 4)));
    var cw = chartWidth();
    var hasExtra = EXTRA_META.some(function (m) { return s[m.key] != null; });
    var weatherTotal = s.weathers.reduce(function (a, b) { return a + b.count; }, 0);
    var mealTotal = s.meals.reduce(function (a, b) { return a + b.count; }, 0);

    var donutItems = s.distribution.slice().reverse().map(function (d) {
      return { label: d.label, count: d.count, color: d.color };
    });

    view.innerHTML =
      '<section class="view">' +
        '<header class="page-head">' +
          '<div>' +
            '<p class="eyebrow">INSIGHTS</p>' +
            '<h1>你的记录，正在说话</h1>' +
            '<p class="sub">' + start + ' 至 ' + todayStr + ' · 共 ' + s.recorded + ' 天有记录</p>' +
          '</div>' +
          '<div class="segmented">' +
            [30, 90, 365].map(function (r) {
              return '<button class="seg-btn' + (statsRange === r ? ' active' : '') + '" data-action="stats-range" data-range="' + r + '">' +
                (r === 365 ? '今年' : '近 ' + r + ' 天') + '</button>';
            }).join('') +
          '</div>' +
        '</header>' +

        recapCardHTML() +
        insightsCardHTML(s) +

        '<div class="stat-grid">' +
          '<div class="stat-card"><p class="k">记录天数</p><p class="v">' + s.recorded + '<small>天</small></p><p class="foot">覆盖率 ' + coverage + '%</p></div>' +
          '<div class="stat-card"><p class="k">连续记录</p><p class="v">' + streak + '<small>天</small></p><p class="foot">最长 ' + S.longestStreak() + ' 天</p></div>' +
          '<div class="stat-card"><p class="k">平均心情</p><p class="v">' + (avg ? avg.toFixed(1) : '—') + '<small>/ 10</small></p><p class="foot">' + (avgMeta ? avgMeta.emoji + ' ' + avgMeta.label : '暂无数据') + '</p></div>' +
          '<div class="stat-card"><p class="k">习惯完成率</p><p class="v">' + (s.habitRate == null ? '—' : Math.round(s.habitRate * 100) + '<small>%</small>') + '</p><p class="foot">完成 ' + habitDone + ' 次</p></div>' +
        '</div>' +

        '<div class="stack">' +
          '<div class="card">' +
            '<div class="card-head"><h2>心情曲线</h2><span class="hint">空缺处代表那天没有记录</span></div>' +
            (s.recorded ? '<div class="chart">' + C.moodLine(s.moodSeries, { width: cw }) + '</div>' : '<div class="chart-empty">这段时间还没有记录，从今天开始吧</div>') +
          '</div>' +

          '<div class="grid-2">' +
            '<div class="card">' +
              '<div class="card-head"><h2>精力曲线</h2><span class="hint">1 — 10</span></div>' +
              (energyHasData ? '<div class="chart">' + C.energyLine(s.energySeries, { width: cw }) + '</div>' : '<div class="chart-empty">这段时间还没有精力记录</div>') +
            '</div>' +
            '<div class="card">' +
              '<div class="card-head"><h2>星期规律</h2><span class="hint">' + (bestWeek ? bestWeek.label + '状态最好' : '按平均值统计') + '</span></div>' +
              (weekHasData ? '<div class="chart">' + C.weekdayBars(week, { width: cw }) + '</div>' : '<div class="chart-empty">记录几天后，这里会显出规律</div>') +
            '</div>' +
          '</div>' +

          '<div class="grid-2">' +
            '<div class="card">' +
              '<div class="card-head"><h2>状态维度</h2><span class="hint">1 — 10 平均分</span></div>' +
              (hasExtra ? metricListHTML(s) : '<div class="chart-empty" style="margin-bottom:0">在今天的「更多记录」里填几天，这里就会出现对比</div>') +
            '</div>' +
            '<div class="card">' +
              '<div class="card-head"><h2>天气与饮食</h2><span class="hint">' + (weatherTotal ? weatherTotal + ' 天有天气' : '随手记下生活') + '</span></div>' +
              (weatherTotal ? weatherStatsHTML(s.weathers) : '<div class="chart-empty" style="margin-bottom:0">还没有天气记录</div>') +
              (mealTotal ? '<p class="minor-title">饮食打卡 · 共 ' + mealTotal + ' 次</p>' + mealStatsHTML(s.meals, s.recorded) : '') +
            '</div>' +
          '</div>' +

          compareCard(cmp) +

          '<div class="grid-2">' +
            '<div class="card">' +
              '<div class="card-head"><h2>心情分布</h2><span class="hint">' + s.dates.length + ' 条记录</span></div>' +
              '<div class="chart" style="max-width:260px;margin:0 auto">' + C.donut(donutItems) + '</div>' +
              '<div class="legend-list">' +
                s.distribution.slice().reverse().filter(function (d) { return d.count; }).map(function (d) {
                  return '<span class="legend-row"><i style="background:' + d.color + '"></i>' + d.label +
                    '<b>' + d.count + '</b></span>';
                }).join('') +
              '</div>' +
            '</div>' +

            '<div class="card">' +
              '<div class="card-head"><h2>习惯完成</h2><span class="hint">按次数排序</span></div>' +
              '<div class="chart">' + C.habitBars(s.habits, { width: cw }) + '</div>' +
            '</div>' +
          '</div>' +

          '<div class="card">' +
            '<div class="card-head"><h2>常出现的词</h2><span class="hint">' + (s.tags.length ? '共 ' + s.tags.length + ' 个标签' : '还没有标签') + '</span></div>' +
            (s.tags.length
              ? '<div class="tag-cloud">' + s.tags.slice(0, 16).map(function (t) {
                  var size = 0.78 + (t.value / maxTag) * 0.55;
                  return '<span class="tag-pill big" style="font-size:' + size.toFixed(2) + 'em">#' + esc(t.label) +
                    '<b>' + t.value + '</b></span>';
                }).join('') + '</div>'
              : '<p class="empty-inline">给记录加上标签，这里会长出你的年度关键词。</p>') +
          '</div>' +
        '</div>' +
      '</section>';
  }

  function compareCard(cmp) {
    var metrics = [
      { k: '记录天数', key: 'recorded', unit: '天', digits: 0, step: 0.5 },
      { k: '平均心情', key: 'avgMood', unit: '/ 10', digits: 1, step: 0.05 },
      { k: '平均精力', key: 'avgEnergy', unit: '/ 10', digits: 1, step: 0.05 },
      { k: '写下文字', key: 'noteCount', unit: '天', digits: 0, step: 0.5 }
    ];

    function fmt(v, digits) {
      return v == null ? '—' : (digits ? v.toFixed(1) : String(Math.round(v)));
    }

    var rows = metrics.map(function (m) {
      var cur = cmp.current[m.key];
      var prev = cmp.previous[m.key];
      var delta = cur != null && prev != null ? cur - prev : null;
      var cls = 'flat';
      var txt = '—';

      if (delta != null) {
        if (Math.abs(delta) < m.step) {
          txt = '持平';
        } else {
          cls = delta > 0 ? 'up' : 'down';
          txt = (delta > 0 ? '+' : '−') + (m.digits ? Math.abs(delta).toFixed(1) : Math.abs(Math.round(delta)));
        }
      }

      return '<div class="cmp-row">' +
        '<span class="cmp-k">' + m.k + '</span>' +
        '<span class="cmp-cur">' + fmt(cur, m.digits) + '<small>' + m.unit + '</small></span>' +
        '<span class="cmp-prev">去年 ' + fmt(prev, m.digits) + '</span>' +
        '<span class="cmp-delta ' + cls + '">' + txt + '</span>' +
        '</div>';
    }).join('');

    return '<div class="card">' +
      '<div class="card-head"><h2>同比去年</h2><span class="hint">' + cmp.year + ' 年 1 月 1 日至今 · 对照 ' + cmp.prevYear + ' 年同期</span></div>' +
      '<div class="cmp-grid">' + rows + '</div>' +
      (cmp.previous.recorded ? '' : '<p class="empty-inline" style="margin:12px 0 0">去年这段日子还没有记录，先把今年记满，明年就能对比了。</p>') +
      '</div>';
  }

  /* ---------- 年报 ---------- */

  function renderReport() {
    var year = reportYear;
    var sum = S.yearSummary(year);
    var nowYear = new Date().getFullYear();
    var name = S.getSettings().name || '我';
    var bestHabit = sum.habits.filter(function (h) { return h.value > 0; })[0] || null;
    var topTag = sum.tags[0] || null;
    var cw = chartWidth();
    var hasExtraR = EXTRA_META.some(function (m) { return sum[m.key] != null; });
    var weatherTotalR = sum.weathers.reduce(function (a, b) { return a + b.count; }, 0);
    var mealTotalR = sum.meals.reduce(function (a, b) { return a + b.count; }, 0);

    var firstDate = null;
    S.datesInYear(year).some(function (d) {
      if (S.getEntry(d)) { firstDate = d; return true; }
      return false;
    });

    var months = sum.monthly.filter(function (m) { return m.count > 0; });
    if (!months.length) months = sum.monthly.slice(0, 1);

    if (!sum.recorded) {
      view.innerHTML =
        '<section class="view">' +
          '<header class="page-head"><div><p class="eyebrow">ANNUAL REPORT</p><h1>' + year + ' 年度报告</h1></div>' +
          '<div class="report-actions"><div class="date-nav">' +
            '<button class="icon-btn" data-action="report-prev">‹</button>' +
            '<div class="date-display"><strong>' + year + '</strong><span>YEAR</span></div>' +
            '<button class="icon-btn" data-action="report-next"' + (year >= nowYear ? ' disabled' : '') + '>›</button>' +
          '</div></div></header>' +
          '<div class="empty-state"><div class="big">🪵</div><h3>这一年还是空白的</h3>' +
          '<p>先记下今天，或者载入一份示例数据，看看年终报告会长成什么样。</p>' +
          '<div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">' +
            '<a class="btn btn-primary" href="#/today">去记录今天</a>' +
            '<button class="btn" data-action="seed-demo">载入示例数据</button>' +
          '</div></div>' +
        '</section>';
      return;
    }

    var quoteBits = [];
    quoteBits.push((firstDate ? '从 <em>' + S.monthDayCN(firstDate) + '</em> 开始，' : '这一年，') +
      '你有 <em>' + sum.recorded + '</em> 天留下了记录，最长连着记了 <em>' + sum.longest + '</em> 天。');
    if (sum.avgMood != null) quoteBits.push('平均心情 <em>' + sum.avgMood.toFixed(1) + ' / 10</em>。');
    if (sum.bestMonth) quoteBits.push('状态最好的月份是 <em>' + sum.bestMonth.month + ' 月</em>。');

    view.innerHTML =
      '<section class="view">' +
        '<header class="page-head">' +
          '<div><p class="eyebrow">ANNUAL REPORT</p><h1>' + year + ' 年度报告</h1>' +
            '<p class="sub">自动生成，可一键导出分享图</p></div>' +
          '<div class="report-actions">' +
            '<div class="date-nav">' +
              '<button class="icon-btn" data-action="report-prev" aria-label="上一年">‹</button>' +
              '<div class="date-display"><strong>' + year + '</strong><span>YEAR</span></div>' +
              '<button class="icon-btn" data-action="report-next" aria-label="下一年"' + (year >= nowYear ? ' disabled' : '') + '>›</button>' +
            '</div>' +
            '<button class="btn btn-primary" data-action="export-report" title="导出 1080 × 1350 的 PNG">' +
              '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/></svg>导出图片</button>' +
          '</div>' +
        '</header>' +

        '<div class="stack">' +
          '<div class="report-hero">' +
            '<p class="year">' + year + '</p>' +
            '<p class="who"><b>' + esc(name) + '</b>的年度记录 · 覆盖 ' + Math.round(sum.coverage * 100) + '% 的日子</p>' +
            '<p class="quote">' + quoteBits.join('') + '</p>' +
            '<div class="hero-stats">' +
              '<div class="hero-stat"><div class="n">' + sum.recorded + '<small>天</small></div><div class="t">记录天数</div></div>' +
              '<div class="hero-stat"><div class="n">' + sum.noteCount + '<small>段</small></div><div class="t">写下的文字</div></div>' +
              '<div class="hero-stat"><div class="n">' + (sum.dominant ? sum.dominant.emoji + ' ' + sum.dominant.label : '—') + '</div><div class="t">最常出现的心情</div></div>' +
              '<div class="hero-stat"><div class="n">' + (bestHabit ? esc(bestHabit.label) : '—') + '<small>' + (bestHabit ? bestHabit.value + ' 次' : '') + '</small></div><div class="t">最坚持的习惯</div></div>' +
            '</div>' +
          '</div>' +

          '<div class="card">' +
            '<div class="card-head"><h2>有记录的月份</h2><span class="hint">柱高 = 当月平均心情</span></div>' +
            '<div class="chart">' + C.monthBars(months, { width: cw }) + '</div>' +
          '</div>' +

          '<div class="card">' +
            '<div class="card-head"><h2>' + year + ' 的每一天</h2><span class="hint">已记录 ' + sum.recorded + ' 天 · 已过去 ' + elapsedDaysInYear(year) + ' 天</span></div>' +
            '<div class="heatmap-wrap">' + C.heatmap(S.getState().entries, year) + '</div>' +
            '<p class="heatmap-tip">左右滑动查看全年</p>' +
          '</div>' +

          '<div class="grid-2">' +
            '<div class="card">' +
              '<div class="card-head"><h2>心情分布</h2><span class="hint">共 ' + sum.recorded + ' 天</span></div>' +
              '<div class="chart" style="max-width:260px;margin:0 auto">' + C.donut(sum.distribution.slice().reverse().map(function (d) {
                return { label: d.label, count: d.count, color: d.color };
              })) + '</div>' +
            '</div>' +
            '<div class="card">' +
              '<div class="card-head"><h2>习惯排行</h2><span class="hint">全年累计</span></div>' +
              '<div class="chart">' + C.habitBars(sum.habits, { width: cw }) + '</div>' +
            '</div>' +
          '</div>' +

          '<div class="grid-2">' +
            '<div class="card">' +
              '<div class="card-head"><h2>这一年的状态</h2><span class="hint">1 — 10 平均分</span></div>' +
              (hasExtraR ? metricListHTML(sum) : '<div class="chart-empty" style="margin-bottom:0">这一年还没有填写更多维度</div>') +
            '</div>' +
            '<div class="card">' +
              '<div class="card-head"><h2>天气与饮食</h2><span class="hint">' + (weatherTotalR ? weatherTotalR + ' 天有天气' : '全年记录') + '</span></div>' +
              (weatherTotalR ? weatherStatsHTML(sum.weathers) : '<div class="chart-empty" style="margin-bottom:0">还没有天气记录</div>') +
              (mealTotalR ? '<p class="minor-title">饮食打卡 · 共 ' + mealTotalR + ' 次</p>' + mealStatsHTML(sum.meals, sum.recorded) : '') +
            '</div>' +
          '</div>' +

          (sum.topDays.length ? '<div class="card">' +
            '<div class="card-head"><h2>这一年最亮的三天</h2><span class="hint">按心情值</span></div>' +
            '<div class="top-days">' + sum.topDays.map(function (d) {
              var meta = S.moodMeta(d.mood);
              return '<div class="top-day"><span class="td-emoji">' + (meta ? meta.emoji : '·') + '</span>' +
                '<div class="td-body"><strong>' + S.monthDayCN(d.date) + ' · ' + S.weekdayCN(d.date) + '</strong>' +
                '<p>' + (d.note ? esc(d.note) : '那天没有留下文字，但心情很好。') + '</p>' +
                (d.tags.length ? '<div class="td-tags">' + d.tags.map(function (t) { return '<span class="tag-pill">#' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
                '</div></div>';
            }).join('') + '</div>' +
          '</div>' : '') +

          (sum.tags.length ? '<div class="card">' +
            '<div class="card-head"><h2>年度关键词</h2><span class="hint">来自你的标签</span></div>' +
            '<div class="tag-cloud">' + sum.tags.slice(0, 16).map(function (t, i) {
              var size = 1.15 - i * 0.035;
              return '<span class="tag-pill big" style="font-size:' + Math.max(0.85, size).toFixed(2) + 'em">#' + esc(t.label) +
                '<b>' + t.value + '</b></span>';
            }).join('') + '</div>' +
          '</div>' : '') +
        '</div>' +
      '</section>';

    if (year === nowYear) {
      var reportHeat = view.querySelector('.heatmap-wrap');
      if (reportHeat) reportHeat.scrollLeft = reportHeat.scrollWidth;
    }
  }

  /* ---------- 设置 ---------- */

  function fmtDateTime(d) {
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function renderSettings() {
    var st = S.getSettings();
    var bytes = new Blob([JSON.stringify(S.getState())]).size;
    var size = bytes > 1024 ? (bytes / 1024).toFixed(1) + ' KB' : bytes + ' B';
    var meta = S.getMeta();
    var backup = S.backupSnapshot();
    var trash = S.trashSnapshot();
    var lastExport = meta.lastExportAt ? new Date(meta.lastExportAt) : null;
    var staleExport = !lastExport || (Date.now() - lastExport.getTime()) > 7 * 86400000;
    var presetNames = {};
    st.habits.forEach(function (h) { presetNames[h.name] = true; });
    var presets = S.HABIT_PRESETS.filter(function (name) { return !presetNames[name]; });

    view.innerHTML =
      '<section class="view">' +
        '<header class="page-head">' +
          '<div><p class="eyebrow">SETTINGS</p><h1>让这里更像我</h1>' +
            '<p class="sub">所有数据都只保存在这台设备的浏览器里</p></div>' +
        '</header>' +

        '<div class="settings-grid">' +
          '<div class="stack">' +
            '<div class="card">' +
              '<div class="card-head"><h2>称呼</h2><span class="hint">会出现在年度报告里</span></div>' +
              '<label class="field-label" for="nameInput">怎么称呼你</label>' +
              '<input class="text-input" id="nameInput" type="text" maxlength="20" placeholder="留空则显示「我」" value="' + esc(st.name) + '">' +
            '</div>' +

            '<div class="card">' +
              '<div class="card-head"><h2>外观</h2><span class="hint">跟着心情切换</span></div>' +
              '<div class="segmented">' +
                '<button class="seg-btn' + (st.theme === 'light' ? ' active' : '') + '" data-action="theme" data-theme-val="light">浅色</button>' +
                '<button class="seg-btn' + (st.theme === 'dark' ? ' active' : '') + '" data-action="theme" data-theme-val="dark">深色</button>' +
              '</div>' +
            '</div>' +

            '<div class="card">' +
              '<div class="card-head"><h2>我的习惯</h2><span class="hint">改完自动保存</span></div>' +
              '<div class="habit-editor">' +
                (st.habits.length ? st.habits.map(function (h) {
                  return '<div class="habit-row">' +
                    '<input class="text-input" type="text" maxlength="12" value="' + esc(h.name) + '" data-habit-id="' + esc(h.id) + '" aria-label="习惯名称">' +
                    '<button class="icon-btn" data-action="remove-habit" data-habit="' + esc(h.id) + '" title="删除习惯">×</button>' +
                    '</div>';
                }).join('') : '<p class="empty-inline">还没有习惯，添加一个吧。</p>') +
                '<div class="habit-row" style="margin-top:6px">' +
                  '<input class="text-input" id="newHabit" type="text" maxlength="12" placeholder="新习惯，比如「写作」">' +
                  '<button class="btn" data-action="add-habit">添加</button>' +
                '</div>' +
              '</div>' +
              (presets.length ?
                '<div class="preset-block">' +
                  '<p class="preset-title">推荐习惯 <span>点一下加进清单</span></p>' +
                  '<div class="chips">' + presets.map(function (name) {
                    return '<button class="chip preset-chip" data-action="add-preset" data-name="' + esc(name) + '">' +
                      '<span class="plus">＋</span>' + esc(name) + '</button>';
                  }).join('') + '</div>' +
                '</div>' : '') +
            '</div>' +
          '</div>' +

          '<div class="stack">' +
            '<div class="card">' +
              '<div class="card-head"><h2>数据</h2><span class="hint">' + S.entryCount() + ' 条记录 · ' + size + '</span></div>' +
              '<p class="data-note' + (staleExport ? ' warn' : '') + '" id="exportNote">' +
                (lastExport
                  ? '上次导出：' + fmtDateTime(lastExport) + (staleExport ? '，已经超过一周没导出了，建议再存一份' : '')
                  : '还没有导出过备份。导出的 JSON 存在「文件」App 里，换手机或浏览器清数据后都能恢复') +
              '</p>' +
              '<div class="action-list">' +
                '<div class="action-row"><div><div class="ar-title">导出备份</div><div class="ar-desc">下载一个 JSON 文件，换设备也能恢复</div></div>' +
                  '<button class="btn" data-action="export">导出</button></div>' +
                '<div class="action-row"><div><div class="ar-title">导入备份</div><div class="ar-desc">会覆盖当前的全部记录</div></div>' +
                  '<button class="btn" data-action="import">导入</button></div>' +
                (backup
                  ? '<div class="action-row"><div><div class="ar-title">本地自动备份</div><div class="ar-desc">上一次改动前的版本，共 ' + backup.entries + ' 天记录</div></div>' +
                    '<button class="btn" data-action="restore-backup">恢复</button></div>'
                  : '') +
                (trash
                  ? '<div class="action-row"><div><div class="ar-title">清空前的快照</div><div class="ar-desc">清空数据时会自动留一份，共 ' + trash.entries + ' 天记录</div></div>' +
                    '<button class="btn" data-action="restore-trash">找回</button></div>'
                  : '') +
                '<div class="action-row"><div><div class="ar-title">载入示例数据</div><div class="ar-desc">填充近两年的记录，只为看看效果</div></div>' +
                  '<button class="btn" data-action="seed-demo">载入</button></div>' +
              '</div>' +
            '</div>' +

            '<div class="card">' +
              '<div class="card-head"><h2>关于</h2></div>' +
              '<p class="about-text">日迹是一个完全离线的记录本。一天记一笔心情、精力、习惯和一句话，年底会自动长成一份年度报告，并可以导出成一张图片。<br><br>没有账号，没有服务器，你的记录不会离开这台设备。记得定期导出备份。</p>' +
              '<div class="danger-zone">' +
                '<div class="action-row"><div><div class="ar-title">清空所有数据</div><div class="ar-desc">清空前会自动留一份快照，可随时找回</div></div>' +
                  '<button class="btn btn-danger" data-action="clear-all">清空</button></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>';
  }

  /* ---------- 交互 ---------- */

  document.addEventListener('click', function (ev) {
    var target = ev.target.closest('[data-action]');
    if (!target) return;
    var action = target.getAttribute('data-action');

    if (action === 'day-prev') {
      flushEditor();
      currentDate = S.addDays(currentDate, -1);
      renderToday();
    } else if (action === 'day-next') {
      flushEditor();
      if (currentDate < S.today()) {
        currentDate = S.addDays(currentDate, 1);
        renderToday();
      }
    } else if (action === 'day-today') {
      flushEditor();
      currentDate = S.today();
      renderToday();
    } else if (action === 'go-day') {
      flushEditor();
      currentDate = target.getAttribute('data-date');
      go('today');
    } else if (action === 'clear-mood') {
      S.patchEntry(currentDate, { mood: null });
      clearMoodUI();
      flashSaved();
    } else if (action === 'toggle-more') {
      moreOpen = !moreOpen;
      var body = target.parentNode.querySelector('.more-body');
      if (body) body.hidden = !moreOpen;
      target.setAttribute('aria-expanded', String(moreOpen));
      var arrow = target.querySelector('.more-arrow');
      if (arrow) arrow.classList.toggle('open', moreOpen);
    } else if (action === 'set-scale') {
      var field = target.getAttribute('data-field');
      var sv = Number(target.getAttribute('data-value'));
      var sEntry = S.getEntry(currentDate);
      var nextScale = sEntry && sEntry[field] === sv ? null : sv;
      var patch = {};
      patch[field] = nextScale;
      S.patchEntry(currentDate, patch);
      var row = target.closest('.scale-row');
      if (row) row.querySelectorAll('.scale-btn').forEach(function (b) {
        var on = Number(b.getAttribute('data-value')) === nextScale;
        b.classList.toggle('selected', on);
        b.setAttribute('aria-pressed', String(on));
      });
      updateMoreSummary();
      flashSaved();
    } else if (action === 'set-weather') {
      var wid = target.getAttribute('data-weather');
      var wEntry = S.getEntry(currentDate);
      var nextWeather = wEntry && wEntry.weather === wid ? '' : wid;
      S.patchEntry(currentDate, { weather: nextWeather });
      var wRow = target.closest('.weather-row');
      if (wRow) wRow.querySelectorAll('.weather-btn').forEach(function (b) {
        var on = b.getAttribute('data-weather') === nextWeather;
        b.classList.toggle('selected', on);
        b.setAttribute('aria-pressed', String(on));
      });
      updateMoreSummary();
      flashSaved();
    } else if (action === 'toggle-meal') {
      var mid = target.getAttribute('data-meal');
      var mEntry = S.getEntry(currentDate);
      var meals = {};
      S.MEALS.forEach(function (m) { meals[m.id] = !!(mEntry && mEntry.meals && mEntry.meals[m.id]); });
      meals[mid] = !meals[mid];
      S.patchEntry(currentDate, { meals: meals });
      target.classList.toggle('selected', meals[mid]);
      target.setAttribute('aria-pressed', String(meals[mid]));
      updateMoreSummary();
      flashSaved();
    } else if (action === 'toggle-habit') {
      var hid = target.getAttribute('data-habit');
      var entry = S.getEntry(currentDate);
      var list = entry && entry.habits ? entry.habits.slice() : [];
      var idx = list.indexOf(hid);
      if (idx >= 0) list.splice(idx, 1); else list.push(hid);
      S.patchEntry(currentDate, { habits: list });
      target.classList.toggle('selected', idx < 0);
      target.setAttribute('aria-pressed', String(idx < 0));
      var counter = target.closest('.card').querySelector('.card-head .hint');
      if (counter) counter.textContent = list.length + ' / ' + S.getSettings().habits.length;
      flashSaved();
    } else if (action === 'delete-day') {
      flushEditor();
      if (confirm('确定删除 ' + currentDate + ' 的记录？')) {
        S.deleteEntry(currentDate);
        renderToday();
        toast('已删除这一天的记录');
      }
    } else if (action === 'cal-prev') {
      calYear -= 1;
      renderCalendar();
    } else if (action === 'cal-next') {
      if (calYear < new Date().getFullYear()) { calYear += 1; renderCalendar(); }
    } else if (action === 'stats-range') {
      statsRange = Number(target.getAttribute('data-range'));
      renderStats();
    } else if (action === 'recap-period') {
      recapPeriod = target.getAttribute('data-period') === 'month' ? 'month' : 'week';
      renderStats();
    } else if (action === 'report-prev') {
      reportYear -= 1;
      renderReport();
    } else if (action === 'report-next') {
      if (reportYear < new Date().getFullYear()) { reportYear += 1; renderReport(); }
    } else if (action === 'export-report') {
      exportReport();
    } else if (action === 'theme') {
      var theme = target.getAttribute('data-theme-val');
      S.updateSettings({ theme: theme });
      applyTheme();
      renderSettings();
    } else if (action === 'add-habit') {
      var input = el('newHabit');
      var nm = input ? input.value.trim() : '';
      if (!nm) { toast('先写一个习惯的名字'); return; }
      S.addHabit(nm);
      renderSettings();
      toast('已添加习惯「' + nm + '」');
    } else if (action === 'add-preset') {
      var pname = target.getAttribute('data-name');
      var duplicated = S.getSettings().habits.some(function (h) { return h.name === pname; });
      if (duplicated) {
        toast('「' + pname + '」已经在清单里了');
      } else {
        S.addHabit(pname);
        toast('已添加习惯「' + pname + '」');
      }
      renderSettings();
    } else if (action === 'remove-habit') {
      var rh = target.getAttribute('data-habit');
      S.removeHabit(rh);
      renderSettings();
      toast('已删除这个习惯');
    } else if (action === 'export') {
      downloadText('日迹-备份-' + S.today() + '.json', S.exportJSON());
      var noteNode = el('exportNote');
      if (noteNode) {
        noteNode.textContent = '上次导出：刚刚';
        noteNode.classList.remove('warn');
      }
      toast('备份文件已开始下载');
    } else if (action === 'restore-backup') {
      var bakInfo = S.backupSnapshot();
      if (!bakInfo) { toast('没有可用的本地备份'); return; }
      if (confirm('用本地备份覆盖当前数据？备份里有 ' + bakInfo.entries + ' 天记录。')) {
        var bakCount = S.restoreBackup();
        currentDate = S.today();
        applyTheme();
        render();
        toast('已从本地备份恢复 ' + bakCount + ' 天记录');
      }
    } else if (action === 'restore-trash') {
      var trashInfo = S.trashSnapshot();
      if (!trashInfo) { toast('没有清空前的快照'); return; }
      if (confirm('把清空前的 ' + trashInfo.entries + ' 天记录找回来？当前数据会被替换。')) {
        var trashCount = S.restoreTrash();
        currentDate = S.today();
        applyTheme();
        render();
        toast('已找回 ' + trashCount + ' 天记录');
      }
    } else if (action === 'import') {
      el('importFile').click();
    } else if (action === 'seed-demo') {
      if (confirm('将生成近两年的示例记录（不会覆盖已有记录），用于预览报告效果。继续？')) {
        var added = S.seedDemo();
        applyTheme();
        render();
        toast('已载入 ' + added + ' 天示例数据');
      }
    } else if (action === 'clear-all') {
      if (confirm('确定清空全部记录？清空前会自动留一份快照，之后可以在「数据」里找回。')) {
        if (confirm('真的确定吗？建议先导出备份。')) {
          S.clearAll();
          currentDate = S.today();
          render();
          toast('已清空，可到「数据」里找回清空前的快照');
        }
      }
    }
  });

  document.addEventListener('input', function (ev) {
    var t = ev.target;

    if (t.classList && t.classList.contains('mood-slider')) {
      var moodVal = Number(t.value);
      S.patchEntry(currentDate, { mood: moodVal });
      updateMoodUI(moodVal);
    } else if (t.id === 'noteInput') {
      clearTimeout(noteTimer);
      var val = t.value;
      var noteDate = currentDate;
      t._date = noteDate;
      noteTimer = setTimeout(function () {
        S.patchEntry(noteDate, { note: val });
        flashSaved();
      }, 400);
    } else if (t.id === 'tagsInput') {
      var tags = parseTags(t.value);
      var preview = el('tagPreview');
      if (preview) preview.innerHTML = tagPreviewHTML(tags);
      clearTimeout(t._tagTimer);
      var tagDate = currentDate;
      t._date = tagDate;
      t._tagTimer = setTimeout(function () {
        S.patchEntry(tagDate, { tags: tags });
        flashSaved();
      }, 450);
    } else if (t.id === 'nameInput') {
      clearTimeout(t._nameTimer);
      t._nameTimer = setTimeout(function () {
        S.updateSettings({ name: t.value.trim() });
        flashSaved();
      }, 400);
    }
  });

  document.addEventListener('pointerup', function (ev) {
    var t = ev.target;
    if (t.classList && t.classList.contains('mood-slider')) {
      var ent = S.getEntry(currentDate);
      if (!ent || ent.mood == null) {
        var pv = Number(t.value);
        S.patchEntry(currentDate, { mood: pv });
        updateMoodUI(pv);
        flashSaved();
      }
    }
  });

  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.classList && t.classList.contains('mood-slider')) {
      var mv = Number(t.value);
      S.patchEntry(currentDate, { mood: mv });
      updateMoodUI(mv);
      flashSaved();
      return;
    }
    var hid = t.getAttribute && t.getAttribute('data-habit-id');
    if (hid) {
      S.renameHabit(hid, t.value);
      toast('习惯已更新');
    }
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && ev.target.id === 'newHabit') {
      ev.preventDefault();
      var btn = document.querySelector('[data-action="add-habit"]');
      if (btn) btn.click();
    }
  });

  document.getElementById('importFile').addEventListener('change', function (ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      if (!confirm('导入会覆盖当前所有记录，确定继续？')) { ev.target.value = ''; return; }
      try {
        var n = S.importJSON(String(reader.result));
        applyTheme();
        render();
        toast('已导入 ' + n + ' 天的记录');
      } catch (err) {
        toast('导入失败：文件格式不正确');
      }
      ev.target.value = '';
    };
    reader.readAsText(file);
  });

  function parseTags(v) {
    return String(v).split(/[,，、;；]+/).map(function (s) { return s.trim(); })
      .filter(Boolean).filter(function (s, i, a) { return a.indexOf(s) === i; })
      .slice(0, 12);
  }

  function flushEditor() {
    var note = el('noteInput');
    if (note && note._date) {
      clearTimeout(noteTimer);
      S.patchEntry(note._date, { note: note.value });
    }
    var tagsEl = el('tagsInput');
    if (tagsEl && tagsEl._date) {
      clearTimeout(tagsEl._tagTimer);
      S.patchEntry(tagsEl._date, { tags: parseTags(tagsEl.value) });
    }
  }

  function downloadText(filename, text) {
    var blob = new Blob([text], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 900);
  }

  function exportReport() {
    var sum = S.yearSummary(reportYear);
    if (!sum.recorded) { toast('这一年还没有记录'); return; }
    var topHabit = sum.habits.filter(function (h) { return h.value > 0; })[0] || null;
    var name = S.getSettings().name || '我';
    window.Share.exportYearReport({
      year: reportYear,
      name: name,
      recorded: sum.recorded,
      longest: sum.longest,
      avgMood: sum.avgMood,
      entries: S.getState().entries,
      topHabit: topHabit,
      topTag: sum.tags[0] || null,
      dominant: sum.dominant,
      noteCount: sum.noteCount
    });
    toast('分享图已生成，正在下载');
  }

  /* ---------- 启动 ---------- */

  applyTheme();
  if (location.hash === '') location.hash = '#/today';
  window.addEventListener('hashchange', function () {
    flushEditor();
    render();
  });
  render();

  if (S.wasRecovered()) {
    setTimeout(function () { toast('原始数据读取失败，已自动从本地备份恢复'); }, 500);
  }
})();
