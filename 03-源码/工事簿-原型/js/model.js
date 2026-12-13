/* 工事簿 · 业务模型
   事项（记事 + 可选费用 + 可选提醒）统一存在一个 items 集合里。 */
(function () {
  'use strict';

  const CATS = ['材料', '人工', '机械', '运输', '伙食', '其他'];
  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const SET_KEYS = {
    site: 'gsb.siteName',
    modules: 'gsb.modules',
    seeded: 'gsb.seededAt'
  };

  const Store = {
    items: [],

    async load() {
      const rows = await DB.allItems();
      this.items = rows.sort((a, b) => b.createdAt - a.createdAt);
      return this.items;
    },

    get(id) {
      return this.items.find((x) => x.id === id) || null;
    },

    async save(item) {
      item.updatedAt = Date.now();
      await DB.putItem(item);
      const i = this.items.findIndex((x) => x.id === item.id);
      if (i >= 0) this.items[i] = item; else this.items.push(item);
      this.items.sort((a, b) => b.createdAt - a.createdAt);
      return item;
    },

    async remove(id) {
      const item = this.get(id);
      if (item) {
        for (const p of item.photos || []) await DB.deleteBlob(p.id);
        for (const a of item.audios || []) await DB.deleteBlob(a.id);
      }
      await DB.deleteItem(id);
      this.items = this.items.filter((x) => x.id !== id);
    },

    async setStatus(id, done) {
      const item = this.get(id);
      if (!item) return null;
      item.status = done ? 'done' : 'open';
      item.doneAt = done ? Date.now() : null;
      return this.save(item);
    },

    query(opts) {
      const { range = 'all', type = 'all', status = 'all', q = '', date = null } = opts || {};
      const now = Date.now();
      const from = rangeStart(range);
      const kw = String(q || '').trim().toLowerCase();
      let custom = null;
      if (range === 'custom' && date) {
        const d = new Date(date + 'T00:00:00');
        if (!isNaN(d.getTime())) {
          const start = d.getTime();
          custom = { start: start, end: start + 86400000 };
        }
      }
      return this.items.filter((it) => {
        if (custom) {
          if (it.createdAt < custom.start || it.createdAt >= custom.end) return false;
        } else if (from && it.createdAt < from) return false;
        if (status !== 'all' && it.status !== status) return false;
        if (type === 'expense' && !it.expense) return false;
        if (type === 'note' && it.expense) return false;
        if (type === 'reminder' && !it.reminderAt) return false;
        if (kw) {
          const hay = [
            it.text,
            it.location && it.location.label,
            it.expense && it.expense.cat,
            it.expense && it.expense.note,
            (it.tags || []).join(' ')
          ].filter(Boolean).join(' ').toLowerCase();
          if (hay.indexOf(kw) < 0) return false;
        }
        return true;
      });
    },

    due(now) {
      const t = now || Date.now();
      return this.items
        .filter((it) => it.status === 'open' && it.reminderAt && it.reminderAt <= t)
        .sort((a, b) => a.reminderAt - b.reminderAt);
    },

    upcoming(now) {
      const t = now || Date.now();
      return this.items
        .filter((it) => it.status === 'open' && it.reminderAt && it.reminderAt > t)
        .sort((a, b) => a.reminderAt - b.reminderAt)[0] || null;
    },

    todos() {
      return this.items.filter((it) => it.status === 'open').sort((a, b) => {
        const ar = a.reminderAt || Infinity;
        const br = b.reminderAt || Infinity;
        if (ar !== br) return ar - br;
        return b.createdAt - a.createdAt;
      });
    },

    statsToday() {
      const start = startOfToday();
      const today = this.items.filter((it) => it.createdAt >= start);
      const open = this.items.filter((it) => it.status === 'open').length;
      const out = today.reduce((s, it) => s + (it.expense && it.expense.dir === 'out' ? Number(it.expense.amount) || 0 : 0), 0);
      return { count: today.length, open, out };
    },

    total(expense) {
      return this.items.reduce((s, it) => s + (it.expense && it.expense.dir === expense ? Number(it.expense.amount) || 0 : 0), 0);
    },

    siteName() {
      return localStorage.getItem(SET_KEYS.site) || '城东项目部 · 3#楼';
    },
    setSiteName(v) {
      localStorage.setItem(SET_KEYS.site, v || '');
    },

    enabledModules() {
      try {
        const raw = localStorage.getItem(SET_KEYS.modules);
        if (raw) return JSON.parse(raw);
      } catch (e) { /* 忽略损坏配置 */ }
      return (window.MODULES || []).filter((m) => m.enabled).map((m) => m.id);
    },
    setEnabledModules(ids) {
      localStorage.setItem(SET_KEYS.modules, JSON.stringify(ids));
    },

    async exportJSON() {
      const payload = {
        app: '工事簿',
        version: 1,
        exportedAt: new Date().toISOString(),
        site: this.siteName(),
        items: this.items.map((it) => {
          const copy = JSON.parse(JSON.stringify(it));
          copy.photos = (it.photos || []).map((p) => ({ id: p.id, w: p.w, h: p.h }));
          copy.audios = (it.audios || []).map((a) => ({ id: a.id, duration: a.duration }));
          return copy;
        }),
        note: '照片与语音为本地二进制，未包含在文字导出中'
      };
      return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    },

    async seed(force) {
      if (!force && this.items.length > 0) return false;
      if (force) {
        await DB.clearAll();
        this.items = [];
      }
      const now = Date.now();
      const t = (offsetMin) => now - offsetMin * 60 * 1000;
      const rows = buildSeed(t, now);
      for (const it of rows) await DB.putItem(it);
      localStorage.setItem(SET_KEYS.seeded, String(now));
      await this.load();
      return true;
    }
  };

  /* ---------- 时间工具 ---------- */
  function startOfToday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function rangeStart(range) {
    const now = new Date();
    if (range === 'today') return startOfToday();
    if (range === 'week') {
      const d = new Date(now);
      const day = (d.getDay() + 6) % 7; // 周一为一周开始
      d.setDate(d.getDate() - day);
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    if (range === 'month') {
      return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    }
    return 0;
  }

  function pad(n) { return n < 10 ? '0' + n : String(n); }

  function dayKey(ms) {
    const d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function timeHM(ms) {
    const d = new Date(ms);
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function dayTitle(ms) {
    const today = startOfToday();
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    const diff = Math.round((today - d.getTime()) / 86400000);
    const label = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEK[d.getDay()];
    if (diff === 0) return { main: '今天', sub: label };
    if (diff === 1) return { main: '昨天', sub: label };
    if (d.getFullYear() !== new Date().getFullYear()) {
      return { main: d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日', sub: WEEK[d.getDay()] };
    }
    return { main: label, sub: '' };
  }

  function stamp(ms) {
    const today = startOfToday();
    if (ms >= today) return '今天 ' + timeHM(ms);
    if (ms >= today - 86400000) return '昨天 ' + timeHM(ms);
    const d = new Date(ms);
    return (d.getMonth() + 1) + '-' + d.getDate() + ' ' + timeHM(ms);
  }

  function dueStamp(ms) {
    const today = startOfToday();
    const d = new Date(ms);
    if (ms >= today) return '今天 ' + timeHM(ms);
    if (ms >= today - 86400000) return '昨天 ' + timeHM(ms);
    if (ms >= today + 86400000 && ms < today + 2 * 86400000) return '明天 ' + timeHM(ms);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + timeHM(ms);
  }

  function countdown(ms) {
    const diff = ms - Date.now();
    const abs = Math.abs(diff);
    const m = Math.round(abs / 60000);
    const h = Math.floor(m / 60);
    const mm = m % 60;
    let text;
    if (m < 1) text = '不到 1 分钟';
    else if (m < 60) text = m + ' 分钟';
    else if (h < 24) text = h + ' 小时' + (mm ? ' ' + mm + ' 分' : '');
    else text = Math.round(h / 24) + ' 天';
    return diff >= 0 ? text + '后' : '已逾期 ' + text;
  }

  function money(n) {
    const num = Number(n) || 0;
    const hasDec = Math.abs(num % 1) > 0.001;
    return '¥' + num.toLocaleString('zh-CN', {
      minimumFractionDigits: hasDec ? 2 : 0,
      maximumFractionDigits: 2
    });
  }

  function duration(sec) {
    const s = Math.max(0, Math.round(sec));
    return pad(Math.floor(s / 60)) + ':' + pad(s % 60);
  }

  function weekdayOf(ms) {
    return WEEK[new Date(ms).getDay()];
  }

  /* ---------- 示例数据 ---------- */
  function buildSeed(t, now) {
    const dayStart = startOfToday();
    const yesterday = (h, m) => dayStart - 86400000 + h * 3600000 + m * 60000;
    const daysAgo = (n, h, m) => dayStart - n * 86400000 + h * 3600000 + m * 60000;
    const mk = (o) => Object.assign({
      id: 'seed-' + Math.random().toString(36).slice(2, 10),
      status: 'open',
      doneAt: null,
      photos: [],
      audios: [],
      tags: [],
      expense: null,
      reminderAt: null,
      reminderFired: false,
      location: null,
      updatedAt: o.createdAt
    }, o);

    return [
      mk({
        text: '晨会：今天浇筑 3#楼 6 层顶板，泵车 8:30 进场，木工班提前收口。',
        createdAt: now - 5 * 3600000,
        status: 'done',
        doneAt: now - 5 * 3600000 + 1800000,
        tags: ['晨会'],
        location: { label: '3#楼 一层会议室', lat: null, lng: null }
      }),
      mk({
        text: '3#楼西侧脚手架缺 12 个扣件，已通知材料员上午补料，别让架子班停工等。',
        createdAt: t(180),
        tags: ['材料缺失'],
        expense: { amount: 240, dir: 'out', cat: '材料', note: '扣件补料（现金垫付）' },
        reminderAt: now + 45 * 60000,
        location: { label: '3#楼 西侧 6 层', lat: 31.2304, lng: 121.4737, acc: 12 }
      }),
      mk({
        text: '塔吊司机反映 2#楼东侧限位器有异响，需要厂家下午过来复检，先限载使用。',
        createdAt: t(120),
        tags: ['安全提醒'],
        reminderAt: now + 2 * 60000,
        location: { label: '2#楼 东侧塔吊', lat: 31.2303, lng: 121.4739, acc: 18 }
      }),
      mk({
        text: '五号楼一层支模验收，监理要求补三处扫地杆支撑，木工老周下午带人处理。',
        createdAt: t(90),
        tags: ['需返工'],
        location: { label: '5#楼 一层', lat: 31.2301, lng: 121.4742, acc: 9 }
      }),
      mk({
        text: '中午 12 人盒饭，现金垫付，晚上找食堂统一结。',
        createdAt: t(45),
        status: 'done',
        doneAt: t(40),
        expense: { amount: 300, dir: 'out', cat: '伙食', note: '12 人盒饭' },
        tags: ['伙食']
      }),
      mk({
        text: '防水卷材到场 60 卷，已点数入库，尾款 4800 元未结，等甲方验收后付。',
        createdAt: yesterday(16, 20),
        tags: ['待付款'],
        expense: { amount: 4800, dir: 'out', cat: '材料', note: '防水卷材尾款' },
        reminderAt: yesterday(17, 10),
        reminderFired: true,
        location: { label: '材料堆场 A 区', lat: 31.2306, lng: 121.4728, acc: 25 }
      }),
      mk({
        text: '电工班组借走 2 台切割机，周五下班前归还，归还时检查碳刷。',
        createdAt: yesterday(9, 5),
        tags: ['工具借用'],
        location: { label: '库房', lat: null, lng: null }
      }),
      mk({
        text: '甲方现场口头确认增加 3 个雨水口，位置在 3#楼北侧，费用待报价。',
        createdAt: daysAgo(2, 15, 10),
        tags: ['待报价'],
        location: { label: '3#楼 北侧', lat: null, lng: null }
      }),
      mk({
        text: '班组违反安全交底，现场罚款 200 元已收现金。',
        createdAt: t(210),
        status: 'done',
        doneAt: t(205),
        expense: { amount: 200, dir: 'in', cat: '其他', note: '安全罚款' },
        tags: ['安全']
      })
    ];
  }

  window.Store = Store;
  window.Model = {
    CATS,
    dayKey,
    timeHM,
    dayTitle,
    stamp,
    dueStamp,
    countdown,
    money,
    duration,
    weekdayOf,
    startOfToday,
    rangeStart
  };
})();
