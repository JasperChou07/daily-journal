/* 日迹 · 数据层：本地存储 / 记录模型 / 统计计算 */
window.Store = (function () {
  'use strict';

  var KEY = 'daytrace.v1';
  var BACKUP_KEY = 'daytrace.v1.bak';
  var TRASH_KEY = 'daytrace.v1.trash';
  var META_KEY = 'daytrace.meta';
  var recoveredFromBackup = false;

  var MOODS = [
    { min: 1, max: 2, emoji: '😞', label: '很低落', color: '#6f8090' },
    { min: 3, max: 4, emoji: '😕', label: '有点低落', color: '#93a1ab' },
    { min: 5, max: 6, emoji: '😐', label: '平静', color: '#b8b0a2' },
    { min: 7, max: 8, emoji: '🙂', label: '不错', color: '#d9a45c' },
    { min: 9, max: 10, emoji: '😄', label: '很好', color: '#e2643f' }
  ];

  var DEFAULT_HABITS = [
    { id: 'h_early', name: '早起' },
    { id: 'h_read', name: '阅读' },
    { id: 'h_study', name: '学习' },
    { id: 'h_move', name: '运动' },
    { id: 'h_movie', name: '观影' },
    { id: 'h_walk', name: '散步' },
    { id: 'h_mind', name: '冥想' },
    { id: 'h_sleep', name: '早睡' }
  ];

  // v2 新增的默认习惯，用于一次性补齐旧数据
  var ADDED_HABITS = [
    { id: 'h_study', name: '学习' },
    { id: 'h_movie', name: '观影' },
    { id: 'h_walk', name: '散步' },
    { id: 'h_sleep', name: '早睡' }
  ];

  var HABIT_PRESETS = [
    '写作', '练字', '学英语', '背单词', '听音乐', '做饭',
    '整理', '喝水', '记账', '拉伸', '画画', '摄影'
  ];

  var WEATHERS = [
    { id: 'sunny', emoji: '☀️', label: '晴' },
    { id: 'cloudy', emoji: '⛅', label: '多云' },
    { id: 'overcast', emoji: '☁️', label: '阴' },
    { id: 'rain', emoji: '🌧️', label: '雨' },
    { id: 'snow', emoji: '❄️', label: '雪' }
  ];

  var MEALS = [
    { id: 'breakfast', label: '早餐' },
    { id: 'brunch', label: '早午餐' },
    { id: 'lunch', label: '午餐' },
    { id: 'tea', label: '下午茶' },
    { id: 'coffee', label: '咖啡' },
    { id: 'milktea', label: '奶茶' },
    { id: 'dinner', label: '晚餐' },
    { id: 'night', label: '宵夜' }
  ];

  var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  /* ---------- 工具 ---------- */

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function uid() { return 'h_' + Math.random().toString(36).slice(2, 9); }

  function fmtDate(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function today() { return fmtDate(new Date()); }
  function parseDate(s) {
    var p = String(s).split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }
  function dayNum(s) {
    var p = String(s).split('-').map(Number);
    return Math.floor(Date.UTC(p[0], p[1] - 1, p[2]) / 86400000);
  }
  function addDays(s, n) {
    var d = parseDate(s);
    d.setDate(d.getDate() + n);
    return fmtDate(d);
  }
  function daysBetween(a, b) { return dayNum(b) - dayNum(a); }
  function monthDays(year, m0) { return new Date(year, m0 + 1, 0).getDate(); }
  function weekdayCN(s) { return WEEKDAYS[parseDate(s).getDay()]; }
  function monthDayCN(s) {
    var d = parseDate(s);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  function isFuture(s) { return dayNum(s) > dayNum(today()); }

  function moodMeta(v) {
    for (var i = 0; i < MOODS.length; i++) {
      if (v >= MOODS[i].min && v <= MOODS[i].max) return MOODS[i];
    }
    return null;
  }

  function scoreOf(v) {
    return typeof v === 'number' && v >= 1 && v <= 10 ? Math.round(v) : null;
  }

  function normWeather(v) {
    for (var i = 0; i < WEATHERS.length; i++) if (WEATHERS[i].id === v) return v;
    return '';
  }

  function weatherMeta(id) {
    for (var i = 0; i < WEATHERS.length; i++) if (WEATHERS[i].id === id) return WEATHERS[i];
    return null;
  }

  function normMeals(m) {
    var out = {};
    MEALS.forEach(function (x) {
      out[x.id] = !!(m && typeof m === 'object' && m[x.id]);
    });
    return out;
  }

  /* ---------- 状态 ---------- */

  function blank() {
    return {
      version: 4,
      settings: { name: '', theme: 'light', habits: clone(DEFAULT_HABITS) },
      entries: {}
    };
  }

  function normalize(obj) {
    var base = blank();
    if (!obj || typeof obj !== 'object') return base;
    var prevVersion = Number(obj.version) || 1;
    base.settings.name = typeof obj.settings?.name === 'string' ? obj.settings.name : '';
    base.settings.theme = obj.settings?.theme === 'dark' ? 'dark' : 'light';
    if (Array.isArray(obj.settings?.habits) && obj.settings.habits.length) {
      base.settings.habits = obj.settings.habits
        .filter(function (h) { return h && h.id && h.name; })
        .map(function (h) { return { id: String(h.id), name: String(h.name) }; });
      if (!base.settings.habits.length) base.settings.habits = clone(DEFAULT_HABITS);
    }

    // v1 → v2：给旧数据补上学习、观影、散步、早睡
    if (prevVersion < 2) {
      var have = {};
      base.settings.habits.forEach(function (h) { have[h.id] = true; });
      ADDED_HABITS.forEach(function (h) {
        if (!have[h.id]) base.settings.habits.push({ id: h.id, name: h.name });
      });
    }
    var src = obj.entries && typeof obj.entries === 'object' ? obj.entries : {};
    Object.keys(src).forEach(function (date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      var e = src[date];
      if (!e || typeof e !== 'object') return;
      var entry = {
        date: date,
        mood: typeof e.mood === 'number' && e.mood >= 1 && e.mood <= 10 ? Math.round(e.mood) : null,
        energy: scoreOf(e.energy),
        note: typeof e.note === 'string' ? e.note.slice(0, 2000) : '',
        tags: Array.isArray(e.tags) ? e.tags.filter(function (t) { return typeof t === 'string' && t.trim(); }).slice(0, 12) : [],
        habits: Array.isArray(e.habits) ? e.habits.filter(function (h) { return typeof h === 'string'; }) : [],
        sleep: scoreOf(e.sleep),
        focus: scoreOf(e.focus),
        social: scoreOf(e.social),
        efficiency: scoreOf(e.efficiency),
        weather: normWeather(e.weather),
        meals: normMeals(e.meals),
        updatedAt: typeof e.updatedAt === 'number' ? e.updatedAt : Date.now()
      };

      // v2 → v3：评分从 5 分制升级为 10 分制
      if (prevVersion < 3) {
        ['energy', 'sleep', 'focus', 'social', 'efficiency'].forEach(function (k) {
          if (entry[k]) entry[k] = Math.min(10, entry[k] * 2);
        });
      }
      // v3 → v4：心情从 7 档升级为 10 分制
      if (prevVersion < 4 && entry.mood) {
        entry.mood = Math.max(1, Math.min(10, Math.round(1 + (entry.mood - 1) * 1.5)));
      }
      base.entries[date] = entry;
    });
    return base;
  }

  function readRaw(key) {
    try { return localStorage.getItem(key); } catch (err) { return null; }
  }

  function parseStored(raw) {
    if (!raw) return null;
    try {
      var obj = JSON.parse(raw);
      if (!obj || !obj.entries || typeof obj.entries !== 'object') return null;
      return normalize(obj);
    } catch (err) {
      return null;
    }
  }

  function persist(key, obj) {
    try {
      localStorage.setItem(key, JSON.stringify(obj));
      return true;
    } catch (err) {
      return false;
    }
  }

  function load() {
    var main = parseStored(readRaw(KEY));
    if (main) return main;
    var bak = parseStored(readRaw(BACKUP_KEY));
    if (bak && Object.keys(bak.entries).length) {
      recoveredFromBackup = true;
      return bak;
    }
    return blank();
  }

  var state = load();
  if (recoveredFromBackup) persist(KEY, state);

  function save() {
    if (!persist(KEY, state)) return false;
    // 同一份数据再存一份副本，主数据损坏时可以无缝退回
    persist(BACKUP_KEY, state);
    return true;
  }

  function backupSnapshot() {
    var bak = parseStored(readRaw(BACKUP_KEY));
    if (!bak) return null;
    var n = Object.keys(bak.entries).length;
    return n ? { entries: n } : null;
  }

  function trashSnapshot() {
    var t = parseStored(readRaw(TRASH_KEY));
    if (!t) return null;
    var n = Object.keys(t.entries).length;
    return n ? { entries: n } : null;
  }

  function restoreBackup() {
    var bak = parseStored(readRaw(BACKUP_KEY));
    if (!bak || !Object.keys(bak.entries).length) return 0;
    state = bak;
    save();
    return Object.keys(state.entries).length;
  }

  function restoreTrash() {
    var t = parseStored(readRaw(TRASH_KEY));
    if (!t || !Object.keys(t.entries).length) return 0;
    state = t;
    save();
    return Object.keys(state.entries).length;
  }

  function getMeta() {
    try {
      var raw = localStorage.getItem(META_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (err) {
      return {};
    }
  }

  function setMeta(patch) {
    var meta = getMeta();
    Object.keys(patch).forEach(function (k) { meta[k] = patch[k]; });
    try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (err) {}
    return meta;
  }

  function markExported() {
    setMeta({ lastExportAt: new Date().toISOString() });
  }

  function wasRecovered() {
    return recoveredFromBackup;
  }

  function getState() { return state; }
  function getSettings() { return state.settings; }

  function updateSettings(patch) {
    Object.keys(patch).forEach(function (k) { state.settings[k] = patch[k]; });
    save();
  }

  /* ---------- 记录 ---------- */

  function getEntry(date) {
    return state.entries[date] || null;
  }

  function ensureEntry(date) {
    if (!state.entries[date]) {
      state.entries[date] = {
        date: date, mood: null, energy: null, note: '', tags: [], habits: [],
        sleep: null, focus: null, social: null, efficiency: null, weather: '',
        meals: normMeals({}),
        updatedAt: Date.now()
      };
    }
    return state.entries[date];
  }

  function patchEntry(date, patch) {
    var e = ensureEntry(date);
    Object.keys(patch).forEach(function (k) { e[k] = patch[k]; });
    e.updatedAt = Date.now();
    save();
    return e;
  }

  function deleteEntry(date) {
    delete state.entries[date];
    save();
  }

  function entryDates() {
    return Object.keys(state.entries).sort();
  }

  function entryCount() { return Object.keys(state.entries).length; }

  /* ---------- 习惯 ---------- */

  function addHabit(name) {
    var h = { id: uid(), name: String(name || '').trim() || '新习惯' };
    state.settings.habits.push(h);
    save();
    return h;
  }

  function renameHabit(id, name) {
    state.settings.habits.forEach(function (h) {
      if (h.id === id) h.name = String(name || '').trim() || h.name;
    });
    save();
  }

  function removeHabit(id) {
    state.settings.habits = state.settings.habits.filter(function (h) { return h.id !== id; });
    Object.keys(state.entries).forEach(function (d) {
      var e = state.entries[d];
      e.habits = e.habits.filter(function (h) { return h !== id; });
    });
    save();
  }

  /* ---------- 统计 ---------- */

  function datesInYear(year) {
    var prefix = year + '-';
    return Object.keys(state.entries).filter(function (d) { return d.indexOf(prefix) === 0; }).sort();
  }

  function datesInRange(start, end) {
    return Object.keys(state.entries)
      .filter(function (d) { return d >= start && d <= end; })
      .sort();
  }

  function avgMood(dates) {
    var sum = 0, n = 0;
    dates.forEach(function (d) {
      var e = state.entries[d];
      if (e && e.mood) { sum += e.mood; n++; }
    });
    return n ? sum / n : null;
  }

  function avgEnergy(dates) {
    var sum = 0, n = 0;
    dates.forEach(function (d) {
      var e = state.entries[d];
      if (e && e.energy) { sum += e.energy; n++; }
    });
    return n ? sum / n : null;
  }

  function avgField(dates, field) {
    var sum = 0, n = 0;
    dates.forEach(function (d) {
      var e = state.entries[d];
      if (e && e[field]) { sum += e[field]; n++; }
    });
    return n ? sum / n : null;
  }

  function weatherCounts(dates) {
    var map = {};
    WEATHERS.forEach(function (w) { map[w.id] = 0; });
    dates.forEach(function (d) {
      var e = state.entries[d];
      if (e && e.weather && map[e.weather] != null) map[e.weather]++;
    });
    return WEATHERS.map(function (w) {
      return { id: w.id, emoji: w.emoji, label: w.label, count: map[w.id] };
    });
  }

  function mealStats(dates) {
    var counts = {};
    MEALS.forEach(function (m) { counts[m.id] = 0; });
    dates.forEach(function (d) {
      var e = state.entries[d];
      if (!e || !e.meals) return;
      MEALS.forEach(function (m) { if (e.meals[m.id]) counts[m.id]++; });
    });
    return MEALS.map(function (m) {
      return { id: m.id, label: m.label, count: counts[m.id] };
    });
  }

  function currentStreak(ref) {
    ref = ref || today();
    var cur = state.entries[ref] ? ref : addDays(ref, -1);
    if (!state.entries[cur]) return 0;
    var n = 0;
    while (state.entries[cur]) { n++; cur = addDays(cur, -1); }
    return n;
  }

  function longestStreak() {
    var dates = entryDates();
    if (!dates.length) return 0;
    var best = 1, run = 1;
    for (var i = 1; i < dates.length; i++) {
      if (daysBetween(dates[i - 1], dates[i]) === 1) run++;
      else run = 1;
      if (run > best) best = run;
    }
    return best;
  }

  function moodDistribution(dates) {
    var counts = MOODS.map(function () { return 0; });
    dates.forEach(function (d) {
      var e = state.entries[d];
      if (!e || !e.mood) return;
      for (var i = 0; i < MOODS.length; i++) {
        if (e.mood >= MOODS[i].min && e.mood <= MOODS[i].max) { counts[i]++; break; }
      }
    });
    return MOODS.map(function (m, i) {
      return {
        min: m.min, max: m.max, label: m.label,
        color: m.color, emoji: m.emoji, count: counts[i]
      };
    });
  }

  function habitCounts(dates) {
    var ids = state.settings.habits.map(function (h) { return h.id; });
    var counts = {};
    ids.forEach(function (id) { counts[id] = 0; });
    dates.forEach(function (d) {
      var e = state.entries[d];
      if (!e || !e.habits) return;
      e.habits.forEach(function (id) { if (counts[id] != null) counts[id]++; });
    });
    return state.settings.habits.map(function (h) {
      return { id: h.id, label: h.name, value: counts[h.id] || 0 };
    }).sort(function (a, b) { return b.value - a.value; });
  }

  function habitRate(dates) {
    var total = dates.length * state.settings.habits.length;
    if (!total) return null;
    var done = 0;
    dates.forEach(function (d) {
      var e = state.entries[d];
      if (e && e.habits) done += e.habits.filter(function (id) {
        return state.settings.habits.some(function (h) { return h.id === id; });
      }).length;
    });
    return done / total;
  }

  function tagCounts(dates) {
    var map = {};
    dates.forEach(function (d) {
      var e = state.entries[d];
      if (!e || !e.tags) return;
      e.tags.forEach(function (t) {
        var k = t.trim();
        if (!k) return;
        map[k] = (map[k] || 0) + 1;
      });
    });
    return Object.keys(map).map(function (k) { return { label: k, value: map[k] }; })
      .sort(function (a, b) { return b.value - a.value; });
  }

  function weekdayStats(dates) {
    var labels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    var buckets = labels.map(function (label) {
      return { label: label, count: 0, moodSum: 0, moodN: 0, energySum: 0, energyN: 0 };
    });
    dates.forEach(function (d) {
      var e = state.entries[d];
      if (!e) return;
      var b = buckets[(parseDate(d).getDay() + 6) % 7];
      b.count++;
      if (e.mood) { b.moodSum += e.mood; b.moodN++; }
      if (e.energy) { b.energySum += e.energy; b.energyN++; }
    });
    return buckets.map(function (b) {
      return {
        label: b.label,
        count: b.count,
        avgMood: b.moodN ? b.moodSum / b.moodN : null,
        avgEnergy: b.energyN ? b.energySum / b.energyN : null
      };
    });
  }

  function onThisDay(date) {
    var y = Number(String(date).slice(0, 4));
    var out = [];
    for (var i = 1; i <= 2; i++) {
      var ds = (y - i) + String(date).slice(4);
      if (state.entries[ds]) out.push({ date: ds, entry: state.entries[ds] });
    }
    return out;
  }

  function yearCompare(year) {
    var todayStr = today();
    var isCurrent = String(year) === todayStr.slice(0, 4);
    var end = isCurrent ? todayStr : year + '-12-31';
    var prevEnd;

    if (isCurrent) {
      var t = parseDate(todayStr);
      var pd = new Date(year - 1, t.getMonth(), t.getDate());
      if (pd.getMonth() !== t.getMonth()) pd = new Date(year - 1, t.getMonth() + 1, 0);
      prevEnd = fmtDate(pd);
    } else {
      prevEnd = (year - 1) + '-12-31';
    }

    function metrics(start, stop) {
      var dates = datesInRange(start, stop);
      return {
        recorded: dates.length,
        avgMood: avgMood(dates),
        avgEnergy: avgEnergy(dates),
        noteCount: dates.filter(function (d) { return (state.entries[d].note || '').trim(); }).length
      };
    }

    return {
      year: year,
      prevYear: year - 1,
      isCurrent: isCurrent,
      end: end,
      current: metrics(year + '-01-01', end),
      previous: metrics((year - 1) + '-01-01', prevEnd)
    };
  }

  function monthlyAvg(year) {
    var out = [];
    for (var m = 0; m < 12; m++) {
      var prefix = year + '-' + pad(m + 1) + '-';
      var dates = Object.keys(state.entries).filter(function (d) { return d.indexOf(prefix) === 0; });
      out.push({
        month: m + 1,
        label: (m + 1) + '月',
        avg: avgMood(dates),
        count: dates.length
      });
    }
    return out;
  }

  function series(dates, field) {
    return dates.map(function (d) {
      var e = state.entries[d];
      return {
        date: d,
        label: monthDayCN(d),
        value: e && e[field] ? e[field] : null
      };
    });
  }

  function yearSummary(year) {
    var dates = datesInYear(year);
    var todayStr = today();
    var totalDays = year < Number(todayStr.slice(0, 4))
      ? (new Date(year, 1, 29).getMonth() === 1 ? 366 : 365)
      : Math.max(1, daysBetween(year + '-01-01', todayStr) + 1);

    var best = null;
    monthlyAvg(year).forEach(function (m) {
      if (m.avg != null && (!best || m.avg > best.avg)) best = m;
    });

    var tags = tagCounts(dates);
    var habits = habitCounts(dates);
    var dist = moodDistribution(dates);
    var dominant = dist.slice().sort(function (a, b) { return b.count - a.count; })[0];

    var topMoodDates = dates.filter(function (d) {
      return state.entries[d].mood;
    }).sort(function (a, b) {
      return state.entries[b].mood - state.entries[a].mood;
    }).slice(0, 3).map(function (d) {
      var e = state.entries[d];
      return { date: d, mood: e.mood, note: e.note, tags: e.tags };
    });

    return {
      year: year,
      dates: dates,
      recorded: dates.length,
      totalDays: totalDays,
      coverage: totalDays ? dates.length / totalDays : 0,
      avgMood: avgMood(dates),
      avgEnergy: avgEnergy(dates),
      avgSleep: avgField(dates, 'sleep'),
      avgFocus: avgField(dates, 'focus'),
      avgSocial: avgField(dates, 'social'),
      avgEfficiency: avgField(dates, 'efficiency'),
      weathers: weatherCounts(dates),
      meals: mealStats(dates),
      longest: longestStreak(),
      bestMonth: best,
      habits: habits,
      tags: tags,
      distribution: dist,
      dominant: dominant && dominant.count ? dominant : null,
      topDays: topMoodDates,
      monthly: monthlyAvg(year),
      noteCount: dates.filter(function (d) { return (state.entries[d].note || '').trim(); }).length
    };
  }

  function rangeSummary(start, end) {
    var dates = datesInRange(start, end);
    var seriesDates = [];
    var cur = start;
    var guard = 0;
    while (cur <= end && guard < 4000) {
      seriesDates.push(cur);
      cur = addDays(cur, 1);
      guard++;
    }
    return {
      start: start,
      end: end,
      dates: dates,
      recorded: dates.length,
      avgMood: avgMood(dates),
      avgEnergy: avgEnergy(dates),
      avgSleep: avgField(dates, 'sleep'),
      avgFocus: avgField(dates, 'focus'),
      avgSocial: avgField(dates, 'social'),
      avgEfficiency: avgField(dates, 'efficiency'),
      weathers: weatherCounts(dates),
      meals: mealStats(dates),
      habitRate: habitRate(dates),
      distribution: moodDistribution(dates),
      habits: habitCounts(dates),
      tags: tagCounts(dates),
      moodSeries: series(seriesDates, 'mood'),
      energySeries: series(seriesDates, 'energy'),
      noteCount: dates.filter(function (d) { return (state.entries[d].note || '').trim(); }).length
    };
  }

  function insightMoodAvg(list) {
    if (!list.length) return null;
    var sum = 0;
    list.forEach(function (e) { sum += e.mood; });
    return sum / list.length;
  }

  function insights(dates) {
    var entries = dates.map(function (d) { return state.entries[d]; })
      .filter(function (e) { return e && e.mood; });
    if (entries.length < 8) return [];

    var out = [];
    function add(text, note) { out.push({ text: text, note: note }); }

    var goodSleep = entries.filter(function (e) { return e.sleep && e.sleep >= 7; });
    var badSleep = entries.filter(function (e) { return e.sleep && e.sleep <= 4; });
    if (goodSleep.length >= 4 && badSleep.length >= 4) {
      var d1 = insightMoodAvg(goodSleep) - insightMoodAvg(badSleep);
      if (d1 >= 0.3) {
        add('睡得好（7 分以上）的日子，心情平均高 ' + d1.toFixed(1) + ' 分',
          goodSleep.length + ' 天 vs ' + badSleep.length + ' 天');
      }
    }

    var sunny = entries.filter(function (e) { return e.weather === 'sunny'; });
    var wet = entries.filter(function (e) { return e.weather === 'rain' || e.weather === 'snow'; });
    if (sunny.length >= 3 && wet.length >= 3) {
      var d2 = insightMoodAvg(sunny) - insightMoodAvg(wet);
      if (d2 >= 0.3) {
        add('晴天的心情比雨雪天高 ' + d2.toFixed(1) + ' 分',
          sunny.length + ' 天 vs ' + wet.length + ' 天');
      }
    }

    var weekend = entries.filter(function (e) {
      var wd = parseDate(e.date).getDay();
      return wd === 0 || wd === 6;
    });
    var workdays = entries.filter(function (e) {
      var wd = parseDate(e.date).getDay();
      return wd !== 0 && wd !== 6;
    });
    if (weekend.length >= 4 && workdays.length >= 4) {
      var d3 = insightMoodAvg(weekend) - insightMoodAvg(workdays);
      if (d3 >= 0.3) {
        add('周末比工作日的平均心情高 ' + d3.toFixed(1) + ' 分',
          weekend.length + ' 天 vs ' + workdays.length + ' 天');
      }
    }

    var habitHits = [];
    state.settings.habits.forEach(function (h) {
      var done = entries.filter(function (e) { return e.habits && e.habits.indexOf(h.id) >= 0; });
      var notDone = entries.filter(function (e) { return !e.habits || e.habits.indexOf(h.id) < 0; });
      if (done.length >= 4 && notDone.length >= 4) {
        var diff = insightMoodAvg(done) - insightMoodAvg(notDone);
        if (diff >= 0.4) habitHits.push({ name: h.name, diff: diff, done: done.length, notDone: notDone.length });
      }
    });
    habitHits.sort(function (a, b) { return b.diff - a.diff; });
    habitHits.slice(0, 2).forEach(function (h) {
      add('完成「' + h.name + '」的日子，心情平均高 ' + h.diff.toFixed(1) + ' 分',
        h.done + ' 天 vs ' + h.notDone + ' 天');
    });

    return out.slice(0, 4);
  }

  function periodRange(period) {
    var t = parseDate(today());
    if (period === 'month') {
      return {
        start: fmtDate(new Date(t.getFullYear(), t.getMonth(), 1)),
        end: fmtDate(new Date(t.getFullYear(), t.getMonth() + 1, 0)),
        prevStart: fmtDate(new Date(t.getFullYear(), t.getMonth() - 1, 1)),
        prevEnd: fmtDate(new Date(t.getFullYear(), t.getMonth(), 0))
      };
    }
    var wd = (t.getDay() + 6) % 7;
    var start = addDays(today(), -wd);
    return {
      start: start,
      end: addDays(start, 6),
      prevStart: addDays(start, -7),
      prevEnd: addDays(start, -1)
    };
  }

  function periodRecap(period) {
    var r = periodRange(period);
    var dates = datesInRange(r.start, r.end);
    var am = avgMood(dates);
    var prev = rangeSummary(r.prevStart, r.prevEnd);

    var best = null;
    var worst = null;
    dates.forEach(function (d) {
      var e = state.entries[d];
      if (!e || !e.mood) return;
      if (!best || e.mood > best.mood || (e.mood === best.mood && (e.energy || 0) > (best.energy || 0))) best = e;
      if (!worst || e.mood < worst.mood || (e.mood === worst.mood && (e.energy || 11) < (worst.energy || 11))) worst = e;
    });

    var habits = habitCounts(dates);
    var topHabit = habits[0] && habits[0].value > 0 ? habits[0] : null;
    var weathers = weatherCounts(dates).filter(function (w) { return w.count; })
      .sort(function (a, b) { return b.count - a.count; });
    var coffee = 0;
    dates.forEach(function (d) {
      var e = state.entries[d];
      if (e && e.meals && e.meals.coffee) coffee++;
    });

    return {
      period: period,
      start: r.start,
      end: r.end,
      recorded: dates.length,
      avgMood: am,
      avgEnergy: avgEnergy(dates),
      best: best,
      worst: worst,
      topHabit: topHabit,
      topWeather: weathers[0] || null,
      coffee: coffee,
      noteCount: dates.filter(function (d) { return (state.entries[d].note || '').trim(); }).length,
      moodDelta: am != null && prev.avgMood != null ? am - prev.avgMood : null
    };
  }

  /* ---------- 导入 / 导出 ---------- */

  function exportJSON() {
    markExported();
    return JSON.stringify({
      app: 'daytrace',
      exportedAt: new Date().toISOString(),
      data: state
    }, null, 2);
  }

  function importJSON(text) {
    var obj = JSON.parse(text);
    var data = obj && obj.data ? obj.data : obj;
    if (!data || !data.entries) throw new Error('文件格式不正确');
    state = normalize(data);
    save();
    return entryCount();
  }

  function clearAll() {
    if (Object.keys(state.entries).length) {
      // 清空前留一份完整快照，误删时可以一键找回
      try { localStorage.setItem(TRASH_KEY, JSON.stringify(state)); } catch (err) {}
    }
    state = blank();
    save();
  }

  /* ---------- 示例数据 ---------- */

  var NOTES = [
    '早起去河边走了走，风很凉，脑子清醒了不少。',
    '把拖了很久的那件事做完了，心里松开一块。',
    '下午的阳光很好，坐在窗边看了半本书。',
    '和很久没联系的朋友聊了很久，聊到天黑。',
    '有点累，什么都不想做，就早早睡了。',
    '今天效率意外地高，一口气清了待办清单。',
    '做了顿像样的晚饭，厨房收拾得很干净。',
    '在通勤路上听完一集播客，记下了两句话。',
    '情绪有点低，但出门跑了一圈后好多了。',
    '尝试了一条新路线，发现了家很小的面包店。',
    '开会开到麻木，晚上用一部电影把自己捞回来。',
    '把房间重新整理了一遍，扔掉不少东西。',
    '雨天，什么也没干，听了很久的雨声。',
    '睡前写了三行日记，算是给自己一个交代。',
    '和朋友去爬山，山顶风大，但视野真好。',
    '今天什么都没做成，但也没有太责备自己。'
  ];

  var TAGS = ['工作', '阅读', '运动', '朋友', '家人', '旅行', '电影', '美食', '独处', '学习', '睡眠', '音乐'];

  function rand(n) { return Math.floor(Math.random() * n); }
  function pick(arr) { return arr[rand(arr.length)]; }
  function gauss() {
    return (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 2;
  }

  function seedDemo() {
    var y = new Date().getFullYear();
    var years = [y - 1, y];
    var todayStr = today();
    var added = 0;
    var habits = state.settings.habits.map(function (h) { return h.id; });

    years.forEach(function (yy) {
      var start = new Date(yy, 0, 1);
      var end = yy === y ? parseDate(todayStr) : new Date(yy, 11, 31);
      var d = new Date(start.getTime());
      while (d <= end) {
        var ds = fmtDate(d);
        var roll = Math.random();
        // 少量连续的空白期，让数据更真实
        if (roll > 0.86) { d.setDate(d.getDate() + 1); continue; }

        var seasonal = Math.sin((d.getMonth() / 12) * Math.PI * 2 - 1.2) * 0.55;
        var mood = Math.round(6 + seasonal * 1.3 + gauss() * 2.8);
        mood = Math.max(1, Math.min(10, mood));
        var energy = Math.max(1, Math.min(10, Math.round(mood * 0.8 + gauss() * 2 + 1.5)));

        var hs = [];
        habits.forEach(function (id) {
          var base = id === 'h_early' ? 0.5 : id === 'h_read' ? 0.62 : id === 'h_move' ? 0.44 : 0.3;
          if (Math.random() < base + (mood >= 8 ? 0.12 : 0)) hs.push(id);
        });

        var tags = [];
        if (Math.random() < 0.7) {
          var n = 1 + rand(3);
          for (var i = 0; i < n; i++) {
            var t = pick(TAGS);
            if (tags.indexOf(t) < 0) tags.push(t);
          }
        }

        var note = '';
        if (Math.random() < 0.58) note = pick(NOTES);

        var sleep = Math.max(1, Math.min(10, Math.round(energy * 0.75 + gauss() * 1.8 + 1)));
        var focus = Math.max(1, Math.min(10, Math.round(energy * 0.65 + gauss() * 2 + 1.5)));
        var social = Math.max(1, Math.min(10, Math.round(5.5 + gauss() * 2.4)));
        var efficiency = Math.max(1, Math.min(10, Math.round(focus * 0.8 + gauss() * 1.5 + 0.5)));
        var weather = pick(WEATHERS).id;
        var meals = {
          breakfast: Math.random() < 0.68,
          brunch: Math.random() < 0.34,
          lunch: Math.random() < 0.86,
          tea: Math.random() < 0.42,
          coffee: Math.random() < 0.38,
          milktea: Math.random() < 0.24,
          dinner: Math.random() < 0.82,
          night: Math.random() < 0.18
        };

        if (!state.entries[ds]) {
          state.entries[ds] = {
            date: ds, mood: mood, energy: energy, note: note, tags: tags,
            habits: hs, sleep: sleep, focus: focus, social: social, efficiency: efficiency,
            weather: weather, meals: meals, updatedAt: Date.now()
          };
          added++;
        }
        d.setDate(d.getDate() + 1);
      }
    });

    save();
    return added;
  }

  return {
    MOODS: MOODS,
    WEATHERS: WEATHERS,
    MEALS: MEALS,
    DEFAULT_HABITS: DEFAULT_HABITS,
    HABIT_PRESETS: HABIT_PRESETS,
    getState: getState,
    getSettings: getSettings,
    updateSettings: updateSettings,
    save: save,
    today: today,
    fmtDate: fmtDate,
    parseDate: parseDate,
    addDays: addDays,
    daysBetween: daysBetween,
    monthDays: monthDays,
    weekdayCN: weekdayCN,
    monthDayCN: monthDayCN,
    isFuture: isFuture,
    moodMeta: moodMeta,
    weatherMeta: weatherMeta,
    avgField: avgField,
    getEntry: getEntry,
    ensureEntry: ensureEntry,
    patchEntry: patchEntry,
    deleteEntry: deleteEntry,
    entryDates: entryDates,
    entryCount: entryCount,
    addHabit: addHabit,
    renameHabit: renameHabit,
    removeHabit: removeHabit,
    datesInYear: datesInYear,
    datesInRange: datesInRange,
    avgMood: avgMood,
    currentStreak: currentStreak,
    longestStreak: longestStreak,
    moodDistribution: moodDistribution,
    habitCounts: habitCounts,
    habitRate: habitRate,
    tagCounts: tagCounts,
    weekdayStats: weekdayStats,
    onThisDay: onThisDay,
    yearCompare: yearCompare,
    monthlyAvg: monthlyAvg,
    series: series,
    yearSummary: yearSummary,
    rangeSummary: rangeSummary,
    insights: insights,
    periodRecap: periodRecap,
    exportJSON: exportJSON,
    importJSON: importJSON,
    clearAll: clearAll,
    seedDemo: seedDemo,
    backupSnapshot: backupSnapshot,
    trashSnapshot: trashSnapshot,
    restoreBackup: restoreBackup,
    restoreTrash: restoreTrash,
    getMeta: getMeta,
    markExported: markExported,
    wasRecovered: wasRecovered
  };
})();
